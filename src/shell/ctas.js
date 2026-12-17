/**
 * Pagos a proveedores, cobros a clientes y cuentas corrientes calculadas (reingeniería, fase 5).
 *
 * Los dos lados son la misma cuenta mirada al revés, así que comparten el código:
 *  - pago  → comprobantes recibidos de un proveedor (Compras y Pagos › Pagos y Pendientes de pago; Proveedores › Cuentas corrientes)
 *  - cobro → comprobantes emitidos a un cliente (Facturación › Pendientes de cobro; Clientes › Cuentas corrientes)
 *
 * La cuenta corriente no se carga: se calcula con los comprobantes, las notas, los pagos o cobros y lo que quedó de las
 * cuentas cargadas a mano antes de la fase 5 (functions/lib/libro.js → pendientes, porTercero, cuentaCorriente).
 * El saldo de un proveedor es el mismo número en su ficha y en Pendientes de pago, porque sale de la misma función.
 */
import { LB, TE, el, filas, avisar, ff, hoy, plata, edita, nuevoId, enRango, enUnidad, coincide, campo, numero, texto, grupo, nota, boton, chip, enlaces,
  tabla, fila, num, acciones, tramo, tarjeta, dialogo, subir, archivo, anular, terceroCtl, pagoCtl, barra, buscador, codigoOp } from './libro-ui.js';
import { buscarTercero, adjuntar } from './lectura.js';

export const LADO = {
  pago: { tipo: 'pago', comp: 'Recibida', maestro: 'proveedores', col: 'pagos_prov', campo: 'proveedor', quien: 'proveedor', Quien: 'Proveedor', uno: 'pago', Uno: 'Pago', verbo: 'pagar', pref: 'PAG', libre: 'Anticipo', pendientes: 'compras-pend', movimientos: 'compras-pagos' },
  cobro: { tipo: 'cobro', comp: 'Emitida', maestro: 'clientes', col: 'cobros', campo: 'cliente', quien: 'cliente', Quien: 'Cliente', uno: 'cobro', Uno: 'Cobro', verbo: 'cobrar', pref: 'COB', libre: 'A cuenta', pendientes: 'fac-pend', movimientos: 'cli-ctas' },
};
let llamar = () => { throw new Error('sin servidor'); };
const confirmar = (o) => window.ERP.confirmar(o);
const puede = () => edita('pagos');
const TRAMOS = [['vencido', 'Vencido'], ['siete', 'Vence en siete días'], ['despues', 'Vence después']];

/** Lo que entra en la cuenta de un lado, con las estaciones elegidas arriba. */
export const datosDe = (L) => ({ comprobantes: filas('facturas').filter((c) => c.tipo === L.comp && enUnidad(c)), cuentas: filas('cuentas').filter(enUnidad), pagos: filas(L.col) });
/**
 * Pendientes del lado agrupados por ficha. Un comprobante viejo sin código de ficha se suma a la ficha que tiene su mismo
 * nombre (igual que hace cuentaCorriente), así el número de la ficha y el de Pendientes es el mismo.
 */
export function saldosDe(L) {
  const d = datosDe(L);
  const fichas = filas(L.maestro).filter(LB.vale);
  const porId = new Map(fichas.map((f) => [f.id, f]));
  const grupos = LB.porTercero(LB.pendientes(L.comp, d, hoy()), { anticipos: d.pagos, fichas }).map((g) => { const x = porId.get(g.tercero_id); return x ? { ...g, tercero: x.razon_social || g.tercero } : g; });
  const pend = grupos.flatMap((g) => g.filas.map((f) => ({ ...f, clave: g.clave, tercero_id: g.tercero_id, tercero: g.tercero })));
  return { pend, grupos, datos: d };
}
/** Cuenta de una ficha (la misma función que usa la lista de pendientes). */
export const cuentaDe = (L, ficha) => LB.cuentaCorriente(L.comp, ficha, datosDe(L), hoy());

/* ---------- registrar un pago o un cobro ---------- */
export function abrirPago(L, { terceroId = '', marcar = [], lectura = null } = {}) {
  // un comprobante de pago leído de una foto o un PDF: propone el proveedor, la fecha, el medio, la referencia y el importe
  const leido = lectura && lectura.d ? lectura.d : null;
  if (leido && !terceroId) { const P = buscarTercero(filas(L.maestro).filter(LB.vale), L.uno === 'pago' ? leido.receptor : leido.emisor, L.uno === 'pago' ? leido.receptor_cuit : leido.emisor_cuit); if (P) terceroId = P.id; }
  const fechaLeida = leido && [leido.fecha_pago, leido.fecha].find((x) => LB.esFecha(x) && x <= hoy());
  const medioLeido = leido && LB.MEDIOS_PAGO.find((m) => String(leido.medio_pago || '').toLowerCase().includes(m.toLowerCase()));
  const v = dialogo({ titulo: L.uno === 'pago' ? 'Registrar un pago a un proveedor' : 'Registrar un cobro de un cliente', sub: L.uno === 'pago' ? 'Un pago puede cancelar varios comprobantes, enteros o en parte. Lo que no se aplica queda como anticipo.' : 'Un cobro puede cancelar varios comprobantes, enteros o en parte. Lo que no se aplica queda a cuenta del cliente.', boton: `Registrar el ${L.uno}`, ancho: true });
  const id = nuevoId(L.pref);
  const pg = pagoCtl({ medios: LB.MEDIOS_PAGO, uno: L.uno, previo: leido ? { fecha: fechaLeida || '', medio: medioLeido || '', referencia: String(leido.numero_operacion || leido.numero || '').slice(0, 60) } : {} });
  const iImporte = numero(leido && leido.total > 0 ? LB.r2(leido.total) : ''); const iObs = texto('', 300, 'Opcional'); const iAdj = archivo();
  if (leido) adjuntar(iAdj, lectura.file);
  const lista = el('div', 'lb-aplica'); const resumen = el('p', 'tu-ya'); resumen.setAttribute('role', 'status');
  let renglones = []; let tocado = !!(leido && leido.total > 0);
  const aplicado = () => LB.r2(renglones.filter((r) => r.chk.checked).reduce((s, r) => s + LB.N(r.imp.value), 0));
  const pintarResumen = () => {
    const a = aplicado(); if (!tocado) iImporte.value = a ? a : '';
    const t = LB.N(iImporte.value); const libre = LB.r2(t - a);
    resumen.textContent = `Aplicado a comprobantes: ${plata(a)}${libre > 0.005 ? ` · queda ${L.uno === 'pago' ? 'como anticipo' : 'a cuenta'}: ${plata(libre)}` : libre < -0.005 ? ` · el importe es menor que lo aplicado (faltan ${plata(-libre)})` : ''}`;
    resumen.classList.toggle('lb-mal', libre < -0.005);
  };
  const ter = terceroCtl(L.maestro, { valor: terceroId, rotulo: `${L.Quien} *`, alCambiar: () => pintarLista(), todos: true });
  function pintarLista() {
    const f = ter.ficha();
    if (!f) { renglones = []; lista.replaceChildren(nota(`Elegí el ${L.quien} para ver sus comprobantes pendientes.`)); pintarResumen(); return; }
    const c = cuentaDe(L, f);
    renglones = c.pendientes.map((p) => {
      const chk = el('input'); chk.type = 'checkbox'; chk.checked = marcar.includes(p.id);
      const entero = p.origen !== 'comprobante';
      const imp = numero(chk.checked ? p.saldo : '', { readOnly: entero }); imp.setAttribute('aria-label', `Importe que se aplica a ${p.texto}`);
      chk.onchange = () => { imp.value = chk.checked ? p.saldo : ''; pintarResumen(); };
      imp.oninput = () => { if (imp.value !== '' && !chk.checked) chk.checked = true; pintarResumen(); };
      return { p, chk, imp };
    });
    if (!renglones.length) lista.replaceChildren(nota(`${f.razon_social} no tiene comprobantes pendientes. Si escribís un importe, queda ${L.uno === 'pago' ? 'como anticipo' : 'a cuenta'}.`));
    else lista.replaceChildren(tabla(['', 'Comprobante', 'Vence', ['Saldo', 'gs-num'], ['Se aplica', 'gs-num']], renglones.map((r) => { const td = el('td', 'gs-num'); td.append(r.imp); const c0 = el('td'); c0.append(r.chk); const t = el('td', null, r.p.texto); if (r.p.origen === 'venta') t.append(' ', chip('Sin facturar', 'naranja')); if (r.p.origen === 'cuenta') t.append(' ', chip('Cuenta anterior', 'gris')); return fila(c0, t, ff(r.p.vence), num(r.p.saldo), td); })));
    pintarResumen();
  }
  iImporte.addEventListener('input', () => { tocado = iImporte.value !== ''; pintarResumen(); });
  v.cuerpo.append(grupo(ter.nodo, ...pg.nodos.slice(0, 2)), grupo(pg.nodos[2], campo(`Importe del ${L.uno} *`, iImporte), campo('Observaciones', iObs)), lista, resumen, grupo(campo(`Adjuntar el comprobante del ${L.uno}`, iAdj, 'cz-ancho2')));
  pintarLista();
  v.alEnviar(async () => {
    const f = ter.ficha(); if (!f) return `Elegí el ${L.quien}.`;
    const p = LB.normalizarPago(pg.leer(), { hoy: hoy() }); if (p.error) return p.error.replace('del pago', `del ${L.uno}`);
    const marcados = renglones.filter((r) => r.chk.checked);
    if (marcados.some((r) => !(LB.N(r.imp.value) > 0))) return 'Falta el importe que se aplica a alguno de los comprobantes marcados.';
    const pasa = marcados.find((r) => LB.N(r.imp.value) > r.p.saldo + 0.005); if (pasa) return `Lo que se aplica a ${pasa.p.texto} supera su saldo, que es ${plata(pasa.p.saldo)}.`;
    const a = aplicado(); const importe = LB.r2(iImporte.value);
    if (!(importe > 0)) return `Marcá al menos un comprobante, o escribí el importe del ${L.uno === 'pago' ? 'anticipo' : 'cobro a cuenta'}.`;
    if (importe + 0.005 < a) return `El importe del ${L.uno} (${plata(importe)}) es menor que lo aplicado a los comprobantes (${plata(a)}).`;
    const libre = LB.r2(importe - a);
    const r = await confirmar({ tipo: 'agregar', titulo: `Registrar ${L.uno}`, accion: `Vas a **registrar** un ${L.uno} ${L.uno === 'pago' ? 'a' : 'de'} ${f.razon_social}.`,
      registro: [[L.Quien, f.razon_social], ['Importe', plata(importe)], ['Medio', `${pg.leer().medio}${pg.leer().referencia ? ` · ${pg.leer().referencia}` : ''}`], ['Fecha', ff(pg.leer().fecha)], ...marcados.map((x) => [x.p.texto, plata(x.imp.value)])],
      consecuencias: [marcados.length ? `${marcados.length === 1 ? 'El comprobante cambia' : 'Los comprobantes cambian'} de estado según lo aplicado. ${L.uno === 'pago' ? 'El gasto no se duplica: solo cambia su estado.' : ''}`.trim() : '', libre > 0.005 ? `${plata(libre)} ${L.uno === 'pago' ? 'quedan como anticipo del proveedor' : 'quedan a cuenta del cliente'}: se aplican después a otro comprobante.` : '', 'Queda anotado en el historial. Se puede anular.'], boton: `Registrar el ${L.uno}` });
    if (!r) return '';
    const adjunto = await subir(iAdj);
    const res = await llamar('registrarPago')({ tipo: L.tipo, id, tercero_id: f.id, ...pg.leer(), importe, observaciones: iObs.value.trim(), adjunto,
      aplicaciones: marcados.map((x) => (x.p.origen === 'comprobante' ? { comprobante_id: x.p.id, importe: LB.r2(x.imp.value) } : { cuenta_id: x.p.id, importe: LB.r2(x.imp.value) })) });
    v.cerrar(); avisar(`${L.Uno} ${res.id} registrado · ${plata(res.importe)}${res.sin_aplicar > 0.005 ? ` · ${plata(res.sin_aplicar)} ${L.uno === 'pago' ? 'de anticipo' : 'a cuenta'}` : ''}`);
    return '';
  });
}
/** Aplicar a comprobantes lo que un pago o un cobro tiene sin aplicar. */
export function abrirAplicar(L, p) {
  const libre = LB.sinAplicar(p); const f = filas(L.maestro).find((x) => x.id === p.tercero_id);
  const v = dialogo({ titulo: L.uno === 'pago' ? 'Aplicar un anticipo' : 'Aplicar un cobro a cuenta', sub: `${p[L.campo] || ''} · ${L.Uno} ${p.id} del ${ff(p.fecha)} · sin aplicar ${plata(libre)}`, boton: 'Aplicar' });
  const pend = f ? cuentaDe(L, f).pendientes.filter((x) => x.origen === 'comprobante') : [];
  const op = codigoOp(); // un reintento de la misma ventana no aplica dos veces
  let resto = libre;
  const rs = pend.map((x) => { const chk = el('input'); chk.type = 'checkbox'; const imp = numero(''); chk.onchange = () => { imp.value = chk.checked ? Math.min(x.saldo, Math.max(0, LB.r2(libre - rs.filter((y) => y !== r && y.chk.checked).reduce((s, y) => s + LB.N(y.imp.value), 0)))) : ''; }; const r = { x, chk, imp }; return r; });
  resto = null;
  v.cuerpo.append(pend.length ? tabla(['', 'Comprobante', 'Vence', ['Saldo', 'gs-num'], ['Se aplica', 'gs-num']], rs.map((r) => { const td = el('td', 'gs-num'); td.append(r.imp); const c0 = el('td'); c0.append(r.chk); return fila(c0, r.x.texto, ff(r.x.vence), num(r.x.saldo), td); })) : nota(`No hay comprobantes pendientes de ese ${L.quien}.`));
  v.alEnviar(async () => {
    const m = rs.filter((r) => r.chk.checked && LB.N(r.imp.value) > 0); if (!m.length) return 'Marcá al menos un comprobante y el importe que se le aplica.';
    const tot = LB.r2(m.reduce((s, r) => s + LB.N(r.imp.value), 0));
    if (tot > libre + 0.005) return `Lo que se aplica (${plata(tot)}) supera lo que el ${L.uno} tiene sin aplicar (${plata(libre)}).`;
    const pasa = m.find((r) => LB.N(r.imp.value) > r.x.saldo + 0.005); if (pasa) return `Lo que se aplica a ${pasa.x.texto} supera su saldo, que es ${plata(pasa.x.saldo)}.`;
    const r = await confirmar({ tipo: 'modificar', titulo: 'Aplicar', accion: `Vas a **aplicar** ${plata(tot)} del ${L.uno} ${p.id}.`, registro: m.map((x) => [x.x.texto, plata(x.imp.value)]), consecuencias: ['Los comprobantes cambian de estado según lo aplicado.', `Al ${L.uno} le quedan ${plata(libre - tot)} sin aplicar.`], boton: 'Aplicar' });
    if (!r) return '';
    await llamar('aplicarAnticipo')({ tipo: L.tipo, id: p.id, op, aplicaciones: m.map((x) => ({ comprobante_id: x.x.id, importe: LB.r2(x.imp.value) })) });
    v.cerrar(); avisar(`Aplicados ${plata(tot)} del ${L.uno} ${p.id}.`);
    return '';
  });
}
export const anularPago = (L, p) => anular({ titulo: `Anular ${L.uno}`, accion: `Vas a **anular** el ${L.uno} ${p.id}.`, registro: [[L.Quien, p[L.campo] || ''], ['Fecha', ff(p.fecha)], ['Importe', plata(p.importe)], ['Medio', p.medio || '']],
  consecuencias: ['Los comprobantes que cancelaba vuelven a quedar pendientes por lo que este movimiento les había aplicado.', 'No se borra: queda en la lista como «Anulado», con el motivo, tu usuario y la fecha.'], advertencias: ['Anularlo acá no revierte el movimiento de dinero.'],
  hacer: (motivo) => llamar('anularPago')({ tipo: L.tipo, id: p.id, motivo }), listo: `${L.Uno} ${p.id} anulado.` });

/** Texto de a qué se aplicó un pago o un cobro. */
const aplicadoA = (p) => {
  if (LB.pagoAnterior(p)) return p.oc_id ? `Orden ${p.oc_id} (anterior)` : '';
  const comps = new Map(filas('facturas').map((c) => [c.id, c])); const ctas = new Map(filas('cuentas').map((c) => [c.id, c]));
  return (p.aplicaciones || []).map((a) => (a.comprobante_id ? (comps.has(a.comprobante_id) ? LB.tituloComprobante(comps.get(a.comprobante_id)) : a.comprobante_id) : (ctas.has(a.cuenta_id) ? ctas.get(a.cuenta_id).comprobante || 'Cuenta anterior' : a.cuenta_id)) + ` ${plata(a.importe)}`).join(' · ');
};
/** Tabla de pagos o de cobros. */
export function tablaMovimientos(L, lista) {
  return tabla(['Fecha', L.Quien, ['Importe', 'gs-num'], 'Medio', 'Referencia', 'Aplicado a', ['Sin aplicar', 'gs-num'], 'Estado', 'Documentos', ''], lista.map((p) => {
    const libre = LB.pagoAnterior(p) ? 0 : LB.sinAplicar(p);
    const est = el('td'); est.append(chip(LB.vale(p) ? 'Registrado' : 'Anulado')); if (libre > 0.005) est.append(' ', chip(L.libre));
    const bs = puede() && LB.vale(p) && !LB.pagoAnterior(p) ? [libre > 0.005 ? boton('Aplicar', 'gs-act lb-aplicar', () => abrirAplicar(L, p)) : null, boton('Anular', 'gs-act lb-anular', () => anularPago(L, p))] : [];
    const tr = fila(ff(p.fecha), p[L.campo] || '', num(p.importe), p.medio || '', p.referencia || p.comprobante_nro || '', aplicadoA(p), num(libre > 0.005 ? libre : ''), est, enlaces(p.adjuntos), acciones(...bs));
    tr.dataset.key = encodeURIComponent(p.id); tr.title = p.id; return tr;
  }), `No hay ${L.uno}s en el período elegido.`);
}

/* ---------- pendientes (de pago o de cobro) ---------- */
export function dibujarPendientes(box, L, st, { extra, accionFila } = {}) {
  const pintar = () => window.dash.draw(box.dataset.draw);
  const { grupos } = saldosDe(L);
  const ls = grupos.filter((g) => g.saldo > 0.005 && coincide(st.q, g.tercero));
  const tot = (k) => LB.r2(grupos.reduce((s, g) => s + g[k], 0));
  const tiles = el('div', 'sp-tiles gs-tiles4');
  tiles.append(tarjeta('Vencido', plata(tot('vencido')), '', 'lb-rojo'), tarjeta('Vence en siete días', plata(tot('siete'))), tarjeta('Vence después', plata(tot('despues'))), tarjeta(L.uno === 'pago' ? 'Total pendiente de pago' : 'Total pendiente de cobro', plata(tot('saldo')), tot('anticipos') > 0.005 ? `${L.uno === 'pago' ? 'anticipos' : 'cobrado a cuenta'} sin aplicar: ${plata(tot('anticipos'))}` : `${ls.length} ${L.quien}${ls.length === 1 ? '' : (L.quien === 'proveedor' ? 'es' : 's')}`));
  const cuerpo = el('div', 'lb-grupos');
  ls.forEach((g) => {
    const d = el('details', 'sp-card lb-grupo'); d.open = st.abierto === g.clave; d.addEventListener('toggle', () => { if (d.open) st.abierto = g.clave; else if (st.abierto === g.clave) st.abierto = ''; });
    d.dataset.key = g.tercero_id || g.clave;
    const s = el('summary'); const nom = el('b', 'lb-nom', g.tercero || 'Sin nombre'); s.append(nom);
    if (!g.tercero_id) s.append(' ', chip('Sin vincular', 'gris'));
    TRAMOS.forEach(([k, t]) => { if (g[k] > 0.005) { const x = el('span', `lb-tramo lb-${k}`, `${t}: ${plata(g[k])}`); s.append(x); } });
    s.append(el('span', 'lb-saldo', plata(g.saldo)));
    if (g.anticipos > 0.005) s.append(el('span', 'lb-tramo', `${L.libre}: ${plata(g.anticipos)}`));
    d.append(s);
    d.append(tabla(['Comprobante', 'Fecha', 'Vence', ['Total', 'gs-num'], ['Saldo', 'gs-num'], '', ''], g.filas.map((f) => {
      const c = el('td', null, f.texto); if (f.origen === 'venta') c.append(' ', chip('Sin facturar', 'naranja')); if (f.origen === 'cuenta') c.append(' ', chip('Cuenta anterior', 'gris'));
      const bs = [puede() && g.tercero_id ? boton(L.uno === 'pago' ? 'Pagar' : 'Cobrar', 'gs-act lb-pagar', () => abrirPago(L, { terceroId: g.tercero_id, marcar: [f.id] })) : null, accionFila ? accionFila(f, g) : null];
      return fila(c, ff(f.fecha), ff(f.vence), num(f.total), num(f.saldo), chip(f.tramo === 'vencido' ? 'Vencido' : f.tramo === 'siete' ? 'Vence pronto' : 'A tiempo', f.tramo === 'vencido' ? 'rojo' : f.tramo === 'siete' ? 'amarillo' : 'verde'), acciones(...bs));
    })));
    if (puede() && g.tercero_id) { const p = el('p', 'lb-pie'); p.append(boton(L.uno === 'pago' ? `Pagar a ${g.tercero}` : `Registrar un cobro de ${g.tercero}`, 'gs-act', () => abrirPago(L, { terceroId: g.tercero_id, marcar: g.filas.map((f) => f.id) }))); d.append(p); }
    cuerpo.append(d);
  });
  if (!ls.length) cuerpo.append(nota(L.uno === 'pago' ? 'No hay comprobantes pendientes de pago en las estaciones elegidas.' : 'No hay comprobantes pendientes de cobro en las estaciones elegidas.'));
  const foco = document.activeElement && document.activeElement.classList.contains('lb-buscar') && box.contains(document.activeElement);
  box.replaceChildren(tiles, ...(extra ? [extra] : []), barra(buscador(st, pintar, `Buscar ${L.quien}…`), nota(L.uno === 'pago' ? 'Comprobantes de proveedores sin pagar, por vencimiento. Usa las estaciones elegidas arriba. Los gastos sin comprobante se pagan desde Gastos.' : 'Comprobantes emitidos sin cobrar y ventas a cuenta sin facturar, por vencimiento. Usa las estaciones elegidas arriba.')), cuerpo);
  if (foco) { const i = box.querySelector('.lb-buscar'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
}

/* ---------- cuentas corrientes (de proveedores o de clientes) ---------- */
export function dibujarCuentas(box, L, st) {
  const pintar = () => window.dash.draw(box.dataset.draw);
  const { grupos } = saldosDe(L);
  const porId = new Map(grupos.filter((g) => g.tercero_id).map((g) => [g.tercero_id, g]));
  const fichas = filas(L.maestro).filter(LB.vale).map((f) => ({ f, g: porId.get(f.id) || { saldo: 0, vencido: 0, siete: 0, despues: 0, anticipos: 0, neto: 0, n: 0, proximo: '' } }))
    .filter((x) => (st.todos || x.g.n > 0 || x.g.anticipos > 0.005) && coincide(st.q, x.f.razon_social, x.f.cuit)).sort((a, b) => b.g.neto - a.g.neto || String(a.f.razon_social || '').localeCompare(String(b.f.razon_social || '')));
  const sueltos = grupos.filter((g) => !g.tercero_id && g.saldo > 0.005);
  const tot = (k) => LB.r2(grupos.reduce((s, g) => s + g[k], 0));
  const tiles = el('div', 'sp-tiles gs-tiles4');
  tiles.append(tarjeta(L.uno === 'pago' ? 'Se les debe' : 'Nos deben', plata(tot('saldo')), `${grupos.filter((g) => g.saldo > 0.005).length} con saldo`), tarjeta('Vencido', plata(tot('vencido')), '', 'lb-rojo'), tarjeta(L.uno === 'pago' ? 'Anticipos sin aplicar' : 'Cobrado a cuenta sin aplicar', plata(tot('anticipos'))), tarjeta('Saldo neto', plata(tot('saldo') - tot('anticipos')), 'pendiente menos lo que quedó sin aplicar'));
  const chkTodos = el('input'); chkTodos.type = 'checkbox'; chkTodos.checked = !!st.todos; chkTodos.onchange = () => { st.todos = chkTodos.checked; pintar(); };
  const lTodos = el('label', 'tu-sin lb-todos'); lTodos.append(chkTodos, document.createTextNode(' Mostrar también los que no tienen saldo'));
  const { ver, pie } = tramo(fichas, st, pintar);
  const cuerpo = el('div', 'lb-grupos');
  ver.forEach(({ f, g }) => {
    const d = el('details', 'sp-card lb-grupo'); d.dataset.key = f.id; d.open = st.abierto === f.id;
    const s = el('summary'); s.append(el('b', 'lb-nom', f.razon_social || f.id));
    if (g.vencido > 0.005) s.append(el('span', 'lb-tramo lb-vencido', `Vencido: ${plata(g.vencido)}`));
    if (g.anticipos > 0.005) s.append(el('span', 'lb-tramo', `${L.libre}: ${plata(g.anticipos)}`));
    s.append(el('span', 'lb-saldo', plata(g.neto)));
    d.append(s);
    const llenar = () => {
      if (d.__lleno) return; d.__lleno = true;
      const c = cuentaDe(L, f);
      const cab = el('p', 'lb-pie'); cab.append(el('span', null, `${L.uno === 'pago' ? 'Recibido' : 'Emitido'}: ${plata(c.facturado)} · notas de crédito: ${plata(c.acreditado)} · ${L.uno === 'pago' ? 'pagado' : 'cobrado'}: ${plata(c.pagado)} · saldo: ${plata(c.saldo)}${c.anticipos > 0.005 ? ` · ${L.libre.toLowerCase()} sin aplicar: ${plata(c.anticipos)}` : ''} `));
      if (puede()) cab.append(boton(L.uno === 'pago' ? 'Registrar un pago' : 'Registrar un cobro', 'gs-btn lb-pagar', () => abrirPago(L, { terceroId: f.id })));
      d.append(cab);
      if (c.pendientes.length) d.append(el('h4', null, L.uno === 'pago' ? 'Pendiente de pago' : 'Pendiente de cobro'), tabla(['Comprobante', 'Fecha', 'Vence', ['Total', 'gs-num'], ['Saldo', 'gs-num'], ''], c.pendientes.map((p) => { const t = el('td', null, p.texto); if (p.origen === 'venta') t.append(' ', chip('Sin facturar', 'naranja')); if (p.origen === 'cuenta') t.append(' ', chip('Cuenta anterior', 'gris')); return fila(t, ff(p.fecha), ff(p.vence), num(p.total), num(p.saldo), chip(p.tramo === 'vencido' ? 'Vencido' : p.tramo === 'siete' ? 'Vence pronto' : 'A tiempo', p.tramo === 'vencido' ? 'rojo' : p.tramo === 'siete' ? 'amarillo' : 'verde')); })));
      const movs = c.pagos.slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
      if (movs.length) d.append(el('h4', null, L.uno === 'pago' ? 'Pagos' : 'Cobros'), tablaMovimientos(L, movs.slice(0, 60)));
      const comps = c.comprobantes.slice().sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 60);
      if (comps.length) d.append(el('h4', null, 'Comprobantes'), tabla(['Fecha', 'Comprobante', 'Estación', ['Total', 'gs-num'], ['Saldo', 'gs-num'], 'Estado'], comps.map((x) => fila(ff(x.fecha), LB.tituloComprobante(x), x.estacion || '', num(x.total), num(LB.vale(x) && !LB.esCredito(x) ? LB.saldoDe(x) : ''), chip(LB.anulado(x) ? 'Anulada' : LB.esAnterior(x) ? x.estado || 'Pendiente' : LB.estadoComprobante(x))))));
      if (!c.pendientes.length && !movs.length && !comps.length) d.append(nota('Sin movimientos.'));
    };
    d.addEventListener('toggle', () => { if (d.open) { st.abierto = f.id; llenar(); } else if (st.abierto === f.id) st.abierto = ''; });
    if (d.open) llenar();
    cuerpo.append(d);
  });
  if (!ver.length) cuerpo.append(nota(st.todos ? `No hay ${L.quien}${L.quien === 'proveedor' ? 'es' : 's'} que coincidan.` : `Ningún ${L.quien} tiene saldo en las estaciones elegidas.`));
  if (pie) cuerpo.append(pie);
  if (sueltos.length) cuerpo.append(el('h3', 'te-tit', 'Saldos sin vincular a una ficha'), nota(`Comprobantes o cuentas anteriores cuyo nombre no coincide con ningún ${L.quien} del maestro. Para cobrarlos o pagarlos, primero hay que vincularlos.`), tabla([L.Quien, ['Saldo', 'gs-num'], 'Comprobantes'], sueltos.map((g) => fila(g.tercero || 'Sin nombre', num(g.saldo), String(g.n)))));
  const foco = document.activeElement && document.activeElement.classList.contains('lb-buscar') && box.contains(document.activeElement);
  box.replaceChildren(tiles, barra(puede() ? boton(L.uno === 'pago' ? 'Registrar un pago' : 'Registrar un cobro', 'gs-btn', () => abrirPago(L)) : null, buscador(st, pintar, `Buscar ${L.quien} o CUIT…`), lTodos),
    nota(L.uno === 'pago' ? 'La cuenta de cada proveedor se calcula sola: comprobantes recibidos, menos notas de crédito, menos pagos. Es el mismo número que muestra Compras y Pagos › Pendientes de pago.' : 'La cuenta de cada cliente se calcula sola: comprobantes emitidos y ventas a cuenta, menos notas de crédito, menos cobros. Acá se registran los cobros.'), cuerpo);
  if (foco) { const i = box.querySelector('.lb-buscar'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
}

export function montarCuentas(ctx) {
  const dash = window.dash;
  llamar = (fn) => ctx.llamar(fn);
  window.ERP.cargarPago = (o) => abrirPago(LADO.pago, o || {}); // la lectura de un comprobante de pago abre esta misma ventana
  const estados = { pp: { q: '', abierto: '' }, pc: { q: '', abierto: '' }, cp: { q: '', abierto: '', lim: 0 }, cc: { q: '', abierto: '', lim: 0 }, mov: { q: '', lim: 0 } };
  dash.draw('co_pend', (box) => dibujarPendientes(box, LADO.pago, estados.pp));
  dash.draw('cc_proveedores', (box) => dibujarCuentas(box, LADO.pago, estados.cp));
  dash.draw('cc_clientes', (box) => dibujarCuentas(box, LADO.cobro, estados.cc));
  dash.draw('co_pagos', (box) => {
    const L = LADO.pago; const st = estados.mov; const pintar = () => dash.draw('co_pagos');
    const ls = filas(L.col).filter((p) => enRango(p.fecha) && coincide(st.q, p.proveedor, p.referencia, p.id)).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.id).localeCompare(String(a.id)));
    const vig = ls.filter(LB.vale); const { ver, pie } = tramo(ls, st, pintar);
    const tiles = el('div', 'sp-tiles gs-tiles4'); tiles.append(tarjeta('Pagado en el período', plata(vig.reduce((s, p) => s + LB.N(p.importe), 0)), `${vig.length} pago${vig.length === 1 ? '' : 's'}`), tarjeta('Anticipos sin aplicar', plata(filas(L.col).filter((p) => !LB.pagoAnterior(p)).reduce((s, p) => s + LB.sinAplicar(p), 0)), 'de todos los períodos'));
    const foco = document.activeElement && document.activeElement.classList.contains('lb-buscar') && box.contains(document.activeElement);
    box.replaceChildren(tiles, barra(puede() ? boton('Registrar un pago', 'gs-btn', () => abrirPago(L)) : null, buscador(st, pintar, 'Buscar por proveedor o referencia…'), nota('Pagar cambia el estado del comprobante y de su gasto: no crea otro gasto. Usa el período elegido arriba.')), tablaMovimientos(L, ver), ...(pie ? [pie] : []));
    if (foco) { const i = box.querySelector('.lb-buscar'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  });
  return estados;
}
