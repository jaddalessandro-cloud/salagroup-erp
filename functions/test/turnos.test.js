// Ventas por turno (src/erp/turnos.js). Todas las cifras son inventadas y se pueden rehacer a mano.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/erp/turnos.js';

const T = globalThis.TURNOS;
const fila = (fecha, estacion, turno, producto, cantidad, precio, mas = {}) => ({ fecha, estacion, turno, producto, cantidad, precio, importe: T.importe(cantidad, precio), unidad: T.unidadDe(producto), estado: 'Registrado', ...mas });
const SOLO_SHELL = { estaciones: { Shell: ['Mañana', 'Tarde', 'Noche'], YPF: [], Tolosa: [], Olmos: [] } };
const txt = (l) => l.map((p) => `${p.fecha.slice(5)} ${p.estacion} ${p.turno}`);

test('importe: cantidad × precio, a centavos', () => {
  assert.equal(T.importe(1000, 1500), 1500000);
  assert.equal(T.importe(1250.5, 1620), 2025810);
  assert.equal(T.importe(5, 700.555), 3502.78); // 3502,775: el medio centavo sube
  assert.equal(T.importe(0.1, 0.2), 0.02);
  assert.equal(T.importe('', 1500), 0);
  assert.equal(T.importe(10, ''), 0);
});

test('unidad de cada producto', () => {
  assert.equal(T.unidadDe('Nafta Súper'), 'Litros');
  assert.equal(T.unidadDe('GNC'), 'm³');
  assert.equal(T.unidadDe('Lubricantes'), 'Unidades');
  assert.equal(T.porUnidad('GNC'), 'm³');
  assert.equal(T.porUnidad('Gasoil Euro'), 'litro');
});

test('configuración: valores de fábrica y lo que se guarda', () => {
  const c = T.config(undefined);
  assert.deepEqual(c.horarios.Shell, { Mañana: '14:00', Tarde: '22:00', Noche: '06:00' });
  assert.deepEqual(c.horarios.Tolosa, { Mañana: '14:00', Tarde: '22:00', Noche: '06:00' });
  assert.deepEqual(c.horarios.Olmos, { Mañana: '14:00', Tarde: '22:00', Noche: '06:00' });
  assert.deepEqual(c.horarios.YPF, { Mañana: '13:00', Tarde: '21:00', Noche: '05:00' }); // la YPF cierra una hora antes
  assert.deepEqual(c.estaciones.Olmos, ['Mañana', 'Tarde', 'Noche']);
  assert.equal(c.desde, ''); assert.equal(c.activa, true);
  const d = T.config({ desde: '2026-12-10', cierres: { Mañana: '13:30', Tarde: 'mal' }, estaciones: { Tolosa: ['Noche', 'Mañana'], Olmos: [] }, activa: false });
  assert.equal(d.desde, '2026-12-10'); assert.equal(d.activa, false);
  // un horario general guardado antes vale para todas las estaciones; lo que no es una hora, se ignora
  assert.deepEqual(d.horarios.Shell, { Mañana: '13:30', Tarde: '22:00', Noche: '06:00' });
  assert.deepEqual(d.horarios.YPF, { Mañana: '13:30', Tarde: '21:00', Noche: '05:00' });
  // el horario de cada estación manda sobre el general
  const h = T.config({ cierres: { Mañana: '13:30' }, horarios: { Olmos: { Mañana: '15:00', Noche: '7' } } });
  assert.deepEqual(h.horarios.Olmos, { Mañana: '15:00', Tarde: '22:00', Noche: '06:00' });
  assert.equal(h.horarios.Tolosa.Mañana, '13:30');
  assert.deepEqual(d.estaciones.Tolosa, ['Mañana', 'Noche']); assert.deepEqual(d.estaciones.Olmos, []); assert.deepEqual(d.estaciones.Shell, ['Mañana', 'Tarde', 'Noche']);
  assert.equal(T.config({ desde: '2026-02-30' }).desde, ''); // fecha que no existe
});

test('vencimiento de cada turno: la Noche cierra al día siguiente', () => {
  assert.equal(T.vence('2026-12-15', 'Mañana', T.CIERRES), '2026-12-15T14:00');
  assert.equal(T.vence('2026-12-15', 'Tarde', T.CIERRES), '2026-12-15T22:00');
  assert.equal(T.vence('2026-12-15', 'Noche', T.CIERRES), '2026-12-16T06:00');
  assert.equal(T.vence('2026-12-31', 'Noche', T.CIERRES), '2027-01-01T06:00');
  assert.equal(T.vence('2026-12-15', 'Noche', { Noche: '23:30' }), '2026-12-15T23:30'); // una Noche que cierra antes de medianoche
});

test('pendientes: sin ninguna carga se exige solo el día de hoy, y cada turno recién cuando cerró', () => {
  assert.deepEqual(T.pendientes([], {}, '2026-12-15T09:00'), []);
  // la YPF cierra a las 13, 21 y 5: a las 13:30 solo falta su Mañana; a las 5:30 del día siguiente, su Noche y no la de las demás
  assert.deepEqual(txt(T.pendientes([], {}, '2026-12-15T13:30')), ['12-15 YPF Mañana']);
  assert.deepEqual(txt(T.pendientes([], {}, '2026-12-15T21:30')).filter((x) => x.includes('Tarde')), ['12-15 YPF Tarde']);
  assert.deepEqual(txt(T.pendientes([], {}, '2026-12-15T14:00')), ['12-15 Shell Mañana', '12-15 YPF Mañana', '12-15 Tolosa Mañana', '12-15 Olmos Mañana']);
  assert.equal(T.pendientes([], {}, '2026-12-15T22:05').length, 8);
  assert.equal(T.pendientes([], SOLO_SHELL, '2026-12-15T23:59').length, 2); // la Noche de hoy todavía no cerró
});

test('pendientes: desde el primer día cargado, todo turno cerrado sin cargar', () => {
  const f = [fila('2026-12-13', 'Shell', 'Mañana', 'Nafta Súper', 100, 1500)];
  assert.deepEqual(txt(T.pendientes(f, SOLO_SHELL, '2026-12-15T15:00')), ['12-13 Shell Tarde', '12-13 Shell Noche', '12-14 Shell Mañana', '12-14 Shell Tarde', '12-14 Shell Noche', '12-15 Shell Mañana']);
  const p = T.pendientes(f, SOLO_SHELL, '2026-12-15T15:00');
  assert.equal(p[0].dias, 2); assert.equal(p[5].dias, 0);
  assert.deepEqual(T.porDia(p).map((x) => `${x.fecha.slice(8)}:${x.turnos.length}`), ['13:2', '14:3', '15:1']);
});

test('pendientes: la fecha configurada manda, y con la exigencia apagada no hay pendientes', () => {
  const f = [fila('2026-12-13', 'Shell', 'Mañana', 'Nafta Súper', 100, 1500)];
  assert.equal(T.pendientes(f, { ...SOLO_SHELL, desde: '2026-12-15' }, '2026-12-15T15:00').length, 1);
  assert.equal(T.pendientes(f, { ...SOLO_SHELL, desde: '2026-12-12' }, '2026-12-15T15:00').length, 9); // suma los tres del 12
  assert.equal(T.pendientes(f, { ...SOLO_SHELL, activa: false }, '2026-12-15T15:00').length, 0);
  assert.equal(T.pendientes([], { desde: '2020-01-01', ...SOLO_SHELL }, '2026-12-15T15:00').length, 400 * 3 + 1); // no mira más de 400 días atrás
});

test('pendientes: qué cuenta como turno cargado', () => {
  const base = { ...SOLO_SHELL, desde: '2026-12-15' };
  const falta = (f) => txt(T.pendientes(f, base, '2026-12-15T23:00'));
  assert.deepEqual(falta([]), ['12-15 Shell Mañana', '12-15 Shell Tarde']);
  assert.deepEqual(falta([fila('2026-12-15', 'Shell', 'Mañana', 'GNC', 10, 700)]), ['12-15 Shell Tarde']);
  assert.deepEqual(falta([fila('2026-12-15', 'Shell', 'Mañana', 'Sin ventas', 0, 0, { sin_ventas: true })]), ['12-15 Shell Tarde']); // turno sin ventas: cargado
  assert.deepEqual(falta([fila('2026-12-15', 'Shell', 'Mañana', 'GNC', 0, 700)]), ['12-15 Shell Mañana', '12-15 Shell Tarde']); // cantidad cero no es una carga
  assert.deepEqual(falta([fila('2026-12-15', 'Shell', '', 'GNC', 10, 700)]), ['12-15 Shell Mañana', '12-15 Shell Tarde']); // una carga vieja «por día» no cubre los turnos
  assert.deepEqual(falta([fila('2026-12-15', 'YPF', 'Mañana', 'GNC', 10, 700)]), ['12-15 Shell Mañana', '12-15 Shell Tarde']); // otra estación
  assert.deepEqual(falta([fila('2026-12-15', 'Shell', 'Mañana', 'GNC', 10, 700, { estado: 'Anulado' })]), ['12-15 Shell Mañana', '12-15 Shell Tarde']);
});

test('estado del día: cargado, vencido o abierto', () => {
  const C = T.config(SOLO_SHELL);
  const f = [fila('2026-12-15', 'Shell', 'Mañana', 'Nafta Súper', 1000, 1500), fila('2026-12-15', 'Shell', 'Mañana', 'GNC', 200, 700)];
  const e = T.estadoDia(f, C, '2026-12-15', '2026-12-15T22:30');
  assert.deepEqual(e.map((x) => x.estado), ['cargado', 'vencido', 'abierto']);
  assert.equal(e[0].carga.litros, 1000); // el GNC va en m³: no suma a los litros
  assert.equal(e[0].carga.m3, 200); // y se cuenta aparte
  assert.equal(e[0].carga.importe, 1640000);
  assert.equal(e[0].carga.filas.length, 2);
});

test('precio sugerido: el de cartel vigente; sin precio de cartel, el del último turno', () => {
  const f = [fila('2026-12-10', 'Shell', 'Mañana', 'Nafta Súper', 100, 1500), fila('2026-12-10', 'Shell', 'Tarde', 'Nafta Súper', 100, 1510), fila('2026-12-10', 'YPF', 'Noche', 'Nafta Súper', 100, 1700)];
  const p = [{ estacion: 'Shell', producto: 'Nafta Súper', fecha_vigencia: '2026-12-01', precio: 1450 }, { estacion: 'Shell', producto: 'Nafta Súper', fecha_vigencia: '2026-12-12', precio: 1600 }];
  // con precio de cartel cargado, manda el de cartel (control de precio de la fase 3): si en el turno se cobró otro, quedó marcado
  assert.equal(T.precioSugerido(f, p, 'Shell', 'Nafta Súper', '2026-12-11'), 1450);
  assert.equal(T.precioSugerido(f, p, 'Shell', 'Nafta Súper', '2026-12-12'), 1600); // rige el precio nuevo
  assert.equal(T.precioSugerido(f, p, 'Shell', 'Nafta Súper', '2026-12-10'), 1450);
  assert.equal(T.precioSugerido(f, p, 'Shell', 'Nafta Súper', '2026-12-05'), 1450);
  assert.equal(T.precioSugerido(f, [{ estacion: 'Shell', producto: 'Nafta Súper', fecha_vigencia: '2026-12-10', precio: 1490 }], 'Shell', 'Nafta Súper', '2026-12-10'), 1490);
  // sin precio de cartel para la estación y el producto: el del último turno cargado (como antes de la fase 3)
  assert.equal(T.precioSugerido(f, [], 'Shell', 'Nafta Súper', '2026-12-11'), 1510);
  assert.equal(T.precioSugerido(f, p, 'YPF', 'Nafta Súper', '2026-12-11'), 1700);
  assert.equal(T.precioSugerido(f, [], 'Shell', 'Nafta Súper', '2026-12-09'), null);
  assert.equal(T.precioSugerido(f, p, 'Shell', 'GNC', '2026-12-12'), null);
});

test('precio de cartel: el último con vigencia igual o anterior a la fecha, por estación y producto', () => {
  const p = [{ estacion: 'Shell', producto: 'Nafta Súper', fecha_vigencia: '2026-12-01', precio: 1450 }, { estacion: 'Shell', producto: 'Nafta Súper', fecha_vigencia: '2026-12-12', precio: 1600 }, { estacion: 'YPF', producto: 'Nafta Súper', fecha_vigencia: '2026-12-05', precio: 1700 }, { estacion: 'Shell', producto: 'GNC', fecha_vigencia: '2026-12-01', precio: 700, estado: 'Anulado' }];
  assert.deepEqual(T.precioCartel(p, 'Shell', 'Nafta Súper', '2026-12-11'), { precio: 1450, desde: '2026-12-01' });
  assert.deepEqual(T.precioCartel(p, 'Shell', 'Nafta Súper', '2026-12-12'), { precio: 1600, desde: '2026-12-12' });
  assert.equal(T.precioCartel(p, 'Shell', 'Nafta Súper', '2026-11-30'), null); // todavía no regía ninguno
  assert.equal(T.precioCartel(p, 'YPF', 'Nafta Súper', '2026-12-04'), null);
  assert.equal(T.precioCartel(p, 'Shell', 'GNC', '2026-12-10'), null); // un precio anulado no cuenta
  assert.equal(T.precioCartel([], 'Shell', 'Nafta Súper', '2026-12-10'), null);
});

test('precio modificado: distinto del de cartel pide motivo y queda marcado', () => {
  assert.equal(T.precioModificado({ cartel: 1500, precio: '1500' }), false);
  assert.equal(T.precioModificado({ cartel: 1500, precio: '1500.004' }), false); // menos de medio centavo no es un cambio
  assert.equal(T.precioModificado({ cartel: 1500, precio: '1480' }), true);
  assert.equal(T.precioModificado({ cartel: 0, precio: '1480' }), false); // sin precio de cartel no hay con qué comparar
  assert.equal(T.precioModificado({ precio: '1480' }), false);
  const HOY = '2026-12-15';
  const c = (l) => ({ fecha: '2026-12-15', estacion: 'Shell', turno: 'Tarde', lineas: [{ producto: 'Nafta Súper', cantidad: '100', ...l }] });
  assert.equal(T.validar(c({ precio: '1500', cartel: 1500 }), HOY), '');
  assert.match(T.validar(c({ precio: '1480', cartel: 1500 }), HOY), /no es el de cartel.*motivo/);
  assert.match(T.validar(c({ precio: '1480', cartel: 1500, precio_motivo: 'no' }), HOY), /motivo/);
  assert.equal(T.validar(c({ precio: '1480', cartel: 1500, precio_motivo: 'Cambio de precio a mitad del turno' }), HOY), '');
  assert.equal(T.validar({ fecha: '2026-12-15', estacion: 'Shell', turno: 'Tarde', lineas: [{ producto: 'Nafta Súper', cantidad: '100', precio: '1500', cartel: 1500 }, { producto: 'GNC', cantidad: '', precio: '650', cartel: 700 }] }, HOY), ''); // una fila sin cantidad no se guarda: no pide motivo
  const f = T.filasDe(c({ precio: '1480', cartel: 1500, precio_motivo: '  Cambio de precio a mitad del turno  ' }));
  assert.equal(f[0].precio_cartel, 1500); assert.equal(f[0].precio_modificado, true); assert.equal(f[0].precio_motivo, 'Cambio de precio a mitad del turno');
  const g = T.filasDe(c({ precio: '1500', cartel: 1500, precio_motivo: 'sobra' }));
  assert.equal(g[0].precio_modificado, false); assert.equal(g[0].precio_motivo, ''); // sin cambio no se guarda motivo
});

test('configuración: tolerancia del cierre y fecha desde la que se exige', () => {
  const d = T.config(null);
  assert.equal(d.tolerancia, 10000); assert.equal(T.TOLERANCIA, 10000);
  assert.equal(d.cierre_desde, ''); assert.deepEqual(d.primer_cierre, {});
  const c = T.config({ tolerancia: 2500.555, cierre_desde: '2026-12-20', primer_cierre: { Shell: { fecha: '2026-12-18', turno: 'Tarde', otro: 1 }, YPF: { fecha: 'ayer', turno: 'Tarde' }, Tolosa: '2026-12-01', Otra: { fecha: '2026-12-01', turno: 'Noche' } } });
  assert.equal(c.tolerancia, 2500.56); assert.equal(c.cierre_desde, '2026-12-20'); assert.deepEqual(c.primer_cierre, { Shell: { fecha: '2026-12-18', turno: 'Tarde' } });
  assert.equal(T.config({ tolerancia: 0 }).tolerancia, 0); // cero es una tolerancia válida: toda diferencia pide motivo
  assert.equal(T.config({ tolerancia: -5 }).tolerancia, 10000);
  assert.equal(T.config({ tolerancia: '' }).tolerancia, 10000);
  assert.equal(T.config({ cierre_desde: '20/12/2026' }).cierre_desde, '');
});

test('productos de la estación: los que tienen movimiento o precio; si no hay ninguno, todos', () => {
  assert.equal(T.productosDe([], [], 'Shell').length, 10);
  const f = [fila('2026-12-10', 'Shell', 'Mañana', 'GNC', 10, 700), fila('2026-12-10', 'Shell', 'Mañana', 'Nafta Súper', 10, 1500), fila('2026-12-10', 'YPF', 'Mañana', 'Nafta Infinia', 10, 1900)];
  assert.deepEqual(T.productosDe(f, [{ estacion: 'Shell', producto: 'Nafta V-Power', precio: 1800, fecha_vigencia: '2026-12-01' }], 'Shell'), ['Nafta Súper', 'Nafta V-Power', 'GNC']);
});

test('código de cada fila: fijo por fecha, estación, turno y producto', () => {
  assert.equal(T.idFila('2026-12-15', 'Shell', 'Mañana', 'Nafta Súper'), 'VF-20261215-SHE-M-01');
  assert.equal(T.idFila('2026-12-15', 'YPF', 'Noche', 'GNC'), 'VF-20261215-YPF-N-09');
  assert.equal(T.idFila('2026-12-15', 'Tolosa', 'Tarde', ''), 'VF-20261215-TOL-T-00');
  assert.equal(T.idFila('2026-12-15', 'Olmos', '', 'Lubricantes'), 'VF-20261215-OLM-D-10');
  const ids = new Set(); T.ESTACIONES.forEach((e) => T.LISTA.forEach((t) => T.PRODUCTOS.forEach((p) => ids.add(T.idFila('2026-12-15', e, t, p.nombre)))));
  assert.equal(ids.size, 4 * 3 * 10);
});

test('validación de una carga', () => {
  const c = (o) => ({ fecha: '2026-12-15', estacion: 'Shell', turno: 'Mañana', lineas: [], ...o });
  const HOY = '2026-12-15';
  assert.equal(T.validar(c({ lineas: [{ producto: 'Nafta Súper', cantidad: '1000', precio: '1500' }] }), HOY), '');
  assert.equal(T.validar(c({ lineas: [{ producto: 'Nafta Súper', cantidad: '1000', precio: '1500' }, { producto: 'GNC', cantidad: '', precio: '700' }] }), HOY), ''); // precio sugerido sin cantidad
  assert.match(T.validar(c({ lineas: [{ producto: 'Nafta Súper', cantidad: '1000', precio: '' }] }), HOY), /falta el precio por litro/);
  assert.match(T.validar(c({ lineas: [{ producto: 'GNC', cantidad: '5', precio: '0' }] }), HOY), /falta el precio por m³/);
  assert.match(T.validar(c({ lineas: [{ producto: 'GNC', cantidad: '-5', precio: '700' }] }), HOY), /negativos/);
  assert.match(T.validar(c({ lineas: [{ producto: 'GNC', cantidad: '', precio: '700' }] }), HOY), /al menos un producto/);
  assert.match(T.validar(c({}), HOY), /al menos un producto/);
  assert.equal(T.validar(c({ sin_ventas: true }), HOY), '');
  assert.match(T.validar(c({ sin_ventas: true, lineas: [{ producto: 'GNC', cantidad: '5', precio: '700' }] }), HOY), /una sola de las dos/);
  assert.match(T.validar(c({ fecha: '2026-12-16', lineas: [{ producto: 'GNC', cantidad: '5', precio: '700' }] }), HOY), /futura/);
  assert.match(T.validar(c({ fecha: '', sin_ventas: true }), HOY), /fecha/);
  assert.match(T.validar(c({ estacion: 'Otra', sin_ventas: true }), HOY), /estación/);
  assert.match(T.validar(c({ turno: 'Madrugada', sin_ventas: true }), HOY), /turno/);
});

test('filas a guardar: una por producto vendido, con su importe', () => {
  const f = T.filasDe({ fecha: '2026-12-15', estacion: 'Shell', turno: 'Tarde', responsable: 'Carla', observaciones: '', lineas: [{ producto: 'Nafta Súper', cantidad: '1000.5', precio: '1499.9' }, { producto: 'GNC', cantidad: '200', precio: '700.25' }, { producto: 'Gasoil Euro', cantidad: '', precio: '1800' }] });
  assert.equal(f.length, 2);
  assert.deepEqual(f[0], { id: 'VF-20261215-SHE-T-01', fecha: '2026-12-15', estacion: 'Shell', turno: 'Tarde', responsable: 'Carla', observaciones: '', estado: 'Registrado', producto: 'Nafta Súper', cantidad: 1000.5, unidad: 'Litros', precio: 1499.9, importe: 1500649.95, precio_cartel: 0, precio_modificado: false, precio_motivo: '' });
  assert.equal(f[1].importe, 140050); assert.equal(f[1].unidad, 'm³');
  const s = T.filasDe({ fecha: '2026-12-15', estacion: 'Shell', turno: 'Noche', sin_ventas: true, lineas: [] });
  assert.equal(s.length, 1); assert.equal(s[0].id, 'VF-20261215-SHE-N-00'); assert.equal(s[0].sin_ventas, true); assert.equal(s[0].cantidad, 0); assert.equal(s[0].importe, 0);
});
