import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../lib/estaciones.js';

test('maestro: cuatro estaciones, cada una con su sociedad', () => {
  assert.deepEqual(E.IDS, ['shell', 'ypf', 'tolosa', 'olmos']);
  assert.equal(E.SOCIEDAD.tolosa, E.SOCIEDAD.olmos);
  assert.notEqual(E.SOCIEDAD.shell, E.SOCIEDAD.ypf);
});

test('equivalencias: las formas viejas de escribir cada estación', () => {
  assert.deepEqual(E.estacionesDe('Shell (DSB)'), { ids: ['shell'], tipo: 'estacion' });
  assert.deepEqual(E.estacionesDe('  comb. magdalena '), { ids: ['ypf'], tipo: 'estacion' });
  assert.deepEqual(E.estacionesDe('Alvemem · Olmos'), { ids: ['olmos'], tipo: 'estacion' });
  assert.deepEqual(E.estacionesDe('Alvemem'), { ids: ['tolosa', 'olmos'], tipo: 'sociedad' });
  assert.equal(E.estacionesDe('Grupo').tipo, 'grupo');
  assert.equal(E.estacionesDe('').tipo, 'vacio');
  assert.equal(E.estacionesDe('El Chaperío').tipo, 'desconocido');
});

test('filtro: un registro viejo se ve igual que con el botón de unidad anterior', () => {
  // lo que reconocía cada botón antes del cambio (src/erp/erp.js, UNI)
  const UNI = { shell: ['Shell', 'Shell (DSB)', 'DSB'], ypf: ['YPF', 'YPF (Comb. Magdalena)', 'Comb. Magdalena'], alvemem: ['Alvemem', 'Tolosa', 'Olmos', 'Alvemem · Tolosa', 'Alvemem · Olmos'], tolosa: ['Tolosa', 'Alvemem · Tolosa'], olmos: ['Olmos', 'Alvemem · Olmos'] };
  const textos = ['Shell', 'Shell (DSB)', 'DSB', 'YPF', 'YPF (Comb. Magdalena)', 'Comb. Magdalena', 'Alvemem', 'Tolosa', 'Olmos', 'Alvemem · Tolosa', 'Alvemem · Olmos', 'Grupo', '', 'Sala', 'El Chaperío'];
  for (const [emp, lista] of Object.entries(UNI)) {
    for (const t of textos) {
      for (const campo of ['estacion', 'empresa', 'unidad']) {
        assert.equal(E.enSeleccion({ [campo]: t }, E.seleccionDeUnidad(emp)), lista.includes(t), `${emp} · ${campo}=${t}`);
      }
    }
  }
  for (const t of textos) assert.equal(E.enSeleccion({ estacion: t }, []), true, `Todas · ${t}`);
  // marcar las cuatro es lo mismo que «Todas»
  assert.equal(E.enSeleccion({ estacion: 'Grupo' }, ['shell', 'ypf', 'tolosa', 'olmos']), true);
});

test('filtro: un reparto entra una sola vez, cuando están elegidas todas sus estaciones (nunca se cuenta dos veces)', () => {
  const r = { estacion: 'Tolosa 50 % · Olmos 50 %', imputacion: { tolosa: { p: 50, m: 900000 }, olmos: { p: 50, m: 900000 } } };
  assert.equal(E.enSeleccion(r, []), true);
  assert.equal(E.enSeleccion(r, ['tolosa', 'olmos']), true);
  assert.equal(E.enSeleccion(r, ['shell', 'tolosa', 'olmos']), true);
  // con una sola de sus estaciones no entra entero: la toca, y `parteDe` dice cuánto le corresponde
  assert.equal(E.enSeleccion(r, ['tolosa']), false);
  assert.equal(E.tocaSeleccion(r, ['tolosa']), true);
  assert.equal(E.enSeleccion(r, ['olmos', 'shell']), false);
  assert.equal(E.enSeleccion(r, ['shell']), false);
  assert.equal(E.tocaSeleccion(r, ['shell']), false);
  // sumando las vistas de cada estación por separado, el registro no aparece en ninguna: no hay doble cómputo
  assert.equal(['shell', 'ypf', 'tolosa', 'olmos'].filter((e) => E.enSeleccion(r, [e])).length, 0);
  assert.deepEqual(E.parteDe(r, ['tolosa'], 1800000), { importe: 900000, total: 1800000, pct: 50, parcial: true });
  assert.deepEqual(E.parteDe(r, [], 1800000), { importe: 1800000, total: 1800000, pct: 100, parcial: false });
  assert.deepEqual(E.parteDe(r, ['tolosa', 'olmos'], 1800000), { importe: 1800000, total: 1800000, pct: 100, parcial: false });
  // un registro sin reparto siempre vale entero
  assert.deepEqual(E.parteDe({ estacion: 'Shell' }, ['shell'], 500), { importe: 500, total: 500, pct: 100, parcial: false });
});

test('filtro: el registro derivado que lleva solo la leyenda del reparto alcanza a las mismas estaciones', () => {
  const cheque = { estacion: 'Tolosa 50 % · Olmos 50 %' };
  assert.deepEqual(E.estacionesDe(cheque.estacion), { ids: ['tolosa', 'olmos'], tipo: 'leyenda' });
  assert.deepEqual(E.estacionesDe('Shell 33,33 % · YPF 33,33 % · Olmos 33,34 %'), { ids: ['shell', 'ypf', 'olmos'], tipo: 'leyenda' });
  assert.equal(E.enSeleccion(cheque, ['tolosa', 'olmos']), true);
  assert.equal(E.enSeleccion(cheque, ['tolosa']), false);
  assert.equal(E.enSeleccion(cheque, []), true);
  assert.equal(E.sinRepartir(cheque), '', 'no figura como pendiente de repartir');
  // los textos de siempre no cambian: «Alvemem · Tolosa» sigue siendo la estación Tolosa y un texto cualquiera no se reconoce
  assert.deepEqual(E.estacionesDe('Alvemem · Tolosa'), { ids: ['tolosa'], tipo: 'estacion' });
  assert.equal(E.estacionesDe('Tolosa · Olmos').tipo, 'desconocido');
  assert.equal(E.estacionesDe('Depósito 50 % · Olmos 50 %').tipo, 'desconocido');
});

test('filtro: una lista de estaciones alcanzadas (sin importes)', () => {
  const r = { estaciones: ['olmos', 'tolosa'] };
  assert.deepEqual(E.alcanceDe(r).ids, ['tolosa', 'olmos']);
  assert.equal(E.enSeleccion(r, ['olmos']), false);
  assert.equal(E.tocaSeleccion(r, ['olmos']), true);
  assert.equal(E.enSeleccion(r, ['olmos', 'tolosa']), true);
  assert.equal(E.enSeleccion(r, ['ypf']), false);
});

test('reparto en partes iguales: el último absorbe el redondeo', () => {
  const i = E.repartirIguales(['olmos', 'shell', 'tolosa'], 100);
  assert.deepEqual(i, { shell: { p: 33.33, m: 33.33 }, tolosa: { p: 33.33, m: 33.33 }, olmos: { p: 33.34, m: 33.34 } });
  assert.equal(E.validarImputacion(i, 100), null);
  const j = E.repartirIguales(['shell', 'ypf', 'tolosa'], 1000000.01);
  assert.equal(E.validarImputacion(j, 1000000.01), null);
  assert.equal(E.r2(j.shell.m + j.ypf.m + j.tolosa.m), 1000000.01);
  assert.equal(E.repartirIguales([], 100), null);
});

test('reparto por litros del mes anterior', () => {
  const ventas = [
    { fecha: '2026-11-03', estacion: 'Tolosa', producto: 'Nafta Súper', unidad: 'Litros', cantidad: 3000 },
    { fecha: '2026-11-04', estacion: 'Olmos', producto: 'Gasoil Euro', unidad: 'Litros', cantidad: 1000 },
    { fecha: '2026-11-04', estacion: 'Olmos', producto: 'GNC', unidad: 'm³', cantidad: 9999 },       // no es litros
    { fecha: '2026-11-05', estacion: 'Shell', producto: 'Nafta Súper', unidad: 'Litros', cantidad: 500 }, // estación no marcada
    { fecha: '2026-10-30', estacion: 'Tolosa', producto: 'Nafta Súper', unidad: 'Litros', cantidad: 800 }, // otro mes
    { fecha: '2026-11-06', estacion: 'Tolosa', sin_ventas: true },
  ];
  assert.equal(E.mesAnterior('2026-12-14'), '2026-11');
  assert.equal(E.mesAnterior('2027-01-02'), '2026-12');
  const pesos = E.litrosDelMes(ventas, '2026-11', ['tolosa', 'olmos']);
  assert.deepEqual(pesos, { tolosa: 3000, olmos: 1000 });
  const i = E.repartirPorPesos(pesos, 1200000);
  assert.deepEqual(i, { tolosa: { p: 75, m: 900000 }, olmos: { p: 25, m: 300000 } });
  assert.equal(E.repartirPorPesos({}, 100), null);
});

test('reparto manual: por porcentaje y por importe', () => {
  assert.deepEqual(E.repartirPorPorcentaje({ shell: 60, ypf: 40 }, 1500), { shell: { p: 60, m: 900 }, ypf: { p: 40, m: 600 } });
  const i = E.repartirPorImporte({ tolosa: 1000000, olmos: 800000 }, 1800000);
  assert.deepEqual(i, { tolosa: { p: 55.56, m: 1000000 }, olmos: { p: 44.44, m: 800000 } });
  assert.equal(E.validarImputacion(i, 1800000), null);
  assert.equal(E.leyenda(i), 'Tolosa 55,56 % · Olmos 44,44 %');
});

test('validación: lo que no se puede guardar', () => {
  const ok = { tolosa: { p: 50, m: 50 }, olmos: { p: 50, m: 50 } };
  assert.equal(E.validarImputacion(ok, 100), null);
  assert.match(E.validarImputacion({ tolosa: { p: 50, m: 50 }, olmos: { p: 49.99, m: 50 } }, 100), /suman 99,99 %/);
  assert.match(E.validarImputacion({ tolosa: { p: 50, m: 50 }, olmos: { p: 50, m: 40 } }, 100), /tienen que coincidir/);
  assert.match(E.validarImputacion(ok, 120), /tienen que coincidir/);
  assert.match(E.validarImputacion({ tolosa: { p: 100, m: 100 } }, 100), /al menos dos/);
  assert.match(E.validarImputacion({ tolosa: { p: 50, m: 50 }, marte: { p: 50, m: 50 } }, 100), /no existe/);
  assert.match(E.validarImputacion({ tolosa: { p: 100, m: 100 }, olmos: { p: 0, m: 0 } }, 100), /mayor que cero/);
  assert.match(E.validarImputacion({ tolosa: { p: '50', m: 50 }, olmos: { p: 50, m: 50 } }, 100), /Falta el porcentaje/);
  assert.match(E.validarImputacion(null, 100), /Falta el reparto/);
});

test('selección → unidad de las pantallas anteriores', () => {
  assert.deepEqual(E.unidadLegada([]), { emp: 'grupo', combinada: false });
  assert.deepEqual(E.unidadLegada(['ypf']), { emp: 'ypf', combinada: false });
  assert.deepEqual(E.unidadLegada(['olmos', 'tolosa']), { emp: 'alvemem', combinada: false });
  assert.deepEqual(E.unidadLegada(['shell', 'ypf']), { emp: 'grupo', combinada: true });
  assert.deepEqual(E.unidadLegada(['shell', 'ypf', 'tolosa', 'olmos']), { emp: 'grupo', combinada: false });
  assert.equal(E.nombreSeleccion('olmos,tolosa'), 'Tolosa + Olmos');
  assert.equal(E.nombreSeleccion([]), 'Todas las estaciones');
});

test('sin repartir: Grupo, sociedad, vacío y desconocido', () => {
  assert.equal(E.sinRepartir({ estacion: 'Shell' }), '');
  assert.equal(E.sinRepartir({ estacion: 'Grupo' }), 'Cargado a «Grupo»');
  assert.equal(E.sinRepartir({ estacion: 'Alvemem' }), 'Cargado a la sociedad, no a una estación');
  assert.equal(E.sinRepartir({}), 'Sin estación');
  assert.equal(E.sinRepartir({ empresa: 'El Chaperío' }), 'Estación no reconocida');
  assert.equal(E.sinRepartir({ estacion: 'Varias', imputacion: { tolosa: { p: 50, m: 1 }, olmos: { p: 50, m: 1 } } }), '');
});

test('un registro derivado hereda la estación o el reparto, recalculado para su importe', () => {
  assert.deepEqual(E.heredar({ estacion: 'Shell' }, 1000), { estacion: 'Shell' });
  assert.deepEqual(E.heredar({}, 1000), { estacion: '' });
  const h = E.heredar({ estacion: 'x', imputacion: { tolosa: { p: 33.33, m: 1 }, olmos: { p: 66.67, m: 2 } }, imputacion_modo: 'manual' }, 1000.01);
  assert.equal(E.validarImputacion(h.imputacion, 1000.01), null);
  assert.equal(E.r2(h.imputacion.tolosa.m + h.imputacion.olmos.m), 1000.01);
  assert.equal(h.estacion, E.leyenda(h.imputacion));
});

test('reparto: el porcentaje y el importe de cada estación dicen lo mismo (se tolera el redondeo)', () => {
  // 50 % y 50 % con todo el importe en una sola estación: los porcentajes y la suma dan bien, pero no es un reparto coherente
  assert.match(E.validarImputacion({ shell: { p: 50, m: 1000 }, ypf: { p: 50, m: 0 } }, 1000), /no coincide con su porcentaje/);
  assert.match(E.validarImputacion({ shell: { p: 90, m: 500000 }, ypf: { p: 10, m: 500000 } }, 1000000), /no coincide con su porcentaje/);
  // el redondeo de los porcentajes a dos decimales no molesta, ni en importes chicos ni en grandes
  assert.equal(E.validarImputacion({ shell: { p: 33.33, m: 33.34 }, ypf: { p: 33.33, m: 33.33 }, tolosa: { p: 33.34, m: 33.33 } }, 100), null);
  assert.equal(E.validarImputacion({ shell: { p: 33.33, m: 41666666.67 }, ypf: { p: 33.33, m: 41666666.67 }, tolosa: { p: 33.34, m: 41666666.66 } }, 125000000), null);
  assert.equal(E.validarImputacion(E.repartirIguales(['shell', 'ypf', 'tolosa', 'olmos'], 0.03), 0.03), null);
});
