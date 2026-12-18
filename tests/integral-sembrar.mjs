/**
 * Deja el emulador listo para la prueba integral (tests/integral.cjs): base vacía, un Administrador con
 * contraseña provisoria, el índice de Drive y una planilla de planes de pago. Todo inventado; solo corre
 * contra los emuladores locales.
 */
import { createRequire } from 'node:module';
import { DOMINIO } from '../functions/lib/reglas.js';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('Solo para los emuladores: faltan FIRESTORE_EMULATOR_HOST y FIREBASE_AUTH_EMULATOR_HOST.'); process.exit(1); }
const PROYECTO = process.env.GCLOUD_PROJECT || 'demo-salagroup';
const CLAVE = process.env.CLAVE_INICIAL || 'Provisoria2026x';
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

for (const url of [`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROYECTO}/accounts`, `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROYECTO}/databases/(default)/documents`]) {
  const r = await fetch(url, { method: 'DELETE' }); if (!r.ok) throw new Error(`no se pudo vaciar ${url}: ${r.status}`);
}
initializeApp({ projectId: PROYECTO });
const auth = getAuth(), db = getFirestore();

const u = await auth.createUser({ email: `integral.admin@${DOMINIO}`, password: CLAVE, displayName: 'Integral Admin' });
await auth.setCustomUserClaims(u.uid, { role: 'admin', temp: true });
await db.doc(`usuarios/${u.uid}`).set({ usuario: 'integral.admin', nombre: 'Integral Admin', perfil: 'admin', activo: true, clave_provisoria: true });

// índice de Drive, partido en dos documentos como en producción
const carpeta = { id: 'c1', nombre: 'ESTACIONES', carpeta_id: '', url: 'https://drive.google.com/drive/folders/prueba', modificado: '2026-12-01T00:00:00.000Z' };
const archivo = (i, nombre) => ({ id: `a${i}`, nombre, tipo: 'application/pdf', carpeta_id: 'c1', creado: '2026-11-01T00:00:00.000Z', modificado: '2026-12-01T00:00:00.000Z', url: `https://drive.google.com/file/d/prueba${i}/view`, tamano: 1000 * i });
await db.doc('datasets/drive_carpetas').set({ origen: 'drive', parte_de: 'drive_carpetas', parte: 1, partes: 1, rows: [carpeta] });
await db.doc('datasets/drive_archivos').set({ origen: 'drive', parte_de: 'drive_archivos', parte: 1, partes: 2, rows: [archivo(1, 'Contrato de alquiler de prueba.pdf'), archivo(2, 'Extracto bancario de prueba.pdf')] });
await db.doc('datasets/drive_archivos__2').set({ origen: 'drive', parte_de: 'drive_archivos', parte: 2, partes: 2, rows: [archivo(3, 'Planilla de caja de prueba.pdf')] });

// planilla de planes de pago: un plan con cinco cuotas pendientes que debita el día 20
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date()); // la fecha de la Argentina, que es la que usa el servidor
await db.doc('datasets/planes_pago').set({ fuente: 'Prueba', columns: [], rows: [
  { tipo: 'Plan', empresa: 'Shell (DSB)', organismo: 'ARCA', plan: 'T900001', cuotas_total: 12, cuota_actual: 8, cuotas_pendientes: 5, importe_cuota: 10000, fecha_debito: `${hoy.slice(0, 8)}20`, estado: 'Vigente', nota: '', obligaciones: 'IVA', banco_debito: 'Banco Prueba Uno', ref: hoy },
] });
await db.doc('sistema/respaldo').set({ ok: true });
console.log('Emulador listo para la prueba integral: integral.admin (contraseña provisoria), índice de Drive y planilla de planes.');
process.exit(0);
