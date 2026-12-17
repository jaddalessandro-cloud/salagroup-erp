/**
 * Maestro de estaciones e imputación: la única definición de qué estaciones existen, cómo se escribían
 * antes y cómo se reparte un importe entre varias.
 *
 * Lo usan la pantalla (src/shell/estaciones.js → window.ERP_EST), el servidor (foto de datos) y las pruebas.
 * Las reglas de la base repiten la validación del reparto en su propio lenguaje (firestore.rules, impOk).
 * Es cálculo puro: no lee ni escribe nada.
 *
 * Reglas (docs/modificaciones.md, «Fase 1 — Cimientos»):
 *  - Hay cuatro estaciones. «Todas» (el botón «Grupo» de la barra) es una vista, nunca un valor de carga.
 *    La barra muestra Tolosa y Olmos siempre juntas, en el botón «Alvemem»; los datos se siguen cargando por estación.
 *  - Un registro viejo con una sola estación escrita se lee como 100 % de esa estación, sin migrarlo.
 *  - Lo cargado a «Grupo», a una sociedad con más de una estación o con un texto desconocido queda
 *    «sin repartir»: cuenta en «Todas» (y, si es de una sociedad, cuando están marcadas todas sus estaciones).
 *  - Un reparto guarda, por estación, el porcentaje (p) y el importe (m). Los porcentajes suman 100 y los
 *    importes suman el total del registro; la última estación absorbe el redondeo de centavos.
 */
export const ESTACIONES = [
  { id: 'shell', nombre: 'Shell', sociedad: 'DSB Asociados SRL', localidad: 'Magdalena' },
  { id: 'ypf', nombre: 'YPF', sociedad: 'Combustibles Magdalena SRL', localidad: 'Magdalena' },
  { id: 'tolosa', nombre: 'Tolosa', sociedad: 'Alvemem SRL', localidad: 'Tolosa' },
  { id: 'olmos', nombre: 'Olmos', sociedad: 'Alvemem SRL', localidad: 'Olmos' },
];
export const IDS = ESTACIONES.map((e) => e.id);
export const NOMBRE = Object.fromEntries(ESTACIONES.map((e) => [e.id, e.nombre]));
export const SOCIEDAD = Object.fromEntries(ESTACIONES.map((e) => [e.id, e.sociedad]));

/**
 * Formas en que se escribió cada estación o sociedad hasta ahora → estaciones que alcanza.
 * Son exactamente las que ya reconocía el filtro por unidad: agregar una cambia qué registros ve cada estación.
 */
export const EQUIVALENCIAS = [
  { ids: ['shell'], tipo: 'estacion', textos: ['Shell', 'Shell (DSB)', 'DSB'] },
  { ids: ['ypf'], tipo: 'estacion', textos: ['YPF', 'YPF (Comb. Magdalena)', 'Comb. Magdalena'] },
  { ids: ['tolosa'], tipo: 'estacion', textos: ['Tolosa', 'Alvemem · Tolosa'] },
  { ids: ['olmos'], tipo: 'estacion', textos: ['Olmos', 'Alvemem · Olmos'] },
  { ids: ['tolosa', 'olmos'], tipo: 'sociedad', textos: ['Alvemem'] },
  { ids: [], tipo: 'grupo', textos: ['Grupo', 'Grupo consolidado', 'Sala', 'Todas'] },
];
const clave = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const INDICE = new Map();
EQUIVALENCIAS.forEach((e) => e.textos.forEach((t) => INDICE.set(clave(t), e)));

const N = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
/** a centavos, sin que el punto flotante tuerza los medios */
export const r2 = (v) => Math.round(Number((N(v) * 100).toPrecision(15))) / 100;
const orden = (ids) => IDS.filter((id) => ids.includes(id));

/**
 * Qué estaciones alcanza un texto de estación.
 * tipo: 'estacion' (una), 'sociedad' (varias, sin repartir), 'leyenda' (el texto de un reparto), 'grupo', 'vacio' o 'desconocido'.
 */
export function estacionesDe(texto) {
  const k = clave(texto);
  if (!k) return { ids: [], tipo: 'vacio' };
  const e = INDICE.get(k);
  if (e) return { ids: [...e.ids], tipo: e.tipo };
  // la leyenda de un reparto («Tolosa 50 % · Olmos 50 %»): la llevan los registros derivados que no guardan el
  // detalle (el cheque que paga una factura repartida). Alcanza a esas estaciones, igual que el reparto de origen.
  const partes = String(texto).split('·').map((x) => /^\s*(.+?)\s+\d+(?:[.,]\d+)?\s*%\s*$/.exec(x));
  if (partes.length >= 2 && partes.every(Boolean)) {
    const es = partes.map((m) => INDICE.get(clave(m[1])));
    if (es.every((x) => x && x.tipo === 'estacion')) return { ids: orden(es.map((x) => x.ids[0])), tipo: 'leyenda' };
  }
  return { ids: [], tipo: 'desconocido' };
}

/** ¿El registro tiene un reparto explícito entre estaciones? */
export const tieneReparto = (r) => !!(r && r.imputacion && typeof r.imputacion === 'object' && Object.keys(r.imputacion).some((k) => IDS.includes(k)));

/**
 * Alcance de un registro: estaciones y cómo se llegó a ellas.
 *  modo 'reparto'  → reparto explícito (imputacion)
 *  modo 'lista'    → lista de estaciones alcanzadas, sin importes (estaciones)
 *  modo 'texto'    → el campo de siempre (estacion, empresa o unidad)
 */
export function alcanceDe(r) {
  if (tieneReparto(r)) return { ids: orden(Object.keys(r.imputacion)), modo: 'reparto', tipo: 'reparto' };
  if (r && Array.isArray(r.estaciones) && r.estaciones.some((x) => IDS.includes(x))) return { ids: orden(r.estaciones), modo: 'lista', tipo: 'lista' };
  const x = estacionesDe(r ? (r.estacion || r.empresa || r.unidad || '') : '');
  return { ids: x.ids, modo: 'texto', tipo: x.tipo };
}

/** Selección normalizada: lista ordenada de estaciones; vacía = «Todas» (marcar las cuatro es lo mismo). */
export function normalizarSeleccion(sel) {
  const ids = orden((Array.isArray(sel) ? sel : String(sel || '').split(',')).map((x) => clave(x)));
  return ids.length === IDS.length ? [] : ids;
}

/**
 * ¿El registro se ve con esta selección de estaciones?
 *  - «Todas»: siempre.
 *  - con una o más estaciones elegidas: si TODAS las estaciones del registro están elegidas. Vale igual para una
 *    estación sola, una sociedad completa (Alvemem = Tolosa + Olmos) y un reparto entre varias.
 *    Así un importe nunca se cuenta dos veces: un registro repartido entre Shell e YPF no entra entero en la vista
 *    de Shell y otra vez en la de YPF; entra una vez, cuando se miran las dos (o «Todas»). Lo que le toca a cada
 *    estación de los registros que quedan afuera lo informa `parteDe` (la pantalla lo avisa debajo de la barra).
 *    Lo que no tiene estación (Grupo, vacío, desconocido) solo se ve en «Todas».
 */
export function enSeleccion(r, sel) {
  const s = normalizarSeleccion(sel);
  if (!s.length) return true;
  const a = alcanceDe(r);
  if (!a.ids.length) return false;
  return a.ids.every((id) => s.includes(id));
}

/**
 * Parte de un importe que corresponde a la selección.
 * Devuelve { importe, total, pct, parcial }: parcial = true cuando se ve menos que el total del registro.
 */
export function parteDe(r, sel, total) {
  const t = N(total);
  const s = normalizarSeleccion(sel);
  if (!s.length || !tieneReparto(r)) return { importe: t, total: t, pct: 100, parcial: false };
  const mias = Object.entries(r.imputacion).filter(([k]) => s.includes(k));
  const pct = r2(mias.reduce((x, [, v]) => x + N(v && v.p), 0));
  const guardado = r2(mias.reduce((x, [, v]) => x + N(v && v.m), 0));
  const base = r2(Object.values(r.imputacion).reduce((x, v) => x + N(v && v.m), 0));
  // si el total del registro ya no coincide con lo repartido (se cambió el importe sin pasar por la pantalla), se recalcula por porcentaje
  const importe = Math.abs(base - t) < 0.005 ? guardado : r2(t * pct / 100);
  return { importe, total: t, pct, parcial: pct < 99.995 };
}

/** «Tolosa 50 % · Olmos 50 %» */
export function leyenda(imp) {
  if (!imp || typeof imp !== 'object') return '';
  const pct = (p) => String(r2(p)).replace('.', ',');
  return orden(Object.keys(imp)).map((id) => `${NOMBRE[id]} ${pct(N(imp[id].p))} %`).join(' · ');
}

/** Reparte `total` según pesos por estación ({ tolosa: 3, olmos: 1 }). La última estación absorbe el redondeo. */
export function repartirPorPesos(pesos, total) {
  const ids = orden(Object.keys(pesos || {})).filter((id) => N(pesos[id]) > 0);
  const suma = ids.reduce((s, id) => s + N(pesos[id]), 0);
  if (!ids.length || suma <= 0) return null;
  const t = r2(total); const imp = {}; let accP = 0, accM = 0;
  ids.forEach((id, i) => {
    const ultimo = i === ids.length - 1;
    const p = ultimo ? r2(100 - accP) : r2(N(pesos[id]) * 100 / suma);
    const m = ultimo ? r2(t - accM) : r2(t * p / 100);
    imp[id] = { p, m }; accP = r2(accP + p); accM = r2(accM + m);
  });
  return imp;
}
/** Partes iguales entre las estaciones marcadas. */
export const repartirIguales = (ids, total) => repartirPorPesos(Object.fromEntries(orden(ids || []).map((id) => [id, 1])), total);
/** Reparto manual por porcentaje: recalcula los importes; la última estación absorbe el redondeo de centavos. */
export function repartirPorPorcentaje(pcts, total) {
  const ids = orden(Object.keys(pcts || {})).filter((id) => N(pcts[id]) > 0);
  if (!ids.length) return null;
  const t = r2(total); const imp = {}; let accM = 0;
  ids.forEach((id, i) => { const p = r2(pcts[id]); const m = i === ids.length - 1 ? r2(t - accM) : r2(t * p / 100); imp[id] = { p, m }; accM = r2(accM + m); });
  return imp;
}
/** Reparto manual por importe: calcula los porcentajes; la última estación absorbe el redondeo. */
export function repartirPorImporte(montos, total) {
  const ids = orden(Object.keys(montos || {})).filter((id) => N(montos[id]) > 0);
  const t = r2(total);
  if (!ids.length || t <= 0) return null;
  const imp = {}; let accP = 0;
  ids.forEach((id, i) => { const m = r2(montos[id]); const p = i === ids.length - 1 ? r2(100 - accP) : r2(m * 100 / t); imp[id] = { p, m }; accP = r2(accP + p); });
  return imp;
}

/**
 * Pesos para el atajo «por litros del mes anterior»: litros vendidos por estación en el mes dado (AAAA-MM),
 * con las ventas por turno ya cargadas. Solo cuentan los productos medidos en litros.
 */
export function litrosDelMes(ventas, mes, ids) {
  const pesos = {};
  (ventas || []).forEach((r) => {
    if (!r || r.sin_ventas || String(r.fecha || '').slice(0, 7) !== mes) return;
    if (r.unidad && r.unidad !== 'Litros') return;
    const e = estacionesDe(r.estacion);
    if (e.tipo !== 'estacion' || (ids && !ids.includes(e.ids[0]))) return;
    pesos[e.ids[0]] = r2((pesos[e.ids[0]] || 0) + N(r.cantidad));
  });
  return pesos;
}
/** Mes anterior a una fecha AAAA-MM-DD (o AAAA-MM). */
export const mesAnterior = (fecha) => { const [y, m] = String(fecha).slice(0, 7).split('-').map(Number); const d = new Date(Date.UTC(y, m - 2, 1)); return d.toISOString().slice(0, 7); };

/** Devuelve un texto con el problema, o null si el reparto es válido para ese total. */
export function validarImputacion(imp, total) {
  if (!imp || typeof imp !== 'object' || Array.isArray(imp)) return 'Falta el reparto entre estaciones.';
  const ks = Object.keys(imp);
  if (ks.some((k) => !IDS.includes(k))) return 'El reparto nombra una estación que no existe.';
  if (ks.length < 2) return 'Un reparto lleva al menos dos estaciones. Para una sola, elegila en «Estación».';
  let sp = 0, sm = 0;
  for (const k of ks) {
    const v = imp[k] || {};
    if (typeof v.p !== 'number' || typeof v.m !== 'number' || !Number.isFinite(v.p) || !Number.isFinite(v.m)) return `Falta el porcentaje o el importe de ${NOMBRE[k]}.`;
    if (v.p <= 0 || v.m < 0) return `El porcentaje de ${NOMBRE[k]} tiene que ser mayor que cero.`;
    sp += v.p; sm += v.m;
  }
  const pct = (x) => String(r2(x)).replace('.', ',');
  if (Math.abs(sp - 100) > 0.005) return `Los porcentajes suman ${pct(sp)} %: tienen que sumar 100 %.`;
  if (Math.abs(sm - N(total)) > 0.005) return `Los importes repartidos suman ${pct(sm)} y el total es ${pct(N(total))}: tienen que coincidir.`;
  // el porcentaje y el importe de cada estación tienen que decir lo mismo (se tolera el redondeo: un milésimo del total más un peso)
  const margen = Math.abs(N(total)) * 0.001 + 1;
  const k = ks.find((x) => Math.abs(imp[x].m - N(total) * imp[x].p / 100) > margen);
  if (k) return `El importe de ${NOMBRE[k]} no coincide con su porcentaje del total.`;
  return null;
}

/** Campo del importe que se reparte en cada colección. Solo estas colecciones admiten reparto. */
export const CAMPO_IMPORTE = { egresos: 'importe', facturas: 'total', ordenes_compra: 'monto', cuentas: 'monto', contratos: 'monto', vencimientos: 'monto', gastos_b: 'total' };

/**
 * Selección de estaciones → unidad de las pantallas anteriores (resultados y deuda por empresa), que
 * muestran una unidad por vez. Una combinación que esas pantallas no conocen devuelve 'grupo' con combinada = true.
 */
export function unidadLegada(sel) {
  const s = normalizarSeleccion(sel);
  if (!s.length) return { emp: 'grupo', combinada: false };
  if (s.length === 1) return { emp: s[0], combinada: false };
  if (s.length === 2 && s.includes('tolosa') && s.includes('olmos')) return { emp: 'alvemem', combinada: false };
  return { emp: 'grupo', combinada: true };
}
/** Unidad anterior → selección (para enlaces y filtros guardados). */
export const seleccionDeUnidad = (emp) => ({ shell: ['shell'], ypf: ['ypf'], tolosa: ['tolosa'], olmos: ['olmos'], alvemem: ['tolosa', 'olmos'] }[emp] || []);

/** Nombre de la selección para títulos: «Todas las estaciones», «Shell», «Tolosa + Olmos». */
export const nombreSeleccion = (sel) => { const s = normalizarSeleccion(sel); return s.length ? s.map((id) => NOMBRE[id]).join(' + ') : 'Todas las estaciones'; };

/**
 * Motivo por el que un registro está «sin repartir», o '' si tiene estación:
 * lo cargado a Grupo, a una sociedad de varias estaciones, sin estación o con un texto que no se reconoce.
 */
export function sinRepartir(r) {
  const a = alcanceDe(r);
  if (a.modo !== 'texto') return '';
  if (a.tipo === 'estacion') return '';
  return { grupo: 'Cargado a «Grupo»', sociedad: 'Cargado a la sociedad, no a una estación', vacio: 'Sin estación', desconocido: 'Estación no reconocida' }[a.tipo] || '';
}

/** ¿El registro toca alguna de las estaciones elegidas? (más amplio que `enSeleccion`: alcanza con una en común). */
export function tocaSeleccion(r, sel) {
  const s = normalizarSeleccion(sel);
  if (!s.length) return true;
  return alcanceDe(r).ids.some((id) => s.includes(id));
}

/** Importe con separador de miles y dos decimales, como se muestra en el cuadro de confirmación. */
export const plata2 = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  const [e, d] = Math.abs(n).toFixed(2).split('.');
  return `${n < 0 ? '−' : ''}$ ${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${d}`;
};

/** Minutos durante los que la persona que cargó un registro puede descartarlo. */
export const MINUTOS_DESCARTE = 15;

/**
 * Lo que hereda un registro derivado (el egreso que nace al pagar una factura): la misma estación o el mismo
 * reparto, recalculado para su importe con los mismos porcentajes.
 */
export function heredar(origen, importe) {
  if (!tieneReparto(origen)) return { estacion: (origen && origen.estacion) || '' };
  const pcts = Object.fromEntries(Object.entries(origen.imputacion).filter(([id]) => IDS.includes(id)).map(([id, x]) => [id, x && x.p]));
  const imp = repartirPorPorcentaje(pcts, importe);
  return imp ? { estacion: leyenda(imp), imputacion: imp, imputacion_modo: origen.imputacion_modo || 'manual' } : { estacion: origen.estacion || '' };
}
