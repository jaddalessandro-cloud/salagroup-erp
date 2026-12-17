/**
 * Gastos (reingeniería, fase 5): Resumen · Todos los gastos · Planes de pago · Comprobantes A y B.
 *
 *  - El libro de gastos es uno solo (functions/lib/libro.js → libroGastos): cada gasto figura una vez, en la fecha de su
 *    comprobante, con su estación, su rubro (lista cerrada de trece) y su origen. Pagar le cambia el estado: no crea otro gasto.
 *  - «Cargar un gasto» pide el comprobante de una de tres maneras: cargarlo ahora, elegir uno ya cargado o «Sin comprobante»
 *    con su motivo. Las compras de combustibles, GNC y tienda no se cargan acá: nacen en Compras y Pagos.
 *  - Comprobantes A y B: A es lo que va en blanco, con comprobante fiscal; B es lo que va en negro, sin comprobante fiscal.
 *    Es una marca de cada gasto o compra, no un rubro. Lo B lo cargan y lo ven solo Gerencia y Administrador.
 *  - Planes de pago: el acreedor es el fisco o un proveedor del maestro; un banco se rechaza y se deriva a GSala Finanzas.
 *
 * Esta pantalla no escribe en la base: guardar, pagar y anular se le piden al servidor (functions/libro.js).
 */
import { EST, LB, TE, el, filas, avisar, ff, hoy, plata, edita, lee, nuevoId, motivoSrv, enRango, enUnidad, coincide, campo, numero, fecha, texto, lista, grupo, nota, boton, chip, enlaces,
  tabla, fila, num, acciones, tramo, tarjeta, dialogo, subir, archivo, anular, estacionCtl, terceroCtl, comprobanteCtl, pagoCtl, barra, buscador, codigoOp } from './libro-ui.js';
import { barraLectura, comprobanteLeido, buscarTercero, adjuntar } from './lectura.js';

/** Antes de que corra el código del ERP: los cálculos de gastos usan las cuentas del libro. */
export function instalarLibro() { window.ERP_LIBRO = LB; }

let llamar = () => { throw new Error('sin servidor'); };
const ERPg = () => window.ERP;
const confirmar = (o) => ERPg().confirmar(o);

/* ---------- repartir entre estaciones un gasto, un comprobante o una orden que quedó a «Grupo» o sin estación ---------- */
const IMPORTE_DE = { egresos: 'importe', facturas: 'total', ordenes_compra: 'monto' };
export function abrirRepartir(col, r) {
  const total = LB.N(r[IMPORTE_DE[col]]);
  const v = dialogo({ titulo: 'Elegir la estación', sub: `${r.id} · ${r.concepto || r.tercero || r.beneficiario || r.proveedor || ''} · ${plata(total)}. Hoy figura en «${r.estacion || 'sin estación'}».`, boton: 'Guardar la estación' });
  const est = estacionCtl({ total: () => total });
  v.cuerpo.append(campo('Estación *', est.sel), est.caja, nota('El importe no cambia: solo se anota a qué estación corresponde, o cómo se reparte entre varias.'));
  v.alEnviar(async () => {
    const e = est.leer(); if (e.error) return e.error;
    await llamar('imputarRegistro')({ col, id: r.id, ...e });
    v.cerrar(); avisar('La estación quedó guardada.');
    return '';
  });
}

/* ---------- nota de crédito o de débito sobre un comprobante (recibido o emitido) ---------- */
export function abrirNota(c) {
  const emitida = c.tipo === 'Emitida';
  const saldo = c.contado ? Math.max(0, LB.r2(LB.N(c.total) - LB.acreditadoDe(c))) : LB.saldoDe(c);
  const v = dialogo({ titulo: 'Cargar una nota de crédito o de débito', sub: `Corrige ${LB.tituloComprobante(c)} de ${c.tercero || ''} · total ${plata(c.total)} · saldo ${plata(saldo)}`, boton: 'Guardar la nota' });
  const id = nuevoId('FAC');
  const cc = comprobanteCtl({ tipo: c.tipo, clases: ['Nota de crédito', 'Nota de débito'], previo: { letra: c.letra || 'A', pv: c.pv || '' }, conVence: false });
  const iObs = texto('', 300, 'Opcional'); const iAdj = archivo();
  v.cuerpo.append(...cc.nodos, grupo(campo('Observaciones', iObs, 'cz-ancho2'), campo('Adjuntar la nota', iAdj, 'cz-ancho2')),
    nota(emitida ? 'Una nota de crédito por el total anula el comprobante y devuelve sus ventas a «Pendientes de facturar». Una nota de débito suma a lo que debe el cliente.' : 'Una nota de crédito resta del gasto de su comprobante (no puede superar el saldo). Una nota de débito suma un gasto nuevo, con el mismo rubro y la misma estación.'));
  v.alEnviar(async () => {
    const d = cc.leer(); const n = LB.normalizarComprobante(d, c.tipo, { hoy: hoy() });
    if (n.error) return n.error;
    const credito = LB.esCredito(n.datos);
    if (credito && n.datos.total > saldo + 0.005) return `La nota de crédito (${plata(n.datos.total)}) supera el saldo del comprobante, que es ${plata(saldo)}.`;
    const total = credito && Math.abs(n.datos.total - saldo) < 0.005 && Math.abs(LB.N(c.total) - n.datos.total) < 0.005;
    const r = await confirmar({ tipo: 'agregar', titulo: `Cargar ${credito ? 'nota de crédito' : 'nota de débito'}`, accion: `Vas a **cargar** una ${credito ? 'nota de crédito' : 'nota de débito'} sobre ${LB.tituloComprobante(c)}.`,
      registro: [['Nota', LB.tituloComprobante(n.datos)], [emitida ? 'Cliente' : 'Proveedor', c.tercero || ''], ['Fecha', ff(n.datos.fecha)], ['Total', plata(n.datos.total)]],
      consecuencias: [credito ? (total ? `Anula ${LB.tituloComprobante(c)}: deja de contar${emitida ? ' y lo que respaldaba vuelve a «Pendientes de facturar»' : ' y su gasto queda anulado'}.` : `${emitida ? 'Lo que debe el cliente' : 'El gasto y lo que se le debe al proveedor'} baja ${plata(n.datos.total)}.`) : `${emitida ? 'Lo que debe el cliente' : 'Se suma un gasto y lo que se le debe al proveedor'} sube ${plata(n.datos.total)}.`, 'Queda anotado en el historial. Se puede anular.'], boton: 'Guardar la nota' });
    if (!r) return '';
    const adjunto = await subir(iAdj);
    await llamar('guardarNota')({ id, aplica_a: c.id, ...d, observaciones: iObs.value.trim(), adjunto });
    v.cerrar(); avisar(`${LB.tituloComprobante(n.datos)} guardada.`);
    return '';
  });
}
export async function anularComprobante(c) {
  const emitida = c.tipo === 'Emitida';
  return anular({ titulo: 'Anular comprobante', accion: `Vas a **anular** ${LB.tituloComprobante(c)}.`, registro: [[emitida ? 'Cliente' : 'Proveedor', c.tercero || ''], ['Fecha', ff(c.fecha)], ['Total', plata(c.total)]],
    consecuencias: [LB.esCredito(c) ? 'El comprobante que corregía recupera lo que la nota le había restado.' : emitida ? 'Deja de contar en lo emitido y en la cuenta del cliente; las ventas que respaldaba vuelven a «Pendientes de facturar».' : 'Deja de contar en el libro, y con él sus gastos. Si venía de una compra, la recepción queda otra vez sin comprobante.', 'No se borra: queda en la lista como «Anulada», con el motivo, tu usuario y la fecha.'],
    advertencias: [emitida && !LB.esNota(c) ? 'Un comprobante emitido se anula con una nota de crédito por el total. Esto es solo para uno cargado por error.' : ''], hacer: (motivo) => llamar('anularComprobante')({ id: c.id, motivo }), listo: `${LB.tituloComprobante(c)} anulado.` });
}
/** Estado que se muestra de un comprobante: el calculado si es del libro nuevo; el que tenía si es anterior. */
export const estadoDe = (c) => (LB.anulado(c) ? 'Anulada' : LB.esAnterior(c) ? c.estado || 'Pendiente' : LB.estadoComprobante(c));

export function montarGastos(ctx) {
  const ERP = window.ERP, dash = window.dash;
  llamar = (fn) => ctx.llamar(fn);
  const puede = () => edita('pagos');
  const veB = () => lee('gastos_b');
  const puedeB = () => edita('compb');
  const libro = () => filas('egresos_todos').filter((r) => enUnidad(r) && enRango(r.fecha));
  const compDe = (id) => (id ? filas('facturas').find((x) => x.id === id) : null);
  const redibujar = () => ['tb_egr_todos', 'ga_tiles', 'ga_comp'].forEach((n) => dash.draw(n));

  /* ---------- Resumen ---------- */
  dash.draw('ga_tiles', (box) => {
    const v = libro(); const tot = v.reduce((s, r) => s + r.importe, 0); const pag = v.filter((r) => r.estado === 'Pagado').reduce((s, r) => s + r.importe, 0);
    const sin = filas('egresos').filter((r) => LB.vale(r) && r.sin_comprobante && enUnidad(r) && enRango(r.fecha));
    const ts = [tarjeta('Gastos del período', plata(tot), `${v.length} gasto${v.length === 1 ? '' : 's'} · comprobantes A`), tarjeta('Pagado', plata(pag)), tarjeta('Pendiente de pago', plata(tot - pag), 'incluye lo pagado en parte'),
      tarjeta('Sin comprobante', plata(sin.reduce((s, r) => s + LB.N(r.importe), 0)), `${sin.length} gasto${sin.length === 1 ? '' : 's'} con su motivo`)];
    if (veB()) { const b = LB.filasB(filas('gastos_b')).filter((r) => enUnidad(r) && enRango(r.fecha)); const tb = b.reduce((s, r) => s + r.importe, 0); ts.push(tarjeta('Comprobantes B (aparte)', plata(tb), `${b.length} registro${b.length === 1 ? '' : 's'} · total general ${plata(tot + tb)}`, 'lb-b')); }
    box.replaceChildren(...ts);
  });

  /* ---------- Todos los gastos ---------- */
  dash.draw('ga_barra', (box) => {
    if (box.__listo) return; box.__listo = true;
    if (puede()) box.append(boton('Cargar un gasto', 'gs-btn', () => abrirGasto()));
    box.append(nota('Seguros, haberes, mantenimiento, impuestos, servicios, honorarios, alquileres y otros gastos. Combustibles, GNC y tienda se cargan en Compras y Pagos.'));
  });
  dash.draw('tb_egr_todos', (tb) => {
    const d = dash.data('egresos_todos'); const N_COL = 10;
    if (d.status !== 'ok') return window.spVacia(tb, N_COL, d.status === 'error' ? 'No se pudieron calcular los gastos.' : '—');
    const todas = ERP.filtrar('egresos_todos', d.data.filter((r) => enRango(r.fecha)), 'pago', 'fecha').sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.id).localeCompare(String(a.id)));
    if (!todas.length) return window.spVacia(tb, N_COL, 'No hay gastos en el período y las estaciones elegidos.');
    const ver = ERP.tramo(tb, todas); const egr = new Map(filas('egresos').map((g) => [g.id, g]));
    tb.replaceChildren(...ver.map((r) => {
      const g = r.fuente === 'egresos' ? egr.get(r.id) : null;
      const comp = el('td', null, r.comprobante || '');
      if (g && g.sin_comprobante) { comp.textContent = ''; const s = el('span', 'lb-sin', 'Sin comprobante'); s.title = g.motivo_sin_comprobante || ''; comp.append(s); }
      if (g && g.adjuntos) comp.append(enlaces(g.adjuntos));
      const bs = [];
      if (g && puede()) {
        if (!g.comprobante_id && r.estado !== 'Pagado') bs.push(boton('Pagar', 'gs-act lb-pagar', () => pagarGasto(g)));
        bs.push(boton('Anular', 'gs-act lb-anular', () => anularGasto(g, r)));
      }
      const tr = fila(ff(r.fecha), r.concepto, r.rubro, r.beneficiario, r.estacion, num(r.importe), chip(r.estado), r.origen, comp, acciones(...bs));
      tr.dataset.key = encodeURIComponent(r.id); tr.title = r.id;
      return tr;
    }));
    ERP.tramoPie(tb, ver.length, todas.length, N_COL);
  });

  ERP.repartirRegistro = (col, r) => abrirRepartir(col, r); // Administración › Datos › «Sin repartir»
  ERP.cargarGasto = (o) => abrirGasto(o || {}); // la ficha del proveedor abre la misma ventana, con el proveedor ya elegido
  function abrirGasto({ terceroId = '', lectura = null } = {}) {
    const v = dialogo({ titulo: 'Cargar un gasto', sub: 'Cuenta una sola vez, en la fecha de su comprobante. Pagarlo después le cambia el estado: no crea otro gasto.', boton: 'Guardar el gasto', ancho: true });
    const ids = { gasto: nuevoId('EGR'), comp: nuevoId('FAC'), pago: nuevoId('PAG') };
    const iRubro = lista(LB.RUBROS_MANUALES, '', 'Elegí…');
    const iConcepto = texto('', 160, 'Qué se pagó');
    const iModo = lista([['nuevo', 'Tiene comprobante: lo cargo ahora'], ['existente', 'El comprobante ya está cargado'], ['sin', 'Sin comprobante']], 'nuevo');
    const prov = terceroCtl('proveedores', { valor: terceroId, rotulo: 'Proveedor *', vacio: 'Elegí…', alCambiar: () => pintar() });
    const iBenef = texto('', 140, 'A quién se le pagó'); const lBenef = campo('A quién se le pagó', iBenef, 'cz-ancho2');
    const iCuit = texto('', 13, '30-12345678-9'); const iEmisor = texto('', 140, 'Nombre del emisor');
    const lCuit = campo('CUIT del emisor *', iCuit), lEmisor = campo('Emisor del comprobante *', iEmisor, 'cz-ancho2');
    const cc = comprobanteCtl({ tipo: 'Recibida', clases: ['Factura', 'Recibo', 'Tique'], alCambiar: () => est.refrescar() });
    const cajaNuevo = el('div', 'lb-bloque'); cajaNuevo.append(el('h4', null, 'Comprobante'), grupo(lCuit, lEmisor), ...cc.nodos);
    const iExist = el('select', 'dash-select'); const cajaExist = el('div', 'lb-bloque'); cajaExist.append(el('h4', null, 'Comprobante ya cargado'), grupo(campo('Comprobante *', iExist, 'cz-ancho')), nota('Un comprobante puede respaldar más de un gasto: la suma de sus gastos no puede superar su total.'));
    const iFecha = fecha(hoy(), { max: hoy() }); const iVence = fecha(''); const iMotivo = texto('', 300, 'Por qué no hay comprobante');
    const cajaSin = el('div', 'lb-bloque'); cajaSin.append(el('h4', null, 'Sin comprobante'), grupo(campo('Fecha del gasto *', iFecha), campo('Vencimiento', iVence), campo('Motivo (por qué no hay comprobante) *', iMotivo, 'cz-ancho2')));
    const iImporte = numero(''); const lImporte = campo('Importe del gasto *', iImporte);
    const total = () => (iImporte.value !== '' ? LB.N(iImporte.value) : iModo.value === 'nuevo' ? cc.total() : 0);
    const est = estacionCtl({ total });
    const iPagado = el('input'); iPagado.type = 'checkbox'; const lPagado = el('label', 'tu-sin'); lPagado.append(iPagado, document.createTextNode(' Ya está pagado'));
    let pg = pagoCtl({ medios: LB.MEDIOS_PAGO }); const cajaPago = grupo(...pg.nodos);
    const iObs = texto('', 300, 'Opcional'); const lObs = campo('Observaciones', iObs, 'cz-ancho2'); const iAdj = archivo();
    const leida = barraLectura({ que: 'la factura, el tique o el recibo del gasto', destino: 'egresos', previa: lectura, alLeer: (d, file) => {
      const campos = [], avisos = [];
      iModo.value = 'nuevo'; pg = pagoCtl({ medios: LB.MEDIOS_PAGO }); cajaPago.replaceChildren(...pg.nodos);
      const P = buscarTercero(filas('proveedores').filter((x) => LB.vale(x) && TE.activo(x)), d.emisor, d.emisor_cuit);
      if (P) { prov.elegir(P.id); campos.push(prov.sel); } else if (d.emisor) { iEmisor.value = String(d.emisor).slice(0, 140); iCuit.value = String(d.emisor_cuit || '').slice(0, 13); avisos.push(`«${d.emisor}»${d.emisor_cuit ? ` (CUIT ${d.emisor_cuit})` : ''} no está en el maestro de proveedores: elegilo de la lista o dalo de alta en Proveedores.`); }
      if (d.concepto && !iConcepto.value) { iConcepto.value = String(d.concepto).slice(0, 160); campos.push(iConcepto); }
      campos.push(...cc.poner(comprobanteLeido(d)));
      adjuntar(iAdj, file); pintar();
      return { campos, avisos };
    } });
    if (leida) v.cuerpo.append(leida);
    v.cuerpo.append(grupo(campo('Rubro *', iRubro), campo('Concepto *', iConcepto, 'cz-ancho2'), campo('¿Tiene comprobante? *', iModo)), grupo(prov.nodo, lBenef), cajaNuevo, cajaExist, cajaSin,
      grupo(lImporte, campo('Estación *', est.sel)), est.caja, lPagado, cajaPago, grupo(lObs, campo('Adjuntar el comprobante', iAdj, 'cz-ancho2')));
    const sinProv = () => LB.RUBROS_SIN_PROVEEDOR.includes(iRubro.value);
    function pintar() {
      const m = iModo.value; const hayProv = !!prov.id();
      cajaNuevo.hidden = m !== 'nuevo'; cajaExist.hidden = m !== 'existente'; cajaSin.hidden = m !== 'sin';
      prov.nodo.firstChild.textContent = sinProv() ? 'Proveedor (opcional en este rubro)' : 'Proveedor *';
      lBenef.hidden = !(sinProv() && !hayProv && m === 'sin');
      lCuit.hidden = lEmisor.hidden = !(m === 'nuevo' && sinProv() && !hayProv);
      lImporte.firstChild.textContent = m === 'nuevo' ? 'Importe de este gasto (vacío: el total del comprobante)' : 'Importe del gasto *';
      lPagado.hidden = m === 'existente'; cajaPago.hidden = m === 'existente' || !iPagado.checked;
      lObs.firstChild.textContent = iRubro.value === 'Otros gastos' ? 'Detalle (obligatorio en «Otros gastos») *' : 'Observaciones';
      if (m === 'existente') {
        const act = iExist.value;
        const cs = filas('facturas').filter((c) => c.tipo === 'Recibida' && LB.vale(c) && !LB.esCredito(c) && (!hayProv || c.tercero_id === prov.id())).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 200);
        iExist.replaceChildren(new Option(cs.length ? 'Elegí…' : hayProv ? 'Ese proveedor no tiene comprobantes cargados' : 'No hay comprobantes cargados', ''), ...cs.map((c) => new Option(`${LB.tituloComprobante(c)} · ${c.tercero || ''} · ${ff(c.fecha)} · ${plata(c.total)}`, c.id)));
        iExist.value = act; if (iExist.value !== act) iExist.value = '';
      }
      est.refrescar();
    }
    [iRubro, iModo, iPagado].forEach((x) => x.addEventListener('change', () => {
      if (x === iModo) { const medios = iModo.value === 'sin' ? LB.MEDIOS_GASTO : LB.MEDIOS_PAGO; pg = pagoCtl({ medios }); cajaPago.replaceChildren(...pg.nodos); }
      pintar();
    }));
    iImporte.addEventListener('input', () => est.refrescar());
    pintar();
    v.alEnviar(async () => {
      const m = iModo.value; const P = prov.ficha();
      if (!iRubro.value) return 'Elegí el rubro del gasto.';
      if (!P && !sinProv()) return 'Elegí el proveedor del maestro (si no está, dalo de alta en Proveedores). Solo Haberes e Impuestos y tasas se cargan sin proveedor.';
      let comp = null, existente = null;
      if (m === 'nuevo') {
        const n = LB.normalizarComprobante(cc.leer(), 'Recibida', { hoy: hoy() }); if (n.error) return n.error;
        comp = { ...cc.leer(), ...(P ? {} : { cuit: iCuit.value.trim(), emisor: iEmisor.value.trim() }) };
        if (P && !TE.cuitValido(TE.soloDig(P.cuit_n || P.cuit))) return `La ficha de ${P.razon_social} no tiene un CUIT válido: completalo en Proveedores para cargarle comprobantes.`;
        if (!P && !TE.cuitValido(TE.soloDig(iCuit.value))) return 'Falta el CUIT del emisor del comprobante (once números).';
        if (!P && iEmisor.value.trim().length < 2) return 'Falta el nombre del emisor del comprobante.';
      } else if (m === 'existente') { existente = filas('facturas').find((c) => c.id === iExist.value); if (!existente) return 'Elegí el comprobante ya cargado.'; }
      const importe = total();
      const gasto = { fecha: m === 'nuevo' ? comp.fecha : m === 'existente' ? existente.fecha : iFecha.value, rubro: iRubro.value, concepto: iConcepto.value.trim(), importe, vence: m === 'sin' ? iVence.value : '', observaciones: iObs.value.trim(), ...(P ? {} : { beneficiario: iBenef.value.trim() }) };
      const ng = LB.normalizarGasto(gasto, { hoy: m === 'sin' ? hoy() : '' }); if (ng.error) return ng.error;
      const e = est.leer(); if (e.error) return e.error;
      if (m === 'sin' && iMotivo.value.trim().length < LB.MOTIVO_MIN) return `Un gasto sin comprobante pide el motivo (al menos ${LB.MOTIVO_MIN} letras): por qué no hay comprobante.`;
      let pago = null;
      if (m !== 'existente' && iPagado.checked) { const p = LB.normalizarPago(pg.leer(), { hoy: hoy(), medios: m === 'sin' ? LB.MEDIOS_GASTO : LB.MEDIOS_PAGO }); if (p.error) return p.error; pago = pg.leer(); }
      const compTxt = m === 'nuevo' ? `${LB.tituloComprobante(LB.normalizarComprobante(comp, 'Recibida').datos)} · ${plata(cc.total())}` : m === 'existente' ? LB.tituloComprobante(existente) : `Sin comprobante: ${iMotivo.value.trim()}`;
      const r = await confirmar({ tipo: 'agregar', titulo: 'Cargar un gasto', accion: 'Vas a **cargar** un gasto.',
        registro: [['Rubro', gasto.rubro], ['Concepto', gasto.concepto], ['Proveedor', P ? P.razon_social : (m === 'nuevo' ? iEmisor.value.trim() : iBenef.value.trim()) || '—'], ['Comprobante', compTxt], ['Importe', plata(importe)], ['Estación', e.estacion || EST.leyenda(e.imputacion)], ['Fecha', ff(gasto.fecha)]],
        consecuencias: [`Suma ${plata(importe)} a los gastos de ${e.estacion || EST.leyenda(e.imputacion)} en ${ff(gasto.fecha).slice(3)}.`, m === 'nuevo' ? 'El comprobante entra al libro de comprobantes A: no se puede cargar dos veces.' : '', pago ? `Queda «Pagado» por ${pago.medio.toLowerCase()}.` : m === 'existente' ? 'Su estado sigue al del comprobante.' : 'Queda «Pendiente» de pago.', 'Queda anotado en el historial. Se puede anular.'], boton: 'Guardar el gasto' });
      if (!r) return '';
      const adjunto = await subir(iAdj);
      const res = await llamar('guardarGasto')({ modo: m, gasto_id: ids.gasto, comprobante_id: m === 'nuevo' ? ids.comp : m === 'existente' ? existente.id : '', pago_id: ids.pago, tercero_id: P ? P.id : '', gasto: { ...gasto, ...e }, comprobante: comp, motivo_sin: iMotivo.value.trim(), pago, adjunto });
      v.cerrar(); avisar(`Gasto ${res.gasto_id} guardado · ${plata(importe)}${res.repetido ? ' (ya estaba guardado)' : ''}`);
      return '';
    });
  }
  function pagarGasto(g) {
    const saldo = LB.r2(LB.N(g.importe) - LB.pagadoGasto(g));
    const v = dialogo({ titulo: 'Registrar el pago de un gasto', sub: `${g.concepto || g.id} · ${g.beneficiario || ''} · falta pagar ${plata(saldo)}`, boton: 'Registrar el pago' });
    const pg = pagoCtl({ medios: LB.MEDIOS_GASTO }); const iImp = numero(saldo);
    const op = codigoOp(); // si la conexión se corta y se reintenta, el servidor reconoce la misma operación y no paga dos veces
    v.cuerpo.append(grupo(campo('Importe que se paga *', iImp), ...pg.nodos), nota('Pagar cambia el estado del gasto (Pendiente · Pagado en parte · Pagado). No crea otro gasto.'));
    v.alEnviar(async () => {
      const p = LB.normalizarPago(pg.leer(), { hoy: hoy(), medios: LB.MEDIOS_GASTO }); if (p.error) return p.error;
      const imp = LB.r2(iImp.value); if (!(imp > 0)) return 'El importe del pago tiene que ser mayor que cero.';
      if (imp > saldo + 0.005) return `El pago de ${plata(imp)} supera lo que falta pagar del gasto, que es ${plata(saldo)}.`;
      const r = await confirmar({ tipo: 'modificar', titulo: 'Registrar el pago', accion: `Vas a **registrar el pago** del gasto ${g.id}.`, registro: [['Gasto', g.concepto || ''], ['Importe del pago', plata(imp)], ['Medio', pg.leer().medio]],
        cambios: [['Estado', LB.estadoGastoVisto(g), imp + 0.005 >= saldo ? 'Pagado' : 'Pagado en parte']], consecuencias: ['El importe del gasto no cambia: solo su estado.', 'Queda anotado en el historial.'], boton: 'Registrar el pago' });
      if (!r) return '';
      await llamar('pagarGasto')({ id: g.id, importe: imp, op, ...pg.leer() });
      v.cerrar(); avisar(`Pago de ${plata(imp)} registrado en ${g.id}.`);
      return '';
    });
  }
  const anularGasto = (g, r) => {
    const c = compDe(g.comprobante_id); const unico = c && filas('egresos').filter((x) => LB.vale(x) && x.comprobante_id === c.id).length <= 1;
    return anular({ titulo: 'Anular gasto', accion: `Vas a **anular** el gasto ${g.id}.`, registro: [['Concepto', g.concepto || ''], ['Rubro', r.rubro], ['Importe', plata(g.importe)], ['Estación', g.estacion || '']],
      consecuencias: [`Deja de contar: resta ${plata(g.importe)} de los gastos de ${g.estacion || 'la estación'}.`, unico ? `Es el único gasto de ${LB.tituloComprobante(c)}: el comprobante se anula con él.` : '', 'No se borra: queda guardado como «Anulado», con el motivo, tu usuario y la fecha.'],
      advertencias: [LB.pagadoGasto(g) > 0 ? 'Figura con pagos: anularlo no revierte el movimiento de dinero.' : ''], hacer: (motivo) => llamar('anularGasto')({ id: g.id, motivo }), listo: `Gasto ${g.id} anulado.` });
  };

  /* ---------- Comprobantes A y B ---------- */
  const st = { tab: 'A', q: '', lim: 0 };
  dash.draw('ga_comp', (box) => {
    const pintar = () => dash.draw('ga_comp');
    const A = filas('facturas').filter((c) => c.tipo === 'Recibida' && enUnidad(c) && enRango(c.fecha));
    const vig = A.filter(LB.vale);
    const totA = LB.r2(vig.reduce((s, c) => s + (LB.esCredito(c) ? -1 : 1) * LB.N(c.total), 0));
    const B = veB() ? filas('gastos_b').filter((r) => enUnidad(r) && enRango(r.fecha)) : [];
    const totB = LB.r2(B.filter(LB.vale).reduce((s, r) => s + LB.N(r.total), 0));
    if (!veB()) st.tab = 'A';
    const tabs = el('div', 'lb-tabs'); tabs.setAttribute('role', 'tablist');
    const tab = (k, t) => { const b = boton(t, `gs-act lb-tab${st.tab === k ? ' on' : ''}`, () => { st.tab = k; st.lim = 0; pintar(); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(st.tab === k)); b.dataset.tab = k; return b; };
    tabs.append(tab('A', `Comprobantes A · ${plata(totA)}`)); if (veB()) tabs.append(tab('B', `Comprobantes B · ${plata(totB)}`));
    const tiles = el('div', 'sp-tiles gs-tiles4');
    tiles.append(tarjeta('Comprobantes A', plata(totA), `${vig.length} comprobante${vig.length === 1 ? '' : 's'} · en blanco, con comprobante fiscal`));
    if (veB()) tiles.append(tarjeta('Comprobantes B', plata(totB), `${B.filter(LB.vale).length} registro${B.filter(LB.vale).length === 1 ? '' : 's'} · en negro, sin comprobante fiscal`, 'lb-b'), tarjeta('Total general', plata(totA + totB), 'A más B, en el período y las estaciones elegidos'));
    const cab = nota('A es lo que va en blanco, con comprobante fiscal; B es lo que va en negro, sin comprobante fiscal. Es una marca de cada gasto o compra, no un rubro.');
    let cuerpo;
    if (st.tab === 'A') {
      const ls = A.filter((c) => coincide(st.q, LB.tituloComprobante(c), c.tercero, c.cuit, c.id)).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.id).localeCompare(String(a.id)));
      const { ver, pie } = tramo(ls, st, pintar);
      cuerpo = el('div'); cuerpo.append(barra(buscador(st, pintar, 'Buscar por número, proveedor o CUIT…'), nota('Los comprobantes A se cargan con su gasto (Gastos › Todos los gastos) o con su compra (Compras y Pagos › Recepciones).')),
        tabla(['Fecha', 'Comprobante', 'Proveedor', 'CUIT', 'Estación', 'Sociedad', ['Neto', 'gs-num'], ['IVA', 'gs-num'], ['Total', 'gs-num'], ['Saldo', 'gs-num'], 'Estado', 'Documentos', ''], ver.map((c) => {
          const e = estadoDe(c); const estado = el('td'); estado.append(chip(e)); if (c.con_diferencia) { const d = chip('Con diferencia'); d.title = (c.diferencias || []).join(' · '); estado.append(' ', d); }
          const bs = puede() && LB.vale(c) ? [!LB.esNota(c) && !LB.esAnterior(c) ? boton('Nota', 'gs-act lb-nota', () => abrirNota(c)) : null, !LB.esAnterior(c) ? boton('Anular', 'gs-act lb-anular', () => anularComprobante(c)) : null] : [];
          const tr = fila(ff(c.fecha), LB.tituloComprobante(c), c.tercero || '', c.cuit || '', c.estacion || '', LB.SOCIEDAD_CORTA[c.sociedad] || c.sociedad || '', num(c.neto), num(c.iva), num(c.total), num(LB.vale(c) && !LB.esCredito(c) ? LB.saldoDe(c) : ''), estado, enlaces(c.adjuntos), acciones(...bs));
          tr.dataset.key = encodeURIComponent(c.id); tr.title = c.id; return tr;
        }), 'No hay comprobantes A en el período y las estaciones elegidos.'));
      if (pie) cuerpo.append(pie);
    } else {
      const ls = B.filter((r) => coincide(st.q, r.persona, r.concepto, r.id)).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.id).localeCompare(String(a.id)));
      const { ver, pie } = tramo(ls, st, pintar);
      cuerpo = el('div'); cuerpo.append(barra(puedeB() ? boton('Cargar comprobante B', 'gs-btn', () => abrirB()) : null, buscador(st, pintar, 'Buscar por persona o concepto…'), nota('Lo B lo cargan y lo ven solo Gerencia y Administrador. No entra en el libro de comprobantes A ni en sus totales.')),
        tabla(['Fecha', 'A quién se le pagó', 'Concepto', 'Rubro', 'Estación', ['Total', 'gs-num'], 'Estado', 'Documentos', ''], ver.map((r) => {
          const tr = fila(ff(r.fecha), r.persona || '', r.concepto || '', r.rubro || '', r.estacion || '', num(r.total), chip(LB.vale(r) ? 'Registrado' : 'Anulado'), enlaces(r.adjuntos), acciones(puedeB() && LB.vale(r) ? boton('Anular', 'gs-act lb-anular', () => anularB(r)) : null));
          tr.dataset.key = encodeURIComponent(r.id); tr.title = r.id; return tr;
        }), 'No hay comprobantes B en el período y las estaciones elegidos.'));
      if (pie) cuerpo.append(pie);
    }
    const foco = document.activeElement && document.activeElement.classList.contains('lb-buscar') && box.contains(document.activeElement);
    box.replaceChildren(cab, tiles, tabs, cuerpo);
    if (foco) { const i = box.querySelector('.lb-buscar'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  });
  function abrirB() {
    const v = dialogo({ titulo: 'Cargar comprobante B', sub: 'Un pago en negro, sin comprobante fiscal. Queda aparte de los comprobantes A.', boton: 'Guardar' });
    const id = nuevoId('GB');
    const iFecha = fecha(hoy(), { max: hoy() }), iPers = texto('', 120, 'Nombre de la persona o del comercio'), iConc = texto('', 160, 'Qué se pagó'), iRubro = lista(LB.RUBROS, '', 'Elegí…'), iTotal = numero(''), iObs = texto('', 300, 'Opcional'), iAdj = archivo();
    const est = estacionCtl({ total: () => LB.N(iTotal.value) });
    iTotal.addEventListener('input', () => est.refrescar());
    v.cuerpo.append(grupo(campo('Fecha *', iFecha), campo('A quién se le pagó *', iPers, 'cz-ancho2'), campo('Rubro *', iRubro)), grupo(campo('Concepto *', iConc, 'cz-ancho2'), campo('Total *', iTotal), campo('Estación *', est.sel)), est.caja, grupo(campo('Observaciones', iObs, 'cz-ancho2'), campo('Adjunto (opcional)', iAdj, 'cz-ancho2')));
    v.alEnviar(async () => {
      const datos = { fecha: iFecha.value, persona: iPers.value.trim(), concepto: iConc.value.trim(), rubro: iRubro.value, total: iTotal.value === '' ? '' : Number(iTotal.value), observaciones: iObs.value.trim() };
      const n = LB.normalizarGastoB(datos, { hoy: hoy() }); if (n.error) return n.error;
      const e = est.leer(); if (e.error) return e.error;
      const rep = LB.repetidoB(filas('gastos_b'), n.datos, id);
      const r = await confirmar({ tipo: 'agregar', titulo: 'Cargar comprobante B', accion: 'Vas a **cargar** un comprobante B.', registro: [['Fecha', ff(datos.fecha)], ['A quién se le pagó', datos.persona], ['Concepto', datos.concepto], ['Total', plata(n.datos.total)], ['Estación', e.estacion || EST.leyenda(e.imputacion)]],
        advertencias: [rep ? `Ya hay un comprobante B del ${ff(rep.fecha)} a ${rep.persona} por ${plata(rep.total)} (${rep.id}). Si es otro pago distinto, confirmá.` : ''],
        consecuencias: ['Suma al total de comprobantes B, aparte de los A.', 'Lo ven solo Gerencia y Administrador. Se puede anular.'], boton: 'Guardar' });
      if (!r) return '';
      const adjunto = await subir(iAdj, { b: true });
      const enviar = (confirma) => llamar('guardarGastoB')({ id, datos: { ...datos, ...e }, adjunto, confirma_repetido: confirma });
      try { await enviar(!!rep); } catch (ex) {
        if (!(ex && ex.details && ex.details.pedir === 'confirma_repetido')) throw ex;
        const r2 = await confirmar({ tipo: 'agregar', titulo: 'Confirmar comprobante B repetido', accion: 'Ya hay un comprobante B **igual**.', registro: [['Aviso', ex.message]], consecuencias: ['Si confirmás, se guarda como otro pago distinto.'], boton: 'Guardar igual' });
        if (!r2) return '';
        await enviar(true);
      }
      v.cerrar(); avisar(`Comprobante B guardado · ${plata(n.datos.total)}`);
      return '';
    });
  }
  const anularB = (r) => anular({ titulo: 'Anular comprobante B', accion: `Vas a **anular** el comprobante B ${r.id}.`, registro: [['Fecha', ff(r.fecha)], ['A quién se le pagó', r.persona || ''], ['Total', plata(r.total)]],
    consecuencias: [`Deja de contar: resta ${plata(r.total)} del total de comprobantes B.`, 'No se borra: queda en la lista como «Anulado», con el motivo.'], hacer: (motivo) => llamar('anularGastoB')({ id: r.id, motivo }), listo: `Comprobante B ${r.id} anulado.` });

  /* ---------- Planes de pago ---------- */
  document.querySelectorAll('#form-plan').forEach((form) => {
    const E = (n) => form.elements.namedItem(n);
    const err = form.querySelector('.lb-err'); const decir = (t) => { err.textContent = t || ''; err.hidden = !t; if (t) err.scrollIntoView({ block: 'nearest' }); };
    const ver = (k, on) => form.querySelectorAll(`[data-plan="${k}"]`).forEach((x) => { x.hidden = !on; });
    const provs = () => { const s = E('tercero_id'); const act = s.value; s.replaceChildren(new Option('Elegí…', ''), ...filas('proveedores').filter((r) => LB.vale(r) && TE.activo(r)).sort((a, b) => String(a.razon_social || '').localeCompare(String(b.razon_social || ''))).map((r) => new Option(r.razon_social || r.id, r.id))); s.value = act; if (s.value !== act) s.value = ''; };
    const pintar = () => { const t = E('acreedor_tipo').value; ver('fisco', t === 'Fisco'); ver('muni', t === 'Fisco' && E('organismo').value === 'Municipio'); ver('prov', t === 'Proveedor'); if (t === 'Proveedor') provs(); };
    form.addEventListener('change', pintar); pintar();
    if (!edita('deuda')) form.hidden = true;
    let id = nuevoId('PLF'); let enviando = false;
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault(); if (enviando) return; decir('');
      const datos = Object.fromEntries(['nombre', 'tipo', 'acreedor_tipo', 'organismo', 'municipio', 'tercero_id', 'estacion', 'capital', 'interes_total', 'tasa', 'cuotas_n', 'primer_vencimiento', 'frecuencia', 'importe_cuota', 'observaciones'].map((k) => [k, String(E(k).value || '').trim()]));
      const n = LB.normalizarPlan(datos); if (n.error) return decir(n.error);
      if (LB.esBanco(datos.nombre) || /pr[eé]stamo/i.test(datos.nombre)) return decir(`${LB.MENSAJE_BANCO}.`);
      const P = datos.acreedor_tipo === 'Proveedor' ? filas('proveedores').find((r) => r.id === datos.tercero_id) : null;
      const ac = LB.normalizarAcreedor(datos, P); if (ac.error) return decir(ac.error);
      if (!datos.estacion) return decir('Elegí la estación del plan (o «Grupo» si es de todas).');
      const cuotas = LB.cuotasDePlan(n.datos);
      const r = await confirmar({ tipo: 'agregar', titulo: 'Crear plan de pago', accion: 'Vas a **crear** un plan de pago.', registro: [['Plan', n.datos.nombre], ['Acreedor', ac.datos.acreedor], ['Capital', plata(n.datos.capital)], ['Cuotas', `${cuotas.length} de ${plata(cuotas[0].importe)} desde el ${ff(cuotas[0].vence)}`], ['Estación', datos.estacion]],
        consecuencias: ['Se arma el calendario de cuotas: cada una figura en Gastos en su vencimiento, con el rubro «Planes de pago».', 'Queda anotado en el historial. Un plan cargado no se modifica: si tiene un error, se anula y se carga de nuevo.'], boton: 'Crear plan' });
      if (!r) return undefined;
      enviando = true;
      try {
        const f = form.querySelector('input[type="file"]'); const adjunto = await subir(f);
        const res = await llamar('guardarPlan')({ id, datos, adjunto });
        avisar(`Plan ${res.id} creado · ${res.cuotas} cuotas`); form.reset(); pintar(); id = nuevoId('PLF');
      } catch (ex) { decir(motivoSrv(ex)); } finally { enviando = false; }
      return undefined;
    });
  });
  ERP.editores = ERP.editores || {};
  ERP.editores.planes_fin = () => avisar('Un plan cargado no se modifica: si tiene un error, anulalo y cargalo de nuevo. Los pagos y las reprogramaciones de cuotas se hacen desde la ficha del plan.', true);
  dash.draw('ga_planes_banco', (box) => {
    const ls = filas('planes_fin').filter((p) => LB.vale(p) && LB.planBancario(p) && enUnidad(p));
    if (!ls.length) { box.replaceChildren(); return; }
    const h = el('h3', 'te-tit', 'Planes con un banco como acreedor (histórico)');
    box.replaceChildren(h, nota('Se cargaron antes de que las deudas con bancos pasaran a GSala Finanzas. Quedan a la vista para revisarlos contra GSala: no suman a los gastos del ERP.'),
      tabla(['Plan', 'Acreedor', 'Banco', 'Estación', ['Capital', 'gs-num'], 'Cuotas', 'Primer vencimiento'], ls.map((p) => fila(p.nombre || p.id, p.acreedor || '', p.banco || '', p.estacion || '', num(p.capital), String((p.cuotas || []).length || p.cuotas_n || ''), ff(p.primer_vencimiento)))));
  });
  // los pagos de cuotas y las cargas de otras pantallas cambian el libro: se vuelve a dibujar
  redibujar();
}
