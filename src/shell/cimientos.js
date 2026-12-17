/**
 * Cimientos de la reingeniería (fase 1):
 *  - maestro de estaciones a la vista del ERP (window.ERP_EST), el mismo archivo que usan el servidor y las pruebas;
 *  - cuadro único de confirmación para agregar, modificar y quitar (window.ERP_CONFIRMAR / ERP.confirmar);
 *  - guardia de escrituras: anota todo lo que se guarda sin haber pasado por el cuadro (tiene que quedar vacía);
 *  - selector de estaciones de la barra (Grupo · Shell · YPF · Alvemem), de selección múltiple y por usuario;
 *  - reparto de un importe entre estaciones, con sus cuatro atajos.
 *
 * El cuadro de confirmación informa; no es un control de seguridad: los permisos se aplican en el servidor.
 */
import * as EST from '../../functions/lib/estaciones.js';
import * as QUITAR from '../../functions/lib/quitar.js';
import { COLECCIONES } from './datos.js';

const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const MOTIVO_MIN = QUITAR.MOTIVO_MIN;

/* ---------- guardia de escrituras ---------- */
const SIN_CONFIRMAR = [];
const EXENTAS = /^data\/erp\/(historial|notif_estado)(\/|$)/; // el historial y el «leído» de los avisos se escriben solos
let vigente = 0;
const VENTANA_MS = 90000;
const vigila = (op, ruta) => {
  if (EXENTAS.test(ruta)) return;
  if (Date.now() - vigente < VENTANA_MS) { vigente = Date.now(); return; } // una operación larga (una importación) sigue vigente mientras escribe
  SIN_CONFIRMAR.push({ op, ruta, cuando: new Date().toISOString() });
  console.warn(`Escritura sin cuadro de confirmación: ${op} ${ruta}`);
};

/* ---------- cuadro único de confirmación ---------- */
/** Texto con el verbo en negrita: «Vas a **anular** este cheque.» */
const conNegrita = (p, texto) => {
  String(texto || '').split(/(\*\*[^*]+\*\*)/).forEach((t) => {
    if (/^\*\*.+\*\*$/.test(t)) p.appendChild(el('b', null, t.slice(2, -2))); else if (t) p.appendChild(document.createTextNode(t));
  });
  return p;
};
let abierto = null;
/**
 * @param spec {
 *   tipo: 'agregar' | 'modificar' | 'quitar',
 *   titulo: 'Anular cheque'                     verbo + entidad
 *   accion: 'Vas a **anular** este cheque.'     una oración, con el verbo entre **
 *   registro: [['Cheque', 'CHQ-1'], ['Importe', '$ 1.800.000,00'], ['Estación', 'Shell']]
 *   cambios: [['Importe', '$ 1,00', '$ 2,00']]  antes → después (al modificar)
 *   consecuencias: ['…'], advertencias: ['…'],
 *   motivo: true                                 obligatorio, mínimo 10 letras
 *   tilde: 'Lo confirmé con el proveedor'        confirmación reforzada: casilla que hay que marcar para poder seguir
 *   boton: 'Anular cheque', peligro: true
 * }
 * @returns Promise<null | { motivo, tilde }>     null = canceló
 */
export function confirmar(spec) {
  if (abierto) { try { abierto.close('cancelar'); } catch { /* */ } }
  return new Promise((listo) => {
    const quitar = spec.tipo === 'quitar' || spec.peligro;
    const d = el('dialog', `ci-dlg cf-dlg${quitar ? ' cf-quitar' : ''}`);
    d.setAttribute('aria-labelledby', 'cf-tit');
    const cab = el('div', 'ci-cab');
    const tit = el('h3', null, spec.titulo || 'Confirmar'); tit.id = 'cf-tit';
    const x = el('button', 'cf-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cancelar'); x.title = 'Cancelar';
    cab.append(tit, x);
    const cuerpo = el('div', 'cf-cuerpo');
    if (spec.accion) cuerpo.appendChild(conNegrita(el('p', 'cf-accion'), spec.accion));
    if (spec.registro && spec.registro.length) {
      const dl = el('dl', 'cf-reg');
      spec.registro.filter((r) => r && r[1] != null && r[1] !== '').forEach(([k, v]) => { dl.append(el('dt', null, k), el('dd', null, String(v))); });
      cuerpo.appendChild(dl);
    }
    if (spec.cambios && spec.cambios.length) {
      const t = el('table', 'cf-cambios'); const th = el('tr');
      ['Dato', 'Antes', 'Después'].forEach((h) => th.appendChild(el('th', null, h))); t.appendChild(th);
      spec.cambios.forEach(([k, a, b]) => { const tr = el('tr'); tr.append(el('td', null, k), el('td', 'cf-antes', a === '' || a == null ? '—' : String(a)), el('td', 'cf-despues', b === '' || b == null ? '—' : String(b))); t.appendChild(tr); });
      cuerpo.appendChild(t);
    }
    if (spec.consecuencias && spec.consecuencias.length) {
      cuerpo.appendChild(el('p', 'cf-sub', 'Qué pasa al confirmar'));
      const ul = el('ul', 'cf-cons'); spec.consecuencias.filter(Boolean).forEach((c) => ul.appendChild(conNegrita(el('li'), c))); cuerpo.appendChild(ul);
    }
    if (spec.advertencias && spec.advertencias.filter(Boolean).length) {
      const adv = el('div', 'cf-adv'); adv.setAttribute('role', 'note');
      spec.advertencias.filter(Boolean).forEach((a) => adv.appendChild(el('p', null, a))); cuerpo.appendChild(adv);
    }
    let motivo = null;
    if (spec.motivo) {
      const lab = el('label', 'cf-motivo', `Motivo (obligatorio, al menos ${MOTIVO_MIN} letras)`);
      motivo = el('textarea'); motivo.name = 'motivo'; motivo.rows = 2; motivo.maxLength = 300; motivo.required = true;
      lab.appendChild(motivo); cuerpo.appendChild(lab);
    }
    let tilde = null;
    if (spec.tilde) {
      const lab = el('label', 'cf-tilde'); tilde = el('input'); tilde.type = 'checkbox'; tilde.name = 'tilde';
      lab.append(tilde, el('span', null, String(spec.tilde))); cuerpo.appendChild(lab);
    }
    const err = el('p', 'ci-err'); err.hidden = true; err.setAttribute('role', 'alert');
    const pie = el('div', 'ci-pie cf-pie');
    const no = el('button', 'gs-act cf-no', 'Cancelar'); no.type = 'button';
    const si = el('button', `gs-act cf-si${quitar ? ' cf-rojo' : ''}`, spec.boton || spec.titulo || 'Confirmar'); si.type = 'button';
    pie.append(no, si);
    d.append(cab, cuerpo, err, pie);
    document.body.appendChild(d);
    abierto = d;
    let resuelto = false;
    const cerrar = (valor) => {
      if (resuelto) return; resuelto = true;
      if (valor) vigente = Date.now();
      abierto = null;
      try { d.close(); } catch { /* */ }
      d.remove();
      listo(valor);
    };
    no.onclick = () => cerrar(null);
    x.onclick = () => cerrar(null);
    d.addEventListener('cancel', (e) => { e.preventDefault(); cerrar(null); });
    d.addEventListener('close', () => cerrar(null));
    si.onclick = () => {
      const m = motivo ? motivo.value.trim() : '';
      if (motivo && m.replace(/\s+/g, ' ').length < MOTIVO_MIN) { err.textContent = `Escribí el motivo (al menos ${MOTIVO_MIN} letras).`; err.hidden = false; motivo.focus(); return; }
      if (tilde && !tilde.checked) { err.textContent = `Para seguir, marcá la casilla «${spec.tilde}».`; err.hidden = false; tilde.focus(); return; }
      cerrar({ motivo: m.slice(0, 300), tilde: !!tilde });
    };
    d.showModal();
    // al quitar, y en una confirmación reforzada, el foco arranca en «Cancelar»: un Enter apurado no borra ni confirma nada
    (quitar || tilde ? no : motivo || si).focus();
  });
}

/* ---------- lo que se instala antes de correr el código del ERP ---------- */
export function instalarCimientos() {
  window.ERP_EST = EST;
  window.ERP_QUITAR = QUITAR;
  window.ERP_CONFIRMAR = confirmar;
  window.ERP_VIGILA = vigila;
  window.ERP_SIN_CONFIRMAR = SIN_CONFIRMAR;
}

/* ---------- selector de estaciones ---------- */
const CLAVE_EST = (uid) => `sg_est_${uid}`;
function montarSelector(user) {
  const dash = window.dash;
  const caja = document.querySelector('.su-units'); if (!caja) return;
  const botones = [...caja.querySelectorAll('.gs-est[data-est]')];
  const nota = document.querySelector('#est-nota');
  // Alvemem es un solo botón: en la barra, Tolosa y Olmos se miran siempre juntas (decisión del dueño, 17/12/2026).
  // Por dentro la selección sigue siendo por estación (los datos se cargan a Tolosa o a Olmos); una elección
  // guardada de antes con una sola de las dos se completa al recuperarla.
  const ALV = ['tolosa', 'olmos'];
  const juntar = (sel) => { const s = EST.normalizarSeleccion(sel); return EST.normalizarSeleccion(s.some((id) => ALV.includes(id)) ? [...new Set([...s, ...ALV])] : s); };
  const nombre = (s) => (s.length ? EST.nombreSeleccion(s).replace('Tolosa + Olmos', 'Alvemem') : 'Grupo');
  const actual = () => EST.normalizarSeleccion(dash.params().est || '');
  // quien todavía cambie la unidad a la manera vieja (emp) deja la selección nueva (est) en la misma: nunca quedan desfasadas
  const fijar = dash.setParams.bind(dash);
  dash.setParams = (p) => fijar(p && 'emp' in p && !('est' in p) ? { ...p, est: EST.seleccionDeUnidad(p.emp).join(',') } : p);
  const aplicar = (sel, guardar) => {
    const s = EST.normalizarSeleccion(sel); const u = EST.unidadLegada(s);
    if (guardar) { try { localStorage.setItem(CLAVE_EST(user.uid), s.join(',')); } catch { /* sin almacenamiento */ } }
    dash.setParams({ est: s.join(','), emp: u.emp });
  };
  // la selección es de cada persona: se recupera la suya (no la de quien usó antes este navegador)
  let propia = null; try { propia = localStorage.getItem(CLAVE_EST(user.uid)); } catch { /* */ }
  const p = dash.params();
  const inicial = propia != null ? juntar(propia).join(',') : ('est' in p ? p.est : EST.seleccionDeUnidad(p.emp).join(','));
  if (EST.normalizarSeleccion(inicial).join(',') !== (p.est || '') || !('est' in p) || EST.unidadLegada(inicial).emp !== p.emp) aplicar(inicial, false);
  botones.forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.est;
    if (id === 'todas') return aplicar([], true);
    const s = new Set(actual());
    const ids = id === 'alvemem' ? ALV : [id];
    if (ids.every((x) => s.has(x))) ids.forEach((x) => s.delete(x)); else ids.forEach((x) => s.add(x));
    aplicar([...s], true);
  }));
  const pintar = () => {
    const s = actual();
    botones.forEach((b) => { const on = b.dataset.est === 'todas' ? !s.length : b.dataset.est === 'alvemem' ? ALV.every((x) => s.includes(x)) : s.includes(b.dataset.est); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    if (nota) {
      const u = EST.unidadLegada(s);
      const partes = [];
      if (u.combinada) partes.push(`Elegiste ${nombre(s)}. Las listas de registros muestran solo esas estaciones; los tableros y resúmenes que salen de las planillas todavía no combinan estaciones y muestran el total del grupo.`);
      // registros repartidos con estaciones que no están elegidas: no entran (se contarían dos veces); se avisa cuánto le toca a la selección
      if (s.length) {
        let n = 0, suma = 0;
        Object.entries(EST.CAMPO_IMPORTE).forEach(([ds, campo]) => {
          const d = dash.data(ds); if (!d || d.status !== 'ok') return;
          d.data.forEach((r) => {
            if (/^anulad/i.test(r.estado || '') || !EST.tieneReparto(r) || EST.enSeleccion(r, s) || !EST.tocaSeleccion(r, s)) return;
            n += 1; suma += EST.parteDe(r, s, r[campo]).importe;
          });
        });
        if (n) partes.push(`${n === 1 ? 'Hay 1 registro repartido' : `Hay ${n} registros repartidos`} con estaciones que no están elegidas: no ${n === 1 ? 'entra' : 'entran'} en estas listas ni en estos totales (a ${nombre(s)} le ${n === 1 ? 'toca' : 'tocan'} ${EST.plata2(suma)}). ${n === 1 ? 'Se ve' : 'Se ven'} al marcar también esas estaciones o «Grupo».`);
      }
      nota.hidden = !partes.length;
      nota.textContent = partes.join(' ');
    }
  };
  dash.onData(pintar);
}

/* ---------- reparto entre estaciones ---------- */
const VARIAS = '__varias';
const MODOS = [['iguales', 'Partes iguales'], ['litros', 'Por litros del mes anterior'], ['manual', 'Manual']];
function montarImputacion() {
  const ERP = window.ERP, dash = window.dash;
  ERP.antes = ERP.antes || {};
  Object.entries(EST.CAMPO_IMPORTE).forEach(([ds, campo]) => {
    const form = document.querySelector(`form.gs-form[data-ds="${ds}"]`); if (!form) return;
    const sel = form.elements.namedItem('estacion'); if (!sel || sel.tagName !== 'SELECT') return;
    // «Grupo» deja de ser una opción de carga: lo que es de más de una estación se reparte
    [...sel.options].forEach((o) => { if (EST.estacionesDe(o.value).tipo === 'grupo') o.remove(); });
    sel.add(new Option('Varias estaciones…', VARIAS));
    // al editar un registro viejo (por ejemplo uno cargado a «Grupo») la lista suma su valor; al terminar se quita
    const originales = new Set([...sel.options].map((o) => o.value));
    const sacarGrupo = () => [...sel.options].forEach((o) => { if (!originales.has(o.value)) o.remove(); });
    const st = { modo: 'iguales', ids: [], imp: {}, aviso: '' };
    form.__imp = st;
    const caja = el('fieldset', 'imp-caja'); caja.hidden = true;
    caja.appendChild(el('legend', null, 'Reparto entre estaciones'));
    const fEst = el('div', 'imp-est');
    const checks = {};
    EST.ESTACIONES.forEach((e) => { const l = el('label', 'imp-chk'); const c = el('input'); c.type = 'checkbox'; c.value = e.id; c.dataset.imp = 'est'; checks[e.id] = c; l.append(c, document.createTextNode(` ${e.nombre}`)); fEst.appendChild(l); });
    const fModo = el('div', 'imp-modos'); fModo.setAttribute('role', 'group'); fModo.setAttribute('aria-label', 'Cómo se reparte');
    const bModo = {};
    MODOS.forEach(([m, t]) => { const b = el('button', 'gs-act imp-modo', t); b.type = 'button'; b.dataset.modo = m; bModo[m] = b; fModo.appendChild(b); });
    const una = el('button', 'gs-act imp-una', 'Una sola estación'); una.type = 'button'; fModo.appendChild(una);
    const tabla = el('div', 'imp-filas');
    const pie = el('p', 'imp-pie'); pie.setAttribute('aria-live', 'polite');
    caja.append(fEst, fModo, tabla, pie);
    (sel.closest('label') || sel).after(caja);

    const total = () => { const x = form.elements.namedItem(campo); return x ? EST.r2(x.value) : 0; };
    const fecha = () => { const x = form.elements.namedItem('fecha') || form.elements.namedItem('fecha_emision'); return (x && x.value) || window.SP_HOY(); };
    const calcular = () => {
      st.aviso = '';
      const ids = st.ids, t = total();
      if (st.modo === 'iguales') st.imp = EST.repartirIguales(ids, t);
      else if (st.modo === 'litros') {
        const v = dash.data('ventas_fisicas'); const mes = EST.mesAnterior(fecha());
        const litros = v && v.status === 'ok' ? EST.litrosDelMes(v.data, mes, ids) : {};
        const hay = ids.length && ids.every((id) => Number(litros[id]) > 0);
        if (!hay) { st.aviso = v && v.status === 'restringido' ? 'Tu perfil no ve los litros cargados: usá «Partes iguales» o «Manual».' : `No hay litros cargados de ${mes.slice(5, 7)}/${mes.slice(0, 4)} para todas las estaciones marcadas: usá «Partes iguales» o «Manual».`; st.imp = {}; } else st.imp = EST.repartirPorPesos(litros, t);
      } else {
        // manual: se respetan los porcentajes escritos; los importes se recalculan con el total
        const pcts = Object.fromEntries(ids.map((id) => [id, (st.imp[id] && st.imp[id].p) || 0]));
        st.imp = ids.length ? EST.repartirPorPorcentaje(pcts, t) : {};
      }
    };
    const pintar = () => {
      EST.IDS.forEach((id) => { checks[id].checked = st.ids.includes(id); });
      MODOS.forEach(([m]) => { bModo[m].classList.toggle('on', st.modo === m); bModo[m].setAttribute('aria-pressed', String(st.modo === m)); });
      tabla.replaceChildren(...st.ids.map((id) => {
        const f = el('div', 'imp-fila'); const x = st.imp[id] || { p: 0, m: 0 };
        const p = el('input'); p.type = 'number'; p.step = '0.01'; p.min = '0'; p.max = '100'; p.value = x.p || ''; p.dataset.imp = 'p'; p.dataset.id = id; p.setAttribute('aria-label', `Porcentaje de ${EST.NOMBRE[id]}`);
        const m = el('input'); m.type = 'number'; m.step = '0.01'; m.min = '0'; m.value = x.m || ''; m.dataset.imp = 'm'; m.dataset.id = id; m.setAttribute('aria-label', `Importe de ${EST.NOMBRE[id]}`);
        p.readOnly = m.readOnly = st.modo !== 'manual';
        f.append(el('span', 'imp-nom', EST.NOMBRE[id]), p, el('span', 'imp-u', '%'), el('span', 'imp-u', '$'), m);
        return f;
      }));
      // validarImputacion devuelve null si está bien, o el texto de lo que falta
      const mal = st.ids.length >= 2 ? EST.validarImputacion(st.imp, total()) : 'Marcá al menos dos estaciones (para una sola, elegila en la lista).';
      pie.textContent = st.aviso || mal || `Suma 100 % · ${EST.plata2(total())} repartidos: ${EST.leyenda(st.imp)}`;
      pie.classList.toggle('mal', !!st.aviso || !!mal);
    };
    const refrescar = () => { calcular(); pintar(); };
    const mostrar = () => { const on = sel.value === VARIAS; caja.hidden = !on; if (on) { if (st.ids.length < 2) st.ids = EST.normalizarSeleccion(dash.params().est || '').length >= 2 ? EST.normalizarSeleccion(dash.params().est) : [...EST.IDS]; refrescar(); } };
    sel.addEventListener('change', mostrar);
    una.onclick = () => { sel.value = ''; if (sel.value !== '') sel.selectedIndex = 0; mostrar(); sel.focus(); };
    MODOS.forEach(([m]) => { bModo[m].onclick = () => { st.modo = m; refrescar(); }; });
    caja.addEventListener('change', (ev) => {
      const t = ev.target; if (!t.dataset || !t.dataset.imp) return;
      if (t.dataset.imp === 'est') { st.ids = EST.IDS.filter((id) => checks[id].checked); refrescar(); return; }
      if (st.modo !== 'manual') return;
      const id = t.dataset.id, tot = total();
      if (t.dataset.imp === 'p') st.imp[id] = { p: EST.r2(t.value), m: EST.r2(tot * EST.r2(t.value) / 100) };
      else st.imp[id] = { p: tot ? EST.r2(EST.r2(t.value) * 100 / tot) : 0, m: EST.r2(t.value) };
      // el último importe absorbe el redondeo cuando los porcentajes ya suman 100
      const suma = EST.r2(st.ids.reduce((s, k) => s + ((st.imp[k] && st.imp[k].p) || 0), 0));
      if (Math.abs(suma - 100) < 0.005) st.imp = EST.repartirPorPorcentaje(Object.fromEntries(st.ids.map((k) => [k, st.imp[k].p])), tot);
      pintar();
    });
    // si cambia el importe o la fecha mientras el reparto está abierto, se recalcula
    form.addEventListener('input', (ev) => { if (caja.hidden || caja.contains(ev.target)) return; refrescar(); });
    form.addEventListener('reset', () => setTimeout(() => { st.modo = 'iguales'; st.ids = []; st.imp = {}; sacarGrupo(); caja.hidden = true; // una estación elegida arriba es la sugerida al cargar
      const s = EST.normalizarSeleccion(dash.params().est || ''); if (s.length === 1) { const o = [...sel.options].find((x) => { const e = EST.estacionesDe(x.value); return e.tipo === 'estacion' && e.ids[0] === s[0]; }); if (o) sel.value = o.value; } }, 0));
    // al editar un registro repartido se vuelve a abrir su reparto
    form.addEventListener('gs-cargado', () => setTimeout(() => {
      const rid = (form.querySelector('input[name="_rid"]') || {}).value;
      const r = ((dash.data(ds).data) || []).find((y) => y.id === rid);
      if (r && EST.tieneReparto(r)) {
        st.modo = r.imputacion_modo && MODOS.some(([m]) => m === r.imputacion_modo) ? r.imputacion_modo : 'manual';
        st.ids = EST.alcanceDe(r).ids; st.imp = Object.fromEntries(st.ids.map((id) => [id, { p: EST.r2(r.imputacion[id].p), m: EST.r2(r.imputacion[id].m) }]));
        sel.value = VARIAS; caja.hidden = false;
        if (st.modo === 'manual') pintar(); else refrescar();
      } else { caja.hidden = sel.value !== VARIAS; }
    }, 0));

    const previo = ERP.antes[ds];
    ERP.antes[ds] = (fila, prev, edicion) => {
      if (previo) previo(fila, prev, edicion);
      const valida = (m) => { const e = new Error(m); e.code = 'validacion'; throw e; };
      if (fila.estacion === VARIAS) {
        if (st.aviso) valida(st.aviso);
        const tot = EST.r2(campo in fila ? fila[campo] : prev[campo]);
        if (st.modo !== 'manual') calcular();
        const mal = st.ids.length >= 2 ? EST.validarImputacion(st.imp, tot) : 'Marcá al menos dos estaciones (para una sola, elegila en la lista).';
        if (mal) valida(`No se guardó: ${mal}`);
        fila.imputacion = Object.fromEntries(EST.alcanceDe({ imputacion: st.imp }).ids.map((id) => [id, { p: st.imp[id].p, m: st.imp[id].m }]));
        fila.imputacion_modo = st.modo;
        fila.estacion = EST.leyenda(fila.imputacion);
      } else if (edicion && EST.tieneReparto(prev)) {
        if ('estacion' in fila && fila.estacion !== prev.estacion) { fila.imputacion = null; fila.imputacion_modo = ''; }
        else if (campo in fila && Math.abs(EST.r2(fila[campo]) - EST.r2(prev[campo])) > 0.005) valida('No se guardó: cambió el importe de un registro repartido. Revisá el reparto entre estaciones.');
      } else if (!edicion && EST.estacionesDe(fila.estacion).tipo === 'grupo') valida('No se guardó: elegí una estación o «Varias estaciones…» para repartir el importe.');
    };
  });
}

/* ---------- registros sin repartir (cargados a «Grupo», a una sociedad con dos estaciones o sin estación) ---------- */
function montarSinRepartir() {
  const dash = window.dash, ERP = window.ERP;
  const DE = Object.keys(EST.CAMPO_IMPORTE);
  // lo que el perfil no lee (los comprobantes B, para Consulta) no entra en su lista: no es un total incompleto, es que no le corresponde
  const leo = (ds) => { const P = window.ERP_PERMISOS; return !P || P.lee(ds); };
  const filas = () => DE.filter(leo).flatMap((ds) => { const d = dash.data(ds); return d && d.status === 'ok' ? d.data.filter((r) => !/^anulad/i.test(r.estado || '')).map((r) => ({ ds, r, motivo: EST.sinRepartir(r) })).filter((x) => x.motivo) : []; });
  ERP.sinRepartir = filas;
  dash.draw('sin_repartir', (tb) => {
    const fs = filas();
    if (!fs.length) return window.spVacia(tb, 6, 'No hay registros para repartir: todos tienen su estación.');
    tb.replaceChildren(...fs.slice(0, 300).map(({ ds, r, motivo }) => {
      const tr = el('tr'); const campo = EST.CAMPO_IMPORTE[ds];
      const b = el('button', 'gs-act', 'Repartir'); b.type = 'button';
      b.onclick = () => { if (['egresos', 'facturas', 'ordenes_compra'].includes(ds) && ERP.repartirRegistro) return ERP.repartirRegistro(ds, r); const f = document.querySelector(`form.gs-form[data-ds="${ds}"]`); const sub = f && f.closest('[data-subpanel]'); if (sub) ERP.abrir(null, sub.dataset.subpanel, true); setTimeout(() => ERP.editar(ds, r), 150); };
      // gastos, comprobantes y órdenes los reparte el servidor (imputarRegistro): lo ofrece a quien carga Gastos y Compras, aunque no escriba la colección
      const porServidor = ['egresos', 'facturas', 'ordenes_compra'].includes(ds) && ERP.repartirRegistro; const P = window.ERP_PERMISOS;
      const ta = el('td', 'gs-acciones'); if (porServidor ? (!P || P.editaArea('pagos')) : ERP.puedeEditar(ds)) ta.appendChild(b);
      const imp = el('td', 'gs-num', EST.plata2(r[campo]));
      tr.append(el('td', null, (window.ERP_ETIQ && window.ERP_ETIQ[ds]) || ds), el('td', null, r.id), el('td', null, r.descripcion || r.concepto || r.tercero || r.beneficiario || r.proveedor || ''), imp, el('td', null, motivo), ta);
      return tr;
    }));
  });
  dash.draw('sin_repartir_n', (s) => { const n = filas().length; s.textContent = n ? `${n} registro${n === 1 ? '' : 's'} para repartir` : 'Sin pendientes'; });
  document.querySelectorAll('#sr-exportar').forEach((b) => b.addEventListener('click', async () => {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lineas = [['Tipo', 'Código', 'Fecha', 'Detalle', 'Importe', 'Cargado a', 'Motivo'].map(q).join(';'), ...filas().map(({ ds, r, motivo }) => [(window.ERP_ETIQ && window.ERP_ETIQ[ds]) || ds, r.id, r.fecha || r.fecha_emision || r.vence || '', r.descripcion || r.concepto || r.tercero || r.beneficiario || '', String(r[EST.CAMPO_IMPORTE[ds]] ?? '').replace('.', ','), r.estacion || r.empresa || r.unidad || '', motivo].map(q).join(';'))];
    const dl = await window.claude.use('downloads');
    await dl.save({ filename: `registros-para-repartir-${window.SP_HOY()}.csv`, data: `\ufeff${lineas.join('\r\n')}`, mime: 'text/csv;charset=utf-8' });
  }));
}

/* ---------- registros anulados: a la vista, con motivo, y reactivables por Gerencia o Administrador ---------- */
function montarAnulados(datos) {
  const dash = window.dash, ERP = window.ERP;
  const fechaHora = (iso) => (typeof iso === 'string' && iso.length >= 16 ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)} ${iso.slice(11, 16)}` : '');
  const filas = () => Object.entries(COLECCIONES).flatMap(([col, ds]) => {
    if (QUITAR.SIN_NIVELES.includes(col) || QUITAR.MAESTROS[col]) return [];
    const t = QUITAR.seAparta(col) ? datos.leer(`${ds}_anulados`) : datos.leer(ds);
    const lista = t && t.status === 'ok' && Array.isArray(t.data) ? t.data.filter((r) => QUITAR.estaAnulado(r)) : [];
    return lista.map((r) => ({ ds, col, r }));
  }).sort((a, b) => String(b.r.anulado_el || b.r.anulado || b.r.modificado || '').localeCompare(String(a.r.anulado_el || a.r.anulado || a.r.modificado || '')));
  ERP.anulados = filas;
  dash.draw('anulados_n', (e) => { const n = filas().length; e.textContent = n ? `${n} registro${n === 1 ? '' : 's'} anulado${n === 1 ? '' : 's'}` : 'Sin registros anulados'; });
  dash.draw('anulados', (tb) => {
    const fs = filas();
    if (!fs.length) return window.spVacia(tb, 9, 'No hay registros anulados.');
    tb.replaceChildren(...fs.slice(0, 300).map(({ ds, col, r }) => {
      const tr = el('tr'); const imp = ERP.importeDe(r);
      const ta = el('td', 'gs-acciones');
      if (ERP.gerencia() && ERP.puedeEditar(ds === 'cheques_todos' ? 'cheques_reg' : ds)) { const b = el('button', 'gs-act', 'Reactivar'); b.type = 'button'; b.onclick = () => ERP.reactivar(ds, r); ta.appendChild(b); }
      const mot = el('td', null, r.motivo_anulacion || '—'); mot.style.whiteSpace = 'normal'; mot.style.minWidth = '180px';
      tr.append(el('td', null, (window.ERP_ETIQ && (window.ERP_ETIQ[ds === 'cheques_todos' ? 'cheques_reg' : ds] || window.ERP_ETIQ[col])) || col), el('td', null, r.id), el('td', null, ERP.detalleDe(r)), el('td', 'gs-num', imp ? EST.plata2(imp[1]) : '—'),
        el('td', null, ERP.estacionDe(r)), el('td', null, fechaHora(r.anulado_el || r.anulado) || '—'), el('td', null, r.anulado_por ? ERP.nombre(r.anulado_por) : '—'), mot, ta);
      return tr;
    }));
  });
}

/* ---------- foto de datos y comparación con GSala (solo Administrador; todo es de lectura) ---------- */
function montarVerificacion(ctx, role, datos) {
  const $ = (s) => document.querySelector(s);
  if (role !== 'admin' || !$('#vd-foto')) return;
  const decir = (sel, t, tipo) => { const e = $(sel); if (!e) return; e.textContent = t || ''; e.className = `us-msg ${tipo || ''}`; e.hidden = !t; };
  const error = (e) => (e && e.message ? e.message.replace(/^Firebase(Error)?:\s*/, '') : 'No se pudo completar.');
  const cuando = (iso) => (typeof iso === 'string' && iso.length >= 16 ? new Intl.DateTimeFormat('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '—');
  const csv = async (nombre, lineas) => { const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`; const dl = await window.claude.use('downloads'); await dl.save({ filename: nombre, data: `\ufeff${lineas.map((l) => l.map(q).join(';')).join('\r\n')}`, mime: 'text/csv;charset=utf-8' }); };
  const foto = ctx.llamar('fotoDatos');
  let fotos = [];
  const diferencias = (r) => {
    const caja = $('#vd-dif'); caja.hidden = false;
    const tit = el('p', 'sp-take gs-take-s', r.iguales ? `Idénticas: ${r.a.registros} registros y ${EST.plata2(r.a.importe)} en las dos.` : `Hay diferencias en ${r.total_celdas} celdas (colección · estación · mes).`);
    if (r.iguales) { caja.replaceChildren(tit); return; }
    const t = el('table', 'sp-table gs-left'); const th = el('tr'); ['Colección', 'Estación', 'Mes', 'Registros antes', 'Registros después', 'Importe antes', 'Importe después'].forEach((h) => th.appendChild(el('th', null, h))); t.appendChild(th);
    (r.celdas || []).forEach((c) => { const tr = el('tr'); tr.append(el('td', null, c.coleccion), el('td', null, c.estacion || 'Sin estación'), el('td', null, c.mes || 'Sin fecha'), el('td', 'gs-num', String(c.antes[0])), el('td', 'gs-num', String(c.despues[0])), el('td', 'gs-num', EST.plata2(c.antes[1])), el('td', 'gs-num', EST.plata2(c.despues[1]))); t.appendChild(tr); });
    caja.replaceChildren(tit, t);
  };
  // callado: después de tomar una foto, la lista se refresca sin pisar el mensaje con el resultado
  const listar = async (callado) => {
    if (callado !== true) decir('#vd-msg', 'Buscando las fotos guardadas…');
    try {
      fotos = (await foto({ modo: 'listar' })).fotos || [];
      $('#vd-lista').hidden = false;
      $('#vd-filas').replaceChildren(...(fotos.length ? fotos.map((f, i) => {
        const tr = el('tr'); const td = el('td', 'gs-acciones');
        const ahora = el('button', 'gs-act', 'Comparar con la base de ahora'); ahora.type = 'button';
        ahora.onclick = async () => { decir('#vd-msg', 'Comparando…'); try { diferencias(await foto({ modo: 'comparar', a: f.id })); decir('#vd-msg', ''); } catch (e) { decir('#vd-msg', error(e), 'err'); } };
        td.appendChild(ahora);
        if (fotos[i + 1]) { const ant = el('button', 'gs-act', 'Comparar con la anterior'); ant.type = 'button'; ant.onclick = async () => { decir('#vd-msg', 'Comparando…'); try { diferencias(await foto({ modo: 'comparar', a: fotos[i + 1].id, b: f.id })); decir('#vd-msg', ''); } catch (e) { decir('#vd-msg', error(e), 'err'); } }; td.appendChild(ant); }
        const bajar = el('button', 'gs-act', 'Bajar (CSV)'); bajar.type = 'button';
        bajar.onclick = async () => { try { const x = (await foto({ modo: 'bajar', id: f.id })).foto; await csv(`foto-de-datos-${String(x.tomada || '').slice(0, 10)}.csv`, [['Colección', 'Estación', 'Mes', 'Registros', 'Suma de importes'], ...Object.entries(x.celdas || {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => { const [c, e, m] = k.split('|'); return [c, e || 'Sin estación', m || 'Sin fecha', v[0], String(v[1]).replace('.', ',')]; })]); } catch (e) { decir('#vd-msg', error(e), 'err'); } };
        td.appendChild(bajar);
        tr.append(el('td', null, cuando(f.tomada)), el('td', null, f.origen || ''), el('td', 'gs-num', String(f.registros)), el('td', 'gs-num', EST.plata2(f.importe)), el('td', null, f.huella || ''), td);
        return tr;
      }) : [(() => { const tr = el('tr'); const td = el('td', null, 'Todavía no hay fotos guardadas.'); td.colSpan = 6; tr.appendChild(td); return tr; })()]));
      if (callado !== true) decir('#vd-msg', '');
    } catch (e) { decir('#vd-msg', error(e), 'err'); }
  };
  $('#vd-listar').addEventListener('click', listar);
  $('#vd-tomar').addEventListener('click', async (ev) => {
    const b = ev.currentTarget; b.disabled = true; decir('#vd-msg', 'Contando registros y sumando importes…');
    try {
      const r = await foto({ modo: 'tomar' });
      decir('#vd-msg', `Foto guardada: ${r.registros} registros, ${EST.plata2(r.importe)}, huella ${r.huella}.${r.contra ? (r.contra.iguales ? ' Idéntica a la foto anterior.' : ` Cambió respecto de la anterior en ${r.contra.total_celdas} celdas.`) : ''}`, 'ok');
      await listar(true);
    } catch (e) { decir('#vd-msg', error(e), 'err'); } finally { b.disabled = false; }
  });
  let comp = null;
  $('#vd-comparar').addEventListener('click', async (ev) => {
    const b = ev.currentTarget; b.disabled = true; decir('#vd-gs-msg', 'Leyendo GSala Finanzas y el ERP…');
    try {
      comp = await ctx.llamar('migrarGsala')({ modo: 'comparar' });
      const res = comp.resumen || {};
      decir('#vd-gs-msg', `${comp.filas.length} registros comparados: ${Object.entries(res).map(([k, v]) => `${v} ${k.toLowerCase()}`).join(' · ') || 'sin registros'}.`, 'ok');
      $('#vd-gs-tabla').hidden = false; $('#vd-gs-csv').hidden = false;
      const orden = (f) => (f.situacion === 'Igual' ? 1 : 0);
      $('#vd-gs-filas').replaceChildren(...comp.filas.slice().sort((x, y) => orden(x) - orden(y) || x.coleccion.localeCompare(y.coleccion)).slice(0, 400).map((f) => { const tr = el('tr'); const d = el('td', null, f.detalle || ''); d.style.whiteSpace = 'normal'; tr.append(el('td', null, f.coleccion), el('td', null, f.id), el('td', null, f.nombre || ''), el('td', null, f.situacion), d); return tr; }));
    } catch (e) { decir('#vd-gs-msg', error(e), 'err'); } finally { b.disabled = false; }
  });
  /* planilla de entrega de Proyectos: los registros congelados, sus egresos vinculados y sus adjuntos (solo lectura) */
  $('#vd-pry-csv').addEventListener('click', async (ev) => {
    const b = ev.currentTarget; b.disabled = true; decir('#vd-pry-msg', 'Leyendo los proyectos guardados…');
    try {
      const pry = await datos.todo('proyectos'); const egr = (await datos.todo('egresos')).filter((e) => String(e.proyecto || '').trim());
      const plano = (v) => (v == null ? '' : typeof v.toDate === 'function' ? v.toDate().toISOString() : typeof v === 'object' ? JSON.stringify(v) : v);
      const campos = [...new Set(pry.flatMap((p) => Object.keys(p)))].filter((k) => k !== 'id' && k !== 'adjuntos').sort();
      const adj = pry.flatMap((p) => (Array.isArray(p.adjuntos) ? p.adjuntos : []).map((a) => [p.id, p.nombre || '', (a && a.nombre) || '', (a && a.url) || '']));
      const de = (e) => pry.find((p) => p.id === e.proyecto || (p.codigo && p.codigo === e.proyecto));
      await csv(`entrega-proyectos-${window.SP_HOY()}.csv`, [
        ['PROYECTOS', `${pry.length} registros`], ['Código', ...campos, 'Adjuntos (cantidad)'],
        ...pry.map((p) => [p.id, ...campos.map((k) => plano(p[k])), Array.isArray(p.adjuntos) ? p.adjuntos.length : 0]),
        [], ['EGRESOS VINCULADOS', `${egr.length} registros`], ['Proyecto', 'Nombre del proyecto', 'Egreso', 'Fecha', 'Concepto', 'Rubro', 'Beneficiario', 'Importe', 'Estación', 'Estado'],
        ...egr.map((e) => [e.proyecto, (de(e) || {}).nombre || '', e.id, e.fecha || '', e.concepto || '', e.categoria || '', e.beneficiario || '', e.importe ?? '', e.estacion || '', e.estado || '']),
        [], ['ADJUNTOS', `${adj.length} archivos`], ['Proyecto', 'Nombre del proyecto', 'Archivo', 'Dirección'], ...adj,
      ]);
      decir('#vd-pry-msg', `Planilla generada: ${pry.length} proyectos, ${egr.length} egresos vinculados y ${adj.length} adjuntos.`, 'ok');
    } catch (e) { decir('#vd-pry-msg', error(e), 'err'); } finally { b.disabled = false; }
  });
  /* resumen para GSala Finanzas: la clave la genera y la apaga el Administrador; el servidor guarda solo su huella */
  const claveRes = ctx.llamar('claveResumenGsala');
  const pintarRes = (r) => { $('#vd-res-estado').textContent = r.activa ? `Encendido · clave vigente terminada en …${r.termina}` : 'Apagado · nadie puede consultar el resumen'; $('#vd-res-revocar').hidden = !r.activa; $('#vd-res-generar').textContent = r.activa ? 'Cambiar la clave' : 'Generar una clave'; };
  claveRes({ accion: 'estado' }).then(pintarRes).catch(() => { $('#vd-res-estado').textContent = 'No se pudo consultar el estado.'; });
  $('#vd-res-generar').addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    if (!(await confirmar({ tipo: 'modificar', titulo: 'Generar la clave del resumen para GSala', accion: 'Vas a **generar una clave** para que GSala Finanzas consulte el resumen del ERP.', registro: [['Qué entrega', 'Totales de ventas, gastos, compras y planes de pago por estación, rubro y mes'], ['Qué no entrega', 'Comprobantes, clientes, proveedores ni conceptos']], consecuencias: ['El resumen queda **encendido**: quien tenga la clave puede leer esos totales.', 'Si ya había una clave, **deja de servir** en el acto.', 'La clave se muestra **una sola vez**. Se puede apagar cuando quieras.'], boton: 'Generar la clave' }))) return;
    b.disabled = true; decir('#vd-res-msg', 'Generando…');
    try {
      const r = await claveRes({ accion: 'generar' }); pintarRes(r);
      const caja = $('#vd-res-clave'); const cod = el('code', null, r.clave); const cop = el('button', 'gs-act', 'Copiar'); cop.type = 'button';
      cop.onclick = async () => { try { await navigator.clipboard.writeText(r.clave); cop.textContent = 'Copiada'; } catch { cop.textContent = 'Seleccioná el texto y copialo'; } };
      caja.replaceChildren('Clave nueva (no se vuelve a mostrar): ', cod, ' ', cop); caja.hidden = false;
      decir('#vd-res-msg', 'Clave generada. Copiala ahora y cargala en GSala Finanzas.', 'ok');
    } catch (e) { decir('#vd-res-msg', error(e), 'err'); } finally { b.disabled = false; }
  });
  $('#vd-res-revocar').addEventListener('click', async (ev) => {
    const b = ev.currentTarget;
    if (!(await confirmar({ tipo: 'modificar', titulo: 'Apagar el resumen para GSala', accion: 'Vas a **revocar la clave** del resumen para GSala Finanzas.', registro: [['Resumen', 'Ventas, gastos, compras y planes de pago en totales']], consecuencias: ['El resumen queda **apagado**: GSala deja de poder consultarlo hasta que generes otra clave.', 'No se borra ningún dato.'], boton: 'Apagar el resumen' }))) return;
    b.disabled = true;
    try { pintarRes(await claveRes({ accion: 'revocar' })); $('#vd-res-clave').hidden = true; decir('#vd-res-msg', 'Resumen apagado.', 'ok'); } catch (e) { decir('#vd-res-msg', error(e), 'err'); } finally { b.disabled = false; }
  });
  $('#vd-gs-csv').addEventListener('click', () => { if (comp) csv(`diferencias-erp-gsala-${window.SP_HOY()}.csv`, [['Qué es', 'Código', 'Nombre', 'Situación', 'Diferencia'], ...comp.filas.map((f) => [f.coleccion, f.id, f.nombre || '', f.situacion, f.detalle || ''])]); });
}

export function montarCimientos(ctx, datos, user, role) {
  const ERP = window.ERP;
  ERP.confirmar = confirmar;
  montarSelector(user);
  montarImputacion();
  montarSinRepartir();
  montarAnulados(datos);
  montarVerificacion(ctx, role, datos);
}
