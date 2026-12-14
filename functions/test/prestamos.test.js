// Motor de deuda bancaria (src/erp/prestamos.js). Todas las cifras son inventadas y se pueden rehacer a mano.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/erp/prestamos.js';

const PMO = globalThis.PMO;
const cerca = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);
const HOY = '2026-01-10';
const base = { capital: 1200000, cuotas_n: 12, sistema: 'Francés', tna: 60, frecuencia: 'Mensual', base: '30/360', primer_vencimiento: '2026-02-15', estado: 'Vigente', banco: 'Banco Uno', estacion: 'Shell' };

test('fechas: sumar meses conserva el día y respeta los meses cortos', () => {
  assert.equal(PMO.masMeses('2026-01-31', 1), '2026-02-28');
  assert.equal(PMO.masMeses('2026-01-15', 12), '2027-01-15');
  assert.equal(PMO.dias('2026-01-01', '2026-04-11'), 100);
});

test('Francés: cuota fija, el cuadro cierra en cero y amortiza todo el capital', () => {
  const c = PMO.cuadro(base);
  assert.equal(c.length, 12);
  // 1.200.000 × 0,05 / (1 − 1,05^−12) = 135.390,49
  c.forEach((f) => cerca(f.cuota, 135390.49));
  cerca(c[0].interes, 60000); cerca(c[0].amortizacion, 75390.49);
  cerca(c[11].final, 0);
  cerca(c.reduce((s, f) => s + f.amortizacion, 0), 1200000);
  assert.equal(c[0].fecha, '2026-02-15'); assert.equal(c[11].fecha, '2027-01-15');
});

test('Alemán: amortización pareja e interés decreciente', () => {
  const c = PMO.cuadro({ ...base, sistema: 'Alemán' });
  c.forEach((f) => cerca(f.amortizacion, 100000));
  cerca(c[0].cuota, 160000); cerca(c[11].cuota, 105000); cerca(c[11].final, 0);
});

test('Americano: solo interés y el capital entero en la última cuota', () => {
  const c = PMO.cuadro({ ...base, capital: 1000000, cuotas_n: 4, tna: 48, sistema: 'Americano' });
  [0, 1, 2].forEach((i) => { cerca(c[i].cuota, 40000); cerca(c[i].amortizacion, 0); });
  cerca(c[3].cuota, 1040000); cerca(c[3].final, 0);
});

test('Bullet: una cuota con interés por días reales sobre 365', () => {
  const c = PMO.cuadro({ capital: 1000000, sistema: 'Bullet', tna: 36.5, desembolso: '2026-01-01', primer_vencimiento: '2026-04-11' });
  assert.equal(c.length, 1);
  cerca(c[0].interes, 100000); cerca(c[0].cuota, 1100000);
});

test('frecuencia trimestral y base Real/365', () => {
  const t = PMO.cuadro({ ...base, cuotas_n: 4, frecuencia: 'Trimestral' });
  cerca(t[0].interes, 1200000 * 0.15); assert.equal(t[1].fecha, '2026-05-15');
  const r = PMO.cuadro({ ...base, base: 'Real/365', desembolso: '2026-01-15' });
  cerca(r[0].interes, 1200000 * 0.6 * 31 / 365); cerca(r[11].final, 0);
});

test('gracia: las primeras cuotas pagan solo interés', () => {
  const c = PMO.cuadro({ ...base, gracia: 2 });
  cerca(c[0].cuota, 60000); cerca(c[1].cuota, 60000); cerca(c[1].final, 1200000);
  // después, 10 cuotas francesas sobre el capital entero
  cerca(c[2].cuota, 1200000 * 0.05 / (1 - 1.05 ** -10)); cerca(c[11].final, 0);
});

test('cambio de tasa: recalcula la cuota desde la cuota indicada y no toca las anteriores', () => {
  const orig = PMO.cuadro(base);
  const c = PMO.cuadro({ ...base, tasas: [{ desde: 7, tna: 120, fecha: '2026-07-20' }] });
  [0, 5].forEach((i) => cerca(c[i].cuota, orig[i].cuota));
  cerca(c[6].inicial, orig[6].inicial);
  cerca(c[6].cuota, orig[6].inicial * 0.10 / (1 - 1.10 ** -6));
  cerca(c[11].final, 0);
  // el cuadro original no cambia
  cerca(PMO.cuadro({ ...base, tasas: [{ desde: 7, tna: 120 }] }, 'original')[6].cuota, orig[6].cuota);
});

test('adelanto de capital: baja el saldo después de la cuota indicada y recalcula', () => {
  const orig = PMO.cuadro(base);
  const c = PMO.cuadro({ ...base, eventos: [{ id: 'e1', tipo: 'Cancelación parcial', cuota: 3, importe: 200000, fecha: '2026-04-20' }] });
  cerca(c[3].inicial, orig[2].final - 200000);
  assert.ok(c[3].cuota < orig[3].cuota);
  cerca(c[11].final, 0);
});

test('saldo informado al corte: las cuotas anteriores quedan pagas y el saldo es el informado', () => {
  const p = { ...base, corte_cuotas: 5, corte_saldo: 700000, corte_fecha: '2026-06-30' };
  const m = PMO.metricas(p, '2026-07-01');
  assert.equal(m.pagadas, 5); assert.equal(m.pendientes, 7); assert.equal(m.proxima.n, 6);
  cerca(m.saldo, 700000); cerca(m.amortizado, 500000);
  cerca(m.proxima.cuota, 700000 * 0.05 / (1 - 1.05 ** -7));
});

test('pagos: completo, parcial y anulado', () => {
  const c = PMO.cuadro(base);
  const pago = (n, importe, extra) => ({ id: `p${n}${importe}`, n, fecha: '2026-02-15', importe, estado: 'Pagado', ...extra });
  let m = PMO.metricas({ ...base, pagos: [pago(1, 135390.49)] }, HOY);
  assert.equal(m.pagadas, 1); assert.equal(m.proxima.n, 2); cerca(m.saldo, c[1].inicial);
  // parcial: lo que supera el interés baja capital
  m = PMO.metricas({ ...base, pagos: [pago(1, 100000)] }, HOY);
  assert.equal(m.proxima.estado, 'Parcial'); cerca(m.saldo, 1200000 - (100000 - 60000));
  // parcial menor al interés: no baja capital
  cerca(PMO.metricas({ ...base, pagos: [pago(1, 30000)] }, HOY).saldo, 1200000);
  // anulado: no cuenta
  m = PMO.metricas({ ...base, pagos: [pago(1, 135390.49, { estado: 'Anulado' })] }, HOY);
  assert.equal(m.pagadas, 0); cerca(m.saldo, 1200000);
  // «cancela la cuota» aunque el importe sea menor
  assert.equal(PMO.metricas({ ...base, pagos: [pago(1, 120000, { cancela: true })] }, HOY).pagadas, 1);
});

test('estados de la cuota según la fecha', () => {
  const est = (hoy) => PMO.metricas(base, hoy).filas[0].estado;
  assert.equal(est('2026-01-10'), 'Pendiente');
  assert.equal(est('2026-02-10'), 'Próxima');
  assert.equal(est('2026-02-15'), 'Vence hoy');
  assert.equal(est('2026-02-16'), 'Vencida');
  assert.equal(PMO.metricas(base, '2026-04-01').vencidas, 2);
});

test('cuota informada por el banco: se paga esa mientras no cambie la tasa ni haya adelantos', () => {
  const p = { ...base, cuota_informada: 140000 };
  assert.equal(PMO.metricas(p, HOY).proxima.pagar, 140000);
  cerca(PMO.metricas({ ...p, tasas: [{ desde: 1, tna: 60 }] }, HOY).proxima.pagar, 135390.49);
  cerca(PMO.metricas({ ...p, sistema: 'Alemán' }, HOY).proxima.pagar, 160000);
});

test('préstamo sin datos para el cuadro: no inventa cuotas', () => {
  const p = { capital: 500000, banco: 'Banco Dos', estado: 'Vigente' };
  assert.equal(PMO.completo(p), false);
  let m = PMO.metricas(p, HOY);
  assert.equal(m.filas.length, 0); assert.equal(m.completo, false); assert.equal(m.saldo, 500000); assert.equal(m.interes_futuro, null);
  m = PMO.metricas({ ...p, corte_saldo: 300000, pagos: [{ id: 'x', n: 0, importe: 50000, estado: 'Pagado' }] }, HOY);
  assert.equal(m.saldo, 250000);
  // un cero cargado es un dato; un vacío no
  assert.equal(PMO.completo({ ...base, tna: 0 }), true);
  assert.equal(PMO.completo({ ...base, tna: '' }), false);
});

test('cancelado, refinanciado o anulado: no deja saldo', () => {
  ['Cancelado', 'Refinanciado', 'Anulado'].forEach((estado) => assert.equal(PMO.metricas({ ...base, estado }, HOY).saldo, 0));
});

test('otra moneda: suma en pesos con su cotización', () => {
  const m = PMO.metricas({ ...base, capital: 1000, moneda: 'USD', cotizacion: 1500 }, HOY);
  assert.equal(m.saldo, 1000); assert.equal(m.saldo_pesos, 1500000);
});

test('deuda por banco: acuerdos + valores + saldo de préstamos; la calificación no suma', () => {
  const lineas = [
    { banco: 'Banco Uno', estacion: 'Shell', tipo: 'ACC', autorizado: 500000, utilizado: 300000 },
    { banco: 'Banco Uno', estacion: 'Shell', tipo: 'VN', autorizado: 1000000, utilizado: 400000 },
    { banco: 'Banco Uno', estacion: 'Shell', tipo: 'PMO', autorizado: 2000000 },
    { banco: 'Banco Dos', estacion: 'YPF', tipo: 'VN', autorizado: 100000, utilizado: 90000, estado: 'Anulado' },
  ];
  const prestamos = [base, { ...base, id: 'b', estado: 'Cancelado' }, { capital: 500000, banco: 'Banco Dos', estado: 'Vigente', dato: 'Pendiente de confirmar' }];
  const r = PMO.porBanco(prestamos, lineas, HOY);
  const uno = r.find((x) => x.banco === 'Banco Uno'), dos = r.find((x) => x.banco === 'Banco Dos');
  assert.equal(uno.saldo_acc, 300000); assert.equal(uno.saldo_vn, 400000); assert.equal(uno.saldo_prestamos, 1200000);
  assert.equal(uno.deuda_total, 1900000); assert.equal(uno.calificacion_prestamos, 2000000); assert.equal(uno.calificacion, 1500000);
  assert.equal(uno.cuotas_pendientes, 12); assert.equal(uno.proximo_vto, '2026-02-15'); cerca(uno.cuota_mensual, 135390.49);
  assert.equal(dos.deuda_total, 500000); assert.equal(dos.a_confirmar, 1);
  assert.equal(r[0].banco, 'Banco Uno');
});

test('líneas: uso y semáforo', () => {
  const l = (o) => ({ banco: 'Banco Uno', estacion: 'Shell', tipo: 'VN', autorizado: 1000000, ...o });
  const e = (o) => PMO.estadoLinea(l(o), [base], HOY);
  assert.equal(e({ utilizado: 100000 }).texto, 'Normal');
  assert.equal(e({ utilizado: 850000 }).nivel, 'amarillo');
  assert.equal(e({ utilizado: 950000 }).nivel, 'rojo');
  assert.equal(e({ utilizado: 1000000 }).texto, 'Totalmente utilizado');
  assert.equal(e({ utilizado: 1200000 }).texto, 'Excedido');
  assert.equal(e({ autorizado: 0, utilizado: 5 }).texto, 'Sin calificación');
  assert.equal(e({ utilizado: 100000, vencimiento: '2026-01-01' }).texto, 'Vencido');
  assert.equal(e({ utilizado: 100000, vencimiento: '2026-01-25' }).texto, 'Vence pronto');
  // la calificación para préstamos se usa con el saldo de los préstamos vivos del mismo banco y unidad
  assert.equal(PMO.usoLinea(l({ tipo: 'PMO', autorizado: 2000000 }), [base, { ...base, estacion: 'YPF' }], HOY), 1200000);
  cerca(PMO.estadoLinea(l({ tipo: 'PMO', autorizado: 2000000 }), [base], HOY).uso, 60);
});

test('legajo activo y cuotas pendientes ordenadas', () => {
  assert.equal(PMO.legajo([], []).activo, false);
  assert.equal(PMO.legajo([{ estado: 'Anulado' }], []).activo, false);
  assert.equal(PMO.legajo([base], []).activo, true);
  const q = PMO.cuotasPendientes([{ ...base, id: 'a' }, { ...base, id: 'b', primer_vencimiento: '2026-02-01', cuotas_n: 2 }], HOY);
  assert.equal(q.length, 14); assert.equal(q[0].prestamo, 'b');
  assert.deepEqual(q.map((x) => x.fecha), q.map((x) => x.fecha).sort());
});

test('controles antes de guardar', () => {
  assert.equal(PMO.validar(base), '');
  assert.match(PMO.validar({ ...base, capital: 0 }), /capital/);
  assert.match(PMO.validar({ ...base, capital: -5 }), /negativos/);
  assert.match(PMO.validar({ ...base, gracia: 12 }), /gracia/);
  assert.match(PMO.validar({ ...base, corte_cuotas: 13 }), /superan/);
  assert.match(PMO.validar({ ...base, corte_saldo: 9000000 }), /demasiado alto/);
  assert.match(PMO.validar({ ...base, moneda: 'USD' }), /cotización/);
  assert.equal(PMO.validar({ ...base, moneda: 'USD', cotizacion: 1500 }), '');
});
