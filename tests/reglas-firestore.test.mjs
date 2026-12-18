// Pruebas de las reglas de Firestore contra el emulador: npm run test:reglas
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, deleteDoc, getDoc, collection, getDocs, serverTimestamp, Timestamp } from 'firebase/firestore';
import { PRODUCTOS } from '../functions/lib/cierre.js';

let env;
const como = (role, uid = role) => env.authenticatedContext(uid, { role }).firestore();
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-reglas', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
  await env.clearFirestore(); // cada corrida empieza con la base vacía
});
after(async () => { await env.cleanup(); });

// Desde la fase 5 los comprobantes, los gastos, los pagos, los cobros, las órdenes y las recepciones los guarda el servidor
// (colecciones protegidas). Lo que se sigue cargando desde la pantalla, por área, se prueba con una cuenta corriente.
const factura = { tipo: 'Recibida', tercero: 'Proveedor X', fecha: '2026-12-01', total: 1000, estado: 'Pendiente' };
const cuenta = { tipo: 'Pagar', tercero: 'Proveedor X', fecha: '2026-12-01', monto: 1000, estado: 'Pendiente' };

test('Consulta lee pero no escribe', async () => {
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'data/erp/facturas/F0'), factura); await setDoc(doc(c.firestore(), 'data/erp/cuentas/CT0'), cuenta); });
  const db = como('consulta');
  await assertSucceeds(getDoc(doc(db, 'data/erp/facturas/F0')));
  await assertSucceeds(getDoc(doc(db, 'data/erp/cuentas/CT0')));
  await assertFails(setDoc(doc(db, 'data/erp/facturas/F1'), factura));
  await assertFails(setDoc(doc(db, 'data/erp/cuentas/CT1'), cuenta));
  await assertFails(updateDoc(doc(db, 'data/erp/cuentas/CT0'), { observaciones: 'x' }));
});

test('sin perfil o con clave provisoria no lee nada', async () => {
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'data/erp/facturas/F0')));
  await assertFails(getDoc(doc(env.authenticatedContext('t', { role: 'admin', temp: true }).firestore(), 'data/erp/facturas/F0')));
});

test('Gerencia carga cuentas corrientes válidas y rechaza las incompletas', async () => {
  const db = como('gerencia');
  await assertSucceeds(setDoc(doc(db, 'data/erp/cuentas/CT2'), cuenta));
  await assertFails(setDoc(doc(db, 'data/erp/cuentas/CT3'), { ...cuenta, monto: 0 }));
  await assertFails(setDoc(doc(db, 'data/erp/cuentas/CT4'), { ...cuenta, monto: '1000' }));
  await assertFails(setDoc(doc(db, 'data/erp/cuentas/CT5'), { ...cuenta, tercero: '' }));
  await assertFails(setDoc(doc(db, 'data/erp/cuentas/CT6'), { ...cuenta, fecha: '01/12/2026' }));
  const sinMonto = { ...cuenta }; delete sinMonto.monto;
  await assertFails(setDoc(doc(db, 'data/erp/cuentas/CT7'), sinMonto));
});

test('editar admite campos vacíos pero no importes en texto', async () => {
  const db = como('gerencia');
  await assertSucceeds(updateDoc(doc(db, 'data/erp/cuentas/CT2'), { observaciones: '', vencimiento: '' }));
  await assertFails(updateDoc(doc(db, 'data/erp/cuentas/CT2'), { monto: 'mil' }));
});

test('cheques (colección congelada): solo el Administrador los escribe, para restaurar un respaldo, y con lo mínimo de siempre', async () => {
  const chq = { beneficiario: 'X', importe: 500, fecha_pago: '2026-12-20', direccion: 'Emitido' };
  await assertFails(setDoc(doc(como('gerencia'), 'data/erp/cheques/C0'), chq));
  await assertFails(setDoc(doc(como('tesoreria'), 'data/erp/cheques/C0'), chq));
  const db = como('admin');
  await assertSucceeds(setDoc(doc(db, 'data/erp/cheques/C1'), chq));
  await assertFails(setDoc(doc(db, 'data/erp/cheques/C2'), { beneficiario: 'X', importe: 500 }));
});

test('Gerencia anula pero no borra una cuenta corriente; Administrador sí puede borrar', async () => {
  const g = como('gerencia');
  await assertSucceeds(updateDoc(doc(g, 'data/erp/cuentas/CT2'), { estado: 'Anulado', motivo_anulacion: 'cargada dos veces' }));
  await assertFails(deleteDoc(doc(g, 'data/erp/cuentas/CT2')));
  await assertSucceeds(deleteDoc(doc(como('admin'), 'data/erp/cuentas/CT2')));
});

test('préstamos y líneas de crédito (colecciones congeladas): solo el Administrador las escribe, con lo mínimo y los importes numéricos de siempre', async () => {
  const g = como('admin'), ger = como('gerencia');
  const pmo = { banco: 'Banco Uno', estacion: 'Shell', capital: 1200000, cuotas_n: 12, tna: 60, primer_vencimiento: '2026-02-15', estado: 'Vigente', pagos: [] };
  // ni Gerencia ni los perfiles por área las escriben: quedaron guardadas, sin pantalla
  await assertFails(setDoc(doc(ger, 'data/erp/prestamos/P0'), pmo));
  await assertFails(setDoc(doc(como('finanzas'), 'data/erp/prestamos/P0'), pmo));
  await assertFails(setDoc(doc(como('tesoreria'), 'data/erp/prestamos/P0'), pmo));
  await assertSucceeds(setDoc(doc(g, 'data/erp/prestamos/P1'), pmo));
  await assertFails(setDoc(doc(g, 'data/erp/prestamos/P2'), { ...pmo, capital: 0 }));
  await assertFails(setDoc(doc(g, 'data/erp/prestamos/P3'), { ...pmo, capital: '1200000' }));
  await assertFails(setDoc(doc(g, 'data/erp/prestamos/P4'), { ...pmo, banco: '' }));
  await assertFails(setDoc(doc(g, 'data/erp/prestamos/P5'), { ...pmo, primer_vencimiento: '15/02/2026' }));
  await assertFails(setDoc(doc(como('consulta'), 'data/erp/prestamos/P6'), pmo));
  await assertFails(updateDoc(doc(g, 'data/erp/prestamos/P1'), { corte_saldo: 'setecientos mil' }));
  await assertFails(updateDoc(doc(ger, 'data/erp/prestamos/P1'), { estado: 'Cancelado' }));
  await assertFails(updateDoc(doc(como('consulta'), 'data/erp/prestamos/P1'), { estado: 'Cancelado' }));
  // los perfiles generales las siguen leyendo (historial y respaldo); los perfiles por área, no
  await assertSucceeds(getDoc(doc(ger, 'data/erp/prestamos/P1')));
  await assertSucceeds(getDoc(doc(como('consulta'), 'data/erp/prestamos/P1')));
  await assertFails(getDoc(doc(como('finanzas'), 'data/erp/prestamos/P1')));
  await assertFails(getDoc(doc(como('tesoreria'), 'data/erp/prestamos/P1')));
  await assertFails(deleteDoc(doc(ger, 'data/erp/prestamos/P1')));
  await assertSucceeds(deleteDoc(doc(g, 'data/erp/prestamos/P1')));

  const lin = { banco: 'Banco Uno', estacion: 'Shell', tipo: 'VN', autorizado: 1000000, utilizado: 250000 };
  await assertFails(setDoc(doc(ger, 'data/erp/lineas_credito/L0'), lin));
  await assertSucceeds(setDoc(doc(g, 'data/erp/lineas_credito/L1'), lin));
  await assertFails(setDoc(doc(g, 'data/erp/lineas_credito/L2'), { ...lin, tipo: '' }));
  await assertFails(setDoc(doc(g, 'data/erp/lineas_credito/L3'), { ...lin, autorizado: 'un millón' }));
  await assertFails(updateDoc(doc(g, 'data/erp/lineas_credito/L1'), { utilizado: '250000' }));
  await assertSucceeds(updateDoc(doc(g, 'data/erp/lineas_credito/L1'), { utilizado: 300000 }));
  await assertFails(deleteDoc(doc(ger, 'data/erp/lineas_credito/L1')));
  await assertSucceeds(deleteDoc(doc(g, 'data/erp/lineas_credito/L1')));
});

test('datos del traspaso y de respaldo: los escribe solo el servidor', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'sistema/migracion_gsala'), { cargados: {} }));
  await assertSucceeds(getDoc(doc(como('consulta'), 'sistema/migracion_gsala')));
  await assertFails(setDoc(doc(como('admin'), 'sistema/migracion_gsala'), { cargados: {} }));
});

/* ---------- fase 1: tres niveles para quitar ---------- */
test('descartar: lo borra quien lo cargó, dentro de los 15 minutos; después se anula o se da de baja', async () => {
  const g = como('gerencia', 'g1');
  // recién cargado por la misma persona, con el sello de hora del servidor
  // (la ficha de un cliente la da de alta el servidor, con el sello de quien la pidió)
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/clientes/K1'), { razon_social: 'Cliente', creado_por: 'g1', creado_ts: Timestamp.now() }));
  await assertFails(deleteDoc(doc(como('gerencia', 'g2'), 'data/erp/clientes/K1')), 'otra persona no lo descarta');
  await assertSucceeds(deleteDoc(doc(g, 'data/erp/clientes/K1')));
  // una cuenta corriente recién cargada también se puede descartar (antes solo la borraba Administrador)
  await assertSucceeds(setDoc(doc(g, 'data/erp/cuentas/CT-D1'), { tercero: 'X', monto: 100, creado_por: 'g1', creado_ts: serverTimestamp() }));
  await assertFails(deleteDoc(doc(como('gerencia', 'g2'), 'data/erp/cuentas/CT-D1')), 'otra persona no la descarta');
  await assertSucceeds(deleteDoc(doc(g, 'data/erp/cuentas/CT-D1')));
  // un gasto, en cambio, lo guarda el servidor: recién cargado y propio, tampoco se descarta directo contra la base (lo descarta el servidor)
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/egresos/E-D1'), { importe: 100, creado_por: 'g1', creado_ts: Timestamp.now() }));
  await assertFails(deleteDoc(doc(g, 'data/erp/egresos/E-D1')));
  // sin sello (registros anteriores) o con más de 15 minutos: no se borra
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/clientes/K2'), { razon_social: 'Cliente', creado_por: 'g1' }));
  await assertFails(deleteDoc(doc(g, 'data/erp/clientes/K2')));
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/clientes/K3'), { razon_social: 'Cliente', creado_por: 'g1', creado_ts: Timestamp.fromMillis(Date.now() - 16 * 60000) }));
  await assertFails(deleteDoc(doc(g, 'data/erp/clientes/K3')));
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/clientes/K4'), { razon_social: 'Cliente', creado_por: 'g1', creado_ts: Timestamp.fromMillis(Date.now() - 14 * 60000) }));
  await assertSucceeds(deleteDoc(doc(g, 'data/erp/clientes/K4')));
  // el sello no se puede inventar al cargar ni cambiar después
  await assertFails(setDoc(doc(g, 'data/erp/contratos/K5'), { contraparte: 'Empresa', creado_por: 'g1', creado_ts: Timestamp.fromMillis(Date.now() + 86400000) }));
  await assertSucceeds(setDoc(doc(g, 'data/erp/contratos/K6'), { contraparte: 'Empresa', creado_por: 'g1', creado_ts: serverTimestamp() }));
  await assertFails(updateDoc(doc(g, 'data/erp/clientes/K3'), { creado_ts: serverTimestamp() }));
  await assertFails(updateDoc(doc(g, 'data/erp/clientes/K2'), { creado_ts: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(g, 'data/erp/clientes/K3'), { estado: 'Inactivo', motivo_baja: 'dejó de comprar' })); // dar de baja es un cambio de estado
  // Administrador conserva el borrado para mantenimiento
  await assertSucceeds(deleteDoc(doc(como('admin'), 'data/erp/clientes/K2')));
});

test('restaurar un respaldo: Administrador repone los registros con su sello y su estado originales; el reparto se le exige igual', async () => {
  const a = como('admin', 'a1'), g = como('gerencia', 'g1');
  const viejo = Timestamp.fromMillis(Date.now() - 90 * 86400000);
  // base vacía: el registro vuelve con el sello de cuando se cargó y, si estaba anulado, anulado
  await assertSucceeds(setDoc(doc(a, 'data/erp/egresos/REST-1'), { importe: 100, estado: 'Pagado', creado_por: 'x9', creado_ts: viejo }));
  await assertSucceeds(setDoc(doc(a, 'data/erp/egresos/REST-2'), { importe: 100, estado: 'Anulado', motivo_anulacion: 'error', creado_por: 'x9', creado_ts: viejo }));
  await assertFails(setDoc(doc(g, 'data/erp/egresos/REST-3'), { importe: 100, estado: 'Pagado', creado_por: 'x9', creado_ts: viejo }), 'Gerencia no restaura gastos');
  await assertFails(setDoc(doc(g, 'data/erp/cuentas/REST-3'), { tercero: 'X', monto: 100, estado: 'Saldado', creado_por: 'x9', creado_ts: viejo }), 'Gerencia no puede inventar el sello');
  await assertSucceeds(setDoc(doc(a, 'data/erp/cuentas/REST-3'), { tercero: 'X', monto: 100, estado: 'Saldado', creado_por: 'x9', creado_ts: viejo }));
  // sobre un registro que existe: vuelve al sello y al estado del respaldo
  await assertSucceeds(setDoc(doc(g, 'data/erp/cuentas/REST-4'), { tercero: 'X', monto: 100, estado: 'Saldado', creado_por: 'g1', creado_ts: serverTimestamp() }));
  await assertFails(setDoc(doc(g, 'data/erp/cuentas/REST-4'), { tercero: 'X', monto: 100, estado: 'Saldado', creado_por: 'x9', creado_ts: viejo }), 'Gerencia no le cambia el sello a un registro que existe');
  await assertSucceeds(setDoc(doc(a, 'data/erp/cuentas/REST-4'), { tercero: 'X', monto: 100, estado: 'Anulado', motivo_anulacion: 'error', creado_por: 'x9', creado_ts: viejo }));
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/egresos/REST-4'), { importe: 100, estado: 'Pagado', creado_por: 'g1', creado_ts: Timestamp.now() }));
  await assertSucceeds(setDoc(doc(a, 'data/erp/egresos/REST-4'), { importe: 100, estado: 'Anulado', motivo_anulacion: 'error', creado_por: 'x9', creado_ts: viejo }));
  // un reparto que no suma 100 % no entra ni con una restauración
  await assertFails(setDoc(doc(a, 'data/erp/egresos/REST-5'), { importe: 100, creado_ts: viejo, imputacion: { shell: { p: 60, m: 60 }, ypf: { p: 30, m: 30 } } }));
  await assertSucceeds(setDoc(doc(a, 'data/erp/egresos/REST-5'), { importe: 100, creado_ts: viejo, imputacion: { shell: { p: 60, m: 60 }, ypf: { p: 40, m: 40 } } }));
});

test('anular pide motivo de al menos 10 letras; reactivar es de Gerencia y Administrador', async () => {
  const t = como('tesoreria', 't1');
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/cuentas/CT-A1'), { tercero: 'X', monto: 100, estado: 'Pendiente' }));
  await assertFails(updateDoc(doc(t, 'data/erp/cuentas/CT-A1'), { estado: 'Anulado' }), 'sin motivo');
  await assertFails(updateDoc(doc(t, 'data/erp/cuentas/CT-A1'), { estado: 'Anulado', motivo_anulacion: 'error' }), 'motivo corto');
  await assertSucceeds(updateDoc(doc(t, 'data/erp/cuentas/CT-A1'), { estado: 'Anulado', motivo_anulacion: 'cargado dos veces', estado_previo: 'Pendiente', anulado_el: '2026-12-16T10:00:00.000Z' }));
  // ya anulado: se le pueden completar datos sin volver a pedir motivo, pero no reactivarlo
  await assertSucceeds(updateDoc(doc(t, 'data/erp/cuentas/CT-A1'), { observaciones: 'ver nota' }));
  await assertFails(updateDoc(doc(t, 'data/erp/cuentas/CT-A1'), { estado: 'Pendiente', anulado_el: '' }), 'Tesorería no reactiva');
  await assertSucceeds(updateDoc(doc(como('gerencia'), 'data/erp/cuentas/CT-A1'), { estado: 'Pendiente', anulado_el: '', motivo_reactivacion: 'se anuló por error' }));
  await assertSucceeds(updateDoc(doc(t, 'data/erp/cuentas/CT-A1'), { estado: 'Anulado', motivo_anulacion: 'ahora sí corresponde' }));
  await assertSucceeds(updateDoc(doc(como('admin'), 'data/erp/cuentas/CT-A1'), { estado: 'Pendiente', anulado_el: '' }));
});

test('ventas por turno y cuotas de un plan se reemplazan al guardar: quien las carga las puede borrar', async () => {
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'data/erp/ventas_fisicas/V1'), { importe: 10 }); await setDoc(doc(c.firestore(), 'data/erp/plan_cuotas/Q1'), { importe: 10 }); });
  await assertSucceeds(deleteDoc(doc(como('tesoreria'), 'data/erp/ventas_fisicas/V1')));
  await assertFails(deleteDoc(doc(como('comercial'), 'data/erp/ventas_fisicas/V1')));
  await assertSucceeds(deleteDoc(doc(como('finanzas'), 'data/erp/plan_cuotas/Q1')));
});

/* ---------- fase 3: cierre de turno, ventas especiales y caja histórica ---------- */
test('turno cerrado: sus ventas no se cargan, cambian ni borran directo contra la base; reabierto (Borrador), sí', async () => {
  const fila = { fecha: '2026-12-10', estacion: 'Shell', turno: 'Mañana', producto: 'Nafta Súper', cantidad: 100, precio: 1500, importe: 150000, estado: 'Registrado' };
  const cierre = 'data/erp/turnos_cierre/2026-12-10-shell-M';
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), 'data/erp/ventas_fisicas/VT1'), fila);
    await setDoc(doc(c.firestore(), 'data/erp/ventas_fisicas/VT-TARDE'), { ...fila, turno: 'Tarde' });
    await setDoc(doc(c.firestore(), 'data/erp/ventas_fisicas/VT-OLMOS'), { ...fila, estacion: 'Olmos' });
    await setDoc(doc(c.firestore(), 'data/erp/ventas_fisicas/VT-DIA'), { fecha: '2026-12-10', estacion: 'Shell', producto: 'Nafta Súper', cantidad: 100, estado: 'Registrado' });
    await setDoc(doc(c.firestore(), cierre), { fecha: '2026-12-10', estacion: 'Shell', turno: 'Mañana', estado: 'Cerrado' });
  });
  const t = como('tesoreria');
  for (const estado of ['Cerrado', 'Con diferencia', 'Revisado']) {
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), cierre), { estado }));
    await assertFails(setDoc(doc(t, 'data/erp/ventas_fisicas/VT2'), { ...fila, producto: 'GNC' }), `alta con el turno «${estado}»`);
    await assertFails(updateDoc(doc(t, 'data/erp/ventas_fisicas/VT1'), { cantidad: 1 }), `cambio con el turno «${estado}»`);
    await assertFails(deleteDoc(doc(t, 'data/erp/ventas_fisicas/VT1')), `baja con el turno «${estado}»`);
    await assertFails(updateDoc(doc(como('gerencia'), 'data/erp/ventas_fisicas/VT1'), { cantidad: 1 }), `Gerencia tampoco, con el turno «${estado}»`);
  }
  // no se puede sacar una fila del turno cerrado cambiándole el turno, ni meter una de otro turno
  await assertFails(updateDoc(doc(t, 'data/erp/ventas_fisicas/VT1'), { turno: 'Noche' }));
  await assertFails(updateDoc(doc(t, 'data/erp/ventas_fisicas/VT-TARDE'), { turno: 'Mañana' }));
  // los otros turnos, las otras estaciones y las cargas anteriores (sin turno) no quedan bloqueados
  await assertSucceeds(updateDoc(doc(t, 'data/erp/ventas_fisicas/VT-TARDE'), { cantidad: 90 }));
  await assertSucceeds(updateDoc(doc(t, 'data/erp/ventas_fisicas/VT-OLMOS'), { cantidad: 90 }));
  await assertSucceeds(updateDoc(doc(t, 'data/erp/ventas_fisicas/VT-DIA'), { cantidad: 90 }));
  // reabierto por el servidor (queda en «Borrador»): se puede corregir
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), cierre), { estado: 'Borrador' }));
  await assertSucceeds(updateDoc(doc(t, 'data/erp/ventas_fisicas/VT1'), { cantidad: 95 }));
  await assertSucceeds(setDoc(doc(t, 'data/erp/ventas_fisicas/VT2'), { ...fila, producto: 'GNC' }));
  await assertSucceeds(deleteDoc(doc(t, 'data/erp/ventas_fisicas/VT2')));
});

test('ventas por turno: una fila se guarda solo con su forma exacta; una carga anterior a los turnos se corrige pero no se mueve ni se repite', async () => {
  const fila = { fecha: '2026-12-12', estacion: 'YPF', turno: 'Tarde', producto: 'Gasoil Euro', cantidad: 100, precio: 1600, importe: 160000, estado: 'Registrado' };
  const t = como('tesoreria');
  await assertSucceeds(setDoc(doc(t, 'data/erp/ventas_fisicas/F1'), fila));
  await assertSucceeds(setDoc(doc(t, 'data/erp/ventas_fisicas/F0'), { ...fila, producto: 'Sin ventas', cantidad: 0, precio: 0, importe: 0, sin_ventas: true, turno: 'Noche' }));
  // otra manera de escribir el mismo turno no entra: el cierre no la vería, pero los resúmenes sí la sumarían
  for (const [que, mal] of [['estación con espacio', { estacion: 'YPF ' }], ['estación en minúsculas', { estacion: 'ypf' }], ['turno en minúsculas', { turno: 'tarde' }], ['sin turno', { turno: '' }],
    ['fecha con hora', { fecha: '2026-12-12T00' }], ['lista de estaciones', { estaciones: ['ypf'] }], ['reparto', { imputacion: { shell: { p: 50, m: 80000 }, ypf: { p: 50, m: 80000 } } }],
    ['producto inventado', { producto: '__proto__' }], ['producto libre', { producto: 'Cliente Inventado SRL' }], ['cantidad negativa', { cantidad: -5 }], ['importe negativo', { importe: -160000 }], ['precio negativo', { precio: -1 }], ['cantidad en texto', { cantidad: '100' }]]) {
    await assertFails(setDoc(doc(t, 'data/erp/ventas_fisicas/F2'), { ...fila, ...mal }), `alta: ${que}`);
    await assertFails(updateDoc(doc(t, 'data/erp/ventas_fisicas/F1'), mal), `cambio: ${que}`);
  }
  const sinTurno = { ...fila }; delete sinTurno.turno;
  await assertFails(setDoc(doc(t, 'data/erp/ventas_fisicas/F3'), sinTurno), 'alta sin turno');
  await assertSucceeds(updateDoc(doc(t, 'data/erp/ventas_fisicas/F1'), { cantidad: 90, importe: 144000 }));
  // todos los productos de la lista del servidor entran (la lista de las reglas está escrita aparte: acá se comprueba que sea la misma)
  let n = 0;
  for (const producto of PRODUCTOS) await assertSucceeds(setDoc(doc(t, `data/erp/ventas_fisicas/PROD-${++n}`), { ...fila, turno: 'Mañana', producto }), producto);
  assert.equal(n, 10);
  // carga anterior a los turnos (sin turno): se le corrige una cifra o se anula; no se mueve de día ni de estación, ni cambia de producto
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/ventas_fisicas/VIEJA'), { fecha: '2026-10-05', estacion: 'Shell', producto: 'Nafta súper', cantidad: 12000, unidad: 'Litros', estado: 'Registrado' }));
  await assertSucceeds(updateDoc(doc(t, 'data/erp/ventas_fisicas/VIEJA'), { cantidad: 11000 }));
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/ventas_fisicas/VIEJA2'), { fecha: '2026-10-06', estacion: 'Shell', producto: 'Nafta súper', cantidad: 9000, unidad: 'Litros', estado: 'Registrado' }));
  await assertSucceeds(updateDoc(doc(t, 'data/erp/ventas_fisicas/VIEJA2'), { estado: 'Anulado', motivo_anulacion: 'Carga duplicada de prueba' }));
  await assertFails(updateDoc(doc(t, 'data/erp/ventas_fisicas/VIEJA2'), { estado: 'Registrado' }), 'reactivar sigue siendo de Gerencia y Administrador');
  await assertFails(updateDoc(doc(t, 'data/erp/ventas_fisicas/VIEJA'), { fecha: '2026-12-12' }));
  await assertFails(updateDoc(doc(t, 'data/erp/ventas_fisicas/VIEJA'), { estacion: 'YPF' }));
  await assertFails(updateDoc(doc(t, 'data/erp/ventas_fisicas/VIEJA'), { producto: 'GNC' }));
  await assertFails(updateDoc(doc(t, 'data/erp/ventas_fisicas/VIEJA'), { cantidad: -1 }));
  // pasarla a un turno (con su forma completa) sí se puede, mientras ese turno esté abierto
  await assertSucceeds(updateDoc(doc(t, 'data/erp/ventas_fisicas/VIEJA'), { turno: 'Mañana', producto: 'Nafta Súper', precio: 1500, importe: 16500000 }));
  // el Administrador conserva la escritura libre, para restaurar un respaldo tal cual estaba
  await assertSucceeds(setDoc(doc(como('admin'), 'data/erp/ventas_fisicas/F4'), { ...sinTurno, producto: 'Nafta súper' }));
});

test('cargo en cuenta corriente de una venta especial: se le anotan gestiones, pero su estado, su importe, su cliente y su factura los cambia solo el servidor', async () => {
  const cargo = { tipo: 'Cobrar', tercero: 'Cliente Inventado SRL', tercero_id: 'CLI-PRUEBA-01', comprobante: 'Venta especial VE-PRUEBA1', estacion: 'Shell', fecha: '2026-12-10', vencimiento: '2026-12-10', monto: 140000, origen: 'venta_especial', origen_id: 'VE-PRUEBA1', estado: 'Pendiente' };
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), 'data/erp/cuentas/CTA-VE-PRUEBA1'), { ...cargo, creado_por: 'u-tesoreria', creado_ts: new Date() }); // recién creado por el servidor a nombre de quien cargó la venta
    await setDoc(doc(c.firestore(), 'data/erp/cuentas/CTA-VE-ANULADO'), { ...cargo, estado: 'Anulado', motivo_anulacion: 'Se anuló la venta especial' });
    await setDoc(doc(c.firestore(), 'data/erp/cuentas/CTA-COMUN'), { tipo: 'Cobrar', tercero: 'Cliente Inventado SRL', monto: 500, estado: 'Pendiente' });
  });
  for (const perfil of ['tesoreria', 'finanzas', 'administracion', 'gerencia']) {
    const db = como(perfil, `u-${perfil}`), ref = doc(db, 'data/erp/cuentas/CTA-VE-PRUEBA1');
    await assertFails(deleteDoc(ref), `${perfil} lo descarta`);
    await assertFails(updateDoc(ref, { estado: 'Anulado', motivo_anulacion: 'Motivo de prueba largo' }), `${perfil} lo anula`);
    await assertFails(updateDoc(ref, { monto: 1 }), `${perfil} cambia el importe`);
    await assertFails(updateDoc(ref, { tercero: 'Otro Cliente', tercero_id: 'CLI-OTRO-02' }), `${perfil} cambia el cliente`);
    await assertFails(updateDoc(ref, { estacion: 'YPF' }), `${perfil} cambia la estación`);
    await assertFails(updateDoc(ref, { origen: '' }), `${perfil} le quita el origen`);
    await assertFails(updateDoc(doc(db, 'data/erp/cuentas/CTA-VE-ANULADO'), { estado: 'Pendiente' }), `${perfil} lo reactiva`);
    // nadie arma desde la pantalla un cargo «de venta especial», ni convierte uno común
    await assertFails(setDoc(doc(db, `data/erp/cuentas/CTA-VE-FALSO-${perfil}`), cargo), `${perfil} inventa un cargo de venta`);
    await assertFails(updateDoc(doc(db, 'data/erp/cuentas/CTA-COMUN'), { origen: 'venta_especial' }), `${perfil} convierte un cargo común`);
    // ni lo da por cobrado o por facturado, ni lo vuelve a «Pendiente» para facturarlo o cobrarlo otra vez: eso lo hace el servidor
    await assertFails(updateDoc(ref, { estado: 'Saldado', fecha_cobro: '2026-12-15' }), `${perfil} lo da por cobrado`);
    await assertFails(updateDoc(ref, { estado: 'Facturado', comprobante_id: 'FAC-INVENTADO1' }), `${perfil} lo da por facturado`);
    await assertFails(updateDoc(ref, { pendiente_facturar: false }), `${perfil} lo saca de pendientes de facturar`);
    await assertFails(updateDoc(ref, { saldado_con: 'COB-INVENTADO1' }), `${perfil} le inventa un cobro`);
    // las gestiones de cobro sí
    await assertSucceeds(updateDoc(ref, { observaciones: `gestión de cobro de ${perfil}`, vencimiento: '2026-12-20' }));
  }
  // un cargo ya facturado por el servidor tampoco vuelve a «Pendiente» desde la pantalla
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/cuentas/CTA-VE-FACTURADO'), { ...cargo, estado: 'Facturado', comprobante_id: 'FAC-PRUEBA0001', pendiente_facturar: false }));
  for (const perfil of ['tesoreria', 'finanzas', 'administracion', 'gerencia']) {
    await assertFails(updateDoc(doc(como(perfil, `u-${perfil}`), 'data/erp/cuentas/CTA-VE-FACTURADO'), { estado: 'Pendiente' }), `${perfil} lo vuelve a pendiente`);
    await assertFails(updateDoc(doc(como(perfil, `u-${perfil}`), 'data/erp/cuentas/CTA-VE-FACTURADO'), { estado: 'Pendiente', pendiente_facturar: true, comprobante_id: '' }), `${perfil} le borra la factura`);
  }
  await assertSucceeds(updateDoc(doc(como('admin'), 'data/erp/cuentas/CTA-VE-FACTURADO'), { estado: 'Pendiente', pendiente_facturar: true }));
  // un cargo común sigue con la regla de siempre: se anula con motivo
  await assertSucceeds(updateDoc(doc(como('tesoreria'), 'data/erp/cuentas/CTA-COMUN'), { estado: 'Anulado', motivo_anulacion: 'Motivo de prueba largo' }));
});

test('caja histórica, cierres de turno y ventas especiales: se leen por área y los escribe solo el servidor (o el Administrador al restaurar)', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), 'data/erp/caja/C1'), { fecha: '2026-12-01', importe: 100, estado: 'Registrado' });
    await setDoc(doc(c.firestore(), 'data/erp/turnos_cierre/2026-12-11-shell-M'), { fecha: '2026-12-11', estacion: 'Shell', turno: 'Mañana', estado: 'Con diferencia', diferencia: 50000 });
    await setDoc(doc(c.firestore(), 'data/erp/ventas_especiales/VE-AAAA'), { fecha: '2026-12-11', estacion: 'Shell', importe: 100, estado: 'Registrada' });
  });
  for (const perfil of ['tesoreria', 'gerencia']) {
    const db = como(perfil);
    for (const ruta of ['data/erp/caja/C1', 'data/erp/turnos_cierre/2026-12-11-shell-M', 'data/erp/ventas_especiales/VE-AAAA']) {
      await assertSucceeds(getDoc(doc(db, ruta)));
      await assertFails(updateDoc(doc(db, ruta), { estado: 'Revisado' }), `${perfil} cambia ${ruta}`);
      await assertFails(deleteDoc(doc(db, ruta)), `${perfil} borra ${ruta}`);
    }
    await assertFails(setDoc(doc(db, `data/erp/caja/C-${perfil}`), { fecha: '2026-12-01', importe: 100, estado: 'Registrado' }));
    await assertFails(setDoc(doc(db, `data/erp/turnos_cierre/2026-12-12-shell-M-${perfil}`), { estado: 'Cerrado' }));
    await assertFails(setDoc(doc(db, `data/erp/ventas_especiales/VE-${perfil}`), { importe: 1, estado: 'Registrada' }));
  }
  await assertSucceeds(updateDoc(doc(como('admin'), 'data/erp/turnos_cierre/2026-12-11-shell-M'), { observaciones: 'restaurado' }));
  for (const ruta of ['data/erp/caja/C1', 'data/erp/turnos_cierre/2026-12-11-shell-M', 'data/erp/ventas_especiales/VE-AAAA']) await assertFails(getDoc(doc(como('rrhh'), ruta)), `RRHH lee ${ruta}`);
  // Comercial ve las ventas (por turno y especiales) pero no los cierres: ni uno suelto ni la lista
  await assertSucceeds(getDoc(doc(como('comercial'), 'data/erp/ventas_especiales/VE-AAAA')));
  await assertSucceeds(getDocs(collection(como('comercial'), 'data/erp/ventas_fisicas')));
  await assertFails(getDoc(doc(como('comercial'), 'data/erp/turnos_cierre/2026-12-11-shell-M')), 'Comercial lee un cierre');
  await assertFails(getDocs(collection(como('comercial'), 'data/erp/turnos_cierre')), 'Comercial lista los cierres');
  await assertSucceeds(getDocs(collection(como('operaciones'), 'data/erp/turnos_cierre')));
});

test('Clientes y Proveedores: la ficha se da de alta y se identifica por el servidor; el seguimiento se sigue cargando directo', async () => {
  const base = { razon_social: 'Lubricantes del Sur SRL', cuit: '30-71234567-1', cuit_n: '30712345671', condicion_iva: 'Responsable inscripto', estaciones: ['shell'], estacion: 'Shell', contacto: 'Mario', estado: 'Activo', cbu: '', alias: '', titular: '' };
  for (const col of ['clientes', 'proveedores']) {
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/${col}/M1`), base));
    for (const perfil of ['gerencia', 'administracion', 'comercial', 'finanzas', 'tesoreria']) {
      const db = como(perfil, `m-${perfil}`);
      // alta directa: nadie, salvo el Administrador (para restaurar un respaldo)
      await assertFails(setDoc(doc(db, `data/erp/${col}/M-${perfil}`), { ...base, creado_por: `m-${perfil}`, creado_ts: serverTimestamp() }));
      // los datos que identifican a la ficha y los datos para transferir no se cambian directo contra la base
      for (const campo of ['razon_social', 'cuit', 'cuit_n', 'condicion_iva', 'cbu', 'alias', 'titular', 'datos_bancarios']) await assertFails(updateDoc(doc(db, `data/erp/${col}/M1`), { [campo]: 'otro valor' }), `${perfil} · ${col} · ${campo}`);
      await assertFails(updateDoc(doc(db, `data/erp/${col}/M1`), { cbu_historial: [{ cbu: '0000000000000000000000' }] }));
      await assertFails(updateDoc(doc(db, `data/erp/${col}/M1`), { observaciones: 'con un CBU de contrabando', cbu: '0170099220000067797370' }));
      // el seguimiento, las notas, el límite, los adjuntos y la baja siguen como siempre
      await assertSucceeds(updateDoc(doc(db, `data/erp/${col}/M1`), { notas: [{ texto: 'llamado' }], ultimo_contacto: '2026-12-01', limite_credito: 500000, adjuntos: [], modificado_por: `m-${perfil}` }));
      await assertSucceeds(updateDoc(doc(db, `data/erp/${col}/M1`), { estado: 'Inactivo', motivo_baja: 'dejó de operar con el grupo' }));
      await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/${col}/M1`), base));
    }
    for (const perfil of ['operaciones', 'rrhh', 'contador', 'consulta']) await assertFails(updateDoc(doc(como(perfil), `data/erp/${col}/M1`), { notas: [] }), `${perfil} no edita ${col}`);
    await assertSucceeds(setDoc(doc(como('admin'), `data/erp/${col}/M-admin`), base)); // restaurar un respaldo
    await assertSucceeds(updateDoc(doc(como('admin'), `data/erp/${col}/M-admin`), { razon_social: 'Nombre repuesto de un respaldo' }));
  }
  assert.equal(FICHA_SERVIDOR.includes('cbu'), true);
});

test('Oportunidades (pantalla retirada): lo cargado queda congelado, lo leen los perfiles generales y nadie lo carga', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/oportunidades/O1'), { titulo: 'Flota de camiones', cliente: 'Cliente Prueba SRL', monto: 900000, estado: 'Abierta' }));
  for (const perfil of ['admin', 'gerencia', 'consulta']) await assertSucceeds(getDoc(doc(como(perfil), 'data/erp/oportunidades/O1')));
  for (const perfil of ['comercial', 'administracion', 'finanzas', 'tesoreria', 'operaciones', 'rrhh', 'contador']) await assertFails(getDoc(doc(como(perfil), 'data/erp/oportunidades/O1')), perfil);
  for (const perfil of ['gerencia', 'comercial', 'consulta']) {
    await assertFails(setDoc(doc(como(perfil), `data/erp/oportunidades/O-${perfil}`), { titulo: 'Nueva', monto: 1 }));
    await assertFails(updateDoc(doc(como(perfil), 'data/erp/oportunidades/O1'), { etapa: 'Ganada' }));
  }
  await assertSucceeds(setDoc(doc(como('admin'), 'data/erp/oportunidades/O2'), { titulo: 'Repuesta de un respaldo', monto: 1 }));
});

test('precios de cartel: los cambia Comercial; Tesorería los lee para cargar el turno y no los cambia', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/precios/P1'), { producto: 'Nafta Súper', estacion: 'Shell', precio: 1500, fecha_vigencia: '2026-12-01', estado: 'Vigente' }));
  await assertSucceeds(getDoc(doc(como('tesoreria'), 'data/erp/precios/P1')));
  await assertFails(updateDoc(doc(como('tesoreria'), 'data/erp/precios/P1'), { precio: 1 }));
  await assertSucceeds(updateDoc(doc(como('comercial'), 'data/erp/precios/P1'), { precio: 1550 }));
  await assertFails(getDoc(doc(como('rrhh'), 'data/erp/precios/P1')));
});

/* ---------- fase 1: reparto de un importe entre estaciones ---------- */
test('reparto entre estaciones: tiene que sumar 100 % y el importe del registro, también directo contra la base', async () => {
  const g = como('gerencia'), a = como('admin');
  const e = (imputacion, extra) => ({ tercero: 'Proveedor X', monto: 1800000, estacion: 'Tolosa 50 % · Olmos 50 %', imputacion, ...extra });
  const mitades = { tolosa: { p: 50, m: 900000 }, olmos: { p: 50, m: 900000 } };
  await assertSucceeds(setDoc(doc(g, 'data/erp/cuentas/R1'), e(mitades)));
  // tres partes con decimales (enteros y decimales mezclados)
  await assertSucceeds(setDoc(doc(g, 'data/erp/cuentas/R2'), { tercero: 'Proveedor X', monto: 100, imputacion: { shell: { p: 33.33, m: 33.33 }, ypf: { p: 33.33, m: 33.33 }, tolosa: { p: 33.34, m: 33.34 } } }));
  await assertSucceeds(setDoc(doc(g, 'data/erp/cuentas/R3'), { tercero: 'Proveedor X', monto: 1000.01, imputacion: { shell: { p: 25, m: 250 }, ypf: { p: 25, m: 250 }, tolosa: { p: 25, m: 250 }, olmos: { p: 25, m: 250.01 } } }));
  // no suma 100 %
  await assertFails(setDoc(doc(g, 'data/erp/cuentas/R4'), e({ tolosa: { p: 50, m: 900000 }, olmos: { p: 49.99, m: 900000 } })));
  await assertFails(setDoc(doc(g, 'data/erp/cuentas/R5'), e({ tolosa: { p: 60, m: 900000 }, olmos: { p: 50, m: 900000 } })));
  // los importes no suman el total
  await assertFails(setDoc(doc(g, 'data/erp/cuentas/R6'), e({ tolosa: { p: 50, m: 900000 }, olmos: { p: 50, m: 899999 } })));
  await assertFails(setDoc(doc(g, 'data/erp/cuentas/R7'), e(mitades, { monto: 1800001 })));
  // una estación que no existe, una sola estación, porcentaje en cero, valores en texto
  await assertFails(setDoc(doc(g, 'data/erp/cuentas/R8'), e({ tolosa: { p: 50, m: 900000 }, grupo: { p: 50, m: 900000 } })));
  await assertFails(setDoc(doc(g, 'data/erp/cuentas/R9'), e({ tolosa: { p: 100, m: 1800000 } })));
  await assertFails(setDoc(doc(g, 'data/erp/cuentas/R10'), e({ tolosa: { p: 100, m: 1800000 }, olmos: { p: 0, m: 0 } })));
  await assertFails(setDoc(doc(g, 'data/erp/cuentas/R11'), e({ tolosa: { p: '50', m: 900000 }, olmos: { p: 50, m: 900000 } })));
  await assertFails(setDoc(doc(g, 'data/erp/cuentas/R12'), e('Tolosa y Olmos')));
  // al modificar vale lo mismo: no se puede cambiar el importe y dejar el reparto viejo, ni desarmar el reparto
  await assertFails(updateDoc(doc(g, 'data/erp/cuentas/R1'), { monto: 2000000 }));
  await assertFails(updateDoc(doc(g, 'data/erp/cuentas/R1'), { imputacion: { tolosa: { p: 70, m: 900000 }, olmos: { p: 50, m: 900000 } } }));
  await assertSucceeds(updateDoc(doc(g, 'data/erp/cuentas/R1'), { monto: 2000000, imputacion: { tolosa: { p: 50, m: 1000000 }, olmos: { p: 50, m: 1000000 } } }));
  await assertSucceeds(updateDoc(doc(g, 'data/erp/cuentas/R1'), { imputacion: null, estacion: 'Tolosa' })); // vuelve a una sola estación
  // cada colección con su campo de importe. Las que guarda el servidor (comprobantes, gastos, órdenes) se prueban con el
  // Administrador, que las escribe al restaurar un respaldo: el reparto se le exige igual
  const dos = (t) => ({ shell: { p: 50, m: t / 2 }, ypf: { p: 50, m: t / 2 } });
  await assertSucceeds(setDoc(doc(a, 'data/erp/facturas/R-F'), { tercero: 'Proveedor X', fecha: '2026-12-01', total: 200, imputacion: dos(200) }));
  await assertFails(setDoc(doc(a, 'data/erp/facturas/R-F2'), { tercero: 'Proveedor X', fecha: '2026-12-01', total: 200, monto: 300, imputacion: dos(300) }), 'el reparto de un comprobante se mide contra «total»');
  await assertSucceeds(setDoc(doc(a, 'data/erp/egresos/R-E'), { importe: 200, imputacion: dos(200) }));
  await assertFails(setDoc(doc(a, 'data/erp/egresos/R-E2'), { importe: 200, total: 300, monto: 300, imputacion: dos(300) }), 'el reparto de un gasto se mide contra «importe»');
  await assertFails(updateDoc(doc(a, 'data/erp/egresos/R-E'), { importe: 500 }), 'ni el Administrador cambia el importe y deja el reparto viejo');
  await assertSucceeds(setDoc(doc(a, 'data/erp/ordenes_compra/R-O'), { monto: 300, imputacion: dos(300) }));
  await assertFails(setDoc(doc(a, 'data/erp/ordenes_compra/R-O2'), { monto: 300, total: 200, imputacion: dos(200) }), 'el reparto de una orden se mide contra «monto»');
  await assertSucceeds(setDoc(doc(g, 'data/erp/contratos/R-C'), { monto: 300, imputacion: dos(300) }));
  await assertFails(setDoc(doc(g, 'data/erp/contratos/R-C2'), { monto: 300, imputacion: dos(200) }));
  await assertSucceeds(setDoc(doc(a, 'data/erp/vencimientos/R-V'), { monto: 300, imputacion: dos(300) }));
  await assertFails(setDoc(doc(a, 'data/erp/vencimientos/R-V2'), { monto: 300, importe: 200, imputacion: dos(200) }));
  // las que no admiten reparto lo rechazan (y sin el reparto, el mismo registro entra)
  const chq = { beneficiario: 'X', importe: 500, fecha_pago: '2026-12-20' };
  await assertFails(setDoc(doc(a, 'data/erp/cheques/R-Q'), { ...chq, imputacion: dos(500) }));
  await assertSucceeds(setDoc(doc(a, 'data/erp/cheques/R-Q'), chq));
  await assertFails(setDoc(doc(a, 'data/erp/pagos_prov/R-P'), { importe: 500, imputacion: dos(500) }));
  await assertSucceeds(setDoc(doc(a, 'data/erp/pagos_prov/R-P'), { importe: 500 }));
  await assertFails(setDoc(doc(a, 'data/erp/seguros/R-S'), { nombre: 'Póliza inventada', monto: 500, imputacion: dos(500) }));
  await assertSucceeds(setDoc(doc(a, 'data/erp/seguros/R-S'), { nombre: 'Póliza inventada', monto: 500 }));
  await assertFails(setDoc(doc(a, 'data/erp/clientes/R-K'), { razon_social: 'X', imputacion: { shell: { p: 50, m: 0 }, ypf: { p: 50, m: 0 } } }));
  await assertSucceeds(setDoc(doc(a, 'data/erp/clientes/R-K'), { razon_social: 'X' }));
});

/* ---------- fase 1: espacio reservado y fotos de datos ---------- */
test('espacio reservado: se lee solo con la habilitación individual, sea cual sea el perfil, y no se escribe desde la pantalla', async () => {
  const con = (role, uid = `r-${role}`) => env.authenticatedContext(uid, { role, reservado: true }).firestore();
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), 'data/erp/black_cheques/B0'), { importe: 1 });
    await setDoc(doc(c.firestore(), 'data/erp/black_historial/BH0'), { usuario: 'h1', accion: 'Alta' });
    // la habilitación también está en la ficha del usuario, que escribe solo el servidor
    for (const perfil of PERFILES) await setDoc(doc(c.firestore(), `usuarios/r-${perfil}`), { perfil, activo: true, reservado: true });
    await setDoc(doc(c.firestore(), 'usuarios/quitada'), { perfil: 'admin', activo: true, reservado: false });
    await setDoc(doc(c.firestore(), 'usuarios/p'), { perfil: 'admin', activo: true, reservado: true });
    await setDoc(doc(c.firestore(), 'usuarios/baja'), { perfil: 'gerencia', activo: false, reservado: true });
  });
  for (const perfil of PERFILES) {
    await assertFails(getDoc(doc(como(perfil), 'data/erp/black_cheques/B0')), `${perfil} sin habilitación`);
    await assertFails(getDocs(collection(como(perfil), 'data/erp/black_cheques')));
    await assertFails(getDocs(collection(como(perfil), 'data/erp/black_historial')));
    await assertFails(setDoc(doc(como(perfil), `data/erp/black_cheques/x-${perfil}`), { importe: 1 }));
    await assertFails(setDoc(doc(como(perfil, 'u9'), `data/erp/black_historial/x-${perfil}`), { usuario: 'u9', accion: 'Alta' }));
    // con la habilitación se lee…
    await assertSucceeds(getDoc(doc(con(perfil), 'data/erp/black_cheques/B0')));
    await assertSucceeds(getDocs(collection(con(perfil), 'data/erp/black_cheques')));
    await assertSucceeds(getDocs(collection(con(perfil), 'data/erp/black_historial')));
    // …pero no se escribe desde la pantalla: ni cheques ni historial, ni siquiera el Administrador (lo hace el servidor, functions/black.js)
    await assertFails(setDoc(doc(con(perfil), `data/erp/black_cheques/y-${perfil}`), { importe: 1 }));
    await assertFails(updateDoc(doc(con(perfil), 'data/erp/black_cheques/B0'), { importe: 2 }));
    await assertFails(deleteDoc(doc(con(perfil), 'data/erp/black_cheques/B0')));
    await assertFails(setDoc(doc(con(perfil), `data/erp/black_historial/y-${perfil}`), { usuario: `r-${perfil}`, accion: 'Alta' }));
    await assertFails(updateDoc(doc(con(perfil), 'data/erp/black_historial/BH0'), { accion: 'x' }));
    await assertFails(deleteDoc(doc(con(perfil), 'data/erp/black_historial/BH0')));
  }
  // la marca de la credencial sola no alcanza: tiene que estar también en la ficha del usuario
  // (una habilitación quitada deja de valer en el momento, aunque la credencial vieja siga viva)
  await assertFails(getDoc(doc(con('admin', 'quitada'), 'data/erp/black_cheques/B0')));
  await assertFails(getDocs(collection(con('admin', 'quitada'), 'data/erp/black_cheques')));
  await assertFails(getDoc(doc(con('admin', 'sin-ficha'), 'data/erp/black_cheques/B0')));
  // una persona dada de baja tampoco lee, aunque conserve la marca en la ficha y su credencial siga viva
  await assertFails(getDoc(doc(con('gerencia', 'baja'), 'data/erp/black_cheques/B0')));
  await assertFails(getDocs(collection(con('gerencia', 'baja'), 'data/erp/black_historial')));
  // los testigos del servidor (primera habilitación, orden de las cargas) no se leen ni se escriben desde la pantalla
  for (const t of ['black_inicio', 'black_testigo', 'black_respaldo']) {
    await assertFails(getDoc(doc(con('admin'), `privado/${t}`)));
    await assertFails(setDoc(doc(con('admin'), `privado/${t}`), { iniciado: false }));
    await assertFails(deleteDoc(doc(con('admin'), `privado/${t}`)));
  }
  // con contraseña provisoria la habilitación tampoco alcanza
  await assertFails(getDoc(doc(env.authenticatedContext('p', { role: 'admin', reservado: true, temp: true }).firestore(), 'data/erp/black_cheques/B0')));
  // y nadie se pone la marca en su propia ficha
  await assertFails(setDoc(doc(como('admin', 'quitada'), 'usuarios/quitada'), { perfil: 'admin', activo: true, reservado: true }));
  await assertFails(updateDoc(doc(como('admin', 'quitada'), 'usuarios/quitada'), { reservado: true }));
});

test('fotos de datos: las escribe solo el servidor; las leen Administrador y Gerencia', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'fotos/f1'), { huella: 'abc' }));
  await assertSucceeds(getDoc(doc(como('admin'), 'fotos/f1')));
  await assertSucceeds(getDocs(collection(como('gerencia'), 'fotos')));
  await assertFails(getDoc(doc(como('consulta'), 'fotos/f1')));
  await assertFails(getDoc(doc(como('contador'), 'fotos/f1')));
  await assertFails(setDoc(doc(como('admin'), 'fotos/f2'), { huella: 'x' }));
});

test('historial: solo se agrega a nombre propio; auditoría la lee Gerencia y no Consulta', async () => {
  const g = como('gerencia', 'u1');
  await assertSucceeds(setDoc(doc(g, 'data/erp/historial/H1'), { usuario: 'u1', accion: 'Alta' }));
  await assertFails(setDoc(doc(g, 'data/erp/historial/H2'), { usuario: 'otro', accion: 'Alta' }));
  await assertFails(updateDoc(doc(g, 'data/erp/historial/H1'), { accion: 'x' }));
  await assertSucceeds(getDocs(collection(g, 'auditoria')));
  await assertFails(getDocs(collection(como('consulta'), 'auditoria')));
  await assertFails(setDoc(doc(como('admin'), 'auditoria/A1'), { x: 1 }));
});

test('configuración y claves privadas', async () => {
  await assertFails(setDoc(doc(como('gerencia'), 'data/erp/config/avisos'), { a: 1 }));
  await assertSucceeds(setDoc(doc(como('admin'), 'data/erp/config/avisos'), { a: 1 }));
  await assertFails(getDoc(doc(como('admin'), 'privado/ia')));
  assert.ok(true);
});

/* ---------- los diez perfiles: cada uno contra cada colección, según functions/lib/permisos.js ---------- */
const { PERFILES, GENERALES, COLECCION_AREA, CONGELADAS, PLANILLA_AREAS, FICHA_SERVIDOR, puedeLeer, puedeEditar, puedeCrear, puedeLeerPlanilla } = await import('../functions/lib/permisos.js');
const sinReglas = (f) => env.withSecurityRulesDisabled((c) => f(c.firestore()));
// lo mínimo que piden las reglas para dar de alta en cada colección
const ALTA = {
  facturas: factura,
  cheques: { beneficiario: 'X', importe: 500, fecha_pago: '2026-12-20', direccion: 'Emitido' },
  pagos_prov: { importe: 100 }, egresos: { importe: 100 },
  cuentas: { tercero: 'X', monto: 100 },
  ventas_fisicas: { fecha: '2026-11-02', estacion: 'Olmos', turno: 'Noche', producto: 'GNC', cantidad: 10, precio: 700, importe: 7000, estado: 'Registrado' },
  prestamos: { banco: 'Banco Uno', capital: 1000 },
  lineas_credito: { banco: 'Banco Uno', tipo: 'VN', autorizado: 1000 },
};
const ejemplo = (col) => ALTA[col] || { nombre: 'registro de prueba' };
const SE_REEMPLAZAN = ['ventas_fisicas', 'plan_cuotas']; // detalle que se vuelve a escribir al guardar la carga
const debe = (ok, p) => (ok ? assertSucceeds(p) : assertFails(p));

for (const perfil of PERFILES) {
  test(`${perfil}: lee y escribe solo las colecciones de sus áreas; lo congelado lo leen los perfiles generales y lo escribe solo Administrador`, async () => {
    const db = como(perfil, `u-${perfil}`);
    for (const col of [...Object.keys(COLECCION_AREA), ...CONGELADAS]) {
      if (CONGELADAS.includes(col)) { assert.equal(puedeLeer(perfil, col), GENERALES.includes(perfil), `${perfil} lee ${col}`); assert.equal(puedeEditar(perfil, col), perfil === 'admin', `${perfil} edita ${col}`); }
      await sinReglas((f) => setDoc(doc(f, `data/erp/${col}/base`), ejemplo(col)));
      const lee = puedeLeer(perfil, col), edita = puedeEditar(perfil, col);
      await debe(lee, getDoc(doc(db, `data/erp/${col}/base`)));
      await debe(lee, getDocs(collection(db, `data/erp/${col}`)));
      await debe(puedeCrear(perfil, col), setDoc(doc(db, `data/erp/${col}/nuevo-${perfil}`), ejemplo(col))); // la ficha de un cliente o de un proveedor la da de alta el servidor
      await debe(edita, updateDoc(doc(db, `data/erp/${col}/base`), { observaciones: 'editado' }));
      // un registro que no es propio y reciente lo borra solo Administrador (el resto anula o da de baja)
      await debe(edita && (perfil === 'admin' || SE_REEMPLAZAN.includes(col)), deleteDoc(doc(db, `data/erp/${col}/base`)));
      await sinReglas((f) => deleteDoc(doc(f, `data/erp/${col}/nuevo-${perfil}`)));
    }
  });

  test(`${perfil}: configuración, avisos, historial y registros del servidor`, async () => {
    const uid = `u-${perfil}`, db = como(perfil, uid), general = GENERALES.includes(perfil);
    await sinReglas(async (f) => {
      await setDoc(doc(f, 'data/erp/config/avisos'), { amarillo_dias: 7 });
      await setDoc(doc(f, 'data/erp/historial/h0'), { usuario: 'otro', accion: 'Alta' });
      await setDoc(doc(f, 'sistema/respaldo'), { ok: true });
      await setDoc(doc(f, `usuarios/${uid}`), { nombre: 'Prueba', perfil });
    });
    await assertSucceeds(getDoc(doc(db, 'data/erp/config/avisos')));
    await debe(perfil === 'admin', setDoc(doc(db, 'data/erp/config/avisos'), { amarillo_dias: 5 }));
    await debe(perfil !== 'consulta', setDoc(doc(db, `data/erp/notif_estado/n-${perfil}`), { estado: 'Leída', usuario: uid }));
    await assertSucceeds(getDocs(collection(db, 'data/erp/notif_estado')));
    await debe(general, getDocs(collection(db, 'data/erp/historial')));
    await debe(perfil !== 'consulta', setDoc(doc(db, `data/erp/historial/h-${perfil}`), { usuario: uid, accion: 'Alta' }));
    await assertFails(setDoc(doc(db, `data/erp/historial/h2-${perfil}`), { usuario: 'otra-persona', accion: 'Alta' }));
    await assertFails(updateDoc(doc(db, 'data/erp/historial/h0'), { accion: 'cambiada' }));
    await assertFails(deleteDoc(doc(db, 'data/erp/historial/h0')));
    await debe(general, getDoc(doc(db, 'sistema/respaldo')));
    await debe(perfil === 'admin' || perfil === 'gerencia', getDocs(collection(db, 'auditoria')));
    await debe(perfil === 'admin', getDocs(collection(db, 'accesos')));
    await assertSucceeds(getDocs(collection(db, 'usuarios')));
    await assertFails(setDoc(doc(db, `usuarios/${uid}`), { perfil: 'admin' }));
    await assertFails(getDoc(doc(db, 'privado/ia')));
    // una colección que no está en la tabla queda cerrada para los perfiles por área
    await debe(general, getDocs(collection(db, 'data/erp/coleccion_nueva')));
    await debe(perfil === 'admin' || perfil === 'gerencia', setDoc(doc(db, `data/erp/coleccion_nueva/x-${perfil}`), { a: 1 }));
  });

  test(`${perfil}: planillas de sus áreas, también las que vienen partidas`, async () => {
    const db = como(perfil, `u-${perfil}`), general = GENERALES.includes(perfil);
    for (const id of [...Object.keys(PLANILLA_AREAS), 'planilla_sin_clasificar']) {
      await sinReglas(async (f) => { await setDoc(doc(f, `datasets/${id}`), { rows: [], partes: 2 }); await setDoc(doc(f, `datasets/${id}__2`), { rows: [], parte_de: id, parte: 2 }); });
      const lee = puedeLeerPlanilla(perfil, id);
      await debe(lee, getDoc(doc(db, `datasets/${id}`)));
      await debe(lee, getDoc(doc(db, `datasets/${id}__2`)));
      await debe(perfil === 'admin' && !id.startsWith('drive_'), setDoc(doc(db, `datasets/${id}`), { rows: [] }));
    }
    await debe(general, getDocs(collection(db, 'datasets')));
  });
}

test('con contraseña provisoria un perfil por área tampoco lee nada', async () => {
  const db = env.authenticatedContext('t2', { role: 'rrhh', temp: true }).firestore();
  await assertFails(getDoc(doc(db, 'data/erp/legajos/base')));
  await assertFails(getDoc(doc(db, 'datasets/drive_archivos')));
  await assertFails(getDoc(doc(env.authenticatedContext('t3', { role: 'inventado' }).firestore(), 'data/erp/config/avisos')));
});

/* ---------- fase 1: fechas e importes vacíos, recibos de haberes ---------- */
test('al editar, una fecha o un importe pueden quedar vacíos, pero no con el tipo equivocado', async () => {
  const db = como('gerencia');
  await assertSucceeds(setDoc(doc(db, 'data/erp/cuentas/CV1'), cuenta));
  await assertSucceeds(updateDoc(doc(db, 'data/erp/cuentas/CV1'), { vencimiento: null, vence: null, fecha_cobro: '', fecha_pago: '', neto: null, iva: '' }));
  await assertFails(updateDoc(doc(db, 'data/erp/cuentas/CV1'), { vencimiento: 20261220 }), 'fecha como número');
  await assertFails(updateDoc(doc(db, 'data/erp/cuentas/CV1'), { vencimiento: '20/12/2026' }), 'fecha en otro formato');
  await assertFails(updateDoc(doc(db, 'data/erp/cuentas/CV1'), { vence: '20/12/2026' }), 'la otra fecha de vencimiento, en otro formato');
  await assertFails(updateDoc(doc(db, 'data/erp/cuentas/CV1'), { neto: '1000' }), 'importe en texto');
  await assertFails(updateDoc(doc(db, 'data/erp/cuentas/CV1'), { estado: 5 }), 'estado que no es texto');
  // lo mismo vale para el Administrador cuando restaura un comprobante
  const a = como('admin');
  await assertSucceeds(setDoc(doc(a, 'data/erp/facturas/FV1'), factura));
  await assertSucceeds(updateDoc(doc(a, 'data/erp/facturas/FV1'), { vence: null, fecha_pago: '', neto: null, iva: '' }));
  await assertFails(updateDoc(doc(a, 'data/erp/facturas/FV1'), { vence: '20/12/2026' }));
  await assertFails(updateDoc(doc(a, 'data/erp/facturas/FV1'), { total: 'mil' }));
  // el reparto también revisa el tipo de cada parte
  await assertFails(setDoc(doc(db, 'data/erp/cuentas/RV1'), { tercero: 'X', monto: 100, imputacion: { tolosa: 50, olmos: { p: 100, m: 100 } } }), 'una parte que no es porcentaje + importe');
  await assertFails(setDoc(doc(db, 'data/erp/cuentas/RV2'), { tercero: 'X', monto: 100, imputacion: { tolosa: { p: 50, m: -50 }, olmos: { p: 50, m: 150 } } }), 'importe negativo en una parte');
});

test('recibos de haberes (fase 8): los lee RRHH, el Contador, Gerencia y el Administrador; no los escribe nadie directo; el Contador no ve otras áreas', async () => {
  const recibo = { legajo_id: 'L-1', periodo: '2026-11', tipo: 'Mensual', neto: 1000 };
  // los escribe solo el servidor (guardarRecibo): ningún perfil, tampoco quien los carga, los escribe directo en la base
  for (const perfil of ['contador', 'rrhh', 'gerencia', 'administracion', 'finanzas', 'tesoreria', 'operaciones', 'comercial', 'consulta']) {
    await assertFails(setDoc(doc(como(perfil), `data/erp/recibos/RH-${perfil}`), recibo), `${perfil} no escribe recibos directo`);
    await assertFails(setDoc(doc(como(perfil), `data/erp/haberes_totales/202611_shell-${perfil}`), { netos: 1 }), `${perfil} no escribe totales`);
    await assertFails(setDoc(doc(como(perfil), `data/erp/haberes_periodos/2026-11-${perfil}`), { estado: 'Cerrado' }), `${perfil} no cierra períodos directo`);
  }
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), 'data/erp/recibos/RH1'), recibo);
    await setDoc(doc(c.firestore(), 'data/erp/haberes_totales/202611_shell'), { netos: 1000 });
  });
  for (const perfil of ['contador', 'rrhh', 'gerencia', 'admin']) await assertSucceeds(getDoc(doc(como(perfil), 'data/erp/recibos/RH1')));
  for (const perfil of ['administracion', 'finanzas', 'tesoreria', 'operaciones', 'comercial', 'consulta']) await assertFails(getDoc(doc(como(perfil), 'data/erp/recibos/RH1')), `${perfil} no lee recibos`);
  // los totales sin nombres los lee quien lee Gastos; RRHH y el Contador no
  for (const perfil of ['finanzas', 'tesoreria', 'administracion', 'consulta', 'gerencia']) await assertSucceeds(getDoc(doc(como(perfil), 'data/erp/haberes_totales/202611_shell')));
  for (const perfil of ['contador', 'rrhh', 'operaciones', 'comercial']) await assertFails(getDoc(doc(como(perfil), 'data/erp/haberes_totales/202611_shell')), `${perfil} no lee los totales`);
  // el Contador entra solo a RRHH: lee legajos, no los modifica, y no ve nada de otras áreas
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/legajos/LG1'), { nombre: 'Persona de prueba' }));
  await assertSucceeds(getDoc(doc(como('contador'), 'data/erp/legajos/LG1')));
  await assertFails(updateDoc(doc(como('contador'), 'data/erp/legajos/LG1'), { nombre: 'Otro' }));
  await assertFails(getDoc(doc(como('contador'), 'data/erp/facturas/F0')));
});

/* ---------- fase 5: gastos, compras y pagos, facturación y cuentas corrientes ---------- */
const { leeArea, PROTEGIDAS, MAESTROS_SERVIDOR } = await import('../functions/lib/permisos.js');
const FASE5 = {
  facturas: { tipo: 'Recibida', clase: 'Factura', letra: 'A', pv: '00002', nro: '00000500', clave: 'R-30000000001-FCA-00002-00000500', tercero: 'Proveedor Inventado SRL', tercero_id: 'PRV-1', fecha: '2026-12-01', vence: '2026-12-20', rubro: 'Servicios', neto: 1000, impuestos: 210, total: 1210, pagado: 0, acreditado: 0, estacion: 'Shell', estado: 'Pendiente' },
  egresos: { fecha: '2026-12-01', concepto: 'Servicio de limpieza', rubro: 'Servicios', proveedor: 'Proveedor Inventado SRL', importe: 1210, estacion: 'Shell', origen: 'Carga manual', comprobante_id: 'base', estado: 'Pendiente' },
  pagos_prov: { fecha: '2026-12-10', proveedor: 'Proveedor Inventado SRL', tercero_id: 'PRV-1', importe: 1210, medio: 'Transferencia', aplicaciones: [{ comprobante_id: 'base', importe: 1210 }], estado: 'Registrado' },
  cobros: { fecha: '2026-12-10', cliente: 'Cliente Inventado SA', tercero_id: 'CLI-1', importe: 500, medio: 'Efectivo', aplicaciones: [{ cuenta_id: 'CTA-1', importe: 500 }], estado: 'Registrado' },
  ordenes_compra: { fecha: '2026-12-01', proveedor: 'Proveedor Inventado SRL', tercero_id: 'PRV-1', categoria: 'Tienda', renglones: [{ detalle: 'Artículo inventado', cantidad: 10, precio: 100 }], monto: 1000, estacion: 'Shell', estado: 'Emitida' },
  recepciones: { fecha: '2026-12-03', oc_id: 'base', remito: '0001-00000001', renglones: [{ i: 0, cantidad: 10 }], estado: 'Registrada' },
};
const DE_PAGOS = ['admin', 'gerencia', 'consulta', 'administracion', 'finanzas', 'tesoreria'];

test('fase 5 · comprobantes, gastos, pagos, cobros, órdenes y recepciones: los lee quien lee el área de pagos; desde la pantalla no los escribe nadie más que el Administrador', async () => {
  assert.deepEqual(PERFILES.filter((p) => leeArea(p, 'pagos')), DE_PAGOS, 'quién lee el área de pagos');
  for (const col of Object.keys(FASE5)) {
    assert.equal(COLECCION_AREA[col], 'pagos', `${col} es del área de pagos`);
    assert.equal(PROTEGIDAS.includes(col), true, `${col} es protegida`);
    await sinReglas((f) => setDoc(doc(f, `data/erp/${col}/base`), FASE5[col]));
    // lectura: un registro suelto y la lista entera
    for (const perfil of PERFILES) {
      const db = como(perfil, `u-${perfil}`), lee = DE_PAGOS.includes(perfil);
      await debe(lee, getDoc(doc(db, `data/erp/${col}/base`)));
      await debe(lee, getDocs(collection(db, `data/erp/${col}`)));
    }
    // escritura directa: ni los perfiles que antes cargaban por el área de pagos ni Gerencia
    for (const perfil of ['gerencia', 'administracion', 'finanzas', 'tesoreria', 'consulta', 'comercial', 'operaciones', 'rrhh', 'contador']) {
      const uid = `u-${perfil}`, db = como(perfil, uid), ref = doc(db, `data/erp/${col}/base`);
      await assertFails(setDoc(doc(db, `data/erp/${col}/alta-${perfil}`), FASE5[col]), `${perfil} da de alta en ${col}`);
      await assertFails(setDoc(doc(db, `data/erp/${col}/alta-${perfil}`), { ...FASE5[col], creado_por: uid, creado_ts: serverTimestamp() }), `${perfil} da de alta en ${col}, con su sello`);
      await assertFails(setDoc(ref, FASE5[col]), `${perfil} pisa un registro de ${col} con los mismos datos`);
      await assertFails(updateDoc(ref, { observaciones: 'editado' }), `${perfil} modifica ${col}`);
      await assertFails(updateDoc(ref, { estado: 'Pagado', pagado: 1210, fecha_pago: '2026-12-10' }), `${perfil} marca como pagado en ${col}`);
      await assertFails(updateDoc(ref, { estado: 'Anulado', motivo_anulacion: 'Cargado dos veces por error' }), `${perfil} anula en ${col}`);
      await assertFails(deleteDoc(ref), `${perfil} borra en ${col}`);
      // ni siquiera lo propio y recién cargado (lo descarta el servidor, que revisa lo que tiene aplicado)
      await sinReglas((f) => setDoc(doc(f, `data/erp/${col}/propio-${perfil}`), { ...FASE5[col], creado_por: uid, creado_ts: Timestamp.now() }));
      await assertFails(deleteDoc(doc(db, `data/erp/${col}/propio-${perfil}`)), `${perfil} descarta lo propio en ${col}`);
      await assertFails(updateDoc(doc(db, `data/erp/${col}/propio-${perfil}`), { importe: 1, total: 1, monto: 1 }), `${perfil} cambia el importe de lo propio en ${col}`);
    }
    // el Administrador conserva la escritura, para restaurar un respaldo
    const a = como('admin', 'u-admin');
    await assertSucceeds(setDoc(doc(a, `data/erp/${col}/alta-admin`), FASE5[col]));
    await assertSucceeds(updateDoc(doc(a, `data/erp/${col}/alta-admin`), { observaciones: 'repuesto de un respaldo' }));
    await assertSucceeds(updateDoc(doc(a, `data/erp/${col}/alta-admin`), { estado: 'Anulado' }));
    await assertSucceeds(deleteDoc(doc(a, `data/erp/${col}/alta-admin`)));
  }
  // y con lo mínimo de siempre: un comprobante sin total, o un gasto o un pago sin importe, no entra ni con el Administrador
  const a = como('admin');
  await assertFails(setDoc(doc(a, 'data/erp/facturas/MIN-1'), { ...FASE5.facturas, total: 0 }));
  await assertFails(setDoc(doc(a, 'data/erp/facturas/MIN-2'), { ...FASE5.facturas, tercero: '' }));
  await assertFails(setDoc(doc(a, 'data/erp/facturas/MIN-3'), { ...FASE5.facturas, fecha: '01/12/2026' }));
  await assertFails(setDoc(doc(a, 'data/erp/egresos/MIN-4'), { ...FASE5.egresos, importe: 0 }));
  await assertFails(setDoc(doc(a, 'data/erp/egresos/MIN-5'), { ...FASE5.egresos, importe: '1210' }));
  await assertFails(setDoc(doc(a, 'data/erp/pagos_prov/MIN-6'), { ...FASE5.pagos_prov, importe: -5 }));
  await assertFails(setDoc(doc(a, 'data/erp/cobros/MIN-7'), { ...FASE5.cobros, importe: 'quinientos' }));
  await assertFails(setDoc(doc(a, 'data/erp/ordenes_compra/MIN-8'), { ...FASE5.ordenes_compra, monto: 'mil' }));
  // los perfiles que no leen pagos tampoco leen la cuenta corriente, que es de la misma área y sí se carga por área
  await sinReglas((f) => setDoc(doc(f, 'data/erp/cuentas/F5-CT'), cuenta));
  for (const perfil of PERFILES) await debe(DE_PAGOS.includes(perfil), getDoc(doc(como(perfil), 'data/erp/cuentas/F5-CT')));
  for (const perfil of ['administracion', 'finanzas', 'tesoreria', 'gerencia']) await assertSucceeds(updateDoc(doc(como(perfil), 'data/erp/cuentas/F5-CT'), { observaciones: `gestión de ${perfil}` }));
});

test('fase 5 · comprobantes B: los leen solo Administrador y Gerencia; directo contra la base los escribe solo el Administrador', async () => {
  const b = { fecha: '2026-12-05', persona: 'Persona Inventada', concepto: 'Arreglo inventado', rubro: 'Mantenimiento', total: 80000, estacion: 'Olmos', estado: 'Registrado' };
  assert.equal(COLECCION_AREA.gastos_b, 'compb');
  assert.deepEqual(PERFILES.filter((p) => leeArea(p, 'compb')), ['admin', 'gerencia']);
  assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, 'gastos_b')), ['admin', 'gerencia']);
  assert.deepEqual(PERFILES.filter((p) => puedeEditar(p, 'gastos_b')), ['admin']);
  await sinReglas((f) => setDoc(doc(f, 'data/erp/gastos_b/GB1'), b));
  for (const perfil of PERFILES) {
    const uid = `u-${perfil}`, db = como(perfil, uid), lee = perfil === 'admin' || perfil === 'gerencia';
    await debe(lee, getDoc(doc(db, 'data/erp/gastos_b/GB1')));
    await debe(lee, getDocs(collection(db, 'data/erp/gastos_b')));
    if (perfil === 'admin') continue;
    await assertFails(setDoc(doc(db, `data/erp/gastos_b/alta-${perfil}`), b), `${perfil} da de alta un comprobante B`);
    await assertFails(setDoc(doc(db, `data/erp/gastos_b/alta-${perfil}`), { ...b, creado_por: uid, creado_ts: serverTimestamp() }), `${perfil} da de alta un comprobante B, con su sello`);
    await assertFails(updateDoc(doc(db, 'data/erp/gastos_b/GB1'), { observaciones: 'editado' }), `${perfil} modifica un comprobante B`);
    await assertFails(updateDoc(doc(db, 'data/erp/gastos_b/GB1'), { estado: 'Anulado', motivo_anulacion: 'Cargado dos veces por error' }), `${perfil} anula un comprobante B`);
    await assertFails(deleteDoc(doc(db, 'data/erp/gastos_b/GB1')), `${perfil} borra un comprobante B`);
    await sinReglas((f) => setDoc(doc(f, `data/erp/gastos_b/propio-${perfil}`), { ...b, creado_por: uid, creado_ts: Timestamp.now() }));
    await assertFails(deleteDoc(doc(db, `data/erp/gastos_b/propio-${perfil}`)), `${perfil} descarta un comprobante B propio`);
  }
  // los cuatro que se nombran en el pedido, uno por uno: ni un registro suelto ni la lista
  for (const perfil of ['consulta', 'administracion', 'finanzas', 'tesoreria']) {
    await assertFails(getDoc(doc(como(perfil), 'data/erp/gastos_b/GB1')), `${perfil} lee un comprobante B`);
    await assertFails(getDocs(collection(como(perfil), 'data/erp/gastos_b')), `${perfil} lista los comprobantes B`);
  }
  // lo B no es el espacio reservado: la habilitación individual no lo abre, ni hace falta para Gerencia
  for (const perfil of ['consulta', 'tesoreria', 'finanzas', 'administracion']) await assertFails(getDoc(doc(env.authenticatedContext(`r-${perfil}`, { role: perfil, reservado: true }).firestore(), 'data/erp/gastos_b/GB1')), `${perfil} con la habilitación reservada`);
  // con contraseña provisoria, ni Gerencia
  await assertFails(getDoc(doc(env.authenticatedContext('gb-temp', { role: 'gerencia', temp: true }).firestore(), 'data/erp/gastos_b/GB1')));
  const a = como('admin');
  await assertSucceeds(setDoc(doc(a, 'data/erp/gastos_b/GB2'), b));
  await assertSucceeds(updateDoc(doc(a, 'data/erp/gastos_b/GB2'), { observaciones: 'repuesto de un respaldo' }));
  await assertFails(updateDoc(doc(a, 'data/erp/gastos_b/GB2'), { total: 'ochenta mil' }), 'el importe sigue siendo un número');
  await assertSucceeds(deleteDoc(doc(a, 'data/erp/gastos_b/GB2')));
});

test('fase 5 · restaurar un comprobante B repartido entre estaciones (el servidor los guarda con reparto)', async () => {
  const b = { fecha: '2026-12-05', persona: 'Persona Inventada', concepto: 'Flete inventado', rubro: 'Mantenimiento', total: 1000, estacion: 'Shell 50 % · YPF 50 %', imputacion: { shell: { p: 50, m: 500 }, ypf: { p: 50, m: 500 } }, imputacion_modo: 'manual', estado: 'Registrado' };
  await assertSucceeds(setDoc(doc(como('admin'), 'data/erp/gastos_b/GB-REP'), b));
  // y un reparto que no suma el total tampoco tendría que entrar
  await assertFails(setDoc(doc(como('admin'), 'data/erp/gastos_b/GB-REP2'), { ...b, total: 900 }));
});

test('fase 5 · planes de pago: el alta y el acreedor pasan por el servidor; las cuotas se siguen cargando por el área de deuda', async () => {
  const cuotas = (pagadas) => [1, 2, 3].map((n) => ({ n, vence: `2027-0${n}-10`, capital: 300, interes: 33.34, importe: 333.34, pagado: n <= pagadas ? 333.34 : 0, estado: n <= pagadas ? 'Pagada' : 'Pendiente' }));
  const plan = { nombre: 'Plan inventado', tipo: 'Financiación de proveedor', acreedor: 'Proveedor Inventado SRL', acreedor_tipo: 'Proveedor', banco: '', tercero_id: 'PRV-1', estacion: 'Shell', capital: 900, cuotas_n: 3, tna: 40, primer_vencimiento: '2027-01-10', cuotas: cuotas(0), estado: 'Vigente' };
  assert.equal(MAESTROS_SERVIDOR.includes('planes_fin'), true);
  for (const campo of ['acreedor', 'acreedor_tipo', 'banco']) assert.equal(FICHA_SERVIDOR.includes(campo), true, campo);
  const reponer = () => sinReglas((f) => setDoc(doc(f, 'data/erp/planes_fin/PF1'), plan));
  await reponer();
  // alta directa: solo el Administrador (para restaurar un respaldo)
  for (const perfil of ['finanzas', 'gerencia', 'administracion', 'tesoreria', 'consulta']) {
    const uid = `pf-${perfil}`;
    await assertFails(setDoc(doc(como(perfil, uid), `data/erp/planes_fin/PF-${perfil}`), plan), `${perfil} da de alta un plan`);
    await assertFails(setDoc(doc(como(perfil, uid), `data/erp/planes_fin/PF-${perfil}`), { ...plan, creado_por: uid, creado_ts: serverTimestamp() }), `${perfil} da de alta un plan, con su sello`);
    await assertFails(setDoc(doc(como(perfil, uid), `data/erp/planes_fin/PF-${perfil}`), { nombre: 'Plan mínimo' }), `${perfil} da de alta un plan sin acreedor`);
  }
  await assertSucceeds(setDoc(doc(como('admin'), 'data/erp/planes_fin/PF-admin'), plan));
  // Finanzas (edita el área de deuda) y Gerencia cargan las cuotas y el resto de los datos de un plan que existe…
  for (const perfil of ['finanzas', 'gerencia']) {
    const db = como(perfil, `pf-${perfil}`), ref = doc(db, 'data/erp/planes_fin/PF1');
    await assertSucceeds(updateDoc(ref, { cuotas: cuotas(1) }), `${perfil} registra el pago de una cuota`);
    await assertSucceeds(updateDoc(ref, { cuotas: cuotas(2), observaciones: 'segunda cuota', modificado_por: `pf-${perfil}` }));
    // …pero no le cambian el acreedor, su tipo ni el banco, solos o escondidos entre otros cambios
    await assertFails(updateDoc(ref, { acreedor: 'Otro Acreedor SA' }), `${perfil} cambia el acreedor`);
    await assertFails(updateDoc(ref, { acreedor_tipo: 'Banco' }), `${perfil} cambia el tipo de acreedor`);
    await assertFails(updateDoc(ref, { banco: 'Banco Inventado' }), `${perfil} cambia el banco`);
    await assertFails(updateDoc(ref, { cuotas: cuotas(3), banco: 'Banco Inventado' }), `${perfil} cambia el banco junto con las cuotas`);
    await assertFails(updateDoc(ref, { acreedor: 'Banco Inventado SA', acreedor_tipo: 'Banco', banco: 'Banco Inventado' }), `${perfil} convierte el plan en bancario`);
    await assertFails(setDoc(ref, { ...plan, acreedor: 'Otro Acreedor SA' }), `${perfil} pisa el plan con otro acreedor`);
    await assertFails(updateDoc(ref, { capital: 'novecientos' }), 'el capital sigue siendo un número');
    // ni el tipo (un «Préstamo» saldría del libro de gastos), el capital, los intereses o el proveedor
    await assertFails(updateDoc(ref, { tipo: 'Préstamo' }), `${perfil} convierte el plan en préstamo`);
    await assertFails(updateDoc(ref, { capital: 1 }), `${perfil} cambia el capital`);
    await assertFails(updateDoc(ref, { cuotas: cuotas(3), tercero_id: 'PRV-2' }), `${perfil} cambia el proveedor junto con las cuotas`);
    // dar de baja o anular un plan es un cambio de estado común, con su motivo; borrarlo, no
    await assertFails(updateDoc(ref, { estado: 'Anulado' }), 'anular pide motivo');
    await assertSucceeds(updateDoc(ref, { estado: 'Anulado', motivo_anulacion: 'Plan cargado dos veces' }));
    await assertFails(deleteDoc(ref), `${perfil} borra un plan`);
    await reponer();
  }
  // un plan sin los campos del acreedor (anterior a la fase 5) tampoco los recibe desde la pantalla
  await sinReglas((f) => setDoc(doc(f, 'data/erp/planes_fin/PF-VIEJO'), { nombre: 'Plan anterior', tipo: 'Plan ARCA', estacion: 'Shell', cuotas: cuotas(0), estado: 'Vigente' }));
  await assertSucceeds(updateDoc(doc(como('finanzas'), 'data/erp/planes_fin/PF-VIEJO'), { cuotas: cuotas(1) }));
  await assertFails(updateDoc(doc(como('finanzas'), 'data/erp/planes_fin/PF-VIEJO'), { banco: 'Banco Inventado' }));
  await assertFails(updateDoc(doc(como('finanzas'), 'data/erp/planes_fin/PF-VIEJO'), { acreedor: 'ARCA', acreedor_tipo: 'Fisco' }));
  // quien lee el área de deuda pero no la edita (Administración, Tesorería, Consulta) ve el plan y no lo toca
  for (const perfil of ['administracion', 'tesoreria', 'consulta']) {
    await assertSucceeds(getDoc(doc(como(perfil), 'data/erp/planes_fin/PF1')));
    await assertFails(updateDoc(doc(como(perfil), 'data/erp/planes_fin/PF1'), { cuotas: cuotas(1) }), `${perfil} carga cuotas`);
  }
  for (const perfil of ['rrhh', 'operaciones', 'comercial', 'contador']) await assertFails(getDoc(doc(como(perfil), 'data/erp/planes_fin/PF1')), `${perfil} lee un plan`);
  // el Administrador repone un plan tal cual estaba, con su acreedor
  await assertSucceeds(updateDoc(doc(como('admin'), 'data/erp/planes_fin/PF1'), { acreedor: 'Acreedor repuesto de un respaldo', acreedor_tipo: 'Otro', banco: '' }));
  await assertSucceeds(deleteDoc(doc(como('admin'), 'data/erp/planes_fin/PF-admin')));
});

/* ---------- tope de Firestore: una operación no puede pasar de 1.000 comprobaciones de reglas ---------- */
// Si las reglas crecen de más, la base rechaza la operación aunque todo esté bien cargado. Los casos de abajo son los
// más pesados que arma la pantalla: repartidos entre las cuatro estaciones y con todos sus datos. Desde la fase 5 los
// comprobantes y los gastos los guarda el servidor (que no pasa por las reglas): el caso pesado de pantalla es la cuenta corriente.
const cuatro = (t) => ({ shell: { p: 25, m: t / 4 }, ypf: { p: 25, m: t / 4 }, tolosa: { p: 25, m: t / 4 }, olmos: { p: 25, m: t / 4 } });
const leyenda4 = 'Shell 25 % · YPF 25 % · Tolosa 25 % · Olmos 25 %';
const plata = { neto: 100000, iva: 21000, perc_iibb: 0, otros_imp: 0, impuestos: 21000, intereses: 0 };
const facturaPesada = () => ({ tipo: 'Recibida', comprobante: 'Factura A', clase: 'Factura', letra: 'A', pv: '00001', nro: '00000001', numero: '0001-1', clave: 'R-30000000001-FCA-00001-00000001', tercero: 'Proveedor', tercero_id: 'PRV-1', cuit: '30-00000000-1', fecha: '2026-12-01', vence: '2026-12-20', categoria: 'Servicios', rubro: 'Servicios', estado: 'Pendiente', ...plata, total: 121000, pagado: 0, acreditado: 0, estacion: leyenda4, imputacion: cuatro(121000), imputacion_modo: 'iguales', creado: 'x', creado_por: 'admin', creado_ts: serverTimestamp(), modificado: 'x', modificado_por: 'admin' });
// la cuenta corriente es lo más pesado que todavía se carga desde la pantalla por área: reparto, importes, sello y la comprobación del cargo de venta especial
const cuentaPesada = () => ({ tipo: 'Pagar', comprobante: 'Factura A', numero: '0001-1', tercero: 'Proveedor', tercero_id: 'PRV-1', fecha: '2026-12-01', vence: '2026-12-20', vencimiento: '2026-12-20', fecha_emision: '2026-12-01', categoria: 'Servicios', estado: 'Pendiente', ...plata, monto: 121000, total: 121000, estacion: leyenda4, imputacion: cuatro(121000), imputacion_modo: 'iguales', observaciones: 'Cuenta de prueba', creado: 'x', creado_por: 'tesoreria', creado_ts: serverTimestamp(), modificado: 'x', modificado_por: 'tesoreria' });
const cuotasPesadas = (pagadas) => Array.from({ length: 60 }, (_, i) => ({ n: i + 1, vence: `20${27 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-10`, capital: 1000, interes: 100.5, importe: 1100.5, pagado: i < pagadas ? 1100.5 : 0, estado: i < pagadas ? 'Pagada' : 'Pendiente' }));
const planPesado = () => ({ nombre: 'Plan inventado', tipo: 'Financiación de proveedor', acreedor: 'Proveedor Inventado SRL', acreedor_tipo: 'Proveedor', banco: '', tercero_id: 'PRV-1', estacion: leyenda4, capital: 60000, cuotas_n: 60, tna: 40, intereses: 6030, primer_vencimiento: '2027-01-10', fecha: '2026-12-01', cuotas: cuotasPesadas(0), estado: 'Vigente', observaciones: '', creado: 'x', creado_por: 'finanzas', modificado: 'x', modificado_por: 'finanzas' });
const fichaPesada = () => ({ razon_social: 'Proveedor Inventado SRL', cuit: '30-00000000-1', cuit_n: '30000000001', condicion_iva: 'Responsable inscripto', estaciones: ['shell', 'ypf', 'tolosa', 'olmos'], estacion: leyenda4, contacto: 'Persona Inventada', telefono: '000', email: 'prueba@ejemplo.invalid', domicilio: 'Calle Inventada 123', rubro: 'Servicios', cbu: '', alias: '', titular: '', cbu_historial: [], datos_bancarios: '', limite_credito: 500000, notas: [], adjuntos: [], estado: 'Activo', creado: 'x', creado_por: 'comercial', modificado: 'x', modificado_por: 'comercial' });
const hace1h = () => new Date(Date.now() - 3600e3);
const filaPesada = () => ({ fecha: '2026-12-13', estacion: 'Tolosa', turno: 'Mañana', producto: 'Gasoil V-Power / Infinia Diesel', cantidad: 1000.5, unidad: 'Litros', precio: 1499.9, cartel: 1499.9, precio_modificado: false, importe: 1500649.95, estado: 'Registrado', responsable: 'Nombre Inventado', observaciones: '', sin_ventas: false, creado: 'x', modificado: 'x', modificado_por: 'tesoreria' });
const de = (e, role) => e.authenticatedContext(role, { role }).firestore();
const PESADOS = [
  ['alta de una cuenta corriente', (e, id) => setDoc(doc(de(e, 'tesoreria'), `data/erp/cuentas/${id}`), cuentaPesada())],
  ['cambio de todos los datos de una cuenta corriente', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/cuentas/${id}`), { ...cuentaPesada(), creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'finanzas'), `data/erp/cuentas/${id}`), { ...plata, neto: 200000, iva: 42000, impuestos: 42000, monto: 242000, total: 242000, imputacion: cuatro(242000), vence: '2026-12-28', vencimiento: '2026-12-28', observaciones: 'Corregida', modificado: 'y', modificado_por: 'finanzas' });
  }],
  ['anulación de una cuenta corriente', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/cuentas/${id}`), { ...cuentaPesada(), creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'tesoreria'), `data/erp/cuentas/${id}`), { estado: 'Anulado', estado_previo: 'Pendiente', motivo_anulacion: 'Cargada dos veces por error', anulado_por: 'tesoreria', anulado_el: 'x', modificado: 'y' });
  }],
  ['reactivación de una cuenta corriente', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/cuentas/${id}`), { ...cuentaPesada(), estado: 'Anulado', motivo_anulacion: 'Cargada dos veces por error', creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'gerencia'), `data/erp/cuentas/${id}`), { estado: 'Pendiente', motivo_reactivacion: 'Estaba bien cargada', modificado: 'y' });
  }],
  ['descarte de una cuenta corriente recién cargada', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/cuentas/${id}`), { ...cuentaPesada(), creado_ts: new Date() }));
    return deleteDoc(doc(de(e, 'tesoreria'), `data/erp/cuentas/${id}`));
  }],
  ['alta de un contrato', (e, id) => setDoc(doc(de(e, 'administracion'), `data/erp/contratos/${id}`), { contraparte: 'Empresa Inventada SA', tipo: 'Alquiler', fecha: '2026-12-01', vence: '2027-12-01', vencimiento: '2027-12-01', estado: 'Vigente', ...plata, monto: 121000, estacion: leyenda4, imputacion: cuatro(121000), imputacion_modo: 'iguales', creado_ts: serverTimestamp(), creado_por: 'administracion', modificado: 'x', modificado_por: 'administracion' })],
  // planes de pago y fichas de clientes y proveedores: además de lo de siempre, se revisa que no cambien los campos que guarda el servidor
  ['pago de una cuota de un plan de 60 cuotas', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/planes_fin/${id}`), { ...planPesado(), creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'finanzas'), `data/erp/planes_fin/${id}`), { cuotas: cuotasPesadas(1), modificado: 'y', modificado_por: 'finanzas' });
  }],
  ['anulación de un plan de pago', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/planes_fin/${id}`), { ...planPesado(), creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'finanzas'), `data/erp/planes_fin/${id}`), { estado: 'Anulado', estado_previo: 'Vigente', motivo_anulacion: 'Cargado dos veces por error', anulado_por: 'finanzas', anulado_el: 'x', modificado: 'y' });
  }],
  ['seguimiento en la ficha de un proveedor', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/proveedores/${id}`), { ...fichaPesada(), creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'comercial'), `data/erp/proveedores/${id}`), { notas: [{ texto: 'llamado', fecha: '2026-12-01', usuario: 'comercial' }], ultimo_contacto: '2026-12-01', limite_credito: 600000, adjuntos: [], modificado: 'y', modificado_por: 'comercial' });
  }],
  ['baja de un cliente', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/clientes/${id}`), { ...fichaPesada(), creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'tesoreria'), `data/erp/clientes/${id}`), { estado: 'Inactivo', estado_previo: 'Activo', motivo_baja: 'Dejó de operar con el grupo', modificado: 'y', modificado_por: 'tesoreria' });
  }],
  // lo que guarda el servidor lo repone el Administrador desde un respaldo: comprobante y gasto con todos sus datos
  ['restauración de un comprobante', (e, id) => setDoc(doc(de(e, 'admin'), `data/erp/facturas/${id}`), facturaPesada())],
  ['restauración de un comprobante sobre el que ya existe', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/facturas/${id}`), { ...facturaPesada(), creado_ts: hace1h() }));
    return setDoc(doc(de(e, 'admin'), `data/erp/facturas/${id}`), { ...facturaPesada(), estado: 'Anulada', motivo_anulacion: 'Cargada dos veces por error', creado_ts: hace1h() });
  }],
  ['restauración de un gasto', (e, id) => setDoc(doc(de(e, 'admin'), `data/erp/egresos/${id}`), { fecha: '2026-12-01', vence: '2026-12-20', fecha_pago: '2026-12-20', concepto: 'x', categoria: 'Servicios', rubro: 'Servicios', estado: 'Pendiente', ...plata, importe: 121000, total: 121000, comprobante_id: 'FAC-1', origen: 'Carga manual', pagos: [], estacion: leyenda4, imputacion: cuatro(121000), imputacion_modo: 'iguales', creado_ts: hace1h(), creado_por: 'tesoreria' })],
  ['restauración de una orden de compra', (e, id) => setDoc(doc(de(e, 'admin'), `data/erp/ordenes_compra/${id}`), { fecha: '2026-12-01', proveedor: 'Proveedor', tercero_id: 'PRV-1', categoria: 'Tienda', renglones: [{ detalle: 'x', cantidad: 10, precio: 12100 }], ...plata, monto: 121000, estado: 'Emitida', estacion: leyenda4, imputacion: cuatro(121000), imputacion_modo: 'iguales', creado_ts: hace1h(), creado_por: 'tesoreria' })],
  ['restauración de un vencimiento', (e, id) => setDoc(doc(de(e, 'admin'), `data/erp/vencimientos/${id}`), { titulo: 'Seguro', tipo: 'Seguro', fecha: '2026-12-22', vence: '2026-12-22', vencimiento: '2026-12-22', estado: 'Pendiente', prioridad: 'Media', monto: 1000, estacion: leyenda4, imputacion: cuatro(1000), imputacion_modo: 'iguales', creado_ts: serverTimestamp(), creado_por: 'administracion' })],
  // ventas por turno: cada operación consulta además el cierre del turno (y, al pasar una carga vieja a un turno, dos veces)
  ['alta de una fila de ventas por turno', (e, id) => setDoc(doc(de(e, 'tesoreria'), `data/erp/ventas_fisicas/${id}`), { ...filaPesada(), creado_ts: serverTimestamp(), creado_por: 'tesoreria' })],
  ['cambio de una fila de ventas por turno a otro turno abierto', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/ventas_fisicas/${id}`), { ...filaPesada(), creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'operaciones'), `data/erp/ventas_fisicas/${id}`), { turno: 'Tarde', cantidad: 990.5, importe: 1485650.55, modificado: 'y', modificado_por: 'operaciones', observaciones: 'Corrección de la planilla del turno' });
  }],
  ['anulación de una fila de ventas por turno', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/ventas_fisicas/${id}`), { ...filaPesada(), creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'tesoreria'), `data/erp/ventas_fisicas/${id}`), { estado: 'Anulado', motivo_anulacion: 'Cargada dos veces por error', modificado: 'y' });
  }],
  ['paso de una carga anterior a los turnos a un turno', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/ventas_fisicas/${id}`), { fecha: '2026-12-13', estacion: 'Tolosa', producto: 'Nafta súper', cantidad: 12000, unidad: 'Litros', estado: 'Registrado', creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'tesoreria'), `data/erp/ventas_fisicas/${id}`), { turno: 'Noche', producto: 'Gasoil V-Power / Infinia Diesel', precio: 1890.5, importe: 22686000, modificado: 'y' });
  }],
  ['cobro de una cuenta corriente repartida entre las cuatro estaciones', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/cuentas/${id}`), { tipo: 'Cobrar', tercero: 'Cliente Inventado SRL', tercero_id: 'CLI-1', fecha: '2026-12-10', vencimiento: '2026-12-10', monto: 140000, estado: 'Pendiente', estacion: leyenda4, imputacion: cuatro(140000), imputacion_modo: 'iguales', creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'tesoreria'), `data/erp/cuentas/${id}`), { estado: 'Saldado', fecha_cobro: '2026-12-15', modificado: 'y' });
  }],
];
test('los registros más pesados (repartidos entre las cuatro estaciones) entran en el tope de las reglas', async () => {
  let i = 0;
  for (const [nombre, hacer] of PESADOS) await assertSucceeds(hacer(env, `PES-${++i}`), nombre);
});

test('y queda margen: siguen entrando con unas 200 comprobaciones de más en las reglas', async () => {
  // u() son 5 comparaciones triviales (unas 25 comprobaciones para el motor); se agregan 8 a cada alta y a cada cambio
  const original = readFileSync('firestore.rules', 'utf8');
  const relleno = 'function u() { return 1 == 1 && 1 == 1 && 1 == 1 && 1 == 1 && 1 == 1; }\n    function relleno() { return u() && u() && u() && u() && u() && u() && u() && u(); }\n    match /data/erp/{col}/{id} {';
  const reglas = original.replace('match /data/erp/{col}/{id} {', relleno).replace('allow create: if ', 'allow create: if relleno() && ').replace('allow update: if ', 'allow update: if relleno() && ');
  assert.ok(reglas.includes('allow create: if relleno() && ') && reglas.includes('allow update: if relleno() && '), 'no se pudo insertar el relleno');
  const env2 = await initializeTestEnvironment({ projectId: 'demo-reglas-margen', firestore: { rules: reglas, host: '127.0.0.1', port: 8080 } });
  try {
    let i = 0;
    for (const [nombre, hacer] of PESADOS) await assertSucceeds(hacer(env2, `MAR-${++i}`), `${nombre} (con relleno)`);
    // el relleno no abre nada: lo que estaba prohibido sigue prohibido
    await assertFails(setDoc(doc(de(env2, 'consulta'), 'data/erp/cuentas/MAR-X'), cuentaPesada()));
    await assertFails(setDoc(doc(de(env2, 'tesoreria'), 'data/erp/facturas/MAR-X'), facturaPesada()));
    await assertFails(setDoc(doc(de(env2, 'gerencia'), 'data/erp/egresos/MAR-X'), { importe: 100 }));
    await assertFails(setDoc(doc(de(env2, 'finanzas'), 'data/erp/planes_fin/MAR-X'), planPesado()));
    await assertFails(getDoc(doc(de(env2, 'consulta'), 'data/erp/gastos_b/MAR-X')));
  } finally { await env2.cleanup(); }
});
