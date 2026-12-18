/**
 * Recibos de haberes y costo laboral (reingeniería, fase 8): reglas puras, sin leer ni escribir nada.
 * Las usan el servidor (functions/haberes.js), la pantalla (src/shell/haberes.js) y las pruebas.
 *
 *  - Un recibo es de una persona (legajo), un período (mes y año) y un tipo de liquidación. Esa terna no se repite:
 *    el código del recibo sale de ella (REC-<legajo>-<AAAAMM>-<tipo>), así dos cargas del mismo recibo chocan en la base.
 *  - Bruto − descuentos = neto, con tolerancia de un peso. Aportes y contribuciones del empleador pueden ser cero.
 *  - El período no puede ser posterior al mes en curso, y la persona tiene que haber estado activa algún día del período.
 *  - Quién debía tener recibo sale de las fechas de ingreso y de baja del legajo: una persona en licencia sigue contando;
 *    una dada de baja a mitad de mes cuenta para ese mes. Antes del ingreso o después de la baja: «no corresponde».
 *  - Un período está completo para una persona con un recibo «Mensual», con las dos quincenas o con una «Liquidación final».
 *  - Costo laboral = remuneración bruta + aportes y contribuciones del empleador. No se compara con las ventas.
 *  - Totales de haberes por estación y mes (los que ve Gastos, sin nombres): netos y cargas sociales
 *    (descuentos retenidos al empleado + contribuciones del empleador).
 */
import { IDS, NOMBRE, estacionesDe, repartirIguales, repartirPorPesos, r2 } from './estaciones.js';

export const TIPOS_LIQ = ['Mensual', 'Primera quincena', 'Segunda quincena', 'Aguinaldo', 'Vacaciones', 'Liquidación final'];
const COD_TIPO = { Mensual: 'MEN', 'Primera quincena': 'Q1', 'Segunda quincena': 'Q2', Aguinaldo: 'SAC', Vacaciones: 'VAC', 'Liquidación final': 'FIN' };
export const ESTADOS_RECIBO = ['Cargado', 'Anulado'];
export const MAX_MB = 5;
export const TOLERANCIA = 1; // pesos: bruto − descuentos = neto
export const VARIACION_AVISO = 0.3; // el neto difiere más de un 30 % del recibo mensual anterior: la confirmación lo advierte (no bloquea)
export const DIA_AVISO = 10; // desde este día del mes se avisa si faltan recibos del mes anterior (configurable)
export const MOTIVO_MIN = 10;

const N = (v) => { if (v === '' || v == null) return NaN; const n = Number(v); return Number.isFinite(n) ? n : NaN; };
const txt = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const esFecha = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
export const esPeriodo = (p) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(p || ''));
export const anulado = (r) => !!r && (r.estado === 'Anulado' || !!r.anulado_el);
export const vale = (r) => !!r && !anulado(r);

/** Primer y último día del período «AAAA-MM». */
export function limites(periodo) {
  const [y, m] = String(periodo).split('-').map(Number);
  const fin = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { desde: `${periodo}-01`, hasta: fin };
}
/** Período anterior y siguiente. */
export const periodoMas = (periodo, n) => { const [y, m] = String(periodo).split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export const NOMBRE_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const periodoTexto = (p) => (esPeriodo(p) ? `${NOMBRE_MES[Number(p.slice(5, 7)) - 1]} ${p.slice(0, 4)}` : String(p || ''));

/** Código del recibo: la persona, el período y el tipo. */
export function codigoRecibo(legajoId, periodo, tipo) {
  const c = COD_TIPO[tipo];
  if (!c || !esPeriodo(periodo) || !/^[A-Za-z0-9_-]{1,40}$/.test(String(legajoId || ''))) return '';
  return `REC-${legajoId}-${periodo.replace('-', '')}-${c}`;
}

/** Fecha de baja de un legajo: la escrita; si está «Baja» sin fecha, la última modificación (para no pedir recibos de más). */
export function bajaDe(l) {
  if (esFecha(l && l.fecha_baja)) return l.fecha_baja;
  if (l && l.estado === 'Baja') return String(l.baja_el || l.modificado || l.creado || '').slice(0, 10) || '0000-01-01';
  return '';
}
/** ¿La persona estuvo activa algún día del período? (en licencia o vacaciones sigue contando) */
export function correspondeEn(l, periodo) {
  if (!l || anulado(l) || !esPeriodo(periodo)) return false;
  const { desde, hasta } = limites(periodo);
  const ingreso = esFecha(l.fecha_ingreso) ? l.fecha_ingreso : '';
  if (ingreso && ingreso > hasta) return false;
  const baja = bajaDe(l);
  if (baja && baja < desde) return false;
  return true;
}

/** Imputación del recibo por la estación del legajo: una estación = 100 %; «Grupo» o vacío = partes iguales entre las cuatro. */
export function imputacionDe(l, total) {
  const x = estacionesDe(l && (l.estacion_id ? NOMBRE[l.estacion_id] : l.estacion));
  const ids = x.ids.filter((id) => IDS.includes(id));
  if (ids.length === 1) return { estacion: NOMBRE[ids[0]], estacion_id: ids[0] };
  const reparto = ids.length > 1 ? repartirPorPesos(Object.fromEntries(ids.map((id) => [id, 1])), total) : repartirIguales(IDS, total);
  return { estacion: ids.length > 1 ? (x.tipo === 'sociedad' ? l.estacion : 'Varias') : 'Grupo', imputacion: reparto, imputacion_modo: 'legajo' };
}

/** Nombre para mostrar: «Apellido, Nombre». */
export const nombreDe = (l) => [txt(l && l.apellido, 60), txt(l && l.nombre, 60)].filter(Boolean).join(', ') || (l && l.id) || '';

/**
 * Revisa los datos de un recibo. `legajo` es la ficha; `hoy` el día de hoy (AAAA-MM-DD).
 * Devuelve { error } o { datos } con los importes redondeados y el costo calculado.
 */
export function normalizarRecibo(d, { legajo, hoy, conAdjunto = true } = {}) {
  const periodo = String(d.periodo || '');
  if (!esPeriodo(periodo)) return { error: 'Elegí el período (mes y año) del recibo.' };
  if (hoy && periodo > String(hoy).slice(0, 7)) return { error: 'El período no puede ser posterior al mes en curso.' };
  const tipo = String(d.tipo || '');
  if (!TIPOS_LIQ.includes(tipo)) return { error: 'Elegí el tipo de liquidación.' };
  if (!legajo) return { error: 'Elegí la persona (el legajo).' };
  if (!correspondeEn(legajo, periodo)) return { error: `${nombreDe(legajo)} no estuvo activo en ${periodoTexto(periodo)} (revisá las fechas de ingreso y de baja del legajo).` };
  const bruto = N(d.bruto), descuentos = N(d.descuentos), neto = N(d.neto), aportes = N(d.aportes);
  if (!(bruto > 0)) return { error: 'La remuneración bruta tiene que ser mayor que cero.' };
  if (!(descuentos >= 0)) return { error: 'Los descuentos son obligatorios (pueden ser cero).' };
  if (!(neto > 0)) return { error: 'El neto a pagar tiene que ser mayor que cero.' };
  if (!(aportes >= 0)) return { error: 'Los aportes y contribuciones del empleador son obligatorios (pueden ser cero).' };
  if (Math.abs(r2(bruto - descuentos) - r2(neto)) > TOLERANCIA) return { error: `No cierra: bruto menos descuentos da ${r2(bruto - descuentos).toLocaleString('es-AR')} y el neto escrito es ${r2(neto).toLocaleString('es-AR')} (se acepta hasta un peso de diferencia).` };
  if (d.fecha_pago && !esFecha(d.fecha_pago)) return { error: 'La fecha de pago no es válida.' };
  if (!conAdjunto) return { error: 'Adjuntá el recibo en PDF: es obligatorio.' };
  return {
    datos: {
      periodo, tipo, bruto: r2(bruto), descuentos: r2(descuentos), neto: r2(neto), aportes: r2(aportes), costo: r2(bruto + aportes),
      ...(d.fecha_pago ? { fecha_pago: d.fecha_pago } : {}), observaciones: txt(d.observaciones, 300),
    },
  };
}

/** Recibo mensual anterior de la misma persona (para comparar el neto). */
export function anteriorDe(recibos, legajoId, periodo) {
  return (recibos || []).filter((r) => vale(r) && r.legajo_id === legajoId && r.tipo === 'Mensual' && r.periodo < periodo).sort((a, b) => b.periodo.localeCompare(a.periodo))[0] || null;
}
/** Aviso (no bloquea) si el neto difiere más de un 30 % del recibo mensual anterior. */
export function variacion(neto, anterior) {
  if (!anterior || !(Number(anterior.neto) > 0)) return null;
  const v = (Number(neto) - Number(anterior.neto)) / Number(anterior.neto);
  return Math.abs(v) > VARIACION_AVISO ? { pct: Math.round(v * 100), anterior: anterior.neto, periodo: anterior.periodo } : null;
}

/** ¿El período está completo para la persona? (Mensual, las dos quincenas o la liquidación final) */
export function completoEn(recibos, legajoId, periodo) {
  const t = new Set((recibos || []).filter((r) => vale(r) && r.legajo_id === legajoId && r.periodo === periodo).map((r) => r.tipo));
  return t.has('Mensual') || t.has('Liquidación final') || (t.has('Primera quincena') && t.has('Segunda quincena'));
}
/** Estado de una persona en un período: 'No corresponde' · 'Falta' · 'Cargado'. */
export function estadoEn(l, recibos, periodo) {
  if (!correspondeEn(l, periodo)) return 'No corresponde';
  return completoEn(recibos, l.id, periodo) ? 'Cargado' : 'Falta';
}
/** Personas a las que les falta el recibo del período. */
export const faltantes = (legajos, recibos, periodo) => (legajos || []).filter((l) => !anulado(l) && estadoEn(l, recibos, periodo) === 'Falta');

/**
 * Grilla del mes: una fila por cada legajo activo en algún día del período, con el recibo de ese tipo (si está) y el estado.
 * estado: 'Falta' · 'Cargado' · 'Reemplazado' (cargado y con una versión anterior del archivo).
 */
export function grilla(legajos, recibos, periodo, tipo = 'Mensual') {
  return (legajos || []).filter((l) => !anulado(l) && correspondeEn(l, periodo)).map((l) => {
    const r = (recibos || []).find((x) => vale(x) && x.legajo_id === l.id && x.periodo === periodo && x.tipo === tipo) || null;
    const estado = r ? ((r.versiones || []).length ? 'Reemplazado' : 'Cargado') : 'Falta';
    return { legajo: l, recibo: r, estado };
  }).sort((a, b) => nombreDe(a.legajo).localeCompare(nombreDe(b.legajo)));
}

/** Matriz anual: personas × doce meses. Celda: 'Cargado' · 'Falta' · 'No corresponde' · 'Futuro' (meses que todavía no llegaron). */
export function matrizAnual(legajos, recibos, anio, hoy) {
  const mesHoy = String(hoy || '').slice(0, 7);
  const meses = Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, '0')}`);
  const filas = (legajos || []).filter((l) => !anulado(l) && meses.some((p) => correspondeEn(l, p))).map((l) => ({
    // el mes en curso todavía no se liquidó: si no está cargado dice «En curso», no «Falta»
    legajo: l, celdas: meses.map((p) => { if (mesHoy && p > mesHoy) return 'Futuro'; const e = estadoEn(l, recibos, p); return p === mesHoy && e === 'Falta' ? 'En curso' : e; }),
  })).sort((a, b) => nombreDe(a.legajo).localeCompare(nombreDe(b.legajo)));
  return { meses, filas };
}

/** Cuántos faltan por período, desde el primero con algún legajo activo hasta el mes anterior al actual (el mes en curso aparte). */
export function faltantesPorPeriodo(legajos, recibos, hoy, cuantos = 12) {
  const actual = String(hoy).slice(0, 7);
  const out = [];
  for (let i = cuantos; i >= 0; i--) {
    const p = periodoMas(actual, -i);
    const f = faltantes(legajos, recibos, p);
    if (f.length) out.push({ periodo: p, cantidad: f.length, personas: f.map(nombreDe), actual: p === actual });
  }
  return out;
}

/** ¿Hay que avisar? Desde el día `dia` de cada mes, si faltan recibos del mes anterior. */
export function aviso(legajos, recibos, hoy, dia = DIA_AVISO) {
  const d = Number(String(hoy).slice(8, 10));
  if (!(d >= (Number(dia) || DIA_AVISO))) return null;
  const p = periodoMas(String(hoy).slice(0, 7), -1);
  const f = faltantes(legajos, recibos, p);
  return f.length ? { periodo: p, cantidad: f.length, personas: f.map(nombreDe) } : null;
}

/** Parte de un importe que le toca a cada estación según la imputación del recibo. */
function porEstacion(r, campo) {
  const total = Number(r[campo]) || 0;
  if (r.imputacion && typeof r.imputacion === 'object') {
    const ids = IDS.filter((id) => r.imputacion[id]);
    const pesos = Object.fromEntries(ids.map((id) => [id, Number(r.imputacion[id].p) || 0]));
    const rep = repartirPorPesos(pesos, total);
    return Object.fromEntries(ids.map((id) => [id, Number(rep[id].m) || 0]));
  }
  const id = r.estacion_id && IDS.includes(r.estacion_id) ? r.estacion_id : (estacionesDe(r.estacion).ids[0] || '');
  return id ? { [id]: total } : { sin: total };
}

/**
 * Totales de haberes por estación de un período (lo que ve Gastos, sin nombres): netos, descuentos, contribuciones,
 * cargas sociales (descuentos + contribuciones), bruto, costo y cantidad de recibos.
 */
export function totalesPeriodo(recibos, periodo) {
  const out = {};
  (recibos || []).filter((r) => vale(r) && r.periodo === periodo).forEach((r) => {
    const partes = { neto: porEstacion(r, 'neto'), descuentos: porEstacion(r, 'descuentos'), aportes: porEstacion(r, 'aportes'), bruto: porEstacion(r, 'bruto') };
    Object.keys(partes.neto).forEach((id) => {
      const t = out[id] || (out[id] = { periodo, estacion_id: id, estacion: NOMBRE[id] || 'Sin estación', netos: 0, descuentos: 0, contribuciones: 0, cargas_sociales: 0, bruto: 0, costo: 0, recibos: 0 });
      t.netos = r2(t.netos + (partes.neto[id] || 0));
      t.descuentos = r2(t.descuentos + (partes.descuentos[id] || 0));
      t.contribuciones = r2(t.contribuciones + (partes.aportes[id] || 0));
      t.bruto = r2(t.bruto + (partes.bruto[id] || 0));
      t.cargas_sociales = r2(t.descuentos + t.contribuciones);
      t.costo = r2(t.bruto + t.contribuciones);
      t.recibos += 1;
    });
  });
  return out;
}

/** Costo laboral por período, estación y persona (bruto + contribuciones del empleador), desde los recibos vigentes. */
export function costoLaboral(recibos, { desde = '', hasta = '' } = {}) {
  const ok = (recibos || []).filter((r) => vale(r) && (!desde || r.periodo >= desde) && (!hasta || r.periodo <= hasta));
  const periodos = [...new Set(ok.map((r) => r.periodo))].sort();
  const porPeriodo = periodos.map((p) => {
    const t = totalesPeriodo(ok, p);
    return { periodo: p, estaciones: t, costo: r2(Object.values(t).reduce((s, x) => s + x.costo, 0)), netos: r2(Object.values(t).reduce((s, x) => s + x.netos, 0)) };
  });
  const personas = {};
  ok.forEach((r) => {
    const k = r.legajo_id;
    const x = personas[k] || (personas[k] = { legajo_id: k, nombre: r.legajo || k, estacion: r.estacion || '', bruto: 0, aportes: 0, costo: 0, neto: 0, recibos: 0 });
    x.bruto = r2(x.bruto + (Number(r.bruto) || 0)); x.aportes = r2(x.aportes + (Number(r.aportes) || 0));
    x.costo = r2(x.costo + (Number(r.costo) || 0)); x.neto = r2(x.neto + (Number(r.neto) || 0)); x.recibos += 1;
  });
  return { periodos: porPeriodo, personas: Object.values(personas).sort((a, b) => b.costo - a.costo) };
}

/** Propuesta de persona para un archivo de la carga en lote: el CUIL que traiga el nombre del archivo (11 dígitos, con o sin guiones). */
export function propuestaPorArchivo(nombreArchivo, legajos) {
  const dig = String(nombreArchivo || '').replace(/[^0-9]/g, ' ').split(/\s+/).join('');
  const m = /(\d{2})\D?(\d{8})\D?(\d)/.exec(String(nombreArchivo || ''));
  const candidatos = new Set();
  if (m) candidatos.add(`${m[1]}${m[2]}${m[3]}`);
  for (let i = 0; i + 11 <= dig.length; i++) candidatos.add(dig.slice(i, i + 11));
  const hallados = (legajos || []).filter((l) => !anulado(l) && l.cuil && candidatos.has(String(l.cuil).replace(/\D/g, '')));
  return hallados.length === 1 ? hallados[0] : null;
}
