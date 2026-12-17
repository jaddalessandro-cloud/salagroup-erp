/**
 * Piezas comunes de las pantallas del libro de comprobantes (reingeniería, fase 5):
 * Gastos, Compras y Pagos, Facturación y las cuentas corrientes de Clientes y Proveedores.
 *
 * Ninguna de esas pantallas escribe en la base: todo se le pide al servidor (functions/libro.js), que vuelve a
 * revisar cada dato. Acá se arma la ventana de carga, se avisa antes de mandar con las mismas cuentas que usa el
 * servidor (functions/lib/libro.js) y se muestra tal cual lo que el servidor contesta.
 */
import * as EST from '../../functions/lib/estaciones.js';
import * as LB from '../../functions/lib/libro.js';
import * as TE from '../../functions/lib/terceros.js';

export { EST, LB, TE };
export const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
export const filas = (id) => { const d = window.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
export const avisar = (t, err) => { if (window.ERP_AVISAR) window.ERP_AVISAR(t, err); };
export const ff = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
export const hoy = () => window.SP_HOY();
const nf2 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const plata = (v) => `$ ${nf2.format(LB.N(v))}`;
export const PERM = () => window.ERP_PERMISOS;
export const edita = (area) => { const P = PERM(); return !!P && P.editaArea(area); };
export const lee = (ds) => { const P = PERM(); return !!P && P.lee(ds); };
export const nuevoId = (pref) => `${pref}-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase().padEnd(3, 'X')}`;
/* lo que contesta el servidor ya viene escrito para la persona: se muestra tal cual */
export const motivoSrv = (ex) => {
  const c = String((ex && ex.code) || '');
  if (/failed-precondition|invalid-argument|permission-denied|already-exists|aborted/.test(c) && ex.message && !/^(internal|permission-denied|already-exists|aborted)$/i.test(ex.message)) return `No se guardó: ${ex.message}`;
  return window.ERP.motivo(ex);
};
export const enRango = (iso) => {
  const p = window.dash.params(); const d = String(iso || '').slice(0, 10);
  if (p.fecha_desde && p.fecha_hasta) return d >= p.fecha_desde && d <= p.fecha_hasta;
  const [a, b] = window.SP.rango(); const m = d.slice(0, 7); return m >= a && m <= b;
};
export const enUnidad = (r) => window.ERP.enUnidad(r);
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const coincide = (q, ...textos) => { const n = norm(q).trim(); return !n || norm(textos.join(' ')).includes(n); };

/* ---------- campos ---------- */
export const campo = (rot, input, cls) => { const l = el('label', cls || null, rot); l.append(input); return l; };
export const entrada = (tipo, o) => { const i = el('input'); i.type = tipo; Object.assign(i, o || {}); return i; };
export const numero = (valor, o) => entrada('number', { min: '0', step: '0.01', inputMode: 'decimal', value: valor == null ? '' : valor, ...(o || {}) });
export const fecha = (valor, o) => entrada('date', { value: valor || '', ...(o || {}) });
export const texto = (valor, max, placeholder) => entrada('text', { value: valor || '', maxLength: max || 160, placeholder: placeholder || '' });
/** Lista desplegable. `ops`: textos o pares [valor, texto]. `vacio`: texto de la opción sin elegir. */
export const lista = (ops, valor, vacio) => {
  const s = el('select', 'dash-select');
  if (vacio != null) s.add(new Option(vacio, ''));
  ops.forEach((o) => (Array.isArray(o) ? s.add(new Option(o[1], o[0])) : s.add(new Option(o, o))));
  if (valor != null && valor !== '') s.value = valor;
  return s;
};
export const grupo = (...nodos) => { const g = el('div', 'tu-campos'); g.append(...nodos.filter(Boolean)); return g; };
export const nota = (t, cls) => el('p', `sp-note${cls ? ` ${cls}` : ''}`, t);
export const boton = (t, cls, alTocar) => { const b = el('button', cls || 'gs-act', t); b.type = 'button'; if (alTocar) b.onclick = alTocar; return b; };
const COLOR = { Pendiente: 'amarillo', 'Pagado en parte': 'naranja', 'Pagada en parte': 'naranja', 'Cobrada en parte': 'naranja', Pagado: 'verde', Pagada: 'verde', Cobrada: 'verde', Aplicada: 'verde', Registrado: 'verde', Anulado: 'gris', Anulada: 'gris',
  Borrador: 'gris', Emitida: 'azul', 'Recibida en parte': 'naranja', Recibida: 'verde', Cerrada: 'gris', Vencido: 'rojo', Vencida: 'rojo', 'Con diferencia': 'naranja', Anticipo: 'azul', 'A cuenta': 'azul', Facturado: 'verde', Saldado: 'verde' };
export const chip = (estado, color) => el('span', `gs-st ${color || COLOR[estado] || 'gris'}`, estado);
export const enlaces = (adj) => {
  const s = el('span', 'lb-adj');
  (Array.isArray(adj) ? adj : []).forEach((x, i) => { if (!(x && typeof x.url === 'string' && /^(\/adjunto\/|https:\/\/)/.test(x.url))) return; const a = el('a', 'gs-adj', x.nombre || `Doc ${i + 1}`); a.href = x.url; a.target = '_blank'; a.rel = 'noopener'; s.append(a); });
  return s;
};

/** Tabla simple: `cols` = [[título, clase?]], `trs` = filas ya armadas. */
export function tabla(cols, trs, vacio) {
  const w = el('div', 'sp-card sp-tw lb-tabla');
  const t = el('table', 'sp-table gs-left'); const th = el('thead'); const tr = el('tr');
  cols.forEach((c) => { const [tit, cls] = Array.isArray(c) ? c : [c]; tr.append(el('th', cls || null, tit)); });
  th.append(tr); const tb = el('tbody');
  if (trs.length) tb.append(...trs); else { const v = el('tr'); const td = el('td', 'gs-vacio', vacio || 'No hay registros para mostrar.'); td.colSpan = cols.length; v.append(td); tb.append(v); }
  t.append(th, tb); w.append(t);
  return w;
}
export const fila = (...celdas) => { const tr = el('tr'); celdas.forEach((c) => { if (c instanceof Node) { if (c.tagName === 'TD') tr.append(c); else { const td = el('td'); td.append(c); tr.append(td); } } else tr.append(el('td', null, c == null ? '' : String(c))); }); return tr; };
export const num = (v) => el('td', 'gs-num', v === '' || v == null ? '' : plata(v));
export const acciones = (...bs) => { const td = el('td', 'gs-acciones lb-acc'); td.append(...bs.filter(Boolean)); return td; };
/** De a tramos: las listas largas muestran 50 y un botón para seguir. */
export function tramo(lista, estado, pintar) {
  const lim = Math.max(50, estado.lim || 0);
  const ver = lista.length > lim + 10 ? lista.slice(0, lim) : lista;
  let pie = null;
  if (ver.length < lista.length) { pie = el('p', 'lb-mas'); pie.append(el('span', 'gs-mas-t', `Mostrando ${ver.length} de ${lista.length} `), boton(`Mostrar ${Math.min(50, lista.length - ver.length)} más`, 'gs-act', () => { estado.lim = ver.length + 50; pintar(); }), boton('Mostrar todos', 'gs-act', () => { estado.lim = lista.length; pintar(); })); }
  return { ver, pie };
}
export const tarjeta = (k, v, s, cls) => { const d = el('div', `sp-card sp-tile${cls ? ` ${cls}` : ''}`); d.append(el('p', 'k', k), el('p', 'v', v)); if (s) d.append(el('p', 's', s)); return d; };

/* ---------- ventana de carga ---------- */
/**
 * Abre una ventana con un formulario. Devuelve { d, cuerpo, decir, ok, cerrar, alEnviar }.
 * `alEnviar(fn)`: fn valida, pide la confirmación y llama al servidor; si tira un error, se muestra en la ventana.
 */
export function dialogo({ titulo, sub, boton: rot = 'Guardar', ancho = false }) {
  document.querySelectorAll('dialog.lb-dlg').forEach((x) => x.close());
  const d = el('dialog', `ci-dlg cz-dlg lb-dlg${ancho ? ' lb-ancho' : ''}`);
  const cab = el('div', 'ci-cab'); const tit = el('div'); tit.append(el('h3', null, titulo)); if (sub) tit.append(el('p', 'ci-sub', sub));
  const x = el('button', 'cf-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar la ventana'); x.onclick = () => d.close();
  cab.append(tit, x);
  const f = el('form', 'tu-form lb-form'); f.noValidate = true;
  const cuerpo = el('div', 'lb-cuerpo');
  const err = el('p', 'ci-err'); err.hidden = true; err.setAttribute('role', 'alert');
  const ok = el('button', 'gs-btn', rot); ok.type = 'submit';
  const no = boton('Cancelar', 'gs-act', () => d.close());
  const pie = el('div', 'ci-pie'); pie.append(ok, no);
  f.append(cuerpo, err, pie); d.append(cab, f); document.body.append(d);
  d.addEventListener('close', () => d.remove());
  const decir = (t) => { err.textContent = t || ''; err.hidden = !t; if (t) err.scrollIntoView({ block: 'nearest' }); };
  const alEnviar = (fn) => f.addEventListener('submit', async (ev) => {
    ev.preventDefault(); if (ok.disabled) return;
    decir(''); ok.disabled = true;
    try { const mal = await fn(); if (typeof mal === 'string' && mal) decir(mal); } catch (ex) { decir(motivoSrv(ex)); } finally { ok.disabled = false; }
  });
  d.showModal();
  return { d, f, cuerpo, decir, ok, pie, cerrar: () => d.close(), alEnviar };
}
/** Código de una operación que se puede reintentar sin que se haga dos veces (pagar un gasto, aplicar un anticipo). */
export const codigoOp = () => `OP-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.toUpperCase();
/** Sube el archivo elegido (si hay) y devuelve { url, nombre } o null. `opciones.b`: adjunto de un comprobante B (carpeta propia). */
export async function subir(input, opciones) {
  const f = input && input.files && input.files[0];
  if (!f) return null;
  return window.ERP.subirAdjunto(f, opciones);
}
export const archivo = () => entrada('file', {});
/** Pide el motivo y confirma una anulación; llama a `hacer(motivo)`. */
export async function anular({ titulo, accion, registro, consecuencias, advertencias, hacer, listo }) {
  const r = await window.ERP.confirmar({ tipo: 'quitar', titulo, accion, registro, consecuencias, advertencias: advertencias || [], motivo: true, boton: titulo });
  if (!r) return false;
  try { await hacer(r.motivo); avisar(listo || 'Anulado.'); return true; } catch (ex) { avisar(motivoSrv(ex), true); return false; }
}

/* ---------- estación o reparto entre estaciones ---------- */
const VARIAS = '__varias';
/**
 * Selector de estación con «Varias estaciones…» (partes iguales o importes a mano).
 * `total()` devuelve el importe a repartir. `leer()` → { estacion } | { imputacion, imputacion_modo } | { error }.
 */
export function estacionCtl({ total, inicial, conGrupo = false }) {
  const sugerida = (() => { const s = EST.normalizarSeleccion(window.dash.params().est || ''); return s.length === 1 ? EST.NOMBRE[s[0]] : ''; })();
  const sel = lista([...EST.IDS.map((id) => EST.NOMBRE[id]), ...(conGrupo ? ['Grupo'] : [[VARIAS, 'Varias estaciones…']])], inicial || sugerida, 'Elegí…');
  const caja = el('fieldset', 'imp-caja lb-reparto'); caja.hidden = true; caja.append(el('legend', null, 'Reparto entre estaciones'));
  const st = { modo: 'iguales', ids: [], imp: {} };
  const fEst = el('div', 'imp-est'); const checks = {};
  EST.IDS.forEach((id) => { const l = el('label', 'imp-chk'); const c = entrada('checkbox', { value: id }); checks[id] = c; l.append(c, document.createTextNode(` ${EST.NOMBRE[id]}`)); fEst.append(l); c.onchange = () => { st.ids = EST.IDS.filter((k) => checks[k].checked); pintar(); }; });
  const bI = boton('Partes iguales', 'gs-act imp-modo', () => { st.modo = 'iguales'; pintar(); });
  const bM = boton('Importes a mano', 'gs-act imp-modo', () => { st.modo = 'manual'; pintar(); });
  const fModo = el('div', 'imp-modos'); fModo.append(bI, bM);
  const tablaR = el('div', 'imp-filas'); const pie = el('p', 'imp-pie'); pie.setAttribute('aria-live', 'polite');
  caja.append(fEst, fModo, tablaR, pie);
  const calcular = () => {
    const t = EST.r2(total());
    if (st.modo === 'iguales') st.imp = st.ids.length ? EST.repartirIguales(st.ids, t) : {};
    else st.imp = Object.fromEntries(st.ids.map((id) => { const m = EST.r2((st.imp[id] && st.imp[id].m) || 0); return [id, { p: t ? EST.r2(m * 100 / t) : 0, m }]; }));
  };
  const estado = () => (st.ids.length < 2 ? 'Marcá al menos dos estaciones (para una sola, elegila en la lista).' : EST.validarImputacion(st.imp, EST.r2(total())));
  function pintar() {
    calcular();
    EST.IDS.forEach((id) => { checks[id].checked = st.ids.includes(id); });
    bI.classList.toggle('on', st.modo === 'iguales'); bM.classList.toggle('on', st.modo === 'manual');
    tablaR.replaceChildren(...st.ids.map((id) => {
      const f = el('div', 'imp-fila'); const x = st.imp[id] || { p: 0, m: 0 };
      const m = numero(x.m || '', { readOnly: st.modo !== 'manual' }); m.setAttribute('aria-label', `Importe de ${EST.NOMBRE[id]}`);
      m.onchange = () => { st.imp[id] = { p: 0, m: EST.r2(m.value) }; calcular(); const mal = estado(); pie.textContent = mal || `Suma ${plata(total())}: ${EST.leyenda(st.imp)}`; pie.classList.toggle('mal', !!mal); };
      f.append(el('span', 'imp-nom', EST.NOMBRE[id]), el('span', 'imp-u', '$'), m, el('span', 'imp-u', `${x.p || 0} %`));
      return f;
    }));
    const mal = estado();
    pie.textContent = mal || `Suma ${plata(total())}: ${EST.leyenda(st.imp)}`; pie.classList.toggle('mal', !!mal);
  }
  sel.addEventListener('change', () => { const on = sel.value === VARIAS; caja.hidden = !on; if (on) { if (st.ids.length < 2) st.ids = [...EST.IDS]; pintar(); } });
  return {
    sel, caja, refrescar: () => { if (!caja.hidden) pintar(); },
    leer: () => {
      if (sel.value === VARIAS) { calcular(); const mal = estado(); if (mal) return { error: mal }; return { imputacion: Object.fromEntries(st.ids.map((id) => [id, { p: st.imp[id].p, m: st.imp[id].m }])), imputacion_modo: st.modo }; }
      if (!sel.value) return { error: conGrupo ? 'Elegí la estación (o «Grupo» si es de todas).' : 'Elegí la estación (o «Varias estaciones…» para repartir el importe).' };
      return { estacion: sel.value };
    },
  };
}

/* ---------- elegir un cliente o un proveedor del maestro ---------- */
/**
 * Buscador más lista de fichas activas. `ds`: 'clientes' | 'proveedores'.
 * Devuelve { nodo, id(), ficha(), elegir(id), alCambiar }.
 */
export function terceroCtl(ds, { valor = '', rotulo, vacio, alCambiar, todos = false } = {}) {
  const bus = entrada('search', { placeholder: `Buscar ${ds === 'clientes' ? 'cliente' : 'proveedor'}…` }); bus.setAttribute('aria-label', bus.placeholder);
  const sel = el('select', 'dash-select');
  const fichas = () => filas(ds).filter((r) => LB.vale(r) && (todos || TE.activo(r) || r.id === valor)).sort((a, b) => String(a.razon_social || '').localeCompare(String(b.razon_social || '')));
  const pintar = () => {
    const act = sel.value || valor;
    sel.replaceChildren(new Option(vacio || 'Elegí…', ''));
    fichas().filter((r) => r.id === act || coincide(bus.value, r.razon_social, r.cuit)).slice(0, 300).forEach((r) => sel.add(new Option(`${r.razon_social || r.id}${r.cuit ? ` · ${r.cuit}` : ''}`, r.id)));
    sel.value = act; if (sel.value !== act) sel.value = '';
  };
  bus.addEventListener('input', pintar);
  sel.addEventListener('change', () => { if (alCambiar) alCambiar(sel.value); });
  pintar();
  const nodo = el('label', 'cz-ancho2 lb-tercero', rotulo || (ds === 'clientes' ? 'Cliente' : 'Proveedor')); nodo.append(bus, sel);
  if (!fichas().length) nodo.append(el('span', 'tu-u', ds === 'clientes' ? 'No hay clientes activos: se cargan en Clientes.' : 'No hay proveedores activos: se cargan en Proveedores.'));
  return { nodo, sel, id: () => sel.value, ficha: () => filas(ds).find((r) => r.id === sel.value) || null, elegir: (id) => { valor = id; pintar(); sel.value = id; } };
}
export const nombreDe = (ds, id, alt) => { const r = id ? filas(ds).find((x) => x.id === id) : null; return r ? r.razon_social || r.id : alt || ''; };

/* ---------- datos de un comprobante A (tipo, letra, número y desglose) ---------- */
/**
 * Arma los campos de un comprobante. `tipo`: 'Recibida' | 'Emitida'. `clases`: las que se ofrecen.
 * `leer()` devuelve lo que espera el servidor: { clase, letra, pv, nro, fecha, vence, neto_21, iva_21, …, total }.
 */
export function comprobanteCtl({ tipo, clases, previo = {}, conVence = true, alCambiar }) {
  const letras = tipo === 'Emitida' ? LB.LETRAS_EMITIDAS : LB.LETRAS_RECIBIDAS;
  const iClase = lista(clases, previo.clase || clases[0]);
  const iLetra = lista(letras, previo.letra || 'A');
  const iPv = entrada('text', { value: previo.pv || '', maxLength: 5, inputMode: 'numeric', placeholder: '00003' });
  const iNro = entrada('text', { value: previo.nro || '', maxLength: 8, inputMode: 'numeric', placeholder: '00001234' });
  const iFecha = fecha(previo.fecha || hoy(), { max: hoy() });
  const iVence = fecha(previo.vence || '');
  const D = {}; const dato = (k, rot) => { D[k] = numero(previo[k] || ''); return campo(rot, D[k]); };
  const cab = grupo(campo('Comprobante *', iClase), campo('Letra *', iLetra), campo('Punto de venta *', iPv), campo('Número *', iNro), campo('Fecha del comprobante *', iFecha), conVence ? campo('Vencimiento', iVence) : null);
  const det = grupo(dato('neto_21', 'Neto gravado 21 %'), dato('iva_21', 'IVA 21 %'), dato('neto_105', 'Neto gravado 10,5 %'), dato('iva_105', 'IVA 10,5 %'), dato('neto_27', 'Neto gravado 27 %'), dato('iva_27', 'IVA 27 %'),
    dato('perc_iibb', 'Percepción de IIBB'), dato('perc_iva', 'Percepción de IVA'), dato('imp_internos', 'Impuestos internos'), dato('otros_imp', 'Otros tributos'), dato('no_gravado', 'No gravado'), dato('exento', 'Exento'));
  det.classList.add('lb-desglose');
  D.total = numero(previo.total || '');
  const suma = el('p', 'tu-ya lb-suma'); suma.setAttribute('role', 'status');
  const pie = grupo(campo('Total del comprobante *', D.total, 'lb-total'));
  const sumar = () => LB.r2(['neto_21', 'iva_21', 'neto_105', 'iva_105', 'neto_27', 'iva_27', 'perc_iibb', 'perc_iva', 'imp_internos', 'otros_imp', 'no_gravado', 'exento'].reduce((s, k) => s + LB.N(D[k].value), 0));
  let tocado = !!previo.total;
  let listo = false;
  const pintar = () => {
    const s = sumar(); const soloTotal = iLetra.value === 'B' || iLetra.value === 'C';
    if (!tocado && s > 0) D.total.value = s;
    const t = LB.N(D.total.value);
    const dif = LB.r2(t - s);
    suma.hidden = !(s > 0 || t > 0);
    suma.textContent = s > 0 ? (Math.abs(dif) <= LB.TOLERANCIA_DESGLOSE + 0.004 ? `El desglose suma ${plata(s)}: coincide con el total.` : `El desglose suma ${plata(s)} y el total es ${plata(t)}: hay ${plata(Math.abs(dif))} de diferencia (se admite hasta un peso).`) : soloTotal ? 'Letra B o C: alcanza con el total, sin desglose.' : 'Falta el desglose: neto gravado, IVA, percepciones y no gravado tienen que sumar el total.';
    suma.classList.toggle('lb-mal', s > 0 ? Math.abs(dif) > LB.TOLERANCIA_DESGLOSE + 0.004 : !soloTotal && t > 0);
    if (alCambiar && listo) alCambiar(); // al armarse no avisa: quien lo pide todavía no terminó de armar su ventana
  };
  D.total.addEventListener('input', () => { tocado = D.total.value !== ''; pintar(); });
  det.addEventListener('input', pintar); iLetra.addEventListener('change', pintar);
  pintar(); listo = true;
  return {
    nodos: [cab, det, pie, suma], iFecha, iVence, iLetra, iClase, total: () => LB.N(D.total.value),
    /** Completa los campos con lo leído de una foto o un PDF. Devuelve los campos que tocó. */
    poner: (p) => {
      const hechos = [];
      const set = (inp, v) => { if (v == null || v === '') return; if (inp.tagName === 'SELECT' && ![...inp.options].some((o) => o.value === String(v))) return; inp.value = String(v); hechos.push(inp); };
      set(iClase, p.clase); set(iLetra, p.letra); set(iPv, p.pv); set(iNro, p.nro); set(iFecha, p.fecha); if (conVence) set(iVence, p.vence);
      Object.keys(D).forEach((k) => set(D[k], p[k]));
      if (p.total != null) tocado = true;
      pintar();
      return hechos;
    },
    leer: () => ({ clase: iClase.value, letra: iLetra.value, pv: iPv.value, nro: iNro.value, fecha: iFecha.value, vence: conVence ? iVence.value : '', ...Object.fromEntries(Object.entries(D).filter(([, i]) => i.value !== '').map(([k, i]) => [k, Number(i.value)])) }),
  };
}
/** Datos de un pago o de un cobro (`uno`): fecha, medio y referencia. */
export function pagoCtl({ medios = LB.MEDIOS_PAGO, previo = {}, uno = 'pago' } = {}) {
  const iFecha = fecha(previo.fecha || hoy(), { max: hoy() });
  const iMedio = lista(medios, previo.medio || medios[0]);
  const iRef = texto(previo.referencia, 60, 'Nº de transferencia o de cheque');
  const lRef = campo('Referencia', iRef, 'cz-ancho2');
  const pintar = () => { lRef.firstChild.textContent = LB.MEDIOS_CON_REFERENCIA.includes(iMedio.value) ? 'Referencia *' : 'Referencia'; };
  iMedio.addEventListener('change', pintar); pintar();
  return { nodos: [campo(`Fecha del ${uno} *`, iFecha), campo('Medio *', iMedio), lRef], iMedio, leer: () => ({ fecha: iFecha.value, medio: iMedio.value, referencia: iRef.value.trim() }) };
}
/** Barra de arriba de una lista: botones a la izquierda, buscador y filtros a la derecha. */
export function barra(...nodos) { const b = el('div', 'lb-barra'); b.append(...nodos.filter(Boolean)); return b; }
export const buscador = (estado, pintar, placeholder) => { const i = entrada('search', { placeholder: placeholder || 'Buscar…', value: estado.q || '' }); i.className = 'lb-buscar'; i.setAttribute('aria-label', placeholder || 'Buscar'); i.addEventListener('input', () => { estado.q = i.value; pintar(); }); return i; };
