import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../lib/cierre.js';

const F = '2026-12-14';
const fila = (turno, producto, cantidad, precio, extra = {}) => ({ fecha: F, estacion: 'Shell', turno, producto, cantidad, precio, importe: C.r2(cantidad * precio), unidad: producto === 'GNC' ? 'm³' : 'Litros', estado: 'Registrado', ...extra });
const ve = (o) => ({ fecha: F, estacion: 'Shell', turno: 'Mañana', producto: 'Gasoil Euro', cantidad: 1200, precio: 1540, canal: 'Por surtidor', cobro: 'Contado', estado: 'Registrada', ...o });
const TURNO = [fila('Mañana', 'Nafta Súper', 3000, 1500), fila('Mañana', 'Gasoil Euro', 2000, 1600), fila('Mañana', 'GNC', 400, 700), fila('Tarde', 'Nafta Súper', 1000, 1500)];
const cuentas = (esp = [], filas = TURNO) => C.cuentasTurno(filas, esp, F, 'Shell', 'Mañana');
const cierre = (o) => ({ responsable: 'Ferreyra, Marta', efectivo: 0, tarjetas: 0, qr: 0, otros: '', otros_detalle: '', salidas: [], motivo_tipo: '', motivo: '', ...o });

test('código del cierre: uno por fecha, estación y turno (el mismo que arman las reglas)', () => {
  assert.equal(C.idCierre('2026-12-14', 'Shell', 'Mañana'), '2026-12-14-shell-M');
  assert.equal(C.idCierre('2026-12-14', 'YPF', 'Noche'), '2026-12-14-ypf-N');
  assert.equal(C.idCierre('2026-12-14', 'Tolosa', 'Tarde'), '2026-12-14-tolosa-T');
  assert.equal(new Set(C.ESTACIONES.flatMap((e) => C.TURNOS.map((t) => C.idCierre(F, e, t)))).size, 12);
});

test('cuentas del turno: suma de filas, sin mezclar otros turnos ni lo anulado', () => {
  const c = cuentas();
  assert.equal(c.cargado, true); assert.equal(c.sin_ventas, false);
  assert.equal(c.surtidor, 4500000 + 3200000 + 280000);
  assert.equal(c.litros, 5000); assert.equal(c.m3, 400);
  assert.equal(c.vendido, c.surtidor); assert.equal(c.descuentos, 0); assert.equal(c.aparte, 0); assert.equal(c.cuenta_corriente, 0);
  assert.deepEqual(Object.keys(c.productos), ['Nafta Súper', 'Gasoil Euro', 'GNC']);
  assert.equal(cuentas([], [...TURNO, fila('Mañana', 'Nafta Infinia', 500, 1900, { estado: 'Anulado' })]).surtidor, c.surtidor);
  // un turno sin carga no está «cargado»; uno marcado sin ventas sí
  assert.equal(C.cuentasTurno(TURNO, [], F, 'Shell', 'Noche').cargado, false);
  const sv = C.cuentasTurno([{ fecha: F, estacion: 'Shell', turno: 'Noche', producto: 'Sin ventas', cantidad: 0, precio: 0, importe: 0, sin_ventas: true }], [], F, 'Shell', 'Noche');
  assert.equal(sv.cargado, true); assert.equal(sv.sin_ventas, true); assert.equal(sv.vendido, 0);
  // una fila vieja sin el importe guardado: cantidad × precio a centavos
  assert.equal(C.cuentasTurno([{ fecha: F, estacion: 'YPF', turno: 'Tarde', producto: 'Nafta Súper', cantidad: 1000.5, precio: 1499.9, unidad: 'Litros' }], [], F, 'YPF', 'Tarde').surtidor, 1500649.95);
});

test('venta especial por surtidor: descuenta pesos y no cambia los litros', () => {
  const sin = cuentas(), con = cuentas([ve({ cobro: 'A cuenta' })]);
  assert.equal(con.litros, sin.litros); assert.equal(con.m3, sin.m3); assert.equal(con.surtidor, sin.surtidor);
  assert.equal(con.descuentos, 72000); // (1.600 − 1.540) × 1.200
  assert.equal(con.vendido, sin.vendido - 72000);
  assert.equal(con.productos['Gasoil Euro'].especial, 1200); assert.equal(con.productos['Gasoil Euro'].descuento, 72000);
  assert.equal(con.cuenta_corriente, 1848000); // lo que se le carga al cliente: 1.200 × 1.540
  assert.equal(con.aparte, 0);
  // anulada no cuenta; de otro turno tampoco
  assert.equal(cuentas([ve({ estado: 'Anulada' })]).descuentos, 0);
  assert.equal(cuentas([ve({ turno: 'Tarde' })]).descuentos, 0);
  // de un producto que el turno no tiene: no descuenta y queda avisada
  const huer = cuentas([ve({ producto: 'Nafta Infinia' })]);
  assert.equal(huer.descuentos, 0); assert.equal(huer.sin_turno, 1);
});

test('ventas especiales por cantidad y con envío: suman aparte, con el flete', () => {
  const c = cuentas([ve({ canal: 'Por cantidad', cantidad: 5000, precio: 1500 }), ve({ canal: 'Con envío', cantidad: 3000, precio: 1550, flete: 80000, cobro: 'A cuenta' })]);
  assert.equal(c.descuentos, 0);
  assert.equal(c.aparte, 7500000 + 4650000 + 80000);
  assert.equal(c.vendido, c.surtidor + c.aparte);
  assert.equal(c.litros, 5000, 'los litros del surtidor no cambian');
  assert.equal(c.cuenta_corriente, 4730000);
  assert.equal(C.totalEspecial({ canal: 'Por cantidad', cantidad: 10, precio: 100, flete: 999 }), 1000, 'el flete solo cuenta en las ventas con envío');
});

test('diferencia de cierre: vendido − cobrado; dentro de la tolerancia cierra, por encima queda con diferencia', () => {
  assert.equal(C.totalCobrado({ efectivo: 100.1, tarjetas: 200.2, qr: 300.3, otros: 50 }, 49.4), 700);
  assert.equal(C.diferencia(9420500, 9402300), 18200);
  assert.equal(C.textoDiferencia(18200), 'faltante'); assert.equal(C.textoDiferencia(-3), 'sobrante'); assert.equal(C.textoDiferencia(0), 'sin diferencia');
  assert.equal(C.estadoPorDiferencia(0, 10000), 'Cerrado');
  assert.equal(C.estadoPorDiferencia(10000, 10000), 'Cerrado', 'justo en la tolerancia cierra');
  assert.equal(C.estadoPorDiferencia(-10000, 10000), 'Cerrado', 'un sobrante también se mide');
  assert.equal(C.estadoPorDiferencia(10000.01, 10000), 'Con diferencia');
  assert.equal(C.estadoPorDiferencia(-10000.01, 10000), 'Con diferencia');
  assert.equal(C.estadoPorDiferencia(0.01, 0), 'Con diferencia', 'tolerancia cero: cualquier diferencia pide motivo');
  assert.equal(C.TOLERANCIA, 10000);
});

test('un turno no cierra con diferencia por encima de la tolerancia sin motivo', () => {
  const cu = cuentas(); // vendido 7.980.000
  assert.equal(C.validarCierre(cierre({ efectivo: 5000000, tarjetas: 2000000, qr: 980000 }), cu), '');
  assert.equal(C.validarCierre(cierre({ efectivo: 5000000, tarjetas: 2000000, qr: 970000 }), cu), '', 'faltan 10.000: dentro de la tolerancia');
  const fuera = cierre({ efectivo: 5000000, tarjetas: 2000000, qr: 950000 }); // faltan 30.000
  assert.match(C.validarCierre(fuera, cu), /supera la tolerancia: elegí el motivo/);
  assert.match(C.validarCierre({ ...fuera, motivo_tipo: 'Cualquiera', motivo: 'Faltó plata en la caja' }, cu), /elegí el motivo/);
  assert.match(C.validarCierre({ ...fuera, motivo_tipo: 'Faltante de caja', motivo: 'corto' }, cu), /explicá el motivo/);
  assert.equal(C.validarCierre({ ...fuera, motivo_tipo: 'Faltante de caja', motivo: 'Faltaron billetes al contar la caja' }, cu), '');
  // con otra tolerancia configurada
  assert.equal(C.validarCierre(fuera, cu, 30000), '');
  assert.match(C.validarCierre(cierre({ efectivo: 5000000, tarjetas: 2000000, qr: 979999 }), cu, 0), /motivo/);
  // un sobrante grande también pide motivo
  assert.match(C.validarCierre(cierre({ efectivo: 9000000, tarjetas: 0, qr: 0 }), cu), /motivo/);
});

test('cierre: datos obligatorios', () => {
  const cu = cuentas(), bien = cierre({ efectivo: 5000000, tarjetas: 2000000, qr: 980000 });
  assert.match(C.validarCierre(bien, C.cuentasTurno(TURNO, [], F, 'Shell', 'Noche')), /Primero cargá las ventas/);
  assert.match(C.validarCierre({ ...bien, responsable: ' ' }, cu), /responsable/);
  assert.match(C.validarCierre({ ...bien, efectivo: '' }, cu), /Cobrado en efectivo/);
  assert.match(C.validarCierre({ ...bien, tarjetas: null }, cu), /tarjetas/);
  assert.match(C.validarCierre({ ...bien, qr: -1 }, cu), /QR/);
  assert.equal(C.validarCierre({ ...bien, efectivo: 7980000, tarjetas: 0, qr: 0 }, cu), '', 'cero es un importe válido');
  assert.match(C.validarCierre({ ...bien, otros: 5000 }, cu), /Otros medios: escribí/);
  assert.equal(C.validarCierre({ ...bien, otros: 5000, otros_detalle: 'Vales de una empresa' }, cu), '');
  assert.match(C.validarCierre({ ...bien, salidas: [{ importe: 0, destino: 'Depósito en banco' }] }, cu), /mayor que cero/);
  assert.match(C.validarCierre({ ...bien, salidas: [{ importe: 100, destino: 'Otra cosa' }] }, cu), /destino/);
  assert.equal(C.validarCierre({ ...bien, salidas: [{ importe: 3000000, destino: 'Depósito en banco' }, { importe: 500000, destino: 'Retiro de la empresa' }] }, cu), '');
  assert.match(C.validarCierre({ ...bien, salidas: Array.from({ length: 7 }, () => ({ importe: 1, destino: 'Otro' })) }, cu), /hasta 6/);
  // el efectivo que salió no entra en la diferencia: solo dice adónde fue
  assert.equal(C.diferencia(cu.vendido, C.totalCobrado({ ...bien, salidas: [{ importe: 3000000, destino: 'Depósito en banco' }] }, 0)), 0);
  // ventas especiales que no cierran contra el turno
  assert.match(C.validarCierre(bien, cuentas([ve({ producto: 'Nafta Infinia' })])), /combustible que el turno no tiene cargado/);
  assert.match(C.validarCierre(bien, cuentas([ve({ cantidad: 2500 })])), /superan los 2000 cargados/);
});

test('continuidad: no se cierra un turno si el anterior de la estación está sin cerrar', () => {
  const cfg = C.configCierre({ cierre_desde: '2026-12-14' });
  const c = (fecha, turno, estado = 'Cerrado', estacion = 'Shell') => ({ id: C.idCierre(fecha, estacion, turno), fecha, estacion, turno, estado });
  assert.equal(C.continuidad([], cfg, '2026-12-14', 'Shell', 'Mañana'), '', 'el primer turno exigido no tiene anterior');
  assert.match(C.continuidad([], cfg, '2026-12-14', 'Shell', 'Tarde'), /falta cerrar el turno Mañana del 14\/12\/2026 de Shell/);
  assert.equal(C.continuidad([c('2026-12-14', 'Mañana')], cfg, '2026-12-14', 'Shell', 'Tarde'), '');
  assert.equal(C.continuidad([c('2026-12-14', 'Mañana', 'Con diferencia')], cfg, '2026-12-14', 'Shell', 'Tarde'), '', 'con diferencia está cerrado');
  assert.equal(C.continuidad([c('2026-12-14', 'Mañana', 'Revisado')], cfg, '2026-12-14', 'Shell', 'Tarde'), '');
  assert.match(C.continuidad([c('2026-12-14', 'Mañana', 'Borrador')], cfg, '2026-12-14', 'Shell', 'Tarde'), /falta cerrar/, 'reabierto no cuenta');
  assert.match(C.continuidad([c('2026-12-14', 'Mañana', 'Cerrado', 'YPF')], cfg, '2026-12-14', 'Shell', 'Tarde'), /falta cerrar/, 'el de otra estación no sirve');
  assert.match(C.continuidad([c('2026-12-14', 'Mañana'), c('2026-12-14', 'Tarde')], cfg, '2026-12-15', 'Shell', 'Mañana'), /Noche del 14\/12\/2026/, 'la Mañana sigue a la Noche del día anterior');
  // una estación que no trabaja de noche: la Mañana sigue a la Tarde anterior
  const sinNoche = C.configCierre({ cierre_desde: '2026-12-14', estaciones: { Olmos: ['Mañana', 'Tarde'] } });
  assert.deepEqual(C.turnoAnterior(sinNoche, '2026-12-15', 'Olmos', 'Mañana', '2026-12-14'), { fecha: '2026-12-14', estacion: 'Olmos', turno: 'Tarde' });
  assert.equal(C.turnoAnterior(sinNoche, '2026-12-14', 'Olmos', 'Mañana', '2026-12-14'), null);
  // sin fecha configurada: se exige desde el primer turno cerrado de la estación; antes de ese, nada
  const libre = C.configCierre({});
  assert.equal(C.continuidad([], libre, '2026-12-14', 'Shell', 'Tarde'), '', 'todavía no se cerró ninguno: no hay nada que exigir');
  assert.match(C.continuidad([c('2026-12-10', 'Mañana')], libre, '2026-12-10', 'Shell', 'Noche'), /Tarde del 10\/12\/2026/);
  assert.equal(C.continuidad([c('2026-12-10', 'Tarde')], libre, '2026-12-10', 'Shell', 'Tarde'), '', 'volver a cerrar el primero (después de reabrirlo) no exige la Mañana de ese día');
  assert.equal(C.continuidad([c('2026-12-10', 'Tarde')], libre, '2026-12-10', 'Shell', 'Mañana'), '', 'anterior al primer turno cerrado: no se exige');
  assert.equal(C.continuidad([c('2026-12-10', 'Mañana')], libre, '2026-12-09', 'Shell', 'Noche'), '', 'anterior al primer día cerrado: no se exige');
  assert.match(C.continuidad([c('2026-12-10', 'Tarde')], libre, '2026-12-11', 'Shell', 'Mañana'), /Noche del 10\/12\/2026/);
  // el servidor guarda el primer turno cerrado y lo pasa
  assert.match(C.continuidad([], libre, '2026-12-11', 'Shell', 'Mañana', { fecha: '2026-12-10', turno: 'Tarde' }), /Noche del 10\/12\/2026/);
  assert.equal(C.continuidad([], libre, '2026-12-10', 'Shell', 'Tarde', { fecha: '2026-12-10', turno: 'Tarde' }), '');
  assert.match(C.continuidad([], libre, '2026-12-10', 'Shell', 'Noche', { fecha: '2026-12-10', turno: 'Tarde' }), /Tarde del 10\/12\/2026/);
  // desde cuándo se exige: una fecha cuenta desde su primer turno; un punto, desde ese turno
  assert.equal(C.seExige('2026-12-10', '2026-12-10', 'Mañana'), true); assert.equal(C.seExige('2026-12-10', '2026-12-09', 'Noche'), false);
  assert.equal(C.seExige({ fecha: '2026-12-10', turno: 'Tarde' }, '2026-12-10', 'Mañana'), false); assert.equal(C.seExige({ fecha: '2026-12-10', turno: 'Tarde' }, '2026-12-10', 'Tarde'), true);
  assert.equal(C.seExige(null, '2026-12-10', 'Tarde'), false); assert.equal(C.seExige('', '2026-12-10', 'Tarde'), false);
  assert.equal(C.antesQue({ fecha: '2026-12-10', turno: 'Mañana' }, { fecha: '2026-12-10', turno: 'Tarde' }), true); assert.equal(C.antesQue({ fecha: '2026-12-10', turno: 'Tarde' }, { fecha: '2026-12-10', turno: 'Tarde' }), false); assert.equal(C.antesQue({ fecha: '2026-12-10', turno: 'Tarde' }, null), true);
});

test('reabrir y revisar: quién y hasta cuándo', () => {
  assert.equal(C.DIAS_REABRIR, 7);
  ['tesoreria', 'operaciones', 'admin', 'gerencia'].forEach((p) => assert.equal(C.puedeReabrir(p, '2026-12-10', '2026-12-17'), true, `${p} a los 7 días`));
  assert.equal(C.puedeReabrir('tesoreria', '2026-12-09', '2026-12-17'), false, 'al octavo día, no');
  assert.equal(C.puedeReabrir('operaciones', '2026-11-01', '2026-12-17'), false);
  assert.equal(C.puedeReabrir('gerencia', '2026-11-01', '2026-12-17'), true);
  assert.equal(C.puedeReabrir('admin', '2026-01-01', '2026-12-17'), true);
  assert.deepEqual(['admin', 'gerencia', 'consulta', 'tesoreria', 'operaciones', 'comercial', 'finanzas'].filter(C.puedeRevisar), ['admin', 'gerencia']);
  assert.equal(C.cerrado(null), false); assert.equal(C.cerrado({ estado: 'Borrador' }), false);
  ['Cerrado', 'Con diferencia', 'Revisado'].forEach((e) => assert.equal(C.cerrado({ estado: e }), true, e));
  assert.equal(C.cerrado({ estado: 'Cualquiera' }), false);
});

test('venta especial: datos obligatorios y litros por surtidor que no superan los del turno', () => {
  const HOY = '2026-12-17', cu = cuentas();
  const v = (o) => ({ fecha: F, estacion: 'Shell', turno: 'Mañana', producto: 'Gasoil Euro', cantidad: 1200, precio: 1540, canal: 'Por surtidor', cobro: 'Contado', cliente: '', patente: '', ...o });
  assert.equal(C.validarEspecial(v(), cu, HOY), '');
  assert.match(C.validarEspecial(v({ fecha: '2026-12-18' }), cu, HOY), /futura/);
  assert.match(C.validarEspecial(v({ estacion: 'Grupo' }), cu, HOY), /estación/);
  assert.match(C.validarEspecial(v({ turno: '' }), cu, HOY), /turno/);
  assert.match(C.validarEspecial(v({ producto: 'Lubricantes' }), cu, HOY), /combustible/);
  assert.match(C.validarEspecial(v({ cantidad: 0 }), cu, HOY), /mayor que cero/);
  assert.match(C.validarEspecial(v({ precio: '' }), cu, HOY), /precio/);
  assert.match(C.validarEspecial(v({ canal: 'Otro' }), cu, HOY), /canal/);
  assert.match(C.validarEspecial(v({ cobro: 'Fiado' }), cu, HOY), /forma de cobro/);
  assert.match(C.validarEspecial(v({ cobro: 'A cuenta' }), cu, HOY), /necesita el cliente/);
  assert.equal(C.validarEspecial(v({ cobro: 'A cuenta', cliente: 'CLI-1' }), cu, HOY), '');
  assert.match(C.validarEspecial(v({ patente: '12345' }), cu, HOY), /patente/);
  assert.equal(C.validarEspecial(v({ patente: 'ae 412 kd' }), cu, HOY), '');
  // por surtidor: el producto tiene que estar en el turno y los litros especiales no pueden superar los cargados
  assert.equal(C.validarEspecial(v({ cantidad: 2000 }), cu, HOY), '', 'justo los litros del turno');
  assert.match(C.validarEspecial(v({ cantidad: 2000.01 }), cu, HOY), /superan los 2000 cargados/);
  assert.match(C.validarEspecial(v({ cantidad: 900 }), cuentas([ve({ cantidad: 1200 })]), HOY), /\(2100\) superan los 2000/, 'cuentan las que ya había');
  assert.match(C.validarEspecial(v({ producto: 'Nafta Infinia' }), cu, HOY), /Primero cargá el turno/);
  assert.match(C.validarEspecial(v(), C.cuentasTurno(TURNO, [], F, 'Shell', 'Noche'), HOY), /Primero cargá el turno/);
  // por cantidad y con envío no dependen del turno
  assert.equal(C.validarEspecial(v({ canal: 'Por cantidad', producto: 'Nafta Infinia', cantidad: 50000 }), cu, HOY), '');
  assert.match(C.validarEspecial(v({ canal: 'Con envío' }), cu, HOY), /dirección/);
  assert.match(C.validarEspecial(v({ canal: 'Con envío', direccion: 'Ruta 11 km 98' }), cu, HOY), /fecha de entrega/);
  assert.match(C.validarEspecial(v({ canal: 'Con envío', direccion: 'Ruta 11 km 98', fecha_entrega: '2026-12-18', flete: -1 }), cu, HOY), /flete/);
  assert.equal(C.validarEspecial(v({ canal: 'Con envío', direccion: 'Ruta 11 km 98', fecha_entrega: '2026-12-18', flete: 80000 }), cu, HOY), '', 'la entrega puede ser posterior');
});

test('patente y precio de cartel vigente', () => {
  assert.equal(C.patente('ae 412 kd'), 'AE412KD'); assert.equal(C.patente('ABC-123'), 'ABC123'); assert.equal(C.patente('A1'), ''); assert.equal(C.patente(''), '');
  const p = [{ id: 'P1', estacion: 'Shell', producto: 'Gasoil Euro', fecha_vigencia: '2026-12-01', precio: 1580 }, { id: 'P2', estacion: 'Shell', producto: 'Gasoil Euro', fecha_vigencia: '2026-12-10', precio: 1600 }, { id: 'P3', estacion: 'Shell', producto: 'Gasoil Euro', fecha_vigencia: '2026-12-12', precio: 1700, estado: 'Anulado' }];
  assert.deepEqual(C.precioVigente(p, 'Shell', 'Gasoil Euro', F), { precio: 1600, desde: '2026-12-10', id: 'P2' });
  assert.deepEqual(C.precioVigente(p, 'Shell', 'Gasoil Euro', '2026-12-09'), { precio: 1580, desde: '2026-12-01', id: 'P1' });
  assert.equal(C.precioVigente(p, 'Shell', 'Gasoil Euro', '2026-11-30'), null);
  assert.equal(C.precioVigente(p, 'YPF', 'Gasoil Euro', F), null);
});

test('configuración del cierre: tolerancia de fábrica y estaciones', () => {
  const d = C.configCierre(null);
  assert.equal(d.tolerancia, 10000); assert.equal(d.cierre_desde, '');
  C.ESTACIONES.forEach((e) => assert.deepEqual(d.estaciones[e], C.TURNOS));
  assert.equal(C.configCierre({ tolerancia: 0 }).tolerancia, 0);
  assert.equal(C.configCierre({ tolerancia: '2500' }).tolerancia, 2500);
  assert.equal(C.configCierre({ tolerancia: -1 }).tolerancia, 10000);
  assert.equal(C.configCierre({ tolerancia: '' }).tolerancia, 10000);
  assert.deepEqual(C.configCierre({ estaciones: { Olmos: ['Tarde', 'Mañana', 'Siesta'] } }).estaciones.Olmos, ['Mañana', 'Tarde']);
});

/* ---------- endurecimiento posterior a la revisión independiente ---------- */
test('la lista de productos es la misma que la de la pantalla de carga', async () => {
  await import('../../src/erp/turnos.js'); // se registra en globalThis, igual que en la página
  const T = globalThis.TURNOS;
  assert.deepEqual(C.PRODUCTOS, T.PRODUCTOS.map((p) => p.nombre));
});

test('un producto con nombre raro no toca nada fuera de las cuentas del turno', () => {
  const c = cuentas([], [...TURNO, fila('Mañana', '__proto__', 10, 1500), fila('Mañana', 'constructor', 5, 1000)]);
  assert.equal({}.precio, undefined); assert.equal({}.cantidad, undefined); assert.equal({}.importe, undefined);
  assert.equal(c.productos.__proto__.cantidad, 10); // es una clave más del mapa
  assert.equal(c.surtidor, 4500000 + 3200000 + 280000 + 15000 + 5000);
  // y una venta especial de un producto que no existe se rechaza antes de mirar los litros
  assert.match(C.validarEspecial(ve({ producto: 'constructor', cantidad: 999999 }), cuentas(), F), /combustible/);
  assert.match(C.validarEspecial(ve({ producto: 'Cliente Inventado SRL', canal: 'Por cantidad' }), cuentas(), F), /combustible/);
});

test('descuento por surtidor con más de una fila del producto: usa el precio promedio del turno, no el de la última fila', () => {
  const filas = [fila('Mañana', 'Gasoil Euro', 100, 1000, { id: 'a' }), fila('Mañana', 'Gasoil Euro', 1, 2000, { id: 'b' })];
  const c = cuentas([ve({ cantidad: 100, precio: 1000 })], filas);
  assert.equal(c.surtidor, 102000);
  assert.ok(Math.abs(c.descuentos - 990.1) < 0.01, String(c.descuentos)); // (102.000 / 101 − 1.000) × 100
  assert.ok(c.vendido > 100000 && c.vendido < 102000);
  // una fila con importe y sin precio no infla lo vendido
  const c2 = cuentas([ve({ cantidad: 10, precio: 1400 })], [{ ...fila('Mañana', 'Gasoil Euro', 100, 1500), precio: 0 }]);
  assert.equal(c2.descuentos, 1000); assert.equal(c2.vendido, 149000);
  // con una sola fila (lo que arma la pantalla) la cuenta es la de siempre
  assert.equal(cuentas([ve({ cantidad: 100, precio: 1540 })]).descuentos, 6000);
});

test('importes: solo números de cero al tope; ni verdadero/falso, ni listas, ni vacíos', () => {
  const ok = cuentas();
  const base = { efectivo: ok.vendido, tarjetas: 0, qr: 0 };
  assert.equal(C.validarCierre(cierre(base), ok), '');
  assert.equal(C.validarCierre(cierre({ ...base, tarjetas: '0' }), ok), '');
  for (const malo of [true, [5], ' ', null, undefined, -1, 1e300, 'abc', {}]) {
    assert.match(C.validarCierre(cierre({ ...base, tarjetas: malo }), ok), /Cobrado con tarjetas/, String(malo));
  }
  assert.match(C.validarCierre(cierre({ ...base, salidas: [{ importe: 1e300, destino: 'Depósito en banco' }] }), ok), /Efectivo que salió/);
  assert.match(C.validarEspecial(ve({ cantidad: 1e300 }), ok, F), /cantidad/);
  assert.match(C.validarEspecial(ve({ canal: 'Con envío', direccion: 'Calle Inventada 123', fecha_entrega: '2026-12-13' }), ok, F), /entrega no puede ser anterior/);
  assert.equal(C.validarEspecial(ve({ canal: 'Con envío', direccion: 'Calle Inventada 123', fecha_entrega: F, flete: 15000 }), ok, F), '');
});
