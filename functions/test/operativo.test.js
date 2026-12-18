import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as O from '../lib/operativo.js';

// Datos inventados.
const HOY = '2026-12-17';
const base = { poliza: '12-345/6', ramo: 'Automotor', bien: 'Vehículo', vehiculos: ['UNI-A'], desde: '2026-01-01', hasta: '2027-01-01', prima: 1200, cuotas_cantidad: 3, primer_vence: '2026-01-10', cuota_importe: '' };

test('fechas: meses y días', () => {
  assert.equal(O.sumarMeses('2026-01-31', 1), '2026-02-28');
  assert.equal(O.sumarMeses('2026-11-15', 2), '2027-01-15');
  assert.equal(O.sumarMeses('2026-03-31', -1), '2026-02-28');
  assert.equal(O.dias('2026-12-17', '2026-12-31'), 14);
  assert.equal(O.semaforo('2026-12-16', HOY), 'rojo');
  assert.equal(O.semaforo('2027-01-10', HOY), 'amarillo');
  assert.equal(O.semaforo('2027-03-10', HOY), 'verde');
  assert.equal(O.semaforo('', HOY), '');
});

test('póliza: plan de cuotas que suma la prima', () => {
  const p = O.planCuotas({ cantidad: 3, primer: '2026-01-10', importe: '', prima: 1000 });
  assert.equal(p.cuotas.length, 3);
  assert.deepEqual(p.cuotas.map((c) => c.vence), ['2026-01-10', '2026-02-10', '2026-03-10']);
  assert.equal(Math.round(p.cuotas.reduce((s, c) => s + c.importe, 0) * 100) / 100, 1000);
  assert.equal(p.cuotas[2].importe, 333.34, 'la última absorbe los centavos');
  assert.ok(O.planCuotas({ cantidad: 3, primer: '2026-01-10', importe: 300, prima: 1000 }).error, 'si las cuotas no suman la prima, no se guarda');
  assert.ok(!O.planCuotas({ cantidad: 4, primer: '2026-01-10', importe: 250, prima: 1000 }).error);
  assert.ok(O.planCuotas({ cantidad: 0, primer: '2026-01-10', prima: 1000 }).error);
  assert.ok(O.planCuotas({ cantidad: 25, primer: '2026-01-10', prima: 1000 }).error);
});

test('póliza: campos obligatorios y reglas', () => {
  const ok = O.normalizarPoliza(base);
  assert.ok(ok.datos, ok.error);
  assert.equal(ok.datos.poliza_n, '123456');
  assert.equal(ok.datos.cuotas.length, 3);
  assert.ok(O.normalizarPoliza({ ...base, hasta: '2025-12-31' }).error, 'hasta > desde');
  assert.ok(O.normalizarPoliza({ ...base, vehiculos: [] }).error, 'el vehículo es obligatorio si asegura un vehículo');
  assert.ok(O.normalizarPoliza({ ...base, bien: 'Estación', estaciones: ['shell'] }).error, 'Automotor asegura vehículos');
  assert.ok(O.normalizarPoliza({ ...base, ramo: 'Incendio', bien: 'Estación', estaciones: [] }).error, 'la estación es obligatoria');
  assert.ok(O.normalizarPoliza({ ...base, ramo: 'Incendio', bien: 'Estación', estaciones: ['shell', 'nada'] }).datos);
  assert.ok(O.normalizarPoliza({ ...base, prima: 0 }).error);
  assert.ok(O.normalizarPoliza({ ...base, poliza: ' - ' }).error);
  assert.equal(O.clavePoliza('PRV-1', 'ab-12 3'), 'PRV-1|AB123');
});

test('póliza: vigencia, estado, choque y la del vehículo', () => {
  const p = { id: 'SEG-1', ...O.normalizarPoliza(base).datos, estado: 'Vigente' };
  assert.equal(O.polizaVigenteEn(p, '2026-06-01'), true);
  assert.equal(O.polizaVigenteEn(p, '2027-01-02'), false);
  assert.equal(O.estadoPoliza(p, HOY), 'Por vencer');
  assert.equal(O.estadoPoliza(p, '2026-06-01'), 'Vigente');
  assert.equal(O.estadoPoliza(p, '2027-02-01'), 'Vencida');
  assert.equal(O.estadoPoliza({ ...p, renovada_por: 'SEG-2' }, '2026-06-01'), 'Renovada');
  const anul = { ...p, estado: 'Anulada', anulada_desde: '2026-07-01' };
  assert.equal(O.polizaVigenteEn(anul, '2026-06-30'), true);
  assert.equal(O.polizaVigenteEn(anul, '2026-07-01'), false);
  assert.equal(O.estadoPoliza(anul, HOY), 'Anulada');
  // dos pólizas del mismo ramo para el mismo vehículo, superpuestas: choca; la renovación consecutiva no
  const otra = { ...O.normalizarPoliza({ ...base, poliza: '999', desde: '2026-06-01', hasta: '2027-06-01' }).datos };
  assert.equal(O.choquesPoliza(otra, [p]).length, 1);
  const renov = { ...O.normalizarPoliza({ ...base, poliza: '998', desde: '2027-01-01', hasta: '2028-01-01' }).datos };
  assert.equal(O.choquesPoliza(renov, [p]).length, 0);
  assert.equal(O.choquesPoliza({ ...otra, ramo: 'Responsabilidad civil' }, [p]).length, 0, 'otro ramo no choca');
  assert.equal(O.choquesPoliza(otra, [anul]).length, 1, 'la anulada choca hasta su fecha de anulación');
  assert.equal(O.choquesPoliza({ ...otra, desde: '2026-07-01' }, [anul]).length, 0);
  assert.equal(O.polizaDeVehiculo('UNI-A', [p], '2026-06-01').id, 'SEG-1');
  assert.equal(O.polizaDeVehiculo('UNI-B', [p], '2026-06-01'), null);
});

test('póliza: imputación de cada cuota', () => {
  const vs = [{ id: 'UNI-A', asignaciones: [{ estacion: 'shell', desde: '2025-01-01', hasta: '2026-05-01' }, { estacion: 'ypf', desde: '2026-05-01' }] }, { id: 'UNI-B', asignaciones: [{ estacion: 'tolosa', desde: '2025-01-01' }] }];
  const p = { bien: 'Vehículo', vehiculos: ['UNI-A'] };
  assert.deepEqual(O.imputacionPoliza(p, vs, '2026-02-10', 100), { estacion: 'Shell' });
  assert.deepEqual(O.imputacionPoliza(p, vs, '2026-06-10', 100), { estacion: 'YPF' }, 'la estación asignada en la fecha de la cuota');
  const dos = O.imputacionPoliza({ bien: 'Vehículo', vehiculos: ['UNI-A', 'UNI-B'] }, vs, '2026-06-10', 100);
  assert.equal(dos.imputacion.ypf.m + dos.imputacion.tolosa.m, 100);
  assert.deepEqual(O.imputacionPoliza({ bien: 'Estación', estaciones: ['olmos'] }, vs, '2026-06-10', 100), { estacion: 'Olmos' });
  assert.ok(O.imputacionPoliza({ bien: 'Personal' }, vs, '2026-06-10', 100).error);
  assert.deepEqual(O.imputacionPoliza({ bien: 'Personal', estacion_elegida: 'ypf' }, vs, '2026-06-10', 100), { estacion: 'YPF' });
});

test('habilitaciones: datos, estado y matriz', () => {
  const h = { estacion: 'shell', tipo: 'Bomberos', organismo: 'Bomberos voluntarios', otorgada: '2026-01-01', vence: '2027-01-31', responsable: 'Persona de prueba' };
  assert.ok(O.normalizarHabilitacion(h).datos);
  assert.ok(O.normalizarHabilitacion({ ...h, estacion: 'Grupo' }).error, 'una sola estación');
  assert.ok(O.normalizarHabilitacion({ ...h, vence: '' }).error, 'el vencimiento es obligatorio');
  assert.ok(O.normalizarHabilitacion({ ...h, vence: '', sin_vencimiento: true, motivo_sin_vencimiento: 'corto' }).error);
  assert.ok(O.normalizarHabilitacion({ ...h, vence: '', sin_vencimiento: true, motivo_sin_vencimiento: 'Permiso que no vence por ordenanza' }).datos);
  assert.ok(O.normalizarHabilitacion({ ...h, en_renovacion: true }).error, 'en renovación pide el trámite');
  assert.equal(O.estadoHabilitacion(h, HOY), 'Por vencer');
  assert.equal(O.estadoHabilitacion({ ...h, vence: '2026-12-01' }, HOY), 'Vencida');
  assert.equal(O.estadoHabilitacion({ ...h, vence: '2028-01-01' }, HOY), 'Vigente');
  assert.equal(O.estadoHabilitacion({ ...h, en_renovacion: true }, HOY), 'En renovación');
  const m = O.matrizHabilitaciones([h, { ...h, otorgada: '2025-01-01', vence: '2026-01-31' }, { ...h, tipo: 'Ambiental', estado: 'Anulada' }]);
  assert.equal(m.shell.Bomberos.otorgada, '2026-01-01', 'la más nueva');
  assert.equal(m.shell.Ambiental, null, 'la celda vacía queda a la vista');
  assert.equal(Object.keys(m).length, 4);
});

test('vencimientos legales: calculados de cinco orígenes, ordenados, sin lo cerrado', () => {
  const a = O.agendaLegal({
    societaria: [{ id: 'D1', tipo: 'Poder', descripcion: 'Poder general', vence: '2027-01-05', estado: 'Vigente' }, { id: 'D2', tipo: 'Poder', descripcion: 'Viejo', vence: '2026-01-05', estado: 'Reemplazado' }],
    tramites: [{ id: 'T1', titulo: 'Inscripción', vence: '2026-12-20', estado: 'En curso' }, { id: 'T2', titulo: 'Listo', vence: '2026-12-20', estado: 'Terminado' }],
    contratos: [{ id: 'C1', objeto: 'Alquiler del predio', fin: '2027-02-01', aviso_dias: 60, estado: 'Vigente' }],
    seguros: [{ id: 'S1', poliza: '1', ramo: 'Incendio', desde: '2026-01-01', hasta: '2027-01-01', estado: 'Vigente' }, { id: 'S2', poliza: '2', ramo: 'Incendio', desde: '2025-01-01', hasta: '2026-01-01', renovada_por: 'S1', estado: 'Vigente' }],
    habilitaciones: [{ id: 'H1', estacion: 'ypf', tipo: 'GNC', vence: '2026-12-01' }, { id: 'H2', estacion: 'ypf', tipo: 'Ambiental', sin_vencimiento: true }],
  }, HOY);
  assert.deepEqual(a.map((x) => x.id), ['H1', 'T1', 'S1', 'D1', 'C1']);
  assert.equal(a[0].nivel, 'rojo');
  assert.equal(a.find((x) => x.id === 'C1').nivel, 'amarillo', 'el contrato avisa con sus días de aviso');
  assert.equal(O.manualRevisado({ explicacion: 'corto' }), false);
  assert.equal(O.manualRevisado({ explicacion: 'Era el pago del alquiler, ahora va en Gastos' }), true);
  assert.equal(O.manualRevisado({ vinculo: { col: 'contratos', id: 'C1' } }), true);
});

test('órdenes de trabajo: estados y caminos', () => {
  assert.equal(O.puedePasar('Pendiente', 'En proceso'), '');
  assert.equal(O.puedePasar('Pendiente', 'Anulada'), '');
  assert.ok(O.puedePasar('Pendiente', 'Finalizada'));
  assert.equal(O.puedePasar('En proceso', 'En espera'), '');
  assert.equal(O.puedePasar('En proceso', 'Finalizada'), '');
  assert.ok(O.puedePasar('En proceso', 'Anulada'), 'una orden en proceso no se anula: se pone en espera');
  assert.equal(O.puedePasar('En espera', 'En proceso'), '');
  assert.equal(O.puedePasar('Finalizada', 'Cerrada'), '');
  assert.ok(O.puedePasar('Cerrada', 'Pendiente'));
  assert.ok(O.puedePasar('Anulada', 'En proceso'));
  assert.equal(O.pideMotivo('En espera') && O.pideMotivo('Anulada') && !O.pideMotivo('En proceso'), true);
  assert.equal(O.estadoOT({ estado: 'Pendiente de gestión' }), 'En espera');
  assert.equal(O.numeroOT(7), 'OT 0007');
  assert.equal(O.vencidaOT({ estado: 'En proceso', limite: '2026-12-01' }, HOY), true);
  assert.equal(O.vencidaOT({ estado: 'Finalizada', limite: '2026-12-01' }, HOY), false);
});

test('órdenes de trabajo: datos de estación y de vehículo', () => {
  const est = { titulo: 'Cambio de manguera', tipo: 'Mantenimiento correctivo', objeto: 'Estación', prioridad: 'Alta', responsable: 'Persona de prueba', fecha: '2026-12-10', descripcion: 'Pierde combustible', estacion_id: 'shell', sector: 'Surtidor', surtidor: '3' };
  const r = O.normalizarOrden(est, { hoy: HOY });
  assert.ok(r.datos, r.error);
  assert.equal(r.datos.estacion, 'Shell');
  assert.ok(O.normalizarOrden({ ...est, surtidor: '' }).error, 'el surtidor lleva número');
  assert.ok(O.normalizarOrden({ ...est, sector: '' }).error, 'el sector es obligatorio en estaciones');
  assert.ok(O.normalizarOrden({ ...est, fecha: '2026-12-20' }, { hoy: HOY }).error, 'la fecha del pedido no es futura');
  const v = { id: 'UNI-A', dominio: 'AB123CD', km: 50000, asignaciones: [{ estacion: 'ypf', desde: '2025-01-01' }] };
  const veh = { ...est, objeto: 'Vehículo', sector: '', estacion_id: '', km: 49000 };
  assert.ok(O.normalizarOrden(veh, { vehiculo: v }).error, 'el kilometraje no baja');
  const ok = O.normalizarOrden({ ...veh, km: 51000, tipo: 'Mantenimiento preventivo', proximo_km: 61000 }, { vehiculo: v });
  assert.ok(ok.datos, ok.error);
  assert.equal(ok.datos.estacion, 'YPF', 'la estación sale de la asignación');
  assert.equal(ok.datos.proximo_km, 61000);
  assert.ok(O.normalizarOrden({ ...veh, km: '' }, { vehiculo: v }).error, 'el kilometraje es obligatorio en vehículos');
  assert.ok(O.normalizarOrden({ ...veh, km: 51000 }, { vehiculo: { ...v, estado: 'Vendido o dado de baja' } }).error);
});

test('órdenes de trabajo: terminar pide fecha, trabajo y costo real', () => {
  const o = { fecha: '2026-12-10', objeto: 'Vehículo', km: 51000 };
  assert.ok(O.normalizarFin({ fecha_fin: '2026-12-12', trabajo: 'Se cambió la manguera', costo_real: '' }, o).error, 'el costo real es obligatorio');
  assert.ok(O.normalizarFin({ fecha_fin: '2026-12-12', trabajo: 'corto', costo_real: 0 }, o).error);
  assert.ok(O.normalizarFin({ fecha_fin: '2026-12-01', trabajo: 'Se cambió la manguera', costo_real: 0 }, o).error);
  assert.equal(O.normalizarFin({ fecha_fin: '2026-12-12', trabajo: 'Se cambió la manguera', costo_real: 0 }, o).datos.costo_real, 0, 'puede ser cero');
  assert.ok(O.normalizarFin({ fecha_fin: '2026-12-12', trabajo: 'Se cambió la manguera', costo_real: 10, km: 50000 }, o).error);
});

test('vehículos: dominio, ficha, asignación, VTV y trámites', () => {
  assert.equal(O.dominioLimpio(' ab 123-cd '), 'AB123CD');
  assert.equal(O.dominioValido('AB123CD') && O.dominioValido('ABC123'), true);
  assert.equal(O.dominioValido('A123BC'), false);
  const f = { dominio: 'ab 123 cd', tipo: 'Utilitario', marca: 'Marca', modelo: 'Modelo', anio: 2020, titular: 'Alvemem', km: 1000 };
  assert.equal(O.normalizarVehiculo(f).datos.dominio, 'AB123CD');
  assert.ok(O.normalizarVehiculo({ ...f, titular: '' }).error);
  assert.ok(O.normalizarVehiculo({ ...f, dominio: 'X1' }).error);
  let v = { asignaciones: [] };
  let a = O.asignar(v, 'shell', '2026-01-01'); v = { asignaciones: a.asignaciones };
  assert.ok(O.asignar(v, 'shell', '2026-02-01').error, 'ya está asignado ahí');
  assert.ok(O.asignar(v, 'ypf', '2025-12-01').error, 'no antes de la actual');
  a = O.asignar(v, 'ypf', '2026-06-01', 'Cambio de base'); v = { asignaciones: a.asignaciones };
  assert.equal(v.asignaciones[0].hasta, '2026-06-01', 'la anterior se cierra');
  assert.equal(O.estacionDeVehiculo(v, '2026-03-01'), 'shell');
  assert.equal(O.estacionDeVehiculo(v, '2026-06-01'), 'ypf');
  assert.equal(O.estacionDeVehiculo({ estacion: 'Olmos' }, '2026-06-01'), 'olmos', 'la ficha vieja sin historial');
  assert.ok(O.normalizarVTV({ fecha: '2026-12-01', resultado: 'Aprobada' }).error, 'aprobada pide vencimiento');
  assert.ok(O.normalizarVTV({ fecha: '2026-12-01', resultado: 'Rechazada' }).datos);
  const vt = { vtv: [{ fecha: '2025-12-01', resultado: 'Aprobada', vence: '2026-12-01' }, { fecha: '2026-12-01', resultado: 'Rechazada' }, { fecha: '2026-12-05', resultado: 'Condicional', vence: '2027-01-05' }] };
  assert.equal(O.vtvVigente(vt).fecha, '2026-12-05');
  assert.ok(O.normalizarTramiteVeh({ tipo: 'Patente anual', organismo: 'ARBA', fecha: '2026-12-01', estado: 'Terminado', costo: 100 }).datos);
  assert.ok(O.normalizarTramiteVeh({ tipo: 'Patente anual', organismo: 'ARBA', fecha: '2026-12-01', vence: '2026-11-01', estado: 'Terminado' }).error);
  assert.equal(O.estadoVehiculo({ id: 'U', estado: 'En servicio' }, [{ vehiculo_id: 'U', estado: 'En proceso' }]), 'En taller');
  assert.equal(O.estadoVehiculo({ id: 'U', estado: 'En servicio' }, [{ vehiculo_id: 'U', estado: 'Pendiente' }]), 'En servicio');
});

test('flota: agenda y lista de los que no tienen póliza', () => {
  const flota = [{ id: 'U1', dominio: 'AB123CD', asignaciones: [{ estacion: 'shell', desde: '2025-01-01' }], vtv: [{ fecha: '2026-01-10', resultado: 'Aprobada', vence: '2027-01-10' }] }, { id: 'U2', dominio: 'ABC123', vto_seguro: '2026-12-30' }, { id: 'U3', dominio: 'AA111AA', estado: 'Vendido o dado de baja' }];
  const seguros = [{ id: 'S1', poliza: '1', ramo: 'Automotor', bien: 'Vehículo', vehiculos: ['U1'], desde: '2026-01-01', hasta: '2027-01-01', estado: 'Vigente' }];
  const { items, sinPoliza } = O.agendaFlota({ flota, seguros, ordenes: [] }, HOY);
  assert.deepEqual(items.map((x) => x.tipo), ['Póliza', 'VTV']);
  assert.deepEqual(sinPoliza, [{ vehiculo_id: 'U2', dominio: 'ABC123', escrita: '2026-12-30' }], 'el que no tiene póliza figura, con la fecha que tenía escrita');
  const t = O.totalesMantenimiento('U1', [{ vehiculo_id: 'U1', estado: 'Finalizada', fecha_fin: '2026-10-01', inicio: '2026-09-28', costo_real: 100 }, { vehiculo_id: 'U1', estado: 'Anulada', costo_real: 50 }, { vehiculo_id: 'U1', estado: 'Cerrada', fecha_fin: '2025-01-01', costo_real: 20 }], HOY);
  assert.deepEqual(t, { costo12: 100, intervenciones: 2, diasTaller: 3 });
});

test('mantenimientos viejos: se convierten conservando el código, la cantidad y el costo', () => {
  const ms = [{ id: 'MAN-1', dominio: 'ab 123 cd', tipo: 'Service', fecha: '2025-05-01', costo: 1500.5, estado: 'Realizado', taller: 'Taller de prueba' }, { id: 'MAN-2', dominio: 'ABC123', tipo: 'Reparación', fecha: '2025-06-01', costo: 0, estado: 'Programado' }];
  const ots = ms.map((m) => O.ordenDeMantenimiento(m, { id: 'U1', asignaciones: [{ estacion: 'ypf', desde: '2020-01-01' }] }));
  assert.equal(ots.length, ms.length);
  assert.equal(ots.reduce((s, o) => s + o.costo_real, 0), 1500.5);
  assert.equal(ots[0].numero, 'MAN-1');
  assert.equal(ots[0].estado, 'Finalizada');
  assert.equal(ots[0].tipo, 'Mantenimiento preventivo');
  assert.equal(ots[1].estado, 'Pendiente');
  assert.equal(ots[0].estacion, 'YPF');
});

test('administración: documentos, trámites y contratos', () => {
  const d = { sociedad: 'Alvemem', tipo: 'Poder', descripcion: 'Poder general', fecha: '2026-01-01' };
  assert.ok(O.revisarDocumento(d), 'un poder lleva vencimiento');
  assert.equal(O.revisarDocumento({ ...d, vence: '2027-01-01' }, { alta: true, conAdjunto: true }), '');
  assert.ok(O.revisarDocumento({ ...d, vence: '2027-01-01' }, { alta: true, conAdjunto: false }), 'el adjunto es obligatorio');
  assert.ok(O.revisarDocumento({ ...d, sociedad: '' }));
  assert.deepEqual(O.estacionesDeSociedad('Alvemem'), ['tolosa', 'olmos']);
  assert.equal(O.estacionDeSociedad('DSB Asociados'), 'Shell');
  assert.ok(O.revisarTramite({ sociedad: 'Alvemem', titulo: 'Inscripción', organismo: '' }));
  assert.equal(O.revisarTramite({ sociedad: 'Alvemem', titulo: 'Inscripción', organismo: 'IGJ', estado: 'Observado' }), '');
  assert.equal(O.revisarContrato({ tipo: 'Alquiler', objeto: 'Predio', aviso_dias: '' }), '');
  assert.ok(O.revisarContrato({ tipo: 'Alquiler', objeto: 'Predio', aviso_dias: 400 }));
  assert.ok(O.revisarContrato({ tipo: '', objeto: 'Predio' }));
});
