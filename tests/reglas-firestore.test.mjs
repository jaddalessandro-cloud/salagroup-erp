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

test('préstamos y líneas de crédito: alta con lo mínimo, importes numéricos, se anulan y solo Administrador borra', async () => {
  const g = como('gerencia');
  const pmo = { banco: 'Banco Uno', estacion: 'Shell', capital: 1200000, cuotas_n: 12, tna: 60, primer_vencimiento: '2026-02-15', estado: 'Vigente', pagos: [] };
  await assertSucceeds(setDoc(doc(g, 'data/erp/prestamos/P1'), pmo));
  await assertFails(setDoc(doc(g, 'data/erp/prestamos/P2'), { ...pmo, capital: 0 }));
  await assertFails(setDoc(doc(g, 'data/erp/prestamos/P3'), { ...pmo, capital: '1200000' }));
  await assertFails(setDoc(doc(g, 'data/erp/prestamos/P4'), { ...pmo, banco: '' }));
  await assertFails(setDoc(doc(g, 'data/erp/prestamos/P5'), { ...pmo, primer_vencimiento: '15/02/2026' }));
  await assertFails(setDoc(doc(como('consulta'), 'data/erp/prestamos/P6'), pmo));
  // registrar un pago o el saldo al corte es una edición; el saldo en texto se rechaza
  await assertSucceeds(updateDoc(doc(g, 'data/erp/prestamos/P1'), { pagos: [{ id: 'a', n: 1, importe: 135390.49, fecha: '2026-02-15', estado: 'Pagado' }], corte_saldo: '' }));
  await assertFails(updateDoc(doc(g, 'data/erp/prestamos/P1'), { corte_saldo: 'setecientos mil' }));
  await assertFails(updateDoc(doc(como('consulta'), 'data/erp/prestamos/P1'), { estado: 'Cancelado' }));
  await assertSucceeds(updateDoc(doc(g, 'data/erp/prestamos/P1'), { estado: 'Anulado', motivo_anulacion: 'cargado dos veces' }));
  await assertFails(deleteDoc(doc(g, 'data/erp/prestamos/P1')));
  await assertSucceeds(deleteDoc(doc(como('admin'), 'data/erp/prestamos/P1')));

  const lin = { banco: 'Banco Uno', estacion: 'Shell', tipo: 'VN', autorizado: 1000000, utilizado: 250000 };
  await assertSucceeds(setDoc(doc(g, 'data/erp/lineas_credito/L1'), lin));
  await assertFails(setDoc(doc(g, 'data/erp/lineas_credito/L2'), { ...lin, tipo: '' }));
  await assertFails(setDoc(doc(g, 'data/erp/lineas_credito/L3'), { ...lin, autorizado: 'un millón' }));
  await assertFails(updateDoc(doc(g, 'data/erp/lineas_credito/L1'), { utilizado: '250000' }));
  await assertSucceeds(updateDoc(doc(g, 'data/erp/lineas_credito/L1'), { utilizado: 300000 }));
  await assertFails(deleteDoc(doc(g, 'data/erp/lineas_credito/L1')));
  await assertSucceeds(deleteDoc(doc(como('admin'), 'data/erp/lineas_credito/L1')));
});

test('datos del traspaso y de respaldo: los escribe solo el servidor', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'sistema/migracion_gsala'), { cargados: {} }));
  await assertSucceeds(getDoc(doc(como('consulta'), 'sistema/migracion_gsala')));
  await assertFails(setDoc(doc(como('admin'), 'sistema/migracion_gsala'), { cargados: {} }));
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
