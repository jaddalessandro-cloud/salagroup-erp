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

const factura = { tipo: 'Recibida', tercero: 'Proveedor X', fecha: '2026-12-01', total: 1000, estado: 'Pendiente' };

test('Consulta lee pero no escribe', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/facturas/F0'), factura));
  const db = como('consulta');
  await assertSucceeds(getDoc(doc(db, 'data/erp/facturas/F0')));
  await assertFails(setDoc(doc(db, 'data/erp/facturas/F1'), factura));
});

test('sin perfil o con clave provisoria no lee nada', async () => {
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'data/erp/facturas/F0')));
  await assertFails(getDoc(doc(env.authenticatedContext('t', { role: 'admin', temp: true }).firestore(), 'data/erp/facturas/F0')));
});

test('Gerencia carga facturas válidas y rechaza las incompletas', async () => {
  const db = como('gerencia');
  await assertSucceeds(setDoc(doc(db, 'data/erp/facturas/F2'), factura));
  await assertFails(setDoc(doc(db, 'data/erp/facturas/F3'), { ...factura, total: 0 }));
  await assertFails(setDoc(doc(db, 'data/erp/facturas/F4'), { ...factura, total: '1000' }));
  await assertFails(setDoc(doc(db, 'data/erp/facturas/F5'), { ...factura, tercero: '' }));
  await assertFails(setDoc(doc(db, 'data/erp/facturas/F6'), { ...factura, fecha: '01/12/2026' }));
});

test('editar admite campos vacíos pero no importes en texto', async () => {
  const db = como('gerencia');
  await assertSucceeds(updateDoc(doc(db, 'data/erp/facturas/F2'), { observaciones: '', vence: '' }));
  await assertFails(updateDoc(doc(db, 'data/erp/facturas/F2'), { total: 'mil' }));
});

test('cheques (colección congelada): solo el Administrador los escribe, para restaurar un respaldo, y con lo mínimo de siempre', async () => {
  const chq = { beneficiario: 'X', importe: 500, fecha_pago: '2026-12-20', direccion: 'Emitido' };
  await assertFails(setDoc(doc(como('gerencia'), 'data/erp/cheques/C0'), chq));
  await assertFails(setDoc(doc(como('tesoreria'), 'data/erp/cheques/C0'), chq));
  const db = como('admin');
  await assertSucceeds(setDoc(doc(db, 'data/erp/cheques/C1'), chq));
  await assertFails(setDoc(doc(db, 'data/erp/cheques/C2'), { beneficiario: 'X', importe: 500 }));
});

test('Gerencia anula pero no borra comprobantes; Administrador sí puede borrar', async () => {
  const g = como('gerencia');
  await assertSucceeds(updateDoc(doc(g, 'data/erp/facturas/F2'), { estado: 'Anulada', motivo_anulacion: 'cargada dos veces' }));
  await assertFails(deleteDoc(doc(g, 'data/erp/facturas/F2')));
  await assertSucceeds(deleteDoc(doc(como('admin'), 'data/erp/facturas/F2')));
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
  // un comprobante recién cargado también se puede descartar (antes solo lo borraba Administrador)
  await assertSucceeds(setDoc(doc(g, 'data/erp/egresos/E-D1'), { importe: 100, creado_por: 'g1', creado_ts: serverTimestamp() }));
  await assertSucceeds(deleteDoc(doc(g, 'data/erp/egresos/E-D1')));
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
  await assertFails(setDoc(doc(g, 'data/erp/egresos/REST-3'), { importe: 100, estado: 'Pagado', creado_por: 'x9', creado_ts: viejo }), 'Gerencia no puede inventar el sello');
  // sobre un registro que existe: vuelve al sello y al estado del respaldo
  await assertSucceeds(setDoc(doc(g, 'data/erp/egresos/REST-4'), { importe: 100, estado: 'Pagado', creado_por: 'g1', creado_ts: serverTimestamp() }));
  await assertSucceeds(setDoc(doc(a, 'data/erp/egresos/REST-4'), { importe: 100, estado: 'Anulado', motivo_anulacion: 'error', creado_por: 'x9', creado_ts: viejo }));
  // un reparto que no suma 100 % no entra ni con una restauración
  await assertFails(setDoc(doc(a, 'data/erp/egresos/REST-5'), { importe: 100, creado_ts: viejo, imputacion: { shell: { p: 60, m: 60 }, ypf: { p: 30, m: 30 } } }));
  await assertSucceeds(setDoc(doc(a, 'data/erp/egresos/REST-5'), { importe: 100, creado_ts: viejo, imputacion: { shell: { p: 60, m: 60 }, ypf: { p: 40, m: 40 } } }));
});

test('anular pide motivo de al menos 10 letras; reactivar es de Gerencia y Administrador', async () => {
  const t = como('tesoreria', 't1');
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/egresos/E-A1'), { importe: 100, estado: 'Pagado' }));
  await assertFails(updateDoc(doc(t, 'data/erp/egresos/E-A1'), { estado: 'Anulado' }), 'sin motivo');
  await assertFails(updateDoc(doc(t, 'data/erp/egresos/E-A1'), { estado: 'Anulado', motivo_anulacion: 'error' }), 'motivo corto');
  await assertSucceeds(updateDoc(doc(t, 'data/erp/egresos/E-A1'), { estado: 'Anulado', motivo_anulacion: 'cargado dos veces', estado_previo: 'Pagado', anulado_el: '2026-12-16T10:00:00.000Z' }));
  // ya anulado: se le pueden completar datos sin volver a pedir motivo, pero no reactivarlo
  await assertSucceeds(updateDoc(doc(t, 'data/erp/egresos/E-A1'), { observaciones: 'ver nota' }));
  await assertFails(updateDoc(doc(t, 'data/erp/egresos/E-A1'), { estado: 'Pagado', anulado_el: '' }), 'Tesorería no reactiva');
  await assertSucceeds(updateDoc(doc(como('gerencia'), 'data/erp/egresos/E-A1'), { estado: 'Pagado', anulado_el: '', motivo_reactivacion: 'se anuló por error' }));
  await assertSucceeds(updateDoc(doc(t, 'data/erp/egresos/E-A1'), { estado: 'Anulado', motivo_anulacion: 'ahora sí corresponde' }));
  await assertSucceeds(updateDoc(doc(como('admin'), 'data/erp/egresos/E-A1'), { estado: 'Pagado', anulado_el: '' }));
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

test('cargo en cuenta corriente de una venta especial: se cobra, pero no se anula, descarta, reactiva ni cambia de importe o de cliente', async () => {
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
    // el cobro sí: es el circuito de siempre
    await assertSucceeds(updateDoc(ref, { observaciones: `gestión de cobro de ${perfil}`, vencimiento: '2026-12-20' }));
  }
  await assertSucceeds(updateDoc(doc(como('tesoreria', 'u-tesoreria'), 'data/erp/cuentas/CTA-VE-PRUEBA1'), { estado: 'Saldado', fecha_cobro: '2026-12-15' }));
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
  const g = como('gerencia');
  const e = (imputacion, extra) => ({ importe: 1800000, estacion: 'Tolosa 50 % · Olmos 50 %', imputacion, ...extra });
  const mitades = { tolosa: { p: 50, m: 900000 }, olmos: { p: 50, m: 900000 } };
  await assertSucceeds(setDoc(doc(g, 'data/erp/egresos/R1'), e(mitades)));
  // tres partes con decimales (enteros y decimales mezclados)
  await assertSucceeds(setDoc(doc(g, 'data/erp/egresos/R2'), { importe: 100, imputacion: { shell: { p: 33.33, m: 33.33 }, ypf: { p: 33.33, m: 33.33 }, tolosa: { p: 33.34, m: 33.34 } } }));
  await assertSucceeds(setDoc(doc(g, 'data/erp/egresos/R3'), { importe: 1000.01, imputacion: { shell: { p: 25, m: 250 }, ypf: { p: 25, m: 250 }, tolosa: { p: 25, m: 250 }, olmos: { p: 25, m: 250.01 } } }));
  // no suma 100 %
  await assertFails(setDoc(doc(g, 'data/erp/egresos/R4'), e({ tolosa: { p: 50, m: 900000 }, olmos: { p: 49.99, m: 900000 } })));
  await assertFails(setDoc(doc(g, 'data/erp/egresos/R5'), e({ tolosa: { p: 60, m: 900000 }, olmos: { p: 50, m: 900000 } })));
  // los importes no suman el total
  await assertFails(setDoc(doc(g, 'data/erp/egresos/R6'), e({ tolosa: { p: 50, m: 900000 }, olmos: { p: 50, m: 899999 } })));
  await assertFails(setDoc(doc(g, 'data/erp/egresos/R7'), e(mitades, { importe: 1800001 })));
  // una estación que no existe, una sola estación, porcentaje en cero, valores en texto
  await assertFails(setDoc(doc(g, 'data/erp/egresos/R8'), e({ tolosa: { p: 50, m: 900000 }, grupo: { p: 50, m: 900000 } })));
  await assertFails(setDoc(doc(g, 'data/erp/egresos/R9'), e({ tolosa: { p: 100, m: 1800000 } })));
  await assertFails(setDoc(doc(g, 'data/erp/egresos/R10'), e({ tolosa: { p: 100, m: 1800000 }, olmos: { p: 0, m: 0 } })));
  await assertFails(setDoc(doc(g, 'data/erp/egresos/R11'), e({ tolosa: { p: '50', m: 900000 }, olmos: { p: 50, m: 900000 } })));
  await assertFails(setDoc(doc(g, 'data/erp/egresos/R12'), e('Tolosa y Olmos')));
  // al modificar vale lo mismo: no se puede cambiar el importe y dejar el reparto viejo, ni desarmar el reparto
  await assertFails(updateDoc(doc(g, 'data/erp/egresos/R1'), { importe: 2000000 }));
  await assertFails(updateDoc(doc(g, 'data/erp/egresos/R1'), { imputacion: { tolosa: { p: 70, m: 900000 }, olmos: { p: 50, m: 900000 } } }));
  await assertSucceeds(updateDoc(doc(g, 'data/erp/egresos/R1'), { importe: 2000000, imputacion: { tolosa: { p: 50, m: 1000000 }, olmos: { p: 50, m: 1000000 } } }));
  await assertSucceeds(updateDoc(doc(g, 'data/erp/egresos/R1'), { imputacion: null, estacion: 'Tolosa' })); // vuelve a una sola estación
  // cada colección con su campo de importe; las que no admiten reparto lo rechazan
  await assertSucceeds(setDoc(doc(g, 'data/erp/facturas/R-F'), { tercero: 'Proveedor X', fecha: '2026-12-01', total: 200, imputacion: { shell: { p: 50, m: 100 }, ypf: { p: 50, m: 100 } } }));
  await assertFails(setDoc(doc(g, 'data/erp/facturas/R-F2'), { tercero: 'Proveedor X', fecha: '2026-12-01', total: 200, monto: 300, imputacion: { shell: { p: 50, m: 150 }, ypf: { p: 50, m: 150 } } }));
  await assertSucceeds(setDoc(doc(g, 'data/erp/contratos/R-C'), { monto: 300, imputacion: { shell: { p: 50, m: 150 }, ypf: { p: 50, m: 150 } } }));
  await assertFails(setDoc(doc(g, 'data/erp/cheques/R-Q'), { beneficiario: 'X', importe: 500, fecha_pago: '2026-12-20', imputacion: { shell: { p: 50, m: 250 }, ypf: { p: 50, m: 250 } } }));
  await assertFails(setDoc(doc(g, 'data/erp/clientes/R-K'), { razon_social: 'X', imputacion: { shell: { p: 50, m: 0 }, ypf: { p: 50, m: 0 } } }));
});

/* ---------- fase 1: espacio reservado y fotos de datos ---------- */
test('espacio reservado: solo con la habilitación individual, sea cual sea el perfil', async () => {
  const con = (role, uid = `r-${role}`) => env.authenticatedContext(uid, { role, reservado: true }).firestore();
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/black_cheques/B0'), { importe: 1 }));
  for (const perfil of PERFILES) {
    await assertFails(getDoc(doc(como(perfil), 'data/erp/black_cheques/B0')), `${perfil} sin habilitación`);
    await assertFails(getDocs(collection(como(perfil), 'data/erp/black_cheques')));
    await assertFails(setDoc(doc(como(perfil), `data/erp/black_cheques/x-${perfil}`), { importe: 1 }));
    await assertFails(setDoc(doc(como(perfil, 'u9'), `data/erp/black_historial/x-${perfil}`), { usuario: 'u9', accion: 'Alta' }));
    await assertSucceeds(getDoc(doc(con(perfil), 'data/erp/black_cheques/B0')));
    await debe(perfil !== 'consulta', setDoc(doc(con(perfil), `data/erp/black_cheques/y-${perfil}`), { importe: 1 }));
  }
  // historial reservado: solo se agrega, a nombre propio; no se edita ni se borra
  const t = con('tesoreria', 'h1');
  await assertSucceeds(setDoc(doc(t, 'data/erp/black_historial/BH1'), { usuario: 'h1', accion: 'Alta' }));
  await assertFails(setDoc(doc(t, 'data/erp/black_historial/BH2'), { usuario: 'otro', accion: 'Alta' }));
  await assertFails(updateDoc(doc(t, 'data/erp/black_historial/BH1'), { accion: 'x' }));
  await assertFails(deleteDoc(doc(con('admin'), 'data/erp/black_historial/BH1')));
  await assertSucceeds(getDocs(collection(t, 'data/erp/black_historial')));
  // con contraseña provisoria la habilitación tampoco alcanza
  await assertFails(getDoc(doc(env.authenticatedContext('p', { role: 'admin', reservado: true, temp: true }).firestore(), 'data/erp/black_cheques/B0')));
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
  await assertSucceeds(setDoc(doc(db, 'data/erp/facturas/FV1'), factura));
  await assertSucceeds(updateDoc(doc(db, 'data/erp/facturas/FV1'), { vence: null, fecha_pago: '', neto: null, iva: '' }));
  await assertFails(updateDoc(doc(db, 'data/erp/facturas/FV1'), { vence: 20261220 }), 'fecha como número');
  await assertFails(updateDoc(doc(db, 'data/erp/facturas/FV1'), { vence: '20/12/2026' }), 'fecha en otro formato');
  await assertFails(updateDoc(doc(db, 'data/erp/facturas/FV1'), { neto: '1000' }), 'importe en texto');
  await assertFails(updateDoc(doc(db, 'data/erp/facturas/FV1'), { estado: 5 }), 'estado que no es texto');
  // el reparto también revisa el tipo de cada parte
  await assertFails(setDoc(doc(db, 'data/erp/egresos/RV1'), { importe: 100, imputacion: { tolosa: 50, olmos: { p: 100, m: 100 } } }), 'una parte que no es porcentaje + importe');
  await assertFails(setDoc(doc(db, 'data/erp/egresos/RV2'), { importe: 100, imputacion: { tolosa: { p: 50, m: -50 }, olmos: { p: 50, m: 150 } } }), 'importe negativo en una parte');
});

test('recibos de haberes: los cargan Contador y Recursos Humanos; el resto de los perfiles por área ni los lee', async () => {
  const recibo = { legajo: 'L-1', periodo: '2026-11', neto: 1000 };
  await assertSucceeds(setDoc(doc(como('contador'), 'data/erp/recibos/RH1'), recibo));
  await assertSucceeds(setDoc(doc(como('rrhh'), 'data/erp/recibos/RH2'), recibo));
  await assertSucceeds(getDoc(doc(como('rrhh'), 'data/erp/recibos/RH1')));
  await assertSucceeds(setDoc(doc(como('gerencia'), 'data/erp/recibos/RH3'), recibo));
  for (const perfil of ['administracion', 'finanzas', 'tesoreria', 'operaciones', 'comercial', 'consulta']) {
    await assertFails(setDoc(doc(como(perfil), `data/erp/recibos/RH-${perfil}`), recibo), `${perfil} no carga recibos`);
    await assertFails(getDoc(doc(como(perfil), 'data/erp/recibos/RH1')), `${perfil} no lee recibos`);
  }
  // el Contador entra solo a RRHH: lee legajos, no los modifica, y no ve nada de otras áreas
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'data/erp/legajos/LG1'), { nombre: 'Persona de prueba' }));
  await assertSucceeds(getDoc(doc(como('contador'), 'data/erp/legajos/LG1')));
  await assertFails(updateDoc(doc(como('contador'), 'data/erp/legajos/LG1'), { nombre: 'Otro' }));
  await assertFails(getDoc(doc(como('contador'), 'data/erp/facturas/F0')));
});

/* ---------- tope de Firestore: una operación no puede pasar de 1.000 comprobaciones de reglas ---------- */
// Si las reglas crecen de más, la base rechaza la operación aunque todo esté bien cargado. Los casos de abajo son los
// más pesados que arma la pantalla: repartidos entre las cuatro estaciones y con todos sus datos.
const cuatro = (t) => ({ shell: { p: 25, m: t / 4 }, ypf: { p: 25, m: t / 4 }, tolosa: { p: 25, m: t / 4 }, olmos: { p: 25, m: t / 4 } });
const leyenda4 = 'Shell 25 % · YPF 25 % · Tolosa 25 % · Olmos 25 %';
const plata = { neto: 100000, iva: 21000, perc_iibb: 0, otros_imp: 0, impuestos: 21000, intereses: 0 };
const facturaPesada = () => ({ tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-1', tercero: 'Proveedor', tercero_id: 'PRV-1', fecha: '2026-12-01', vence: '2026-12-20', categoria: 'Servicios', estado: 'Pendiente', ...plata, total: 121000, estacion: leyenda4, imputacion: cuatro(121000), imputacion_modo: 'iguales', creado: 'x', creado_por: 'tesoreria', creado_ts: serverTimestamp(), modificado: 'x', modificado_por: 'tesoreria' });
const hace1h = () => new Date(Date.now() - 3600e3);
const filaPesada = () => ({ fecha: '2026-12-13', estacion: 'Tolosa', turno: 'Mañana', producto: 'Gasoil V-Power / Infinia Diesel', cantidad: 1000.5, unidad: 'Litros', precio: 1499.9, cartel: 1499.9, precio_modificado: false, importe: 1500649.95, estado: 'Registrado', responsable: 'Nombre Inventado', observaciones: '', sin_ventas: false, creado: 'x', modificado: 'x', modificado_por: 'tesoreria' });
const de = (e, role) => e.authenticatedContext(role, { role }).firestore();
const PESADOS = [
  ['alta de una factura', (e, id) => setDoc(doc(de(e, 'tesoreria'), `data/erp/facturas/${id}`), facturaPesada())],
  ['anulación de una factura', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/facturas/${id}`), { ...facturaPesada(), creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'tesoreria'), `data/erp/facturas/${id}`), { estado: 'Anulada', estado_previo: 'Pendiente', motivo_anulacion: 'Cargada dos veces por error', anulado_por: 'tesoreria', anulado_el: 'x', modificado: 'y' });
  }],
  ['reactivación de una factura', async (e, id) => {
    await e.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), `data/erp/facturas/${id}`), { ...facturaPesada(), estado: 'Anulada', motivo_anulacion: 'Cargada dos veces por error', creado_ts: hace1h() }));
    return updateDoc(doc(de(e, 'gerencia'), `data/erp/facturas/${id}`), { estado: 'Pendiente', motivo_reactivacion: 'Estaba bien cargada', modificado: 'y' });
  }],
  ['alta de un vencimiento', (e, id) => setDoc(doc(de(e, 'administracion'), `data/erp/vencimientos/${id}`), { titulo: 'Seguro', tipo: 'Seguro', fecha: '2026-12-22', vence: '2026-12-22', vencimiento: '2026-12-22', estado: 'Pendiente', prioridad: 'Media', monto: 1000, estacion: leyenda4, imputacion: cuatro(1000), imputacion_modo: 'iguales', creado_ts: serverTimestamp(), creado_por: 'administracion' })],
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
  ['alta de un egreso', (e, id) => setDoc(doc(de(e, 'tesoreria'), `data/erp/egresos/${id}`), { fecha: '2026-12-01', vence: '2026-12-20', fecha_pago: '2026-12-20', concepto: 'x', categoria: 'Servicios', estado: 'Pendiente', ...plata, importe: 121000, total: 121000, estacion: leyenda4, imputacion: cuatro(121000), imputacion_modo: 'iguales', creado_ts: serverTimestamp(), creado_por: 'tesoreria' })],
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
    await assertFails(setDoc(doc(de(env2, 'consulta'), 'data/erp/facturas/MAR-X'), facturaPesada()));
  } finally { await env2.cleanup(); }
});
