/**
 * Foto de datos (reingeniería, fase 0): cantidad de registros y suma de importes por colección, estación y mes.
 * Sirve para comprobar que una migración no perdió ni cambió nada: la foto de antes y la de después tienen que ser
 * idénticas (o diferir solo en lo que la migración dice que cambia). Es cálculo puro: lo usan el servidor y las pruebas.
 */
import { createHash } from 'node:crypto';

/** Campo del importe principal de cada colección (las que no figuran usan el primero que tengan de GENERICOS). */
export const IMPORTE = {
  egresos: 'importe', facturas: 'total', cuentas: 'monto', ordenes_compra: 'monto', contratos: 'monto', vencimientos: 'monto',
  cheques: 'importe', pagos_prov: 'importe', caja: 'importe', prestamos: 'capital', lineas_credito: 'autorizado', ventas_fisicas: 'importe',
  turnos_cierre: 'total_vendido', ventas_especiales: 'importe',
  cobros: 'importe', gastos_b: 'total',
};
const GENERICOS = ['importe', 'total', 'monto', 'capital', 'autorizado'];
/** Colecciones de funcionamiento, que cambian solas, y las del espacio reservado (que tiene su respaldo aparte): no entran en la foto. */
export const FUERA = ['historial', 'notif_estado', 'config', 'black_cheques', 'black_historial'];

const r2 = (v) => Math.round(Number((Number(v) * 100).toPrecision(15))) / 100;
const importeDe = (col, r) => {
  const k = IMPORTE[col] || GENERICOS.find((c) => typeof r[c] === 'number');
  return k && typeof r[k] === 'number' && Number.isFinite(r[k]) ? r[k] : 0;
};
const mesDe = (r) => {
  const f = [r.fecha, r.fecha_pago, r.fecha_emision, r.vence, r.vencimiento, r.creado].find((x) => typeof x === 'string' && /^\d{4}-\d{2}/.test(x));
  return f ? f.slice(0, 7) : 'sin fecha';
};
const estacionDe = (r) => String(r.estacion || r.empresa || r.unidad || '(sin estación)').trim() || '(sin estación)';

/**
 * @param registros { coleccion: [registro, …] }
 * @returns { formato, registros, importe, colecciones: { col: [n, suma] }, celdas: { 'col|estación|mes': [n, suma] }, huella }
 */
export function tomarFoto(registros) {
  const celdas = {}, colecciones = {};
  let n = 0, suma = 0;
  Object.keys(registros || {}).filter((c) => !FUERA.includes(c)).sort().forEach((col) => {
    const filas = registros[col] || [];
    colecciones[col] = [0, 0];
    filas.forEach((r) => {
      const v = importeDe(col, r), k = `${col}|${estacionDe(r)}|${mesDe(r)}`;
      const c = (celdas[k] ||= [0, 0]);
      c[0] += 1; c[1] = r2(c[1] + v);
      colecciones[col][0] += 1; colecciones[col][1] = r2(colecciones[col][1] + v);
      n += 1; suma = r2(suma + v);
    });
  });
  const orden = Object.keys(celdas).sort();
  const huella = createHash('sha256').update(orden.map((k) => `${k}=${celdas[k][0]};${celdas[k][1].toFixed(2)}`).join('\n')).digest('hex').slice(0, 16);
  return { formato: 'foto/1', registros: n, importe: suma, colecciones, celdas: Object.fromEntries(orden.map((k) => [k, celdas[k]])), huella };
}

/** Diferencias entre dos fotos. `iguales` es verdadero solo si coinciden todas las celdas. */
export function compararFotos(antes, despues) {
  const a = (antes && antes.celdas) || {}, b = (despues && despues.celdas) || {};
  const difs = [];
  [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().forEach((k) => {
    const x = a[k] || [0, 0], y = b[k] || [0, 0];
    if (x[0] !== y[0] || Math.abs(x[1] - y[1]) > 0.005) { const [col, estacion, mes] = k.split('|'); difs.push({ coleccion: col, estacion, mes, antes: x, despues: y }); }
  });
  const ca = (antes && antes.colecciones) || {}, cb = (despues && despues.colecciones) || {};
  const colecciones = [...new Set([...Object.keys(ca), ...Object.keys(cb)])].sort().map((c) => ({ coleccion: c, antes: ca[c] || [0, 0], despues: cb[c] || [0, 0] }))
    .filter((x) => x.antes[0] !== x.despues[0] || Math.abs(x.antes[1] - x.despues[1]) > 0.005);
  return { iguales: !difs.length, celdas: difs, colecciones };
}
