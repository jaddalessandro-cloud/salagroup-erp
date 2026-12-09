// Pruebas de las reglas de Firestore contra el emulador: npm run test:reglas
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, deleteDoc, getDoc, collection, getDocs } from 'firebase/firestore';

let env;
const como = (role, uid = role) => env.authenticatedContext(uid, { role }).firestore();
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-reglas', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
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

test('cheques: importe y fecha de pago obligatorios', async () => {
  const db = como('gerencia');
  await assertSucceeds(setDoc(doc(db, 'data/erp/cheques/C1'), { beneficiario: 'X', importe: 500, fecha_pago: '2026-12-20', direccion: 'Emitido' }));
  await assertFails(setDoc(doc(db, 'data/erp/cheques/C2'), { beneficiario: 'X', importe: 500 }));
});

test('Gerencia anula pero no borra comprobantes; Administrador sí puede borrar', async () => {
  const g = como('gerencia');
  await assertSucceeds(updateDoc(doc(g, 'data/erp/facturas/F2'), { estado: 'Anulada', motivo_anulacion: 'duplicada' }));
  await assertFails(deleteDoc(doc(g, 'data/erp/facturas/F2')));
  await assertSucceeds(deleteDoc(doc(como('admin'), 'data/erp/facturas/F2')));
});

test('Gerencia sigue pudiendo borrar registros que no son comprobantes', async () => {
  const g = como('gerencia');
  await assertSucceeds(setDoc(doc(g, 'data/erp/clientes/K1'), { razon_social: 'Cliente' }));
  await assertSucceeds(deleteDoc(doc(g, 'data/erp/clientes/K1')));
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
