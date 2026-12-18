import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../lib/haberes.js';

// Datos inventados.
const HOY = '2026-12-18';
const ana = { id: 'L1', apellido: 'Prueba', nombre: 'Ana', cuil: '27-11222333-4', estacion: 'Shell', fecha_ingreso: '2026-03-15', estado: 'Activo' };
const beto = { id: 'L2', apellido: 'Ejemplo', nombre: 'Beto', cuil: '20-44555666-7', estacion: 'Alvemem', fecha_ingreso: '2025-01-01', estado: 'Baja', fecha_baja: '2026-06-10' };
const caro = { id: 'L3', apellido: 'Modelo', nombre: 'Caro', estacion: 'Grupo', fecha_ingreso: '2026-01-01', estado: 'Licencia' };
const rec = (l, periodo, tipo = 'Mensual', extra = {}) => ({ id: H.codigoRecibo(l.id, periodo, tipo), legajo_id: l.id, legajo: H.nombreDe(l), periodo, tipo, bruto: 1000, descuentos: 170, neto: 830, aportes: 250, costo: 1250, estado: 'Cargado', ...extra, ...H.imputacionDe(l, 1) });

test('período y código del recibo', () => {
  assert.ok(H.esPeriodo('2026-01'));
  assert.ok(!H.esPeriodo('2026-13'));
  assert.deepEqual(H.limites('2026-02'), { desde: '2026-02-01', hasta: '2026-02-28' });
  assert.equal(H.periodoMas('2026-01', -1), '2025-12');
  assert.equal(H.codigoRecibo('L1', '2026-05', 'Mensual'), 'REC-L1-202605-MEN');
  assert.equal(H.codigoRecibo('L1', '2026-05', 'Segunda quincena'), 'REC-L1-202605-Q2');
  assert.equal(H.codigoRecibo('L1', '2026-05', 'Otro'), '');
  assert.equal(H.codigoRecibo('L/1', '2026-05', 'Mensual'), '');
  assert.equal(H.periodoTexto('2026-03'), 'marzo 2026');
});

test('quién debía tener recibo: ingreso, baja a mitad de mes, licencia', () => {
  assert.ok(!H.correspondeEn(ana, '2026-02'), 'antes del ingreso');
  assert.ok(H.correspondeEn(ana, '2026-03'), 'ingresó a mitad de mes: corresponde');
  assert.ok(H.correspondeEn(beto, '2026-06'), 'baja a mitad de mes: cuenta para ese mes');
  assert.ok(!H.correspondeEn(beto, '2026-07'), 'después de la baja');
  assert.ok(H.correspondeEn(caro, '2026-05'), 'en licencia sigue contando');
  assert.ok(!H.correspondeEn({ ...ana, estado: 'Anulado' }, '2026-05'));
  // «Baja» sin fecha: se toma la última modificación
  assert.ok(!H.correspondeEn({ id: 'X', fecha_ingreso: '2025-01-01', estado: 'Baja', modificado: '2026-02-03T10:00:00Z' }, '2026-04'));
});

test('validación del recibo', () => {
  const ok = { periodo: '2026-05', tipo: 'Mensual', bruto: 1000, descuentos: 170, neto: 830, aportes: 0 };
  const r = H.normalizarRecibo(ok, { legajo: ana, hoy: HOY });
  assert.ok(r.datos, r.error);
  assert.equal(r.datos.costo, 1000);
  assert.match(H.normalizarRecibo({ ...ok, periodo: '2027-01' }, { legajo: ana, hoy: HOY }).error, /posterior/);
  assert.match(H.normalizarRecibo({ ...ok, periodo: '2026-02' }, { legajo: ana, hoy: HOY }).error, /no estuvo activo/);
  assert.match(H.normalizarRecibo({ ...ok, tipo: 'X' }, { legajo: ana, hoy: HOY }).error, /tipo/);
  assert.match(H.normalizarRecibo({ ...ok, neto: 900 }, { legajo: ana, hoy: HOY }).error, /No cierra/);
  assert.ok(H.normalizarRecibo({ ...ok, neto: 831 }, { legajo: ana, hoy: HOY }).datos, 'tolerancia de un peso');
  assert.match(H.normalizarRecibo({ ...ok, descuentos: '', neto: 1000 }, { legajo: ana, hoy: HOY }).error, /descuentos/i, 'vacío no es cero');
  assert.ok(H.normalizarRecibo({ ...ok, descuentos: 0, neto: 1000 }, { legajo: ana, hoy: HOY }).datos, 'cero sí');
  assert.match(H.normalizarRecibo({ ...ok, descuentos: -1 }, { legajo: ana, hoy: HOY }).error, /descuentos/i);
  assert.match(H.normalizarRecibo({ ...ok, aportes: -5 }, { legajo: ana, hoy: HOY }).error, /aportes/i);
  assert.match(H.normalizarRecibo({ ...ok, bruto: 0 }, { legajo: ana, hoy: HOY }).error, /bruta/);
  assert.match(H.normalizarRecibo(ok, { legajo: ana, hoy: HOY, conAdjunto: false }).error, /PDF/);
  assert.match(H.normalizarRecibo(ok, { hoy: HOY }).error, /legajo/);
});

test('estación del recibo desde el legajo', () => {
  assert.deepEqual(H.imputacionDe(ana, 830), { estacion: 'Shell', estacion_id: 'shell' });
  const a = H.imputacionDe(beto, 1000);
  assert.equal(a.estacion, 'Alvemem');
  assert.deepEqual(a.imputacion, { tolosa: { p: 50, m: 500 }, olmos: { p: 50, m: 500 } });
  const g = H.imputacionDe(caro, 1000);
  assert.equal(g.estacion, 'Grupo');
  assert.deepEqual(Object.keys(g.imputacion), ['shell', 'ypf', 'tolosa', 'olmos']);
});

test('faltantes, quincenas y grilla', () => {
  const recibos = [rec(ana, '2026-05'), rec(caro, '2026-05', 'Primera quincena')];
  assert.deepEqual(H.faltantes([ana, beto, caro], recibos, '2026-05').map((l) => l.id), ['L2', 'L3']);
  recibos.push(rec(caro, '2026-05', 'Segunda quincena'));
  assert.deepEqual(H.faltantes([ana, beto, caro], recibos, '2026-05').map((l) => l.id), ['L2']);
  // un recibo anulado no cuenta
  recibos.push(rec(beto, '2026-05', 'Mensual', { estado: 'Anulado' }));
  assert.equal(H.estadoEn(beto, recibos, '2026-05'), 'Falta');
  assert.equal(H.estadoEn(beto, recibos, '2026-08'), 'No corresponde');
  const g = H.grilla([ana, beto, caro], [...recibos, rec(beto, '2026-05', 'Mensual', { versiones: [{ url: 'x' }] })], '2026-05');
  assert.deepEqual(g.map((f) => [f.legajo.id, f.estado]), [['L2', 'Reemplazado'], ['L3', 'Falta'], ['L1', 'Cargado']]);
});

test('matriz anual: falta, cargado, no corresponde y futuro', () => {
  const m = H.matrizAnual([ana, beto], [rec(ana, '2026-03'), rec(beto, '2026-01')], 2026, '2026-08-05');
  assert.equal(m.meses.length, 12);
  const fa = m.filas.find((f) => f.legajo.id === 'L1').celdas;
  assert.deepEqual(fa.slice(0, 4), ['No corresponde', 'No corresponde', 'Cargado', 'Falta']);
  assert.equal(fa[8], 'Futuro');
  assert.equal(fa[7], 'En curso'); // agosto es el mes en curso: todavía no falta
  const fb = m.filas.find((f) => f.legajo.id === 'L2').celdas;
  assert.deepEqual(fb.slice(0, 7), ['Cargado', 'Falta', 'Falta', 'Falta', 'Falta', 'Falta', 'No corresponde']);
});

test('aviso desde el día diez por el mes anterior', () => {
  assert.equal(H.aviso([ana], [], '2026-06-09'), null);
  assert.deepEqual(H.aviso([ana], [], '2026-06-10'), { periodo: '2026-05', cantidad: 1, personas: ['Prueba, Ana'] });
  assert.equal(H.aviso([ana], [rec(ana, '2026-05')], '2026-06-15'), null);
  assert.ok(H.aviso([ana], [], '2026-06-05', 5));
});

test('variación del neto contra el recibo mensual anterior', () => {
  const recibos = [rec(ana, '2026-04', 'Mensual', { neto: 1000 }), rec(ana, '2026-05', 'Aguinaldo', { neto: 50 })];
  const ant = H.anteriorDe(recibos, 'L1', '2026-06');
  assert.equal(ant.periodo, '2026-04');
  assert.equal(H.variacion(1250, ant), null);
  assert.deepEqual(H.variacion(1400, ant), { pct: 40, anterior: 1000, periodo: '2026-04' });
  assert.equal(H.variacion(1000, null), null);
});

test('totales por estación y costo laboral (sin nombres en los totales)', () => {
  const recibos = [rec(ana, '2026-05'), rec(beto, '2026-05'), rec(beto, '2026-04')];
  const t = H.totalesPeriodo(recibos, '2026-05');
  assert.deepEqual(Object.keys(t), ['shell', 'tolosa', 'olmos']);
  assert.deepEqual(t.shell, { periodo: '2026-05', estacion_id: 'shell', estacion: 'Shell', netos: 830, descuentos: 170, contribuciones: 250, cargas_sociales: 420, bruto: 1000, costo: 1250, recibos: 1 });
  assert.equal(t.tolosa.netos, 415);
  assert.equal(t.olmos.cargas_sociales, 210);
  assert.ok(!JSON.stringify(t).includes('Prueba'));
  const c = H.costoLaboral(recibos);
  assert.deepEqual(c.periodos.map((p) => [p.periodo, p.costo]), [['2026-04', 1250], ['2026-05', 2500]]);
  assert.equal(c.personas.find((p) => p.legajo_id === 'L2').costo, 2500);
  assert.equal(H.costoLaboral(recibos, { desde: '2026-05' }).periodos.length, 1);
});

test('carga en lote: propone la persona por el CUIL del nombre del archivo', () => {
  assert.equal(H.propuestaPorArchivo('recibo_27-11222333-4_mayo.pdf', [ana, beto]).id, 'L1');
  assert.equal(H.propuestaPorArchivo('20445556667.pdf', [ana, beto]).id, 'L2');
  assert.equal(H.propuestaPorArchivo('recibo mayo.pdf', [ana, beto]), null);
});
