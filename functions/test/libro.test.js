import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../lib/libro.js';
import { claveNombre } from '../lib/terceros.js';

// Datos inventados. Los CUIT de prueba tienen el dígito verificador bien calculado.
const cuitDe = (base10) => { const p = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let v = 11 - (p.reduce((a, x, i) => a + x * Number(base10[i]), 0) % 11); if (v === 11) v = 0; if (v === 10) v = 9; return `${base10}${v}`; };
const CUIT_A = cuitDe('3071234567'), CUIT_B = cuitDe('2012345678');
const HOY = '2026-12-17';
const r2 = L.r2;
const suma = (lista, f) => r2(lista.reduce((s, x) => s + f(x), 0));

/* ---------- rubros ---------- */
const VIEJAS = ['Compras', 'Gastos operativos', 'Gastos administrativos', 'Servicios', 'Impuestos', 'Sueldos y cargas sociales', 'Honorarios', 'Mantenimiento', 'Proveedores', 'Seguros', 'Alquileres', 'Gastos bancarios', 'Deudas y préstamos', 'Otros conceptos'];
const esRubro = (r) => L.RUBROS.includes(r) || r === L.FINANCIERO;

test('rubros: son trece; los que nacen en otro lado no se cargan a mano', () => {
  assert.equal(L.RUBROS.length, 13);
  assert.equal(new Set(L.RUBROS).size, 13, 'sin repetidos');
  assert.deepEqual(L.RUBROS, ['Combustibles líquidos', 'GNC', 'Tienda', 'Lubricantes e insumos', 'Seguros', 'Planes de pago', 'Haberes', 'Mantenimiento', 'Impuestos y tasas', 'Servicios', 'Honorarios', 'Alquileres', 'Otros gastos']);
  assert.equal(L.RUBROS.includes(L.FINANCIERO), false, '«Financiero (histórico)» queda fuera de los trece');
  assert.deepEqual(L.RUBROS_CON_ORDEN, ['Combustibles líquidos', 'GNC', 'Tienda']);
  assert.deepEqual(L.RUBROS_SIN_CARGA, ['Combustibles líquidos', 'GNC', 'Tienda', 'Planes de pago', 'Seguros']);
  assert.deepEqual(L.RUBROS_MANUALES, L.RUBROS.filter((r) => !['Combustibles líquidos', 'GNC', 'Tienda', 'Planes de pago', 'Seguros'].includes(r)));
  assert.equal(L.RUBROS_MANUALES.length, 8);
  L.RUBROS_SIN_PROVEEDOR.forEach((r) => assert.ok(L.RUBROS.includes(r), r));
  assert.equal(L.ORIGENES.includes('Carga manual') && L.ORIGENES.includes('Compra') && L.ORIGENES.includes('Plan de pago'), true);
  L.MEDIOS_CON_REFERENCIA.forEach((m) => assert.ok(L.MEDIOS_PAGO.includes(m), m));
  L.MEDIOS_GASTO.forEach((m) => assert.ok(L.MEDIOS_PAGO.includes(m), m));
});

test('tabla de conversión: las catorce categorías anteriores caen en un rubro válido o en «Financiero (histórico)»', () => {
  assert.equal(VIEJAS.length, 14);
  VIEJAS.forEach((c) => { assert.ok(c in L.CONVERSION, `falta ${c}`); assert.ok(esRubro(L.CONVERSION[c]), `${c} → ${L.CONVERSION[c]}`); });
  assert.deepEqual(VIEJAS.filter((c) => L.CONVERSION[c] === L.FINANCIERO), ['Gastos bancarios', 'Deudas y préstamos']);
  assert.equal(L.CONVERSION.Servicios, 'Servicios');
  assert.equal(L.CONVERSION.Impuestos, 'Impuestos y tasas');
  assert.equal(L.CONVERSION['Sueldos y cargas sociales'], 'Haberes');
  assert.equal(L.CONVERSION.Honorarios, 'Honorarios');
  assert.equal(L.CONVERSION.Mantenimiento, 'Mantenimiento');
  assert.equal(L.CONVERSION.Seguros, 'Seguros');
  assert.equal(L.CONVERSION.Alquileres, 'Alquileres');
  ['Compras', 'Gastos operativos', 'Gastos administrativos', 'Proveedores', 'Otros conceptos'].forEach((c) => assert.equal(L.CONVERSION[c], 'Otros gastos', c));
  // toda la tabla (también las categorías de Facturación) da un rubro válido; lo mismo las órdenes de compra y las planillas
  Object.entries(L.CONVERSION).forEach(([c, r]) => assert.ok(esRubro(r), `${c} → ${r}`));
  L.CATEGORIAS_OC.forEach((c) => assert.ok(L.RUBROS.includes(L.RUBRO_OC[c]), `orden ${c}`));
  Object.entries(L.RUBRO_OC).forEach(([c, r]) => assert.ok(L.RUBROS.includes(r), `orden ${c} → ${r}`));
  assert.equal(L.RUBRO_OC.Combustible, 'Combustibles líquidos');
  assert.equal(L.RUBRO_OC.Lubricantes, 'Lubricantes e insumos');
  assert.equal(L.RUBRO_OC.Insumos, 'Lubricantes e insumos');
  assert.equal(L.RUBRO_OC.Otro, 'Otros gastos');
  Object.entries(L.RUBRO_PLANILLA).forEach(([c, r]) => assert.ok(esRubro(r), `planilla ${c} → ${r}`));
});

test('rubroDe: el rubro guardado gana; lo anterior se convierte; una categoría genérica toma el rubro de su orden', () => {
  assert.equal(L.rubroDe({ rubro: 'Seguros', categoria: 'Servicios' }), 'Seguros');
  assert.equal(L.rubroDe({ rubro: 'Seguros', categoria: 'Compras' }, { categoria: 'Combustible' }), 'Seguros', 'el rubro guardado gana también a la orden');
  assert.equal(L.rubroDe({ rubro: L.FINANCIERO }), L.FINANCIERO);
  assert.equal(L.rubroDe({ rubro: 'Rubro inventado', categoria: 'Honorarios' }), 'Honorarios', 'un rubro que no existe no vale: se convierte la categoría');
  VIEJAS.forEach((c) => assert.equal(L.rubroDe({ categoria: c }), L.CONVERSION[c], c));
  assert.equal(L.rubroDe({ categoria: 'Gastos bancarios' }), 'Financiero (histórico)');
  assert.equal(L.esFinanciero(L.rubroDe({ categoria: 'Deudas y préstamos' })), true);
  assert.equal(L.esFinanciero('Servicios'), false);
  // categoría genérica + orden vinculada
  assert.equal(L.rubroDe({ categoria: 'Compras' }, { categoria: 'Combustible' }), 'Combustibles líquidos');
  assert.equal(L.rubroDe({ categoria: 'Proveedores' }, { categoria: 'GNC' }), 'GNC');
  assert.equal(L.rubroDe({ categoria: '' }, { categoria: 'Tienda' }), 'Tienda');
  assert.equal(L.rubroDe({}, { categoria: 'Lubricantes' }), 'Lubricantes e insumos');
  assert.equal(L.rubroDe({ categoria: 'Compras' }, { categoria: 'Mantenimiento' }), 'Mantenimiento');
  // una categoría específica no la pisa la orden; sin orden (o con una orden sin categoría conocida) queda en «Otros gastos»
  assert.equal(L.rubroDe({ categoria: 'Servicios' }, { categoria: 'Combustible' }), 'Servicios');
  assert.equal(L.rubroDe({ categoria: 'Compras' }), 'Otros gastos');
  assert.equal(L.rubroDe({ categoria: 'Compras' }, { categoria: 'Varios' }), 'Otros gastos');
  assert.equal(L.rubroDe({ categoria: 'Compras' }, {}), 'Otros gastos');
  // desconocido → Otros gastos
  assert.equal(L.rubroDe({ categoria: 'Categoría inventada' }), 'Otros gastos');
  assert.equal(L.rubroDe({}), 'Otros gastos');
  assert.equal(L.rubroDe(null), 'Otros gastos');
  assert.equal(L.rubroDe(undefined, null), 'Otros gastos');
});

test('rubroPlanilla y origenDe', () => {
  assert.equal(L.rubroPlanilla('energia'), 'Servicios');
  assert.equal(L.rubroPlanilla('servicios'), 'Servicios');
  assert.equal(L.rubroPlanilla('honorarios'), 'Honorarios');
  assert.equal(L.rubroPlanilla('cargas_sociales'), 'Haberes');
  ['iibb_pagado', 'iva', 'ganancias_anticipo'].forEach((c) => assert.equal(L.rubroPlanilla(c), 'Impuestos y tasas', c));
  assert.equal(L.rubroPlanilla('tarjeta'), L.FINANCIERO);
  assert.equal(L.rubroPlanilla('prestamos'), L.FINANCIERO);
  assert.equal(L.rubroPlanilla('planes_fiscales'), 'Planes de pago');
  assert.equal(L.rubroPlanilla('costo_gnc'), 'GNC');
  assert.equal(L.rubroPlanilla('alquiler'), 'Alquileres');
  assert.equal(L.rubroPlanilla('seguros'), 'Seguros');
  assert.equal(L.rubroPlanilla('otros_excluidos'), 'Otros gastos');
  assert.equal(L.rubroPlanilla('renglon_nuevo'), 'Otros gastos');
  assert.equal(L.rubroPlanilla(undefined), 'Otros gastos');
  assert.equal(L.origenDe({ origen: 'Compra' }), 'Compra');
  assert.equal(L.origenDe({ origen: 'Egresos' }), 'Carga manual', 'un origen de antes de la fase 5 se lee como carga manual');
  assert.equal(L.origenDe({}), 'Carga manual');
  assert.equal(L.origenDe(null), 'Carga manual');
});

test('utilidades: fechas, anulados, importes en pesos y sociedad de un registro', () => {
  assert.equal(L.esFecha('2026-02-28'), true);
  assert.equal(L.esFecha('2026-02-30'), false, 'un día que no existe');
  assert.equal(L.esFecha('2026-2-3'), false);
  assert.equal(L.esFecha('28/02/2026'), false);
  assert.equal(L.esFecha(20260228), false);
  assert.equal(L.esFecha(''), false);
  assert.equal(L.anulado({ estado: 'Anulado' }), true);
  assert.equal(L.anulado({ estado: 'Anulada' }), true);
  assert.equal(L.anulado({ estado: 'anulada por error' }), true);
  assert.equal(L.anulado({ estado: 'Pendiente' }), false);
  assert.equal(L.anulado(null), false);
  assert.equal(L.vale({ estado: 'Pagado' }), true);
  assert.equal(L.vale({}), true);
  assert.equal(L.vale({ estado: 'Anulado' }), false);
  assert.equal(L.vale(null), false);
  assert.equal(L.N('12.5'), 12.5);
  assert.equal(L.N('doce'), 0);
  assert.equal(L.N(undefined), 0);
  assert.equal(L.plata(1234567.8), '$ 1.234.567,80');
  assert.equal(L.plata(-50), '−$ 50,00');
  assert.equal(L.plata('x'), '');
  assert.deepEqual(L.SOCIEDADES, ['DSB Asociados SRL', 'Combustibles Magdalena SRL', 'Alvemem SRL']);
  assert.equal(L.sociedadDe({ estacion: 'Shell' }), 'DSB Asociados SRL');
  assert.equal(L.sociedadDe({ estacion: 'YPF' }), 'Combustibles Magdalena SRL');
  assert.equal(L.sociedadDe({ estacion: 'Olmos' }), 'Alvemem SRL');
  assert.equal(L.sociedadDe({ imputacion: { tolosa: { p: 50, m: 1 }, olmos: { p: 50, m: 1 } } }), 'Alvemem SRL', 'las dos estaciones de la misma sociedad');
  assert.equal(L.sociedadDe({ imputacion: { shell: { p: 50, m: 1 }, ypf: { p: 50, m: 1 } } }), '', 'un reparto entre dos sociedades no es de ninguna');
  assert.equal(L.sociedadDe({ estacion: 'Grupo' }), '');
  assert.equal(L.sociedadDe({}), '');
});

/* ---------- número y clave única del comprobante ---------- */
test('pv5 y nro8: completan con ceros; vacío si no es un número válido', () => {
  assert.equal(L.pv5('3'), '00003');
  assert.equal(L.pv5(3), '00003');
  assert.equal(L.pv5('0003'), '00003');
  assert.equal(L.pv5('00003'), '00003');
  assert.equal(L.pv5('12345'), '12345');
  assert.equal(L.pv5('123456'), '', 'más de cinco números');
  assert.equal(L.pv5('0'), '');
  assert.equal(L.pv5('00000'), '');
  assert.equal(L.pv5(''), '');
  assert.equal(L.pv5(null), '');
  assert.equal(L.pv5('abc'), '');
  assert.equal(L.nro8('1234'), '00001234');
  assert.equal(L.nro8(1234), '00001234');
  assert.equal(L.nro8('00001234'), '00001234');
  assert.equal(L.nro8('12345678'), '12345678');
  assert.equal(L.nro8('123456789'), '', 'más de ocho números');
  assert.equal(L.nro8('0'), '');
  assert.equal(L.nro8(''), '');
  assert.equal(L.nro8(undefined), '');
  assert.equal(L.nro8('0003-00001234'), '', 'el número entero pegado en el casillero del número no se adivina');
});

test('partirNumero: «0003-00001234» escrito de corrido', () => {
  assert.deepEqual(L.partirNumero('0003-00001234'), { pv: '00003', nro: '00001234' });
  assert.deepEqual(L.partirNumero('3-1234'), { pv: '00003', nro: '00001234' });
  assert.deepEqual(L.partirNumero('3 – 1234'), { pv: '00003', nro: '00001234' }, 'con raya larga y espacios');
  assert.deepEqual(L.partirNumero('FC A 0003-00001234'), { pv: '00003', nro: '00001234' }, 'con letras adelante');
  assert.deepEqual(L.partirNumero('Nº 00003-00001234.'), { pv: '00003', nro: '00001234' });
  assert.deepEqual(L.partirNumero('000300001234'), { pv: '', nro: '' }, 'sin guion no se parte');
  assert.deepEqual(L.partirNumero('123456-1'), { pv: '', nro: '' }, 'punto de venta de más de cinco números');
  assert.deepEqual(L.partirNumero('0003-0'), { pv: '00003', nro: '' });
  assert.deepEqual(L.partirNumero(''), { pv: '', nro: '' });
  assert.deepEqual(L.partirNumero(null), { pv: '', nro: '' });
});

test('textos del comprobante: número, tipo y título, también en lo cargado antes de la fase 5', () => {
  const c = { clase: 'Factura', letra: 'A', pv: '00003', nro: '00001234' };
  assert.equal(L.numeroTexto(c), '00003-00001234');
  assert.equal(L.comprobanteTexto(c), 'Factura A');
  assert.equal(L.tituloComprobante(c), 'Factura A 00003-00001234');
  const viejo = { comprobante: 'Factura B', numero: '0001-55' };
  assert.equal(L.numeroTexto(viejo), '0001-55');
  assert.equal(L.comprobanteTexto(viejo), 'Factura B');
  assert.equal(L.tituloComprobante(viejo), 'Factura B 0001-55');
  assert.equal(L.tituloComprobante({}), 'Comprobante');
  assert.equal(L.comprobanteTexto({ clase: 'Tique' }), 'Tique');
});

test('clave única: recibida por CUIT del emisor, emitida por sociedad; no depende de cómo se escriba el número', () => {
  const rec = { tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '3', nro: '1234', cuit: CUIT_A };
  const k = L.claveComprobante(rec);
  assert.equal(k, `R-${CUIT_A}-FCA-00003-00001234`);
  // la misma clave con ceros, con guiones en el CUIT, con la letra en minúscula o con números en vez de texto
  assert.equal(L.claveComprobante({ ...rec, pv: '0003', nro: '00001234' }), k);
  assert.equal(L.claveComprobante({ ...rec, pv: '00003', nro: '0001234' }), k);
  assert.equal(L.claveComprobante({ ...rec, pv: 3, nro: 1234 }), k);
  assert.equal(L.claveComprobante({ ...rec, cuit: `${CUIT_A.slice(0, 2)}-${CUIT_A.slice(2, 10)}-${CUIT_A.slice(10)}` }), k);
  assert.equal(L.claveComprobante({ ...rec, letra: 'a' }), k);
  const { tipo, ...sinTipo } = rec;
  assert.equal(L.claveComprobante(sinTipo), k, 'sin tipo se toma como recibido');
  assert.equal(tipo, 'Recibida');
  // distinta si cambia la clase, la letra, el punto de venta, el número o el emisor
  const otras = [{ clase: 'Nota de crédito' }, { clase: 'Nota de débito' }, { clase: 'Recibo' }, { clase: 'Tique' }, { letra: 'B' }, { letra: 'C' }, { letra: 'M' }, { pv: '4' }, { nro: '1235' }, { cuit: CUIT_B }].map((x) => L.claveComprobante({ ...rec, ...x }));
  otras.forEach((o) => { assert.ok(o, 'tiene clave'); assert.notEqual(o, k); });
  assert.equal(new Set([k, ...otras]).size, otras.length + 1, 'todas distintas entre sí');
  assert.equal(L.claveComprobante({ ...rec, clase: 'Nota de crédito' }), `R-${CUIT_A}-NCA-00003-00001234`);
  // '' si falta algo
  for (const falta of [{ clase: '' }, { clase: 'Remito' }, { letra: '' }, { letra: 'X' }, { letra: 'AB' }, { pv: '' }, { pv: '0' }, { pv: '123456' }, { nro: '' }, { nro: '0' }, { cuit: '' }, { cuit: CUIT_A.slice(0, 10) }, { cuit: `${CUIT_A}1` }]) assert.equal(L.claveComprobante({ ...rec, ...falta }), '', JSON.stringify(falta));
  assert.equal(L.claveComprobante(null), '');
  assert.equal(L.claveComprobante({}), '');

  // emitida: la sociedad que emite, no el CUIT del cliente
  const emi = { tipo: 'Emitida', clase: 'Factura', letra: 'B', pv: '0002', nro: '77', sociedad: 'DSB Asociados SRL' };
  const ke = L.claveComprobante(emi);
  assert.equal(ke, 'E-DSB-FCB-00002-00000077');
  assert.equal(L.claveComprobante({ ...emi, cuit: CUIT_B }), ke, 'el CUIT del cliente no cambia la clave');
  assert.equal(L.claveComprobante({ ...emi, pv: '2', nro: '00000077' }), ke);
  assert.equal(L.claveComprobante({ ...emi, sociedad: 'Combustibles Magdalena SRL' }), 'E-CMG-FCB-00002-00000077');
  assert.equal(L.claveComprobante({ ...emi, sociedad: 'Alvemem SRL' }), 'E-ALV-FCB-00002-00000077');
  assert.equal(L.claveComprobante({ ...emi, sociedad: 'Sociedad Inventada SA' }), '');
  assert.equal(L.claveComprobante({ ...emi, sociedad: '' }), '');
  assert.equal(L.claveComprobante({ ...emi, clase: 'Nota de crédito' }), 'E-DSB-NCB-00002-00000077');
  // el mismo número recibido y emitido no choca
  assert.notEqual(L.claveComprobante({ ...emi, tipo: 'Recibida', cuit: CUIT_A }), ke);
});

/* ---------- desglose ---------- */
test('desglose: neto + IVA + percepciones + no gravado + exento = total, con un peso de tolerancia', () => {
  assert.deepEqual(L.normalizarDesglose({ neto: 100, iva: 21, total: 121 }), { datos: { neto: 100, iva: 21, total: 121, impuestos: 21 } });
  // los importes en texto valen y quedan como número; los ceros y los vacíos no se guardan
  assert.deepEqual(L.normalizarDesglose({ neto: '100', iva: '21', perc_iibb: 0, perc_iva: '', otros_imp: null, total: '121' }), { datos: { neto: 100, iva: 21, total: 121, impuestos: 21 } });
  // todo lo que suma: percepciones, otros tributos, impuestos internos, no gravado y exento
  const todo = L.normalizarDesglose({ neto: 1000, iva: 210, perc_iibb: 30, perc_iva: 20, otros_imp: 5, imp_internos: 100, no_gravado: 50, exento: 25, total: 1440 });
  assert.equal(todo.error, undefined);
  assert.equal(todo.datos.impuestos, 365);
  assert.equal(todo.datos.total, 1440);
  // tolerancia: hasta un peso de diferencia, para un lado o para el otro
  assert.equal(L.normalizarDesglose({ neto: 100, iva: 21, total: 122 }).error, undefined);
  assert.equal(L.normalizarDesglose({ neto: 100, iva: 21, total: 120 }).error, undefined);
  assert.match(L.normalizarDesglose({ neto: 100, iva: 21, total: 122.01 }).error, /tienen que coincidir/);
  assert.match(L.normalizarDesglose({ neto: 100, iva: 21, total: 119.99 }).error, /tienen que coincidir/);
  assert.match(L.normalizarDesglose({ neto: 100, iva: 21, total: 200 }).error, /suma \$ 121,00 y el total es \$ 200,00/);
  assert.equal(L.TOLERANCIA_DESGLOSE, 1);
  // redondea a centavos
  assert.deepEqual(L.normalizarDesglose({ neto: 100.004, iva: 21.006, total: 121.01 }).datos, { neto: 100, iva: 21.01, total: 121.01, impuestos: 21.01 });
  // el total de impuestos lo calcula el servidor: el que llega escrito no vale
  assert.equal(L.normalizarDesglose({ neto: 100, iva: 21, impuestos: 999, total: 121 }).datos.impuestos, 21);
  // solo no gravado y exento: no queda un «impuestos» en cero
  assert.deepEqual(L.normalizarDesglose({ no_gravado: 60, exento: 40, total: 100 }).datos, { no_gravado: 60, exento: 40, total: 100 });
});

test('desglose: rechaza negativos, lo que no es número y el total en cero', () => {
  assert.match(L.normalizarDesglose({ neto: -100, iva: 21, total: 121 }).error, /sin signo/);
  assert.match(L.normalizarDesglose({ neto: 100, iva: -21, total: 79 }).error, /sin signo/);
  assert.match(L.normalizarDesglose({ neto: 100, iva: 21, total: -121 }).error, /sin signo/);
  assert.match(L.normalizarDesglose({ neto: 'cien', iva: 21, total: 121 }).error, /números/);
  assert.match(L.normalizarDesglose({ neto: '1.000,50', iva: 0, total: 1000.5 }).error, /números/, 'con punto de miles y coma no es un número');
  assert.match(L.normalizarDesglose({ neto: {}, total: 121 }).error, /números/);
  assert.match(L.normalizarDesglose({ neto: [100], total: 121 }).error, /números/);
  assert.match(L.normalizarDesglose({ neto: true, total: 121 }).error, /números/);
  assert.match(L.normalizarDesglose({ neto: Infinity, total: 121 }).error, /números/);
  assert.match(L.normalizarDesglose({ neto: 100, iva: 21, total: L.TOPE + 1 }).error, /números/);
  assert.match(L.normalizarDesglose({ neto: 100, iva: 21 }).error, /mayor que cero/);
  assert.match(L.normalizarDesglose({ neto: 100, iva: 21, total: 0 }).error, /mayor que cero/);
  assert.match(L.normalizarDesglose({}).error, /mayor que cero/);
  assert.match(L.normalizarDesglose(null).error, /mayor que cero/);
});

test('desglose: solo el total se admite únicamente con `soloTotal`; las alícuotas arman el neto y el IVA', () => {
  assert.match(L.normalizarDesglose({ total: 121 }).error, /Falta el desglose/);
  assert.match(L.normalizarDesglose({ total: 121 }, { soloTotal: false }).error, /Falta el desglose/);
  assert.deepEqual(L.normalizarDesglose({ total: 121 }, { soloTotal: true }), { datos: { total: 121 } });
  assert.deepEqual(L.normalizarDesglose({ neto: 0, iva: '', total: '121.5' }, { soloTotal: true }), { datos: { total: 121.5 } });
  // con `soloTotal`, si viene desglose tiene que cerrar igual
  assert.match(L.normalizarDesglose({ neto: 50, total: 121 }, { soloTotal: true }).error, /tienen que coincidir/);
  assert.equal(L.normalizarDesglose({ neto: 100, iva: 21, total: 121 }, { soloTotal: true }).datos.neto, 100);
  // neto e IVA desde las alícuotas (21 %, 10,5 % y 27 %)
  const a = L.normalizarDesglose({ neto_21: 100, iva_21: 21, neto_105: 200, iva_105: 21, neto_27: 1000, iva_27: 270, perc_iibb: 3, no_gravado: 5, total: 1620 });
  assert.equal(a.error, undefined);
  assert.equal(a.datos.neto, 1300);
  assert.equal(a.datos.iva, 312);
  assert.equal(a.datos.impuestos, 315);
  assert.equal(a.datos.neto_105, 200);
  assert.equal(a.datos.iva_27, 270);
  // un neto en cero no tapa el de las alícuotas
  assert.equal(L.normalizarDesglose({ neto: 0, iva: 0, neto_21: 100, iva_21: 21, total: 121 }).datos.neto, 100);
  // si las alícuotas no cierran con el total, se rechaza
  assert.match(L.normalizarDesglose({ neto_21: 100, iva_21: 21, total: 500 }).error, /tienen que coincidir/);
  L.CAMPOS_DESGLOSE.forEach((c) => assert.equal(typeof c, 'string'));
  assert.equal(L.CAMPOS_DESGLOSE.includes('total') && L.CAMPOS_DESGLOSE.includes('perc_iva') && L.CAMPOS_DESGLOSE.includes('imp_internos'), true);
});

/* ---------- comprobante A ---------- */
const comp = (o = {}) => ({ clase: 'Factura', letra: 'A', pv: '3', nro: '1234', fecha: '2026-12-01', vence: '2026-12-31', neto: 100, iva: 21, total: 121, ...o });

test('comprobante recibido: lo que llega del formulario queda ordenado', () => {
  const n = L.normalizarComprobante(comp({ letra: 'a', observaciones: '  con   espacios  ' }), 'Recibida', { hoy: HOY });
  assert.deepEqual(n, { datos: { tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '00003', nro: '00001234', numero: '00003-00001234', comprobante: 'Factura A', fecha: '2026-12-01', vence: '2026-12-31', neto: 100, iva: 21, total: 121, impuestos: 21, observaciones: 'con espacios' } });
  // con los datos normalizados y el CUIT del emisor sale la clave
  assert.equal(L.claveComprobante({ ...n.datos, cuit: CUIT_A }), `R-${CUIT_A}-FCA-00003-00001234`);
  // recibidas: las cinco clases y las cuatro letras
  L.CLASES.forEach((clase) => assert.equal(L.normalizarComprobante(comp({ clase }), 'Recibida', { hoy: HOY }).error, undefined, clase));
  assert.deepEqual(L.LETRAS_RECIBIDAS, ['A', 'B', 'C', 'M']);
  L.LETRAS_RECIBIDAS.forEach((letra) => assert.equal(L.normalizarComprobante(comp({ letra }), 'Recibida', { hoy: HOY }).datos.letra, letra));
  assert.match(L.normalizarComprobante(comp({ letra: 'X' }), 'Recibida', { hoy: HOY }).error, /letra/);
  assert.match(L.normalizarComprobante(comp({ letra: '' }), 'Recibida', { hoy: HOY }).error, /letra/);
  assert.match(L.normalizarComprobante(comp({ clase: 'Remito' }), 'Recibida', { hoy: HOY }).error, /tipo de comprobante/);
  assert.match(L.normalizarComprobante(comp({ clase: '' }), 'Recibida', { hoy: HOY }).error, /tipo de comprobante/);
  assert.match(L.normalizarComprobante(null, 'Recibida', { hoy: HOY }).error, /tipo de comprobante/);
  // punto de venta y número
  assert.match(L.normalizarComprobante(comp({ pv: '' }), 'Recibida', { hoy: HOY }).error, /punto de venta/);
  assert.match(L.normalizarComprobante(comp({ pv: '123456' }), 'Recibida', { hoy: HOY }).error, /punto de venta/);
  assert.match(L.normalizarComprobante(comp({ nro: '0' }), 'Recibida', { hoy: HOY }).error, /número del comprobante/);
  assert.match(L.normalizarComprobante(comp({ nro: '123456789' }), 'Recibida', { hoy: HOY }).error, /número del comprobante/);
  // sin vencimiento y sin observaciones no quedan campos vacíos
  const sinVence = L.normalizarComprobante(comp({ vence: '' }), 'Recibida', { hoy: HOY }).datos;
  assert.equal('vence' in sinVence, false);
  assert.equal('observaciones' in sinVence, false);
  assert.equal('sociedad' in sinVence, false);
  assert.equal(L.normalizarComprobante(comp({ observaciones: 'x'.repeat(500) }), 'Recibida', { hoy: HOY }).datos.observaciones.length, 300);
});

test('comprobante: fecha futura, fecha demasiado vieja y vencimiento anterior a la fecha', () => {
  assert.match(L.normalizarComprobante(comp({ fecha: '2026-12-18', vence: '' }), 'Recibida', { hoy: HOY }).error, /posterior a hoy/);
  assert.equal(L.normalizarComprobante(comp({ fecha: HOY, vence: '' }), 'Recibida', { hoy: HOY }).error, undefined, 'la de hoy vale');
  assert.equal(L.normalizarComprobante(comp({ fecha: '2030-01-01', vence: '' }), 'Recibida').error, undefined, 'sin «hoy» no se compara');
  assert.match(L.normalizarComprobante(comp({ fecha: '2014-12-31', vence: '' }), 'Recibida', { hoy: HOY }).error, /demasiado antigua/);
  assert.match(L.normalizarComprobante(comp({ fecha: '' }), 'Recibida', { hoy: HOY }).error, /Falta la fecha/);
  assert.match(L.normalizarComprobante(comp({ fecha: '01/12/2026' }), 'Recibida', { hoy: HOY }).error, /Falta la fecha/);
  assert.match(L.normalizarComprobante(comp({ fecha: '2026-11-31' }), 'Recibida', { hoy: HOY }).error, /Falta la fecha/, 'el 31 de noviembre no existe');
  assert.match(L.normalizarComprobante(comp({ vence: '2026-11-30' }), 'Recibida', { hoy: HOY }).error, /no puede ser anterior/);
  assert.equal(L.normalizarComprobante(comp({ vence: '2026-12-01' }), 'Recibida', { hoy: HOY }).datos.vence, '2026-12-01', 'vence el mismo día');
  assert.equal(L.normalizarComprobante(comp({ vence: '2027-03-01' }), 'Recibida', { hoy: HOY }).datos.vence, '2027-03-01', 'el vencimiento sí puede ser futuro');
  assert.match(L.normalizarComprobante(comp({ vence: '31/12/2026' }), 'Recibida', { hoy: HOY }).error, /vencimiento no es una fecha/);
});

test('comprobante: B o C se cargan solo con el total; A y M piden el desglose', () => {
  const soloTotal = (letra, tipo = 'Recibida') => L.normalizarComprobante({ clase: 'Factura', letra, pv: '1', nro: '10', fecha: '2026-12-01', total: 5000 }, tipo, { hoy: HOY });
  assert.deepEqual(soloTotal('B').datos, { tipo: 'Recibida', clase: 'Factura', letra: 'B', pv: '00001', nro: '00000010', numero: '00001-00000010', comprobante: 'Factura B', fecha: '2026-12-01', total: 5000 });
  assert.equal(soloTotal('C').datos.total, 5000);
  assert.match(soloTotal('A').error, /Falta el desglose/);
  assert.match(soloTotal('M').error, /Falta el desglose/);
  assert.equal(soloTotal('B', 'Emitida').datos.total, 5000);
  assert.match(soloTotal('A', 'Emitida').error, /Falta el desglose/);
  // el desglose que no cierra se rechaza en cualquier letra
  assert.match(L.normalizarComprobante(comp({ letra: 'B', total: 500 }), 'Recibida', { hoy: HOY }).error, /tienen que coincidir/);
  assert.match(L.normalizarComprobante(comp({ total: 500 }), 'Recibida', { hoy: HOY }).error, /tienen que coincidir/);
  assert.match(L.normalizarComprobante(comp({ total: 0 }), 'Recibida', { hoy: HOY }).error, /mayor que cero/);
  assert.match(L.normalizarComprobante(comp({ neto: -100 }), 'Recibida', { hoy: HOY }).error, /sin signo/);
});

test('comprobante emitido: factura o nota, letra A o B, y una de las tres sociedades', () => {
  const e = L.normalizarComprobante(comp({ sociedad: 'Alvemem SRL' }), 'Emitida', { hoy: HOY });
  assert.equal(e.datos.tipo, 'Emitida');
  assert.equal(e.datos.sociedad, 'Alvemem SRL');
  assert.equal(L.claveComprobante(e.datos), 'E-ALV-FCA-00003-00001234');
  assert.deepEqual(L.LETRAS_EMITIDAS, ['A', 'B']);
  ['Factura', 'Nota de crédito', 'Nota de débito'].forEach((clase) => assert.equal(L.normalizarComprobante(comp({ clase }), 'Emitida', { hoy: HOY }).datos.clase, clase));
  ['Recibo', 'Tique', 'Remito', ''].forEach((clase) => assert.match(L.normalizarComprobante(comp({ clase }), 'Emitida', { hoy: HOY }).error, /tipo de comprobante/, clase));
  ['C', 'M', 'X', ''].forEach((letra) => assert.match(L.normalizarComprobante(comp({ letra }), 'Emitida', { hoy: HOY }).error, /letra/, letra));
  assert.match(L.normalizarComprobante(comp({ sociedad: 'Sociedad Inventada SA' }), 'Emitida', { hoy: HOY }).error, /tres del grupo/);
  assert.match(L.normalizarComprobante(comp({ sociedad: 'Sociedad Inventada SA' }), 'Recibida', { hoy: HOY }).error, /tres del grupo/);
  L.SOCIEDADES.forEach((sociedad) => assert.equal(L.normalizarComprobante(comp({ sociedad }), 'Emitida', { hoy: HOY }).datos.sociedad, sociedad));
  assert.deepEqual(L.CONCEPTOS_EMITIDOS, ['Combustibles', 'GNC', 'Tienda', 'Servicios', 'Otro']);
});

test('letraPara: A para un responsable inscripto, B para el resto', () => {
  assert.equal(L.letraPara('Responsable inscripto'), 'A');
  assert.equal(L.letraPara('IVA Responsable Inscripto'), 'A');
  assert.equal(L.letraPara('responsable inscripto'), 'A');
  ['Consumidor final', 'Monotributo', 'Exento', '', null, undefined].forEach((c) => assert.equal(L.letraPara(c), 'B', String(c)));
});

/* ---------- estación o reparto ---------- */
test('normalizarEstacion: una de las cuatro estaciones, o un reparto entre dos o más que suma el total', () => {
  ['Shell', 'YPF', 'Tolosa', 'Olmos'].forEach((e) => assert.deepEqual(L.normalizarEstacion({ estacion: e }, 1000), { estacion: e }));
  ['Grupo', 'Alvemem', 'shell', 'Shell (DSB)', '', undefined].forEach((e) => assert.match(L.normalizarEstacion({ estacion: e }, 1000).error, /Elegí la estación/, String(e)));
  assert.match(L.normalizarEstacion(null, 1000).error, /Elegí la estación/);
  assert.match(L.normalizarEstacion({}, 1000).error, /Elegí la estación/);
  // un reparto vacío o que no es un mapa no cuenta: manda la estación
  assert.deepEqual(L.normalizarEstacion({ estacion: 'YPF', imputacion: {} }, 1000), { estacion: 'YPF' });
  assert.deepEqual(L.normalizarEstacion({ estacion: 'YPF', imputacion: null }, 1000), { estacion: 'YPF' });
  assert.deepEqual(L.normalizarEstacion({ estacion: 'YPF', imputacion: [{ p: 100, m: 1000 }] }, 1000), { estacion: 'YPF' });
  // reparto válido: queda ordenado (Shell, YPF, Tolosa, Olmos) y con su leyenda
  const ok = L.normalizarEstacion({ estacion: 'lo que sea', imputacion: { olmos: { p: 40, m: 400 }, shell: { p: 60, m: 600 } } }, 1000);
  assert.deepEqual(ok, { estacion: 'Shell 60 % · Olmos 40 %', imputacion: { shell: { p: 60, m: 600 }, olmos: { p: 40, m: 400 } }, imputacion_modo: 'manual' });
  assert.deepEqual(Object.keys(ok.imputacion), ['shell', 'olmos']);
  const cuatro = L.normalizarEstacion({ imputacion: { shell: { p: 25, m: 250 }, ypf: { p: 25, m: 250 }, tolosa: { p: 25, m: 250 }, olmos: { p: 25, m: 250.01 } }, imputacion_modo: 'iguales' }, 1000.01);
  assert.equal(cuatro.estacion, 'Shell 25 % · YPF 25 % · Tolosa 25 % · Olmos 25 %');
  assert.equal(cuatro.imputacion_modo, 'iguales');
  ['iguales', 'litros', 'manual', 'recepciones'].forEach((m) => assert.equal(L.normalizarEstacion({ imputacion: { shell: { p: 50, m: 5 }, ypf: { p: 50, m: 5 } }, imputacion_modo: m }, 10).imputacion_modo, m));
  assert.equal(L.normalizarEstacion({ imputacion: { shell: { p: 50, m: 5 }, ypf: { p: 50, m: 5 } }, imputacion_modo: 'inventado' }, 10).imputacion_modo, 'manual');
  // rechazos
  assert.match(L.normalizarEstacion({ imputacion: { shell: { p: 60, m: 600 }, ypf: { p: 30, m: 400 } } }, 1000).error, /suman 90 %/);
  assert.match(L.normalizarEstacion({ imputacion: { shell: { p: 60, m: 600 }, ypf: { p: 40, m: 300 } } }, 1000).error, /tienen que coincidir/);
  assert.match(L.normalizarEstacion({ imputacion: { shell: { p: 60, m: 600 }, ypf: { p: 40, m: 400 } } }, 2000).error, /tienen que coincidir/, 'el reparto es de otro importe');
  assert.match(L.normalizarEstacion({ imputacion: { shell: { p: 100, m: 1000 } } }, 1000).error, /al menos dos estaciones/);
  assert.match(L.normalizarEstacion({ imputacion: { shell: { p: 50, m: 500 }, grupo: { p: 50, m: 500 } } }, 1000).error, /no existe/);
  assert.match(L.normalizarEstacion({ imputacion: { shell: 50, ypf: { p: 50, m: 500 } } }, 1000).error, /no existe/, 'una parte que no es porcentaje + importe');
  assert.match(L.normalizarEstacion({ imputacion: { shell: { p: 100, m: 1000 }, ypf: { p: 0, m: 0 } } }, 1000).error, /mayor que cero/);
});

test('repartoPara: el mismo reparto para otro importe; sin reparto, la misma estación', () => {
  assert.deepEqual(L.repartoPara({ estacion: 'Tolosa' }, 500), { estacion: 'Tolosa' });
  assert.deepEqual(L.repartoPara({}, 500), { estacion: '' });
  assert.deepEqual(L.repartoPara(null, 500), { estacion: '' });
  const origen = { estacion: 'Shell 60 % · YPF 40 %', imputacion: { shell: { p: 60, m: 600 }, ypf: { p: 40, m: 400 } }, imputacion_modo: 'litros' };
  assert.deepEqual(L.repartoPara(origen, 333.33), { estacion: 'Shell 60 % · YPF 40 %', imputacion: { shell: { p: 60, m: 200 }, ypf: { p: 40, m: 133.33 } }, imputacion_modo: 'litros' });
  const tres = L.repartoPara({ imputacion: { shell: { p: 33.33, m: 1 }, ypf: { p: 33.33, m: 1 }, tolosa: { p: 33.34, m: 1 } } }, 100);
  assert.equal(suma(Object.values(tres.imputacion), (x) => x.m), 100, 'los importes suman el nuevo total');
  assert.equal(tres.imputacion_modo, 'manual');
  // lo que devuelve pasa la validación de un reparto para ese importe
  assert.equal(L.normalizarEstacion(L.repartoPara(origen, 987.65), 987.65).error, undefined);
});

/* ---------- saldos y estados ---------- */
test('pagadoDe, acreditadoDe y saldoDe: total − notas de crédito − pagos', () => {
  assert.equal(L.pagadoDe({ total: 1000, pagado: 300 }), 300);
  assert.equal(L.pagadoDe({ total: 1000, pagado: 0, estado: 'Pagada' }), 0, 'si tiene el campo, el campo manda');
  assert.equal(L.pagadoDe({ total: 1000, estado: 'Pagada' }), 1000, 'lo anterior a la fase 5 se lee por su estado');
  assert.equal(L.pagadoDe({ total: 1000, estado: 'Cobrada' }), 1000);
  assert.equal(L.pagadoDe({ total: 1000, estado: 'Pendiente' }), 0);
  assert.equal(L.pagadoDe({ total: 1000 }), 0);
  assert.equal(L.pagadoDe(null), 0);
  assert.equal(L.acreditadoDe({ acreditado: 250 }), 250);
  assert.equal(L.acreditadoDe({}), 0);
  assert.equal(L.saldoDe({ total: 1000, pagado: 300, acreditado: 200 }), 500);
  assert.equal(L.saldoDe({ total: 1000, pagado: 0, acreditado: 0 }), 1000);
  assert.equal(L.saldoDe({ total: 1000.1, pagado: 0.03, acreditado: 0.02 }), 1000.05, 'a centavos');
  assert.equal(L.saldoDe({ total: 1000, pagado: 1000 }), 0);
  assert.equal(L.saldoDe({ total: 1000, pagado: 800, acreditado: 500 }), 0, 'nunca negativo');
  assert.equal(L.saldoDe({ total: 1000, estado: 'Pendiente' }), 1000, 'anterior a la fase 5, pendiente');
  assert.equal(L.saldoDe({ total: 1000, estado: 'Pagada' }), 0, 'anterior a la fase 5, pagada');
  assert.equal(L.saldoDe({ total: 1000, pagado: 0, estado: 'Anulada' }), 0, 'lo anulado no debe nada');
  assert.equal(L.saldoDe({ clase: 'Nota de crédito', total: 1000, pagado: 0 }), 0, 'una nota de crédito no tiene saldo propio');
  assert.equal(L.saldoDe({ comprobante: 'Nota de crédito A', total: 1000, estado: 'Pendiente' }), 0, 'tampoco una cargada antes de la fase 5');
  assert.equal(L.saldoDe({ clase: 'Nota de débito', total: 150, pagado: 0 }), 150, 'una nota de débito sí se paga');
  assert.equal(L.saldoDe(null), 0);
  assert.equal(L.esAnterior({ total: 1 }), true);
  assert.equal(L.esAnterior({ total: 1, clave: 'R-1' }), false);
  assert.equal(L.esAnterior(null), false);
});

test('notas: se reconocen por la clase o, en lo anterior, por el texto del comprobante', () => {
  assert.equal(L.esCredito({ clase: 'Nota de crédito' }), true);
  assert.equal(L.esCredito({ comprobante: 'Nota de crédito B' }), true);
  assert.equal(L.esCredito({ comprobante: 'nota de credito' }), true);
  assert.equal(L.esCredito({ clase: 'Nota de débito' }), false);
  assert.equal(L.esCredito({ clase: 'Factura' }), false);
  assert.equal(L.esCredito(null), false);
  assert.equal(L.esDebito({ clase: 'Nota de débito' }), true);
  assert.equal(L.esDebito({ comprobante: 'Nota de debito A' }), true);
  assert.equal(L.esDebito({ clase: 'Nota de crédito' }), false);
  assert.equal(L.esNota({ clase: 'Nota de crédito' }), true);
  assert.equal(L.esNota({ clase: 'Nota de débito' }), true);
  assert.equal(L.esNota({ comprobante: 'Nota de Crédito A' }), true);
  assert.equal(L.esNota({ clase: 'Factura', comprobante: 'Factura A' }), false);
  assert.equal(L.esNota({ clase: 'Recibo' }), false);
  assert.equal(L.esNota(null), false);
});

test('estado de un comprobante según sus pagos, sus cobros y sus notas de crédito', () => {
  const rec = (o) => ({ tipo: 'Recibida', clase: 'Factura', total: 1000, pagado: 0, acreditado: 0, ...o });
  const emi = (o) => ({ tipo: 'Emitida', clase: 'Factura', total: 1000, pagado: 0, acreditado: 0, ...o });
  assert.equal(L.estadoComprobante(rec()), 'Pendiente');
  assert.equal(L.estadoComprobante(rec({ pagado: 400 })), 'Pagada en parte');
  assert.equal(L.estadoComprobante(rec({ pagado: 999.99 })), 'Pagada en parte');
  assert.equal(L.estadoComprobante(rec({ pagado: 1000 })), 'Pagada');
  assert.equal(L.estadoComprobante(emi()), 'Pendiente');
  assert.equal(L.estadoComprobante(emi({ pagado: 0.01 })), 'Cobrada en parte');
  assert.equal(L.estadoComprobante(emi({ pagado: 400 })), 'Cobrada en parte');
  assert.equal(L.estadoComprobante(emi({ pagado: 1000 })), 'Cobrada');
  // notas de crédito: una parcial baja el saldo; una por el total, sin pagos, anula el comprobante
  assert.equal(L.estadoComprobante(rec({ acreditado: 300 })), 'Pendiente', 'acreditado en parte y sin pagos, sigue pendiente');
  assert.equal(L.estadoComprobante(rec({ acreditado: 300, pagado: 200 })), 'Pagada en parte');
  assert.equal(L.estadoComprobante(rec({ acreditado: 300, pagado: 700 })), 'Pagada', 'lo que quedaba después de la nota está pago');
  assert.equal(L.estadoComprobante(emi({ acreditado: 300, pagado: 700 })), 'Cobrada');
  assert.equal(L.estadoComprobante(rec({ acreditado: 1000 })), 'Anulada');
  assert.equal(L.estadoComprobante(emi({ acreditado: 1000 })), 'Anulada');
  assert.equal(L.estadoComprobante(rec({ acreditado: 1000, pagado: 100 })), 'Pagada', 'con un pago hecho no se anula: queda saldada');
  // la propia nota de crédito
  assert.equal(L.estadoComprobante({ tipo: 'Recibida', clase: 'Nota de crédito', total: 300 }), 'Aplicada');
  assert.equal(L.estadoComprobante({ tipo: 'Emitida', clase: 'Nota de crédito', total: 300 }), 'Aplicada');
  // lo anulado conserva su estado, tal cual
  assert.equal(L.estadoComprobante(rec({ estado: 'Anulada', pagado: 1000 })), 'Anulada');
  assert.equal(L.estadoComprobante({ clase: 'Nota de crédito', estado: 'Anulada' }), 'Anulada');
  // un comprobante anulado por una nota por el total deja de deber y deja de valer
  const anuladaPorNota = rec({ acreditado: 1000 });
  anuladaPorNota.estado = L.estadoComprobante(anuladaPorNota);
  assert.equal(L.vale(anuladaPorNota), false);
  assert.equal(L.saldoDe(anuladaPorNota), 0);
  // anterior a la fase 5 (sin «pagado»): se lee por su estado
  assert.equal(L.estadoComprobante({ tipo: 'Recibida', total: 1000, estado: 'Pagada' }), 'Pagada');
  assert.equal(L.estadoComprobante({ tipo: 'Emitida', total: 1000, estado: 'Cobrada' }), 'Cobrada');
  assert.equal(L.estadoComprobante({ tipo: 'Recibida', total: 1000, estado: 'Pendiente' }), 'Pendiente');
});

test('estado del gasto que respalda un comprobante', () => {
  assert.equal(L.estadoGastoDe('Pendiente'), 'Pendiente');
  assert.equal(L.estadoGastoDe('Pagada en parte'), 'Pagado en parte');
  assert.equal(L.estadoGastoDe('Pagada'), 'Pagado');
  assert.equal(L.estadoGastoDe('Cobrada en parte'), 'Pagado en parte');
  assert.equal(L.estadoGastoDe('Cobrada'), 'Pagado');
  assert.equal(L.estadoGastoDe('Anulada'), 'Anulado');
  assert.equal(L.estadoGastoDe('Aplicada'), 'Pendiente');
  assert.equal(L.estadoGastoDe(''), 'Pendiente');
  // encadenado con el estado del comprobante
  assert.equal(L.estadoGastoDe(L.estadoComprobante({ tipo: 'Recibida', total: 100, pagado: 40 })), 'Pagado en parte');
  assert.equal(L.estadoGastoDe(L.estadoComprobante({ tipo: 'Recibida', total: 100, pagado: 0, acreditado: 100 })), 'Anulado');
});

test('gasto sin comprobante: lo pagado sale de sus pagos, y de ahí su estado', () => {
  assert.equal(L.pagadoGasto({ importe: 1000, pagos: [{ importe: 300 }, { importe: 200.5 }] }), 500.5);
  assert.equal(L.pagadoGasto({ importe: 1000, pagos: [] }), 0);
  assert.equal(L.pagadoGasto({ importe: 1000, pagos: [], estado: 'Pagado' }), 0, 'con la lista de pagos, manda la lista');
  assert.equal(L.pagadoGasto({ importe: 1000, pagos: [null, { importe: 'x' }, { importe: 10 }] }), 10);
  // anterior a la fase 5: por el estado
  assert.equal(L.pagadoGasto({ importe: 1000, estado: 'Pagado' }), 1000);
  assert.equal(L.pagadoGasto({ importe: 1000, estado: 'Pagado en parte' }), 0);
  assert.equal(L.pagadoGasto({ importe: 1000, estado: 'Pendiente' }), 0);
  assert.equal(L.pagadoGasto({ importe: 1000, estado: 'Programado' }), 0);
  assert.equal(L.pagadoGasto({ importe: 1000 }), 0);
  assert.equal(L.pagadoGasto(null), 0);
  assert.equal(L.estadoGasto({ importe: 1000, pagos: [] }), 'Pendiente');
  assert.equal(L.estadoGasto({ importe: 1000, pagos: [{ importe: 400 }] }), 'Pagado en parte');
  assert.equal(L.estadoGasto({ importe: 1000, pagos: [{ importe: 400 }, { importe: 600 }] }), 'Pagado');
  assert.equal(L.estadoGasto({ importe: 1000, pagos: [{ importe: 1200 }] }), 'Pagado');
  assert.equal(L.estadoGasto({ importe: 1000, estado: 'Pagado' }), 'Pagado');
  assert.equal(L.estadoGasto({ importe: 1000, estado: 'Programado' }), 'Pendiente');
  assert.equal(L.estadoGasto({ importe: 1000, estado: 'Anulado', pagos: [{ importe: 1000 }] }), 'Anulado');
  assert.equal(L.estadoGasto({ importe: 0, pagos: [] }), 'Pendiente');
});

test('estado de un gasto como se muestra: los estados anteriores «Programado» y «Pendiente de gestión» son pendientes', () => {
  assert.deepEqual(L.ESTADOS_GASTO, ['Pendiente', 'Pagado en parte', 'Pagado', 'Anulado']);
  L.ESTADOS_GASTO.forEach((e) => assert.equal(L.estadoGastoVisto({ estado: e }), e));
  assert.equal(L.estadoGastoVisto({ estado: 'Programado' }), 'Pendiente');
  assert.equal(L.estadoGastoVisto({ estado: 'Pendiente de gestión' }), 'Pendiente');
  assert.equal(L.estadoGastoVisto({ estado: 'Vencido' }), 'Pendiente');
  assert.equal(L.estadoGastoVisto({ estado: 'Pagada' }), 'Pagado');
  assert.equal(L.estadoGastoVisto({ estado: 'pagado' }), 'Pagado');
  assert.equal(L.estadoGastoVisto({ estado: 'Anulada' }), 'Anulado');
  assert.equal(L.estadoGastoVisto({ estado: 'anulado por error' }), 'Anulado');
  assert.equal(L.estadoGastoVisto({}), 'Pendiente');
  assert.equal(L.estadoGastoVisto(null), 'Pendiente');
});

/* ---------- gasto y pago: lo que llega del formulario ---------- */
const gasto = (o = {}) => ({ fecha: '2026-12-01', rubro: 'Servicios', concepto: 'Servicio de limpieza', importe: 150000, ...o });

test('gasto: rubro de la lista, concepto, importe mayor que cero y fecha que no sea futura', () => {
  assert.deepEqual(L.normalizarGasto(gasto(), { hoy: HOY }), { datos: { fecha: '2026-12-01', rubro: 'Servicios', concepto: 'Servicio de limpieza', importe: 150000 } });
  assert.deepEqual(L.normalizarGasto(gasto({ importe: '150000.555', vence: '2026-12-20', observaciones: '  pagar   antes  ', concepto: '  Servicio   de limpieza ' }), { hoy: HOY }).datos, { fecha: '2026-12-01', rubro: 'Servicios', concepto: 'Servicio de limpieza', importe: 150000.56, vence: '2026-12-20', observaciones: 'pagar antes' });
  // fecha
  assert.match(L.normalizarGasto(gasto({ fecha: '2026-12-18' }), { hoy: HOY }).error, /no puede ser futura/);
  assert.match(L.normalizarGasto(gasto({ rubro: 'Seguros' }), { hoy: HOY }).error, /nacen de la póliza/); // fase 7: las cuotas de un seguro salen de Administración › Seguros
  assert.equal(L.normalizarGasto(gasto({ fecha: HOY }), { hoy: HOY }).error, undefined);
  assert.equal(L.normalizarGasto(gasto({ fecha: '2026-12-18' })).error, undefined, 'sin «hoy» no se compara (la fecha es la del comprobante, ya revisada)');
  assert.match(L.normalizarGasto(gasto({ fecha: '' }), { hoy: HOY }).error, /Falta la fecha/);
  assert.match(L.normalizarGasto(gasto({ fecha: '2026-13-01' }), { hoy: HOY }).error, /Falta la fecha/);
  assert.match(L.normalizarGasto(gasto({ fecha: '2014-12-31' }), { hoy: HOY }).error, /demasiado antigua/);
  assert.match(L.normalizarGasto(null, { hoy: HOY }).error, /Falta la fecha/);
  // rubro
  assert.match(L.normalizarGasto(gasto({ rubro: '' }), { hoy: HOY }).error, /Elegí el rubro/);
  assert.match(L.normalizarGasto(gasto({ rubro: 'Gastos operativos' }), { hoy: HOY }).error, /Elegí el rubro/, 'una categoría anterior no es un rubro');
  assert.match(L.normalizarGasto(gasto({ rubro: L.FINANCIERO }), { hoy: HOY }).error, /Elegí el rubro/, '«Financiero (histórico)» no se carga');
  // concepto
  assert.match(L.normalizarGasto(gasto({ concepto: 'ab' }), { hoy: HOY }).error, /Falta el concepto/);
  assert.match(L.normalizarGasto(gasto({ concepto: '   ' }), { hoy: HOY }).error, /Falta el concepto/);
  assert.equal(L.normalizarGasto(gasto({ concepto: 'x'.repeat(400) }), { hoy: HOY }).datos.concepto.length, 160);
  // importe
  for (const importe of [0, -5, '0', '', 'mil', L.TOPE + 1]) assert.match(L.normalizarGasto(gasto({ importe }), { hoy: HOY }).error, /mayor que cero/, String(importe));
  for (const importe of [undefined, null, {}, [100], true]) assert.match(L.normalizarGasto(gasto({ importe }), { hoy: HOY }).error, /tiene que ser un número/, String(importe));
  assert.equal(L.normalizarGasto(gasto({ importe: 0.01 }), { hoy: HOY }).datos.importe, 0.01);
  // vencimiento
  assert.match(L.normalizarGasto(gasto({ vence: '20/12/2026' }), { hoy: HOY }).error, /vencimiento/);
});

test('gasto: combustibles, GNC, Tienda y Planes de pago no se cargan a mano; con origen «Compra», sí', () => {
  for (const rubro of ['Combustibles líquidos', 'GNC', 'Tienda']) {
    assert.match(L.normalizarGasto(gasto({ rubro }), { hoy: HOY }).error, /se cargan en Compras y Pagos/, rubro);
    assert.match(L.normalizarGasto(gasto({ rubro }), { hoy: HOY, origen: 'Carga manual' }).error, /se cargan en Compras y Pagos/, rubro);
    assert.deepEqual(L.normalizarGasto(gasto({ rubro }), { hoy: HOY, origen: 'Compra' }).datos, { fecha: '2026-12-01', rubro, concepto: 'Servicio de limpieza', importe: 150000 }, `${rubro} con su compra`);
  }
  assert.match(L.normalizarGasto(gasto({ rubro: 'Planes de pago' }), { hoy: HOY }).error, /Planes de pago/);
  assert.equal(L.normalizarGasto(gasto({ rubro: 'Planes de pago' }), { hoy: HOY, origen: 'Plan de pago' }).error, undefined);
  // los nueve rubros de carga manual entran (el último, con su detalle)
  L.RUBROS_MANUALES.forEach((rubro) => assert.equal(L.normalizarGasto(gasto({ rubro, observaciones: 'Detalle suficiente del gasto' }), { hoy: HOY }).error, undefined, rubro));
  // una compra de lubricantes o de mantenimiento también puede venir de una orden
  assert.equal(L.normalizarGasto(gasto({ rubro: 'Lubricantes e insumos' }), { hoy: HOY, origen: 'Compra' }).error, undefined);
});

test('gasto: «Otros gastos» pide el detalle en Observaciones', () => {
  assert.match(L.normalizarGasto(gasto({ rubro: 'Otros gastos' }), { hoy: HOY }).error, /pide el detalle/);
  assert.match(L.normalizarGasto(gasto({ rubro: 'Otros gastos', observaciones: 'corto' }), { hoy: HOY }).error, /pide el detalle/);
  assert.match(L.normalizarGasto(gasto({ rubro: 'Otros gastos', observaciones: '   123456789   ' }), { hoy: HOY }).error, /pide el detalle/, 'nueve letras, sin contar los espacios');
  assert.equal(L.normalizarGasto(gasto({ rubro: 'Otros gastos', observaciones: '1234567890' }), { hoy: HOY }).datos.observaciones, '1234567890');
  assert.equal(L.MOTIVO_MIN, 10);
  // también cuando viene de una compra (orden de categoría «Otro»)
  assert.match(L.normalizarGasto(gasto({ rubro: 'Otros gastos' }), { hoy: HOY, origen: 'Compra' }).error, /pide el detalle/);
  // los demás rubros no lo piden
  assert.equal(L.normalizarGasto(gasto({ rubro: 'Honorarios' }), { hoy: HOY }).error, undefined);
});

test('pago: fecha, medio de la lista y referencia obligatoria en transferencia, cheque y e-cheq', () => {
  assert.deepEqual(L.normalizarPago({ fecha: '2026-12-10', medio: 'Efectivo' }, { hoy: HOY }), { datos: { fecha: '2026-12-10', medio: 'Efectivo' } });
  assert.deepEqual(L.normalizarPago({ fecha: '2026-12-10', medio: 'Transferencia', referencia: '  OP   12345 ' }, { hoy: HOY }), { datos: { fecha: '2026-12-10', medio: 'Transferencia', referencia: 'OP 12345' } });
  assert.deepEqual(L.MEDIOS_CON_REFERENCIA, ['Transferencia', 'Cheque', 'E-Cheq']);
  for (const medio of ['Transferencia', 'Cheque', 'E-Cheq']) {
    assert.match(L.normalizarPago({ fecha: '2026-12-10', medio }, { hoy: HOY }).error, /hace falta la referencia/, medio);
    assert.match(L.normalizarPago({ fecha: '2026-12-10', medio, referencia: '   ' }, { hoy: HOY }).error, /hace falta la referencia/, medio);
    assert.equal(L.normalizarPago({ fecha: '2026-12-10', medio, referencia: '00012345' }, { hoy: HOY }).datos.referencia, '00012345', medio);
  }
  for (const medio of ['Efectivo', 'Débito automático', 'Tarjeta']) assert.equal(L.normalizarPago({ fecha: '2026-12-10', medio }, { hoy: HOY }).error, undefined, `${medio} no pide referencia`);
  assert.equal(L.normalizarPago({ fecha: '2026-12-10', medio: 'Tarjeta', referencia: 'cupón 99' }, { hoy: HOY }).datos.referencia, 'cupón 99', 'si viene, se guarda');
  assert.equal(L.normalizarPago({ fecha: '2026-12-10', medio: 'Cheque', referencia: 'x'.repeat(90) }, { hoy: HOY }).datos.referencia.length, 60);
  // medio
  assert.match(L.normalizarPago({ fecha: '2026-12-10', medio: '' }, { hoy: HOY }).error, /medio de pago/);
  assert.match(L.normalizarPago({ fecha: '2026-12-10', medio: 'Trueque' }, { hoy: HOY }).error, /medio de pago/);
  // un gasto sin comprobante no se paga con e-cheq (lista de medios más corta)
  assert.match(L.normalizarPago({ fecha: '2026-12-10', medio: 'E-Cheq', referencia: '1' }, { hoy: HOY, medios: L.MEDIOS_GASTO }).error, /medio de pago/);
  assert.equal(L.normalizarPago({ fecha: '2026-12-10', medio: 'Cheque', referencia: '1' }, { hoy: HOY, medios: L.MEDIOS_GASTO }).error, undefined);
  // fecha
  assert.match(L.normalizarPago({ fecha: '2026-12-18', medio: 'Efectivo' }, { hoy: HOY }).error, /no puede ser futura/);
  assert.equal(L.normalizarPago({ fecha: HOY, medio: 'Efectivo' }, { hoy: HOY }).error, undefined);
  assert.match(L.normalizarPago({ medio: 'Efectivo' }, { hoy: HOY }).error, /Falta la fecha del pago/);
  assert.match(L.normalizarPago({ fecha: '10/12/2026', medio: 'Efectivo' }, { hoy: HOY }).error, /Falta la fecha del pago/);
  assert.match(L.normalizarPago(null, { hoy: HOY }).error, /Falta la fecha del pago/);
});

/* ---------- lo B ---------- */
const gastoB = (o = {}) => ({ fecha: '2026-12-05', persona: 'Juan Pérez', concepto: 'Arreglo del portón', rubro: 'Mantenimiento', total: 80000, ...o });

test('gasto B: fecha, a quién se le pagó, concepto, rubro y total', () => {
  assert.deepEqual(L.normalizarGastoB(gastoB(), { hoy: HOY }), { datos: { fecha: '2026-12-05', persona: 'Juan Pérez', concepto: 'Arreglo del portón', rubro: 'Mantenimiento', total: 80000 } });
  assert.deepEqual(L.normalizarGastoB(gastoB({ total: '80000.499', observaciones: ' en   efectivo ', persona: '  Juan   Pérez ' }), { hoy: HOY }).datos, { fecha: '2026-12-05', persona: 'Juan Pérez', concepto: 'Arreglo del portón', rubro: 'Mantenimiento', total: 80000.5, observaciones: 'en efectivo' });
  assert.match(L.normalizarGastoB(gastoB({ fecha: '' }), { hoy: HOY }).error, /Falta la fecha/);
  assert.match(L.normalizarGastoB(gastoB({ fecha: '2026-12-18' }), { hoy: HOY }).error, /no puede ser futura/);
  assert.equal(L.normalizarGastoB(gastoB({ fecha: HOY }), { hoy: HOY }).error, undefined);
  assert.match(L.normalizarGastoB(gastoB({ fecha: '2014-06-01' }), { hoy: HOY }).error, /demasiado antigua/);
  assert.match(L.normalizarGastoB(gastoB({ persona: 'J' }), { hoy: HOY }).error, /a quién se le pagó/);
  assert.match(L.normalizarGastoB(gastoB({ persona: '' }), { hoy: HOY }).error, /a quién se le pagó/);
  assert.match(L.normalizarGastoB(gastoB({ concepto: 'ab' }), { hoy: HOY }).error, /Falta el concepto/);
  assert.match(L.normalizarGastoB(gastoB({ rubro: '' }), { hoy: HOY }).error, /Elegí el rubro/);
  assert.match(L.normalizarGastoB(gastoB({ rubro: 'Compras' }), { hoy: HOY }).error, /Elegí el rubro/);
  assert.match(L.normalizarGastoB(gastoB({ rubro: L.FINANCIERO }), { hoy: HOY }).error, /Elegí el rubro/);
  for (const total of [0, -1, '0', 'mucho', L.TOPE + 1]) assert.match(L.normalizarGastoB(gastoB({ total }), { hoy: HOY }).error, /mayor que cero/, String(total));
  for (const total of [undefined, null, {}, true]) assert.match(L.normalizarGastoB(gastoB({ total }), { hoy: HOY }).error, /tiene que ser un número/, String(total));
  assert.match(L.normalizarGastoB(null, { hoy: HOY }).error, /Falta la fecha/);
  // lo B admite los trece rubros (no pasa por órdenes de compra)
  L.RUBROS.forEach((rubro) => assert.equal(L.normalizarGastoB(gastoB({ rubro }), { hoy: HOY }).datos.rubro, rubro));
});

test('repetidoB: otro registro B con la misma fecha, la misma persona y el mismo importe (avisa, no bloquea)', () => {
  const lista = [
    { id: 'B-1', fecha: '2026-12-05', persona: 'Juan Pérez', total: 80000, estado: 'Registrado' },
    { id: 'B-2', fecha: '2026-12-05', persona: 'María Gómez', total: 80000, estado: 'Registrado' },
    { id: 'B-3', fecha: '2026-12-06', persona: 'Juan Pérez', total: 50000, estado: 'Anulado' },
  ];
  assert.equal(L.repetidoB(lista, gastoB()).id, 'B-1');
  assert.equal(L.repetidoB(lista, gastoB({ persona: 'PEREZ, juan' })).id, 'B-1', 'el nombre sin tildes, en otro orden y en mayúsculas es la misma persona');
  assert.equal(L.repetidoB(lista, gastoB({ total: '80000' })).id, 'B-1');
  assert.equal(L.repetidoB(lista, gastoB({ total: 80000.004 })).id, 'B-1');
  assert.equal(L.repetidoB(lista, gastoB(), 'B-1'), null, 'al corregir un registro no se compara consigo mismo');
  assert.equal(L.repetidoB(lista, gastoB({ total: 80000.01 })), null, 'otro importe');
  assert.equal(L.repetidoB(lista, gastoB({ fecha: '2026-12-04' })), null, 'otro día');
  assert.equal(L.repetidoB(lista, gastoB({ persona: 'Juan Pérez Hijo' })), null, 'otra persona');
  assert.equal(L.repetidoB(lista, gastoB({ fecha: '2026-12-06', total: 50000 })), null, 'el anulado no cuenta');
  assert.equal(L.repetidoB([], gastoB()), null);
  assert.equal(L.repetidoB(null, gastoB()), null);
});

/* ---------- planes de pago ---------- */
test('esBanco: bancos y financieras sí; proveedores comunes y fisco no', () => {
  for (const n of ['Banco Inventado SA', 'banco de la nación', 'Bco. Provincia', 'BBVA', 'Banco Galicia', 'Santander', 'Banco Macro SA', 'ICBC', 'HSBC Bank', 'Supervielle', 'Credicoop Coop. Ltdo.', 'Comafi', 'Itaú', 'Banco Hipotecario', 'Brubank', 'Bapro', 'BNA', 'Financiera Inventada SA', 'Nación Leasing SA', 'Compañía Financiera del Sur']) assert.equal(L.esBanco(n), true, n);
  for (const n of ['Lubricantes del Sur SRL', 'Transportes Ejemplo SA', 'Estudio Contable Inventado', 'ARCA', 'ARBA', 'Municipio de Magdalena', 'Municipalidad de La Plata', 'Seguros Inventados SA', 'Cooperativa Eléctrica', '', null, undefined]) assert.equal(L.esBanco(n), false, String(n));
  // falsos positivos: la palabra tiene que estar entera, no como parte de otra
  for (const n of ['Macrotec SA', 'Macrocentro Mayorista', 'Bancor Repuestos', 'Bancos y Asientos SRL', 'Pianos del Sur', 'Santanderino Hnos.', 'Bindex Sistemas', 'Bicarbonatos SA', 'Embanco SA', 'Galicias Unidas', 'Financieras']) assert.equal(L.esBanco(n), false, n);
});

test('esBanco: un proveedor común que lleva el nombre de un lugar o una palabra de uso corriente no es un banco', () => {
  for (const n of ['Lubricantes Patagonia SRL', 'Transportes Galicia SA', 'Hotel Columbia', 'Casa Piano', 'Macro Limpieza SRL']) assert.equal(L.esBanco(n), false, n);
});

test('planBancario: un plan anterior con un banco como acreedor queda para revisar contra GSala', () => {
  assert.equal(L.planBancario({ banco: 'Banco Inventado' }), true);
  assert.equal(L.planBancario({ banco: 'Cualquier texto' }), true, 'si tiene el campo «banco» cargado, es bancario');
  assert.equal(L.planBancario({ banco: '   ' }), false);
  assert.equal(L.planBancario({ acreedor: 'Banco Inventado SA' }), true);
  assert.equal(L.planBancario({ acreedor: 'Financiera Inventada' }), true);
  assert.equal(L.planBancario({ acreedor: 'Acreedor Inventado', tipo: 'Préstamo bancario' }), true);
  assert.equal(L.planBancario({ tipo: 'prestamo' }), true);
  assert.equal(L.planBancario({ tipo: 'Crédito bancario' }), true);
  assert.equal(L.planBancario({ acreedor: 'ARCA', tipo: 'Plan ARCA' }), false);
  assert.equal(L.planBancario({ acreedor: 'Lubricantes del Sur SRL', tipo: 'Financiación de proveedor' }), false);
  assert.equal(L.planBancario({ acreedor: 'Macrotec SA', tipo: 'Acuerdo de pago' }), false);
  assert.equal(L.planBancario({}), false);
  assert.equal(L.planBancario(null), false);
  L.TIPOS_PLAN.forEach((tipo) => assert.equal(L.planBancario({ acreedor: 'ARBA', tipo }), false, tipo));
});

test('acreedor de un plan: el fisco o un proveedor del maestro; un banco se rechaza', () => {
  assert.deepEqual(L.FISCO, ['ARCA', 'ARBA', 'Municipio']);
  assert.deepEqual(L.normalizarAcreedor({ acreedor_tipo: 'Fisco', organismo: 'ARCA' }), { datos: { acreedor_tipo: 'Fisco', acreedor: 'ARCA', tercero_id: '' } });
  assert.deepEqual(L.normalizarAcreedor({ acreedor_tipo: 'Fisco', organismo: 'ARBA' }), { datos: { acreedor_tipo: 'Fisco', acreedor: 'ARBA', tercero_id: '' } });
  assert.deepEqual(L.normalizarAcreedor({ acreedor_tipo: 'Fisco', organismo: 'Municipio', municipio: 'Magdalena' }), { datos: { acreedor_tipo: 'Fisco', acreedor: 'Municipio de Magdalena', tercero_id: '' } });
  assert.equal(L.normalizarAcreedor({ acreedor_tipo: 'Fisco', organismo: 'Municipio', municipio: 'Municipio de Magdalena' }).datos.acreedor, 'Municipio de Magdalena', 'no repite «Municipio de»');
  assert.match(L.normalizarAcreedor({ acreedor_tipo: 'Fisco', organismo: 'Municipio' }).error, /nombre del municipio/);
  assert.match(L.normalizarAcreedor({ acreedor_tipo: 'Fisco', organismo: 'Municipio', municipio: 'LP' }).error, /nombre del municipio/);
  assert.match(L.normalizarAcreedor({ acreedor_tipo: 'Fisco', organismo: 'Rentas' }).error, /Elegí el organismo/);
  assert.match(L.normalizarAcreedor({ acreedor_tipo: 'Fisco' }).error, /Elegí el organismo/);
  // el proveedor elegido en el maestro
  const prov = { id: 'PRV-7', razon_social: 'Lubricantes del Sur SRL' };
  assert.deepEqual(L.normalizarAcreedor({ acreedor_tipo: 'Proveedor', tercero_id: 'PRV-7' }, prov), { datos: { acreedor_tipo: 'Proveedor', acreedor: 'Lubricantes del Sur SRL', tercero_id: 'PRV-7' } });
  assert.equal(L.normalizarAcreedor({ acreedor_tipo: 'Proveedor' }, { id: 'PRV-8', razon_social: 'Macrotec SA' }).datos.acreedor, 'Macrotec SA', 'un nombre parecido al de un banco no es un banco');
  assert.match(L.normalizarAcreedor({ acreedor_tipo: 'Proveedor', tercero_id: 'PRV-9' }, null).error, /Elegí el proveedor del maestro/);
  assert.match(L.normalizarAcreedor({ acreedor_tipo: 'Proveedor' }).error, /Elegí el proveedor del maestro/);
  // un banco, entre por donde entre, se rechaza con el mismo texto
  const MSJ = `${L.MENSAJE_BANCO}.`;
  assert.equal(L.MENSAJE_BANCO, 'Las deudas con bancos se cargan en GSala Finanzas');
  assert.equal(L.normalizarAcreedor({ acreedor_tipo: 'Proveedor', tercero_id: 'PRV-B' }, { id: 'PRV-B', razon_social: 'Banco Inventado SA' }).error, MSJ);
  assert.equal(L.normalizarAcreedor({ acreedor_tipo: 'Proveedor' }, { id: 'PRV-F', razon_social: 'Financiera Inventada SA' }).error, MSJ);
  assert.equal(L.normalizarAcreedor({ acreedor_tipo: 'Fisco', organismo: 'Municipio', municipio: 'Banco Inventado' }).error, MSJ);
  assert.equal(L.normalizarAcreedor({ acreedor: 'Banco Inventado' }).error, MSJ, 'sin tipo, con el nombre de un banco');
  assert.equal(L.normalizarAcreedor({ acreedor_tipo: 'Banco', banco: 'Banco Inventado' }).error, MSJ);
  // sin tipo y sin banco: falta elegir
  assert.match(L.normalizarAcreedor({ acreedor: 'Acreedor Inventado' }).error, /Elegí quién es el acreedor/);
  assert.match(L.normalizarAcreedor({}).error, /Elegí quién es el acreedor/);
  assert.match(L.normalizarAcreedor(null).error, /Elegí quién es el acreedor/);
});

test('acreedor de un plan: «Municipalidad de …» queda como «Municipio de …», sin repetir', () => {
  assert.equal(L.normalizarAcreedor({ acreedor_tipo: 'Fisco', organismo: 'Municipio', municipio: 'Municipalidad de Magdalena' }).datos.acreedor, 'Municipio de Magdalena');
});

test('cuotas de un plan: mensual (con fin de mes), quincenal y semanal', () => {
  const men = L.cuotasDePlan({ capital: 1200000, cuotas_n: 6, primer_vencimiento: '2026-08-31', frecuencia: 'Mensual' });
  assert.deepEqual(men.map((c) => c.vence), ['2026-08-31', '2026-09-30', '2026-10-31', '2026-11-30', '2026-12-31', '2027-01-31'], 'el 31 pasa al último día de los meses más cortos y vuelve al 31');
  assert.deepEqual(men.map((c) => c.n), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(men[0], { n: 1, vence: '2026-08-31', capital: 200000, interes: 0, importe: 200000, pagado: 0, fecha_pago: '' });
  assert.deepEqual(L.cuotasDePlan({ capital: 300, cuotas_n: 3, primer_vencimiento: '2027-01-30' }).map((c) => c.vence), ['2027-01-30', '2027-02-28', '2027-03-30'], 'sin frecuencia es mensual; febrero termina el 28');
  assert.deepEqual(L.cuotasDePlan({ capital: 300, cuotas_n: 3, primer_vencimiento: '2028-01-31' }).map((c) => c.vence), ['2028-01-31', '2028-02-29', '2028-03-31'], 'año bisiesto');
  assert.deepEqual(L.cuotasDePlan({ capital: 400, cuotas_n: 4, primer_vencimiento: '2026-11-15' }).map((c) => c.vence), ['2026-11-15', '2026-12-15', '2027-01-15', '2027-02-15'], 'cruza el año');
  assert.deepEqual(L.cuotasDePlan({ capital: 400, cuotas_n: 4, primer_vencimiento: '2026-12-20', frecuencia: 'Quincenal' }).map((c) => c.vence), ['2026-12-20', '2027-01-04', '2027-01-19', '2027-02-03'], 'cada 15 días');
  assert.deepEqual(L.cuotasDePlan({ capital: 400, cuotas_n: 4, primer_vencimiento: '2026-12-20', frecuencia: 'Semanal' }).map((c) => c.vence), ['2026-12-20', '2026-12-27', '2027-01-03', '2027-01-10'], 'cada 7 días');
  // cantidad de cuotas: de 1 a 240
  assert.equal(L.cuotasDePlan({ capital: 100, cuotas_n: 0, primer_vencimiento: '2026-12-20' }).length, 1);
  assert.equal(L.cuotasDePlan({ capital: 100, primer_vencimiento: '2026-12-20' }).length, 1);
  assert.equal(L.cuotasDePlan({ capital: 100, cuotas_n: 999, primer_vencimiento: '2026-12-20' }).length, 240);
  assert.equal(L.cuotasDePlan({ capital: 100, cuotas_n: '12', primer_vencimiento: '2026-12-20' }).length, 12);
});

test('cuotas de un plan: capital más intereses en partes iguales, o el importe de cuota indicado', () => {
  const p = L.cuotasDePlan({ capital: 1000000, interes_total: 200000, cuotas_n: 12, primer_vencimiento: '2026-01-10' });
  assert.equal(p.length, 12);
  p.forEach((c) => { assert.equal(c.importe, 100000); assert.equal(c.capital, 83333.33); assert.equal(c.interes, 16666.67); assert.equal(c.pagado, 0); assert.equal(c.fecha_pago, ''); });
  assert.equal(suma(p, (c) => c.importe), 1200000, 'la suma de las cuotas es el capital más los intereses');
  // con el importe de cuota indicado (el que figura en el plan del organismo) manda ese importe
  const fijo = L.cuotasDePlan({ capital: 1000000, interes_total: 200000, importe_cuota: 104500.5, cuotas_n: 12, primer_vencimiento: '2026-01-10' });
  fijo.forEach((c) => assert.equal(c.importe, 104500.5));
  assert.equal(suma(fijo, (c) => c.importe), 1254006);
  // cuando la división no es exacta cada cuota se redondea a centavos (la misma cuenta que hacía la pantalla antes de la fase 5):
  // la suma puede diferir del total en menos de un centavo por cuota
  const tres = L.cuotasDePlan({ capital: 1000, cuotas_n: 3, primer_vencimiento: '2026-01-10' });
  assert.deepEqual(tres.map((c) => c.importe), [333.33, 333.33, 333.33]);
  assert.ok(Math.abs(suma(tres, (c) => c.importe) - 1000) <= 3 * 0.005 + 1e-9);
});

test('plan: nombre, capital, cantidad de cuotas y primer vencimiento', () => {
  const plan = (o = {}) => ({ nombre: 'Plan de facilidades inventado', capital: 1200000, cuotas_n: 12, primer_vencimiento: '2026-12-16', ...o });
  assert.deepEqual(L.normalizarPlan(plan()), { datos: { nombre: 'Plan de facilidades inventado', capital: 1200000, cuotas_n: 12, primer_vencimiento: '2026-12-16', frecuencia: 'Mensual' } });
  assert.deepEqual(L.normalizarPlan(plan({ capital: '1200000.004', cuotas_n: '6', frecuencia: 'Quincenal', interes_total: 50000, tasa: 45.5, importe_cuota: 208333.33, observaciones: ' débito   automático ' })).datos,
    { nombre: 'Plan de facilidades inventado', capital: 1200000, cuotas_n: 6, primer_vencimiento: '2026-12-16', frecuencia: 'Quincenal', interes_total: 50000, tasa: 45.5, importe_cuota: 208333.33, observaciones: 'débito automático' });
  assert.equal(L.normalizarPlan(plan({ frecuencia: 'Semanal' })).datos.frecuencia, 'Semanal');
  assert.equal(L.normalizarPlan(plan({ frecuencia: 'Anual' })).datos.frecuencia, 'Mensual', 'una frecuencia desconocida queda mensual');
  assert.match(L.normalizarPlan(plan({ nombre: 'ab' })).error, /nombre del plan/);
  assert.match(L.normalizarPlan(null).error, /nombre del plan/);
  for (const capital of [0, -1, '', 'mucho', L.TOPE + 1, undefined]) assert.match(L.normalizarPlan(plan({ capital })).error, /capital tiene que ser mayor que cero/, String(capital));
  assert.match(L.normalizarPlan(plan({ interes_total: -1 })).error, /no pueden ser negativos/);
  assert.match(L.normalizarPlan(plan({ tasa: -1 })).error, /no pueden ser negativos/);
  assert.match(L.normalizarPlan(plan({ importe_cuota: -1 })).error, /no pueden ser negativos/);
  for (const cuotas_n of [0, 241, -3, '', 'doce', undefined]) assert.match(L.normalizarPlan(plan({ cuotas_n })).error, /de 1 a 240/, String(cuotas_n));
  assert.equal(L.normalizarPlan(plan({ cuotas_n: 1 })).datos.cuotas_n, 1);
  assert.equal(L.normalizarPlan(plan({ cuotas_n: 240 })).datos.cuotas_n, 240);
  assert.match(L.normalizarPlan(plan({ primer_vencimiento: '' })).error, /primer vencimiento/);
  assert.match(L.normalizarPlan(plan({ primer_vencimiento: '16/12/2026' })).error, /primer vencimiento/);
  // el plan normalizado arma su calendario
  const n = L.normalizarPlan(plan({ cuotas_n: 3, capital: 300000 })).datos;
  assert.deepEqual(L.cuotasDePlan(n).map((c) => [c.vence, c.importe]), [['2026-12-16', 100000], ['2027-01-16', 100000], ['2027-02-16', 100000]]);
  assert.deepEqual(L.TIPOS_PLAN, ['Plan ARCA', 'Plan ARBA', 'Plan municipal', 'Financiación de proveedor', 'Acuerdo de pago']);
});

/* ---------- órdenes de compra y recepciones ---------- */
const ORDEN = () => ({ id: 'OC-1', numero: 'OC-0001', estado: 'Emitida', categoria: 'Combustibles líquidos', tercero_id: 'PRV-1', renglones: [
  { producto: 'Nafta Súper', cantidad: 10000, unidad: 'Litros', precio: 1000 },
  { producto: 'Gasoil Euro', cantidad: 5000, unidad: 'Litros', precio: 1200 },
] });
const rec = (id, estacion, renglones, o = {}) => ({ id, oc_id: 'OC-1', estacion, remito: `R-${id}`, renglones, estado: 'Registrada', ...o });

test('renglones de una orden: producto, cantidad, unidad y precio estimado', () => {
  const ok = L.normalizarRenglones([{ producto: '  Nafta   Súper ', cantidad: '10000.555', unidad: 'Litros', precio: '1000.129' }, { producto: 'GNC', cantidad: 500, unidad: 'm³', precio: 0 }]);
  assert.deepEqual(ok, { renglones: [{ producto: 'Nafta Súper', cantidad: 10000.56, unidad: 'Litros', precio: 1000.13 }, { producto: 'GNC', cantidad: 500, unidad: 'm³', precio: 0 }] });
  assert.deepEqual(L.UNIDADES, ['Litros', 'm³', 'Unidades', 'Kilos', 'Cajas', 'Servicio']);
  L.UNIDADES.forEach((unidad) => assert.equal(L.normalizarRenglones([{ producto: 'Producto', cantidad: 1, unidad, precio: 1 }]).error, undefined, unidad));
  // sin precio (los renglones de una recepción)
  assert.deepEqual(L.normalizarRenglones([{ producto: 'Nafta Súper', cantidad: 10, unidad: 'Litros', precio: -5 }], { conPrecio: false }), { renglones: [{ producto: 'Nafta Súper', cantidad: 10, unidad: 'Litros' }] });
  // rechazos, con el número de renglón
  assert.match(L.normalizarRenglones([]).error, /al menos un renglón/);
  assert.match(L.normalizarRenglones(null).error, /al menos un renglón/);
  assert.match(L.normalizarRenglones('Nafta').error, /al menos un renglón/);
  assert.match(L.normalizarRenglones(Array.from({ length: 31 }, () => ({ producto: 'Producto', cantidad: 1, unidad: 'Unidades', precio: 1 }))).error, /hasta 30 renglones/);
  assert.equal(L.normalizarRenglones(Array.from({ length: 30 }, () => ({ producto: 'Producto', cantidad: 1, unidad: 'Unidades', precio: 1 }))).renglones.length, 30);
  assert.equal(L.MAX_RENGLONES, 30);
  const bueno = { producto: 'Nafta Súper', cantidad: 10, unidad: 'Litros', precio: 1000 };
  assert.match(L.normalizarRenglones([bueno, { ...bueno, producto: 'X' }]).error, /Renglón 2: falta el producto/);
  assert.match(L.normalizarRenglones([null]).error, /Renglón 1: falta el producto/);
  assert.match(L.normalizarRenglones([{ ...bueno, cantidad: 0 }]).error, /Renglón 1: la cantidad/);
  assert.match(L.normalizarRenglones([{ ...bueno, cantidad: -3 }]).error, /Renglón 1: la cantidad/);
  assert.match(L.normalizarRenglones([{ ...bueno, cantidad: 'diez' }]).error, /Renglón 1: la cantidad/);
  assert.match(L.normalizarRenglones([bueno, bueno, { ...bueno, unidad: 'Bidones' }]).error, /Renglón 3: elegí la unidad/);
  assert.match(L.normalizarRenglones([{ ...bueno, unidad: '' }]).error, /elegí la unidad/);
  assert.match(L.normalizarRenglones([{ ...bueno, precio: -1 }]).error, /precio estimado no puede ser negativo/);
});

test('total de una orden y lo recibido de cada renglón', () => {
  assert.equal(L.totalRenglones(ORDEN().renglones), 16000000);
  assert.equal(L.totalRenglones([{ cantidad: 3, precio: 33.335 }, { cantidad: 1.5, precio: 10 }]), 115.01, 'cada renglón se redondea a centavos');
  assert.equal(L.totalRenglones([]), 0);
  assert.equal(L.totalRenglones(null), 0);
  const recs = [
    rec('REC-1', 'Shell', [{ i: 0, cantidad: 6000 }]),
    rec('REC-2', 'YPF', [{ i: 0, cantidad: 3000.5 }, { i: 1, cantidad: 5000 }]),
    rec('REC-3', 'Shell', [{ i: 0, cantidad: 999 }], { estado: 'Anulada' }),
    rec('REC-4', 'Shell', [{ i: 0, cantidad: 777 }], { oc_id: 'OC-2' }),
    rec('REC-5', 'Shell', [{ i: 5, cantidad: 1 }, { i: -1, cantidad: 1 }, { i: '0', cantidad: 1 }]),
  ];
  assert.deepEqual(L.recibidoDe(ORDEN(), recs), [9000.5, 5000], 'no cuentan las anuladas, las de otra orden ni un renglón que no existe');
  assert.deepEqual(L.recibidoDe(ORDEN(), []), [0, 0]);
  assert.deepEqual(L.recibidoDe(ORDEN(), null), [0, 0]);
  assert.deepEqual(L.recibidoDe({ id: 'OC-V', monto: 100 }, recs), [], 'una orden anterior, sin renglones');
});

test('estado de una orden según lo recibido: Emitida → Recibida en parte → Recibida', () => {
  assert.deepEqual(L.ESTADOS_OC, ['Borrador', 'Emitida', 'Recibida en parte', 'Recibida', 'Cerrada', 'Anulada']);
  const o = ORDEN();
  assert.equal(L.estadoOrden(o, []), 'Emitida');
  assert.equal(L.estadoOrden(o, [rec('REC-A', 'Shell', [{ i: 0, cantidad: 999 }], { estado: 'Anulada' })]), 'Emitida', 'una recepción anulada no cuenta');
  assert.equal(L.estadoOrden(o, [rec('REC-O', 'Shell', [{ i: 0, cantidad: 10000 }, { i: 1, cantidad: 5000 }], { oc_id: 'OC-2' })]), 'Emitida', 'ni la de otra orden');
  assert.equal(L.estadoOrden(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 6000 }])]), 'Recibida en parte');
  assert.equal(L.estadoOrden(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 10000 }])]), 'Recibida en parte', 'un renglón completo y el otro sin recibir');
  assert.equal(L.estadoOrden(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 6000 }]), rec('REC-2', 'YPF', [{ i: 0, cantidad: 4000 }, { i: 1, cantidad: 5000 }])]), 'Recibida');
  // tolerancia del 2 %: con el 98 % de cada renglón la orden está recibida
  assert.equal(L.TOLERANCIA_RECEPCION, 0.02);
  assert.equal(L.estadoOrden(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 9800 }, { i: 1, cantidad: 4900 }])]), 'Recibida');
  assert.equal(L.estadoOrden(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 9799 }, { i: 1, cantidad: 4900 }])]), 'Recibida en parte');
  assert.equal(L.estadoOrden(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 12000 }, { i: 1, cantidad: 5000 }])]), 'Recibida', 'de más también está recibida');
  // una orden «Recibida» a la que se le anula una recepción vuelve atrás
  assert.equal(L.estadoOrden({ ...o, estado: 'Recibida' }, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 10000 }, { i: 1, cantidad: 5000 }], { estado: 'Anulada' })]), 'Emitida');
  assert.equal(L.estadoOrden({ ...o, estado: 'Recibida' }, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 10000 }])]), 'Recibida en parte');
  // no toca las que están en borrador, cerradas o anuladas, ni las anteriores a la fase 5
  const completa = [rec('REC-1', 'Shell', [{ i: 0, cantidad: 10000 }, { i: 1, cantidad: 5000 }])];
  for (const estado of ['Borrador', 'Cerrada', 'Anulada']) assert.equal(L.estadoOrden({ ...o, estado }, completa), estado);
  assert.equal(L.estadoOrden({ id: 'OC-1', estado: 'Pendiente de pago', monto: 900000, categoria: 'Combustible' }, completa), 'Pendiente de pago', 'una orden anterior (sin renglones) conserva su estado');
  assert.equal(L.estadoOrden({ id: 'OC-1', estado: 'Pagada', monto: 900000 }, []), 'Pagada');
  assert.equal(L.ordenAnterior({ id: 'OC-1', monto: 1 }), true);
  assert.equal(L.ordenAnterior(o), false);
  assert.equal(L.ordenAnterior(null), false);
  assert.equal(L.estadoOrden(null, []), '');
});

test('diferencia de una recepción contra lo que faltaba recibir: más del 2 % de más pide motivo', () => {
  const o = ORDEN();
  const antes = [rec('REC-1', 'Shell', [{ i: 0, cantidad: 6000 }])];
  // justo lo que faltaba
  const justo = L.diferenciaRecepcion(o, antes, [{ i: 0, cantidad: 4000 }, { i: 1, cantidad: 5000 }]);
  assert.deepEqual(justo.filas, [
    { i: 0, producto: 'Nafta Súper', unidad: 'Litros', pedido: 10000, antes: 6000, recibido: 4000, dif: 0, pct: 0 },
    { i: 1, producto: 'Gasoil Euro', unidad: 'Litros', pedido: 5000, antes: 0, recibido: 5000, dif: 0, pct: 0 },
  ]);
  assert.equal(justo.pideMotivo, false);
  // de más: hasta el 2 % de lo pedido entra sin motivo; pasado el 2 %, lo pide
  const dosPorCiento = L.diferenciaRecepcion(o, antes, [{ i: 0, cantidad: 4200 }]);
  assert.equal(dosPorCiento.filas[0].dif, 200);
  assert.equal(dosPorCiento.filas[0].pct, 0.02);
  assert.equal(dosPorCiento.pideMotivo, false, 'el 2 % justo no pide motivo');
  assert.equal(L.diferenciaRecepcion(o, antes, [{ i: 0, cantidad: 4200.01 }]).pideMotivo, true);
  const demas = L.diferenciaRecepcion(o, antes, [{ i: 0, cantidad: 5000 }]);
  assert.equal(demas.filas[0].dif, 1000);
  assert.equal(demas.filas[0].pct, 0.1);
  assert.equal(demas.pideMotivo, true);
  // de menos no pide motivo: la orden queda «Recibida en parte»
  const menos = L.diferenciaRecepcion(o, antes, [{ i: 0, cantidad: 1000 }]);
  assert.equal(menos.filas[0].dif, -3000);
  assert.equal(menos.pideMotivo, false);
  // alcanza con un renglón pasado para pedirlo
  assert.equal(L.diferenciaRecepcion(o, antes, [{ i: 0, cantidad: 4000 }, { i: 1, cantidad: 5200 }]).pideMotivo, true);
  // primera recepción, sin nada antes
  assert.equal(L.diferenciaRecepcion(o, [], [{ i: 0, cantidad: 10200 }, { i: 1, cantidad: 5100 }]).pideMotivo, false);
  assert.equal(L.diferenciaRecepcion(o, null, [{ i: 0, cantidad: 10201 }]).pideMotivo, true);
  // al corregir una recepción no se cuenta a sí misma; las anuladas y las de otra orden tampoco
  const corrige = L.diferenciaRecepcion(o, antes, [{ i: 0, cantidad: 10000 }], 'REC-1');
  assert.equal(corrige.filas[0].antes, 0);
  assert.equal(corrige.pideMotivo, false);
  assert.equal(L.diferenciaRecepcion(o, [...antes, rec('REC-X', 'Shell', [{ i: 0, cantidad: 4000 }], { estado: 'Anulada' })], [{ i: 0, cantidad: 4000 }]).pideMotivo, false);
});

test('reparto de un comprobante según sus recepciones: dos estaciones reparten por litros; una sola no reparte', () => {
  const o = ORDEN();
  // 6.000 litros en Shell y 4.000 en YPF del mismo producto → 60 % y 40 %
  const dos = L.repartoDeRecepciones(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 6000 }]), rec('REC-2', 'YPF', [{ i: 0, cantidad: 4000 }])], 12100000);
  assert.deepEqual(dos, { estacion: 'Shell 60 % · YPF 40 %', imputacion: { shell: { p: 60, m: 7260000 }, ypf: { p: 40, m: 4840000 } }, imputacion_modo: 'recepciones' });
  assert.equal(L.normalizarEstacion(dos, 12100000).error, undefined, 'el reparto que arma es válido para ese total');
  // el orden de las recepciones no cambia el resultado, y dos recepciones de la misma estación se suman
  const tres = L.repartoDeRecepciones(o, [rec('REC-2', 'Olmos', [{ i: 0, cantidad: 2500 }]), rec('REC-1', 'Tolosa', [{ i: 0, cantidad: 5000 }]), rec('REC-3', 'Olmos', [{ i: 0, cantidad: 2500 }])], 1000);
  assert.deepEqual(tres.imputacion, { tolosa: { p: 50, m: 500 }, olmos: { p: 50, m: 500 } });
  assert.equal(tres.estacion, 'Tolosa 50 % · Olmos 50 %');
  // una sola estación: sin reparto
  assert.deepEqual(L.repartoDeRecepciones(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 6000 }]), rec('REC-2', 'Shell', [{ i: 1, cantidad: 5000 }])], 12100000), { estacion: 'Shell' });
  assert.deepEqual(L.repartoDeRecepciones(o, [rec('REC-1', 'Olmos', [{ i: 0, cantidad: 10000 }])], 500), { estacion: 'Olmos' });
  // productos con distinto precio: pesa lo recibido valorizado al precio de la orden (1.000 × 1.000 contra 1.000 × 1.200)
  const valor = L.repartoDeRecepciones(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 1000 }]), rec('REC-2', 'YPF', [{ i: 1, cantidad: 1000 }])], 2200000);
  assert.deepEqual(valor.imputacion, { shell: { p: 45.45, m: 999900 }, ypf: { p: 54.55, m: 1200100 } });
  assert.equal(suma(Object.values(valor.imputacion), (x) => x.m), 2200000);
  // el redondeo lo absorbe la última estación: los importes siempre suman el total
  const tercios = L.repartoDeRecepciones(o, [rec('R1', 'Shell', [{ i: 0, cantidad: 1 }]), rec('R2', 'YPF', [{ i: 0, cantidad: 1 }]), rec('R3', 'Tolosa', [{ i: 0, cantidad: 1 }])], 100);
  assert.equal(suma(Object.values(tercios.imputacion), (x) => x.m), 100);
  assert.equal(suma(Object.values(tercios.imputacion), (x) => x.p), 100);
  // sin estación reconocible
  assert.match(L.repartoDeRecepciones(o, [rec('REC-1', 'Grupo', [{ i: 0, cantidad: 6000 }])], 100).error, /no tienen estación/);
  assert.match(L.repartoDeRecepciones(o, [], 100).error, /no tienen estación/);
  assert.match(L.repartoDeRecepciones(o, null, 100).error, /no tienen estación/);
});

test('control de tres vías: diferencia de cantidad, de precio y de total; sin diferencias, lista vacía', () => {
  const o = ORDEN(); // 10.000 l de nafta a $ 1.000 y 5.000 l de gasoil a $ 1.200 = $ 16.000.000 sin impuestos
  const todo = [rec('REC-1', 'Shell', [{ i: 0, cantidad: 6000 }]), rec('REC-2', 'YPF', [{ i: 0, cantidad: 4000 }, { i: 1, cantidad: 5000 }])];
  const factura = { neto: 16000000, iva: 3360000, total: 19360000 };
  assert.deepEqual(L.tresVias(o, todo, factura), []);
  // dentro de la tolerancia del 2 % tampoco hay diferencias
  assert.deepEqual(L.tresVias(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 10150 }, { i: 1, cantidad: 4950 }])], { neto: 16090000, iva: 3378900, total: 19468900 }), []);
  // una compra parcial: se factura lo recibido de un solo renglón
  assert.deepEqual(L.tresVias(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 10000 }])], { neto: 10000000, iva: 2100000, total: 12100000 }), []);

  // cantidad: se recibió menos (o más) de lo pedido en un producto
  const cant = L.tresVias(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 9000 }, { i: 1, cantidad: 5000 }])], { neto: 15000000, iva: 3150000, total: 18150000 });
  assert.equal(cant.length, 1);
  assert.equal(cant[0].via, 'cantidad');
  assert.equal(cant[0].importe, -1000000, 'la diferencia valorizada al precio de la orden');
  assert.match(cant[0].texto, /Nafta Súper: se recibieron 9000 Litros y se habían pedido 10000/);
  const cantMas = L.tresVias(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 10000 }, { i: 1, cantidad: 5500 }])], { neto: 16600000, total: 20086000 });
  assert.deepEqual(cantMas.map((d) => [d.via, d.importe]), [['cantidad', 600000]]);

  // precio: lo facturado sin impuestos no coincide con lo recibido al precio estimado
  const precio = L.tresVias(o, todo, { neto: 17000000, iva: 3570000, total: 20570000 });
  assert.equal(precio.length, 1);
  assert.equal(precio[0].via, 'precio');
  assert.equal(precio[0].importe, 1000000);
  assert.match(precio[0].texto, /\$ 16\.000\.000,00.*\$ 17\.000\.000,00 sin impuestos/);
  assert.deepEqual(L.tresVias(o, todo, { neto: 15000000, total: 18150000 }).map((d) => [d.via, d.importe]), [['precio', -1000000]], 'también cuando se factura de menos');
  // lo no gravado y lo exento cuentan como importe sin impuestos
  assert.deepEqual(L.tresVias(o, todo, { neto: 15000000, no_gravado: 600000, exento: 400000, iva: 3150000, total: 19150000 }), []);
  // un comprobante sin desglose (B o C) se compara por su total
  assert.deepEqual(L.tresVias(o, todo, { total: 16000000 }), []);
  assert.deepEqual(L.tresVias(o, todo, { total: 19360000 }).map((d) => d.via), ['precio']);

  // total: el comprobante supera en más de la mitad al total estimado de la orden
  const total = L.tresVias(o, todo, { neto: 16000000, imp_internos: 8000002, total: 24000002 });
  assert.deepEqual(total.map((d) => d.via), ['total']);
  assert.equal(total[0].importe, 8000002);
  assert.deepEqual(L.tresVias(o, todo, { neto: 16000000, imp_internos: 8000000, total: 24000000 }), [], 'hasta una vez y media no se marca');

  // las tres a la vez
  const tres = L.tresVias(o, [rec('REC-1', 'Shell', [{ i: 0, cantidad: 5000 }])], { neto: 20000000, iva: 4200000, total: 24200000 });
  assert.deepEqual(tres.map((d) => d.via), ['cantidad', 'precio', 'total']);
  tres.forEach((d) => { assert.equal(typeof d.texto, 'string'); assert.ok(d.texto.length > 10); assert.equal(typeof d.importe, 'number'); });
});

/* ---------- pagos y cobros aplicados a comprobantes ---------- */
const COMPS = () => [
  { id: 'FAC-1', tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '00003', nro: '00000101', clave: 'k1', tercero: 'Lubricantes del Sur SRL', tercero_id: 'PRV-1', total: 1000, pagado: 200, acreditado: 0, estado: 'Pagada en parte' },
  { id: 'FAC-2', tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '00003', nro: '00000102', clave: 'k2', tercero: 'Lubricantes del Sur SRL', tercero_id: 'PRV-1', total: 500.5, pagado: 0, acreditado: 0, estado: 'Pendiente' },
  { id: 'FAC-3', tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '00001', nro: '00000007', clave: 'k3', tercero: 'Transportes Ejemplo SA', tercero_id: 'PRV-2', total: 900, pagado: 0, estado: 'Pendiente' },
  { id: 'FAC-4', tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '00003', nro: '00000103', clave: 'k4', tercero_id: 'PRV-1', total: 700, pagado: 0, estado: 'Anulada' },
  { id: 'NC-1', tipo: 'Recibida', clase: 'Nota de crédito', letra: 'A', pv: '00003', nro: '00000009', clave: 'k5', tercero_id: 'PRV-1', total: 300, estado: 'Aplicada' },
  { id: 'FAC-5', tipo: 'Emitida', clase: 'Factura', letra: 'A', pv: '00002', nro: '00000050', clave: 'k6', tercero: 'Cliente Inventado SRL', tercero_id: 'CLI-1', total: 2000, pagado: 0, estado: 'Pendiente' },
  { id: 'FAC-6', tipo: 'Emitida', clase: 'Factura', letra: 'B', pv: '00002', nro: '00000051', clave: 'k7', tercero: 'Otro Cliente SA', tercero_id: 'CLI-2', total: 100, pagado: 0, estado: 'Pendiente' },
  { id: 'FAC-V', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-900', tercero: 'Lubricantes del Sur SRL', total: 400, estado: 'Pendiente' },
];

test('aplicaciones de un pago: válidas, redondeadas y con su total', () => {
  const v = L.validarAplicaciones([{ comprobante_id: 'FAC-1', importe: 800 }, { comprobante_id: 'FAC-2', importe: '100.555' }], COMPS(), 'PRV-1', 'Recibida');
  assert.deepEqual(v, { aplicaciones: [{ comprobante_id: 'FAC-1', importe: 800 }, { comprobante_id: 'FAC-2', importe: 100.56 }], total: 900.56 });
  // justo el saldo entra; un comprobante anterior a la fase 5 (sin proveedor vinculado) también
  assert.equal(L.validarAplicaciones([{ comprobante_id: 'FAC-2', importe: 500.5 }], COMPS(), 'PRV-1', 'Recibida').total, 500.5);
  assert.equal(L.validarAplicaciones([{ comprobante_id: 'FAC-V', importe: 400 }], COMPS(), 'PRV-1', 'Recibida').total, 400);
  // cobro de un comprobante emitido
  assert.deepEqual(L.validarAplicaciones([{ comprobante_id: 'FAC-5', importe: 1500 }], COMPS(), 'CLI-1', 'Emitida'), { aplicaciones: [{ comprobante_id: 'FAC-5', importe: 1500 }], total: 1500 });
  // hasta 60 comprobantes
  const muchos = Array.from({ length: 61 }, (_, i) => ({ id: `F-${i}`, tipo: 'Recibida', clase: 'Factura', tercero_id: 'PRV-1', total: 10, pagado: 0 }));
  assert.equal(L.validarAplicaciones(muchos.slice(0, 60).map((c) => ({ comprobante_id: c.id, importe: 10 })), muchos, 'PRV-1', 'Recibida').total, 600);
  assert.match(L.validarAplicaciones(muchos.map((c) => ({ comprobante_id: c.id, importe: 10 })), muchos, 'PRV-1', 'Recibida').error, /hasta 60 comprobantes/);
});

test('aplicaciones de un pago: al menos una, sin repetir, del mismo proveedor, vigente, que no sea nota de crédito, sin pasar el saldo y del tipo que corresponde', () => {
  const val = (apl, tercero = 'PRV-1', tipo = 'Recibida') => L.validarAplicaciones(apl, COMPS(), tercero, tipo).error;
  // al menos uno
  assert.match(val([]), /al menos un comprobante/);
  assert.match(val(null), /al menos un comprobante/);
  assert.match(val({ comprobante_id: 'FAC-1', importe: 1 }), /al menos un comprobante/);
  // repetido
  assert.match(val([{ comprobante_id: 'FAC-1', importe: 100 }, { comprobante_id: 'FAC-1', importe: 100 }]), /una sola vez/);
  assert.match(val([{ importe: 100 }]), /una sola vez/, 'sin código de comprobante');
  assert.match(val([null]), /una sola vez/);
  // de otro proveedor
  assert.match(val([{ comprobante_id: 'FAC-3', importe: 100 }]), /Factura A 00001-00000007 es de otro proveedor/);
  assert.match(val([{ comprobante_id: 'FAC-1', importe: 100 }], 'PRV-2'), /es de otro proveedor/);
  // anulado o inexistente
  assert.match(val([{ comprobante_id: 'FAC-4', importe: 100 }]), /FAC-4 no existe o está anulado/);
  assert.match(val([{ comprobante_id: 'FAC-999', importe: 100 }]), /FAC-999 no existe o está anulado/);
  // nota de crédito
  assert.match(val([{ comprobante_id: 'NC-1', importe: 100 }]), /es una nota de crédito: no se paga/);
  // supera el saldo (FAC-1: total 1.000, pagado 200 → saldo 800)
  assert.match(val([{ comprobante_id: 'FAC-1', importe: 800.01 }]), /El pago de \$ 800,01 supera el saldo de Factura A 00003-00000101, que es \$ 800,00/);
  assert.match(val([{ comprobante_id: 'FAC-2', importe: 100 }, { comprobante_id: 'FAC-1', importe: 5000 }]), /supera el saldo/, 'alcanza con que uno se pase');
  // importe en cero, negativo o que no es número
  for (const importe of [0, -50, '', 'cien', undefined]) assert.match(val([{ comprobante_id: 'FAC-1', importe }]), /Falta el importe que se aplica/, String(importe));
  // tipo equivocado
  assert.match(val([{ comprobante_id: 'FAC-5', importe: 100 }]), /FAC-5 no es un comprobante recibido/);
  assert.match(val([{ comprobante_id: 'FAC-1', importe: 100 }], 'CLI-1', 'Emitida'), /FAC-1 no es un comprobante emitido/);
  // en un cobro los textos hablan de cliente y de cobro
  assert.match(val([{ comprobante_id: 'FAC-6', importe: 100 }], 'CLI-1', 'Emitida'), /es de otro cliente/);
  assert.match(val([{ comprobante_id: 'FAC-5', importe: 2000.5 }], 'CLI-1', 'Emitida'), /El cobro de \$ 2\.000,50 supera el saldo/);
  // con un error no devuelve aplicaciones a medias
  const mal = L.validarAplicaciones([{ comprobante_id: 'FAC-2', importe: 100 }, { comprobante_id: 'FAC-4', importe: 1 }], COMPS(), 'PRV-1', 'Recibida');
  assert.deepEqual(Object.keys(mal), ['error']);
});

test('lo aplicado de un pago, lo que le queda sin aplicar y los pagos anteriores a la fase 5', () => {
  const p = { importe: 1000, aplicaciones: [{ comprobante_id: 'FAC-1', importe: 300.1 }, { comprobante_id: 'FAC-2', importe: 200.2 }, { cuenta_id: 'CTA-1', importe: 100 }], estado: 'Registrado' };
  assert.equal(L.aplicadoDe(p), 600.3);
  assert.equal(L.sinAplicar(p), 399.7);
  assert.equal(L.aplicadoDe({ importe: 1000, aplicaciones: [] }), 0);
  assert.equal(L.sinAplicar({ importe: 1000, aplicaciones: [] }), 1000, 'un anticipo entero');
  assert.equal(L.sinAplicar({ importe: 500, aplicaciones: [{ comprobante_id: 'FAC-1', importe: 500 }] }), 0);
  assert.equal(L.sinAplicar({ importe: 500, aplicaciones: [{ comprobante_id: 'FAC-1', importe: 600 }] }), 0, 'nunca negativo');
  assert.equal(L.sinAplicar({ ...p, estado: 'Anulado' }), 0, 'un pago anulado no deja anticipo');
  assert.equal(L.aplicadoDe({ importe: 800, oc_id: 'OC-1' }), 0);
  assert.equal(L.aplicadoDe(null), 0);
  assert.equal(L.sinAplicar(null), 0);
  assert.equal(L.pagoAnterior({ importe: 800, oc_id: 'OC-1' }), true);
  assert.equal(L.pagoAnterior({ importe: 800, aplicaciones: [] }), false);
  assert.equal(L.pagoAnterior(p), false);
  assert.equal(L.pagoAnterior(null), false);
});

/* ---------- cuenta corriente calculada ---------- */
const fac = (id, tercero_id, tercero, total, o = {}) => ({ id, tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '00003', nro: String(id.replace(/\D/g, '')).padStart(8, '0'), clave: `k-${id}`, tercero, tercero_id, fecha: '2026-11-20', total, pagado: 0, acreditado: 0, estado: 'Pendiente', ...o });
const PROVEEDORES = [
  { id: 'PRV-1', razon_social: 'Lubricantes del Sur SRL' },
  { id: 'PRV-2', razon_social: 'Transportes Ejemplo SA' },
  { id: 'PRV-3', razon_social: 'Servicios Inventados SRL' },
  { id: 'PRV-4', razon_social: 'Gomería Inventada SA' }, // solo tiene un anticipo
  { id: 'PRV-5', razon_social: 'Proveedor Sin Movimientos SA' },
];
const CLIENTES = [
  { id: 'CLI-1', razon_social: 'Cliente Inventado SRL' },
  { id: 'CLI-2', razon_social: 'Flota Ejemplo SA' },
  { id: 'CLI-3', razon_social: 'Cliente Al Día SA' },
];
/** Un mismo juego de datos para las fichas y para Pendientes de pago y de cobro (todo vinculado a su ficha del maestro). */
const DATOS = () => ({
  comprobantes: [
    // PRV-1: vencida, por vencer en la semana (con un pago parcial), a futuro (con una nota de crédito parcial), más lo que no debe
    fac('FAC-101', 'PRV-1', 'Lubricantes del Sur SRL', 1000, { vence: '2026-12-10' }),
    fac('FAC-102', 'PRV-1', 'Lubricantes del Sur SRL', 2000, { vence: '2026-12-20', pagado: 500, estado: 'Pagada en parte' }),
    fac('FAC-103', 'PRV-1', 'Lubricantes del Sur SRL', 3000, { vence: '2027-01-15', acreditado: 1000 }),
    fac('NC-104', 'PRV-1', 'Lubricantes del Sur SRL', 1000, { clase: 'Nota de crédito', aplica_a: 'FAC-103', estado: 'Aplicada' }),
    fac('FAC-105', 'PRV-1', 'Lubricantes del Sur SRL', 9999, { vence: '2026-12-01', estado: 'Anulada' }),
    fac('FAC-106', 'PRV-1', 'Lubricantes del Sur SRL', 4000, { vence: '2026-12-05', pagado: 4000, estado: 'Pagada' }),
    // PRV-2: una que vence hoy y dos anteriores a la fase 5 (sin clave ni «pagado»), una pendiente sin vencimiento y otra pagada
    fac('FAC-201', 'PRV-2', 'Transportes Ejemplo SA', 5000, { vence: HOY }),
    { id: 'FAC-202', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000202', tercero: 'Transportes Ejemplo SA', tercero_id: 'PRV-2', fecha: '2026-11-01', total: 700, estado: 'Pendiente' },
    { id: 'FAC-203', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000203', tercero: 'Transportes Ejemplo SA', tercero_id: 'PRV-2', fecha: '2026-10-01', total: 800, estado: 'Pagada' },
    // PRV-3: a siete días justos y a ocho
    fac('FAC-301', 'PRV-3', 'Servicios Inventados SRL', 100, { vence: '2026-12-24' }),
    fac('FAC-302', 'PRV-3', 'Servicios Inventados SRL', 250.75, { vence: '2026-12-25' }),
    // clientes
    fac('FAC-501', 'CLI-1', 'Cliente Inventado SRL', 10000, { tipo: 'Emitida', vence: '2026-12-01' }),
    fac('FAC-502', 'CLI-1', 'Cliente Inventado SRL', 6000, { tipo: 'Emitida', vence: '2026-12-22', pagado: 1000, estado: 'Cobrada en parte' }),
    fac('FAC-503', 'CLI-1', 'Cliente Inventado SRL', 8000, { tipo: 'Emitida', vence: '2026-12-02', pagado: 8000, estado: 'Cobrada' }),
    fac('FAC-601', 'CLI-2', 'Flota Ejemplo SA', 3000, { tipo: 'Emitida', vence: '2027-02-01', acreditado: 500 }),
    fac('FAC-701', 'CLI-3', 'Cliente Al Día SA', 1500, { tipo: 'Emitida', vence: '2026-12-03', pagado: 1500, contado: true, estado: 'Cobrada' }),
  ],
  cuentas: [
    // cuentas corrientes cargadas a mano antes de la fase 5
    { id: 'CTA-11', tipo: 'Pagar', tercero: 'Lubricantes del Sur SRL', tercero_id: 'PRV-1', comprobante: 'Remito 77', fecha: '2026-11-01', vencimiento: '2026-11-30', monto: 300, estado: 'Pendiente' },
    { id: 'CTA-12', tipo: 'Pagar', tercero: 'Lubricantes del Sur SRL', tercero_id: 'PRV-1', comprobante: 'Remito 78', fecha: '2026-11-01', vencimiento: '2026-11-30', monto: 111, estado: 'Saldado' },
    { id: 'CTA-13', tipo: 'Pagar', tercero: 'Lubricantes del Sur SRL', tercero_id: 'PRV-1', comprobante: 'Remito 79', fecha: '2026-11-01', vencimiento: '2026-11-30', monto: 222, estado: 'Anulado' },
    { id: 'CTA-14', tipo: 'Pagar', tercero: 'Lubricantes del Sur SRL', tercero_id: 'PRV-1', comprobante: 'Factura A 00003-00000101', fecha: '2026-11-20', vencimiento: '2026-12-10', monto: 1000, estado: 'Pendiente' }, // repite FAC-101
    { id: 'CTA-21', tipo: 'Pagar', tercero: 'Transportes Ejemplo SA', tercero_id: 'PRV-2', comprobante: 'Flete noviembre', fecha: '2026-11-28', vencimiento: '2026-12-28', monto: 150, estado: 'Pendiente de gestión' },
    // clientes: una cuenta vieja, un cargo de venta especial sin facturar y otro ya facturado
    { id: 'CTA-51', tipo: 'Cobrar', tercero: 'Cliente Inventado SRL', tercero_id: 'CLI-1', comprobante: 'Vales de octubre', fecha: '2026-10-31', vencimiento: '2026-11-15', monto: 2500, estado: 'Pendiente' },
    { id: 'CTA-VE-1', tipo: 'Cobrar', tercero: 'Flota Ejemplo SA', tercero_id: 'CLI-2', comprobante: 'Venta especial VE-1', fecha: '2026-12-15', vencimiento: '2026-12-15', monto: 140000, origen: 'venta_especial', origen_id: 'VE-1', estado: 'Pendiente' },
    { id: 'CTA-VE-2', tipo: 'Cobrar', tercero: 'Flota Ejemplo SA', tercero_id: 'CLI-2', comprobante: 'Venta especial VE-2', fecha: '2026-12-10', vencimiento: '2026-12-10', monto: 90000, origen: 'venta_especial', origen_id: 'VE-2', estado: 'Facturado', comprobante_id: 'FAC-601' },
  ],
  pagos: [
    { id: 'PAG-1', tercero_id: 'PRV-1', proveedor: 'Lubricantes del Sur SRL', fecha: '2026-12-02', importe: 500, aplicaciones: [{ comprobante_id: 'FAC-102', importe: 500 }], estado: 'Registrado' },
    { id: 'PAG-2', tercero_id: 'PRV-1', proveedor: 'Lubricantes del Sur SRL', fecha: '2026-12-03', importe: 400, aplicaciones: [], estado: 'Registrado' }, // anticipo
    { id: 'PAG-3', tercero_id: 'PRV-1', proveedor: 'Lubricantes del Sur SRL', fecha: '2026-12-04', importe: 999, aplicaciones: [], estado: 'Anulado' },
    { id: 'PAG-4', tercero_id: 'PRV-1', proveedor: 'Lubricantes del Sur SRL', fecha: '2026-10-04', importe: 800, oc_id: 'OC-9', estado: 'Registrado' }, // anterior a la fase 5: no es anticipo
    { id: 'PAG-5', tercero_id: 'PRV-1', proveedor: 'Lubricantes del Sur SRL', fecha: '2026-12-05', importe: 4050, aplicaciones: [{ comprobante_id: 'FAC-106', importe: 4000 }], estado: 'Registrado' }, // sobran 50
    { id: 'PAG-6', tercero_id: 'PRV-4', proveedor: 'Gomería Inventada SA', fecha: '2026-12-06', importe: 250, aplicaciones: [], estado: 'Registrado' },
  ],
  cobros: [
    { id: 'COB-1', tercero_id: 'CLI-1', cliente: 'Cliente Inventado SRL', fecha: '2026-12-02', importe: 1000, aplicaciones: [{ comprobante_id: 'FAC-502', importe: 1000 }], estado: 'Registrado' },
    { id: 'COB-2', tercero_id: 'CLI-1', cliente: 'Cliente Inventado SRL', fecha: '2026-12-03', importe: 1200, aplicaciones: [], estado: 'Registrado' }, // cobro a cuenta
    { id: 'COB-3', tercero_id: 'CLI-3', cliente: 'Cliente Al Día SA', fecha: '2026-12-04', importe: 75.5, aplicaciones: [], estado: 'Registrado' },
    { id: 'COB-4', tercero_id: 'CLI-2', cliente: 'Flota Ejemplo SA', fecha: '2026-12-04', importe: 300, aplicaciones: [], estado: 'Anulado' },
  ],
});

test('pendientes de pago: comprobantes con saldo, cuentas anteriores pendientes y tramos según la fecha de hoy', () => {
  const d = DATOS();
  const p = L.pendientes('Recibida', d, HOY);
  const por = Object.fromEntries(p.map((f) => [f.id, f]));
  assert.deepEqual(p.map((f) => f.id).sort(), ['CTA-11', 'CTA-21', 'FAC-101', 'FAC-102', 'FAC-103', 'FAC-201', 'FAC-202', 'FAC-301', 'FAC-302']);
  // no figuran: la nota de crédito, lo anulado, lo pagado entero, las cuentas saldadas o anuladas ni nada de clientes
  ['NC-104', 'FAC-105', 'FAC-106', 'FAC-203', 'CTA-12', 'CTA-13', 'FAC-501', 'CTA-51', 'CTA-VE-1'].forEach((id) => assert.equal(id in por, false, id));
  // una cuenta que repite una factura cargada (misma numeración y mismo proveedor) no se suma dos veces
  assert.equal('CTA-14' in por, false);
  assert.equal(L.repiteComprobante(d.cuentas.find((x) => x.id === 'CTA-14'), d.comprobantes).id, 'FAC-101');
  assert.equal(L.repiteComprobante(d.cuentas.find((x) => x.id === 'CTA-11'), d.comprobantes), null);
  // saldos: total − notas de crédito − pagos
  assert.equal(por['FAC-101'].saldo, 1000);
  assert.equal(por['FAC-102'].saldo, 1500);
  assert.equal(por['FAC-103'].saldo, 2000);
  assert.equal(por['FAC-202'].saldo, 700);
  assert.equal(por['CTA-11'].saldo, 300);
  assert.equal(por['CTA-21'].saldo, 150);
  assert.equal(suma(p, (f) => f.saldo), 11000.75);
  // tramos: vencido (antes de hoy), siete (de hoy a siete días) y después
  assert.equal(por['FAC-101'].tramo, 'vencido');
  assert.equal(por['CTA-11'].tramo, 'vencido');
  assert.equal(por['FAC-202'].tramo, 'vencido', 'sin vencimiento vale la fecha del comprobante');
  assert.equal(por['FAC-202'].vence, '2026-11-01');
  assert.equal(por['FAC-201'].tramo, 'siete', 'lo que vence hoy todavía no está vencido');
  assert.equal(por['FAC-102'].tramo, 'siete');
  assert.equal(por['FAC-301'].tramo, 'siete', 'a siete días justos');
  assert.equal(por['FAC-302'].tramo, 'despues', 'a ocho días');
  assert.equal(por['FAC-103'].tramo, 'despues');
  assert.equal(por['CTA-21'].tramo, 'despues');
  // los mismos datos mirados otro día cambian de tramo
  const antes = Object.fromEntries(L.pendientes('Recibida', d, '2026-12-09').map((f) => [f.id, f.tramo]));
  assert.equal(antes['FAC-101'], 'siete');
  assert.equal(antes['FAC-201'], 'despues');
  const despues = Object.fromEntries(L.pendientes('Recibida', d, '2027-02-01').map((f) => [f.id, f.tramo]));
  assert.deepEqual([...new Set(Object.values(despues))], ['vencido']);
  // cada renglón dice de dónde sale
  assert.deepEqual({ clave: por['FAC-101'].clave, tercero_id: por['FAC-101'].tercero_id, tercero: por['FAC-101'].tercero, origen: por['FAC-101'].origen, texto: por['FAC-101'].texto, fecha: por['FAC-101'].fecha, vence: por['FAC-101'].vence, total: por['FAC-101'].total },
    { clave: 'id:PRV-1', tercero_id: 'PRV-1', tercero: 'Lubricantes del Sur SRL', origen: 'comprobante', texto: 'Factura A 00003-00000101', fecha: '2026-11-20', vence: '2026-12-10', total: 1000 });
  assert.equal(por['FAC-101'].r, d.comprobantes[0]);
  assert.equal(por['CTA-11'].origen, 'cuenta');
  assert.equal(por['CTA-11'].texto, 'Remito 77');
  assert.equal(por['FAC-202'].texto, 'Factura A 0001-00000202');
  // ordenados por vencimiento
  assert.deepEqual(p.map((f) => f.vence), [...p.map((f) => f.vence)].sort());
  assert.deepEqual(L.pendientes('Recibida', {}, HOY), []);
  assert.deepEqual(L.pendientes('Recibida', undefined, HOY), []);
});

test('pendientes de cobro: comprobantes emitidos con saldo, cuentas anteriores y ventas especiales a cuenta sin facturar', () => {
  const d = DATOS();
  const p = L.pendientes('Emitida', d, HOY);
  const por = Object.fromEntries(p.map((f) => [f.id, f]));
  assert.deepEqual(p.map((f) => f.id).sort(), ['CTA-51', 'CTA-VE-1', 'FAC-501', 'FAC-502', 'FAC-601']);
  assert.equal(por['FAC-501'].saldo, 10000);
  assert.equal(por['FAC-502'].saldo, 5000);
  assert.equal(por['FAC-601'].saldo, 2500);
  assert.equal(por['CTA-VE-1'].saldo, 140000);
  assert.equal(por['CTA-VE-1'].origen, 'venta');
  assert.equal(por['CTA-51'].origen, 'cuenta');
  // la venta especial ya facturada no se cobra dos veces: su importe está en el comprobante
  assert.equal('CTA-VE-2' in por, false);
  assert.equal('FAC-503' in por || 'FAC-701' in por, false, 'lo cobrado entero no figura');
  assert.equal(por['FAC-501'].tramo, 'vencido');
  assert.equal(por['CTA-VE-1'].tramo, 'vencido');
  assert.equal(por['FAC-502'].tramo, 'siete');
  assert.equal(por['FAC-601'].tramo, 'despues');
  assert.equal(p.every((f) => f.clave.startsWith('id:CLI-')), true);
});

test('una cuenta anterior repite una factura solo si es del mismo tercero, del mismo lado y la factura sigue vigente', () => {
  const comps = [fac('FAC-101', 'PRV-1', 'Lubricantes del Sur SRL', 1000), { id: 'FAC-V', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00004321', tercero: 'Gomería Inventada S.A.', total: 50, estado: 'Pendiente' }];
  const cta = (o) => ({ tipo: 'Pagar', tercero: 'Lubricantes del Sur SRL', tercero_id: 'PRV-1', comprobante: 'FC A 00003-00000101', monto: 1000, estado: 'Pendiente', ...o });
  assert.equal(L.repiteComprobante(cta(), comps).id, 'FAC-101');
  assert.equal(L.repiteComprobante(cta({ comprobante: '0003-00000101' }), comps).id, 'FAC-101', 'con menos ceros adelante');
  assert.equal(L.repiteComprobante(cta({ tercero_id: 'PRV-2' }), comps), null, 'otro proveedor');
  assert.equal(L.repiteComprobante(cta({ tipo: 'Cobrar' }), comps), null, 'una cuenta a cobrar no repite una factura recibida');
  assert.equal(L.repiteComprobante(cta({ comprobante: 'FC A 00003-00000102' }), comps), null, 'otro número');
  assert.equal(L.repiteComprobante(cta({ comprobante: 'Remito 77' }), comps), null, 'menos de cuatro números no alcanza para comparar');
  assert.equal(L.repiteComprobante(cta({ comprobante: '' }), comps), null);
  assert.equal(L.repiteComprobante(cta(), [{ ...comps[0], estado: 'Anulada' }]), null, 'una factura anulada no cuenta');
  // sin vincular, por la razón social (sin tildes ni puntos societarios)
  assert.equal(L.repiteComprobante({ tipo: 'Pagar', tercero: 'GOMERIA INVENTADA SA', comprobante: 'Fact. 0001-00004321' }, comps).id, 'FAC-V');
  assert.equal(L.repiteComprobante({ tipo: 'Pagar', tercero: 'Otra Gomería SA', comprobante: 'Fact. 0001-00004321' }, comps), null);
});

test('una cuenta anterior que escribe el número sin los ceros («FC 3-101») también repite la factura 00003-00000101', () => {
  const comps = [fac('FAC-101', 'PRV-1', 'Lubricantes del Sur SRL', 1000)];
  const r = L.repiteComprobante({ tipo: 'Pagar', tercero_id: 'PRV-1', comprobante: 'FC A 3-101', monto: 1000, estado: 'Pendiente' }, comps);
  assert.equal(r && r.id, 'FAC-101');
});

test('porTercero: totales por tramo, los anticipos restan en el neto y el orden es por próximo vencimiento', () => {
  const d = DATOS();
  const g = L.porTercero(L.pendientes('Recibida', d, HOY), { anticipos: d.pagos });
  const por = Object.fromEntries(g.map((o) => [o.tercero_id, o]));
  assert.deepEqual(Object.keys(por).sort(), ['PRV-1', 'PRV-2', 'PRV-3', 'PRV-4']);
  // PRV-1: vencido 1.000 + 300; en siete días 1.500; después 2.000; anticipos 400 + 50 (el anulado y el anterior a la fase 5 no cuentan)
  const { filas, ...p1 } = por['PRV-1'];
  assert.deepEqual(p1, { clave: 'id:PRV-1', tercero_id: 'PRV-1', tercero: 'Lubricantes del Sur SRL', vencido: 1300, siete: 1500, despues: 2000, saldo: 4800, anticipos: 450, n: 4, proximo: '2026-11-30', neto: 4350 });
  assert.deepEqual(filas.map((f) => f.id).sort(), ['CTA-11', 'FAC-101', 'FAC-102', 'FAC-103']);
  assert.deepEqual([por['PRV-2'].vencido, por['PRV-2'].siete, por['PRV-2'].despues, por['PRV-2'].saldo, por['PRV-2'].anticipos, por['PRV-2'].neto, por['PRV-2'].n], [700, 5000, 150, 5850, 0, 5850, 3]);
  assert.deepEqual([por['PRV-3'].vencido, por['PRV-3'].siete, por['PRV-3'].despues, por['PRV-3'].saldo, por['PRV-3'].neto], [0, 100, 250.75, 350.75, 350.75]);
  // un proveedor que solo tiene un anticipo figura con saldo a favor
  assert.deepEqual([por['PRV-4'].saldo, por['PRV-4'].anticipos, por['PRV-4'].neto, por['PRV-4'].n, por['PRV-4'].proximo, por['PRV-4'].tercero], [0, 250, -250, 0, '', 'Gomería Inventada SA']);
  // cada grupo: los tres tramos suman el saldo, y el neto es el saldo menos los anticipos
  g.forEach((o) => { assert.equal(r2(o.vencido + o.siete + o.despues), o.saldo, o.tercero); assert.equal(o.neto, r2(o.saldo - o.anticipos), o.tercero); assert.equal(o.saldo, suma(o.filas, (f) => f.saldo), o.tercero); });
  // el total de los grupos es el total de los pendientes
  assert.equal(suma(g, (o) => o.saldo), suma(L.pendientes('Recibida', d, HOY), (f) => f.saldo));
  // orden: por próximo vencimiento (PRV-2 y PRV-1 tienen algo vencido; el que no tiene pendientes va al final)
  assert.deepEqual(g.map((o) => o.tercero_id), ['PRV-2', 'PRV-1', 'PRV-3', 'PRV-4']);
  assert.deepEqual(g.map((o) => o.proximo), ['2026-11-01', '2026-11-30', '2026-12-24', '']);
  // sin anticipos, el neto es el saldo
  L.porTercero(L.pendientes('Recibida', d, HOY)).forEach((o) => { assert.equal(o.anticipos, 0); assert.equal(o.neto, o.saldo); });
  assert.deepEqual(L.porTercero([]), []);
  assert.deepEqual(L.porTercero(null, { anticipos: null }), []);
  // clientes: los cobros a cuenta restan del mismo modo
  const c = Object.fromEntries(L.porTercero(L.pendientes('Emitida', d, HOY), { anticipos: d.cobros }).map((o) => [o.tercero_id, o]));
  assert.deepEqual([c['CLI-1'].vencido, c['CLI-1'].siete, c['CLI-1'].despues, c['CLI-1'].saldo, c['CLI-1'].anticipos, c['CLI-1'].neto], [12500, 5000, 0, 17500, 1200, 16300]);
  assert.deepEqual([c['CLI-2'].vencido, c['CLI-2'].despues, c['CLI-2'].saldo, c['CLI-2'].anticipos, c['CLI-2'].neto], [140000, 2500, 142500, 0, 142500]);
  assert.deepEqual([c['CLI-3'].saldo, c['CLI-3'].anticipos, c['CLI-3'].neto, c['CLI-3'].tercero], [0, 75.5, -75.5, 'Cliente Al Día SA']);
});

test('ACEPTACIÓN · el saldo de un proveedor es exactamente el mismo en su ficha y en Pendientes de pago', () => {
  const d = DATOS();
  const datos = { comprobantes: d.comprobantes, cuentas: d.cuentas, pagos: d.pagos };
  const grupos = L.porTercero(L.pendientes('Recibida', datos, HOY), { anticipos: d.pagos });
  let conRenglon = 0;
  for (const ficha of PROVEEDORES) {
    const cc = L.cuentaCorriente('Recibida', ficha, datos, HOY);
    const renglon = grupos.find((g) => g.clave === `id:${ficha.id}`);
    if (!renglon) { // no figura en Pendientes de pago: en su ficha no debe nada
      assert.deepEqual([cc.saldo, cc.neto, cc.anticipos, cc.vencido, cc.siete, cc.despues, cc.n], [0, 0, 0, 0, 0, 0, 0], ficha.razon_social);
      assert.deepEqual(cc.pendientes, []);
      continue;
    }
    conRenglon += 1;
    for (const campo of ['saldo', 'neto', 'anticipos', 'vencido', 'siete', 'despues', 'n', 'proximo']) assert.equal(cc[campo], renglon[campo], `${ficha.razon_social} · ${campo}`);
    assert.deepEqual(cc.filas.map((f) => f.id), renglon.filas.map((f) => f.id), ficha.razon_social);
    assert.deepEqual(cc.pendientes.map((f) => [f.id, f.saldo, f.tramo]), renglon.filas.map((f) => [f.id, f.saldo, f.tramo]), `${ficha.razon_social}: los mismos renglones, con el mismo saldo`);
  }
  assert.equal(conRenglon, 4);
  assert.equal(grupos.length, 4, 'en Pendientes de pago no hay ningún renglón que no sea de una ficha');
  // valores esperados, escritos a mano
  const p1 = L.cuentaCorriente('Recibida', PROVEEDORES[0], datos, HOY);
  assert.deepEqual([p1.saldo, p1.anticipos, p1.neto, p1.vencido, p1.siete, p1.despues], [4800, 450, 4350, 1300, 1500, 2000]);
  assert.equal(L.cuentaCorriente('Recibida', PROVEEDORES[1], datos, HOY).saldo, 5850);
  assert.equal(L.cuentaCorriente('Recibida', PROVEEDORES[2], datos, HOY).saldo, 350.75);
  assert.equal(L.cuentaCorriente('Recibida', PROVEEDORES[3], datos, HOY).neto, -250, 'solo un anticipo: saldo a favor');
  // y la suma de todas las fichas es el total de Pendientes de pago
  assert.equal(suma(PROVEEDORES, (f) => L.cuentaCorriente('Recibida', f, datos, HOY).saldo), suma(grupos, (g) => g.saldo));
  assert.equal(suma(PROVEEDORES, (f) => L.cuentaCorriente('Recibida', f, datos, HOY).neto), suma(grupos, (g) => g.neto));
  // lo mismo mirando otro día (los tramos cambian, los saldos no)
  for (const dia of ['2026-11-01', '2026-12-09', '2027-03-01']) {
    const gs = L.porTercero(L.pendientes('Recibida', datos, dia), { anticipos: d.pagos });
    for (const ficha of PROVEEDORES.slice(0, 4)) {
      const cc = L.cuentaCorriente('Recibida', ficha, datos, dia), g = gs.find((x) => x.clave === `id:${ficha.id}`);
      assert.deepEqual([cc.saldo, cc.neto, cc.vencido, cc.siete, cc.despues], [g.saldo, g.neto, g.vencido, g.siete, g.despues], `${ficha.razon_social} al ${dia}`);
    }
  }
});

test('ACEPTACIÓN · el saldo de un cliente es exactamente el mismo en su ficha, en Pendientes de cobro y en el aviso de límite de crédito', () => {
  const d = DATOS();
  const datos = { comprobantes: d.comprobantes, cuentas: d.cuentas, pagos: d.cobros };
  const grupos = L.porTercero(L.pendientes('Emitida', datos, HOY), { anticipos: d.cobros });
  assert.equal(grupos.length, 3);
  for (const ficha of CLIENTES) {
    const cc = L.cuentaCorriente('Emitida', ficha, datos, HOY);
    const renglon = grupos.find((g) => g.clave === `id:${ficha.id}`);
    assert.ok(renglon, ficha.razon_social);
    for (const campo of ['saldo', 'neto', 'anticipos', 'vencido', 'siete', 'despues', 'n', 'proximo']) assert.equal(cc[campo], renglon[campo], `${ficha.razon_social} · ${campo}`);
    assert.deepEqual(cc.pendientes.map((f) => [f.id, f.saldo]), renglon.filas.map((f) => [f.id, f.saldo]), ficha.razon_social);
    assert.equal(L.saldoCliente(ficha, datos, HOY), renglon.neto, `${ficha.razon_social}: saldo para el límite de crédito`);
  }
  assert.equal(L.saldoCliente(CLIENTES[0], datos, HOY), 16300);
  assert.equal(L.saldoCliente(CLIENTES[1], datos, HOY), 142500);
  assert.equal(L.saldoCliente(CLIENTES[2], datos, HOY), -75.5);
  assert.equal(L.saldoCliente({ id: 'CLI-9', razon_social: 'Cliente Nuevo SA' }, datos, HOY), 0);
  assert.equal(suma(CLIENTES, (f) => L.cuentaCorriente('Emitida', f, datos, HOY).saldo), suma(grupos, (g) => g.saldo));
  // los pagos a proveedores y sus comprobantes no se mezclan en la cuenta de un cliente, aunque se pasen todos juntos
  const todo = { comprobantes: d.comprobantes, cuentas: d.cuentas, pagos: [...d.pagos, ...d.cobros] };
  assert.equal(L.saldoCliente(CLIENTES[0], todo, HOY), 16300);
  assert.equal(L.cuentaCorriente('Recibida', PROVEEDORES[0], todo, HOY).neto, 4350);
});

test('cuentaCorriente: comprobantes, cuentas, pagos y totales de la ficha', () => {
  const d = DATOS();
  const datos = { comprobantes: d.comprobantes, cuentas: d.cuentas, pagos: d.pagos };
  const cc = L.cuentaCorriente('Recibida', PROVEEDORES[0], datos, HOY);
  assert.deepEqual(cc.comprobantes.map((c) => c.id), ['FAC-101', 'FAC-102', 'FAC-103', 'NC-104', 'FAC-105', 'FAC-106'], 'todos los suyos, también los anulados y las notas (son sus movimientos)');
  assert.deepEqual(cc.cuentas.map((c) => c.id), ['CTA-11', 'CTA-12', 'CTA-13', 'CTA-14']);
  assert.deepEqual(cc.pagos.map((p) => p.id), ['PAG-1', 'PAG-2', 'PAG-3', 'PAG-4', 'PAG-5']);
  // facturado, acreditado y pagado: de los comprobantes vigentes que no son notas de crédito
  assert.equal(cc.facturado, 10000);
  assert.equal(cc.acreditado, 1000);
  assert.equal(cc.pagado, 4500);
  // lo que deben los comprobantes = facturado − acreditado − pagado (lo demás del saldo son las cuentas anteriores)
  assert.equal(r2(cc.facturado - cc.acreditado - cc.pagado), suma(cc.pendientes.filter((f) => f.origen === 'comprobante'), (f) => f.saldo));
  assert.equal(cc.saldo, r2(cc.facturado - cc.acreditado - cc.pagado + 300));
  // anterior a la fase 5: lo pagado se lee del estado
  const p2 = L.cuentaCorriente('Recibida', PROVEEDORES[1], datos, HOY);
  assert.deepEqual([p2.facturado, p2.pagado, p2.saldo], [6500, 800, 5850]);
  // una ficha sin movimientos
  const vacia = L.cuentaCorriente('Recibida', PROVEEDORES[4], datos, HOY);
  assert.deepEqual([vacia.saldo, vacia.neto, vacia.facturado, vacia.pagado, vacia.comprobantes.length, vacia.pagos.length, vacia.pendientes.length], [0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(L.cuentaCorriente('Recibida', PROVEEDORES[0], {}, HOY).saldo, 0);
  assert.deepEqual(L.cuentaCorriente('Recibida', PROVEEDORES[0], undefined, HOY).neto, 0);
});

test('cuentaCorriente: lo cargado antes de la fase 5 sin vincular se reconoce por la razón social', () => {
  const ficha = { id: 'PRV-4', razon_social: 'Gomería Inventada SA' };
  const datos = {
    comprobantes: [
      { id: 'FAC-V1', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00004321', tercero: 'GOMERIA INVENTADA S.A.', fecha: '2026-11-10', vence: '2026-12-12', total: 600, estado: 'Pendiente' },
      { id: 'FAC-V2', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00004322', tercero: 'Otra Gomería SA', fecha: '2026-11-10', total: 999, estado: 'Pendiente' },
      { id: 'FAC-V3', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00004323', tercero: 'Gomería Inventada SA', tercero_id: 'PRV-OTRO', fecha: '2026-11-10', total: 888, estado: 'Pendiente' }, // mismo nombre, vinculada a otra ficha
    ],
    cuentas: [{ id: 'CTA-V1', tipo: 'Pagar', tercero: 'Gomería Inventada SA', comprobante: 'Arreglo', fecha: '2026-11-15', vencimiento: '2026-12-30', monto: 150, estado: 'Pendiente' }],
    pagos: [],
  };
  const cc = L.cuentaCorriente('Recibida', ficha, datos, HOY);
  assert.deepEqual(cc.pendientes.map((f) => f.id), ['FAC-V1', 'CTA-V1']);
  assert.equal(cc.saldo, 750);
  assert.deepEqual([cc.vencido, cc.despues, cc.neto], [600, 150, 750]);
  // y es el mismo renglón que muestra Pendientes de pago para ese nombre
  const renglon = L.porTercero(L.pendientes('Recibida', datos, HOY)).find((g) => g.clave === `n:${claveNombre(ficha.razon_social)}`);
  assert.equal(renglon.n, 2);
  assert.equal(renglon.saldo, cc.saldo);
  assert.equal(renglon.neto, cc.neto);
  // una ficha sin razón social no se queda con todo lo que no tiene nombre
  const sinNombre = L.cuentaCorriente('Recibida', { id: 'PRV-X', razon_social: '' }, { comprobantes: [{ id: 'F', tipo: 'Recibida', total: 10, estado: 'Pendiente', fecha: '2026-12-01' }] }, HOY);
  assert.equal(sinNombre.saldo, 0);
});

test('ACEPTACIÓN · un proveedor con comprobantes vinculados y deuda anterior sin vincular tiene un solo saldo, el mismo en la ficha y en Pendientes de pago', () => {
  const ficha = { id: 'PRV-1', razon_social: 'Lubricantes del Sur SRL' };
  const datos = {
    comprobantes: [fac('FAC-101', 'PRV-1', 'Lubricantes del Sur SRL', 1000, { vence: '2026-12-30' })],
    cuentas: [{ id: 'CTA-1', tipo: 'Pagar', tercero: 'Lubricantes del Sur S.R.L.', comprobante: 'Remito 77', fecha: '2026-11-01', vencimiento: '2026-11-20', monto: 500, estado: 'Pendiente' }], // anterior a la fase 5, sin vincular
    pagos: [{ id: 'PAG-1', tercero_id: 'PRV-1', proveedor: 'Lubricantes del Sur SRL', importe: 200, aplicaciones: [], estado: 'Registrado' }],
  };
  const cc = L.cuentaCorriente('Recibida', ficha, datos, HOY);
  assert.equal(cc.pendientes.length, 2, 'la ficha lista los dos pendientes');
  assert.equal(cc.saldo, 1500, 'y su saldo tiene que ser la suma de los dos');
  assert.equal(cc.neto, 1300);
  const renglones = L.porTercero(L.pendientes('Recibida', datos, HOY), { anticipos: datos.pagos, fichas: [ficha] });
  assert.equal(renglones.length, 1, 'un solo renglón por proveedor en Pendientes de pago');
  assert.equal(renglones[0].saldo, cc.saldo);
  assert.equal(renglones[0].neto, cc.neto);
});

/* ---------- libro de gastos ---------- */
/**
 * Cálculo anterior a la fase 5 («egresos_todos», src/erp/erp2.js): copiado tal cual, con d3.rollup y d3.sum reemplazados
 * por su equivalente (un Map que suma), para no cargar d3 en las pruebas del servidor.
 */
function egresosTodosAnterior(egr, oc, fac, gf, ge, pagos) {
  const n2 = (v) => Number(v) || 0;
  const vinc = new Set((egr || []).map((r) => r.origen_id).filter(Boolean));
  const a = (egr || []).filter((r) => r.estado !== 'Anulado').map((r) => ({ id: r.id, fecha: r.fecha, concepto: r.concepto, categoria: r.categoria || 'Otros conceptos', beneficiario: r.beneficiario || '', importe: n2(r.importe), estacion: r.estacion || 'Grupo', estado: r.estado, medio: r.medio || '', origen: 'Egresos', ...(r.origen_id ? { vinculo: r.origen_id } : {}) }));
  const pag = (pagos || []).filter((p) => p.estado !== 'Anulado');
  const ocs = (oc || []).filter((r) => !vinc.has(r.id) && !['Anulada'].includes(r.estado));
  const porOC = new Map(); pag.forEach((p) => porOC.set(p.oc_id, (porOC.get(p.oc_id) || 0) + n2(p.importe)));
  const catOC = (r) => (r && r.categoria === 'Mantenimiento' ? 'Mantenimiento' : 'Compras');
  const b = [
    ...ocs.filter((r) => n2(r.monto) - (porOC.get(r.id) || 0) > 0.005).map((r) => ({ id: r.id, fecha: r.fecha_pago || r.fecha, concepto: r.concepto || r.proveedor, categoria: catOC(r), beneficiario: r.proveedor || '', importe: n2(r.monto) - (porOC.get(r.id) || 0), estacion: r.estacion || 'Grupo', estado: 'Pendiente', medio: '', banco: '', origen: 'Compras (saldo de OC)' })),
    ...pag.map((p) => { const o = (oc || []).find((x) => x.id === p.oc_id); return { id: p.id, fecha: p.fecha, concepto: `Pago ${o ? o.numero || o.id : p.oc_id}${o && o.concepto ? ' · ' + o.concepto : ''}`, categoria: catOC(o), beneficiario: o ? o.proveedor : '', importe: n2(p.importe), estacion: o ? o.estacion || 'Grupo' : 'Grupo', estado: 'Pagado', medio: p.medio || '', banco: p.banco || '', origen: 'Pago a proveedores', ...(p.factura_id ? { vinculo: p.factura_id } : {}) }; }),
  ];
  const c = (fac || []).filter((r) => r.tipo === 'Recibida' && !vinc.has(r.id) && !(r.oc_id && (oc || []).some((o) => o.id === r.oc_id)) && !['Anulada'].includes(r.estado)).map((r) => ({ id: r.id, fecha: r.vence || r.fecha, concepto: `${r.comprobante || 'Factura'} ${r.numero || ''}`.trim(), categoria: r.categoria || 'Proveedores', beneficiario: r.tercero || '', importe: n2(r.total), estacion: r.estacion || 'Grupo', estado: r.estado === 'Pagada' ? 'Pagado' : 'Pendiente', medio: '', origen: 'Facturación' }));
  const cat = { energia: 'Servicios', servicios: 'Servicios', honorarios: 'Honorarios', cargas_sociales: 'Sueldos y cargas sociales', iibb_pagado: 'Impuestos', iva: 'Impuestos', ganancias_anticipo: 'Impuestos', tarjeta: 'Gastos bancarios', prestamos: 'Deudas y préstamos', planes_fiscales: 'Impuestos', costo_gnc: 'Compras', alquiler: 'Alquileres', seguros: 'Seguros', otros_excluidos: 'Otros conceptos' };
  const ult = (m) => `${m}-28`;
  const d = (gf || []).map((r, i) => ({ id: `GF-DSB-${i}`, fecha: ult(r.mes), concepto: r.concepto, categoria: cat[r.categoria] || 'Otros conceptos', beneficiario: '', importe: n2(r.monto), estacion: 'Shell', estado: 'Pagado', medio: '', origen: 'Planilla gastos fijos' }));
  const e = (ge || []).map((r, i) => ({ id: `GF-${r.unidad}-${i}`, fecha: ult(r.mes), concepto: r.concepto, categoria: cat[r.categoria] || 'Otros conceptos', beneficiario: '', importe: n2(r.monto), estacion: r.unidad === 'YPF' ? 'YPF' : r.unidad, estado: 'Pagado', medio: '', origen: 'Planilla gastos fijos' }));
  return [...a, ...b, ...c, ...d, ...e].filter((r) => r.fecha);
}

/** Un juego de datos como los que había antes de la fase 5: sin rubro, sin clave, sin renglones y sin aplicaciones. */
function datosAnteriores() {
  const ESTACIONES = ['Shell', 'YPF', 'Tolosa', 'Olmos', 'Grupo', 'Alvemem'];
  const ESTADOS = ['Pagado', 'Pendiente', 'Programado', 'Pendiente de gestión'];
  const MESES = ['2026-09', '2026-10', '2026-11'];
  const MEDIOS = ['Transferencia', 'Efectivo', 'Cheque', ''];
  const egresos = VIEJAS.map((categoria, i) => ({ id: `EGR-${i + 1}`, fecha: `${MESES[i % 3]}-${String(3 + i).padStart(2, '0')}`, concepto: `Gasto inventado ${i + 1}`, categoria, beneficiario: `Beneficiario Inventado ${i % 5}`, importe: 10000 * (i + 1) + i * 0.37, estacion: ESTACIONES[i % ESTACIONES.length], estado: ESTADOS[i % ESTADOS.length], medio: MEDIOS[i % MEDIOS.length] }));
  egresos.push(
    { id: 'EGR-20', fecha: '2026-10-08', concepto: 'Cargado dos veces', categoria: 'Servicios', importe: 55555, estacion: 'Shell', estado: 'Anulado' },
    { id: 'EGR-21', fecha: '2026-10-09', concepto: 'Sin categoría ni estación', importe: 1234.56, estado: 'Pendiente' },
    { id: 'EGR-22', fecha: '2026-11-12', concepto: 'Honorarios repartidos', categoria: 'Honorarios', importe: 200000, estacion: 'Shell 50 % · YPF 50 %', imputacion: { shell: { p: 50, m: 100000 }, ypf: { p: 50, m: 100000 } }, estado: 'Pagado' },
    { id: 'EGR-23', fecha: '2026-11-13', concepto: 'Pago de la orden OC-5', categoria: 'Compras', importe: 60000, estacion: 'Olmos', estado: 'Pagado', origen_id: 'OC-5' },
    { id: 'EGR-24', fecha: '2026-11-14', concepto: 'Pago de la factura FAC-7', categoria: 'Proveedores', importe: 30000, estacion: 'Tolosa', estado: 'Pagado', origen_id: 'FAC-7' },
    { id: 'EGR-25', fecha: '2026-09-30', concepto: 'Importe en texto', categoria: 'Seguros', importe: '45000.5', estacion: 'YPF', estado: 'Pagado' },
  );
  const ordenes = [
    { id: 'OC-1', numero: 'OC-0001', fecha: '2026-10-02', proveedor: 'Proveedor Inventado SA', concepto: 'Nafta', categoria: 'Combustible', monto: 900000, estacion: 'YPF', estado: 'Pendiente de pago' },
    { id: 'OC-2', numero: 'OC-0002', fecha: '2026-10-05', proveedor: 'Taller Inventado SRL', concepto: 'Arreglo del surtidor', categoria: 'Mantenimiento', monto: 50000, estacion: 'Shell', estado: 'Pagada' },
    { id: 'OC-3', numero: 'OC-0003', fecha: '2026-10-20', fecha_pago: '2026-11-15', proveedor: 'Lubricantes del Sur SRL', categoria: 'Lubricantes', monto: 80000, estacion: 'Tolosa', estado: 'Pendiente de pago' },
    { id: 'OC-4', numero: 'OC-0004', fecha: '2026-10-21', proveedor: 'Proveedor Inventado SA', categoria: 'Combustible', monto: 777777, estacion: 'YPF', estado: 'Anulada' },
    { id: 'OC-5', numero: 'OC-0005', fecha: '2026-11-01', proveedor: 'Proveedor Inventado SA', categoria: 'Insumos', monto: 100000, estacion: 'Olmos', estado: 'Pendiente de pago' }, // vinculada al egreso EGR-23
    { id: 'OC-6', numero: 'OC-0006', fecha: '2026-11-03', proveedor: 'Gas Inventado SA', concepto: 'GNC', categoria: 'GNC', monto: 200000, estacion: 'Tolosa 50 % · Olmos 50 %', imputacion: { tolosa: { p: 50, m: 100000 }, olmos: { p: 50, m: 100000 } }, estado: 'Pendiente de pago' },
    { id: 'OC-7', numero: 'OC-0007', proveedor: 'Sin Fecha SA', categoria: 'Otro', monto: 4321, estacion: 'Shell', estado: 'Pendiente de pago' }, // sin fecha: nunca figuró
    { id: 'OC-8', numero: 'OC-0008', fecha: '2026-09-09', proveedor: 'Kiosco Inventado', categoria: 'Tienda', monto: 15000.75, estado: 'Pendiente de pago' }, // sin estación
  ];
  const pagos = [
    { id: 'PP-1', oc_id: 'OC-1', fecha: '2026-10-10', importe: 400000, medio: 'Transferencia', estado: 'Registrado' },
    { id: 'PP-2', oc_id: 'OC-1', fecha: '2026-10-11', importe: 123456, medio: 'Cheque', estado: 'Anulado' },
    { id: 'PP-3', oc_id: 'OC-2', fecha: '2026-11-02', importe: 50000, medio: 'Efectivo', estado: 'Registrado' }, // la cancela entera
    { id: 'PP-4', oc_id: 'OC-5', fecha: '2026-11-20', importe: 40000, medio: 'Transferencia', estado: 'Registrado' },
    { id: 'PP-5', oc_id: 'OC-6', fecha: '2026-11-21', importe: 50000.5, medio: 'Transferencia', estado: 'Registrado' },
    { id: 'PP-6', oc_id: 'OC-99', fecha: '2026-09-15', importe: 7000, medio: 'Efectivo', estado: 'Registrado' }, // de una orden que ya no está
    { id: 'PP-7', oc_id: 'OC-1', fecha: '2026-11-25', importe: 100000, medio: 'Transferencia', estado: 'Registrado' },
  ];
  const facturas = [
    { id: 'FAC-1', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000011', tercero: 'Proveedor Inventado SA', categoria: 'Compras', fecha: '2026-10-30', vence: '2026-11-30', total: 121000, estacion: 'Tolosa', estado: 'Pendiente' },
    { id: 'FAC-2', tipo: 'Recibida', comprobante: 'Factura B', numero: '0002-00000012', tercero: 'Servicios Inventados SRL', categoria: 'Servicios', fecha: '2026-09-12', total: 33000.33, estacion: 'Shell', estado: 'Pagada' },
    { id: 'FAC-3', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000013', tercero: 'Proveedor Inventado SA', categoria: 'Compras', fecha: '2026-10-03', total: 900000, estacion: 'YPF', estado: 'Pendiente', oc_id: 'OC-1' }, // de la orden OC-1: ya está en la orden
    { id: 'FAC-4', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000014', tercero: 'Proveedor Inventado SA', categoria: 'Mantenimiento', fecha: '2026-10-04', total: 44000, estacion: 'Olmos', estado: 'Pendiente', oc_id: 'OC-98' }, // de una orden que ya no está: figura
    { id: 'FAC-5', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000015', tercero: 'Proveedor Inventado SA', categoria: 'Compras', fecha: '2026-10-05', total: 987654, estacion: 'YPF', estado: 'Anulada' },
    { id: 'FAC-6', tipo: 'Emitida', comprobante: 'Factura A', numero: '0005-00000016', tercero: 'Cliente Inventado SRL', categoria: 'Ventas', fecha: '2026-10-06', total: 500000, estacion: 'Shell', estado: 'Cobrada' },
    { id: 'FAC-7', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000017', tercero: 'Proveedor Inventado SA', categoria: 'Proveedores', fecha: '2026-11-07', total: 30000, estacion: 'Tolosa', estado: 'Pagada' }, // vinculada al egreso EGR-24
    { id: 'FAC-8', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000018', tercero: 'Estudio Inventado', categoria: 'Honorarios', fecha: '2026-11-08', total: 60000, estacion: 'Shell 25 % · YPF 25 % · Tolosa 25 % · Olmos 25 %', imputacion: { shell: { p: 25, m: 15000 }, ypf: { p: 25, m: 15000 }, tolosa: { p: 25, m: 15000 }, olmos: { p: 25, m: 15000 } }, estado: 'Pendiente' },
    { id: 'FAC-9', tipo: 'Recibida', numero: '0001-00000019', tercero: 'Sin Categoría SA', fecha: '2026-09-20', total: 2500, estado: 'Pendiente' }, // sin categoría, sin estación y sin tipo de comprobante
    { id: 'FAC-10', tipo: 'Recibida', comprobante: 'Factura C', numero: '0003-00000020', tercero: 'Banco Inventado', categoria: 'Gastos bancarios', fecha: '2026-10-15', total: 8800, estacion: 'Grupo', estado: 'Pagada' },
  ];
  const CATS = ['energia', 'servicios', 'honorarios', 'cargas_sociales', 'iibb_pagado', 'iva', 'ganancias_anticipo', 'tarjeta', 'prestamos', 'planes_fiscales', 'costo_gnc', 'alquiler', 'seguros', 'otros_excluidos'];
  const gastos_fijos = CATS.map((categoria, i) => ({ mes: MESES[i % 3], categoria, concepto: `Renglón ${categoria}`, monto: 1000 * (i + 1) + 0.25 }));
  const gastos_empresas = [
    ...CATS.slice(0, 6).map((categoria, i) => ({ mes: MESES[(i + 1) % 3], unidad: 'YPF', categoria, concepto: `YPF ${categoria}`, monto: 500 * (i + 1) })),
    { mes: '2026-10', unidad: 'Tolosa', categoria: 'alquiler', concepto: 'Alquiler', monto: 350000 },
    { mes: '2026-11', unidad: 'Olmos', categoria: 'costo_gnc', concepto: 'GNC', monto: 800000.5 },
    { mes: '2026-11', unidad: 'Alvemem', categoria: 'renglon_nuevo', concepto: 'Otro', monto: 4200 },
  ];
  return { egresos, ordenes, facturas, pagos, gastos_fijos, gastos_empresas };
}
const mesDe = (f) => String(f).slice(0, 7);
const porEstacionYMes = (filas, importe = (r) => r.importe) => {
  const m = new Map();
  filas.forEach((r) => { const k = `${r.estacion} | ${mesDe(r.fecha)}`; m.set(k, r2((m.get(k) || 0) + importe(r))); });
  return Object.fromEntries([...m.entries()].sort(([a], [b]) => a.localeCompare(b)));
};

test('ACEPTACIÓN · el libro nuevo suma lo mismo que «Todos los egresos» de antes, por estación y por mes', () => {
  const d = datosAnteriores();
  const antes = egresosTodosAnterior(d.egresos, d.ordenes, d.facturas, d.gastos_fijos, d.gastos_empresas, d.pagos);
  const planes = [{ id: 'PLAN-1', nombre: 'Plan inventado', acreedor: 'ARCA', estacion: 'Shell', cuotas: [{ n: 1, vence: '2026-10-16', importe: 5000, pagado: 5000 }, { n: 2, vence: '2026-11-16', importe: 5000, pagado: 0 }] }];
  const libro = L.libroGastos({ ...d, planes });
  const nuevo = libro.filter((r) => r.fuente !== 'plan');
  assert.equal(libro.length - nuevo.length, 2, 'las cuotas del plan son lo único nuevo del libro');
  assert.ok(antes.length > 40, 'el juego de datos es amplio');

  // 1) la misma suma por estación y mes, al centavo
  const esperado = porEstacionYMes(antes);
  assert.deepEqual(porEstacionYMes(nuevo), esperado);
  assert.ok(Object.keys(esperado).length >= 15, 'hay muchas combinaciones de estación y mes');
  ['Shell', 'YPF', 'Tolosa', 'Olmos', 'Grupo', 'Alvemem', 'Shell 50 % · YPF 50 %', 'Tolosa 50 % · Olmos 50 %'].forEach((e) => assert.ok(Object.keys(esperado).some((k) => k.startsWith(`${e} |`)), `el juego de datos tiene gastos de ${e}`));
  // 2) el mismo total general y las mismas operaciones, una por una, con el mismo importe, la misma fecha y la misma estación
  assert.equal(suma(nuevo, (r) => r.importe), suma(antes, (r) => r.importe));
  const firma = (r) => `${r.id} | ${r.fecha} | ${r.estacion} | ${r2(r.importe)}`;
  assert.deepEqual(nuevo.map(firma).sort(), antes.map(firma).sort());
  // 3) lo pagado y lo pendiente también coinciden por estación y mes («Programado» y «Pendiente de gestión» eran pendientes)
  assert.deepEqual(porEstacionYMes(nuevo.filter((r) => r.estado === 'Pagado')), porEstacionYMes(antes.filter((r) => r.estado === 'Pagado')));
  assert.deepEqual([...new Set(nuevo.map((r) => r.estado))].sort(), ['Pagado', 'Pendiente']);
  // 4) todas las filas tienen uno de los trece rubros o «Financiero (histórico)», y los rubros reparten el mismo total
  nuevo.forEach((r) => assert.ok(esRubro(r.rubro), `${r.id}: ${r.rubro}`));
  const porRubro = new Map(); nuevo.forEach((r) => porRubro.set(r.rubro, r2((porRubro.get(r.rubro) || 0) + r.importe)));
  assert.equal(suma([...porRubro.values()], (v) => v), suma(antes, (r) => r.importe));
  // por estación y mes, sumando rubro por rubro (los trece + el financiero) se llega al mismo número
  const porRubros = {};
  [...L.RUBROS, L.FINANCIERO].forEach((rubro) => Object.entries(porEstacionYMes(nuevo.filter((r) => r.rubro === rubro))).forEach(([k, v]) => { porRubros[k] = r2((porRubros[k] || 0) + v); }));
  assert.deepEqual(Object.fromEntries(Object.entries(porRubros).sort(([a], [b]) => a.localeCompare(b))), esperado);
  // 5) lo financiero de antes queda aparte, sin perderse
  const fin = nuevo.filter((r) => r.rubro === L.FINANCIERO);
  assert.deepEqual(fin.map((r) => r.id).sort(), ['EGR-12', 'EGR-13', 'FAC-10', 'GF-DSB-7', 'GF-DSB-8'].sort());
  assert.equal(suma(fin, (r) => r.importe), suma(antes.filter((r) => ['Gastos bancarios', 'Deudas y préstamos'].includes(r.categoria)), (r) => r.importe));
});

test('libro de gastos con datos anteriores: cada operación figura una sola vez, con su rubro, su estado y su origen', () => {
  const d = datosAnteriores();
  const libro = L.libroGastos(d);
  const por = Object.fromEntries(libro.map((r) => [r.id, r]));
  assert.equal(new Set(libro.map((r) => r.id)).size, libro.length, 'ningún código repetido');
  // egresos: rubro por la tabla de conversión, estado como se muestra, lo anulado afuera
  assert.equal('EGR-20' in por, false);
  VIEJAS.forEach((c, i) => assert.equal(por[`EGR-${i + 1}`].rubro, L.CONVERSION[c], c));
  assert.equal(por['EGR-1'].categoria, 'Compras', 'la categoría anterior se conserva');
  assert.deepEqual([por['EGR-1'].estado, por['EGR-2'].estado, por['EGR-3'].estado, por['EGR-4'].estado], ['Pagado', 'Pendiente', 'Pendiente', 'Pendiente']);
  assert.deepEqual([por['EGR-21'].rubro, por['EGR-21'].estacion, por['EGR-21'].origen, por['EGR-21'].fuente], ['Otros gastos', 'Grupo', 'Carga manual', 'egresos']);
  assert.deepEqual(por['EGR-22'].imputacion, { shell: { p: 50, m: 100000 }, ypf: { p: 50, m: 100000 } });
  assert.equal(por['EGR-25'].importe, 45000.5, 'un importe guardado como texto se lee como número');
  // un egreso de categoría genérica vinculado a una orden toma el rubro de la orden
  assert.equal(por['EGR-23'].rubro, 'Lubricantes e insumos');
  assert.equal(por['EGR-23'].origen_id, 'OC-5');
  assert.equal(por['EGR-24'].rubro, 'Otros gastos', 'vinculado a una factura, no a una orden');
  // órdenes anteriores: figura el saldo impago; la paga entera, la anulada, la vinculada a un egreso y la que no tiene fecha, no
  assert.deepEqual([por['OC-1'].importe, por['OC-1'].rubro, por['OC-1'].estado, por['OC-1'].origen, por['OC-1'].fuente, por['OC-1'].fecha], [400000, 'Combustibles líquidos', 'Pendiente', 'Compra', 'orden anterior', '2026-10-02']);
  assert.deepEqual([por['OC-3'].importe, por['OC-3'].fecha, por['OC-3'].rubro], [80000, '2026-11-15', 'Lubricantes e insumos']);
  assert.deepEqual([por['OC-6'].importe, por['OC-6'].rubro], [149999.5, 'GNC']);
  assert.deepEqual(por['OC-6'].imputacion, { tolosa: { p: 50, m: 74999.75 }, olmos: { p: 50, m: 74999.75 } }, 'el saldo se reparte con los mismos porcentajes');
  assert.deepEqual([por['OC-8'].rubro, por['OC-8'].estacion], ['Tienda', 'Grupo']);
  ['OC-2', 'OC-4', 'OC-5', 'OC-7'].forEach((id) => assert.equal(id in por, false, id));
  // pagos de órdenes: cada pago vigente, con el rubro y la estación de su orden
  assert.deepEqual([por['PP-1'].importe, por['PP-1'].rubro, por['PP-1'].estacion, por['PP-1'].estado, por['PP-1'].medio, por['PP-1'].fuente, por['PP-1'].origen_id], [400000, 'Combustibles líquidos', 'YPF', 'Pagado', 'Transferencia', 'pago anterior', 'OC-1']);
  assert.equal(por['PP-1'].concepto, 'Pago OC-0001 · Nafta');
  assert.equal(por['PP-3'].rubro, 'Mantenimiento');
  assert.equal(por['PP-4'].rubro, 'Lubricantes e insumos', 'el pago de una orden vinculada a un egreso sigue figurando');
  assert.deepEqual(por['PP-5'].imputacion, { tolosa: { p: 50, m: 25000.25 }, olmos: { p: 50, m: 25000.25 } });
  assert.deepEqual([por['PP-6'].rubro, por['PP-6'].estacion, por['PP-6'].beneficiario], ['Otros gastos', 'Grupo', '']);
  assert.equal('PP-2' in por, false, 'el pago anulado no figura');
  // saldo de la orden + sus pagos = el monto de la orden (nada se cuenta dos veces)
  assert.equal(r2(por['OC-1'].importe + por['PP-1'].importe + por['PP-7'].importe), 900000);
  assert.equal(r2(por['OC-6'].importe + por['PP-5'].importe), 200000);
  // facturas recibidas sueltas: por su vencimiento; las de una orden, las vinculadas a un egreso, las anuladas y las emitidas, no
  assert.deepEqual([por['FAC-1'].fecha, por['FAC-1'].importe, por['FAC-1'].rubro, por['FAC-1'].estado, por['FAC-1'].fuente, por['FAC-1'].comprobante_id, por['FAC-1'].concepto], ['2026-11-30', 121000, 'Otros gastos', 'Pendiente', 'factura anterior', 'FAC-1', 'Factura A 0001-00000011']);
  assert.deepEqual([por['FAC-2'].fecha, por['FAC-2'].rubro, por['FAC-2'].estado], ['2026-09-12', 'Servicios', 'Pagado']);
  assert.equal(por['FAC-4'].rubro, 'Mantenimiento');
  assert.equal(por['FAC-8'].rubro, 'Honorarios');
  assert.equal(Object.keys(por['FAC-8'].imputacion).length, 4);
  assert.deepEqual([por['FAC-9'].rubro, por['FAC-9'].estacion], ['Otros gastos', 'Grupo']);
  assert.equal(por['FAC-10'].rubro, L.FINANCIERO);
  ['FAC-3', 'FAC-5', 'FAC-6', 'FAC-7'].forEach((id) => assert.equal(id in por, false, id));
  // planillas de gastos fijos: pagadas, el día 28 de su mes, con el rubro de la planilla
  assert.deepEqual([por['GF-DSB-0'].fecha, por['GF-DSB-0'].estacion, por['GF-DSB-0'].rubro, por['GF-DSB-0'].estado, por['GF-DSB-0'].fuente], ['2026-09-28', 'Shell', 'Servicios', 'Pagado', 'planilla']);
  assert.equal(por['GF-DSB-9'].rubro, 'Planes de pago');
  assert.equal(por['GF-DSB-10'].rubro, 'GNC');
  assert.equal(por['GF-DSB-13'].rubro, 'Otros gastos');
  assert.deepEqual([por['GF-YPF-0'].estacion, por['GF-Tolosa-6'].estacion, por['GF-Olmos-7'].rubro, por['GF-Alvemem-8'].estacion, por['GF-Alvemem-8'].rubro], ['YPF', 'Tolosa', 'GNC', 'Alvemem', 'Otros gastos']);
  // sin datos no hay libro
  assert.deepEqual(L.libroGastos(), []);
  assert.deepEqual(L.libroGastos({}), []);
  assert.deepEqual(L.libroGastos({ egresos: null, ordenes: null, facturas: null, pagos: null, planes: null, gastos_fijos: null, gastos_empresas: null }), []);
});

test('libro de gastos de la fase 5: un gasto con comprobante y pago figura una sola vez', () => {
  const orden = { id: 'OC-N1', numero: 'OC-0101', estado: 'Recibida', categoria: 'Combustibles líquidos', tercero_id: 'PRV-1', proveedor: 'Proveedor Inventado SA', fecha: '2026-12-01', estacion: 'Shell', renglones: [{ producto: 'Nafta Súper', cantidad: 10000, unidad: 'Litros', precio: 1000 }] };
  const datos = {
    egresos: [
      // gasto cargado a mano con su comprobante nuevo, pagado
      { id: 'EGR-N1', fecha: '2026-12-02', rubro: 'Servicios', concepto: 'Servicio de limpieza', beneficiario: 'Servicios Inventados SRL', tercero_id: 'PRV-3', importe: 121000, estacion: 'YPF', origen: 'Carga manual', comprobante_id: 'FAC-N1', estado: 'Pagado', medio: 'Transferencia' },
      // la compra: el gasto nace del comprobante de la orden, repartido por recepciones, todavía impago
      { id: 'EGR-N2', fecha: '2026-12-03', rubro: 'Combustibles líquidos', concepto: 'Compra orden OC-0101 · Nafta Súper', beneficiario: 'Proveedor Inventado SA', tercero_id: 'PRV-1', importe: 12100000, estacion: 'Shell 60 % · YPF 40 %', imputacion: { shell: { p: 60, m: 7260000 }, ypf: { p: 40, m: 4840000 } }, imputacion_modo: 'recepciones', origen: 'Compra', origen_id: 'OC-N1', comprobante_id: 'FAC-N2', estado: 'Pagado en parte' },
      // gasto sin comprobante, pagado en el mismo gasto
      { id: 'EGR-N3', fecha: '2026-12-04', rubro: 'Haberes', concepto: 'Adelanto de sueldo', beneficiario: 'Personal', importe: 50000, estacion: 'Tolosa', origen: 'Carga manual', sin_comprobante: true, motivo_sin_comprobante: 'Adelanto en efectivo', pagos: [{ fecha: '2026-12-04', medio: 'Efectivo', importe: 50000 }], estado: 'Pagado', medio: 'Efectivo' },
      // dos gastos que respaldan el mismo comprobante (uno por estación)
      { id: 'EGR-N4', fecha: '2026-12-05', rubro: 'Seguros', concepto: 'Póliza Tolosa', importe: 60000, estacion: 'Tolosa', origen: 'Póliza', comprobante_id: 'FAC-N3', estado: 'Pendiente' },
      { id: 'EGR-N5', fecha: '2026-12-05', rubro: 'Seguros', concepto: 'Póliza Olmos', importe: 40000, estacion: 'Olmos', origen: 'Póliza', comprobante_id: 'FAC-N3', estado: 'Pendiente' },
      // gasto nuevo que se suma a un comprobante cargado antes de la fase 5
      { id: 'EGR-N6', fecha: '2026-11-10', rubro: 'Mantenimiento', concepto: 'Arreglo del techo', importe: 70000, estacion: 'Olmos', origen: 'Carga manual', comprobante_id: 'FAC-V1', estado: 'Pendiente' },
      // anulado junto con su comprobante
      { id: 'EGR-N7', fecha: '2026-12-06', rubro: 'Honorarios', concepto: 'Cargado por error', importe: 99999, estacion: 'Shell', origen: 'Carga manual', comprobante_id: 'FAC-N4', estado: 'Anulado' },
    ],
    facturas: [
      { id: 'FAC-N1', tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '00002', nro: '00000500', clave: 'R-30000000001-FCA-00002-00000500', tercero: 'Servicios Inventados SRL', tercero_id: 'PRV-3', fecha: '2026-12-02', total: 121000, pagado: 121000, acreditado: 0, rubro: 'Servicios', estacion: 'YPF', estado: 'Pagada' },
      { id: 'FAC-N2', tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '00009', nro: '00007777', clave: 'R-30000000002-FCA-00009-00007777', tercero: 'Proveedor Inventado SA', tercero_id: 'PRV-1', fecha: '2026-12-03', total: 12100000, pagado: 2100000, acreditado: 0, rubro: 'Combustibles líquidos', oc_id: 'OC-N1', recepciones: ['REC-1', 'REC-2'], estacion: 'Shell 60 % · YPF 40 %', estado: 'Pagada en parte' },
      { id: 'FAC-N3', tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '00001', nro: '00000033', clave: 'R-30000000003-FCA-00001-00000033', tercero: 'Seguros Inventados SA', fecha: '2026-12-05', total: 100000, pagado: 0, acreditado: 0, estacion: 'Tolosa 60 % · Olmos 40 %', estado: 'Pendiente' },
      { id: 'FAC-N4', tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '00001', nro: '00000034', clave: 'R-30000000004-FCA-00001-00000034', tercero: 'Estudio Inventado', fecha: '2026-12-06', total: 99999, pagado: 0, estado: 'Anulada' },
      // nota de crédito nueva: resta en el gasto de su comprobante, no es una fila del libro
      { id: 'NC-N5', tipo: 'Recibida', clase: 'Nota de crédito', letra: 'A', pv: '00001', nro: '00000002', clave: 'R-30000000003-NCA-00001-00000002', tercero: 'Seguros Inventados SA', fecha: '2026-12-07', total: 5000, aplica_a: 'FAC-N3', estado: 'Aplicada' },
      // comprobante anterior a la fase 5 al que se le sumó un gasto nuevo
      { id: 'FAC-V1', tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000900', tercero: 'Techos Inventados SRL', categoria: 'Mantenimiento', fecha: '2026-11-10', total: 70000, estacion: 'Olmos', estado: 'Pendiente' },
      // comprobante emitido: nunca es un gasto
      { id: 'FAC-N6', tipo: 'Emitida', clase: 'Factura', letra: 'A', pv: '00005', nro: '00000001', clave: 'E-DSB-FCA-00005-00000001', tercero: 'Cliente Inventado SRL', fecha: '2026-12-08', total: 300000, pagado: 0, estacion: 'Shell', estado: 'Pendiente' },
    ],
    pagos: [
      { id: 'PAG-N1', tercero_id: 'PRV-3', proveedor: 'Servicios Inventados SRL', fecha: '2026-12-02', importe: 121000, medio: 'Transferencia', referencia: 'OP 1', aplicaciones: [{ comprobante_id: 'FAC-N1', importe: 121000 }], estado: 'Registrado' },
      { id: 'PAG-N2', tercero_id: 'PRV-1', proveedor: 'Proveedor Inventado SA', fecha: '2026-12-10', importe: 2500000, medio: 'Transferencia', referencia: 'OP 2', aplicaciones: [{ comprobante_id: 'FAC-N2', importe: 2100000 }], estado: 'Registrado' }, // con un anticipo de 400.000
    ],
    ordenes: [orden],
  };
  const libro = L.libroGastos(datos);
  assert.deepEqual(libro.map((r) => r.id), ['EGR-N1', 'EGR-N2', 'EGR-N3', 'EGR-N4', 'EGR-N5', 'EGR-N6'], 'una fila por gasto: ni los comprobantes, ni los pagos, ni la orden agregan filas');
  assert.equal(libro.every((r) => r.fuente === 'egresos'), true);
  assert.equal(suma(libro, (r) => r.importe), 12441000, 'el total es el de los gastos: pagar no suma otra vez');
  const por = Object.fromEntries(libro.map((r) => [r.id, r]));
  assert.deepEqual(por['EGR-N1'], { id: 'EGR-N1', fecha: '2026-12-02', concepto: 'Servicio de limpieza', rubro: 'Servicios', categoria: '', beneficiario: 'Servicios Inventados SRL', importe: 121000, estacion: 'YPF', estado: 'Pagado', medio: 'Transferencia', origen: 'Carga manual', comprobante_id: 'FAC-N1', fuente: 'egresos' });
  assert.deepEqual([por['EGR-N2'].rubro, por['EGR-N2'].origen, por['EGR-N2'].origen_id, por['EGR-N2'].comprobante_id, por['EGR-N2'].estado], ['Combustibles líquidos', 'Compra', 'OC-N1', 'FAC-N2', 'Pagado en parte']);
  assert.deepEqual(por['EGR-N2'].imputacion, { shell: { p: 60, m: 7260000 }, ypf: { p: 40, m: 4840000 } });
  assert.deepEqual([por['EGR-N3'].rubro, por['EGR-N3'].estado, por['EGR-N3'].medio], ['Haberes', 'Pagado', 'Efectivo']);
  assert.equal(por['EGR-N4'].origen, 'Póliza');
  assert.equal(r2(por['EGR-N4'].importe + por['EGR-N5'].importe), 100000, 'los dos gastos de un mismo comprobante suman su total');
  // el pago de una orden nueva con anticipo no aparece como «pago anterior», ni la orden como «orden anterior»
  assert.equal(libro.some((r) => ['pago anterior', 'orden anterior', 'factura anterior'].includes(r.fuente)), false);
  // sin el gasto nuevo, el comprobante anterior FAC-V1 volvería a figurar por su cuenta (una vez, no dos)
  const sinGasto = L.libroGastos({ ...datos, egresos: datos.egresos.filter((r) => r.id !== 'EGR-N6') });
  assert.deepEqual(sinGasto.filter((r) => /V1|N6/.test(r.id)).map((r) => [r.id, r.fuente, r.importe]), [['FAC-V1', 'factura anterior', 70000]]);
  // si el gasto nuevo se anula, el comprobante anterior también vuelve a figurar por su cuenta
  const anulado = L.libroGastos({ ...datos, egresos: datos.egresos.map((r) => (r.id === 'EGR-N6' ? { ...r, estado: 'Anulado' } : r)) });
  assert.deepEqual(anulado.filter((r) => /V1|N6/.test(r.id)).map((r) => r.id), ['FAC-V1']);
});

test('libro de gastos: las cuotas de un plan propio figuran con rubro «Planes de pago»; las de un plan bancario, no', () => {
  const cuotas = [
    { n: 1, vence: '2026-10-16', capital: 90000, interes: 10000, importe: 100000, pagado: 100000, fecha_pago: '2026-10-16', medio: 'Débito automático' },
    { n: 2, vence: '2026-11-16', capital: 90000, interes: 10000, importe: 100000, pagado: 40000, fecha_pago: '2026-11-20' },
    { n: 3, vence: '2026-12-16', capital: 90000, interes: 10000, importe: 100000, pagado: 0, fecha_pago: '' },
    { n: 4, vence: '', importe: 100000, pagado: 0 }, // sin vencimiento: no es una fila
    { n: 5, vence: '2027-02-16', importe: 0, pagado: 0 }, // sin importe: tampoco
    null,
  ];
  const planes = [
    { id: 'PLAN-1', nombre: 'Plan de facilidades inventado', tipo: 'Plan ARCA', acreedor_tipo: 'Fisco', acreedor: 'ARCA', estacion: 'Shell', cuotas },
    { id: 'PLAN-2', nombre: 'Financiación de lubricantes', tipo: 'Financiación de proveedor', acreedor_tipo: 'Proveedor', acreedor: 'Lubricantes del Sur SRL', tercero_id: 'PRV-1', estacion: 'Tolosa 50 % · Olmos 50 %', imputacion: { tolosa: { p: 50, m: 150000 }, olmos: { p: 50, m: 150000 } }, cuotas: [{ n: 1, vence: '2026-12-10', importe: 150000.5, pagado: 0 }] },
    { id: 'PLAN-3', nombre: 'Préstamo inventado', tipo: 'Préstamo bancario', banco: 'Banco Inventado', estacion: 'YPF', cuotas: [{ n: 1, vence: '2026-12-10', importe: 999999, pagado: 0 }] },
    { id: 'PLAN-4', nombre: 'Acuerdo con banco', tipo: 'Acuerdo de pago', acreedor: 'Banco Inventado SA', estacion: 'YPF', cuotas: [{ n: 1, vence: '2026-12-10', importe: 888888, pagado: 0 }] },
    { id: 'PLAN-5', nombre: 'Plan anulado', tipo: 'Plan ARBA', acreedor: 'ARBA', estacion: 'Olmos', estado: 'Anulado', cuotas: [{ n: 1, vence: '2026-12-10', importe: 777777, pagado: 0 }] },
    { id: 'PLAN-6', nombre: 'Plan sin calendario', tipo: 'Plan municipal', acreedor: 'Municipio de Magdalena' },
    { id: 'PLAN-7', tipo: 'Plan ARBA', acreedor: 'ARBA', cuotas: [{ n: 1, vence: '2026-12-28', importe: 5000, pagado: 5000 }] }, // sin nombre ni estación
  ];
  const libro = L.libroGastos({ planes });
  assert.deepEqual(libro.map((r) => r.id), ['PLAN-1-1', 'PLAN-1-2', 'PLAN-1-3', 'PLAN-2-1', 'PLAN-7-1']);
  libro.forEach((r) => { assert.equal(r.rubro, 'Planes de pago'); assert.equal(r.origen, 'Plan de pago'); assert.equal(r.fuente, 'plan'); });
  assert.deepEqual(libro[0], { id: 'PLAN-1-1', fecha: '2026-10-16', concepto: 'Plan de facilidades inventado · cuota 1 de 6', rubro: 'Planes de pago', categoria: '', beneficiario: 'ARCA', importe: 100000, estacion: 'Shell', estado: 'Pagado', medio: 'Débito automático', origen: 'Plan de pago', origen_id: 'PLAN-1', fuente: 'plan' });
  assert.deepEqual(libro.map((r) => r.estado), ['Pagado', 'Pagado en parte', 'Pendiente', 'Pendiente', 'Pagado']);
  assert.deepEqual(libro.map((r) => r.fecha), ['2026-10-16', '2026-11-16', '2026-12-16', '2026-12-10', '2026-12-28'], 'cada cuota en su vencimiento');
  // el plan repartido entre estaciones reparte cada cuota con los mismos porcentajes
  assert.deepEqual(libro[3].imputacion, { tolosa: { p: 50, m: 75000.25 }, olmos: { p: 50, m: 75000.25 } });
  assert.equal(libro[3].beneficiario, 'Lubricantes del Sur SRL');
  assert.deepEqual([libro[4].estacion, libro[4].concepto], ['Grupo', 'PLAN-7 · cuota 1 de 1']);
  // los planes con un banco (por el campo «banco», por el nombre del acreedor o por el tipo) se llevan en GSala: no entran al libro
  assert.equal(libro.some((r) => /PLAN-[3456]/.test(r.id)), false);
  [planes[2], planes[3]].forEach((p) => assert.equal(L.planBancario(p), true, p.id));
  assert.equal(suma(libro, (r) => r.importe), 455000.5);
  // un plan no hace aparecer nada más, y no cambia las filas de los gastos
  const conGastos = L.libroGastos({ planes, egresos: [{ id: 'EGR-1', fecha: '2026-12-01', rubro: 'Servicios', concepto: 'Luz', importe: 100, estacion: 'Shell', estado: 'Pendiente' }] });
  assert.equal(conGastos.length, libro.length + 1);
});

test('filasB: los renglones B como filas del libro, marcados aparte', () => {
  const lista = [
    { id: 'B-1', fecha: '2026-12-05', persona: 'Juan Pérez', concepto: 'Arreglo del portón', rubro: 'Mantenimiento', total: 80000, estacion: 'Olmos', estado: 'Registrado' },
    { id: 'B-2', fecha: '2026-12-06', persona: 'María Gómez', concepto: 'Limpieza', rubro: 'Rubro inventado', total: '15000.5', estado: 'Registrado' },
    { id: 'B-3', fecha: '2026-12-07', persona: 'Juan Pérez', concepto: 'Anulado', rubro: 'Servicios', total: 999, estacion: 'Shell', estado: 'Anulado' },
    { id: 'B-4', fecha: '2026-12-08', persona: 'Pedro López', concepto: 'Flete', rubro: 'Otros gastos', total: 1000, estacion: 'Shell 50 % · YPF 50 %', imputacion: { shell: { p: 50, m: 500 }, ypf: { p: 50, m: 500 } } },
  ];
  const f = L.filasB(lista);
  assert.deepEqual(f.map((r) => r.id), ['B-1', 'B-2', 'B-4'], 'lo anulado no entra');
  assert.deepEqual(f[0], { id: 'B-1', fecha: '2026-12-05', concepto: 'Arreglo del portón', rubro: 'Mantenimiento', categoria: '', beneficiario: 'Juan Pérez', importe: 80000, estacion: 'Olmos', estado: 'Pagado', medio: 'Efectivo', origen: 'Carga manual', fuente: 'b', marca: 'B' });
  assert.deepEqual([f[1].rubro, f[1].importe, f[1].estacion], ['Otros gastos', 15000.5, 'Grupo']);
  assert.deepEqual(f[2].imputacion, { shell: { p: 50, m: 500 }, ypf: { p: 50, m: 500 } });
  f.forEach((r) => { assert.equal(r.marca, 'B'); assert.equal(r.fuente, 'b'); assert.ok(L.RUBROS.includes(r.rubro)); });
  assert.deepEqual(L.filasB([]), []);
  assert.deepEqual(L.filasB(null), []);
  // lo B nunca sale del libro A: libroGastos no lo recibe ni lo mezcla
  assert.equal(L.libroGastos({ gastos_b: lista }).length, 0);
});

test('aplicaciones: un comprobante sin vincular con el maestro solo se cancela a nombre de quien figura en él', () => {
  const ap = [{ comprobante_id: 'FAC-V', importe: 400 }];
  // el nombre de la ficha coincide con el del comprobante (sin importar mayúsculas, tildes ni orden): entra
  assert.equal(L.validarAplicaciones(ap, COMPS(), 'PRV-1', 'Recibida', 'Lubricantes del Sur SRL').total, 400);
  assert.equal(L.validarAplicaciones(ap, COMPS(), 'PRV-1', 'Recibida', 'LUBRICANTES DEL SUR S.R.L.').total, 400);
  // otro proveedor no se lo lleva
  assert.match(L.validarAplicaciones(ap, COMPS(), 'PRV-2', 'Recibida', 'Transportes Ejemplo SA').error, /no está vinculado con el maestro/);
  assert.match(L.validarAplicaciones(ap, COMPS(), 'PRV-2', 'Recibida', '').error, /no está vinculado con el maestro/);
  // con el código de la ficha en el comprobante manda el código, no el nombre
  assert.equal(L.validarAplicaciones([{ comprobante_id: 'FAC-2', importe: 10 }], COMPS(), 'PRV-1', 'Recibida', 'Otro nombre').total, 10);
  assert.match(L.validarAplicaciones([{ comprobante_id: 'FAC-3', importe: 10 }], COMPS(), 'PRV-1', 'Recibida', 'Transportes Ejemplo SA').error, /es de otro proveedor/);
});

test('esBanco: un préstamo, una billetera o un banco nombrado sin la palabra «banco» tampoco son acreedores de un plan', () => {
  for (const n of ['Hipotecario SA', 'Préstamo personal', 'Prestamos Inventados SA', 'Mercado Pago', 'MercadoPago Servicios']) assert.equal(L.esBanco(n), true, n);
  assert.match(L.normalizarAcreedor({ acreedor_tipo: 'Fisco', organismo: 'Municipio', municipio: 'Macro préstamo' }, null).error, /GSala Finanzas/);
  for (const n of ['Mercado Central SA', 'Supermercado del Pago', 'Prestaciones Médicas SRL']) assert.equal(L.esBanco(n), false, n);
});
