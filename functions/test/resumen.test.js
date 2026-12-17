import test from 'node:test';
import assert from 'node:assert/strict';
import { resumir, partes } from '../lib/resumen.js';
import { cuentasTurno } from '../lib/cierre.js';
import { RUBROS, FINANCIERO, CONVERSION } from '../lib/libro.js';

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
const total = (lista, f = {}) => Math.round(lista.filter((r) => Object.entries(f).every(([k, v]) => r[k] === v)).reduce((t, x) => t + x.total, 0) * 100) / 100;

test('formato «resumen-gsala/2»: cinco listas, y los gastos siempre con uno de los trece rubros o «Financiero (histórico)»', () => {
  const r = resumir(base());
  assert.equal(r.formato, 'resumen-gsala/2');
  assert.deepEqual(Object.keys(r), ['formato', 'desde', 'hasta', 'ventas', 'gastos', 'gastos_b', 'compras', 'planes_pago']);
  assert.equal(r.desde, null);
  assert.equal(r.hasta, null);
  ['ventas', 'gastos', 'gastos_b', 'compras', 'planes_pago'].forEach((k) => assert.ok(Array.isArray(r[k]), k));
  assert.deepEqual(r.gastos_b, [], 'sin registros B la lista sale vacía, no falta');
  const valido = (x) => RUBROS.includes(x) || x === FINANCIERO;
  r.gastos.forEach((x) => assert.ok(valido(x.rubro), `gastos: ${x.rubro}`));
  r.compras.forEach((x) => assert.ok(RUBROS.includes(x.rubro), `compras: ${x.rubro}`));
  // un resumen sin datos también tiene el formato completo
  assert.deepEqual(resumir({}), { formato: 'resumen-gsala/2', desde: null, hasta: null, ventas: [], gastos: [], gastos_b: [], compras: [], planes_pago: [] });
});

test('ventas: suma por estación, producto y mes; lo anulado y los turnos sin ventas no entran', () => {
  const r = resumir(base());
  assert.deepEqual(fila(r.ventas, { estacion: 'Shell', rubro: 'Nafta Súper', mes: '2026-11', fuente: 'turnos' }), { estacion: 'Shell', rubro: 'Nafta Súper', mes: '2026-11', fuente: 'turnos', total: 2250000, registros: 2, cantidad: 1500 });
  assert.equal(fila(r.ventas, { estacion: 'Olmos', rubro: 'GNC', mes: '2026-12' }).total, 448000);
  assert.equal(fila(r.ventas, { fuente: 'tienda' }).rubro, 'Tienda · Cafetería');
  assert.equal(fila(r.ventas, { fuente: 'planilla', estacion: 'Shell' }).total, 5000000);
  assert.equal(r.ventas.some((x) => x.rubro === 'Sin ventas'), false);
});

test('ventas especiales: por cantidad y con envío suman aparte; por surtidor solo resta el descuento; turnos + especiales = Resumen de ventas', () => {
  const d = base();
  d.ventas_fisicas.push({ fecha: '2026-11-05', estacion: 'YPF', turno: 'Mañana', producto: 'Gasoil', unidad: 'Litros', cantidad: 1000, precio: 1500, importe: 1500000, estado: 'Registrado' });
  d.ventas_especiales = [
    { id: 'VE-1', fecha: '2026-11-05', estacion: 'YPF', turno: 'Mañana', canal: 'Por surtidor', producto: 'Gasoil', cantidad: 100, precio: 1400, cobro: 'A cuenta', cliente: 'Cliente Inventado SRL', estado: 'Registrada' },
    { id: 'VE-2', fecha: '2026-11-05', estacion: 'YPF', turno: 'Mañana', canal: 'Por cantidad', producto: 'Gasoil', cantidad: 2000, precio: 1300, cobro: 'Contado', cliente: 'Cliente Inventado SRL', estado: 'Registrada' },
    { id: 'VE-3', fecha: '2026-11-06', estacion: 'YPF', turno: 'Tarde', canal: 'Con envío', producto: 'Gasoil', cantidad: 500, precio: 1300, flete: 15000, direccion: 'Calle Inventada 123', cobro: 'Contado', estado: 'Registrada' },
    { id: 'VE-4', fecha: '2026-11-06', estacion: 'YPF', turno: 'Tarde', canal: 'Por cantidad', producto: 'Gasoil', cantidad: 9, precio: 9, cobro: 'Contado', estado: 'Anulada' },
    { id: 'VE-5', fecha: '2026-12-02', estacion: 'YPF', turno: 'Tarde', canal: 'Por cantidad', producto: 'Gasoil', cantidad: 10, precio: 1000, cobro: 'Contado', estado: 'Registrada' },
  ];
  const r = resumir(d, '2026-11', '2026-11');
  // el turno no cambia: los litros de la venta por surtidor ya están adentro
  assert.deepEqual(fila(r.ventas, { estacion: 'YPF', rubro: 'Gasoil', fuente: 'turnos' }), { estacion: 'YPF', rubro: 'Gasoil', mes: '2026-11', fuente: 'turnos', total: 1500000, registros: 1, cantidad: 1000 });
  // especiales: 2.000 × 1.300 + 500 × 1.300 − descuento (1.500 − 1.400) × 100
  assert.deepEqual(fila(r.ventas, { estacion: 'YPF', rubro: 'Gasoil', fuente: 'especiales' }), { estacion: 'YPF', rubro: 'Gasoil', mes: '2026-11', fuente: 'especiales', total: 3240000, registros: 3, cantidad: 2500 });
  assert.deepEqual(fila(r.ventas, { rubro: 'Flete de envíos' }), { estacion: 'YPF', rubro: 'Flete de envíos', mes: '2026-11', fuente: 'especiales', total: 15000, registros: 1 });
  // la misma cuenta que el cierre de los turnos: surtidor − descuentos + aparte
  const total = r.ventas.filter((x) => x.estacion === 'YPF' && ['turnos', 'especiales'].includes(x.fuente)).reduce((s, x) => s + x.total, 0);
  const t1 = cuentasTurno(d.ventas_fisicas, d.ventas_especiales, '2026-11-05', 'YPF', 'Mañana'), t2 = cuentasTurno(d.ventas_fisicas, d.ventas_especiales, '2026-11-06', 'YPF', 'Tarde');
  assert.equal(total, t1.vendido + t2.vendido);
  assert.equal(total, 4755000);
  // fuera del período no entra, y nada del detalle (cliente, dirección) sale
  assert.equal(resumir(d, '2026-12', '2026-12').ventas.filter((x) => x.fuente === 'especiales').length, 1);
  assert.equal(/Inventad/.test(JSON.stringify(resumir(d))), false);
  // sin ventas especiales el resumen es el de siempre
  assert.equal(resumir(base()).ventas.some((x) => x.fuente === 'especiales'), false);
});

test('gastos: egresos por rubro, con el reparto entre estaciones, y planillas de gastos fijos con el mismo nombre de rubro', () => {
  const r = resumir(base());
  assert.equal(fila(r.gastos, { estacion: 'Shell', rubro: 'Servicios', fuente: 'egresos' }).total, 100000);
  assert.equal(fila(r.gastos, { estacion: 'Shell', rubro: 'Honorarios', fuente: 'egresos' }).total, 100000);
  assert.equal(fila(r.gastos, { estacion: 'YPF', rubro: 'Honorarios', fuente: 'egresos' }).total, 100000);
  // la categoría anterior «Impuestos» sale con el rubro nuevo
  assert.equal(fila(r.gastos, { estacion: 'Grupo', rubro: 'Impuestos y tasas' }).total, 300);
  assert.equal(fila(r.gastos, { rubro: 'Impuestos' }), undefined, 'los nombres de las categorías anteriores ya no salen');
  assert.deepEqual(fila(r.gastos, { estacion: 'Shell', rubro: 'Servicios', fuente: 'planilla' }), { estacion: 'Shell', rubro: 'Servicios', mes: '2026-11', fuente: 'planilla', total: 1000, registros: 2 });
  assert.equal(fila(r.gastos, { estacion: 'YPF', fuente: 'planilla' }).total, 50);
  assert.equal(fila(r.gastos, { estacion: 'YPF', fuente: 'planilla' }).rubro, 'Honorarios');
  assert.equal(total(r.gastos, { fuente: 'egresos' }), 300300, 'el total de egresos es el de los no anulados: el reparto no agrega ni quita plata');
});

test('gastos: las catorce categorías anteriores salen convertidas; un gasto nuevo sale con su rubro; «Gastos bancarios» sale como «Financiero (histórico)»', () => {
  const d = base();
  const VIEJAS = ['Compras', 'Gastos operativos', 'Gastos administrativos', 'Servicios', 'Impuestos', 'Sueldos y cargas sociales', 'Honorarios', 'Mantenimiento', 'Proveedores', 'Seguros', 'Alquileres', 'Gastos bancarios', 'Deudas y préstamos', 'Otros conceptos'];
  d.egresos = VIEJAS.map((categoria, i) => ({ fecha: '2026-11-10', categoria, importe: 100 * (i + 1), estacion: 'Olmos', estado: 'Pagado' }));
  d.planillas = {};
  const r = resumir(d);
  VIEJAS.forEach((c, i) => assert.ok(fila(r.gastos, { estacion: 'Olmos', rubro: CONVERSION[c] }), `${c} → ${CONVERSION[c]}`));
  assert.equal(r.gastos.some((x) => VIEJAS.includes(x.rubro) && !RUBROS.includes(x.rubro)), false, 'ningún nombre de categoría anterior');
  // «Gastos bancarios» (12.º, $ 1.200) y «Deudas y préstamos» (13.º, $ 1.300) van juntos a «Financiero (histórico)», fuera de los trece rubros
  assert.deepEqual(fila(r.gastos, { rubro: 'Financiero (histórico)' }), { estacion: 'Olmos', rubro: 'Financiero (histórico)', mes: '2026-11', fuente: 'egresos', total: 2500, registros: 2 });
  assert.equal(FINANCIERO, 'Financiero (histórico)');
  assert.equal(resumir({ egresos: [{ fecha: '2026-11-10', categoria: 'Gastos bancarios', importe: 777, estacion: 'Shell', estado: 'Pagado' }] }).gastos[0].rubro, 'Financiero (histórico)');
  // nada se pierde en la conversión: el total es el mismo
  assert.equal(total(r.gastos), 10500);
  assert.equal(total(r.gastos.filter((x) => x.rubro !== FINANCIERO)), 8000, 'los trece rubros, sin lo financiero');
  // de la planilla de gastos fijos, la tarjeta y los préstamos también son financieros
  const pl = resumir({ planillas: { gastos_fijos: [{ mes: '2026-11', categoria: 'tarjeta', monto: 10 }, { mes: '2026-11', categoria: 'prestamos', monto: 20 }, { mes: '2026-11', categoria: 'planes_fiscales', monto: 30 }, { mes: '2026-11', categoria: 'renglon_nuevo', monto: 40 }] } });
  assert.deepEqual(pl.gastos.map((x) => [x.rubro, x.total]), [['Financiero (histórico)', 30], ['Otros gastos', 40], ['Planes de pago', 30]]);
  // un gasto de la fase 5 sale con el rubro que tiene guardado, aunque arrastre una categoría anterior
  const nuevo = resumir({ egresos: [{ fecha: '2026-12-02', rubro: 'Seguros', categoria: 'Servicios', importe: 500, estacion: 'YPF', estado: 'Pendiente' }, { fecha: '2026-12-02', rubro: 'Combustibles líquidos', importe: 900, estacion: 'YPF', origen: 'Compra', origen_id: 'OC-1', estado: 'Pendiente' }] });
  assert.deepEqual(nuevo.gastos.map((x) => [x.rubro, x.total]), [['Combustibles líquidos', 900], ['Seguros', 500]]);
  // un egreso anterior de categoría genérica, vinculado a una orden, toma el rubro de la orden
  const vinc = resumir({ egresos: [{ fecha: '2026-10-02', categoria: 'Compras', importe: 700, estacion: 'YPF', origen_id: 'OC-9', estado: 'Pagado' }], ordenes_compra: [{ id: 'OC-9', fecha: '2026-10-01', categoria: 'Combustible', monto: 700, estacion: 'YPF', estado: 'Pagada' }] });
  assert.equal(vinc.gastos[0].rubro, 'Combustibles líquidos');
});

test('gastos B: van en una lista aparte y nunca dentro de «gastos»', () => {
  const d = base();
  d.gastos_b = [
    { id: 'B-1', fecha: '2026-11-05', persona: 'Juan Inventado', concepto: 'Arreglo del portón', rubro: 'Mantenimiento', total: 80000, estacion: 'Olmos', estado: 'Registrado' },
    { id: 'B-2', fecha: '2026-11-20', persona: 'Juan Inventado', concepto: 'Otro arreglo', rubro: 'Mantenimiento', total: 20000, estacion: 'Olmos', estado: 'Registrado' },
    { id: 'B-3', fecha: '2026-11-21', persona: 'María Inventada', concepto: 'Anulado', rubro: 'Servicios', total: 999, estacion: 'Shell', estado: 'Anulado' },
    { id: 'B-4', fecha: '2026-12-01', persona: 'María Inventada', concepto: 'Flete', rubro: 'Rubro inventado', total: 1000, estacion: 'Shell 50 % · YPF 50 %', imputacion: { shell: { p: 50, m: 500 }, ypf: { p: 50, m: 500 } }, estado: 'Registrado' },
    { id: 'B-5', fecha: '2026-12-02', persona: 'Pedro Inventado', concepto: 'Sin estación', rubro: 'Servicios', total: 300, estado: 'Registrado' },
  ];
  const sin = resumir(base()), con = resumir(d);
  assert.deepEqual(con.gastos, sin.gastos, 'los gastos A son los mismos con o sin registros B');
  assert.equal(con.gastos.some((x) => x.fuente === 'b'), false);
  assert.deepEqual(con.compras, sin.compras);
  assert.deepEqual(con.planes_pago, sin.planes_pago);
  assert.deepEqual(con.gastos_b, [
    { estacion: 'Olmos', rubro: 'Mantenimiento', mes: '2026-11', fuente: 'b', total: 100000, registros: 2 },
    { estacion: 'Grupo', rubro: 'Servicios', mes: '2026-12', fuente: 'b', total: 300, registros: 1 },
    { estacion: 'Shell', rubro: 'Otros gastos', mes: '2026-12', fuente: 'b', total: 500, registros: 1 },
    { estacion: 'YPF', rubro: 'Otros gastos', mes: '2026-12', fuente: 'b', total: 500, registros: 1 },
  ]);
  assert.equal(con.gastos_b.every((x) => x.fuente === 'b' && RUBROS.includes(x.rubro)), true);
  // el total de A no cambia y el de B es el de los registros vigentes
  assert.equal(total(con.gastos), total(sin.gastos));
  assert.equal(total(con.gastos_b), 101300);
  // el período también recorta lo B, y de lo B no sale ni el nombre ni el concepto
  assert.deepEqual(resumir(d, '2026-11', '2026-11').gastos_b.map((x) => x.total), [100000]);
  assert.equal(/Inventad|portón|Flete/.test(JSON.stringify(con.gastos_b)), false);
  // un registro B con el mismo importe que un gasto A no se cuela en A ni lo pisa
  const espejo = resumir({ egresos: [{ fecha: '2026-11-05', rubro: 'Mantenimiento', importe: 80000, estacion: 'Olmos', estado: 'Pagado' }], gastos_b: [d.gastos_b[0]] });
  assert.deepEqual([espejo.gastos.length, espejo.gastos[0].total, espejo.gastos[0].fuente, espejo.gastos_b.length, espejo.gastos_b[0].total], [1, 80000, 'egresos', 1, 80000]);
});

test('un gasto pagado no suma dos veces: pagar cambia su estado, no agrega renglones', () => {
  const gasto = { id: 'EGR-1', fecha: '2026-12-02', rubro: 'Servicios', concepto: 'Servicio de limpieza', importe: 121000, estacion: 'YPF', origen: 'Carga manual', comprobante_id: 'FAC-1', estado: 'Pendiente' };
  const factura = { id: 'FAC-1', tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '00002', nro: '00000500', clave: 'R-30000000001-FCA-00002-00000500', tercero: 'Servicios Inventados SRL', fecha: '2026-12-02', neto: 100000, impuestos: 21000, total: 121000, pagado: 0, rubro: 'Servicios', estacion: 'YPF', estado: 'Pendiente' };
  const pago = { id: 'PAG-1', tercero_id: 'PRV-3', proveedor: 'Servicios Inventados SRL', fecha: '2026-12-10', importe: 121000, medio: 'Transferencia', aplicaciones: [{ comprobante_id: 'FAC-1', importe: 121000 }], estado: 'Registrado' };
  const impago = resumir({ egresos: [gasto], facturas: [factura] });
  const pagado = resumir({ egresos: [{ ...gasto, estado: 'Pagado', medio: 'Transferencia' }], facturas: [{ ...factura, pagado: 121000, estado: 'Pagada' }], pagos_prov: [pago] });
  assert.deepEqual(pagado.gastos, [{ estacion: 'YPF', rubro: 'Servicios', mes: '2026-12', fuente: 'egresos', total: 121000, registros: 1 }]);
  assert.deepEqual(pagado.gastos, impago.gastos, 'el mismo renglón antes y después de pagar');
  assert.deepEqual(pagado.compras, impago.compras);
  assert.equal(total(pagado.gastos), 121000);
  // el comprobante figura en «compras» como detalle, con su fuente: GSala suma los gastos y no las dos cosas
  assert.deepEqual(pagado.compras, [{ estacion: 'YPF', rubro: 'Servicios', mes: '2026-12', fuente: 'facturas', total: 121000, registros: 1, neto: 100000, impuestos: 21000 }]);
  // un gasto sin comprobante pagado en dos veces sigue siendo un solo gasto por su importe
  const enPartes = resumir({ egresos: [{ fecha: '2026-12-04', rubro: 'Haberes', importe: 50000, estacion: 'Tolosa', sin_comprobante: true, pagos: [{ fecha: '2026-12-04', importe: 20000 }, { fecha: '2026-12-11', importe: 30000 }], estado: 'Pagado' }] });
  assert.deepEqual(enPartes.gastos, [{ estacion: 'Tolosa', rubro: 'Haberes', mes: '2026-12', fuente: 'egresos', total: 50000, registros: 1 }]);
  // y el gasto se cuenta en el mes de su comprobante, no en el del pago
  const otroMes = resumir({ egresos: [{ ...gasto, fecha: '2026-11-28', estado: 'Pagado' }], pagos_prov: [pago] }, '2026-12', '2026-12');
  assert.deepEqual(otroMes.gastos, []);
});

test('compras: órdenes y facturas recibidas, cada una en su fuente y con el rubro nuevo; las emitidas no son compras', () => {
  const r = resumir(base());
  assert.deepEqual(fila(r.compras, { fuente: 'ordenes' }), { estacion: 'YPF', rubro: 'Combustibles líquidos', mes: '2026-11', fuente: 'ordenes', total: 900000, registros: 1 });
  // la factura anterior de categoría «Compras» (genérica) cae en «Otros gastos»
  assert.deepEqual(fila(r.compras, { fuente: 'facturas' }), { estacion: 'Tolosa', rubro: 'Otros gastos', mes: '2026-11', fuente: 'facturas', total: 121, registros: 1, neto: 100, impuestos: 21 });
  assert.equal(r.compras.length, 2);
  // categorías de orden nuevas y anteriores, y una desconocida
  const oc = (categoria) => resumir({ ordenes_compra: [{ fecha: '2026-11-02', categoria, monto: 10, estacion: 'YPF', estado: 'Emitida' }] }).compras[0].rubro;
  assert.deepEqual(['Combustibles líquidos', 'Combustible', 'GNC', 'Tienda', 'Lubricantes e insumos', 'Lubricantes', 'Insumos', 'Mantenimiento', 'Servicios', 'Otro', 'Varios', undefined].map(oc),
    ['Combustibles líquidos', 'Combustibles líquidos', 'GNC', 'Tienda', 'Lubricantes e insumos', 'Lubricantes e insumos', 'Lubricantes e insumos', 'Mantenimiento', 'Servicios', 'Otros gastos', 'Otros gastos', 'Otros gastos']);
  // un comprobante de la fase 5 sale con su rubro guardado; uno anterior, con su categoría convertida
  const f = resumir({ facturas: [
    { tipo: 'Recibida', fecha: '2026-12-01', rubro: 'GNC', categoria: 'Compras', total: 1000, estacion: 'Olmos', estado: 'Pendiente' },
    { tipo: 'Recibida', fecha: '2026-12-01', categoria: 'Seguros', total: 200, estacion: 'Olmos', estado: 'Pagada' },
    { tipo: 'Recibida', fecha: '2026-12-01', total: 30, estacion: 'Olmos', estado: 'Pendiente' },
  ] });
  assert.deepEqual(f.compras.map((x) => [x.rubro, x.total]), [['GNC', 1000], ['Otros gastos', 30], ['Seguros', 200]]);
});

test('compras: una nota de crédito recibida resta (total, neto e impuestos); una de débito suma', () => {
  const fc = { tipo: 'Recibida', clase: 'Factura', letra: 'A', fecha: '2026-12-01', rubro: 'Combustibles líquidos', neto: 1000000, impuestos: 210000, total: 1210000, estacion: 'YPF', estado: 'Pendiente' };
  const nc = { tipo: 'Recibida', clase: 'Nota de crédito', letra: 'A', fecha: '2026-12-05', rubro: 'Combustibles líquidos', neto: 100000, impuestos: 21000, total: 121000, estacion: 'YPF', estado: 'Aplicada' };
  const nd = { tipo: 'Recibida', clase: 'Nota de débito', letra: 'A', fecha: '2026-12-06', rubro: 'Combustibles líquidos', neto: 10000, impuestos: 2100, total: 12100, estacion: 'YPF', estado: 'Pendiente' };
  assert.deepEqual(resumir({ facturas: [fc, nc] }).compras, [{ estacion: 'YPF', rubro: 'Combustibles líquidos', mes: '2026-12', fuente: 'facturas', total: 1089000, registros: 2, neto: 900000, impuestos: 189000 }]);
  assert.deepEqual(resumir({ facturas: [fc, nc, nd] }).compras, [{ estacion: 'YPF', rubro: 'Combustibles líquidos', mes: '2026-12', fuente: 'facturas', total: 1101100, registros: 3, neto: 910000, impuestos: 191100 }]);
  // sola en su mes queda en negativo: resta del mes en que se emitió
  assert.deepEqual(resumir({ facturas: [fc, nc] }, '2026-12', '2026-12').compras[0].total, 1089000);
  assert.deepEqual(resumir({ facturas: [{ ...fc, fecha: '2026-11-28' }, nc] }).compras.map((x) => [x.mes, x.total, x.neto, x.impuestos]), [['2026-11', 1210000, 1000000, 210000], ['2026-12', -121000, -100000, -21000]]);
  // una nota anterior a la fase 5 se reconoce por el texto del comprobante
  assert.equal(resumir({ facturas: [{ tipo: 'Recibida', comprobante: 'Nota de crédito A', fecha: '2026-10-01', categoria: 'Servicios', total: 500, estacion: 'Shell', estado: 'Pendiente' }] }).compras[0].total, -500);
  // repartida entre estaciones, resta en cada una su parte
  const rep = resumir({ facturas: [{ ...nc, estacion: 'Shell 60 % · YPF 40 %', imputacion: { shell: { p: 60, m: 72600 }, ypf: { p: 40, m: 48400 } } }] });
  assert.deepEqual(rep.compras.map((x) => [x.estacion, x.total]), [['Shell', -72600], ['YPF', -48400]]);
  // anulada no resta; emitida (a un cliente) no es una compra
  assert.deepEqual(resumir({ facturas: [fc, { ...nc, estado: 'Anulada' }, { ...nc, tipo: 'Emitida' }] }).compras[0].total, 1210000);
});

test('planes de pago: cuotas por mes de vencimiento, con lo pagado, y la cuota vigente de la planilla', () => {
  const r = resumir(base());
  assert.deepEqual(fila(r.planes_pago, { fuente: 'planes', mes: '2026-11' }), { estacion: 'Shell', rubro: 'Financiación de proveedor', mes: '2026-11', fuente: 'planes', total: 440, registros: 1, pagado: 440 });
  assert.equal(fila(r.planes_pago, { fuente: 'planes', mes: '2026-12' }).pagado, 0);
  assert.deepEqual(fila(r.planes_pago, { fuente: 'planilla' }), { estacion: 'Shell', rubro: 'ARCA', mes: '2026-12', fuente: 'planilla', total: 2000, registros: 1, cuotas_pendientes: 5 });
  assert.equal(r.planes_pago.some((x) => x.fuente === 'planes_banco'), false, 'un plan con un proveedor o con el fisco no es bancario');
});

test('planes de pago: un plan con un banco como acreedor sale con fuente «planes_banco», para que GSala no lo sume otra vez', () => {
  const cuotas = [{ n: 1, vence: '2026-11-28', importe: 1000, pagado: 1000 }, { n: 2, vence: '2026-12-28', importe: 1000, pagado: 250 }];
  const d = { planes_fin: [
    { nombre: 'Plan propio', tipo: 'Plan ARCA', acreedor: 'ARCA', estacion: 'Shell', cuotas },
    { nombre: 'Con el campo banco', tipo: 'Acuerdo de pago', banco: 'Banco Inventado', estacion: 'Shell', cuotas },
    { nombre: 'Por el nombre del acreedor', tipo: 'Acuerdo de pago', acreedor: 'Banco Inventado SA', estacion: 'YPF', cuotas },
    { nombre: 'Por el tipo', tipo: 'Préstamo bancario', acreedor: 'Acreedor Inventado', estacion: 'Tolosa', cuotas },
    { nombre: 'Parecido a un banco', tipo: 'Financiación de proveedor', acreedor: 'Macrotec SA', estacion: 'Olmos', cuotas },
    { nombre: 'Bancario anulado', tipo: 'Préstamo bancario', banco: 'Banco Inventado', estacion: 'Olmos', estado: 'Anulado', cuotas },
  ] };
  const r = resumir(d);
  assert.deepEqual([...new Set(r.planes_pago.map((x) => x.fuente))].sort(), ['planes', 'planes_banco']);
  assert.deepEqual(r.planes_pago.filter((x) => x.fuente === 'planes_banco').map((x) => [x.mes, x.estacion, x.rubro, x.total, x.pagado]), [
    ['2026-11', 'Shell', 'Acuerdo de pago', 1000, 1000], ['2026-11', 'Tolosa', 'Préstamo bancario', 1000, 1000], ['2026-11', 'YPF', 'Acuerdo de pago', 1000, 1000],
    ['2026-12', 'Shell', 'Acuerdo de pago', 1000, 250], ['2026-12', 'Tolosa', 'Préstamo bancario', 1000, 250], ['2026-12', 'YPF', 'Acuerdo de pago', 1000, 250],
  ]);
  assert.deepEqual(r.planes_pago.filter((x) => x.fuente === 'planes').map((x) => [x.mes, x.estacion, x.rubro, x.total]), [
    ['2026-11', 'Olmos', 'Financiación de proveedor', 1000], ['2026-11', 'Shell', 'Plan ARCA', 1000], ['2026-12', 'Olmos', 'Financiación de proveedor', 1000], ['2026-12', 'Shell', 'Plan ARCA', 1000],
  ]);
  // lo propio y lo bancario no se mezclan ni en la misma estación y el mismo tipo
  assert.equal(total(r.planes_pago, { fuente: 'planes' }), 4000);
  assert.equal(total(r.planes_pago, { fuente: 'planes_banco' }), 6000);
  // los planes no entran en «gastos» (ni los propios ni los bancarios): tienen su lista
  assert.deepEqual(r.gastos, []);
  assert.equal(/Banco|Inventad|Macrotec/.test(JSON.stringify(r)), false, 'el nombre del acreedor no sale');
});

test('el período recorta por mes', () => {
  const r = resumir(base(), '2026-12', '2026-12');
  assert.deepEqual(r.ventas.map((x) => x.mes), ['2026-12']);
  assert.equal(r.gastos.length, 0);
  assert.equal(r.compras.length, 0);
  assert.deepEqual(r.planes_pago.map((x) => x.mes), ['2026-12', '2026-12']);
  assert.equal(r.desde, '2026-12');
  assert.equal(r.hasta, '2026-12');
  assert.equal(r.formato, 'resumen-gsala/2');
});

test('no sale ningún dato de detalle: ni nombres, ni conceptos, ni comprobantes', () => {
  const d = base();
  d.gastos_b = [{ fecha: '2026-11-05', persona: 'Persona Reservada', concepto: 'Arreglo reservado', rubro: 'Mantenimiento', total: 80000, estacion: 'Olmos', observaciones: 'en mano', estado: 'Registrado' }];
  const txt = JSON.stringify(resumir(d));
  for (const p of ['Inventado', 'Luz', 'Café', 'Energía', 'Estudio', 'A1', 'Plan inventado', 'Reservad', 'en mano']) assert.equal(txt.includes(p), false, p);
  const campos = new Set(Object.values(resumir(d)).filter(Array.isArray).flat().flatMap((x) => Object.keys(x)));
  assert.deepEqual([...campos].sort(), ['cantidad', 'cuotas_pendientes', 'estacion', 'fuente', 'impuestos', 'mes', 'neto', 'pagado', 'registros', 'rubro', 'total']);
});

test('partes: una sociedad sin repartir no se divide; sin estación va a Grupo', () => {
  assert.deepEqual(partes({ estacion: 'Alvemem' }, 100), [['Tolosa + Olmos', 100]]);
  assert.deepEqual(partes({ estacion: '' }, 100), [['Grupo', 100]]);
  assert.deepEqual(partes({ imputacion: { tolosa: { p: 30, m: 30 }, olmos: { p: 70, m: 70 } } }, 200), [['Tolosa', 60], ['Olmos', 140]]);
});
