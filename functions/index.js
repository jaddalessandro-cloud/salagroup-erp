/**
 * Funciones del servidor del ERP Sala Group.
 *
 * - Usuarios: alta, perfil, baja/reactivación y contraseñas provisorias (solo Administrador).
 * - Cambio de contraseña propio (obligatorio al primer ingreso).
 * - Registro de accesos y auditoría de cada alta, modificación y baja.
 * - Respaldo diario de la base de datos.
 * - Sincronización de solo lectura de la carpeta ESTACIONES de Google Drive.
 * - Resumen de solo lectura para GSala Finanzas (ventas, gastos, compras y planes de pago en totales).
 * - Ventas: cierre de turno (cobros, diferencia y tolerancia), reapertura, revisión y ventas especiales.
 */
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { onDocumentWrittenWithAuthContext } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { logger } from 'firebase-functions';
import { randomInt, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { DOMINIO, PERFILES, normalizarUsuario, errorUsuario, validarClave, claveProvisoria, perfilNombre } from './lib/reglas.js';
import { editaArea, RESERVADAS } from './lib/permisos.js';
import { recorrerCarpeta, partirFilas } from './lib/drive.js';
import { leerPlanesDePago, leerListaTerceros, claveNombre, repartirTerceros } from './lib/planillas.js';
import { leerComprobante, TIPOS_ADMITIDOS, MODELO } from './lib/lectura.js';
import { COLECCIONES_GSALA, DESTINOS as DESTINOS_GSALA, documentosRest, convertir as convertirGsala, comparar as compararGsala } from './lib/gsala.js';
import { resumir } from './lib/resumen.js';
import { tomarFoto, compararFotos } from './lib/foto.js';
import * as CI from './lib/cierre.js';
import * as TE from './lib/terceros.js';
import { IDS as TE_IDS } from './lib/estaciones.js';
import { crearLibro } from './libro.js';
import { crearBlack } from './black.js';
import { crearOperativo } from './operativo.js';
import { crearHaberes } from './haberes.js';

initializeApp();
setGlobalOptions({ region: 'southamerica-east1', maxInstances: 5 });

const db = getFirestore();
const auth = getAuth();
const ZONA = 'America/Argentina/Buenos_Aires';
const DRIVE_RAIZ = process.env.DRIVE_CARPETA_ESTACIONES || '1tS741373VbJ-Gl39qvAm5n2EdYrOZeFR';

/* ---------- ayudas ---------- */
const exigirSesion = (req) => {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Tenés que ingresar al sistema.');
  return req.auth;
};
const exigirAdmin = (req) => {
  const a = exigirSesion(req);
  if (a.token.role !== 'admin' || a.token.temp === true) throw new HttpsError('permission-denied', 'Solo un Administrador puede hacer esto.');
  return a;
};
const registrarAcceso = (datos) => db.collection('accesos').add({ ...datos, fecha: FieldValue.serverTimestamp() });
const origen = (req) => ({
  ip: String((req.rawRequest && (req.rawRequest.headers['x-forwarded-for'] || req.rawRequest.ip)) || '').split(',')[0].trim().slice(0, 60),
  agente: String((req.rawRequest && req.rawRequest.headers['user-agent']) || '').slice(0, 200),
});
/** Marcas de la credencial: el perfil, la contraseña provisoria y la habilitación reservada (que no depende del perfil). */
const marcas = (u, perfil, temp) => ({ role: perfil, temp: !!temp, ...(u && u.get('reservado') === true ? { reservado: true } : {}) });
/** La habilitación reservada vale si está en la credencial y, además, sigue en la ficha de una persona activa. */
const tieneMarca = async (a) => {
  if (a.token.reservado !== true || a.token.temp === true) return false;
  const u = await db.doc(`usuarios/${a.uid}`).get();
  return u.exists && u.get('activo') !== false && u.get('reservado') === true;
};
const contarAdmins = async () => (await db.collection('usuarios').where('perfil', '==', 'admin').where('activo', '==', true).count().get()).data().count;

/* ---------- usuarios (solo Administrador) ---------- */
export const crearUsuario = onCall(async (req) => {
  const admin = exigirAdmin(req);
  const usuario = normalizarUsuario(req.data && req.data.usuario);
  if (errorUsuario(usuario)) throw new HttpsError('invalid-argument', errorUsuario(usuario));
  const nombre = String((req.data && req.data.nombre) || '').trim().slice(0, 80);
  const perfil = String((req.data && req.data.perfil) || '');
  if (!nombre) throw new HttpsError('invalid-argument', 'Falta el nombre.');
  if (!PERFILES.includes(perfil)) throw new HttpsError('invalid-argument', 'Perfil no válido.');
  const clave = claveProvisoria(randomInt);
  let rec;
  try {
    rec = await auth.createUser({ email: `${usuario}@${DOMINIO}`, password: clave, displayName: nombre });
  } catch (e) {
    if (e.code === 'auth/email-already-exists') throw new HttpsError('already-exists', 'Ese usuario ya existe.');
    throw e;
  }
  await auth.setCustomUserClaims(rec.uid, { role: perfil, temp: true });
  await db.doc(`usuarios/${rec.uid}`).set({ usuario, nombre, perfil, activo: true, clave_provisoria: true, creado: FieldValue.serverTimestamp(), creado_por: admin.uid });
  await registrarAcceso({ uid: admin.uid, evento: 'Alta de usuario', detalle: `${usuario} (${perfilNombre(perfil)})`, ...origen(req) });
  return { uid: rec.uid, usuario, clave };
});

export const restablecerClave = onCall(async (req) => {
  const admin = exigirAdmin(req);
  const uid = String((req.data && req.data.uid) || '');
  const u = await db.doc(`usuarios/${uid}`).get();
  if (!u.exists) throw new HttpsError('not-found', 'Usuario inexistente.');
  // Con la contraseña provisoria de una persona se puede entrar como ella. Si esa persona tiene la habilitación reservada,
  // generarla equivale a entrar a Black Edition: por eso solo la genera otra persona que también la tiene.
  if (u.get('reservado') === true && !(await tieneMarca(admin))) throw new HttpsError('permission-denied', 'Esta persona tiene acceso a Black Edition: su contraseña provisoria la genera solo otra persona que también lo tiene.');
  const clave = claveProvisoria(randomInt);
  await auth.updateUser(uid, { password: clave });
  await auth.setCustomUserClaims(uid, marcas(u, u.get('perfil'), true));
  await auth.revokeRefreshTokens(uid);
  await u.ref.update({ clave_provisoria: true, modificado: FieldValue.serverTimestamp(), modificado_por: admin.uid });
  await registrarAcceso({ uid: admin.uid, evento: 'Contraseña provisoria', detalle: u.get('usuario'), ...origen(req) });
  return { usuario: u.get('usuario'), clave };
});

export const cambiarPerfil = onCall(async (req) => {
  const admin = exigirAdmin(req);
  const uid = String((req.data && req.data.uid) || '');
  const perfil = String((req.data && req.data.perfil) || '');
  if (!PERFILES.includes(perfil)) throw new HttpsError('invalid-argument', 'Perfil no válido.');
  const u = await db.doc(`usuarios/${uid}`).get();
  if (!u.exists) throw new HttpsError('not-found', 'Usuario inexistente.');
  if (u.get('perfil') === 'admin' && perfil !== 'admin' && (await contarAdmins()) <= 1) throw new HttpsError('failed-precondition', 'Tiene que quedar al menos un Administrador activo.');
  await auth.setCustomUserClaims(uid, marcas(u, perfil, u.get('clave_provisoria')));
  await auth.revokeRefreshTokens(uid);
  await u.ref.update({ perfil, modificado: FieldValue.serverTimestamp(), modificado_por: admin.uid });
  await registrarAcceso({ uid: admin.uid, evento: 'Cambio de perfil', detalle: `${u.get('usuario')}: ${perfilNombre(u.get('perfil'))} → ${perfilNombre(perfil)}`, ...origen(req) });
  return { ok: true };
});

export const activarUsuario = onCall(async (req) => {
  const admin = exigirAdmin(req);
  const uid = String((req.data && req.data.uid) || '');
  const activo = !!(req.data && req.data.activo);
  if (uid === admin.uid && !activo) throw new HttpsError('failed-precondition', 'No podés desactivar tu propio usuario.');
  const u = await db.doc(`usuarios/${uid}`).get();
  if (!u.exists) throw new HttpsError('not-found', 'Usuario inexistente.');
  if (!activo && u.get('perfil') === 'admin' && (await contarAdmins()) <= 1) throw new HttpsError('failed-precondition', 'Tiene que quedar al menos un Administrador activo.');
  await auth.updateUser(uid, { disabled: !activo });
  if (!activo) await auth.revokeRefreshTokens(uid);
  await u.ref.update({ activo, modificado: FieldValue.serverTimestamp(), modificado_por: admin.uid });
  await registrarAcceso({ uid: admin.uid, evento: activo ? 'Reactivación de usuario' : 'Baja de usuario', detalle: u.get('usuario'), ...origen(req) });
  return { ok: true };
});

/* ---------- habilitación reservada (espacio Black Edition) ---------- */
// Es una marca en la credencial de la persona, aparte del perfil. La otorga y la quita solo quien ya la tiene.
// La primera vez no la tiene nadie: en ese único caso la otorga un Administrador.
export const habilitarReservado = onCall(async (req) => {
  const a = exigirSesion(req);
  if (a.token.temp === true) throw new HttpsError('permission-denied', 'Primero cambiá tu contraseña provisoria.');
  const uid = String((req.data && req.data.uid) || '');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new HttpsError('invalid-argument', 'Falta indicar la persona.');
  const activo = !!(req.data && req.data.activo);
  const INICIO = db.doc('privado/black_inicio');
  // La primera habilitación la otorgó un Administrador una sola vez. Ese camino queda cerrado para siempre en cuanto hubo
  // una: lo dicen el testigo, cualquier ficha con la marca o el registro de accesos (que el navegador no puede escribir).
  const yaHubo = !(await db.collection('accesos').where('evento', '==', 'Habilitación reservada otorgada').limit(1).get()).empty;
  // Todo en una sola operación: quién la tiene, si queda alguien y el cambio en la ficha. Dos pedidos a la vez no pueden
  // dejar el espacio sin nadie. La ficha manda: la credencial se cambia después, y sin la ficha no vale.
  const r = await db.runTransaction(async (tx) => {
    const quien = await tx.get(db.doc(`usuarios/${a.uid}`));
    const inicio = await tx.get(INICIO);
    const con = (await tx.get(db.collection('usuarios').where('reservado', '==', true))).docs;
    const vivo = quien.exists && quien.get('activo') !== false;
    // La credencial sola no alcanza: la marca tiene que seguir en la ficha de quien la otorga. Así, a quien se le quitó
    // la habilitación no puede devolvérsela con la credencial vieja, que sigue viva hasta una hora.
    const laTiene = a.token.reservado === true && vivo && quien.get('reservado') === true;
    const primera = !inicio.exists && !yaHubo && con.length === 0 && activo && vivo && a.token.role === 'admin' && quien.get('perfil') === 'admin';
    if (!laTiene && !primera) throw new HttpsError('permission-denied', 'La habilitación reservada la otorga solo quien ya la tiene.');
    const u = await tx.get(db.doc(`usuarios/${uid}`));
    if (!u.exists || u.get('activo') === false) throw new HttpsError('not-found', 'Usuario inexistente o inactivo.');
    const activas = con.filter((x) => x.get('activo') !== false && x.id !== uid).length;
    if (!activo && u.get('reservado') === true && activas < 1) throw new HttpsError('failed-precondition', 'Tiene que quedar al menos una persona habilitada.');
    tx.update(u.ref, { reservado: activo, modificado: FieldValue.serverTimestamp(), modificado_por: a.uid });
    tx.set(INICIO, { iniciado: true, ultimo: new Date().toISOString() }, { merge: true });
    tx.set(db.collection('data/erp/black_historial').doc(), { fecha: new Date().toISOString(), usuario: a.uid, usuario_nombre: String(quien.get('nombre') || quien.get('usuario') || '').slice(0, 80), cheque: '', numero: '', accion: activo ? 'Acceso otorgado' : 'Acceso quitado', detalle: `${activo ? 'Se otorgó' : 'Se quitó'} el acceso a Black Edition a ${u.get('nombre') || u.get('usuario')} (${u.get('usuario')})`, cambios: [] });
    return { perfil: u.get('perfil'), temp: !!u.get('clave_provisoria'), usuario: u.get('usuario') };
  });
  await auth.setCustomUserClaims(uid, { role: r.perfil, temp: r.temp, ...(activo ? { reservado: true } : {}) });
  await auth.revokeRefreshTokens(uid);
  await registrarAcceso({ uid: a.uid, evento: activo ? 'Habilitación reservada otorgada' : 'Habilitación reservada quitada', detalle: r.usuario, ...origen(req) });
  return { ok: true };
});

/* ---------- contraseña propia ---------- */
// El navegador vuelve a pedir la contraseña actual antes de llamar (reautenticación);
// acá se exige que ese ingreso sea reciente y se valida la política de contraseñas.
export const cambiarClave = onCall(async (req) => {
  const a = exigirSesion(req);
  const nueva = String((req.data && req.data.nueva) || '');
  const authTime = Number(a.token.auth_time || 0) * 1000;
  if (Date.now() - authTime > 5 * 60 * 1000) throw new HttpsError('failed-precondition', 'Volvé a ingresar tu contraseña actual.');
  const u = await db.doc(`usuarios/${a.uid}`).get();
  if (!u.exists || u.get('activo') === false) throw new HttpsError('permission-denied', 'Usuario no habilitado.');
  const error = validarClave(nueva, u.get('usuario'), u.get('nombre'));
  if (error) throw new HttpsError('invalid-argument', error);
  await auth.updateUser(a.uid, { password: nueva });
  await auth.setCustomUserClaims(a.uid, marcas(u, u.get('perfil'), false));
  await u.ref.update({ clave_provisoria: false, clave_cambiada: FieldValue.serverTimestamp() });
  await registrarAcceso({ uid: a.uid, evento: 'Cambio de contraseña', detalle: u.get('usuario'), ...origen(req) });
  return { ok: true };
});

/* ---------- registro de ingresos ---------- */
export const registrarIngreso = onCall(async (req) => {
  const a = exigirSesion(req);
  const u = await db.doc(`usuarios/${a.uid}`).get();
  await db.doc(`usuarios/${a.uid}`).set({ ultimo_ingreso: FieldValue.serverTimestamp() }, { merge: true });
  await registrarAcceso({ uid: a.uid, evento: 'Ingreso al sistema', detalle: u.exists ? u.get('usuario') : '', ...origen(req) });
  return { ok: true };
});

/* ---------- auditoría de cada cambio ---------- */
export const auditar = onDocumentWrittenWithAuthContext('data/erp/{col}/{id}', async (ev) => {
  const antes = ev.data && ev.data.before && ev.data.before.exists ? ev.data.before.data() : null;
  const despues = ev.data && ev.data.after && ev.data.after.exists ? ev.data.after.data() : null;
  if (ev.params.col === 'historial' && antes === null) return; // el historial ya es un registro
  if (RESERVADAS.includes(ev.params.col)) return; // el espacio reservado lleva su historial aparte: nada de él va a la auditoría general
  const accion = !antes ? 'Alta' : !despues ? 'Baja' : 'Modificación';
  const campos = [...new Set([...Object.keys(antes || {}), ...Object.keys(despues || {})])]
    .filter((k) => JSON.stringify((antes || {})[k]) !== JSON.stringify((despues || {})[k]));
  await db.collection('auditoria').add({
    fecha: FieldValue.serverTimestamp(),
    coleccion: ev.params.col,
    registro: ev.params.id,
    accion,
    uid: ev.authId || '',
    tipo_autor: ev.authType || '',
    campos: campos.slice(0, 60),
    // en una baja se guarda el registro completo para poder recuperarlo
    anterior: accion === 'Baja' ? JSON.stringify(antes).slice(0, 200000) : null,
  });
});

/* ---------- respaldo diario de la base de datos ---------- */
// Se guarda en el depósito de Storage del proyecto, carpeta respaldos/ (las reglas no la dejan leer desde la página).
// Se conservan 30 días: los respaldos más viejos se borran solos.
const DIAS_RESPALDO = 30;
const CARPETA_RESPALDOS = 'respaldos/json/';
const bucketRespaldos = async () => {
  const { getStorage } = await import('firebase-admin/storage');
  const proyecto = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT;
  return getStorage().bucket(process.env.BUCKET_RESPALDOS || `${proyecto}.firebasestorage.app`);
};
// Copia completa en el mismo formato que «Importar datos» (salagroup-erp/1), comprimida, en Storage.
// Las reglas de Storage no dejan leer la carpeta respaldos/ desde la página: se baja con bajarRespaldo.
const json = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && typeof x.toDate === 'function' ? x.toDate().toISOString() : x));
/* ---------- foto de datos (cantidad y suma por colección, estación y mes) ---------- */
// Se guarda en la base (colección «fotos»), fuera del repositorio. Las celdas van como texto para no multiplicar índices.
const leerRegistros = async () => {
  const registros = {};
  // el espacio reservado no entra en las fotos de datos: tiene su respaldo aparte
  for (const col of await db.doc('data/erp').listCollections()) { if (!RESERVADAS.includes(col.id)) registros[col.id] = (await col.get()).docs.map((d) => ({ ...d.data(), id: d.id })); }
  return registros;
};
const guardarFoto = async (foto, extra) => {
  const ahora = new Date();
  const id = ahora.toISOString().replace(/[:.]/g, '-');
  const celdas = JSON.stringify(foto.celdas);
  await db.doc(`fotos/${id}`).set({ formato: foto.formato, tomada: ahora.toISOString(), registros: foto.registros, importe: foto.importe, huella: foto.huella, colecciones_json: JSON.stringify(foto.colecciones), ...(celdas.length < 900000 ? { celdas_json: celdas } : { celdas_omitidas: true }), ...extra });
  return id;
};
const abrirFoto = (d) => { const x = d.data(); return { id: d.id, ...x, colecciones: JSON.parse(x.colecciones_json || '{}'), celdas: JSON.parse(x.celdas_json || '{}') }; };
const sinCeldas = ({ celdas, celdas_json, colecciones_json, ...resto }) => resto;
/**
 * Foto de datos, solo Administrador.
 *   modo 'tomar'    saca una foto ahora, la guarda y la compara con la anterior
 *   modo 'listar'   las últimas fotos (sin el detalle)
 *   modo 'comparar' compara dos fotos guardadas (a y b); sin b, contra la base de este momento (sin guardar nada)
 *   modo 'bajar'    una foto con todo su detalle
 */
export const fotoDatos = onCall({ timeoutSeconds: 300, memory: '512MiB' }, async (req) => {
  const quien = exigirAdmin(req);
  const modo = String((req.data || {}).modo || '');
  const fotos = db.collection('fotos');
  if (modo === 'listar') return { fotos: (await fotos.orderBy('tomada', 'desc').limit(40).get()).docs.map((d) => sinCeldas(abrirFoto(d))) };
  if (modo === 'bajar') { const d = await fotos.doc(String(req.data.id || '')).get(); if (!d.exists) throw new HttpsError('not-found', 'Esa foto no existe.'); return { foto: abrirFoto(d) }; }
  if (modo === 'comparar') {
    const a = await fotos.doc(String(req.data.a || '')).get();
    if (!a.exists) throw new HttpsError('not-found', 'La foto de partida no existe.');
    let b, bId = String(req.data.b || '');
    if (bId) { const d = await fotos.doc(bId).get(); if (!d.exists) throw new HttpsError('not-found', 'La segunda foto no existe.'); b = abrirFoto(d); } else { b = tomarFoto(await leerRegistros()); bId = 'la base ahora'; }
    const fa = abrirFoto(a);
    if (fa.celdas_omitidas || b.celdas_omitidas) throw new HttpsError('failed-precondition', 'Una de las fotos no guardó el detalle.');
    const dif = compararFotos(fa, b);
    return { a: sinCeldas(fa), b: bId === 'la base ahora' ? { id: bId, registros: b.registros, importe: b.importe, huella: b.huella } : sinCeldas(b), iguales: dif.iguales, colecciones: dif.colecciones, celdas: dif.celdas.slice(0, 500), total_celdas: dif.celdas.length };
  }
  if (modo !== 'tomar') throw new HttpsError('invalid-argument', 'Indicá qué hacer: tomar, listar, comparar o bajar.');
  const previa = (await fotos.orderBy('tomada', 'desc').limit(1).get()).docs[0];
  const foto = tomarFoto(await leerRegistros());
  const nota = String((req.data || {}).nota || '').trim().slice(0, 120);
  const id = await guardarFoto(foto, { origen: 'manual', por: quien.uid, ...(nota ? { nota } : {}) });
  await registrarAcceso({ uid: quien.uid, evento: 'Foto de datos', detalle: `${foto.registros} registros · huella ${foto.huella}${nota ? ` · ${nota}` : ''}`, ...origen(req) });
  let contra = null;
  if (previa) { const fp = abrirFoto(previa); if (!fp.celdas_omitidas) { const dif = compararFotos(fp, foto); contra = { id: fp.id, tomada: fp.tomada, iguales: dif.iguales, colecciones: dif.colecciones, total_celdas: dif.celdas.length }; } }
  return { id, registros: foto.registros, importe: foto.importe, huella: foto.huella, colecciones: foto.colecciones, contra };
});

const respaldar = async (origen) => {
  const { gzipSync, gunzipSync } = await import('node:zlib');
  const ahora = new Date();
  const fecha = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONA }).format(ahora);
  const hora = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ahora).replace(':', '');
  try {
    const paquete = { formato: 'salagroup-erp/1', generado: ahora.toISOString(), origen: `respaldo ${origen}`, datasets: {}, registros: {} };
    const ds = await db.collection('datasets').get();
    const grupos = {};
    ds.docs.forEach((d) => { if (d.id.startsWith('drive_')) return; const x = d.data(); (grupos[x.parte_de || d.id] ??= []).push(x); });
    Object.entries(grupos).forEach(([id, partes]) => { partes.sort((a, b) => (a.parte || 1) - (b.parte || 1)); paquete.datasets[id] = { rows: partes.flatMap((p) => p.rows || []), columns: partes[0].columns || [], fuente: partes[0].fuente || '' }; });
    let registros = 0;
    for (const col of await db.doc('data/erp').listCollections()) {
      if (RESERVADAS.includes(col.id)) continue; // los cheques de Black Edition y su historial van en un archivo aparte (functions/black.js)
      const snap = await col.get();
      paquete.registros[col.id] = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      registros += snap.size;
    }
    const cuerpo = gzipSync(Buffer.from(json(paquete)));
    const bucket = await bucketRespaldos();
    const nombre = `${CARPETA_RESPALDOS}${fecha}_${hora}.json.gz`;
    await bucket.file(nombre).save(cuerpo, { contentType: 'application/gzip', resumable: false });
    // Prueba de restauración: el archivo guardado se vuelve a bajar, se abre y su foto de datos se compara con la de la base.
    const foto = tomarFoto(paquete.registros);
    let verificado = false, verificacion = '';
    try {
      const [vuelta] = await bucket.file(nombre).download();
      const leido = JSON.parse(gunzipSync(vuelta).toString('utf8'));
      const dif = compararFotos(foto, tomarFoto(leido.registros));
      verificado = leido.formato === paquete.formato && dif.iguales;
      verificacion = verificado ? '' : `El archivo guardado difiere de la base en ${dif.celdas.length} grupo(s).`;
    } catch (e) { verificacion = `No se pudo volver a leer el archivo: ${String(e.message || e).slice(0, 160)}`; }
    try { await guardarFoto(foto, { origen: `respaldo ${origen}`, respaldo: nombre, por: '' }); } catch (e) { logger.warn('Foto de datos', e.message); }
    let borrados = 0;
    try {
      const limite = new Date(ahora.getTime() - DIAS_RESPALDO * 86400000).toISOString().slice(0, 10);
      const [archivos] = await bucket.getFiles({ prefix: CARPETA_RESPALDOS });
      for (const f of archivos) { if (f.name.slice(CARPETA_RESPALDOS.length, CARPETA_RESPALDOS.length + 10) < limite) { await f.delete().catch(() => {}); borrados += 1; } }
    } catch (e) { logger.warn('Limpieza de respaldos', e.message); }
    const resumen = { ultimo: FieldValue.serverTimestamp(), destino: nombre, origen, error: null, borrados, registros, verificado, verificacion, huella: foto.huella, planillas: Object.keys(paquete.datasets).length, tamano_kb: Math.round(cuerpo.length / 1024) };
    await db.doc('sistema/respaldo').set(resumen, { merge: true });
    logger.info('Respaldo guardado', { nombre, registros });
    return { destino: nombre, registros, planillas: resumen.planillas, tamano_kb: resumen.tamano_kb, verificado, verificacion, huella: foto.huella };
  } catch (e) {
    const msg = String(e.message || e).slice(0, 300);
    await db.doc('sistema/respaldo').set({ error: msg, intento: FieldValue.serverTimestamp() }, { merge: true });
    throw new HttpsError('internal', `No se pudo hacer el respaldo: ${msg}`);
  }
};
/** Devuelve el respaldo más reciente (o el pedido), comprimido, para descargarlo desde Configuración. */
export const bajarRespaldo = onCall({ timeoutSeconds: 120, memory: '512MiB' }, async (req) => {
  const a = exigirAdmin(req);
  const bucket = await bucketRespaldos();
  const [archivos] = await bucket.getFiles({ prefix: CARPETA_RESPALDOS });
  const lista = archivos.map((f) => f.name).sort();
  if (!lista.length) throw new HttpsError('not-found', 'Todavía no hay respaldos guardados.');
  const pedido = req.data && req.data.nombre;
  const nombre = pedido && lista.includes(pedido) ? pedido : lista[lista.length - 1];
  const [cuerpo] = await bucket.file(nombre).download();
  if (cuerpo.length > 9e6) throw new HttpsError('resource-exhausted', 'El respaldo es demasiado grande para bajarlo desde la página.');
  await registrarAcceso({ uid: a.uid, evento: 'Descarga de respaldo', detalle: nombre, ...origen(req) });
  return { nombre: nombre.slice(CARPETA_RESPALDOS.length), datos: cuerpo.toString('base64'), disponibles: lista.length };
});
export const respaldoDiario = onSchedule({ schedule: 'every day 03:17', timeZone: ZONA, timeoutSeconds: 540 }, async () => {
  try { await respaldar('automático'); } catch (e) { logger.error('Respaldo', e.message); }
  try { await black.respaldarReservado('automático'); } catch (e) { logger.error('Respaldo reservado', e.message); }
});
export const respaldarAhora = onCall({ timeoutSeconds: 540 }, async (req) => {
  const a = exigirAdmin(req);
  const r = await respaldar('manual');
  await registrarAcceso({ uid: a.uid, evento: 'Respaldo manual', detalle: r.destino, ...origen(req) });
  return r;
});

/* ---------- Google Drive: ESTACIONES (solo lectura) ---------- */
const sincronizar = async () => {
  const { google } = await import('googleapis');
  const gauth = new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
  const cuenta = (await gauth.getCredentials()).client_email || '';
  const drive = google.drive({ version: 'v3', auth: gauth });
  try {
    const { carpetas, archivos } = await recorrerCarpeta(drive, DRIVE_RAIZ);
    const lote = db.batch();
    const nuevos = new Set();
    const escribir = (id, filas, columnas) => partirFilas(filas).forEach((parte, i, todas) => {
      const docId = i ? `${id}__${i + 1}` : id; nuevos.add(docId);
      lote.set(db.doc(`datasets/${docId}`), { origen: 'drive', parte_de: id, parte: i + 1, partes: todas.length, columns: columnas, rows: parte, actualizado: FieldValue.serverTimestamp() });
    });
    escribir('drive_carpetas', carpetas, ['id', 'nombre', 'carpeta_id', 'url', 'modificado']);
    escribir('drive_archivos', archivos, ['id', 'nombre', 'tipo', 'carpeta_id', 'creado', 'modificado', 'url', 'tamano']);
    const viejos = await db.collection('datasets').where('origen', '==', 'drive').get();
    viejos.forEach((d) => { if (!nuevos.has(d.id)) lote.delete(d.ref); });
    lote.set(db.doc('sistema/drive'), { ultima: FieldValue.serverTimestamp(), carpetas: carpetas.length, archivos: archivos.length, cuenta, error: null }, { merge: true });
    await lote.commit();
    return { carpetas: carpetas.length, archivos: archivos.length, cuenta };
  } catch (e) {
    const sinAcceso = e.code === 404 || e.code === 403;
    const msg = sinAcceso ? `La cuenta de servicio no tiene acceso a ESTACIONES. Compartí la carpeta (Lector) con ${cuenta}.` : String(e.message || e).slice(0, 300);
    await db.doc('sistema/drive').set({ error: msg, cuenta, intento: FieldValue.serverTimestamp() }, { merge: true });
    throw new HttpsError(sinAcceso ? 'permission-denied' : 'internal', msg);
  }
};
export const sincronizarDrive = onSchedule({ schedule: 'every 6 hours', timeZone: ZONA, timeoutSeconds: 540, memory: '512MiB' }, async () => {
  try { await sincronizar(); } catch (e) { logger.error('Drive', e.message); }
});
export const sincronizarDriveAhora = onCall({ timeoutSeconds: 540, memory: '512MiB' }, async (req) => {
  exigirAdmin(req);
  return sincronizar();
});

/* ---------- planillas vinculadas de Drive (solo lectura) ---------- */
// El Administrador pega el enlace de la planilla en Configuración (data/erp/config/planillas).
// El servidor la descarga, la interpreta y reemplaza el conjunto de datos; nunca modifica el archivo.
const LECTORES = {
  planes_pago: { nombre: 'PLANES DE PAGO', leer: leerPlanesDePago },
};
// Las planillas «Situación» (bancos) y «Cheques emitidos» dejaron de leerse: eso se lleva en GSala Finanzas. Lo ya importado queda guardado, sin actualizarse.
const idDeEnlace = (s) => { const t = String(s || '').trim(); const m = t.match(/\/d\/([\w-]{20,})/) || t.match(/[?&]id=([\w-]{20,})/); return m ? m[1] : (/^[\w-]{20,}$/.test(t) ? t : ''); };
const actualizarPlanillas = async () => {
  const { google } = await import('googleapis');
  const gauth = new google.auth.GoogleAuth({ scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
  let cuenta = ''; try { cuenta = (await gauth.getCredentials()).client_email || ''; } catch { /* sin credenciales locales */ }
  const drive = google.drive({ version: 'v3', auth: gauth });
  const cfg = (await db.doc('data/erp/config/planillas').get()).data() || {};
  const resultado = {};
  for (const [ds, lector] of Object.entries(LECTORES)) {
    const id = idDeEnlace(cfg[ds]);
    if (!id) { resultado[ds] = { estado: 'sin vincular' }; continue; }
    try {
      const { data: meta } = await drive.files.get({ fileId: id, fields: 'id, name, mimeType, modifiedTime', supportsAllDrives: true });
      const res = meta.mimeType === 'application/vnd.google-apps.spreadsheet'
        ? await drive.files.export({ fileId: id, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, { responseType: 'arraybuffer' })
        : await drive.files.get({ fileId: id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' });
      const filas = await lector.leer(Buffer.from(res.data));
      if (!filas.length) throw new Error('la planilla no tiene filas reconocibles: revisá que no hayan cambiado los títulos de las columnas. Se mantienen los datos anteriores');
      const ref = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONA }).format(new Date(meta.modifiedTime));
      await db.doc(`datasets/${ds}`).set({ rows: filas.map((f) => ({ ...f, ref })), columns: Object.keys(filas[0]).concat('ref'), fuente: `${meta.name} (Drive)`, origen: 'drive-planilla', archivo: id, modificado_drive: meta.modifiedTime, actualizado: FieldValue.serverTimestamp() });
      resultado[ds] = { estado: 'ok', filas: filas.length, archivo: meta.name, modificado: meta.modifiedTime };
    } catch (e) {
      const sinAcceso = [403, 404].includes(e.code || (e.response && e.response.status));
      resultado[ds] = { estado: 'error', error: sinAcceso ? `Sin acceso a ${lector.nombre}: compartila (Lector) con ${cuenta || "la cuenta del servidor"}.` : String(e.message || e).slice(0, 200) };
    }
  }
  await db.doc('sistema/planillas').set({ ...resultado, cuenta, ultima: FieldValue.serverTimestamp() }, { merge: false });
  return { ...resultado, cuenta };
};
export const actualizarPlanillasDrive = onSchedule({ schedule: 'every 2 hours', timeZone: ZONA, timeoutSeconds: 300, memory: '512MiB' }, async () => {
  try { await actualizarPlanillas(); } catch (e) { logger.error('Planillas', e.message); }
});
export const actualizarPlanillasAhora = onCall({ timeoutSeconds: 300, memory: '512MiB' }, async (req) => {
  exigirAdmin(req);
  return actualizarPlanillas();
});

/* ---------- lectura de comprobantes desde una imagen o PDF ---------- */
// La clave de la API de Claude la carga un Administrador desde Configuración. Se guarda en una
// colección que las reglas no dejan leer ni escribir desde la página (solo el servidor la usa)
// y nunca se devuelve completa.
export const guardarClaveIA = onCall(async (req) => {
  const a = exigirAdmin(req);
  const clave = String((req.data && req.data.clave) || '').trim();
  if (clave && !/^sk-ant-[\w-]{20,}$/.test(clave)) throw new HttpsError('invalid-argument', 'La clave no tiene el formato de una clave de la API de Claude (empieza con sk-ant-).');
  if (clave) await db.doc('privado/ia').set({ clave, cargada: FieldValue.serverTimestamp(), por: a.uid });
  else await db.doc('privado/ia').delete();
  await db.doc('sistema/ia').set({ configurada: !!clave, termina: clave ? clave.slice(-4) : null, modelo: MODELO, actualizado: FieldValue.serverTimestamp() }, { merge: true });
  await registrarAcceso({ uid: a.uid, evento: clave ? 'Clave de lectura de imágenes cargada' : 'Clave de lectura de imágenes eliminada', detalle: clave ? `…${clave.slice(-4)}` : '', ...origen(req) });
  return { configurada: !!clave };
});

export const leerImagen = onCall({ timeoutSeconds: 180, memory: '512MiB' }, async (req) => {
  const a = exigirSesion(req);
  // la lectura completa formularios de pagos, cobros y cheques: la usa quien puede cargarlos
  if (!editaArea(a.token.role, 'pagos') || a.token.temp === true) throw new HttpsError('permission-denied', 'Tu perfil no puede cargar comprobantes.');
  const { datos, tipo, destino } = req.data || {};
  if (!TIPOS_ADMITIDOS.includes(tipo)) throw new HttpsError('invalid-argument', 'Formato no admitido: subí una foto (JPG, PNG, WEBP) o un PDF.');
  if (typeof datos !== 'string' || !datos || datos.length > 8 * 1024 * 1024) throw new HttpsError('invalid-argument', 'El archivo está vacío o supera el tamaño permitido.');
  try {
    const r = await leerConIA({ datos, tipo, destino: String(destino || '') });
    await db.collection('accesos').add({ uid: a.uid, evento: 'Lectura de comprobante', detalle: `${destino || ''} · ${r.datos.tipo_documento} · ${r.uso.entrada}+${r.uso.salida} tokens`, fecha: FieldValue.serverTimestamp() });
    return r.datos;
  } catch (e) {
    throw errorIA(e);
  }
});

// Sin clave propia se usa Claude en Google Cloud Vertex AI con la cuenta del servidor (se factura en este proyecto).
const proyectoGCP = () => process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT;
const ENLACE_CUPO = () => `https://console.cloud.google.com/iam-admin/quotas?project=${proyectoGCP()}`;
const ENLACE_VERTEX = () => `https://console.cloud.google.com/vertex-ai/publishers/anthropic/model-garden/claude-opus-5-5?project=${proyectoGCP()}`;
const leerConIA = async ({ datos, tipo, destino }) => {
  const cfg = await db.doc('privado/ia').get();
  const clave = cfg.exists ? cfg.get('clave') : '';
  const r = await leerComprobante({ clave, datos, tipo, destino, proyecto: proyectoGCP() });
  return { ...r, via: clave ? 'api' : 'vertex' };
};
const errorIA = (e) => {
  if (e instanceof HttpsError) return e;
  const st = e && e.status; const txt = String((e && e.message) || e);
  logger.warn('Lectura de comprobante', { status: st, msg: txt.slice(0, 300) });
  if (st === 401) return new HttpsError('failed-precondition', 'La clave de la API de Claude no es válida. Cargá una nueva en Configuración, o quitala para usar Google Cloud.');
  if (/quota/i.test(txt) && /aiplatform|base model/i.test(txt)) {
    return new HttpsError('resource-exhausted', `Google Cloud todavía no le asignó cupo a Claude en este proyecto. Pedí el aumento (una sola vez) en ${ENLACE_CUPO()} (en el filtro escribí «anthropic-claude-opus», marcá la fila de la región global, tocá «Editar cuotas» y pedí 10 por minuto). Google suele aprobarlo en horas. Para usarla ya mismo sin esperar a Google, cargá una clave propia de la API de Claude en Configuración → Lectura de comprobantes con IA.`);
  }
  if (st === 429) return new HttpsError('resource-exhausted', 'El servicio de lectura está ocupado. Probá de nuevo en un minuto.');
  if (/credit|billing|balance/i.test(txt)) return new HttpsError('failed-precondition', 'La cuenta de la API de Claude no tiene saldo.');
  if (st === 403 || st === 404 || /SERVICE_DISABLED|PERMISSION_DENIED|not found|not enabled|Publisher Model/i.test(txt)) {
    return new HttpsError('failed-precondition', `Falta habilitar Claude en Google Cloud. Abrí ${ENLACE_VERTEX()} y tocá «Habilitar» (una sola vez).`);
  }
  if (/credentials|metadata|ENOTFOUND|ECONN|ETIMEDOUT|socket|network/i.test(txt)) return new HttpsError('unavailable', 'No se pudo conectar con el servicio de lectura. Probá de nuevo en unos minutos.');
  if (e && e.code && ['rechazo', 'incompleto', 'formato'].includes(e.code)) return new HttpsError('internal', e.message);
  return new HttpsError('internal', 'No se pudo leer el documento. Probá con una foto más nítida o con el PDF.');
};

// Prueba la lectura con una imagen mínima y deja el resultado en sistema/ia (solo Administrador).
const PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAYElEQVR4nO3PQQ0AIBDAMMC/50MEj4ZkVbDtmVk/OzrgVQNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgNaA1oDWgPaBXKqA31N0fbGAAAAAElFTkSuQmCC'; // imagen blanca de 64×64
export const probarLecturaIA = onCall({ timeoutSeconds: 180 }, async (req) => {
  exigirAdmin(req);
  try {
    const r = await leerConIA({ datos: PIXEL, tipo: 'image/png', destino: '' });
    await db.doc('sistema/ia').set({ prueba_ok: true, prueba: FieldValue.serverTimestamp(), via: r.via, modelo_usado: r.uso.modelo || null, error: null }, { merge: true });
    return { ok: true, via: r.via, modelo: r.uso.modelo || null };
  } catch (e) {
    const he = errorIA(e);
    await db.doc('sistema/ia').set({ prueba_ok: false, prueba: FieldValue.serverTimestamp(), error: he.message, detalle: `${(e && e.status) || ''} ${String((e && e.message) || e)}`.slice(0, 300) }, { merge: true });
    throw he;
  }
});

/* ---------- alta masiva de clientes o proveedores desde un Excel (solo Administrador) ---------- */
const ESTACIONES = ['Shell', 'YPF', 'Tolosa', 'Olmos', 'Grupo'];
export const importarTerceros = onCall({ timeoutSeconds: 120, memory: '512MiB' }, async (req) => {
  const quien = exigirAdmin(req);
  const { datos, coleccion, estacion, archivo } = req.data || {};
  if (!['clientes', 'proveedores'].includes(coleccion)) throw new HttpsError('invalid-argument', 'Elegí si son clientes o proveedores.');
  if (!ESTACIONES.includes(estacion)) throw new HttpsError('invalid-argument', 'Elegí la estación.');
  if (typeof datos !== 'string' || datos.length > 14e6) throw new HttpsError('invalid-argument', 'El archivo no es válido o es demasiado grande.');
  let lista;
  try { lista = await leerListaTerceros(Buffer.from(datos, 'base64')); } catch { throw new HttpsError('invalid-argument', 'No se pudo leer el Excel (tiene que ser .xlsx).'); }
  if (!lista.length) throw new HttpsError('invalid-argument', 'El Excel no tiene nombres para cargar.');
  const ref = db.collection('data').doc('erp').collection(coleccion);
  const existentes = (await ref.get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const { nuevos, cambios, distintos } = repartirTerceros(existentes, lista, estacion);
  const pref = `${coleccion === 'clientes' ? 'CLI' : 'PRV'}-${claveNombre(estacion).replace(/\s+/g, '').slice(0, 8)}-`;
  let n = existentes.reduce((m, r) => (r.id.startsWith(pref) ? Math.max(m, Number(r.id.slice(pref.length)) || 0) : m), 0);
  const ahora = new Date().toISOString();
  const nombreArch = String(archivo || 'Excel').replace(/[^\w .()-]/g, '').slice(0, 80);
  for (let i = 0; i < nuevos.length; i += 400) {
    const lote = db.batch();
    nuevos.slice(i, i + 400).forEach((r) => {
      n += 1;
      // el CUIT se guarda con su forma de siempre y, si es válido, también solo con números (cuit_n): es el que se compara para que no se repita
      const cuit = TE.cuitValido(r.cuit) ? { cuit: TE.cuitFormato(r.cuit), cuit_n: TE.soloDig(r.cuit) } : {};
      lote.set(ref.doc(`${pref}${String(n).padStart(3, '0')}`), { ...r, ...cuit, estacion, estaciones: estacion === 'Grupo' ? [...TE_IDS] : [estacion.toLowerCase()], ...(coleccion === 'clientes' ? { condiciones: 'Cuenta corriente' } : {}), estado: 'Activo', observaciones: r.observaciones || `Importado de ${nombreArch}`, creado: ahora, modificado: ahora });
    });
    await lote.commit();
  }
  // a los que ya estaban se les completan solo los datos de contacto vacíos (no se pisa nada cargado)
  for (let i = 0; i < cambios.length; i += 400) {
    const lote = db.batch();
    cambios.slice(i, i + 400).forEach((c) => lote.update(ref.doc(c.id), { ...c.datos, ...(c.datos.cuit && TE.cuitValido(c.datos.cuit) ? { cuit: TE.cuitFormato(c.datos.cuit), cuit_n: TE.soloDig(c.datos.cuit) } : {}), modificado: ahora, modificado_por: quien.uid }));
    await lote.commit();
  }
  return { leidos: lista.length, cargados: nuevos.length, repetidos: lista.length - nuevos.length, completados: cambios.length, distintos };
});

/* ---------- comparación con GSala Finanzas (solo Administrador, solo lectura) ----------
 * GSala Finanzas se lee por su API pública: nunca se escribe ni se borra nada allá.
 * El traspaso de GSala al ERP (vista, traer, deshacer) se retiró en la fase 2 de la reingeniería: los bancos,
 * préstamos, líneas y cheques se llevan en GSala. Queda solo la comparación, que hace falta hasta que las nueve
 * colecciones bancarias del ERP se borren (después de verificar que GSala tiene todos sus registros).
 */
const GSALA_BASE = process.env.GSALA_BASE || 'https://firestore.googleapis.com/v1/projects/gsala-finanzas/databases/(default)/documents';
const leerGsala = async () => {
  const g = {};
  for (const c of COLECCIONES_GSALA) {
    const lista = []; let token = '';
    do {
      let r;
      try { r = await fetch(`${GSALA_BASE}/${c}?pageSize=300${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`); } catch { throw new HttpsError('unavailable', 'No se pudo conectar con GSala Finanzas.'); }
      if (!r.ok) throw new HttpsError('unavailable', `GSala Finanzas no dejó leer «${c}» (respuesta ${r.status}).`);
      const j = await r.json(); lista.push(...documentosRest(j)); token = j.nextPageToken || '';
    } while (token && lista.length < 5000);
    g[c] = lista;
  }
  return g;
};
export const migrarGsala = onCall({ timeoutSeconds: 180, memory: '512MiB' }, async (req) => {
  const quien = exigirAdmin(req);
  const modo = String((req.data || {}).modo || '');
  if (modo !== 'comparar') throw new HttpsError('failed-precondition', 'El traspaso desde GSala Finanzas se retiró del ERP: los bancos, préstamos y cheques se llevan en GSala. Solo queda la comparación.');
  const col = (c) => db.collection('data').doc('erp').collection(c);
  const ahora = new Date().toISOString();

  const convertido = convertirGsala(await leerGsala(), ahora, quien.uid);
  // planilla de diferencias, registro por registro: solo lee (de GSala y del ERP) y anota cuándo se hizo
  const erp = {};
  for (const c of DESTINOS_GSALA) erp[c] = (await col(c).get()).docs.map((d) => ({ ...d.data(), id: d.id }));
  const r = compararGsala(convertido, erp);
  await db.doc('sistema/comparacion_gsala').set({ fecha: ahora, por: quien.uid, resumen: r.resumen, registros: r.filas.length });
  return r;
});

/* ---------- ventas: cierre de turno y ventas especiales ----------
 * Las cuentas y las reglas están en lib/cierre.js. Estas funciones son la única vía de escritura de turnos_cierre y
 * ventas_especiales (las reglas de la base no dejan escribirlas desde la pantalla): el servidor vuelve a sumar las
 * filas del turno, aplica la tolerancia configurada, exige el motivo y controla la continuidad y los plazos.
 */
const exigirVentas = (req) => {
  const a = exigirSesion(req);
  if (a.token.temp === true || !PERFILES.includes(a.token.role) || !editaArea(a.token.role, 'ventas')) throw new HttpsError('permission-denied', 'Tu perfil no carga ventas por turno.');
  return a;
};
const hoyLocal = () => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const invalido = (t) => new HttpsError('failed-precondition', t);
const texto = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const anotar = (tx, uid, coleccion, registro, accion, detalle) => tx.set(db.collection('data/erp/historial').doc(), { fecha: new Date().toISOString(), usuario: uid, coleccion, registro, accion, detalle: String(detalle || '').slice(0, 900) });
const plata = (v) => `$ ${new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(CI.N(v))}`;
const delTurno = (col, fecha, estacion) => db.collection(`data/erp/${col}`).where('fecha', '==', fecha).where('estacion', '==', estacion);
const filasDe = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));
const FECHA_MIN = '2020-01-01';
/** Un valor escrito en un campo de importe o cantidad: número o texto; cualquier otra cosa (verdadero/falso, listas, objetos) no es un importe. */
const escrito = (x) => typeof x === 'number' || typeof x === 'string';
const turnoPedido = (d) => {
  const fecha = String(d.fecha || ''), estacion = String(d.estacion || ''), turno = String(d.turno || '');
  if (!CI.esFecha(fecha) || !CI.ESTACIONES.includes(estacion) || !CI.TURNOS.includes(turno)) throw new HttpsError('invalid-argument', 'Falta la fecha, la estación o el turno.');
  if (fecha > hoyLocal()) throw invalido('La fecha del turno no puede ser futura.');
  if (fecha < FECHA_MIN) throw invalido('La fecha del turno es demasiado antigua.');
  return { fecha, estacion, turno };
};
const nombreLegajo = (l) => [l.apellido, l.nombre].map((x) => String(x || '').trim()).filter(Boolean).join(', ');
const legajosActivos = async () => (await db.collection('data/erp/legajos').get()).docs.map((d) => ({ ...d.data(), id: d.id })).filter((l) => l.estado !== 'Baja' && CI.vale(l) && nombreLegajo(l));
/** Foto de un cierre para dejarla en su historial de reaperturas. */
const fotoCierre = (c) => Object.fromEntries(['estado', 'responsable', 'efectivo', 'tarjetas', 'qr', 'otros', 'otros_detalle', 'cuenta_corriente', 'total_vendido', 'total_cobrado', 'diferencia', 'motivo_tipo', 'motivo', 'cerrado', 'cerrado_por', 'revisado', 'revisado_por'].filter((k) => c[k] != null && c[k] !== '').map((k) => [k, c[k]]));
/** Reabre un cierre dentro de una transacción (el turno vuelve a «Borrador» y lo anterior queda en su historial). */
const reabrirEnTx = (tx, ref, c, uid, motivo) => {
  const ts = new Date().toISOString();
  tx.update(ref, { estado: 'Borrador', reaperturas: [...(Array.isArray(c.reaperturas) ? c.reaperturas : []), { fecha: ts, usuario: uid, motivo, antes: fotoCierre(c) }].slice(-30), revisado: FieldValue.delete(), revisado_por: FieldValue.delete(), revision_nota: FieldValue.delete(), modificado: ts, modificado_por: uid });
  anotar(tx, uid, 'turnos_cierre', ref.id, 'Reapertura de turno', `Motivo: ${motivo} · Estaba «${c.estado}» · vendido ${plata(c.total_vendido)} · cobrado ${plata(c.total_cobrado)} · diferencia ${plata(c.diferencia)}`);
};

/** Personal que puede figurar como responsable de un turno: nombre y estación de los legajos activos (sin ningún otro dato). */
export const personalTurnos = onCall(async (req) => {
  exigirVentas(req);
  const porEstacion = Object.fromEntries(CI.ESTACIONES.map((e) => [e, []]));
  (await legajosActivos()).forEach((l) => {
    const dest = CI.ESTACIONES.includes(l.estacion) ? [l.estacion] : CI.ESTACIONES; // un legajo del Grupo puede cerrar en cualquiera
    dest.forEach((e) => porEstacion[e].push({ id: l.id, nombre: nombreLegajo(l) }));
  });
  Object.values(porEstacion).forEach((a) => a.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')));
  return { personal: porEstacion };
});

export const cerrarTurno = onCall(async (req) => {
  const a = exigirVentas(req);
  const d = req.data || {};
  const { fecha, estacion, turno } = turnoPedido(d);
  const id = CI.idCierre(fecha, estacion, turno);
  const ref = db.doc(`data/erp/turnos_cierre/${id}`);
  // responsable: un legajo activo de la estación. Si la estación todavía no tiene legajos cargados, se acepta el nombre escrito.
  const personal = (await legajosActivos()).filter((l) => !CI.ESTACIONES.includes(l.estacion) || l.estacion === estacion);
  let responsable = texto(d.responsable, 80), responsableId = texto(d.responsable_id, 60);
  if (responsableId) {
    const l = personal.find((x) => x.id === responsableId);
    if (!l) throw invalido('El responsable elegido no es un legajo activo de esa estación.');
    responsable = nombreLegajo(l);
  } else if (personal.length) throw invalido('Elegí el responsable del turno de la lista del personal de la estación.');
  const salidas = (Array.isArray(d.salidas) ? d.salidas : []).filter((s) => s && (s.importe !== '' && s.importe != null)).map((s) => ({ importe: escrito(s.importe) ? CI.r2(s.importe) : 0, destino: String(s.destino || ''), detalle: texto(s.detalle, 120) }));
  const c = { responsable, efectivo: d.efectivo, tarjetas: d.tarjetas, qr: d.qr, otros: d.otros, otros_detalle: texto(d.otros_detalle, 160), salidas, motivo_tipo: String(d.motivo_tipo || ''), motivo: texto(d.motivo, 400) };
  return db.runTransaction(async (tx) => {
    const [sFilas, sEsp, sCierre, sCfg] = await Promise.all([tx.get(delTurno('ventas_fisicas', fecha, estacion)), tx.get(delTurno('ventas_especiales', fecha, estacion)), tx.get(ref), tx.get(db.doc('data/erp/config/turnos'))]);
    const previo = sCierre.exists ? sCierre.data() : null;
    if (CI.cerrado(previo)) throw invalido('El turno ya está cerrado. Para cambiarlo hay que reabrirlo, con motivo.');
    const cfgDoc = sCfg.exists ? sCfg.data() : {};
    const cfg = CI.configCierre(cfgDoc);
    const cuentas = CI.cuentasTurno(filasDe(sFilas), filasDe(sEsp), fecha, estacion, turno);
    const mal = CI.validarCierre(c, cuentas, cfg.tolerancia);
    if (mal) throw invalido(mal);
    // continuidad: se exige desde la fecha configurada o, si no hay, desde el primer turno que se cerró en la estación
    const primero = (cfgDoc.primer_cierre || {})[estacion];
    const desde = cfg.cierre_desde || (primero && CI.esFecha(primero.fecha) ? primero : null);
    const ant = desde ? CI.turnoAnterior(cfg, fecha, estacion, turno, desde) : null;
    if (ant) {
      const sAnt = await tx.get(db.doc(`data/erp/turnos_cierre/${CI.idCierre(ant.fecha, ant.estacion, ant.turno)}`));
      const falta = CI.continuidad(sAnt.exists ? [{ ...sAnt.data(), id: sAnt.id }] : [], cfg, fecha, estacion, turno, desde);
      if (falta) throw invalido(falta);
    }
    const cobrado = CI.totalCobrado(c, cuentas.cuenta_corriente), dif = CI.diferencia(cuentas.vendido, cobrado), estado = CI.estadoPorDiferencia(dif, cfg.tolerancia);
    const ts = new Date().toISOString();
    const doc = {
      fecha, estacion, turno, estado, responsable, responsable_id: responsableId,
      efectivo: CI.r2(c.efectivo), tarjetas: CI.r2(c.tarjetas), qr: CI.r2(c.qr), otros: CI.r2(c.otros), otros_detalle: c.otros_detalle,
      salidas, efectivo_salio: CI.r2(salidas.reduce((t, s) => t + s.importe, 0)),
      surtidor: cuentas.surtidor, descuentos: cuentas.descuentos, aparte: cuentas.aparte, total_vendido: cuentas.vendido,
      cuenta_corriente: cuentas.cuenta_corriente, total_cobrado: cobrado, diferencia: dif, tolerancia: cfg.tolerancia,
      litros: cuentas.litros, m3: cuentas.m3, sin_ventas: cuentas.sin_ventas,
      motivo_tipo: estado === 'Con diferencia' ? c.motivo_tipo : '', motivo: estado === 'Con diferencia' ? c.motivo : '',
      observaciones: texto(d.observaciones, 300), cerrado: ts, cerrado_por: a.uid, modificado: ts, modificado_por: a.uid,
    };
    if (previo) tx.update(ref, { ...doc, revisado: FieldValue.delete(), revisado_por: FieldValue.delete(), revision_nota: FieldValue.delete() });
    else tx.set(ref, { ...doc, creado: ts, creado_por: a.uid, creado_ts: FieldValue.serverTimestamp() });
    // el primer turno que se cierra en la estación marca desde dónde se exige cerrar (si no hay una fecha configurada)
    if (!cfg.cierre_desde && CI.antesQue({ fecha, turno }, desde)) tx.set(db.doc('data/erp/config/turnos'), { primer_cierre: { [estacion]: { fecha, turno } } }, { merge: true });
    anotar(tx, a.uid, 'turnos_cierre', id, previo ? 'Cierre de turno (después de reabrir)' : 'Cierre de turno', `${estacion} · ${turno} del ${fecha} · ${responsable} · vendido ${plata(cuentas.vendido)} · cobrado ${plata(cobrado)} · diferencia ${plata(dif)} (${CI.textoDiferencia(dif)}) · ${estado}${doc.motivo ? ` · ${doc.motivo_tipo}: ${doc.motivo}` : ''}`);
    return { id, estado, total_vendido: cuentas.vendido, total_cobrado: cobrado, diferencia: dif, tolerancia: cfg.tolerancia };
  });
});

export const reabrirTurno = onCall(async (req) => {
  const a = exigirVentas(req);
  const d = req.data || {};
  const { fecha, estacion, turno } = turnoPedido(d);
  const motivo = texto(d.motivo, 400);
  if (motivo.length < CI.MOTIVO_MIN) throw invalido(`Reabrir un turno pide el motivo (al menos ${CI.MOTIVO_MIN} letras).`);
  if (!CI.puedeReabrir(a.token.role, fecha, hoyLocal())) throw new HttpsError('permission-denied', `Pasaron más de ${CI.DIAS_REABRIR} días desde el turno: lo reabre Gerencia o un Administrador.`);
  const ref = db.doc(`data/erp/turnos_cierre/${CI.idCierre(fecha, estacion, turno)}`);
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || !CI.cerrado(s.data())) throw invalido('El turno no está cerrado.');
    reabrirEnTx(tx, ref, s.data(), a.uid, motivo);
    return { id: ref.id, estado: 'Borrador' };
  });
});

export const revisarTurno = onCall(async (req) => {
  const a = exigirSesion(req);
  if (a.token.temp === true || !CI.puedeRevisar(a.token.role)) throw new HttpsError('permission-denied', 'Revisar un turno con diferencia es de Gerencia o de un Administrador.');
  const d = req.data || {};
  const { fecha, estacion, turno } = turnoPedido(d);
  const nota = texto(d.nota, 400);
  const ref = db.doc(`data/erp/turnos_cierre/${CI.idCierre(fecha, estacion, turno)}`);
  return db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.data().estado !== 'Con diferencia') throw invalido('Solo se revisa un turno que quedó «Con diferencia».');
    const ts = new Date().toISOString(), c = s.data();
    tx.update(ref, { estado: 'Revisado', revisado: ts, revisado_por: a.uid, revision_nota: nota, modificado: ts, modificado_por: a.uid });
    anotar(tx, a.uid, 'turnos_cierre', ref.id, 'Revisión de turno con diferencia', `${estacion} · ${turno} del ${fecha} · diferencia ${plata(c.diferencia)} (${CI.textoDiferencia(c.diferencia)}) · ${c.motivo_tipo}: ${c.motivo}${nota ? ` · Nota de la revisión: ${nota}` : ''}`);
    return { id: ref.id, estado: 'Revisado' };
  });
});

const codigoVE = () => `VE-${[...randomBytes(6)].map((b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('')}`;
/** Alta o modificación de una venta especial (con `id`, modifica). */
export const guardarVentaEspecial = onCall(async (req) => {
  const a = exigirVentas(req);
  const d = req.data || {};
  // lo que llega se revisa antes de leer nada: tipos, listas cerradas y la forma del código del cliente
  if (!CI.esFecha(String(d.fecha || '')) || !CI.ESTACIONES.includes(d.estacion) || !CI.TURNOS.includes(d.turno) || !CI.PRODUCTOS.includes(d.producto)) throw new HttpsError('invalid-argument', 'Falta la fecha, la estación, el turno o el combustible.');
  if (String(d.fecha) < FECHA_MIN) throw invalido('La fecha de la venta es demasiado antigua.');
  if (!escrito(d.cantidad) || !escrito(d.precio) || !(d.flete == null || escrito(d.flete))) throw new HttpsError('invalid-argument', 'La cantidad, el precio y el flete tienen que ser números.');
  if (d.cliente != null && d.cliente !== '' && !/^[A-Za-z0-9_-]{1,60}$/.test(String(d.cliente))) throw new HttpsError('invalid-argument', 'El cliente elegido no es válido.');
  const v = {
    fecha: String(d.fecha || ''), estacion: String(d.estacion || ''), turno: String(d.turno || ''), producto: texto(d.producto, 60),
    cantidad: CI.r2(d.cantidad), precio: CI.r2(d.precio), canal: String(d.canal || ''), cobro: String(d.cobro || ''),
    cliente: texto(d.cliente, 60), patente: CI.patente(d.patente) || texto(d.patente, 12), observacion: texto(d.observacion, 300),
    direccion: texto(d.direccion, 200), fecha_entrega: String(d.fecha_entrega || ''), flete: d.flete === '' || d.flete == null ? 0 : CI.r2(d.flete),
  };
  if (v.canal !== 'Con envío') { v.direccion = ''; v.fecha_entrega = ''; v.flete = 0; }
  const hoy = hoyLocal();
  const esAlta = !d.id;
  const id = esAlta ? codigoVE() : String(d.id);
  if (!/^VE-[A-Z0-9]{4,12}$/.test(id)) throw new HttpsError('invalid-argument', 'Código de venta especial inválido.');
  const ref = db.doc(`data/erp/ventas_especiales/${id}`);
  const refCta = db.doc(`data/erp/cuentas/CTA-${id}`);
  return db.runTransaction(async (tx) => {
    const sPrev = await tx.get(ref);
    if (esAlta && sPrev.exists) throw new HttpsError('aborted', 'Volvé a intentar.');
    if (!esAlta && (!sPrev.exists || !CI.vale(sPrev.data()))) throw invalido('La venta especial no existe o está anulada.');
    const prev = sPrev.exists ? { ...sPrev.data(), id } : null;
    const [sFilas, sEsp, sCta, sCli, sPrecios] = await Promise.all([
      tx.get(delTurno('ventas_fisicas', v.fecha, v.estacion)), tx.get(delTurno('ventas_especiales', v.fecha, v.estacion)), tx.get(refCta),
      v.cliente ? tx.get(db.doc(`data/erp/clientes/${v.cliente}`)) : null,
      tx.get(db.collection('data/erp/precios').where('estacion', '==', v.estacion).where('producto', '==', v.producto)),
    ]);
    const cuentas = CI.cuentasTurno(filasDe(sFilas), filasDe(sEsp).filter((x) => x.id !== id), v.fecha, v.estacion, v.turno);
    const mal = CI.validarEspecial(v, cuentas, hoy);
    if (mal) throw invalido(mal);
    if (v.cliente && (!sCli.exists || !CI.vale(sCli.data()))) throw invalido('El cliente elegido no está en el maestro de clientes.');
    const clienteNombre = v.cliente ? texto(sCli.data().razon_social || sCli.data().nombre, 140) : '';
    // precio de cartel: el del turno si la venta pasó por el surtidor; si no, el vigente en Precios ese día
    const enTurno = cuentas.productos[v.producto];
    const vig = CI.precioVigente(filasDe(sPrecios), v.estacion, v.producto, v.fecha);
    const cartel = v.canal === 'Por surtidor' ? enTurno.precio : (enTurno && enTurno.precio) || (vig ? vig.precio : 0);
    if (cartel > 0 && v.precio > cartel + 0.004 && d.confirma_precio !== true) throw new HttpsError('failed-precondition', `El precio (${plata(v.precio)}) es mayor que el de cartel (${plata(cartel)}): hay que confirmarlo.`, { pedir: 'confirma_precio', cartel });
    // el cargo en la cuenta corriente del cliente: no se toca si ya tiene una gestión de cobro
    const cta = sCta.exists ? sCta.data() : null;
    const total = CI.totalEspecial(v);
    if (cta && CI.vale(cta) && cta.estado !== 'Pendiente' && (v.cobro !== 'A cuenta' || CI.r2(cta.monto) !== total || cta.tercero_id !== v.cliente)) throw invalido(`El cargo de esta venta en la cuenta corriente ya está «${cta.estado}»: no se puede cambiar el importe, el cliente ni la forma de cobro.`);
    // los turnos cerrados que toca la venta se reabren (el de antes y el de ahora)
    const tocados = new Map();
    [prev, v].filter(Boolean).forEach((x) => tocados.set(CI.idCierre(x.fecha, x.estacion, x.turno), x));
    const reabiertos = [];
    for (const [idC, x] of tocados) {
      const rc = db.doc(`data/erp/turnos_cierre/${idC}`); const sc = await tx.get(rc);
      if (!sc.exists || !CI.cerrado(sc.data())) continue;
      if (!CI.puedeReabrir(a.token.role, x.fecha, hoy)) throw new HttpsError('permission-denied', `El turno ${x.turno} del ${x.fecha} está cerrado hace más de ${CI.DIAS_REABRIR} días: esta venta lo reabre, y eso lo hace Gerencia o un Administrador.`);
      reabiertos.push([rc, sc.data(), x]);
    }
    const ts = new Date().toISOString();
    // una venta que ya tiene su comprobante emitido no vuelve a «Pendientes de facturar» por corregirle un dato que no es plata
    const pendFact = v.cobro === 'A cuenta' && !(cta && CI.vale(cta) && cta.estado !== 'Pendiente' && cta.pendiente_facturar === false);
    const doc = { ...v, importe: CI.importeEspecial(v), total, unidad: v.producto === 'GNC' ? 'm³' : 'Litros', cliente_nombre: clienteNombre, precio_cartel: cartel, descuento: v.canal === 'Por surtidor' ? CI.r2((cartel - v.precio) * v.cantidad) : 0, estado: 'Registrada', pendiente_facturar: pendFact, modificado: ts, modificado_por: a.uid };
    if (esAlta) tx.set(ref, { ...doc, creado: ts, creado_por: a.uid, creado_ts: FieldValue.serverTimestamp() }); else tx.update(ref, doc);
    reabiertos.forEach(([rc, c]) => reabrirEnTx(tx, rc, c, a.uid, `Venta especial ${id} ${esAlta ? 'cargada' : 'modificada'} con el turno cerrado`));
    if (v.cobro === 'A cuenta') {
      const cargo = { tipo: 'Cobrar', tercero: clienteNombre, tercero_id: v.cliente, comprobante: `Venta especial ${id}`, estacion: v.estacion, fecha: v.fecha, vencimiento: v.fecha, monto: total, origen: 'venta_especial', origen_id: id, pendiente_facturar: pendFact, modificado: ts, modificado_por: a.uid };
      if (cta && CI.vale(cta)) tx.update(refCta, cargo);
      else tx.set(refCta, { ...cargo, estado: 'Pendiente', creado: ts, creado_por: a.uid, creado_ts: FieldValue.serverTimestamp() });
    } else if (cta && CI.vale(cta)) tx.update(refCta, { estado: 'Anulado', motivo_anulacion: `La venta especial ${id} pasó a cobrarse de contado`, anulado: ts, anulado_por: a.uid, modificado: ts, modificado_por: a.uid });
    anotar(tx, a.uid, 'ventas_especiales', id, esAlta ? 'Alta' : 'Modificación', `${v.producto} · ${v.cantidad} × ${plata(v.precio)} = ${plata(doc.importe)} · ${v.canal} · ${v.cobro}${clienteNombre ? ` · ${clienteNombre}` : ''}${v.patente ? ` · ${v.patente}` : ''} · ${v.estacion} · ${v.turno} del ${v.fecha}${reabiertos.length ? ` · reabre ${reabiertos.length === 1 ? 'el turno' : 'los turnos'}` : ''}`);
    return { id, importe: doc.importe, total, descuento: doc.descuento, precio_cartel: cartel, reabrio: reabiertos.map(([rc]) => rc.id), cargo: v.cobro === 'A cuenta' ? refCta.id : '' };
  });
});

export const anularVentaEspecial = onCall(async (req) => {
  const a = exigirVentas(req);
  const d = req.data || {};
  const id = String(d.id || ''), motivo = texto(d.motivo, 400);
  if (!/^VE-[A-Z0-9]{4,12}$/.test(id)) throw new HttpsError('invalid-argument', 'Código de venta especial inválido.');
  if (motivo.length < CI.MOTIVO_MIN) throw invalido(`Anular pide el motivo (al menos ${CI.MOTIVO_MIN} letras).`);
  const ref = db.doc(`data/erp/ventas_especiales/${id}`), refCta = db.doc(`data/erp/cuentas/CTA-${id}`);
  return db.runTransaction(async (tx) => {
    const [s, sCta] = await Promise.all([tx.get(ref), tx.get(refCta)]);
    if (!s.exists || !CI.vale(s.data())) throw invalido('La venta especial no existe o ya está anulada.');
    const v = s.data(), cta = sCta.exists ? sCta.data() : null;
    if (cta && CI.vale(cta) && cta.estado !== 'Pendiente') throw invalido(`El cargo de esta venta en la cuenta corriente ya está «${cta.estado}»: primero hay que resolver ese cobro.`);
    const rc = db.doc(`data/erp/turnos_cierre/${CI.idCierre(v.fecha, v.estacion, v.turno)}`); const sc = await tx.get(rc);
    const reabre = sc.exists && CI.cerrado(sc.data());
    if (reabre && !CI.puedeReabrir(a.token.role, v.fecha, hoyLocal())) throw new HttpsError('permission-denied', `El turno está cerrado hace más de ${CI.DIAS_REABRIR} días: anular esta venta lo reabre, y eso lo hace Gerencia o un Administrador.`);
    const ts = new Date().toISOString();
    tx.update(ref, { estado: 'Anulada', motivo_anulacion: motivo, anulado: ts, anulado_por: a.uid, pendiente_facturar: false, modificado: ts, modificado_por: a.uid });
    if (cta && CI.vale(cta)) tx.update(refCta, { estado: 'Anulado', motivo_anulacion: `Se anuló la venta especial ${id}: ${motivo}`.slice(0, 400), anulado: ts, anulado_por: a.uid, modificado: ts, modificado_por: a.uid });
    if (reabre) reabrirEnTx(tx, rc, sc.data(), a.uid, `Venta especial ${id} anulada con el turno cerrado`);
    anotar(tx, a.uid, 'ventas_especiales', id, 'Anulación', `Motivo: ${motivo} · ${v.producto} · ${v.cantidad} × ${plata(v.precio)} · ${v.canal} · ${v.estacion} · ${v.turno} del ${v.fecha}`);
    return { id, estado: 'Anulada', reabrio: reabre ? rc.id : '' };
  });
});

/* ---------- maestros de clientes y de proveedores (reingeniería, fase 4) ----------
 * La ficha (alta y modificación) se guarda por acá: el servidor revisa el dígito verificador del CUIT, que no esté
 * repetido en el maestro, las listas cerradas y los datos para transferir. Las reglas de la base no dejan dar de alta
 * una ficha ni cambiarle la razón social, el CUIT, la condición de IVA o los datos de pago desde la pantalla.
 *  - Que un CUIT no se repita se garantiza dentro de una transacción: todas las altas y modificaciones de un maestro
 *    pasan por el mismo documento testigo (sistema/maestro_<maestro>), así dos cargas simultáneas no se cruzan.
 *  - Los datos para transferir los carga y los cambia Administración, Gerencia o un Administrador. Cambiar los que ya
 *    tenía pide la confirmación reforzada (confirma_cbu) y el dato anterior queda en la ficha (cbu_historial).
 */
const exigirTerceros = (req) => {
  const a = exigirSesion(req);
  if (a.token.temp === true || !PERFILES.includes(a.token.role) || !editaArea(a.token.role, 'terceros')) throw new HttpsError('permission-denied', 'Tu perfil no carga clientes ni proveedores.');
  return a;
};
const codigoTercero = (pref) => `${pref}-${Date.now().toString(36).toUpperCase()}${[...randomBytes(3)].map((b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('')}`;
const verCampo = (v) => (Array.isArray(v) ? v.join(', ') : v == null || v === '' ? '—' : String(v));
export const guardarTercero = onCall(async (req) => {
  const a = exigirTerceros(req);
  const d = req.data || {};
  const maestro = String(d.maestro || '');
  if (!TE.esMaestro(maestro)) throw new HttpsError('invalid-argument', 'Elegí si es un cliente o un proveedor.');
  const M = TE.MAESTROS[maestro];
  const esAlta = !d.id;
  if (!esAlta && !/^[A-Za-z0-9_-]{1,60}$/.test(String(d.id))) throw new HttpsError('invalid-argument', 'El código de la ficha no es válido.');
  if (d.datos == null || typeof d.datos !== 'object' || Array.isArray(d.datos)) throw new HttpsError('invalid-argument', 'Faltan los datos de la ficha.');
  const n = TE.normalizar(maestro, d.datos);
  if (n.error) throw invalido(n.error);
  const ficha = n.datos;
  // los datos para transferir son solo de proveedores; si el formulario no los manda, no se tocan
  const traeBanco = maestro === 'proveedores' && ['cbu', 'alias', 'titular'].some((k) => k in d.datos);
  let banco = null;
  if (traeBanco) { const b = TE.normalizarBanco(d.datos); if (b.error) throw invalido(b.error); banco = b.banco; }
  const col = db.collection(`data/erp/${maestro}`);
  const testigo = db.doc(`sistema/maestro_${maestro}`);
  return db.runTransaction(async (tx) => {
    const sT = await tx.get(testigo);
    const ref = col.doc(esAlta ? codigoTercero(M.prefijo) : String(d.id));
    const sPrev = await tx.get(ref);
    if (esAlta && sPrev.exists) throw new HttpsError('aborted', 'Volvé a intentar.');
    if (!esAlta && !sPrev.exists) throw invalido(`Esa ficha de ${M.uno} no existe.`);
    const prev = sPrev.exists ? sPrev.data() : null;
    if (ficha.cuit_n) {
      const todos = await tx.get(col.select('cuit', 'cuit_n', 'razon_social', 'estado'));
      const rep = TE.conCuit(filasDe(todos), ficha.cuit_n, ref.id);
      if (rep) throw new HttpsError('already-exists', `Ya hay un ${M.uno} con ese CUIT: ${rep.razon_social || rep.id} (${rep.id})${TE.activo(rep) ? '' : ', que está inactivo'}. No se carga dos veces: abrí esa ficha.`, { existente: rep.id });
    }
    // una ficha con datos para transferir no cambia de nombre ni de CUIT por cualquiera: sería apuntar ese CBU a otro proveedor
    if (maestro === 'proveedores' && prev && TE.tieneBanco(prev) && TE.cambiaIdentidad(prev, ficha) && !TE.puedeBanco(a.token.role)) throw new HttpsError('permission-denied', 'Esta ficha tiene datos para transferir: la razón social y el CUIT los cambia Administración, Gerencia o un Administrador.');
    const ts = new Date().toISOString();
    const doc = { ...ficha, modificado: ts, modificado_por: a.uid };
    let cambioBanco = false;
    if (banco && TE.cambiaBanco(prev, banco)) {
      if (!TE.puedeBanco(a.token.role)) throw new HttpsError('permission-denied', 'Los datos para transferir (CBU, alias y titular) los carga o los cambia Administración, Gerencia o un Administrador.');
      const tenia = TE.tieneBanco(prev);
      if (tenia && d.confirma_cbu !== true) throw new HttpsError('failed-precondition', 'Cambiar los datos para transferir pide confirmar que se habló con el proveedor.', { pedir: 'confirma_cbu' });
      cambioBanco = true;
      Object.assign(doc, banco);
      if (tenia) doc.cbu_historial = [...(Array.isArray(prev.cbu_historial) ? prev.cbu_historial : []), { cbu: TE.soloDig(prev.cbu), alias: String(prev.alias || ''), titular: String(prev.titular || ''), hasta: ts, cambiado_por: a.uid }].slice(-20);
    }
    if (esAlta) tx.set(ref, { ...doc, estado: 'Activo', creado: ts, creado_por: a.uid, creado_ts: FieldValue.serverTimestamp() });
    else tx.update(ref, doc);
    tx.set(testigo, { cambios: FieldValue.increment(1), ultimo: ts, ultimo_por: a.uid, ...(sT.exists ? {} : { creado: ts }) }, { merge: true });
    // el historial nombra cada dato que cambia; de los datos para transferir, solo los últimos cuatro números
    const claves = Object.keys(ficha).filter((k) => k !== 'cuit_n' && k !== 'estacion' && k !== 'rubro');
    const cambios = esAlta ? claves.filter((k) => verCampo(ficha[k]) !== '—' && ficha[k] !== 0).map((k) => `${k}: ${verCampo(ficha[k])}`)
      : claves.filter((k) => JSON.stringify(prev[k] ?? '') !== JSON.stringify(ficha[k] ?? '') && !(prev[k] == null && (ficha[k] === '' || ficha[k] === 0 || (Array.isArray(ficha[k]) && !ficha[k].length)))).map((k) => `${k}: ${verCampo(prev[k])} → ${verCampo(ficha[k])}`);
    // el cambio de los datos para transferir y el motivo van primero: el detalle se corta a 900 letras y eso no se puede perder
    const lineaBanco = cambioBanco ? `datos para transferir: ${TE.tieneBanco(prev) ? `${TE.cbuCorto(prev.cbu) || prev.alias || '—'} → ` : ''}${TE.cbuCorto(banco.cbu) || banco.alias || 'sin datos'}${banco.titular ? ` · titular ${banco.titular}` : ''}${TE.tieneBanco(prev) ? ' · confirmado con el proveedor' : ''}` : '';
    const motivo = texto(d.motivo, 300);
    const detalle = [lineaBanco, motivo ? `Motivo: ${motivo}` : '', cambios.join('; ')].filter(Boolean).join(' · ');
    anotar(tx, a.uid, maestro, ref.id, esAlta ? 'Alta' : 'Modificación', detalle || 'Sin cambios de datos');
    return { id: ref.id, alta: esAlta, cambio_banco: cambioBanco };
  });
});

/* ---------- libro de comprobantes, gastos, compras, pagos, cobros y planes de pago (reingeniería, fase 5) ----------
 * Las funciones están en libro.js; las cuentas, en lib/libro.js. Son la única vía de escritura de facturas, egresos,
 * pagos_prov, cobros, ordenes_compra, recepciones y gastos_b.
 */
const libro = crearLibro({ db, onCall, HttpsError, FieldValue, exigirSesion, PERFILES, editaArea, hoyLocal, legajosActivos, nombreLegajo, randomBytes });
export const { guardarGasto, anularGasto, pagarGasto, guardarNota, anularComprobante, registrarPago, anularPago, aplicarAnticipo, guardarEmitido, ordenCompra, personalRecepcion, guardarRecepcion, anularRecepcion, guardarPlan, guardarGastoB, anularGastoB, completarRegistro, imputarRegistro, vincularTercero } = libro;

/* ---------- Administración, Órdenes de Trabajo y Flota y Vehículos (reingeniería, fase 7) ----------
 * Las funciones están en operativo.js; las reglas de cada dato, en lib/operativo.js. Son la única vía de escritura de
 * seguros, habilitaciones, ordenes_trabajo y flota; los gastos que nacen ahí se escriben con las piezas del libro.
 */
export const { guardarPoliza, guardarHabilitacion, revisarVencimiento, guardarOrden, guardarVehiculo, convertirMantenimientos } = crearOperativo({ db, onCall, HttpsError, FieldValue, hoyLocal, libro });

/* ---------- Recibos de haberes y costo laboral (reingeniería, fase 8) ----------
 * Las funciones están en haberes.js; las reglas, en lib/haberes.js. Son la única vía de escritura de recibos,
 * haberes_periodos y haberes_totales (los totales por estación, sin nombres, que ve Gastos).
 */
export const { guardarRecibo, periodoHaberes } = crearHaberes({ db, onCall, HttpsError, FieldValue, hoyLocal, libro });

/* ---------- Black Edition: cartera de cheques del espacio reservado (reingeniería, fase 6) ----------
 * Las funciones están en black.js; las reglas de cada dato, en lib/black.js. Son la única vía de escritura de
 * black_cheques y black_historial, y exigen la habilitación individual (no dependen del perfil).
 */
const black = crearBlack({ db, onCall, HttpsError, FieldValue, exigirSesion, PERFILES, hoyLocal, randomBytes, bucketRespaldos, logger, ZONA });
export const { blackGuardar, blackAnular, blackReactivar, blackAdjunto, blackAccesos, blackRespaldo } = black;

/* ---------- resumen de solo lectura para GSala Finanzas ----------
 * El ERP no calcula resultados: GSala arma el estado de resultados y para eso le pide al ERP este resumen
 * (ventas, gastos, compras y planes de pago, en totales por estación, rubro y mes; sin detalle ni nombres).
 *  - Está apagado hasta que un Administrador genera una clave desde Configuración. La clave se muestra una sola
 *    vez; el servidor guarda solo su huella (no se puede recuperar: si se pierde, se genera otra).
 *  - Revocar la clave lo apaga de inmediato. Solo responde a GET: no hay forma de escribir por acá.
 */
const huellaClave = (c) => createHash('sha256').update(String(c)).digest('hex');
export const claveResumenGsala = onCall(async (req) => {
  const a = exigirAdmin(req);
  const accion = String((req.data || {}).accion || 'estado');
  const ref = db.doc('privado/resumen_gsala'); // solo lo lee el servidor: el estado se consulta con esta misma función
  if (accion === 'generar') {
    const clave = `sgr_${randomBytes(32).toString('base64url')}`;
    await ref.set({ huella: huellaClave(clave), termina: clave.slice(-4), creada: FieldValue.serverTimestamp(), por: a.uid });
    await registrarAcceso({ uid: a.uid, evento: 'Clave del resumen para GSala generada', detalle: `…${clave.slice(-4)}`, ...origen(req) });
    return { activa: true, clave, termina: clave.slice(-4) };
  }
  if (accion === 'revocar') {
    await ref.delete();
    await registrarAcceso({ uid: a.uid, evento: 'Clave del resumen para GSala revocada', detalle: '', ...origen(req) });
    return { activa: false };
  }
  if (accion !== 'estado') throw new HttpsError('invalid-argument', 'Indicá qué hacer: estado, generar o revocar.');
  const d = await ref.get();
  return { activa: d.exists, termina: d.exists ? d.get('termina') : null };
});

const leerParaResumen = async () => {
  // una planilla grande puede estar partida en varios documentos: <nombre>, <nombre>__2, …
  const planilla = async (id) => {
    const filas = []; let i = 1;
    for (;;) { const d = await db.doc(`datasets/${i === 1 ? id : `${id}__${i}`}`).get(); if (!d.exists) break; filas.push(...(d.get('rows') || [])); i += 1; if (i > 40) break; }
    return filas;
  };
  const col = async (c) => (await db.collection('data').doc('erp').collection(c).get()).docs.map((d) => ({ ...d.data(), id: d.id }));
  const [ventas_fisicas, ventas_especiales, tienda, egresos, gastos_b, ordenes_compra, facturas, planes_fin, ventas_netas, gastos_fijos, gastos_empresas, planes_pago] = await Promise.all([
    col('ventas_fisicas'), col('ventas_especiales'), col('tienda'), col('egresos'), col('gastos_b'), col('ordenes_compra'), col('facturas'), col('planes_fin'),
    planilla('ventas_netas'), planilla('gastos_fijos'), planilla('gastos_empresas'), planilla('planes_pago'),
  ]);
  return { ventas_fisicas, ventas_especiales, tienda, egresos, gastos_b, ordenes_compra, facturas, planes_fin, planillas: { ventas_netas, gastos_fijos, gastos_empresas, planes_pago } };
};
// lo leído se reutiliza unos minutos: el resumen se consulta al abrir un tablero, no hace falta releer la base en cada pedido
let datosResumen = { t: 0, d: null, leyendo: null };
export const resumenGsala = onRequest({ cors: ['https://gsala-finanzas.web.app', 'https://gsala-finanzas.firebaseapp.com'], invoker: 'public', timeoutSeconds: 120, memory: '512MiB' }, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.status(405).json({ error: 'Este servicio es de solo lectura: se consulta con GET.' }); return; }
  try {
    const guardada = await db.doc('privado/resumen_gsala').get();
    if (!guardada.exists) { res.status(503).json({ error: 'El resumen para GSala Finanzas está apagado. Un Administrador del ERP lo enciende generando una clave en Configuración.' }); return; }
    const dada = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
    const x = Buffer.from(huellaClave(dada)), y = Buffer.from(String(guardada.get('huella') || ''));
    if (!dada || x.length !== y.length || !timingSafeEqual(x, y)) { res.status(401).json({ error: 'Falta la clave o no es la vigente.' }); return; }
    const mes = (v) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(v || '')) ? String(v) : '');
    const desde = mes(req.query.desde), hasta = mes(req.query.hasta);
    if ((req.query.desde && !desde) || (req.query.hasta && !hasta)) { res.status(400).json({ error: 'Los meses van como AAAA-MM (por ejemplo, desde=2026-01&hasta=2026-12).' }); return; }
    if (!datosResumen.d || Date.now() - datosResumen.t > 5 * 60 * 1000) {
      // varios pedidos a la vez con lo leído ya vencido comparten una sola lectura de la base
      if (!datosResumen.leyendo) datosResumen.leyendo = leerParaResumen().then((d) => { datosResumen = { t: Date.now(), d, leyendo: null }; }, (e) => { datosResumen.leyendo = null; throw e; });
      await datosResumen.leyendo;
    }
    res.json({ ...resumir(datosResumen.d, desde, hasta), leido: new Date(datosResumen.t).toISOString() });
  } catch (e) { logger.error('Resumen GSala', e.message); res.status(500).json({ error: 'No se pudo armar el resumen.' }); }
});
