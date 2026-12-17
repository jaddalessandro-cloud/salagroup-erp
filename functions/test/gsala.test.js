// Traspaso desde GSala Finanzas (functions/lib/gsala.js). Registros inventados con la forma de los de GSala.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertir, documentosRest, valorRest, ORIGEN, DESTINOS } from '../lib/gsala.js';

const AHORA = '2026-01-10T12:00:00.000Z';
const g = {
  bancos: [{ id: 'b-uno', nombre: 'Uno', estado: 'Activa' }, { id: 'b-viejo', nombre: 'Viejo', baja: true }],
  cuentas: [{ id: 'c-1', banco: 'Uno', numero: '123/4', tipo: 'Cuenta corriente', unidad: 'SHELL', saldo: 0, obs: 'para completar' }],
  lineas: [
    { id: 'l-shell-uno-vn', unidad: 'SHELL', banco: 'Uno', tipo: 'VN', autorizado: 1000000, utilizado: 250000, fechaDato: '2026-01-05', dato: 'Real' },
    { id: 'l-ypf-uno-pmo', unidad: 'YPF', banco: 'Uno', tipo: 'PMO', autorizado: 3000000, utilizado: 999 },
    { id: 'l-x', unidad: 'ALVEMEM', banco: 'Dos', tipo: 'ACC' },
  ],
  prestamos: [
    { id: 'p-shell-uno-12', unidad: 'SHELL', banco: 'Uno', desc: 'Préstamo de ejemplo', capital: 1200000, cuotas: 12, sistema: 'Francés', tna: 60, frec: 'Mensual', base: '30/360', primerVto: '2026-02-15', cuotaInf: 135390, corteFecha: '2026-06-30', corteCuotas: 5, corteSaldo: 700000, fechaEst: true, dato: 'Real', tasas: [{ desde: 7, tna: 70, fecha: '2026-07-01' }] },
    { id: 'p-alv-dos', unidad: 'ALVEMEM', banco: 'Dos', desc: 'Sin datos', capital: 500000, dato: 'Pendiente de confirmar' },
    { id: 'p-baja', unidad: 'SHELL', banco: 'Uno', capital: 1, baja: true },
  ],
  pagos: [
    { id: 'pg1', prestamo: 'p-shell-uno-12', cuota: 6, efectiva: '2026-07-15', importe: 135390, estado: 'Pagado', medio: 'Transferencia', comprobante: 'OP 1' },
    { id: 'pg2', prestamo: 'p-shell-uno-12', cuota: 7, prevista: '2026-08-15', importe: 140000, pagado: 50000, estado: 'Parcial' },
    { id: 'pg3', prestamo: 'otro', cuota: 1, importe: 1, estado: 'Pagado' },
  ],
  cheques: [
    { id: 'q-1', unidad: 'YPF', banco: 'Uno', cuenta: 'c-1', numero: '0001', sentido: 'Emitido', formato: 'eCheq', beneficiario: 'Proveedor de ejemplo', importe: 80000, emision: '2026-01-02', pago: '2026-02-02', estado: 'Debitado', estado_fecha: '2026-02-02' },
    { id: 'q-2', unidad: 'SHELL', banco: 'Dos', sentido: 'Recibido', librador: 'Cliente de ejemplo', importe: 5000, pago: '2026-03-01', estado: 'Rescatado', dato: 'A confirmar', fuente: 'planilla de prueba' },
  ],
};

test('convierte cada colección y no trae lo dado de baja', () => {
  const r = convertir(g, AHORA, 'u1');
  assert.deepEqual(Object.keys(r).sort(), [...DESTINOS].sort());
  assert.deepEqual([r.prestamos.length, r.lineas_credito.length, r.bancos.length, r.cuentas_banco.length, r.cheques.length], [2, 3, 1, 1, 2]);
  Object.values(r).flat().forEach((x) => {
    assert.equal(x.origen, ORIGEN); assert.ok(x.origen_id); assert.equal(x.migrado, AHORA); assert.equal(x.modificado, AHORA); assert.equal(x.creado_por, 'u1');
  });
});

test('códigos fijos: repetir el traspaso da los mismos', () => {
  const a = convertir(g, AHORA, 'u1'), b = convertir(g, '2026-02-01T00:00:00.000Z', 'u2');
  assert.deepEqual(a.prestamos.map((x) => x.id), ['PMO-GS-SHELL-UNO-12', 'PMO-GS-ALV-DOS']);
  assert.deepEqual(a.lineas_credito.map((x) => x.id), ['LIN-GS-SHELL-UNO-VN', 'LIN-GS-YPF-UNO-PMO', 'LIN-GS-X']);
  assert.equal(a.bancos[0].id, 'BAN-GS-UNO'); assert.equal(a.cuentas_banco[0].id, 'BCO-GS-1'); assert.equal(a.cheques[0].id, 'CHQ-GS-1');
  Object.keys(a).forEach((k) => assert.deepEqual(a[k].map((x) => x.id), b[k].map((x) => x.id)));
});

test('préstamo: campos del ERP, pagos propios y nada inventado', () => {
  const [p, s] = convertir(g, AHORA, 'u1').prestamos;
  assert.equal(p.estacion, 'Shell'); assert.equal(p.banco, 'Uno'); assert.equal(p.descripcion, 'Préstamo de ejemplo');
  assert.deepEqual([p.capital, p.cuotas_n, p.tna, p.cuota_informada, p.corte_cuotas, p.corte_saldo], [1200000, 12, 60, 135390, 5, 700000]);
  assert.equal(p.primer_vencimiento, '2026-02-15'); assert.equal(p.fecha_estimada, true); assert.equal(p.estado, 'Vigente');
  assert.deepEqual(p.tasas, [{ desde: 7, tna: 70, fecha: '2026-07-01' }]);
  assert.equal(p.pagos.length, 2);
  assert.deepEqual([p.pagos[0].n, p.pagos[0].fecha, p.pagos[0].importe, p.pagos[0].operacion], [6, '2026-07-15', 135390, 'OP 1']);
  // del pago parcial se toma lo efectivamente pagado
  assert.deepEqual([p.pagos[1].importe, p.pagos[1].fecha, p.pagos[1].estado], [50000, '2026-08-15', 'Parcial']);
  // lo que GSala no tiene queda vacío, no en cero
  assert.equal(s.estacion, 'Alvemem'); assert.equal(s.tna, ''); assert.equal(s.cuotas_n, ''); assert.equal(s.primer_vencimiento, ''); assert.equal(s.corte_saldo, '');
  assert.equal(s.dato, 'Pendiente de confirmar'); assert.deepEqual(s.pagos, []);
});

test('líneas: la calificación para préstamos no trae «utilizado» y lo que falta queda vacío', () => {
  const [vn, pmo, acc] = convertir(g, AHORA, 'u1').lineas_credito;
  assert.deepEqual([vn.tipo, vn.autorizado, vn.utilizado, vn.fecha_dato, vn.estacion], ['VN', 1000000, 250000, '2026-01-05', 'Shell']);
  assert.equal(pmo.estacion, 'YPF'); assert.equal('utilizado' in pmo, false);
  assert.equal(acc.autorizado, ''); assert.equal(acc.utilizado, '');
});

test('cuentas: llegan sin saldo, marcadas para completar', () => {
  const [c] = convertir(g, AHORA, 'u1').cuentas_banco;
  assert.equal('saldo_disponible' in c, false); assert.equal('saldo' in c, false);
  assert.equal(c.estado, 'Sin saldo cargado'); assert.equal(c.cuenta, '123/4'); assert.equal(c.estacion, 'Shell');
});

test('cheques: dirección, empresa y estado equivalentes, con el estado original a la vista', () => {
  const [a, b] = convertir(g, AHORA, 'u1').cheques;
  assert.deepEqual([a.direccion, a.tipo, a.empresa, a.banco, a.cuenta, a.beneficiario, a.importe], ['Emitido', 'E-Cheq', 'YPF (Comb. Magdalena)', 'Banco Uno', '123/4', 'Proveedor de ejemplo', 80000]);
  assert.deepEqual([a.fecha_emision, a.fecha_pago, a.fecha_cobro, a.estado, a.estado_origen], ['2026-01-02', '2026-02-02', '2026-02-02', 'Debitado / Pagado', 'Debitado']);
  assert.deepEqual([b.direccion, b.tipo, b.empresa, b.beneficiario, b.estado, b.estado_origen], ['Recibido', 'Físico', 'Shell (DSB)', 'Cliente de ejemplo', 'Rechazado', 'Rescatado']);
  assert.match(b.observaciones, /Fuente: planilla de prueba/); assert.match(b.observaciones, /Dato: A confirmar/);
});

test('colecciones ausentes o vacías no rompen', () => {
  const r = convertir({}, AHORA, '');
  DESTINOS.forEach((k) => assert.deepEqual(r[k], []));
});

test('lectura de la API REST de Firestore', () => {
  assert.equal(valorRest({ integerValue: '12' }), 12);
  assert.equal(valorRest({ doubleValue: 1.5 }), 1.5);
  assert.equal(valorRest({ nullValue: null }), null);
  assert.deepEqual(valorRest({ arrayValue: { values: [{ stringValue: 'a' }, { booleanValue: true }] } }), ['a', true]);
  assert.deepEqual(valorRest({ mapValue: { fields: { x: { integerValue: '1' } } } }), { x: 1 });
  assert.deepEqual(valorRest({ arrayValue: {} }), []);
  const docs = documentosRest({ documents: [{ name: 'projects/x/databases/(default)/documents/prestamos/p-1', fields: { capital: { integerValue: '100' }, banco: { stringValue: 'Uno' } } }] });
  assert.deepEqual(docs, [{ capital: 100, banco: 'Uno', id: 'p-1' }]);
  assert.deepEqual(documentosRest({}), []);
});

test('comparación ERP contra GSala: igual, distinto, falta, solo en el ERP y ya no está', async () => {
  const { comparar, ORIGEN } = await import('../lib/gsala.js');
  const base = (id, extra) => ({ id, banco: 'Banco Inventado', capital: 1000, estado: 'Vigente', origen: ORIGEN, origen_id: id, migrado: '2026-01-01T00:00:00.000Z', modificado: '2026-01-01T00:00:00.000Z', ...extra });
  const convertido = { prestamos: [base('PMO-GS-1'), base('PMO-GS-2', { capital: 2000 }), base('PMO-GS-3')], lineas_credito: [], bancos: [], cuentas_banco: [], cheques: [] };
  const erp = {
    prestamos: [
      base('PMO-GS-1', { modificado: '2026-05-05T00:00:00.000Z', estados_hist: [{ estado: 'Vigente' }] }), // solo cambian campos de control
      base('PMO-GS-2', { capital: 2500, estado: 'Cancelado' }),
      base('PMO-GS-9'),                                           // vino de GSala y allá ya no está
      { id: 'PMO-ABC', banco: 'Banco Inventado', capital: 5, estado: 'Vigente' }, // cargado a mano en el ERP
    ],
  };
  const { filas, resumen } = comparar(convertido, erp);
  const de = (id) => filas.find((f) => f.id === id);
  assert.equal(de('PMO-GS-1').situacion, 'Igual');
  assert.equal(de('PMO-GS-2').situacion, 'Distinto');
  assert.match(de('PMO-GS-2').detalle, /capital: GSala 2000 · ERP 2500/);
  assert.match(de('PMO-GS-2').detalle, /estado: GSala Vigente · ERP Cancelado/);
  assert.equal(de('PMO-GS-3').situacion, 'Falta en el ERP');
  assert.equal(de('PMO-GS-9').situacion, 'Ya no está en GSala');
  assert.equal(de('PMO-ABC').situacion, 'Solo en el ERP (cargado a mano)');
  assert.deepEqual(resumen, { Igual: 1, Distinto: 1, 'Falta en el ERP': 1, 'Ya no está en GSala': 1, 'Solo en el ERP (cargado a mano)': 1 });
});
