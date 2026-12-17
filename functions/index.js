/**
 * Funciones del servidor del ERP Sala Group.
 *
 * - Usuarios: alta, perfil, baja/reactivación y contraseñas provisorias (solo Administrador).
 * - Cambio de contraseña propio (obligatorio al primer ingreso).
 * - Registro de accesos y auditoría de cada alta, modificación y baja.
 * - Respaldo diario de la base de datos.
 * - Sincronización de solo lectura de la carpeta ESTACIONES de Google Drive.
 * - Resumen de solo lectura para GSala Finanzas (ventas, gastos, compras y planes de pago en totales).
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
import { editaArea } from './lib/permisos.js';
import { recorrerCarpeta, partirFilas } from './lib/drive.js';
import { leerPlanesDePago, leerListaTerceros, claveNombre, repartirTerceros } from './lib/planillas.js';
import { leerComprobante, TIPOS_ADMITIDOS, MODELO } from './lib/lectura.js';
import { COLECCIONES_GSALA, DESTINOS as DESTINOS_GSALA, documentosRest, convertir as convertirGsala, comparar as compararGsala } from './lib/gsala.js';
import { resumir } from './lib/resumen.js';
import { tomarFoto, compararFotos } from './lib/foto.js';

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
  const activo = !!(req.data && req.data.activo);
  const conMarca = await db.collection('usuarios').where('reservado', '==', true).count().get();
  const hay = conMarca.data().count;
  const puede = a.token.reservado === true || (hay === 0 && a.token.role === 'admin');
  if (!puede) throw new HttpsError('permission-denied', 'La habilitación reservada la otorga solo quien ya la tiene.');
  const u = await db.doc(`usuarios/${uid}`).get();
  if (!u.exists || u.get('activo') === false) throw new HttpsError('not-found', 'Usuario inexistente o inactivo.');
  if (!activo && hay <= 1 && u.get('reservado') === true) throw new HttpsError('failed-precondition', 'Tiene que quedar al menos una persona habilitada.');
  await auth.setCustomUserClaims(uid, { role: u.get('perfil'), temp: !!u.get('clave_provisoria'), ...(activo ? { reservado: true } : {}) });
  await auth.revokeRefreshTokens(uid);
  await u.ref.update({ reservado: activo, modificado: FieldValue.serverTimestamp(), modificado_por: a.uid });
  await registrarAcceso({ uid: a.uid, evento: activo ? 'Habilitación reservada otorgada' : 'Habilitación reservada quitada', detalle: u.get('usuario'), ...origen(req) });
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
  for (const col of await db.doc('data/erp').listCollections()) registros[col.id] = (await col.get()).docs.map((d) => ({ ...d.data(), id: d.id }));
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
      lote.set(ref.doc(`${pref}${String(n).padStart(3, '0')}`), { ...r, estacion, ...(coleccion === 'clientes' ? { condiciones: 'Cuenta corriente' } : {}), estado: 'Activo', observaciones: r.observaciones || `Importado de ${nombreArch}`, creado: ahora, modificado: ahora });
    });
    await lote.commit();
  }
  // a los que ya estaban se les completan solo los datos de contacto vacíos (no se pisa nada cargado)
  for (let i = 0; i < cambios.length; i += 400) {
    const lote = db.batch();
    cambios.slice(i, i + 400).forEach((c) => lote.update(ref.doc(c.id), { ...c.datos, modificado: ahora, modificado_por: quien.uid }));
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
  const col = async (c) => (await db.collection('data').doc('erp').collection(c).get()).docs.map((d) => d.data());
  // una planilla grande puede estar partida en varios documentos: <nombre>, <nombre>__2, …
  const planilla = async (id) => {
    const filas = []; let i = 1;
    for (;;) { const d = await db.doc(`datasets/${i === 1 ? id : `${id}__${i}`}`).get(); if (!d.exists) break; filas.push(...(d.get('rows') || [])); i += 1; if (i > 40) break; }
    return filas;
  };
  const [ventas_fisicas, tienda, egresos, ordenes_compra, facturas, planes_fin, ventas_netas, gastos_fijos, gastos_empresas, planes_pago] = await Promise.all([
    col('ventas_fisicas'), col('tienda'), col('egresos'), col('ordenes_compra'), col('facturas'), col('planes_fin'),
    planilla('ventas_netas'), planilla('gastos_fijos'), planilla('gastos_empresas'), planilla('planes_pago'),
  ]);
  return { ventas_fisicas, tienda, egresos, ordenes_compra, facturas, planes_fin, planillas: { ventas_netas, gastos_fijos, gastos_empresas, planes_pago } };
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
