import test from 'node:test';
import assert from 'node:assert/strict';
import { resumir, partes } from '../lib/resumen.js';

const base = () => ({
  ventas_fisicas: [
    { fecha: '2026-11-03', estacion: 'Shell', turno: 'Mañana', producto: 'Nafta Súper', cantidad: 1000, importe: 1500000, estado: 'Registrado' },
    { fecha: '2026-11-03', estacion: 'Shell', turno: 'Tarde', producto: 'Nafta Súper', cantidad: 500, importe: 750000, estado: 'Registrado' },
    { fecha: '2026-11-04', estacion: 'Shell', turno: 'Noche', producto: 'Nafta Súper', cantidad: 300, importe: 450000, estado: 'Anulado' },
    { fecha: '2026-11-04', estacion: 'YPF', turno: 'Noche', producto: 'Sin ventas', cantidad: 0, importe: 0, sin_ventas: true, estado: 'Registrado' },
    { fecha: '2026-12-01', estacion: 'Olmos', turno: 'Mañana', producto: 'GNC', cantidad: 700, importe: 448000, estado: 'Registrado' },
  ],
  tienda: [{ fecha: '2026-11-10', estacion: 'Shell', categoria: 'Cafetería', producto: 'Café', importe: 90000, estado: 'Registrado' }],
  egresos: [
    { fecha: '2026-11-05', categoria: 'Servicios', beneficiario: 'Proveedor Inventado SA', concepto: 'Luz', importe: 100000, estacion: 'Shell', estado: 'Pagado' },
    { fecha: '2026-11-06', categoria: 'Servicios', importe: 50000, estacion: 'Shell', estado: 'Anulado' },
    { fecha: '2026-11-07', categoria: 'Honorarios', importe: 200000, estacion: 'Shell 50 % · YPF 50 %', imputacion: { shell: { p: 50, m: 100000 }, ypf: { p: 50, m: 100000 } }, estado: 'Pendiente' },
    { fecha: '2026-11-08', categoria: 'Impuestos', importe: 300, estacion: 'Grupo', estado: 'Pagado' },
  ],
  ordenes_compra: [{ fecha: '2026-11-02', proveedor: 'Proveedor Inventado SA', categoria: 'Combustible', monto: 900000, estacion: 'YPF', estado: 'Pendiente de pago' }, { fecha: '2026-11-02', categoria: 'Combustible', monto: 1, estacion: 'YPF', estado: 'Anulada' }],
  facturas: [
    { tipo: 'Recibida', fecha: '2026-11-09', tercero: 'Proveedor Inventado SA', categoria: 'Compras', neto: 100, impuestos: 21, total: 121, estacion: 'Tolosa', estado: 'Pendiente' },
    { tipo: 'Emitida', fecha: '2026-11-09', tercero: 'Cliente Inventado SRL', total: 999, estacion: 'Tolosa', estado: 'Pendiente' },
  ],
  planes_fin: [{ nombre: 'Plan inventado', tipo: 'Financiación de proveedor', acreedor: 'Acreedor Inventado', estacion: 'Shell', cuotas: [{ n: 1, vence: '2026-11-28', importe: 440, pagado: 440 }, { n: 2, vence: '2026-12-28', importe: 440, pagado: 0 }] }],
  planillas: {
    ventas_netas: [{ estacion: 'Shell', mes: '2026-11', ventas_netas: 5000000 }, { estacion: 'YPF', mes: '2026-10', ventas_netas: 4000000 }],
    gastos_fijos: [{ mes: '2026-11', categoria: 'energia', concepto: 'Energía', monto: 700 }, { mes: '2026-11', categoria: 'servicios', concepto: 'Seguridad', monto: 300 }],
    gastos_empresas: [{ mes: '2026-11', unidad: 'YPF', categoria: 'honorarios', concepto: 'Estudio', monto: 50 }],
    planes_pago: [{ tipo: 'Plan', empresa: 'Shell (DSB)', organismo: 'ARCA', plan: 'A1', importe_cuota: 2000, cuotas_pendientes: 5, fecha_debito: '2026-12-16' }, { tipo: 'Nota', empresa: 'YPF', organismo: 'ARBA', importe_cuota: 0, fecha_debito: '2026-12-16' }],
  },
});
const fila = (lista, f) => lista.find((r) => Object.entries(f).every(([k, v]) => r[k] === v));

test('ventas: suma por estación, producto y mes; lo anulado y los turnos sin ventas no entran', () => {
  const r = resumir(base());
  assert.deepEqual(fila(r.ventas, { estacion: 'Shell', rubro: 'Nafta Súper', mes: '2026-11', fuente: 'turnos' }), { estacion: 'Shell', rubro: 'Nafta Súper', mes: '2026-11', fuente: 'turnos', total: 2250000, registros: 2, cantidad: 1500 });
  assert.equal(fila(r.ventas, { estacion: 'Olmos', rubro: 'GNC', mes: '2026-12' }).total, 448000);
  assert.equal(fila(r.ventas, { fuente: 'tienda' }).rubro, 'Tienda · Cafetería');
  assert.equal(fila(r.ventas, { fuente: 'planilla', estacion: 'Shell' }).total, 5000000);
  assert.equal(r.ventas.some((x) => x.rubro === 'Sin ventas'), false);
});

test('gastos: egresos por rubro, con el reparto entre estaciones, y planillas de gastos fijos con el mismo nombre de rubro', () => {
  const r = resumir(base());
  assert.equal(fila(r.gastos, { estacion: 'Shell', rubro: 'Servicios', fuente: 'egresos' }).total, 100000);
  assert.equal(fila(r.gastos, { estacion: 'Shell', rubro: 'Honorarios', fuente: 'egresos' }).total, 100000);
  assert.equal(fila(r.gastos, { estacion: 'YPF', rubro: 'Honorarios', fuente: 'egresos' }).total, 100000);
  assert.equal(fila(r.gastos, { estacion: 'Grupo', rubro: 'Impuestos' }).total, 300);
  assert.deepEqual(fila(r.gastos, { estacion: 'Shell', rubro: 'Servicios', fuente: 'planilla' }), { estacion: 'Shell', rubro: 'Servicios', mes: '2026-11', fuente: 'planilla', total: 1000, registros: 2 });
  assert.equal(fila(r.gastos, { estacion: 'YPF', fuente: 'planilla' }).total, 50);
  const total = r.gastos.filter((x) => x.fuente === 'egresos').reduce((t, x) => t + x.total, 0);
  assert.equal(total, 300300, 'el total de egresos es el de los no anulados: el reparto no agrega ni quita plata');
});

test('compras: órdenes y facturas recibidas, cada una en su fuente; las emitidas no son compras', () => {
  const r = resumir(base());
  assert.equal(fila(r.compras, { fuente: 'ordenes' }).total, 900000);
  assert.deepEqual(fila(r.compras, { fuente: 'facturas' }), { estacion: 'Tolosa', rubro: 'Compras', mes: '2026-11', fuente: 'facturas', total: 121, registros: 1, neto: 100, impuestos: 21 });
  assert.equal(r.compras.length, 2);
});

test('planes de pago: cuotas por mes de vencimiento, con lo pagado, y la cuota vigente de la planilla', () => {
  const r = resumir(base());
  assert.deepEqual(fila(r.planes_pago, { fuente: 'planes', mes: '2026-11' }), { estacion: 'Shell', rubro: 'Financiación de proveedor', mes: '2026-11', fuente: 'planes', total: 440, registros: 1, pagado: 440 });
  assert.equal(fila(r.planes_pago, { fuente: 'planes', mes: '2026-12' }).pagado, 0);
  assert.deepEqual(fila(r.planes_pago, { fuente: 'planilla' }), { estacion: 'Shell', rubro: 'ARCA', mes: '2026-12', fuente: 'planilla', total: 2000, registros: 1, cuotas_pendientes: 5 });
});

test('el período recorta por mes', () => {
  const r = resumir(base(), '2026-12', '2026-12');
  assert.deepEqual(r.ventas.map((x) => x.mes), ['2026-12']);
  assert.equal(r.gastos.length, 0);
  assert.equal(r.desde, '2026-12');
});

test('no sale ningún dato de detalle: ni nombres, ni conceptos, ni comprobantes', () => {
  const txt = JSON.stringify(resumir(base()));
  for (const p of ['Inventado', 'Luz', 'Café', 'Energía', 'Estudio', 'A1', 'Plan inventado']) assert.equal(txt.includes(p), false, p);
  const campos = new Set(Object.values(resumir(base())).filter(Array.isArray).flat().flatMap((x) => Object.keys(x)));
  assert.deepEqual([...campos].sort(), ['cantidad', 'cuotas_pendientes', 'estacion', 'fuente', 'impuestos', 'mes', 'neto', 'pagado', 'registros', 'rubro', 'total']);
});

test('partes: una sociedad sin repartir no se divide; sin estación va a Grupo', () => {
  assert.deepEqual(partes({ estacion: 'Alvemem' }, 100), [['Tolosa + Olmos', 100]]);
  assert.deepEqual(partes({ estacion: '' }, 100), [['Grupo', 100]]);
  assert.deepEqual(partes({ imputacion: { tolosa: { p: 30, m: 30 }, olmos: { p: 70, m: 70 } } }, 200), [['Tolosa', 60], ['Olmos', 140]]);
});
