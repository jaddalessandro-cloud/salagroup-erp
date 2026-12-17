import test from 'node:test';
import assert from 'node:assert/strict';
import { nivelQuitar, seAparta, palabraAnulado, estaAnulado, estaDeBaja, MAESTROS, MINUTOS_DESCARTE, tieneMovimientos } from '../lib/quitar.js';

const AHORA = Date.UTC(2026, 11, 16, 15, 0, 0);
const hace = (min) => ({ seconds: (AHORA - min * 60000) / 1000, nanoseconds: 0 });

test('descartar: solo lo propio, de menos de 15 minutos y sin nada que dependa de él', () => {
  const r = { creado_por: 'u1', creado_ts: hace(5) };
  assert.equal(nivelQuitar('egresos', r, { uid: 'u1', ahora: AHORA }), 'descartar');
  assert.equal(nivelQuitar('clientes', r, { uid: 'u1', ahora: AHORA }), 'descartar', 'un maestro recién cargado por error también se descarta');
  assert.equal(nivelQuitar('egresos', r, { uid: 'u2', ahora: AHORA }), 'anular', 'de otra persona');
  assert.equal(nivelQuitar('egresos', { ...r, creado_ts: hace(MINUTOS_DESCARTE) }, { uid: 'u1', ahora: AHORA }), 'anular', 'justo a los 15 minutos ya no');
  assert.equal(nivelQuitar('egresos', { ...r, creado_ts: hace(14.9) }, { uid: 'u1', ahora: AHORA }), 'descartar');
  assert.equal(nivelQuitar('egresos', r, { uid: 'u1', ahora: AHORA, vinculado: true }), 'anular', 'otro registro lo nombra');
  assert.equal(nivelQuitar('egresos', { ...r, estados_hist: [{ estado: 'Pagado' }] }, { uid: 'u1', ahora: AHORA }), 'anular', 'ya cambió de estado');
  assert.equal(nivelQuitar('egresos', { creado_por: 'u1' }, { uid: 'u1', ahora: AHORA }), 'anular', 'sin sello de hora del servidor (registros anteriores)');
  assert.equal(nivelQuitar('egresos', { creado_por: 'u1', creado_ts: null }, { uid: 'u1', ahora: AHORA }), 'anular', 'sello todavía sin confirmar');
  assert.equal(nivelQuitar('egresos', { creado_por: 'u1', creado_ts: { toMillis: () => AHORA - 60000 } }, { uid: 'u1', ahora: AHORA }), 'descartar', 'sello como lo entrega la base');
});

test('maestros se dan de baja; el resto se anula', () => {
  const viejo = { creado_por: 'u1', creado_ts: hace(600) };
  Object.keys(MAESTROS).forEach((c) => assert.equal(nivelQuitar(c, viejo, { uid: 'u1', ahora: AHORA }), 'baja'));
  ['egresos', 'facturas', 'cheques', 'contratos', 'proyectos', 'precios'].forEach((c) => assert.equal(nivelQuitar(c, viejo, { uid: 'u1', ahora: AHORA }), 'anular'));
  assert.equal(estaDeBaja('clientes', { estado: 'Inactivo' }), true);
  assert.equal(estaDeBaja('legajos', { estado: 'Baja' }), true);
  assert.equal(estaDeBaja('legajos', { estado: 'Licencia' }), false);
  assert.equal(estaDeBaja('egresos', { estado: 'Baja' }), false);
});

test('palabra de anulación y qué colecciones apartan sus anulados', () => {
  assert.equal(palabraAnulado('facturas'), 'Anulada');
  assert.equal(palabraAnulado('contratos'), 'Anulado');
  assert.equal(estaAnulado({ estado: 'Anulada' }), true);
  assert.equal(estaAnulado({ estado: 'anulado' }), true);
  assert.equal(estaAnulado({ estado: 'Pendiente' }), false);
  assert.equal(estaAnulado({}), false);
  // donde antes se borraba, lo anulado sale de la lista (los totales no conocen el estado)
  ['contratos', 'seguros', 'tramites', 'societaria', 'planes_fin', 'proyectos', 'precios', 'tienda', 'oportunidades', 'mantenimientos', 'cuentas_banco', 'extractos'].forEach((c) => assert.equal(seAparta(c), true, c));
  // donde ya se anulaba, sigue a la vista; maestros y colecciones de detalle no pasan por esto
  ['facturas', 'cheques', 'egresos', 'cuentas', 'caja', 'prestamos', 'clientes', 'legajos', 'ventas_fisicas', 'plan_cuotas', 'historial', 'config'].forEach((c) => assert.equal(seAparta(c), false, c));
});

test('movimientos propios que impiden descartar', () => {
  assert.equal(tieneMovimientos({}), false);
  assert.equal(tieneMovimientos({ estados_hist: [] }), false);
  assert.equal(tieneMovimientos({ adjuntos: [{ url: '/adjunto/x' }], fecha_pago: '2026-12-01' }), false, 'un adjunto o una fecha de pago cargados al alta no cuentan');
  assert.equal(tieneMovimientos({ estados_hist: [{ estado: 'Pagado' }] }), true);
  assert.equal(tieneMovimientos({ pagos: [{ id: 1 }] }), true);
});
