/**
 * Deja el emulador listo para la prueba de perfiles (tests/perfiles.cjs): un usuario de cada perfil
 * y registros inventados en todas las colecciones (también las guardadas sin pantalla) y planillas. Solo corre contra los emuladores locales.
 *
 *   FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node tests/perfiles-sembrar.mjs
 */
import { createRequire } from 'node:module';
import { PERFILES, NOMBRES, COLECCION_AREA, PLANILLA_AREAS, CONGELADAS } from '../functions/lib/permisos.js';
import { DOMINIO } from '../functions/lib/reglas.js';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('Solo para los emuladores: faltan FIRESTORE_EMULATOR_HOST y FIREBASE_AUTH_EMULATOR_HOST.'); process.exit(1); }
const PROYECTO = process.env.GCLOUD_PROJECT || 'demo-salagroup';
const CLAVE = process.env.CLAVE_PRUEBA || 'PerfilPrueba2026x';
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

// base y usuarios en blanco
for (const url of [`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROYECTO}/accounts`, `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROYECTO}/databases/(default)/documents`]) {
  const r = await fetch(url, { method: 'DELETE' }); if (!r.ok) throw new Error(`no se pudo vaciar ${url}: ${r.status}`);
}
initializeApp({ projectId: PROYECTO });
const auth = getAuth(), db = getFirestore();

export const usuarioDe = (perfil) => `prueba.${perfil}`;
for (const perfil of PERFILES) {
  const u = await auth.createUser({ email: `${usuarioDe(perfil)}@${DOMINIO}`, password: CLAVE, displayName: `Prueba ${NOMBRES[perfil]}` });
  await auth.setCustomUserClaims(u.uid, { role: perfil, temp: false });
  await db.doc(`usuarios/${u.uid}`).set({ usuario: usuarioDe(perfil), nombre: `Prueba ${NOMBRES[perfil]}`, perfil, activo: true, clave_provisoria: false });
}
// Black Edition: tres personas con la habilitación reservada (aparte del perfil), para tests/black.mjs y tests/black.cjs.
// Los usuarios «prueba.<perfil>» de arriba no la tienen: el Administrador de prueba queda sin acceso al espacio reservado.
export const RESERVADOS = [['reservado', 'tesoreria', 'Prueba Con Acceso'], ['reservado.dos', 'gerencia', 'Prueba Segundo Acceso'], ['reservado.consulta', 'consulta', 'Prueba Acceso De Consulta']];
for (const [nombre, perfil, visible] of RESERVADOS) {
  const u = await auth.createUser({ email: `prueba.${nombre}@${DOMINIO}`, password: CLAVE, displayName: visible });
  await auth.setCustomUserClaims(u.uid, { role: perfil, temp: false, reservado: true });
  await db.doc(`usuarios/${u.uid}`).set({ usuario: `prueba.${nombre}`, nombre: visible, perfil, activo: true, clave_provisoria: false, reservado: true });
}

// registros inventados: dos por colección, con la forma que espera cada pantalla
const E = 'Shell';
const FORMA = {
  vencimientos: { titulo: 'Habilitación municipal', tipo: 'Habilitación', fecha: '2026-12-22', estacion: E, estado: 'Pendiente', prioridad: 'Media' },
  contratos: { titulo: 'Alquiler del depósito', contraparte: 'Inmobiliaria Prueba', inicio: '2026-01-01', fin: '2027-01-01', estacion: E, estado: 'Vigente' },
  societaria: { titulo: 'Acta de asamblea', tipo: 'Acta', vence: '2027-03-31', estacion: E, estado: 'Vigente' },
  seguros: { compania: 'Seguros Prueba', poliza: 'P-1001', ramo: 'Incendio', vigencia_hasta: '2027-02-28', estacion: E, estado: 'Vigente' },
  habilitaciones: { estacion_id: 'shell', estacion: E, tipo: 'Bomberos', organismo: 'Organismo Prueba', otorgada: '2026-01-10', vence: '2027-01-10', responsable: 'Persona De Prueba', estado: 'Vigente' },
  tramites: { titulo: 'Renovación de matrícula', organismo: 'Organismo Prueba', vence: '2027-01-15', estacion: E, estado: 'Iniciado' },
  egresos: { fecha: '2026-12-05', concepto: 'Servicio de limpieza', categoria: 'Servicios', importe: 120000, estacion: E, estado: 'Pagado', medio: 'Transferencia' },
  pagos_prov: { fecha: '2026-12-06', proveedor: 'Proveedor Prueba SA', importe: 50000, estacion: E, estado: 'Registrado', medio: 'Transferencia' },
  cheques: { direccion: 'Emitido', beneficiario: 'Proveedor Prueba SA', fecha_emision: '2026-12-01', fecha_pago: '2026-12-28', importe: 300000, estado: 'Emitido', banco: 'Banco Uno', numero: '1001', estacion: E },
  cheques_estado: { estado: 'Entregado', fecha: '2026-12-02T10:00:00.000Z' },
  cuentas: { tipo: 'Cobrar', tercero: 'Cliente Prueba SRL', comprobante: 'Saldo inicial', monto: 80000, vencimiento: '2026-12-30', estacion: E, estado: 'Pendiente' },
  facturas: { tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000001', tercero: 'Proveedor Prueba SA', fecha: '2026-12-01', vence: '2026-12-26', total: 250000, estacion: E, estado: 'Pendiente' },
  ordenes_compra: { numero: 'OC-1', proveedor: 'Proveedor Prueba SA', fecha: '2026-12-01', fecha_pago: '2026-12-29', monto: 90000, estacion: E, estado: 'Pendiente de pago' },
  proveedores: { razon_social: 'Proveedor Prueba SA', cuit: '30-00000001-1', estacion: E, estado: 'Activo' },
  clientes: { razon_social: 'Cliente Prueba SRL', cuit: '30-00000002-9', estacion: E, estado: 'Activo', proximo_contacto: '2026-12-23', proximo_motivo: 'Renovar acuerdo' },
  prestamos: { banco: 'Banco Uno', estacion: E, descripcion: 'Capital de trabajo', tipo: 'Préstamo', sistema: 'Francés', frecuencia: 'Mensual', moneda: 'ARS', capital: 1200000, cuotas_n: 12, tna: 60, primer_vencimiento: '2026-08-15', estado: 'Vigente', pagos: [] },
  lineas_credito: { banco: 'Banco Uno', estacion: E, tipo: 'ACC', autorizado: 1000000, utilizado: 250000, estado: 'Vigente' },
  planes_fin: { nombre: 'Plan de prueba', acreedor: 'Organismo Prueba', estacion: E, total: 600000, cuotas_n: 6, estado: 'Vigente', cuotas: [] },
  plan_cuotas: { plan: 'Plan de prueba', n: 1, importe: 100000, vence: '2026-12-27', estado: 'Pendiente' },
  turnos_cierre: { fecha: '2026-11-03', estacion: E, turno: 'Mañana', estado: 'Cerrado', responsable: 'Persona De Prueba', efectivo: 100000, tarjetas: 0, qr: 0, total_vendido: 100000, total_cobrado: 100000, diferencia: 0, tolerancia: 10000 },
  ventas_especiales: { fecha: '2026-12-05', estacion: E, turno: 'Mañana', producto: 'Nafta Súper', cantidad: 100, precio: 1400, importe: 140000, total: 140000, descuento: 0, canal: 'Por cantidad', cobro: 'Contado', patente: 'AB 123 CD', estado: 'Registrada' },
  caja: { fecha: '2026-12-10', tipo: 'Ingreso', concepto: 'Venta de contado', importe: 45000, estacion: E, estado: 'Registrado' },
  cuentas_banco: { banco: 'Banco Uno', titular: 'Empresa de prueba', estacion: E, moneda: 'ARS', saldo: 500000, fecha_saldo: '2026-12-10', estado: 'Vigente' },
  extractos: { banco: 'Banco Uno', estacion: E, desde: '2026-11-01', hasta: '2026-11-30', estado: 'Cargado' },
  extracto_mov: { extracto: 'base-1', fecha: '2026-11-15', concepto: 'Transferencia recibida', importe: 10000 },
  conciliacion: { estado: 'Conciliado a mano', obs: 'prueba' },
  bancos: { nombre: 'Banco Uno', estado: 'Activa' },
  oportunidades: { titulo: 'Flota de camiones', cliente: 'Cliente Prueba SRL', etapa: 'Propuesta', monto: 900000, estacion: E, estado: 'Abierta' },
  precios: { producto: 'Nafta súper', precio: 1500, desde: '2026-12-01', estacion: E, estado: 'Vigente' },
  tienda: { fecha: '2026-12-09', concepto: 'Ventas de tienda', importe: 70000, estacion: E, estado: 'Registrado' },
  flota: { dominio: 'AB123CD', descripcion: 'Camioneta de reparto', vto_vtv: '2027-04-30', vto_seguro: '2027-01-31', estacion: E },
  ordenes_trabajo: { titulo: 'Cambio de surtidor', responsable: 'Mantenimiento', vence: '2026-12-24', estacion: E, estado: 'Pendiente' },
  mantenimientos: { dominio: 'AB123CD', tipo: 'Service', proximo: '2027-01-20', taller: 'Taller Prueba', estacion: E, estado: 'Programado' },
  ventas_fisicas: { desde: '2026-12-01', hasta: '2026-12-07', producto: 'Nafta súper', cantidad: 12000, unidad: 'Litros', estacion: E, estado: 'Registrado' },
  legajos: { nombre: 'Persona De Prueba', sector: 'Playa', puesto: 'Playero', fecha_nac: '1990-12-20', ingreso: '2020-03-01', contratacion: 'RRHH A', estacion: E, estado: 'Activo' },
  recibos: { legajo_id: 'base-1', legajo: 'De Prueba, Persona', periodo: '2026-11', tipo: 'Mensual', bruto: 1000000, descuentos: 170000, neto: 830000, aportes: 250000, costo: 1250000, estacion: E, estado: 'Cargado' },
  // fase 8: período de haberes y totales por estación sin nombres (los ve quien ve Gastos)
  haberes_periodos: { periodo: '2026-10', estado: 'Abierto' },
  haberes_totales: { periodo: '2026-11', estacion_id: 'shell', estacion: 'Shell', netos: 830000, descuentos: 170000, contribuciones: 250000, cargas_sociales: 420000, bruto: 1000000, costo: 1250000, recibos: 1 },
  // fase 5: recepciones de mercadería, cobros a clientes y comprobantes B (los B los leen solo Administrador y Gerencia)
  recepciones: { fecha: '2026-12-03', hora: '10:30', oc_id: 'base-1', oc_numero: 'OC-1', proveedor: 'Proveedor Prueba SA', remito: 'R-0001-00000001', estacion: E, renglones: [{ producto: 'Aceite', cantidad: 10, unidad: 'Unidades', precio: 9000 }], recibio: 'Persona De Prueba', estado: 'Registrada' },
  cobros: { fecha: '2026-12-07', cliente: 'Cliente Prueba SRL', importe: 40000, medio: 'Transferencia', referencia: 'TR-1', estacion: E, estado: 'Registrado', aplicaciones: [] },
  gastos_b: { fecha: '2026-12-08', persona: 'Persona De Prueba', concepto: 'Arreglo menor', rubro: 'Mantenimiento', total: 15000, estacion: E, estado: 'Registrado' },
  proyectos: { nombre: 'Remodelación de prueba', estacion: E, presupuesto: 2000000, ejecutado: 500000, avance: 0.25, estado: 'En curso' },
};
let n = 0;
const TODAS = [...Object.keys(COLECCION_AREA), ...CONGELADAS];
for (const col of TODAS) {
  if (!FORMA[col]) throw new Error(`falta la forma de ${col}`);
  for (const i of [1, 2]) { await db.doc(`data/erp/${col}/base-${i}`).set(FORMA[col]); n += 1; }
}
await db.doc('data/erp/config/avisos').set({ amarillo_dias: 15, alta_dias: 3 });
await db.doc('data/erp/historial/h-base').set({ usuario: 'instalación', coleccion: 'config', registro: 'avisos', accion: 'Alta', fecha: '2026-12-01T12:00:00.000Z' });

// planillas: vacías, salvo el índice de Drive, que viene partido en dos documentos como en producción
for (const id of Object.keys(PLANILLA_AREAS)) await db.doc(`datasets/${id}`).set({ rows: [], columns: [], fuente: 'Prueba' });
const carpeta = { id: 'c1', nombre: 'ESTACIONES', carpeta_id: '', url: 'https://drive.google.com/drive/folders/prueba', modificado: '2026-12-01T00:00:00.000Z' };
const archivo = (i) => ({ id: `a${i}`, nombre: `Documento de prueba ${i}.pdf`, tipo: 'application/pdf', carpeta_id: 'c1', creado: '2026-11-01T00:00:00.000Z', modificado: '2026-12-01T00:00:00.000Z', url: 'https://drive.google.com/file/d/prueba', tamano: 1000 });
await db.doc('datasets/drive_carpetas').set({ origen: 'drive', parte_de: 'drive_carpetas', parte: 1, partes: 1, rows: [carpeta] });
await db.doc('datasets/drive_archivos').set({ origen: 'drive', parte_de: 'drive_archivos', parte: 1, partes: 2, rows: [archivo(1), archivo(2)] });
await db.doc('datasets/drive_archivos__2').set({ origen: 'drive', parte_de: 'drive_archivos', parte: 2, partes: 2, rows: [archivo(3)] });
await db.doc('datasets/planilla_sin_clasificar').set({ rows: [{ dato: 'reservado' }] });
await db.doc('sistema/respaldo').set({ ok: true });

console.log(`Emulador listo: ${PERFILES.length} usuarios (uno por perfil), ${n} registros en ${TODAS.length} colecciones y ${Object.keys(PLANILLA_AREAS).length} planillas.`);
process.exit(0);
