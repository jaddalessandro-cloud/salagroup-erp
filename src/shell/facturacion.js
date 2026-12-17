/**
 * Facturación (reingeniería, fase 5): Comprobantes emitidos · Notas de crédito y débito · Pendientes de cobro.
 *
 * Acá se registran las facturas que ya se emitieron a los clientes (el ERP no las emite ante ARCA). La sociedad emisora
 * sale de la estación; la letra se propone según la condición de IVA del cliente; punto de venta y número no se repiten
 * por sociedad y letra. Los importes no se corrigen: un comprobante emitido se anula con una nota de crédito por el total.
 * El cobro se registra en Clientes › Cuentas corrientes (o desde Pendientes de cobro) y la cuenta del cliente se calcula sola.
 */
import { EST, LB, el, filas, avisar, ff, hoy, plata, edita, nuevoId, enRango, enUnidad, coincide, campo, entrada, texto, lista, grupo, nota, boton, chip, enlaces,
  tabla, fila, num, acciones, tramo, tarjeta, dialogo, subir, archivo, terceroCtl, comprobanteCtl, barra, buscador } from './libro-ui.js';
import { abrirNota, anularComprobante, estadoDe } from './gastos.js';
import { LADO, abrirPago, dibujarPendientes } from './ctas.js';
import { barraLectura, comprobanteLeido, buscarTercero, adjuntar } from './lectura.js';

let llamar = () => { throw new Error('sin servidor'); };
const confirmar = (o) => window.ERP.confirmar(o);
const puede = () => edita('pagos');
const sumarDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Ventas especiales «a cuenta» que todavía no tienen comprobante. */
export const sinFacturar = () => filas('cuentas').filter((x) => LB.vale(x) && x.tipo === 'Cobrar' && x.origen === 'venta_especial' && x.estado === 'Pendiente');

/* ---------- cargar un comprobante emitido ---------- */
export function abrirEmitido({ clienteId = '', ventas = [], lectura = null } = {}) {
  const v = dialogo({ titulo: 'Cargar un comprobante emitido', sub: 'Una factura que ya se le emitió a un cliente. Después de guardarla, los importes no se corrigen: se anula con una nota de crédito.', boton: 'Guardar el comprobante', ancho: true });
  const id = nuevoId('FAC');
  const sugerida = (() => { const s = EST.normalizarSeleccion(window.dash.params().est || ''); return s.length === 1 ? EST.NOMBRE[s[0]] : ''; })();
  const iEst = lista(EST.IDS.map((k) => EST.NOMBRE[k]), sugerida, 'Elegí…');
  const soc = el('span', 'tu-u'); const lEst = campo('Estación que emitió *', iEst); lEst.append(soc);
  const iConcepto = lista(LB.CONCEPTOS_EMITIDOS, '', 'Elegí…');
  const iCobro = lista([['A cuenta', 'A cuenta (se cobra después)'], ['Contado', 'Contado (ya está cobrada)']], 'A cuenta');
  const cc = comprobanteCtl({ tipo: 'Emitida', clases: ['Factura'], alCambiar: () => resumir() });
  cc.iClase.closest('label').hidden = true;
  const cajaV = el('div', 'lb-ventas'); const resumen = el('p', 'tu-ya lb-suma'); resumen.setAttribute('role', 'status');
  const iObs = texto('', 300, 'Opcional'); const iAdj = archivo();
  const marcadas = new Set(ventas); let letraTocada = false; let venceTocado = false; let cobroTocado = false; let auto = false;
  cc.iLetra.addEventListener('change', () => { if (!auto) letraTocada = true; }); cc.iVence.addEventListener('input', () => { venceTocado = cc.iVence.value !== ''; });
  const ter = terceroCtl('clientes', { valor: clienteId, rotulo: 'Cliente', vacio: 'Consumidor final (solo letra B, de contado)', alCambiar: () => alCliente() });
  const pendientesDe = (cid) => (cid ? sinFacturar().filter((x) => x.tercero_id === cid).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))) : []);
  const sumaVentas = () => LB.r2(pendientesDe(ter.id()).filter((x) => marcadas.has(x.id)).reduce((s, x) => s + LB.N(x.monto), 0));
  function resumir() {
    const s = sumaVentas(); const t = cc.total();
    resumen.hidden = !s;
    resumen.textContent = s ? `Ventas a cuenta que respalda: ${plata(s)}${t > 0 && s > t + 0.005 ? ` — supera el total del comprobante (${plata(t)})` : ''}` : '';
    resumen.classList.toggle('lb-mal', t > 0 && s > t + 0.005);
  }
  function proponerVence() { const f = ter.ficha(); if (venceTocado || iCobro.value !== 'A cuenta' || !f || !(LB.N(f.plazo_pago) > 0) || !LB.esFecha(cc.iFecha.value)) return; cc.iVence.value = sumarDias(cc.iFecha.value, LB.N(f.plazo_pago)); }
  function pintarVentas() {
    const ls = pendientesDe(ter.id());
    if (!ls.length || iCobro.value !== 'A cuenta') { cajaV.replaceChildren(); resumir(); return; }
    const f = el('fieldset', 'imp-caja lb-destinos'); f.append(el('legend', null, 'Ventas «a cuenta» que respalda este comprobante'));
    ls.forEach((x) => { const l = el('label', 'imp-chk'); const c = entrada('checkbox', { checked: marcadas.has(x.id) }); c.onchange = () => { if (c.checked) marcadas.add(x.id); else marcadas.delete(x.id); resumir(); }; l.append(c, document.createTextNode(` ${ff(x.fecha)} · ${x.comprobante || x.concepto || x.origen_id || x.id} · ${x.estacion || ''} · ${plata(x.monto)}`)); f.append(l); });
    cajaV.replaceChildren(f); resumir();
  }
  function alCliente() {
    const f = ter.ficha();
    if (!letraTocada) { auto = true; cc.iLetra.value = f ? LB.letraPara(f.condicion_iva) : 'B'; cc.iLetra.dispatchEvent(new Event('change')); auto = false; }
    if (!f) iCobro.value = 'Contado'; else if (!cobroTocado) iCobro.value = 'A cuenta';
    proponerVence(); pintarVentas();
  }
  const pintarSoc = () => { const k = EST.IDS.find((x) => EST.NOMBRE[x] === iEst.value); soc.textContent = k ? `Emite: ${EST.SOCIEDAD[k]}` : ''; };
  iEst.addEventListener('change', pintarSoc); iCobro.addEventListener('change', () => { cobroTocado = true; proponerVence(); pintarVentas(); }); cc.iFecha.addEventListener('change', proponerVence);
  const leida = barraLectura({ que: 'la factura emitida', destino: 'facturas', previa: lectura, alLeer: (d, file) => {
    const campos = [], avisos = [];
    const C = buscarTercero(filas('clientes').filter(LB.vale), d.receptor, d.receptor_cuit);
    if (C) { ter.elegir(C.id); campos.push(ter.sel); } else if (d.receptor && !/consumidor final/i.test(d.receptor)) avisos.push(`«${d.receptor}»${d.receptor_cuit ? ` (CUIT ${d.receptor_cuit})` : ''} no está en el maestro de clientes: elegilo de la lista o dalo de alta en Clientes.`);
    const em = String(d.emisor || '').toLowerCase(); const estLeida = /dsb/.test(em) ? 'Shell' : /magdalena/.test(em) ? 'YPF' : '';
    if (estLeida && !iEst.value) { iEst.value = estLeida; campos.push(iEst); pintarSoc(); }
    const p = comprobanteLeido(d); delete p.clase;
    if (p.letra) letraTocada = true; if (p.vence) venceTocado = true;
    campos.push(...cc.poner(p)); adjuntar(iAdj, file); alCliente();
    return { campos, avisos };
  } });
  if (leida) v.cuerpo.append(leida);
  v.cuerpo.append(grupo(lEst, ter.nodo, campo('Concepto *', iConcepto)), grupo(campo('Cobro *', iCobro, 'cz-ancho2')), ...cc.nodos, cajaV, resumen, grupo(campo('Observaciones', iObs, 'cz-ancho2'), campo('Adjuntar el comprobante', iAdj, 'cz-ancho2')));
  pintarSoc(); alCliente();
  v.alEnviar(async () => {
    if (!iEst.value) return 'Elegí la estación que emitió el comprobante (una sola).';
    if (!iConcepto.value) return 'Elegí el concepto: Combustibles, GNC, Tienda, Servicios u Otro.';
    const k = EST.IDS.find((x) => EST.NOMBRE[x] === iEst.value); const sociedad = EST.SOCIEDAD[k];
    const d = cc.leer(); const n = LB.normalizarComprobante({ ...d, clase: 'Factura', sociedad }, 'Emitida', { hoy: hoy() }); if (n.error) return n.error;
    const f = ter.ficha(); const cobro = iCobro.value;
    if (!f && n.datos.letra === 'A') return 'Una factura A lleva un cliente del maestro (si no está, dalo de alta en Clientes).';
    if (!f && cobro === 'A cuenta') return 'Una factura a «Consumidor final» se carga como cobrada de contado: para dejarla a cuenta hace falta el cliente del maestro.';
    if (cobro === 'A cuenta' && !n.datos.vence) return 'Un comprobante a cuenta lleva vencimiento.';
    const vs = cobro === 'A cuenta' ? pendientesDe(ter.id()).filter((x) => marcadas.has(x.id)) : [];
    const sv = LB.r2(vs.reduce((s, x) => s + LB.N(x.monto), 0));
    if (sv > n.datos.total + 0.005) return `Las ventas elegidas suman ${plata(sv)} y el comprobante es de ${plata(n.datos.total)}: lo que respalda no puede superar su total.`;
    const r = await confirmar({ tipo: 'agregar', titulo: 'Guardar el comprobante emitido', accion: `Vas a **cargar** ${LB.tituloComprobante(n.datos)} emitida a ${f ? f.razon_social : 'Consumidor final'}.`,
      registro: [['Emite', `${LB.SOCIEDAD_CORTA[sociedad] || sociedad} (${iEst.value})`], ['Cliente', f ? f.razon_social : 'Consumidor final'], ['Comprobante', LB.tituloComprobante(n.datos)], ['Fecha', ff(n.datos.fecha)], ['Total', plata(n.datos.total)], ['Concepto', iConcepto.value], ['Cobro', cobro === 'Contado' ? 'Contado' : `A cuenta · vence ${ff(n.datos.vence)}`], ...(vs.length ? [['Ventas que respalda', `${vs.length} por ${plata(sv)}`]] : [])],
      consecuencias: [cobro === 'Contado' ? 'Queda «Cobrada»: no suma a la cuenta del cliente.' : 'Queda «Pendiente»: suma a la cuenta del cliente y aparece en Pendientes de cobro.', vs.length ? 'Las ventas elegidas dejan de estar «Pendientes de facturar».' : '', 'Los importes no se corrigen después: se anula con una nota de crédito por el total.'], boton: 'Guardar el comprobante' });
    if (!r) return '';
    const adjunto = await subir(iAdj);
    const res = await llamar('guardarEmitido')({ id, datos: { ...d, estacion: iEst.value, concepto: iConcepto.value, cobro, tercero_id: f ? f.id : '', ventas: vs.map((x) => x.id), observaciones: iObs.value.trim() }, adjunto });
    v.cerrar(); avisar(`${LB.tituloComprobante(n.datos)} guardada${res.estado ? ` · queda «${res.estado}»` : ''}${res.repetido ? ' (ya estaba guardada)' : ''}.`);
    return '';
  });
}
/** Elegir el comprobante emitido que corrige una nota, y abrir la carga de la nota. */
function elegirParaNota() {
  const v = dialogo({ titulo: 'Cargar una nota de crédito o de débito', sub: 'Primero elegí el comprobante emitido que corrige la nota.', boton: 'Continuar' });
  const iComp = lista([], '', 'Elegí el comprobante…');
  const emitidos = () => filas('facturas').filter((c) => c.tipo === 'Emitida' && LB.vale(c) && !LB.esNota(c) && !LB.esAnterior(c));
  const ter = terceroCtl('clientes', { rotulo: 'Cliente', vacio: 'Todos (incluye Consumidor final)', todos: true, alCambiar: () => pintar() });
  function pintar() {
    const cid = ter.id();
    const ls = emitidos().filter((c) => !cid || c.tercero_id === cid).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 200);
    iComp.replaceChildren(new Option(ls.length ? 'Elegí el comprobante…' : 'No hay comprobantes emitidos', ''));
    ls.forEach((c) => iComp.add(new Option(`${ff(c.fecha)} · ${LB.tituloComprobante(c)} · ${c.tercero || ''} · ${plata(c.total)}`, c.id)));
  }
  pintar();
  v.cuerpo.append(grupo(ter.nodo, campo('Comprobante que corrige *', iComp, 'cz-ancho2')));
  v.alEnviar(async () => { const c = emitidos().find((x) => x.id === iComp.value); if (!c) return 'Elegí el comprobante que corrige la nota.'; v.cerrar(); abrirNota(c); return ''; });
}

export function montarFacturacion(ctx) {
  const dash = window.dash;
  llamar = (fn) => ctx.llamar(fn);
  window.ERP.cargarEmitido = (o) => abrirEmitido(o || {}); // la lectura de una foto o un PDF abre esta misma ventana
  const foco = (box) => document.activeElement && document.activeElement.classList.contains('lb-buscar') && box.contains(document.activeElement);
  const volver = (box, si) => { if (si) { const i = box.querySelector('.lb-buscar'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } };
  const bloqueSinFacturar = () => {
    const ls = sinFacturar().filter(enUnidad);
    if (!ls.length) return null;
    const d = el('details', 'sp-card lb-grupo lb-sinfac'); const s = el('summary'); s.append(el('b', 'lb-nom', `Pendientes de facturar: ${ls.length} venta${ls.length === 1 ? '' : 's'} a cuenta`), el('span', 'lb-saldo', plata(ls.reduce((t, x) => t + LB.N(x.monto), 0)))); d.append(s);
    d.append(tabla(['Fecha', 'Cliente', 'Venta', 'Estación', ['Importe', 'gs-num'], ''], ls.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).map((x) => fila(ff(x.fecha), x.tercero || '', x.comprobante || x.concepto || x.origen_id || x.id, x.estacion || '', num(x.monto), acciones(puede() && x.tercero_id ? boton('Facturar', 'gs-act lb-facturar', () => abrirEmitido({ clienteId: x.tercero_id, ventas: [x.id] })) : null)))));
    return d;
  };

  /* ---------- Comprobantes emitidos ---------- */
  const se = { q: '', lim: 0 };
  dash.draw('fa_emitidos', (box) => {
    const pintar = () => dash.draw('fa_emitidos');
    const todos = filas('facturas').filter((c) => c.tipo === 'Emitida' && !LB.esNota(c) && enUnidad(c) && enRango(c.fecha));
    const vig = todos.filter(LB.vale);
    const neto = (c) => LB.r2(LB.N(c.total) - LB.acreditadoDe(c));
    const emitido = LB.r2(vig.reduce((s, c) => s + neto(c), 0));
    const saldo = LB.r2(vig.filter((c) => !LB.esAnterior(c)).reduce((s, c) => s + LB.saldoDe(c), 0));
    const sf = sinFacturar().filter(enUnidad);
    const tiles = el('div', 'sp-tiles gs-tiles4');
    tiles.append(tarjeta('Emitido en el período', plata(emitido), `${vig.length} comprobante${vig.length === 1 ? '' : 's'} · ya descontadas las notas de crédito`), tarjeta('Cobrado', plata(emitido - saldo)), tarjeta('Pendiente de cobro', plata(saldo), 'de lo emitido en el período'),
      tarjeta('Pendientes de facturar', String(sf.length), sf.length ? `ventas a cuenta por ${plata(sf.reduce((s, x) => s + LB.N(x.monto), 0))}` : 'no hay ventas a cuenta sin comprobante', sf.length ? 'lb-rojo' : ''));
    const ls = todos.filter((c) => coincide(se.q, LB.tituloComprobante(c), c.tercero, c.cuit, c.id)).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.id).localeCompare(String(a.id)));
    const { ver, pie } = tramo(ls, se, pintar);
    const t = tabla(['Fecha', 'Comprobante', 'Emite', 'Estación', 'Cliente', 'Concepto', ['Total', 'gs-num'], ['Saldo', 'gs-num'], 'Vence', 'Estado', 'Documentos', ''], ver.map((c) => {
      const vieja = LB.esAnterior(c); const e = estadoDe(c); const est = el('td'); est.append(chip(e)); if (vieja) est.append(' ', chip('Anterior', 'gris'));
      const sal = LB.vale(c) && !vieja ? LB.saldoDe(c) : 0;
      const bs = puede() && LB.vale(c) && !vieja ? [sal > 0.005 && c.tercero_id ? boton('Cobrar', 'gs-act lb-pagar', () => abrirPago(LADO.cobro, { terceroId: c.tercero_id, marcar: [c.id] })) : null, boton('Nota', 'gs-act lb-nota', () => abrirNota(c)), boton('Anular', 'gs-act lb-anular', () => anularComprobante(c))] : [];
      const tr = fila(ff(c.fecha), LB.tituloComprobante(c), LB.SOCIEDAD_CORTA[c.sociedad] || c.sociedad || '', c.estacion || '', c.tercero || c.cliente || '', c.concepto || '', num(c.total), num(LB.vale(c) && !vieja ? sal : ''), ff(c.vence), est, enlaces(c.adjuntos), acciones(...bs));
      tr.dataset.key = encodeURIComponent(c.id); tr.title = c.id; return tr;
    }), 'No hay comprobantes emitidos en el período y las estaciones elegidos.');
    const f = foco(box);
    box.replaceChildren(tiles, barra(puede() ? boton('Cargar un comprobante emitido', 'gs-btn', () => abrirEmitido()) : null, buscador(se, pintar, 'Buscar por número, cliente o CUIT…')),
      nota('Se registran las facturas ya emitidas. El cobro se registra en Clientes › Cuentas corrientes o con «Cobrar». Un comprobante emitido se anula con una nota de crédito por el total.'), t, ...(pie ? [pie] : []));
    volver(box, f);
  });

  /* ---------- Notas de crédito y débito (emitidas) ---------- */
  const sn = { q: '', lim: 0 };
  dash.draw('fa_notas', (box) => {
    const pintar = () => dash.draw('fa_notas');
    const comps = new Map(filas('facturas').map((c) => [c.id, c]));
    const todas = filas('facturas').filter((c) => c.tipo === 'Emitida' && LB.esNota(c) && enUnidad(c) && enRango(c.fecha));
    const vig = todas.filter(LB.vale);
    const tot = (fn) => LB.r2(vig.filter(fn).reduce((s, c) => s + LB.N(c.total), 0));
    const tiles = el('div', 'sp-tiles gs-tiles4');
    tiles.append(tarjeta('Notas de crédito', plata(tot(LB.esCredito)), `${vig.filter(LB.esCredito).length} en el período · restan de lo emitido`), tarjeta('Notas de débito', plata(tot(LB.esDebito)), `${vig.filter(LB.esDebito).length} en el período · suman a lo emitido`));
    const ls = todas.filter((c) => coincide(sn.q, LB.tituloComprobante(c), c.tercero, c.id)).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.id).localeCompare(String(a.id)));
    const { ver, pie } = tramo(ls, sn, pintar);
    const t = tabla(['Fecha', 'Nota', 'Emite', 'Cliente', 'Corrige a', ['Total', 'gs-num'], ['Saldo', 'gs-num'], 'Estado', 'Documentos', ''], ver.map((c) => {
      const o = comps.get(c.aplica_a);
      const tr = fila(ff(c.fecha), LB.tituloComprobante(c), LB.SOCIEDAD_CORTA[c.sociedad] || c.sociedad || '', c.tercero || '', o ? LB.tituloComprobante(o) : c.aplica_a || '', num(c.total), num(LB.vale(c) && LB.esDebito(c) ? LB.saldoDe(c) : ''), chip(estadoDe(c)), enlaces(c.adjuntos),
        acciones(puede() && LB.vale(c) && LB.esDebito(c) && LB.saldoDe(c) > 0.005 && c.tercero_id ? boton('Cobrar', 'gs-act lb-pagar', () => abrirPago(LADO.cobro, { terceroId: c.tercero_id, marcar: [c.id] })) : null, puede() && LB.vale(c) ? boton('Anular', 'gs-act lb-anular', () => anularComprobante(c)) : null));
      tr.dataset.key = encodeURIComponent(c.id); tr.title = c.id; return tr;
    }), 'No hay notas de crédito ni de débito emitidas en el período y las estaciones elegidos.');
    const f = foco(box);
    box.replaceChildren(tiles, barra(puede() ? boton('Cargar una nota', 'gs-btn', () => elegirParaNota()) : null, buscador(sn, pintar, 'Buscar por número o cliente…')),
      nota('Notas sobre comprobantes emitidos. La de crédito no puede superar el saldo del comprobante; por el total, lo anula. Las notas de los proveedores están en Gastos › Comprobantes A y B.'), t, ...(pie ? [pie] : []));
    volver(box, f);
  });

  /* ---------- Pendientes de cobro ---------- */
  const sp = { q: '', abierto: '' };
  dash.draw('fa_pend', (box) => dibujarPendientes(box, LADO.cobro, sp, { extra: bloqueSinFacturar(),
    accionFila: (f, g) => (f.origen === 'venta' && puede() && g.tercero_id ? boton('Facturar', 'gs-act lb-facturar', () => abrirEmitido({ clienteId: g.tercero_id, ventas: [f.id] })) : null) }));
}
