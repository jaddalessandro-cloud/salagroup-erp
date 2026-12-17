import test from 'node:test';
import assert from 'node:assert/strict';
import { tomarFoto, compararFotos } from '../lib/foto.js';

const BASE = () => ({
  egresos: [
    { id: 'E1', fecha: '2026-10-03', estacion: 'Shell', importe: 1000.1 },
    { id: 'E2', fecha: '2026-10-20', estacion: 'Shell', importe: 2000.2 },
    { id: 'E3', fecha: '2026-11-05', estacion: 'Grupo', importe: 500 },
    { id: 'E4', estacion: '', importe: 10 },
  ],
  facturas: [{ id: 'F1', fecha: '2026-10-01', estacion: 'YPF', total: 121, neto: 100 }],
  cheques: [{ id: 'C1', fecha_pago: '2026-12-01', empresa: 'Shell (DSB)', importe: 300 }],
  clientes: [{ id: 'CL1', razon_social: 'Inventado SA', estacion: 'Tolosa', creado: '2026-09-09T10:00:00.000Z' }],
  historial: [{ id: 'H1', fecha: '2026-10-01' }],
});

test('foto: cuenta y suma por colección, estación y mes', () => {
  const f = tomarFoto(BASE());
  assert.equal(f.registros, 7, 'el historial no entra');
  assert.equal(f.importe, 3931.3);
  assert.deepEqual(f.celdas['egresos|Shell|2026-10'], [2, 3000.3]);
  assert.deepEqual(f.celdas['egresos|Grupo|2026-11'], [1, 500]);
  assert.deepEqual(f.celdas['egresos|(sin estación)|sin fecha'], [1, 10]);
  assert.deepEqual(f.celdas['facturas|YPF|2026-10'], [1, 121], 'la factura suma el total, no el neto');
  assert.deepEqual(f.celdas['cheques|Shell (DSB)|2026-12'], [1, 300]);
  assert.deepEqual(f.celdas['clientes|Tolosa|2026-09'], [1, 0]);
  assert.deepEqual(f.colecciones.egresos, [4, 3510.3]);
  assert.equal(f.huella.length, 16);
});

test('foto: la misma base da la misma huella, sin importar el orden', () => {
  const a = tomarFoto(BASE()); const b = BASE(); b.egresos.reverse();
  assert.equal(tomarFoto(b).huella, a.huella);
  assert.equal(compararFotos(a, tomarFoto(b)).iguales, true);
});

test('comparación: detecta un registro perdido, un importe cambiado y una estación cambiada', () => {
  const a = tomarFoto(BASE());
  const b1 = BASE(); b1.egresos.pop();
  const d1 = compararFotos(a, tomarFoto(b1));
  assert.equal(d1.iguales, false);
  assert.deepEqual(d1.celdas, [{ coleccion: 'egresos', estacion: '(sin estación)', mes: 'sin fecha', antes: [1, 10], despues: [0, 0] }]);
  const b2 = BASE(); b2.facturas[0].total = 121.01;
  assert.equal(compararFotos(a, tomarFoto(b2)).iguales, false);
  const b3 = BASE(); b3.egresos[2].estacion = 'Shell';
  const d3 = compararFotos(a, tomarFoto(b3));
  assert.equal(d3.celdas.length, 2, 'sale de Grupo y entra en Shell');
  assert.equal(d3.colecciones.length, 0, 'el total de la colección no cambia');
});

test('comparación: un reparto entre estaciones no cambia el total de la colección', () => {
  const a = tomarFoto(BASE());
  const b = BASE(); Object.assign(b.egresos[2], { estacion: 'Tolosa 50 % · Olmos 50 %', imputacion: { tolosa: { p: 50, m: 250 }, olmos: { p: 50, m: 250 } } });
  const d = compararFotos(a, tomarFoto(b));
  assert.equal(d.colecciones.length, 0);
  assert.equal(d.celdas.length, 2);
});
