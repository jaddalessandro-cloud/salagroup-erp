import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../lib/black.js';

// Datos inventados. El CUIT de prueba tiene el dígito verificador bien calculado.
const cuitDe = (base10) => { const p = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let v = 11 - (p.reduce((a, x, i) => a + x * Number(base10[i]), 0) % 11); if (v === 11) v = 0; if (v === 10) v = 9; return `${base10}${v}`; };
const CUIT = cuitDe('3071234567');
const HOY = '2026-12-17';
const base = (extra = {}) => ({ numero: '00451207', banco: 'Banco Nación', librador: 'Agro Los Tilos SA', cuit: '', tipo: 'Físico', emision: '2026-12-01', vencimiento: '2027-01-15', importe: 2400000, estacion: 'olmos', ...extra });
const alta = (extra) => B.normalizarCheque(base(extra), { hoy: HOY });
const previo = () => ({ ...alta().cheque, id: 'BK-PRUEBA01' });
const cambio = (extra) => B.normalizarCheque(base({ estado: 'En cartera', ...extra }), { previo: previo(), hoy: HOY });

test('alta: arranca «En cartera», sin diferencia ni importe aplicado', () => {
  const r = alta({ estado: 'Cobrado', diferencia: '' });
  assert.equal(r.error, undefined);
  assert.equal(r.cheque.estado, 'En cartera'); // el estado que mande la pantalla no cuenta en un alta
  assert.equal(r.cheque.diferencia, null);
  assert.equal(r.cheque.aplicado, null);
  assert.equal(r.cheque.importe, 2400000);
  assert.equal(r.cheque.estacion, 'olmos');
  assert.equal(B.estacionDe(r.cheque), 'Olmos');
  assert.equal(B.estacionDe(alta({ estacion: '' }).cheque), 'Sin estación');
  assert.equal(B.tieneDiferencia(r.cheque), false);
});

test('campos obligatorios y formatos', () => {
  const mal = (extra, parte) => { const r = alta(extra); assert.ok(r.error && r.error.includes(parte), `${JSON.stringify(extra)} → ${r.error}`); };
  mal({ numero: '' }, 'número');
  mal({ numero: '1234567890123' }, 'número');           // 13 dígitos
  mal({ numero: '0045-1207' }, 'número');
  mal({ numero: 'A123' }, 'número');
  mal({ banco: 'Banco Inventado' }, 'banco');
  mal({ banco: 'Otro', banco_otro: '' }, 'nombre del banco');
  mal({ librador: '' }, 'librador');
  mal({ cuit: '30712345670' === CUIT ? '30712345671' : '30712345670' }, 'CUIT');
  mal({ cuit: '123' }, 'CUIT');
  mal({ tipo: 'Otro' }, 'físico');
  mal({ emision: '' }, 'emisión');
  mal({ emision: '2026-12-18' }, 'posterior a hoy');
  mal({ vencimiento: '2026-11-30' }, 'anterior a la emisión');
  mal({ vencimiento: '2027-02-30' }, 'vencimiento');
  mal({ importe: 0 }, 'mayor que cero');
  mal({ importe: -5 }, 'mayor que cero');
  mal({ importe: 10.005 }, 'dos decimales');
  mal({ importe: 2e11 }, 'demasiado grande');
  mal({ estacion: 'marte' }, 'estación');
  assert.equal(alta({ cuit: CUIT }).cheque.cuit, CUIT);
  assert.equal(alta({ numero: '1' }).cheque.numero, '1');
  assert.equal(alta({ banco: 'Otro', banco_otro: 'Banco del Sur' }).error, undefined);
  assert.equal(B.bancoDe(alta({ banco: 'Otro', banco_otro: 'Banco del Sur' }).cheque), 'Banco del Sur');
  assert.equal(alta({ emision: HOY, vencimiento: HOY }).error, undefined);
});

test('el destino es obligatorio cuando el cheque deja de estar «En cartera»', () => {
  assert.equal(cambio({}).error, undefined);
  assert.equal(cambio({ destino: 'Guardado en la caja fuerte' }).cheque.destino, 'Guardado en la caja fuerte'); // en cartera es optativo
  for (const estado of ['Entregado', 'Depositado', 'Negociado', 'Cobrado', 'Rechazado']) assert.match(cambio({ estado, diferencia: 0 }).error, /DESTINO/, estado);
  assert.match(cambio({ estado: 'Depositado', destino: 'x'.repeat(201) }).error, /200/);
  assert.equal(cambio({ estado: 'Depositado', destino: 'Cuenta corriente del banco' }).error, undefined);
});

test('la diferencia se escribe a mano y el importe aplicado siempre es importe menos diferencia', () => {
  const r = cambio({ estado: 'Negociado', destino: 'Cambiado en financiera', diferencia: 144000, motivo_diferencia: 'Descuento por cambio' });
  assert.equal(r.error, undefined);
  assert.equal(r.cheque.diferencia, 144000);
  assert.equal(r.cheque.aplicado, 2256000);
  assert.equal(B.porcentaje(2400000, 144000), '6 %');
  // lo que mande la pantalla como «aplicado» no se usa
  const t = cambio({ estado: 'Negociado', destino: 'Cambiado en financiera', diferencia: 144000, motivo_diferencia: 'Descuento por cambio', aplicado: 9999999 });
  assert.equal(t.cheque.aplicado, 2256000);
  // obligatoria (puede ser cero) en Entregado, Negociado y Cobrado
  for (const estado of ['Entregado', 'Negociado', 'Cobrado']) {
    assert.match(cambio({ estado, destino: 'Proveedor de gas' }).error, /Falta la DIFERENCIA/, estado);
    const c = cambio({ estado, destino: 'Proveedor de gas', diferencia: 0 });
    assert.equal(c.error, undefined, estado);
    assert.equal(c.cheque.diferencia, 0);
    assert.equal(c.cheque.aplicado, 2400000);
    assert.equal(c.cheque.motivo_diferencia, '');
  }
  // optativa en Depositado
  assert.equal(cambio({ estado: 'Depositado', destino: 'Banco' }).cheque.diferencia, null);
  assert.equal(cambio({ estado: 'Depositado', destino: 'Banco', diferencia: 1200.5, motivo_diferencia: 'Gastos o impuestos' }).cheque.aplicado, 2398799.5);
  // en cartera y rechazado no hay diferencia
  assert.match(cambio({ diferencia: 100 }).error, /no lleva diferencia/);
  assert.match(cambio({ estado: 'Rechazado', destino: 'Volvió del banco', diferencia: 100 }).error, /no lleva diferencia/);
  assert.equal(cambio({ estado: 'Rechazado', destino: 'Volvió del banco' }).cheque.aplicado, null);
  // dos decimales
  assert.match(cambio({ estado: 'Cobrado', destino: 'Caja', diferencia: 10.001, motivo_diferencia: 'Redondeo' }).error, /dos decimales/);
  assert.match(cambio({ estado: 'Cobrado', destino: 'Caja', diferencia: 'mucho' }).error, /importe en pesos/);
  assert.equal(cambio({ estado: 'Cobrado', destino: 'Caja', diferencia: '10,5', motivo_diferencia: 'Redondeo' }).cheque.diferencia, 10.5);
});

test('una diferencia distinta de cero no se guarda sin motivo', () => {
  const d = { estado: 'Cobrado', destino: 'Caja de la estación' };
  assert.match(cambio({ ...d, diferencia: 500 }).error, /sin motivo/);
  assert.match(cambio({ ...d, diferencia: 500, motivo_diferencia: 'Porque sí' }).error, /sin motivo/);
  assert.match(cambio({ ...d, diferencia: 500, motivo_diferencia: 'Otro' }).error, /Escribí el motivo/);
  const r = cambio({ ...d, diferencia: 500, motivo_diferencia: 'Otro', motivo_otro: 'Comisión del gestor' });
  assert.equal(r.error, undefined);
  assert.equal(B.motivoDe(r.cheque), 'Otro: Comisión del gestor');
  // con diferencia cero el motivo no se guarda
  assert.equal(cambio({ ...d, diferencia: 0, motivo_diferencia: 'Redondeo' }).cheque.motivo_diferencia, '');
});

test('diferencia negativa: el cheque rindió más y exige «Ajuste a favor»', () => {
  const d = { estado: 'Cobrado', destino: 'Caja de la estación', diferencia: -1500 };
  assert.match(cambio({ ...d, motivo_diferencia: 'Redondeo' }).error, /Ajuste a favor/);
  assert.match(cambio(d).error, /sin motivo/);
  const r = cambio({ ...d, motivo_diferencia: 'Ajuste a favor' });
  assert.equal(r.error, undefined);
  assert.equal(r.cheque.aplicado, 2401500);
  // y al revés: «Ajuste a favor» no va con una diferencia positiva
  assert.match(cambio({ ...d, diferencia: 1500, motivo_diferencia: 'Ajuste a favor' }).error, /negativa/);
  assert.match(cambio({ ...d, diferencia: -2400000.01, motivo_diferencia: 'Ajuste a favor', reviso: true }).error, /a favor no puede superar/);
});

test('diferencia mayor que el importe no se guarda; por encima del 15 % pide «Revisé la diferencia»', () => {
  const d = { estado: 'Negociado', destino: 'Financiera', motivo_diferencia: 'Descuento por cambio' };
  assert.match(cambio({ ...d, diferencia: 2400000.01, reviso: true }).error, /mayor que el importe/);
  assert.equal(cambio({ ...d, diferencia: 2400000, reviso: true }).cheque.aplicado, 0);
  assert.equal(cambio({ ...d, diferencia: 360000 }).error, undefined);           // 15 % justo: no pide
  assert.equal(cambio({ ...d, diferencia: 360000 }).revisar, false);
  const r = cambio({ ...d, diferencia: 360000.01 });
  assert.match(r.error, /Revisé la diferencia/);
  assert.equal(r.revisar, true);
  const ok = cambio({ ...d, diferencia: 360000.01, reviso: true });
  assert.equal(ok.error, undefined);
  assert.equal(ok.revisar, true);
  assert.equal(B.pideRevision(1000, -151), true);
  assert.equal(B.pideRevision(1000, 150), false);
});

test('un cheque anulado no se modifica; «Anulado» no se elige en la ventana', () => {
  assert.match(B.normalizarCheque(base({ estado: 'En cartera' }), { previo: { ...previo(), estado: 'Anulado' }, hoy: HOY }).error, /reactivarlo/);
  assert.match(cambio({ estado: 'Anulado', destino: 'x' }).error, /Anular/);
  assert.match(cambio({ estado: 'Perdido', destino: 'x' }).error, /no existe/);
});

test('clave que no se repite: número + banco + librador', () => {
  const k = (extra) => B.claveCheque(alta(extra).cheque);
  assert.equal(k({}), k({ numero: '451207', librador: 'AGRO LOS TILOS S.A.' }));   // ceros a la izquierda, mayúsculas y forma societaria
  assert.equal(k({}), k({ librador: 'agro los tílos sa' }));
  assert.notEqual(k({}), k({ numero: '00451208' }));
  assert.notEqual(k({}), k({ banco: 'Banco Provincia' }));
  assert.notEqual(k({}), k({ librador: 'Agro Los Robles SA' }));
  assert.notEqual(k({ banco: 'Otro', banco_otro: 'Banco del Sur' }), k({ banco: 'Otro', banco_otro: 'Banco del Norte' }));
  assert.equal(alta().cheque.clave, k({}));
  // el importe, las fechas y la estación no forman parte de la clave
  assert.equal(k({}), k({ importe: 5, estacion: 'shell', vencimiento: '2027-03-01' }));
});

test('clave que no se repite: no depende de puntos, espacios, orden de las palabras ni de cómo se escribió el banco', () => {
  const k = (numero, banco, librador, banco_otro = '') => B.claveCheque({ numero, banco, banco_otro, librador });
  const base = k('00451207', 'Banco Nación', 'Agro Los Tilos SA');
  assert.equal(k('451207', 'Banco Nación', 'AGRO LOS TILOS S.A.'), base);
  assert.equal(k('451207', 'Otro', 'agro  los   tilos', 'Banco de la Nación Argentina'), base);
  assert.equal(k('451207', 'Otro', 'TilosLosAgro', 'NACION'), base);
  assert.equal(k('451207', 'Banco Nación', 'A.g.r.o L.o.s T.i.l.o.s'), base);
  assert.equal(k('1', 'Banco Galicia', 'Y.P.F. S.A.'), k('1', 'Banco Galicia', 'YPF'));
  assert.equal(k('1', 'Otro', 'Y P F', 'Galicia'), k('1', 'Banco Galicia', 'YPF SA'));
  assert.equal(k('1', 'Banco Galicia', 'Juan Pérez'), k('1', 'Banco Galicia', 'PEREZJUAN'));
  // lo que sí distingue: otro número, otro banco u otro librador
  assert.notEqual(k('451208', 'Banco Nación', 'Agro Los Tilos SA'), base);
  assert.notEqual(k('451207', 'Banco Provincia', 'Agro Los Tilos SA'), base);
  assert.notEqual(k('451207', 'Banco Nación', 'Agro Los Tilos Dos SA'), base);
  // un librador que es solo una forma societaria no queda sin clave
  assert.ok(k('1', 'Banco Galicia', 'S.A.'));
  assert.equal(k('1', 'Otro', '??', '--'), '');
});
test('importe: solo un número mayor que cero, con dos decimales', () => {
  for (const importe of [[5], true, '1e3', '12,50', 1e-9, 0.004, -1, NaN, Infinity, { valor: 5 }, ' ']) assert.match(alta({ importe }).error || '', /importe/i, JSON.stringify(importe));
  assert.equal(alta({ importe: '1500.50' }).cheque.importe, 1500.5);
  assert.equal(alta({ importe: 0.01 }).cheque.importe, 0.01);
});
test('librador o banco sin letras ni números: no se guarda', () => {
  assert.match(alta({ librador: '?? --' }).error, /librador/);
  assert.match(alta({ banco: 'Otro', banco_otro: '....' }).error, /banco/);
});
test('adjuntos: solo foto o PDF, hasta 5 MB', () => {
  assert.deepEqual(B.TIPOS_ADJUNTO, ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
  assert.ok(!B.TIPOS_ADJUNTO.some((t) => /svg|html|xml/.test(t)));
  assert.equal(B.TOPE_ADJUNTO, 5 * 1024 * 1024);
});

test('cambios entre dos versiones, escritos para una persona', () => {
  const antes = previo();
  const despues = cambio({ estado: 'Negociado', destino: 'Cambiado en financiera', diferencia: 144000, motivo_diferencia: 'Descuento por cambio' }).cheque;
  const cs = Object.fromEntries(B.cambios(antes, despues).map((x) => [x.nombre, `${x.antes} → ${x.despues}`]));
  assert.deepEqual(cs, {
    Estado: 'En cartera → Negociado', Destino: '(vacío) → Cambiado en financiera', 'Importe aplicado': '(vacío) → $ 2.256.000,00',
    DIFERENCIA: '(vacío) → $ 144.000,00', 'Motivo de la diferencia': '(vacío) → Descuento por cambio',
  });
  assert.deepEqual(B.cambios(antes, { ...antes }), []);
  assert.equal(B.resumenCheque(antes), 'Cheque 00451207 · Banco Nación · Librador: Agro Los Tilos SA · $ 2.400.000,00 · Vence 15/01/2027 · Estación: Olmos');
  assert.equal(B.plata(-1500), '− $ 1.500,00');
});

test('totales: los anulados no suman; diferencia y aplicado solo de los que tienen diferencia', () => {
  const a = previo();                                                                                                   // en cartera 2.400.000
  const b = { ...cambio({ numero: '2', estado: 'Negociado', destino: 'Financiera', diferencia: 144000, motivo_diferencia: 'Descuento por cambio' }).cheque };
  const c = { ...cambio({ numero: '3', importe: 1000000, estado: 'Cobrado', destino: 'Caja', diferencia: -1500, motivo_diferencia: 'Ajuste a favor' }).cheque };
  const d = { ...cambio({ numero: '4', importe: 500000, estado: 'Depositado', destino: 'Banco' }).cheque };              // sin diferencia escrita
  const e = { ...b, numero: '5', estado: 'Anulado', estado_previo: 'Negociado' };
  const t = B.totales([a, b, c, d, e]);
  assert.deepEqual(t, { cheques: 4, importe: 6300000, aplicado: 3257500, diferencia: 142500, cartera: 2400000, en_cartera: 1, anulados: 1 });
  assert.equal(B.totales([]).importe, 0);
  assert.equal(B.mesDe(a), '2027-01');
  [a, b, c, d, e].forEach((x) => assert.equal(B.cuentaOk(x), true));
  assert.equal(B.cuentaOk({ ...b, aplicado: 1 }), false);
  assert.equal(B.cuentaOk({ ...a, aplicado: 2400000 }), false);
});

test('catálogos', () => {
  assert.deepEqual(B.ESTADOS, ['En cartera', 'Entregado', 'Depositado', 'Negociado', 'Cobrado', 'Rechazado', 'Anulado']);
  assert.deepEqual(B.MOTIVOS, ['Descuento por cambio', 'Gastos o impuestos', 'Saldo a favor pendiente', 'Redondeo', 'Ajuste a favor', 'Otro']);
  assert.deepEqual(B.TIPOS, ['Físico', 'E-Cheq']);
  assert.equal(B.BANCOS.at(-1), 'Otro');
  assert.equal(new Set(B.BANCOS).size, B.BANCOS.length);
  assert.equal(B.ESTADOS_CARGA.includes('Anulado'), false);
});
