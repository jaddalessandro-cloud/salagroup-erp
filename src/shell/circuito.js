/**
 * Circuito compra → factura → pago → egreso.
 * - «Pagar» o «Cobrar» una factura la marca saldada y deja vinculado lo que corresponde:
 *   factura recibida sin orden de compra → egreso (origen_id = factura); con orden de compra → pago de la orden;
 *   pago o cobro con cheque → el cheque emitido o recibido.
 * - Desde una orden de compra, «Registrar factura» abre la factura recibida completa y la vincula a la orden.
 * - En Cuentas corrientes se marca la fila que repite una factura (no se suma dos veces).
 */
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const filas = (id) => { const d = window.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
const num = (v) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const plata = (v) => (window.SP && window.SP.$ ? window.SP.$(v) : `$ ${Math.round(v).toLocaleString('es-AR')}`);
const hoy = () => window.SP_HOY();
const fecha = (s) => (s ? `${String(s).slice(8, 10)}/${String(s).slice(5, 7)}/${String(s).slice(0, 4)}` : '');
const nuevoId = (pref) => `${pref}-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
const avisar = (t, err) => { if (window.ERP_AVISAR) window.ERP_AVISAR(t, err); };
const motivo = (e) => (window.ERP && window.ERP.motivo ? window.ERP.motivo(e) : `No se guardó: ${e.message || e}`);
const PENDIENTE = (r) => !['Pagada', 'Cobrada'].includes(r.estado) && !/anulad/i.test(r.estado || '');
const CHEQUE = ['Cheque', 'E-Cheq'];

/** Registra el pago (factura recibida) o el cobro (emitida) y crea los registros vinculados. Devuelve un resumen. */
const saldarFactura = async (r, d) => {
  const E = window.ERP; const db = await E.db(); const ahora = new Date().toISOString(); const uid = E.uid || '';
  const cobro = r.tipo === 'Emitida';
  const importe = num(r.total);
  const marca = { creado: ahora, creado_por: uid, modificado: ahora, modificado_por: uid };
  // lo que nace de la factura va a la misma estación; si la factura está repartida, con el mismo reparto
  const her = window.ERP_EST.heredar(r, importe);
  const hecho = [];
  await E.cambiarEstado('facturas', r, cobro ? 'Cobrada' : 'Pagada', { fecha_pago: d.fecha, medio_pago: d.medio, ...(d.operacion ? { operacion_pago: d.operacion } : {}) });
  hecho.push(cobro ? 'factura cobrada' : 'factura pagada');
  const texto = `${r.comprobante || 'Factura'} ${r.numero || r.id}`.trim();
  if (!cobro && importe > 0) {
    const oc = r.oc_id && filas('ordenes_compra').find((o) => o.id === r.oc_id);
    if (oc) {
      const id = nuevoId('PAG');
      const pago = { oc_id: oc.id, fecha: d.fecha, importe, medio: d.medio, ...(d.banco ? { banco: d.banco } : {}), comprobante_nro: r.numero || r.id, factura_id: r.id, estado: 'Registrado', ...marca };
      await db.doc(`data/erp/pagos_prov/${id}`).set(pago);
      await E.log(db, 'pagos_prov', id, 'Alta', `Pago de ${texto} (${r.id}) de la orden ${oc.numero || oc.id}`);
      if (E.despues && E.despues.pagos_prov) await E.despues.pagos_prov(db, { ...pago, id });
      hecho.push(`pago de la orden ${oc.numero || oc.id}`);
    } else if (!filas('egresos').some((x) => x.origen_id === r.id && !/anulad/i.test(x.estado || ''))) {
      const id = nuevoId('EGR');
      await db.doc(`data/erp/egresos/${id}`).set({
        fecha: d.fecha, concepto: `Pago ${texto}`, categoria: r.categoria || 'Proveedores', beneficiario: r.tercero || '', importe, medio: d.medio,
        ...(d.banco ? { banco: d.banco } : {}), ...her, estado: 'Pagado', origen_id: r.id, ...(r.tercero_id ? { tercero_id: r.tercero_id } : {}), ...marca,
      });
      await E.log(db, 'egresos', id, 'Alta', `Egreso generado al pagar ${texto} (${r.id})`);
      hecho.push('egreso');
    }
  }
  if (CHEQUE.includes(d.medio) && d.numero && importe > 0) {
    const id = nuevoId('CHQ');
    await db.doc(`data/erp/cheques/${id}`).set({
      direccion: cobro ? 'Recibido' : 'Emitido', beneficiario: r.tercero || '(sin dato)', fecha_emision: d.fecha, fecha_pago: d.fechaCheque || d.fecha, importe,
      banco: d.banco || '', numero: d.numero, estado: cobro ? 'Pendiente de cobro' : 'Emitido',
      estacion: her.estacion, factura_id: r.id, ...(r.tercero_id ? { tercero_id: r.tercero_id } : {}), observaciones: `${cobro ? 'Cobro' : 'Pago'} de ${texto}`, ...marca,
    });
    await E.log(db, 'cheques_reg', id, 'Alta', `Cheque ${cobro ? 'recibido' : 'emitido'} por ${texto} (${r.id})`);
    hecho.push(`cheque ${cobro ? 'recibido' : 'emitido'} n.º ${d.numero}`);
  }
  return hecho;
};

/** Formulario de pago o cobro de una factura. `listo(resumen)` se llama al terminar; `cancelar()` al desistir. */
const formPago = (r, listo, cancelar) => {
  const cobro = r.tipo === 'Emitida';
  const f = el('form', 'ci-form');
  const campo = (txt, inp, cls) => { const l = el('label', cls || null, txt); l.append(inp); return l; };
  const fp = el('input'); fp.type = 'date'; fp.required = true; fp.value = hoy();
  const mp = el('select', 'dash-select'); ['Transferencia', 'Cheque', 'E-Cheq', 'Efectivo', 'Débito automático', 'Tarjeta', 'Compensación'].forEach((m) => mp.add(new Option(m, m)));
  const op = el('input'); op.maxLength = 40; op.placeholder = 'opcional';
  const bco = el('input'); bco.maxLength = 60; bco.placeholder = cobro ? 'Banco del cheque' : 'Banco de la chequera'; bco.setAttribute('list', 'ci-bancos');
  const nro = el('input'); nro.maxLength = 30; nro.placeholder = 'Número';
  const fc = el('input'); fc.type = 'date'; fc.value = hoy();
  const lb = campo('Banco', bco, 'ci-chq'); const ln = campo('N.º de cheque *', nro, 'ci-chq'); const lf = campo('Fecha de pago del cheque', fc, 'ci-chq');
  const dl = el('datalist'); dl.id = 'ci-bancos'; [...new Set(filas('cheques_todos').map((c) => c.banco).filter(Boolean))].sort().forEach((b) => dl.append(new Option(b)));
  const ver = () => { const c = CHEQUE.includes(mp.value); [lb, ln, lf].forEach((x) => { x.style.display = c ? '' : 'none'; }); nro.required = c; };
  mp.addEventListener('change', ver);
  const oc = r.oc_id && filas('ordenes_compra').find((o) => o.id === r.oc_id);
  const que = cobro ? 'Se marca la factura como cobrada' : oc ? `Se marca la factura como pagada y se registra el pago de la orden ${oc.numero || oc.id}` : 'Se marca la factura como pagada y se genera el egreso';
  const nota = el('p', 'ci-que', `${que}. Con cheque, además queda cargado el cheque ${cobro ? 'recibido' : 'emitido'}.`);
  const ok = el('button', 'gs-btn', `Registrar ${cobro ? 'cobro' : 'pago'} de ${plata(num(r.total))}`); ok.type = 'submit';
  const no = el('button', 'gs-act', 'Cancelar'); no.type = 'button'; no.onclick = () => cancelar && cancelar();
  const err = el('p', 'ci-err'); err.style.display = 'none';
  const pie = el('div', 'ci-pie'); pie.append(ok, no);
  f.append(campo(cobro ? 'Fecha de cobro' : 'Fecha de pago', fp), campo('Medio', mp), campo('N.º de operación', op), lb, ln, lf, dl, nota, err, pie);
  ver();
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.style.display = 'none';
    const E = window.ERP; const conCheque = CHEQUE.includes(mp.value); const total = num(r.total);
    const conf = await E.confirmar({ tipo: 'agregar', titulo: cobro ? 'Registrar cobro de factura' : 'Registrar pago de factura', accion: `Vas a **registrar el ${cobro ? 'cobro' : 'pago'}** de esta factura.`,
      registro: [['Factura', `${r.comprobante || 'Factura'} ${r.numero || r.id}`.trim()], [cobro ? 'Cliente' : 'Proveedor', r.tercero || ''], ['Importe', E.plata2(total)], ['Estación', E.estacionDe(r)], [cobro ? 'Fecha de cobro' : 'Fecha de pago', fecha(fp.value)], ['Medio', mp.value], ['N.º de operación', op.value.trim()], ...(conCheque ? [['Cheque', `${bco.value.trim() || 'sin banco'} N.º ${nro.value.trim()} · ${fecha(fc.value)}`]] : [])],
      consecuencias: [`La factura pasa a **${cobro ? 'Cobrada' : 'Pagada'}**: ${cobro ? 'lo que nos deben' : 'lo que debemos'} baja ${E.plata2(total)}.`, cobro ? '' : oc ? `Se registra el pago de la orden ${oc.numero || oc.id}.` : `Se genera un egreso por ${E.plata2(total)} en ${E.estacionDe(r)}${r.imputacion ? ', con el mismo reparto de la factura' : ''}.`, conCheque ? `Queda cargado el cheque ${cobro ? 'recibido' : 'emitido'} por ${E.plata2(total)}.` : '', 'Se puede deshacer: volviendo la factura a su estado anterior (pide motivo) y anulando lo generado.'], boton: cobro ? 'Registrar cobro' : 'Registrar pago' });
    if (!conf) return;
    ok.disabled = true;
    try {
      const hecho = await saldarFactura(r, { fecha: fp.value, medio: mp.value, operacion: op.value.trim(), banco: bco.value.trim(), numero: nro.value.trim(), fechaCheque: fc.value });
      listo && listo(hecho);
    } catch (ex) { err.textContent = motivo(ex); err.style.display = ''; ok.disabled = false; }
  });
  // el foco va a la fecha al abrir, salvo que la persona ya esté escribiendo en otro campo del cuadro
  setTimeout(() => { if (!f.contains(document.activeElement)) fp.focus(); }, 50);
  return f;
};

/** Ventana chica (dialog nativo). */
const dialogo = (titulo, sub, contenido) => {
  const d = el('dialog', 'ci-dlg');
  const cab = el('div', 'ci-cab'); const t = el('div'); t.append(el('h3', null, titulo), el('p', 'ci-sub', sub));
  const x = el('button', 'cf-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.onclick = () => d.close();
  cab.append(t, x); d.append(cab, contenido);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  document.body.append(d); d.showModal();
  return d;
};

const abrirPago = (r) => {
  const cobro = r.tipo === 'Emitida';
  let d = null;
  const f = formPago(r, (hecho) => { d.close(); avisar(`${r.id}: ${hecho.join(', ')}.`); }, () => d.close());
  d = dialogo(`${cobro ? 'Cobrar' : 'Pagar'} ${r.comprobante || 'factura'} ${r.numero || ''}`.trim(), `${r.tercero || ''} · ${plata(num(r.total))}${r.vence ? ` · vence ${fecha(r.vence)}` : ''}`, f);
};

/** Abre Facturación con la factura recibida de una orden de compra ya completa. */
let ocPendiente = null;
const facturaDeOC = (oc) => {
  window.ERP.abrir('adm', 'adm-fac', true);
  setTimeout(() => {
    const f = document.querySelector('form.gs-form[data-ds="facturas"]'); if (!f) return;
    const set = (n, v) => { const e = f.elements.namedItem(n); if (e && v != null && v !== '') e.value = v; };
    set('tipo', 'Recibida'); f.elements.namedItem('tipo')?.dispatchEvent(new Event('change'));
    window.dash.draw('sel_tercero');
    const st = f.elements.namedItem('tercero');
    if (st && oc.proveedor && ![...st.options].some((o) => o.value === oc.proveedor)) st.add(new Option(oc.proveedor, oc.proveedor));
    set('tercero', oc.proveedor); set('fecha', hoy()); set('estacion', oc.estacion);
    set('categoria', oc.categoria === 'Mantenimiento' ? 'Mantenimiento' : oc.categoria === 'Servicios' ? 'Servicios' : 'Compras');
    const neto = f.elements.namedItem('neto'); if (neto && num(oc.monto)) { neto.value = num(oc.monto); neto.dispatchEvent(new Event('input', { bubbles: true })); }
    set('vence', oc.fecha_pago);
    set('observaciones', `Orden de compra ${oc.numero || oc.id}${oc.concepto ? ` · ${oc.concepto}` : ''}`);
    ocPendiente = { id: oc.id, proveedor: oc.proveedor, hasta: Date.now() + 30 * 60e3 };
    f.dispatchEvent(new Event('gs-cargado'));
    f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => f.elements.namedItem('numero')?.focus(), 300);
    avisar(`Completá el número de la factura de la orden ${oc.numero || oc.id} y guardá.`);
  }, 120);
};

export function montarCircuito() {
  const E = window.ERP;
  E.saldarFactura = saldarFactura; E.formPago = formPago; E.abrirPago = abrirPago;

  /* la factura guardada desde una orden de compra queda vinculada a ella */
  E.antes = E.antes || {}; E.despues = E.despues || {};
  const antes = E.antes.facturas; const despues = E.despues.facturas;
  E.antes.facturas = (fila, prev, editando) => {
    if (antes) antes(fila, prev, editando);
    if (!editando && ocPendiente && Date.now() < ocPendiente.hasta && fila.tipo === 'Recibida' && fila.tercero === ocPendiente.proveedor) { fila.oc_id = ocPendiente.id; }
  };
  E.despues.facturas = async (db, fila) => {
    if (despues) await despues(db, fila);
    if (fila.oc_id && ocPendiente && fila.oc_id === ocPendiente.id) {
      ocPendiente = null;
      await db.doc(`data/erp/ordenes_compra/${fila.oc_id}`).update({ factura: fila.numero || fila.id, factura_id: fila.id, modificado: new Date().toISOString(), modificado_por: E.uid || '' });
      await E.log(db, 'ordenes_compra', fila.oc_id, 'Factura vinculada', `${fila.comprobante || 'Factura'} ${fila.numero || ''} (${fila.id})`);
      avisar('Factura guardada y vinculada a la orden de compra.');
    }
  };

  /* botones en las filas de Facturación, Órdenes de compra y marca en Cuentas corrientes */
  const poner = () => {
    const puede = E.puedeEditar && E.puedeEditar('pagos_prov') && E.puedeEditar('facturas');
    if (puede) document.querySelectorAll('tbody[data-ds="facturas"] tr[data-key]').forEach((tr) => {
      const ta = tr.querySelector('td.gs-acciones'); if (!ta) return;
      const r = filas('facturas').find((x) => x.id === decodeURIComponent(tr.dataset.key));
      const ya = ta.querySelector('.ci-pagar');
      if (!r || !PENDIENTE(r) || num(r.total) <= 0) { if (ya) ya.remove(); return; }
      if (ya) return;
      const b = el('button', 'gs-ico gs-ico-txt ci-pagar', r.tipo === 'Emitida' ? 'Cobrar' : 'Pagar'); b.type = 'button';
      b.title = r.tipo === 'Emitida' ? 'Registrar el cobro' : 'Registrar el pago (genera el egreso)';
      b.addEventListener('click', (e) => { e.stopPropagation(); const fr = filas('facturas').find((x) => x.id === r.id); if (fr) abrirPago(fr); });
      ta.prepend(b);
    });
    if (puede) document.querySelectorAll('tbody[data-ds="ordenes_compra"] tr[data-key]').forEach((tr) => {
      const ta = tr.querySelector('td.gs-acciones'); if (!ta) return;
      const r = filas('ordenes_compra').find((x) => x.id === decodeURIComponent(tr.dataset.key));
      const tiene = r && (r.factura_id || filas('facturas').some((f) => f.oc_id === r.id && !/anulad/i.test(f.estado || '')));
      const ya = ta.querySelector('.ci-fac');
      if (!r || tiene || /anulad/i.test(r.estado || '')) { if (ya) ya.remove(); return; }
      if (ya) return;
      const b = el('button', 'gs-ico gs-ico-txt ci-fac', 'Registrar factura'); b.type = 'button'; b.title = 'Cargar la factura del proveedor vinculada a esta orden';
      b.addEventListener('click', (e) => { e.stopPropagation(); facturaDeOC(r); });
      ta.prepend(b);
    });
    const rep = window.SP_CTA_REPITE(filas('facturas'));
    document.querySelectorAll('tbody[data-ds="cuentas"] tr[data-key]').forEach((tr) => {
      const r = filas('cuentas').find((x) => x.id === decodeURIComponent(tr.dataset.key));
      const fid = r && rep(r); const ya = tr.querySelector('.ci-rep');
      if (!fid) { if (ya) ya.remove(); return; }
      if (ya) return;
      const s = el('span', 'ci-rep', `Repite ${fid} · no se suma`); s.title = 'Esta cuenta repite una factura cargada: el saldo se toma de la factura para no contarlo dos veces.';
      tr.querySelector('td')?.append(s);
    });
  };
  let pend = false;
  new MutationObserver(() => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; poner(); }); }).observe(document.body, { childList: true, subtree: true });
  poner();

  /* aclaración en Cuentas corrientes: para qué se usa */
  const fc = document.getElementById('form-cuentas');
  if (fc && !fc.previousElementSibling?.classList.contains('ci-ayuda')) {
    const p = el('p', 'sp-take ci-ayuda', 'Las facturas se cargan en Facturación y desde ahí se cobran o pagan. Usá Cuentas corrientes solo para saldos iniciales o deudas sin factura: si una cuenta repite una factura, se marca y no se suma dos veces.');
    fc.before(p);
  }
}
