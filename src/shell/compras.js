/**
 * Compras y Pagos › Órdenes de compra y Recepciones (reingeniería, fase 5).
 *
 * La compra es una cadena: orden → recepción (con su remito) → comprobante del proveedor → pago.
 * El comprobante se carga desde la recepción con «Cargar comprobante»: el servidor lo anota en el libro y crea el gasto
 * (uno solo, con origen «Compra»). Acá no se tipea el gasto. Pagos y Pendientes de pago están en ctas.js.
 */
import { PRODUCTOS } from '../../functions/lib/cierre.js';
import { EST, LB, TE, el, filas, avisar, ff, hoy, plata, edita, nuevoId, motivoSrv, enUnidad, coincide, campo, entrada, numero, fecha, texto, lista, grupo, nota, boton, chip, enlaces,
  tabla, fila, num, acciones, tramo, tarjeta, dialogo, subir, archivo, anular, terceroCtl, comprobanteCtl, pagoCtl, barra, buscador } from './libro-ui.js';
import { barraLectura, comprobanteLeido, adjuntar } from './lectura.js';

const LIQUIDOS = PRODUCTOS.filter((p) => p !== 'GNC' && p !== 'Lubricantes');
const UNIDAD_DE = { 'Combustibles líquidos': 'Litros', GNC: 'm³', Tienda: 'Unidades', 'Lubricantes e insumos': 'Unidades', Mantenimiento: 'Servicio', Servicios: 'Servicio', Otro: 'Unidades' };
let llamar = () => { throw new Error('sin servidor'); };
const confirmar = (o) => window.ERP.confirmar(o);
const puede = () => edita('pagos');
const cant = (v) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(LB.N(v));
const numeroDe = (o) => (o.numero ? `Orden ${o.numero}` : `Orden ${o.id}`);
const recepcionesDe = (o) => filas('recepciones').filter((r) => r.oc_id === o.id);
const productos = (o) => (Array.isArray(o.renglones) ? o.renglones.map((r) => `${r.producto} ${cant(r.cantidad)} ${r.unidad}`).join(' · ') : o.concepto || '');
const recibeAun = (o) => !LB.ordenAnterior(o) && LB.vale(o) && ['Emitida', 'Recibida en parte'].includes(o.estado);

/* ---------- orden de compra ---------- */
export function abrirOrden(o) {
  const v = dialogo({ titulo: o ? `Modificar ${numeroDe(o).toLowerCase()}` : 'Nueva orden de compra', sub: 'La orden es obligatoria para combustibles, GNC y tienda. El número lo pone el sistema. Mientras está en borrador se puede modificar.', boton: 'Guardar borrador', ancho: true });
  const id = o ? o.id : nuevoId('OC');
  const iFecha = fecha(o ? o.fecha : hoy(), { max: hoy() });
  const ter = terceroCtl('proveedores', { valor: o ? o.tercero_id : '', rotulo: 'Proveedor *' });
  const iCat = lista(LB.CATEGORIAS_OC, o ? o.categoria : '', 'Elegí…');
  const iEntrega = fecha(o ? o.entrega : '');
  const iObs = texto(o ? o.observaciones : '', 300, 'Opcional');
  const sugerida = EST.normalizarSeleccion(window.dash.params().est || '');
  const marcadas = new Set(o && Array.isArray(o.destinos) ? o.destinos : sugerida.length === 1 ? sugerida : []);
  const fEst = el('fieldset', 'imp-caja lb-destinos'); fEst.append(el('legend', null, 'Estación de destino * (una o más)'));
  const cajaE = el('div', 'imp-est'); fEst.append(cajaE);
  EST.IDS.forEach((k) => { const l = el('label', 'imp-chk'); const c = entrada('checkbox', { value: k, checked: marcadas.has(k) }); c.onchange = () => { if (c.checked) marcadas.add(k); else marcadas.delete(k); }; l.append(c, document.createTextNode(` ${EST.NOMBRE[k]}`)); cajaE.append(l); });
  let rs = o && Array.isArray(o.renglones) && o.renglones.length ? o.renglones.map((r) => ({ ...r })) : [{ producto: '', cantidad: '', unidad: '', precio: '' }];
  const cajaR = el('div', 'lb-renglones'); const total = el('p', 'tu-ya lb-suma'); total.setAttribute('role', 'status');
  const sumar = () => { total.textContent = `Total estimado de la orden: ${plata(LB.totalRenglones(rs))}`; };
  function pintarRenglones() {
    const cat = iCat.value; const uni = UNIDAD_DE[cat] || 'Unidades';
    const trs = rs.map((r, i) => {
      let iProd;
      if (cat === 'Combustibles líquidos') { iProd = lista(LIQUIDOS, LIQUIDOS.includes(r.producto) ? r.producto : '', 'Elegí el combustible…'); if (!LIQUIDOS.includes(r.producto)) r.producto = ''; } else if (cat === 'GNC') { r.producto = 'GNC'; iProd = entrada('text', { value: 'GNC', readOnly: true }); } else iProd = texto(r.producto, 80, 'Producto o servicio');
      iProd.setAttribute('aria-label', `Producto del renglón ${i + 1}`);
      if (!r.unidad) r.unidad = uni;
      const iCant = numero(r.cantidad, { step: 'any' }); iCant.setAttribute('aria-label', `Cantidad del renglón ${i + 1}`);
      const iUni = lista(LB.UNIDADES, r.unidad); iUni.setAttribute('aria-label', `Unidad del renglón ${i + 1}`);
      const iPre = numero(r.precio, { step: 'any' }); iPre.setAttribute('aria-label', `Precio estimado del renglón ${i + 1}`);
      const sub = el('td', 'gs-num', plata(LB.r2(LB.N(r.cantidad) * LB.N(r.precio))));
      const al = () => { r.producto = iProd.value.trim(); r.cantidad = iCant.value; r.unidad = iUni.value; r.precio = iPre.value; sub.textContent = plata(LB.r2(LB.N(r.cantidad) * LB.N(r.precio))); sumar(); };
      [iProd, iCant, iUni, iPre].forEach((x) => { x.addEventListener('input', al); x.addEventListener('change', al); });
      const q = rs.length > 1 ? boton('Quitar', 'gs-act', () => { rs.splice(i, 1); pintarRenglones(); }) : null;
      return fila(iProd, iCant, iUni, iPre, sub, acciones(q));
    });
    const mas = boton('Agregar un renglón', 'gs-act lb-mas-r', () => { if (rs.length >= LB.MAX_RENGLONES) return; rs.push({ producto: '', cantidad: '', unidad: '', precio: '' }); pintarRenglones(); });
    cajaR.replaceChildren(tabla(['Producto *', 'Cantidad *', 'Unidad *', 'Precio estimado *', ['Subtotal', 'gs-num'], ''], trs), cat === 'GNC' ? '' : mas);
    sumar();
  }
  iCat.addEventListener('change', () => { const uni = UNIDAD_DE[iCat.value] || 'Unidades'; rs.forEach((r) => { r.unidad = uni; }); pintarRenglones(); });
  v.cuerpo.append(grupo(campo('Fecha *', iFecha), ter.nodo, campo('Categoría *', iCat)), fEst, cajaR, total, grupo(campo('Entrega esperada', iEntrega), campo('Observaciones', iObs, 'cz-ancho')));
  pintarRenglones();
  let emitir = false;
  if (!o || o.estado === 'Borrador') { const b = boton('Guardar y emitir', 'gs-btn lb-emitir', () => { emitir = true; v.f.requestSubmit(); }); v.pie.insertBefore(b, v.pie.children[1]); }
  v.alEnviar(async () => {
    const emite = emitir; emitir = false;
    const f = ter.ficha(); if (!f) return 'Elegí el proveedor (si no está, dalo de alta en Proveedores).';
    if (!LB.esFecha(iFecha.value) || iFecha.value > hoy()) return 'Falta la fecha de la orden (no puede ser futura).';
    if (!iCat.value) return 'Elegí la categoría de la compra.';
    const sinPrecio = rs.findIndex((r) => r.precio === '' || r.precio == null); if (sinPrecio >= 0 && String(rs[sinPrecio].producto || '').trim()) return `Renglón ${sinPrecio + 1}: falta el precio estimado.`;
    const n = LB.normalizarRenglones(rs.map((r) => ({ ...r, cantidad: r.cantidad === '' ? '' : Number(r.cantidad), precio: Number(r.precio) }))); if (n.error) return n.error;
    const ests = EST.IDS.filter((k) => marcadas.has(k)); if (!ests.length) return 'Marcá la estación de destino (una o más).';
    if (iEntrega.value && iEntrega.value < iFecha.value) return 'La entrega esperada no puede ser anterior a la fecha de la orden.';
    const monto = LB.totalRenglones(n.renglones);
    const r = await confirmar({ tipo: o ? 'modificar' : 'agregar', titulo: emite ? 'Emitir la orden de compra' : 'Guardar la orden en borrador', accion: emite ? `Vas a **emitir** una orden de compra a ${f.razon_social}.` : `Vas a **guardar en borrador** una orden de compra a ${f.razon_social}.`,
      registro: [['Proveedor', f.razon_social], ['Categoría', iCat.value], ...n.renglones.map((x) => [x.producto, `${cant(x.cantidad)} ${x.unidad} a ${plata(x.precio)}`]), ['Total estimado', plata(monto)], ['Destino', ests.map((k) => EST.NOMBRE[k]).join(' + ')]],
      consecuencias: [emite ? 'Queda «Emitida»: ya se le pueden cargar recepciones y deja de poder modificarse.' : 'Queda en «Borrador»: se puede modificar y todavía no admite recepciones.', 'La orden no es un gasto: el gasto nace cuando se carga el comprobante del proveedor.'], boton: emite ? 'Emitir la orden' : 'Guardar borrador' });
    if (!r) return '';
    const res = await llamar('ordenCompra')({ accion: emite ? 'emitir' : 'guardar', id, ...(o ? {} : { nueva: true }), datos: { fecha: iFecha.value, tercero_id: f.id, categoria: iCat.value, renglones: n.renglones, estaciones: ests, entrega: iEntrega.value, observaciones: iObs.value.trim() } });
    v.cerrar(); avisar(`Orden ${res.numero} ${res.estado === 'Emitida' ? 'emitida' : 'guardada en borrador'} · total estimado ${plata(res.monto)}`);
    return '';
  });
}
async function emitirOrden(o) {
  const r = await confirmar({ tipo: 'modificar', titulo: 'Emitir la orden de compra', accion: `Vas a **emitir** la ${numeroDe(o).toLowerCase()}.`, registro: [['Proveedor', o.proveedor || ''], ['Productos', productos(o)], ['Total estimado', plata(o.monto)], ['Destino', o.estacion || '']], consecuencias: ['Queda «Emitida»: ya se le pueden cargar recepciones y deja de poder modificarse.'], boton: 'Emitir la orden' });
  if (!r) return;
  try { await llamar('ordenCompra')({ accion: 'emitir', id: o.id }); avisar(`${numeroDe(o)} emitida.`); } catch (ex) { avisar(motivoSrv(ex), true); }
}
async function cerrarOrden(o) {
  const entera = o.estado === 'Recibida';
  const r = await confirmar({ tipo: 'modificar', titulo: 'Cerrar la orden de compra', accion: `Vas a **cerrar** la ${numeroDe(o).toLowerCase()}.`, registro: [['Proveedor', o.proveedor || ''], ['Productos', productos(o)], ['Estado', o.estado]],
    consecuencias: ['Una orden cerrada ya no admite recepciones.', entera ? '' : 'No se recibió entera: hace falta el motivo del cierre.'], motivo: !entera, boton: 'Cerrar la orden' });
  if (!r) return;
  try { await llamar('ordenCompra')({ accion: 'cerrar', id: o.id, motivo: r.motivo || '' }); avisar(`${numeroDe(o)} cerrada.`); } catch (ex) { avisar(motivoSrv(ex), true); }
}
const anularOrden = (o) => anular({ titulo: 'Anular la orden de compra', accion: `Vas a **anular** la ${numeroDe(o).toLowerCase()}.`, registro: [['Proveedor', o.proveedor || ''], ['Productos', productos(o)], ['Total estimado', plata(o.monto)]],
  consecuencias: ['No se borra: queda en la lista como «Anulada», con el motivo, tu usuario y la fecha.', 'Una orden con recepciones no se anula: se cierra.'], hacer: (motivo) => llamar('ordenCompra')({ accion: 'anular', id: o.id, motivo }), listo: `${numeroDe(o)} anulada.` });

/* ---------- recepción ---------- */
export function abrirRecepcion(orden) {
  const abiertas = filas('ordenes_compra').filter(recibeAun).sort((a, b) => String(b.numero || '').localeCompare(String(a.numero || '')));
  const v = dialogo({ titulo: 'Cargar una recepción', sub: 'Lo que llegó de una orden emitida, con su remito. Una orden puede tener varias recepciones.', boton: 'Guardar la recepción', ancho: true });
  const id = nuevoId('REC');
  const iOrden = lista(abiertas.map((o) => [o.id, `${numeroDe(o)} · ${o.proveedor || ''} · ${o.concepto || ''}`.slice(0, 110)]), orden ? orden.id : '', 'Elegí la orden…');
  const cuerpo = el('div'); let leer = null; let personal = null;
  v.cuerpo.append(grupo(campo('Orden de compra *', iOrden, 'cz-ancho')), cuerpo);
  if (!abiertas.length) cuerpo.append(nota('No hay órdenes emitidas esperando mercadería. Primero se emite la orden en Compras y Pagos › Órdenes de compra.'));
  function pintar() {
    const o = abiertas.find((x) => x.id === iOrden.value); leer = null;
    if (!o) { cuerpo.replaceChildren(abiertas.length ? nota('Elegí la orden de compra que se está recibiendo.') : nota('No hay órdenes emitidas esperando mercadería. Primero se emite la orden en Compras y Pagos › Órdenes de compra.')); return; }
    const otras = recepcionesDe(o); const ya = LB.recibidoDe(o, otras);
    const destinos = (Array.isArray(o.destinos) && o.destinos.length ? o.destinos : EST.estacionesDe(o.estacion).ids || []).map((k) => EST.NOMBRE[k]).filter(Boolean);
    const ahora = new Date(); const hh = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
    const iFecha = fecha(hoy(), { max: hoy(), min: o.fecha || '' }); const iHora = entrada('time', { value: hh });
    const iEst = lista(destinos, destinos.length === 1 ? destinos[0] : '', destinos.length === 1 ? null : 'Elegí…');
    const iRemito = texto('', 40, 'Como figura en el remito');
    const ins = o.renglones.map((x, i) => { const falta = Math.max(0, LB.r2(LB.N(x.cantidad) - ya[i])); const inp = numero(falta > 0 ? falta : '', { step: 'any' }); inp.setAttribute('aria-label', `Cantidad recibida de ${x.producto}`); return inp; });
    const lRec = el('label', 'cz-ancho2', 'Recibió *'); const cajaRec = el('span'); lRec.append(cajaRec);
    let iRec = null;
    const pintarRec = () => {
      if (!personal) { cajaRec.replaceChildren(el('span', 'tu-u', 'Cargando el personal…')); iRec = null; return; }
      const ls = iEst.value ? personal[iEst.value] || [] : [];
      if (!iEst.value) { iRec = null; cajaRec.replaceChildren(el('span', 'tu-u', 'Elegí primero la estación.')); return; }
      if (ls.length) { iRec = lista(ls.map((p) => [p.id, p.nombre]), '', 'Elegí…'); iRec.dataset.modo = 'legajo'; cajaRec.replaceChildren(iRec); } else { iRec = texto('', 80, 'Nombre y apellido'); iRec.dataset.modo = 'texto'; cajaRec.replaceChildren(iRec, el('span', 'tu-u', 'Esa estación no tiene legajos activos en RRHH: escribí el nombre.')); }
    };
    iEst.addEventListener('change', pintarRec);
    const iMotivo = texto('', 300, 'Por qué llegó más de lo pedido'); const lMotivo = campo('Motivo de la diferencia *', iMotivo, 'cz-ancho'); const gMotivo = grupo(lMotivo); gMotivo.hidden = true;
    const aviso = el('p', 'tu-ya lb-suma'); aviso.setAttribute('role', 'status');
    const renglones = () => ins.map((inp, i) => ({ i, cantidad: inp.value === '' ? '' : Number(inp.value) }));
    const revisar = () => {
      const dif = LB.diferenciaRecepcion(o, otras, renglones().filter((x) => x.cantidad !== '' && x.cantidad > 0));
      const de = dif.filas.filter((f) => f.dif > 0.005); const menos = dif.filas.filter((f) => f.dif < -0.005);
      gMotivo.hidden = !dif.pideMotivo;
      aviso.textContent = de.length ? `Llega de más: ${de.map((f) => `${f.producto} ${cant(f.dif)} ${f.unidad}`).join(' · ')}${dif.pideMotivo ? ' — supera el 2 %: hace falta el motivo.' : ' (dentro del 2 %).'}` : menos.length ? `Queda por recibir: ${menos.map((f) => `${f.producto} ${cant(-f.dif)} ${f.unidad}`).join(' · ')}.` : dif.filas.length ? 'Con esta recepción la orden queda recibida entera.' : '';
      aviso.classList.toggle('lb-mal', dif.pideMotivo);
      return dif;
    };
    ins.forEach((x) => x.addEventListener('input', revisar));
    const iObs = texto('', 300, 'Opcional'); const iAdj = archivo();
    cuerpo.replaceChildren(
      nota(`${o.proveedor || ''} · ${o.categoria || ''} · destino ${o.estacion || ''} · ${otras.filter(LB.vale).length ? `${otras.filter(LB.vale).length} recepción(es) ya cargada(s)` : 'todavía sin recepciones'}`),
      grupo(campo('Fecha *', iFecha), campo('Hora *', iHora), campo('Estación de descarga *', iEst), campo('Número de remito *', iRemito)),
      tabla(['Producto', ['Pedido', 'gs-num'], ['Ya recibido', 'gs-num'], ['Falta', 'gs-num'], 'Recibido ahora *', 'Unidad'], o.renglones.map((x, i) => fila(x.producto, el('td', 'gs-num', cant(x.cantidad)), el('td', 'gs-num', cant(ya[i])), el('td', 'gs-num', cant(Math.max(0, LB.r2(LB.N(x.cantidad) - ya[i])))), ins[i], x.unidad))),
      aviso, gMotivo, grupo(lRec, campo('Observaciones', iObs, 'cz-ancho2')), grupo(campo('Adjuntar el remito', iAdj, 'cz-ancho2')));
    pintarRec(); revisar();
    if (!personal) llamar('personalRecepcion')({}).then((r) => { personal = (r && r.personal) || {}; pintarRec(); }).catch(() => { personal = {}; pintarRec(); });
    leer = async () => {
      if (!LB.esFecha(iFecha.value) || iFecha.value > hoy()) return 'Falta la fecha de la recepción (no puede ser futura).';
      if (o.fecha && iFecha.value < o.fecha) return 'La recepción no puede ser anterior a la fecha de la orden.';
      if (!/^\d{2}:\d{2}$/.test(iHora.value)) return 'Falta la hora de la recepción.';
      if (!iEst.value) return 'Elegí la estación donde se descargó.';
      if (iRemito.value.replace(/[^A-Za-z0-9]/g, '').length < 2) return 'Falta el número de remito.';
      const rr = renglones(); if (!rr.some((x) => x.cantidad !== '' && x.cantidad > 0)) return 'Cargá la cantidad recibida de al menos un renglón.';
      if (!iRec) return 'Falta quién recibió.';
      const legajo = iRec.dataset.modo === 'legajo';
      if (legajo && !iRec.value) return 'Elegí quién recibió, de la lista del personal de la estación.';
      if (!legajo && iRec.value.trim().length < 3) return 'Falta el nombre de quien recibió.';
      const dif = revisar();
      if (dif.pideMotivo && iMotivo.value.trim().length < LB.MOTIVO_MIN) return `Lo recibido supera en más del 2 % lo que faltaba de la orden: escribí el motivo de la diferencia (al menos ${LB.MOTIVO_MIN} letras).`;
      const dados = rr.filter((x) => x.cantidad !== '' && x.cantidad > 0);
      const estadoDespues = LB.estadoOrden(o, [...otras, { id, oc_id: o.id, estado: 'Registrada', renglones: dados }]);
      const quien = legajo ? iRec.options[iRec.selectedIndex].text : iRec.value.trim();
      const r = await confirmar({ tipo: 'agregar', titulo: 'Guardar la recepción', accion: `Vas a **cargar** una recepción de la ${numeroDe(o).toLowerCase()}.`,
        registro: [['Proveedor', o.proveedor || ''], ['Remito', iRemito.value.trim()], ['Cuándo y dónde', `${ff(iFecha.value)} ${iHora.value} · ${iEst.value}`], ...dados.map((x) => [o.renglones[x.i].producto, `${cant(x.cantidad)} ${o.renglones[x.i].unidad}`]), ['Recibió', quien]],
        consecuencias: [`La orden queda «${estadoDespues}».`, 'Todavía no hay gasto: nace cuando se carga el comprobante del proveedor, con «Cargar comprobante».'], advertencias: [dif.pideMotivo ? `Llega más de lo pedido (más del 2 %). Motivo: ${iMotivo.value.trim()}` : ''], boton: 'Guardar la recepción' });
      if (!r) return '';
      const adjunto = await subir(iAdj);
      const res = await llamar('guardarRecepcion')({ id, oc_id: o.id, fecha: iFecha.value, hora: iHora.value, estacion: iEst.value, remito: iRemito.value.trim(), renglones: rr, ...(legajo ? { recibio_id: iRec.value } : { recibio: iRec.value.trim() }), motivo_diferencia: iMotivo.value.trim(), observaciones: iObs.value.trim(), adjunto });
      v.cerrar(); avisar(`Recepción cargada${res.estado_orden ? ` · la orden queda «${res.estado_orden}»` : ''}. Cuando llegue la factura, usá «Cargar comprobante».`);
      return '';
    };
  }
  iOrden.addEventListener('change', pintar); pintar();
  v.alEnviar(async () => (leer ? leer() : 'Elegí la orden de compra.'));
}
const anularRecepcion = (r) => anular({ titulo: 'Anular la recepción', accion: `Vas a **anular** la recepción del remito ${r.remito || ''}.`, registro: [['Proveedor', r.proveedor || ''], ['Orden', r.oc_numero || r.oc_id || ''], ['Fecha', `${ff(r.fecha)} ${r.hora || ''}`], ['Estación', r.estacion || ''], ['Recibido', (r.renglones || []).map((x) => `${x.producto} ${cant(x.cantidad)} ${x.unidad}`).join(' · ')]],
  consecuencias: ['La orden vuelve al estado que le corresponde sin esta recepción.', 'No se borra: queda en la lista como «Anulada», con el motivo, tu usuario y la fecha.'], hacer: (motivo) => llamar('anularRecepcion')({ id: r.id, motivo }), listo: 'Recepción anulada.' });

/* ---------- comprobante del proveedor (crea el gasto) ---------- */
export function abrirComprobanteCompra(rec) {
  const o = filas('ordenes_compra').find((x) => x.id === rec.oc_id);
  if (!o || LB.ordenAnterior(o)) { avisar('No se encuentra la orden de compra de esa recepción.', true); return; }
  const P = filas('proveedores').find((x) => x.id === o.tercero_id);
  const v = dialogo({ titulo: 'Cargar comprobante de la compra', sub: `${o.proveedor || ''} · ${numeroDe(o)} · al guardar, el comprobante entra al libro y se crea el gasto (uno solo).`, boton: 'Guardar el comprobante', ancho: true });
  const gastoId = nuevoId('EGR'), compId = nuevoId('FAC'), pagoId = nuevoId('PAG');
  const libres = recepcionesDe(o).filter((x) => LB.vale(x) && !x.comprobante_id).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const elegidas = new Set([rec.id]);
  const cajaRec = el('fieldset', 'imp-caja lb-destinos'); cajaRec.append(el('legend', null, 'Recepciones que respalda este comprobante'));
  const cc = comprobanteCtl({ tipo: 'Recibida', clases: ['Factura', 'Recibo', 'Tique'], alCambiar: () => revisar() });
  const control = el('div', 'lb-control'); control.setAttribute('role', 'status');
  const otro = LB.RUBRO_OC[o.categoria] === 'Otros gastos';
  const iObs = texto('', 300, otro ? 'Qué es y por qué no entra en otro rubro' : 'Opcional'); const iAdj = archivo();
  const iPagado = entrada('checkbox', {}); const lPagado = el('label', 'tu-sin'); lPagado.append(iPagado, document.createTextNode(' Ya está pagado'));
  const pg = pagoCtl({ medios: LB.MEDIOS_PAGO }); const gPago = grupo(...pg.nodos); gPago.hidden = true; iPagado.onchange = () => { gPago.hidden = !iPagado.checked; };
  const recs = () => libres.filter((x) => elegidas.has(x.id));
  const leerComp = () => LB.normalizarComprobante(cc.leer(), 'Recibida', { hoy: hoy() });
  function revisar() {
    const n = leerComp(); const total = cc.total();
    const hijos = [];
    if (total > 0) { const rep = LB.repartoDeRecepciones(o, recs(), total); if (!rep.error) hijos.push(nota(`Estación del gasto: ${rep.estacion}${rep.imputacion ? ' (repartido según lo que recibió cada estación)' : ''} · rubro ${LB.RUBRO_OC[o.categoria] || 'Otros gastos'}.`)); }
    if (!n.error) {
      const difs = LB.tresVias(o, recs(), n.datos);
      hijos.push(difs.length ? (() => { const d = el('div', 'te-aviso lb-dif'); d.append(el('b', null, 'Control de orden, recepción y comprobante: hay diferencias. No impiden guardar; el comprobante queda marcado «Con diferencia».')); const ul = el('ul'); difs.forEach((x) => ul.append(el('li', null, x.texto))); d.append(ul); return d; })() : nota('Control de orden, recepción y comprobante: coincide.', 'lb-ok'));
    }
    control.replaceChildren(...hijos);
  }
  libres.forEach((x) => { const l = el('label', 'imp-chk'); const c = entrada('checkbox', { checked: elegidas.has(x.id), disabled: x.id === rec.id }); c.onchange = () => { if (c.checked) elegidas.add(x.id); else elegidas.delete(x.id); revisar(); }; l.append(c, document.createTextNode(` Remito ${x.remito} · ${ff(x.fecha)} · ${x.estacion} · ${(x.renglones || []).map((y) => `${y.producto} ${cant(y.cantidad)} ${y.unidad}`).join(', ')}`)); cajaRec.append(l); });
  const sinCuit = P && !TE.cuitValido(TE.soloDig(P.cuit_n || P.cuit));
  const leida = barraLectura({ que: 'la factura del proveedor', destino: 'facturas', alLeer: (d, file) => {
    const campos = cc.poner(comprobanteLeido(d)); adjuntar(iAdj, file); revisar();
    const c = String(d.emisor_cuit || '').replace(/\D/g, ''), mio = P ? TE.soloDig(P.cuit_n || P.cuit) : '';
    return { campos, avisos: [c.length === 11 && mio && c !== mio ? `El CUIT del comprobante (${d.emisor_cuit}) no es el de ${P.razon_social}: revisá que sea la factura de esta compra.` : ''] };
  } });
  v.cuerpo.append(...(leida ? [leida] : []), ...(sinCuit ? [nota(`La ficha de ${P.razon_social} no tiene un CUIT válido: completalo en Proveedores antes de cargarle comprobantes.`, 'lb-mal')] : []), cajaRec, ...cc.nodos, control, grupo(campo(otro ? 'Detalle *' : 'Observaciones', iObs, 'cz-ancho2'), campo('Adjuntar el comprobante', iAdj, 'cz-ancho2')), lPagado, gPago);
  revisar();
  v.alEnviar(async () => {
    const n = leerComp(); if (n.error) return n.error;
    if (otro && iObs.value.trim().length < LB.MOTIVO_MIN) return `Una compra de categoría «Otro» pide el detalle (al menos ${LB.MOTIVO_MIN} letras).`;
    let pago = null;
    if (iPagado.checked) { const p = LB.normalizarPago(pg.leer(), { hoy: hoy() }); if (p.error) return p.error; pago = pg.leer(); }
    const rep = LB.repartoDeRecepciones(o, recs(), n.datos.total); if (rep.error) return rep.error;
    const difs = LB.tresVias(o, recs(), n.datos);
    const r = await confirmar({ tipo: 'agregar', titulo: 'Guardar el comprobante de la compra', accion: `Vas a **cargar** ${LB.tituloComprobante(n.datos)} de ${o.proveedor || ''}.`,
      registro: [['Proveedor', o.proveedor || ''], ['Comprobante', LB.tituloComprobante(n.datos)], ['Fecha', ff(n.datos.fecha)], ['Total', plata(n.datos.total)], ['Orden', numeroDe(o)], ['Recepciones', recs().map((x) => `remito ${x.remito}`).join(' · ')], ['Estación', rep.estacion], ['Rubro', LB.RUBRO_OC[o.categoria] || 'Otros gastos']],
      consecuencias: ['El comprobante entra al libro de comprobantes A.', `Se crea un gasto (uno solo) por ${plata(n.datos.total)} con origen «Compra».`, pago ? 'Queda pagado: se registra también el pago.' : 'Queda pendiente de pago: aparece en Pendientes de pago.'],
      advertencias: difs.map((x) => x.texto).concat(difs.length ? ['Queda marcado «Con diferencia».'] : []), boton: 'Guardar el comprobante' });
    if (!r) return '';
    const adjunto = await subir(iAdj);
    const res = await llamar('guardarGasto')({ modo: 'nuevo', gasto_id: gastoId, comprobante_id: compId, pago_id: pagoId, tercero_id: o.tercero_id, gasto: { observaciones: iObs.value.trim() }, comprobante: cc.leer(), recepciones: recs().map((x) => x.id), ...(pago ? { pago } : {}), adjunto });
    v.cerrar(); avisar(`Comprobante cargado y gasto ${res.gasto_id} creado${res.con_diferencia ? ' · con diferencia' : ''}${res.repetido ? ' (ya estaba guardado)' : ''}.`);
    return '';
  });
}

export function montarCompras(ctx) {
  const dash = window.dash;
  llamar = (fn) => ctx.llamar(fn);
  window.ERP.cargarOrden = () => abrirOrden(null); // el botón «Nuevo» de arriba abre esta misma ventana
  const foco = (box) => document.activeElement && document.activeElement.classList.contains('lb-buscar') && box.contains(document.activeElement);
  const volver = (box, si) => { if (si) { const i = box.querySelector('.lb-buscar'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } };

  /* ---------- Órdenes de compra ---------- */
  const so = { q: '', lim: 0, estado: '' };
  dash.draw('co_ordenes', (box) => {
    const pintar = () => dash.draw('co_ordenes');
    const todas = filas('ordenes_compra').filter(enUnidad);
    const nuevas = todas.filter((o) => !LB.ordenAnterior(o) && LB.vale(o));
    const cuenta = (e) => nuevas.filter((o) => o.estado === e);
    const ls = todas.filter((o) => (!so.estado || o.estado === so.estado) && coincide(so.q, o.numero, o.proveedor, o.concepto, o.categoria, o.id)).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || String(b.numero || b.id).localeCompare(String(a.numero || a.id)));
    const tiles = el('div', 'sp-tiles gs-tiles4');
    const esperando = [...cuenta('Emitida'), ...cuenta('Recibida en parte')];
    tiles.append(tarjeta('En borrador', String(cuenta('Borrador').length), 'todavía sin emitir'), tarjeta('Esperando mercadería', String(esperando.length), `total estimado ${plata(esperando.reduce((s, o) => s + LB.N(o.monto), 0))}`), tarjeta('Recibidas en parte', String(cuenta('Recibida en parte').length)), tarjeta('Recibidas', String(cuenta('Recibida').length), 'se pueden cerrar'));
    const iEstado = lista(LB.ESTADOS_OC, so.estado, 'Todos los estados'); iEstado.setAttribute('aria-label', 'Filtrar por estado'); iEstado.onchange = () => { so.estado = iEstado.value; so.lim = 0; pintar(); };
    const { ver, pie } = tramo(ls, so, pintar);
    const t = tabla(['Número', 'Fecha', 'Proveedor', 'Categoría', 'Productos', 'Destino', ['Total estimado', 'gs-num'], 'Recibido', 'Entrega', 'Estado', ''], ver.map((o) => {
      const vieja = LB.ordenAnterior(o);
      const rec = vieja ? [] : LB.recibidoDe(o, recepcionesDe(o));
      const pedido = vieja ? 0 : o.renglones.reduce((s, x) => s + LB.N(x.cantidad), 0); const llego = rec.reduce((s, x) => s + x, 0);
      const est = el('td'); est.append(chip(LB.anulado(o) ? 'Anulada' : o.estado || 'Borrador')); if (vieja) est.append(' ', chip('Anterior', 'gris'));
      const bs = [];
      if (puede() && !vieja && LB.vale(o)) {
        if (o.estado === 'Borrador') bs.push(boton('Modificar', 'gs-act', () => abrirOrden(o)), boton('Emitir', 'gs-act lb-emitir', () => emitirOrden(o)), boton('Anular', 'gs-act lb-anular', () => anularOrden(o)));
        if (recibeAun(o)) bs.push(boton('Recibir', 'gs-act lb-recibir', () => abrirRecepcion(o)));
        if (['Emitida', 'Recibida en parte', 'Recibida'].includes(o.estado)) bs.push(boton('Cerrar', 'gs-act lb-cerrar', () => cerrarOrden(o)));
        if (o.estado === 'Emitida' && !llego) bs.push(boton('Anular', 'gs-act lb-anular', () => anularOrden(o)));
      }
      const tr = fila(o.numero || '', ff(o.fecha), o.proveedor || '', o.categoria || '', productos(o), o.estacion || '', num(o.monto), vieja ? '' : pedido ? `${Math.round(llego * 100 / pedido)} %` : '', ff(o.entrega), est, acciones(...bs));
      tr.dataset.key = encodeURIComponent(o.id); tr.title = o.id; return tr;
    }), 'No hay órdenes de compra en las estaciones elegidas.');
    const f = foco(box);
    box.replaceChildren(tiles, barra(puede() ? boton('Nueva orden de compra', 'gs-btn', () => abrirOrden()) : null, buscador(so, pintar, 'Buscar por número, proveedor o producto…'), iEstado),
      nota('La orden no es un gasto. Cuando llega la mercadería se carga la recepción; cuando llega la factura, el comprobante, que es el que crea el gasto.'), t, ...(pie ? [pie] : []));
    volver(box, f);
  });

  /* ---------- Recepciones ---------- */
  const sr = { q: '', lim: 0, solo: false };
  dash.draw('co_recepciones', (box) => {
    const pintar = () => dash.draw('co_recepciones');
    const todas = filas('recepciones').filter(enUnidad);
    const sinComp = todas.filter((r) => LB.vale(r) && !r.comprobante_id);
    const comps = new Map(filas('facturas').map((c) => [c.id, c]));
    const ls = todas.filter((r) => (!sr.solo || (LB.vale(r) && !r.comprobante_id)) && coincide(sr.q, r.remito, r.proveedor, r.oc_numero, r.id)).sort((a, b) => `${b.fecha} ${b.hora}`.localeCompare(`${a.fecha} ${a.hora}`));
    const esperan = filas('ordenes_compra').filter((o) => recibeAun(o) && enUnidad(o));
    const tiles = el('div', 'sp-tiles gs-tiles4');
    tiles.append(tarjeta('Órdenes esperando mercadería', String(esperan.length), 'emitidas o recibidas en parte'), tarjeta('Recepciones sin comprobante', String(sinComp.length), sinComp.length ? 'falta cargar la factura del proveedor' : 'todo tiene su comprobante', sinComp.length ? 'lb-rojo' : ''));
    const chk = entrada('checkbox', { checked: sr.solo }); chk.onchange = () => { sr.solo = chk.checked; sr.lim = 0; pintar(); };
    const lSolo = el('label', 'tu-sin lb-todos'); lSolo.append(chk, document.createTextNode(' Solo las que no tienen comprobante'));
    const { ver, pie } = tramo(ls, sr, pintar);
    const t = tabla(['Fecha y hora', 'Remito', 'Proveedor', 'Orden', 'Estación', 'Recibido', 'Recibió', 'Comprobante', 'Documentos', ''], ver.map((r) => {
      const c = r.comprobante_id ? comps.get(r.comprobante_id) : null;
      const tdC = el('td');
      if (!LB.vale(r)) tdC.append(chip('Anulada'));
      else if (c) { tdC.append(LB.tituloComprobante(c)); if (c.con_diferencia) { const d = chip('Con diferencia'); d.title = (c.diferencias || []).join(' · '); tdC.append(' ', d); } } else if (r.comprobante_id) tdC.append(r.comprobante_id);
      else { tdC.append(chip('Sin comprobante', 'amarillo')); if (puede()) tdC.append(' ', boton('Cargar comprobante', 'gs-act lb-cargar', () => abrirComprobanteCompra(r))); }
      const rec = el('td', null, (r.renglones || []).map((x) => `${x.producto} ${cant(x.cantidad)} ${x.unidad}`).join(' · ')); if (r.motivo_diferencia) { const d = chip('Con diferencia'); d.title = r.motivo_diferencia; rec.append(' ', d); }
      const tr = fila(`${ff(r.fecha)} ${r.hora || ''}`, r.remito || '', r.proveedor || '', r.oc_numero || '', r.estacion || '', rec, r.recibio || '', tdC, enlaces(r.adjuntos), acciones(puede() && LB.vale(r) && !r.comprobante_id ? boton('Anular', 'gs-act lb-anular', () => anularRecepcion(r)) : null));
      tr.dataset.key = encodeURIComponent(r.id); tr.title = r.id; return tr;
    }), 'No hay recepciones en las estaciones elegidas.');
    const f = foco(box);
    box.replaceChildren(tiles, barra(puede() ? boton('Cargar una recepción', 'gs-btn', () => abrirRecepcion()) : null, buscador(sr, pintar, 'Buscar por remito, proveedor u orden…'), lSolo),
      nota('Cada recepción lleva su remito, que no se repite por proveedor. Con «Cargar comprobante» se carga la factura: entra al libro y crea el gasto de la compra.'), t, ...(pie ? [pie] : []));
    volver(box, f);
  });
}
