/**
 * Black Edition: cartera de cheques del espacio reservado (reingeniería, fase 6).
 *
 * Todo lo que se guarda en Black Edition lo escribe este archivo; la pantalla no escribe en la base (las reglas no la dejan).
 *  - Se entra con la habilitación individual (marca «reservado»), sea cual sea el perfil. Acá se revisa dos veces: en la
 *    credencial y en la ficha del usuario, para que quitar la habilitación corte el acceso en el momento.
 *  - Cada acción deja su renglón en el historial reservado (black_historial), en la misma operación: con quién, qué cambió
 *    y cómo estaba antes. Nada de esto va al historial general ni a la auditoría general.
 *  - Nada se borra: un cheque se anula con motivo y se puede reactivar.
 *  - El respaldo va en un archivo aparte del general (respaldos/reservado/), que baja solo quien tiene la habilitación.
 * Las reglas de cada dato están en functions/lib/black.js, que también usa la pantalla para avisar antes de mandar.
 */
import { createHash } from 'node:crypto';
import * as B from './lib/black.js';

export const CARPETA_RESPALDO_RESERVADO = 'respaldos/reservado/';
const DIAS_RESPALDO = 30;

export function crearBlack({ db, onCall, HttpsError, FieldValue, exigirSesion, PERFILES, hoyLocal, randomBytes, bucketRespaldos, logger, ZONA }) {
  const col = (c) => db.collection(`data/erp/${c}`);
  const doc = (c, id) => db.doc(`data/erp/${c}/${id}`);
  const ESTADO_RESPALDO = db.doc('privado/black_respaldo'); // solo lo lee el servidor: el estado se consulta con blackRespaldo
  // Testigo: cada alta o modificación lo lee y lo escribe en su misma operación, así dos cargas a la vez se ordenan una
  // detrás de la otra y no pueden entrar dos cheques con el mismo número, banco y librador.
  const TESTIGO = db.doc('privado/black_testigo');
  const invalido = (t, det) => new HttpsError('failed-precondition', t, det);
  const mal = (t) => new HttpsError('invalid-argument', t);
  const txt = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const azar = (n) => [...randomBytes(n)].map((b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
  const idNuevo = (v) => { if (v == null || v === '') return `BK-${Date.now().toString(36).toUpperCase()}${azar(3)}`; const s = String(v); if (!/^BK-[A-Z0-9]{6,20}$/.test(s)) throw mal('El código del cheque no es válido.'); return s; };
  const idRef = (v) => { const s = String(v == null ? '' : v); if (!/^[A-Za-z0-9_-]{1,60}$/.test(s)) throw mal('Falta indicar el cheque.'); return s; };
  const opDe = (d) => { if (d.op == null || d.op === '') return ''; const s = String(d.op); if (!/^[A-Za-z0-9_-]{6,40}$/.test(s)) throw mal('El código de la operación no es válido.'); return s; };
  const SIN_ACCESO = 'No tenés acceso a esta función.';

  /**
   * Exige la habilitación reservada. La credencial sola no alcanza: también tiene que estar en la ficha del usuario,
   * así una habilitación quitada deja de valer en el momento (la credencial vieja dura hasta una hora).
   */
  const exigirMarca = async (req, escribe = false) => {
    const a = exigirSesion(req);
    if (a.token.temp === true || !PERFILES.includes(a.token.role) || a.token.reservado !== true) throw new HttpsError('permission-denied', SIN_ACCESO);
    const u = await db.doc(`usuarios/${a.uid}`).get();
    if (!u.exists || u.get('activo') === false || u.get('reservado') !== true) throw new HttpsError('permission-denied', SIN_ACCESO);
    if (escribe && a.token.role === 'consulta') throw new HttpsError('permission-denied', 'Tu perfil es de consulta: en Black Edition podés mirar, no cargar ni modificar.');
    return { uid: a.uid, nombre: txt(u.get('nombre') || u.get('usuario') || '', 80) };
  };
  /** Adjunto de un cheque: solo un archivo subido por la pantalla a la carpeta reservada (nunca un enlace de afuera). */
  const ADJUNTO_MAL = 'El adjunto no es válido: subilo de nuevo desde la ventana del cheque.';
  const rutaDe = (url) => {
    let ruta = '';
    try { ruta = typeof url === 'string' && url.length < 1500 && /^\/adjunto\/[A-Za-z0-9%._~-]+$/.test(url) ? decodeURIComponent(url.slice(9)) : ''; } catch (e) { ruta = ''; }
    return new RegExp(`^${B.CARPETA_ADJUNTOS}/[A-Za-z0-9_-]{1,128}/[A-Za-z0-9._-]{1,200}$`).test(ruta) ? ruta : '';
  };
  /**
   * Adjunto nuevo de un cheque: solo un archivo que la misma persona acaba de subir a su carpeta reservada (nunca un
   * enlace de afuera ni un archivo de otro). Se comprueba que exista, que sea una imagen o un PDF y que no pase del tope,
   * y se le quita cualquier enlace de descarga directa: el archivo se abre únicamente pidiéndoselo al servidor.
   */
  const adjuntoDe = async (x, quien) => {
    if (x == null || x === '') return null;
    const ruta = typeof x === 'object' ? rutaDe(x.url) : '';
    if (!ruta || ruta.split('/')[1] !== quien.uid) throw mal(ADJUNTO_MAL);
    const archivo = (await bucketRespaldos()).file(ruta);
    let meta;
    try { [meta] = await archivo.getMetadata(); } catch (e) { throw mal(ADJUNTO_MAL); }
    if (!B.TIPOS_ADJUNTO.includes(String(meta.contentType || '').toLowerCase())) throw mal('El adjunto tiene que ser una imagen (JPG, PNG o WebP) o un PDF.');
    if (!(Number(meta.size) > 0) || Number(meta.size) > B.TOPE_ADJUNTO) throw mal(`El adjunto supera los ${B.TOPE_ADJUNTO_MB} MB.`);
    await archivo.setMetadata({ metadata: { firebaseStorageDownloadTokens: null } });
    // se guarda la huella del archivo tal como se adjuntó: si después alguien lo cambiara, no se entrega
    return { url: `/adjunto/${encodeURIComponent(ruta)}`, nombre: txt(x.nombre, 120) || 'Adjunto', huella: String(meta.md5Hash || ''), tamano: Number(meta.size) };
  };
  /** Renglón del historial reservado. Va en la misma operación que el cambio: o se guardan los dos o ninguno. */
  const anotar = (tx, quien, r) => tx.set(col(B.HISTORIAL).doc(), {
    fecha: new Date().toISOString(), usuario: quien.uid, usuario_nombre: quien.nombre, cheque: r.cheque || '', numero: r.numero || '',
    accion: r.accion, detalle: String(r.detalle || '').slice(0, 1400), cambios: (r.cambios || []).slice(0, 20), ...(r.antes ? { antes: r.antes } : {}),
  });
  const fotoDe = (c) => Object.fromEntries(['numero', 'banco', 'banco_otro', 'librador', 'cuit', 'tipo', 'emision', 'vencimiento', 'importe', 'estado', 'estacion', 'destino', 'diferencia', 'aplicado', 'motivo_diferencia', 'motivo_otro', 'observaciones'].map((k) => [k, c[k] == null ? null : c[k]]));

  /**
   * Alta o modificación de un cheque. `nuevo: true` con el código que arma la pantalla (así un reintento no lo carga dos veces);
   * en una modificación, `visto` es la última modificación que tenía la ventana abierta.
   */
  const blackGuardar = onCall(async (req) => {
    const quien = await exigirMarca(req, true);
    const d = req.data || {};
    const nuevo = d.nuevo === true;
    const id = nuevo ? idNuevo(d.id) : idRef(d.id);
    const op = opDe(d);
    const adjunto = 'adjunto' in d ? await adjuntoDe(d.adjunto, quien) : undefined;
    const ref = doc(B.COLECCION, id);
    const ts = new Date().toISOString();
    return db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      await tx.get(TESTIGO);
      if (nuevo && s.exists) {
        if (op && s.get('op') === op && s.get('creado_por') === quien.uid) return { ok: true, id, repetido: true };
        throw new HttpsError('already-exists', 'Ese código ya está usado por otro cheque: cerrá la ventana y cargalo de nuevo.');
      }
      if (!nuevo && !s.exists) throw new HttpsError('not-found', 'Ese cheque no existe.');
      const previo = nuevo ? null : { ...s.data(), id };
      // obligatorio: una modificación siempre dice qué versión del cheque tenía a la vista
      if (previo && (typeof d.visto !== 'string' || d.visto !== String(previo.modificado || ''))) throw new HttpsError('aborted', 'Otra persona modificó este cheque mientras lo tenías abierto: cerrá la ventana y volvé a abrirlo.');
      const r = B.normalizarCheque({ ...(d.cheque || {}), reviso: d.reviso === true }, { previo, hoy: hoyLocal() });
      if (r.error) throw invalido(r.error, r.revisar ? { revisar: true } : undefined);
      const cheque = { ...r.cheque, adjunto: adjunto === undefined ? ((previo && previo.adjunto) || null) : adjunto };
      const iguales = await tx.get(col(B.COLECCION).where('clave', '==', cheque.clave));
      const otro = iguales.docs.find((x) => x.id !== id);
      if (otro) throw new HttpsError('already-exists', `Ya hay un cheque con ese número, banco y librador${B.anulado(otro.data()) ? ' (está anulado: reactivalo en vez de cargarlo de nuevo)' : ''}. No se carga dos veces.`);
      tx.set(TESTIGO, { ultimo: ts, por: quien.uid });
      if (nuevo) {
        tx.set(ref, { ...cheque, op, creado: ts, creado_por: quien.uid, creado_nombre: quien.nombre, creado_ts: FieldValue.serverTimestamp(), modificado: ts, modificado_por: quien.uid });
        anotar(tx, quien, { cheque: id, numero: cheque.numero, accion: 'Alta', detalle: B.resumenCheque(cheque) });
        return { ok: true, id, modificado: ts };
      }
      const cs = B.cambios(previo, cheque);
      const mismoAdjunto = ((previo.adjunto || {}).url || '') === ((cheque.adjunto || {}).url || '');
      if (!cs.length && mismoAdjunto) return { ok: true, id, sin_cambios: true };
      if (!cs.length) cs.push({ campo: 'adjunto', nombre: 'Adjunto', antes: B.verCampo(previo, 'adjunto'), despues: `${B.verCampo(cheque, 'adjunto')} (archivo nuevo)` });
      tx.update(ref, { ...cheque, modificado: ts, modificado_por: quien.uid });
      anotar(tx, quien, { cheque: id, numero: cheque.numero, accion: 'Modificación', detalle: `${B.titulo(cheque)} · ${cs.map((x) => `${x.nombre}: ${x.antes} → ${x.despues}`).join(' · ')}`, cambios: cs.map(({ nombre, antes, despues }) => ({ nombre, antes, despues })), antes: fotoDe(previo) });
      return { ok: true, id, cambios: cs.length, modificado: ts };
    });
  });

  /** Anula un cheque, con motivo. No se borra: queda como «Anulado», fuera de los totales, y se puede reactivar. */
  const blackAnular = onCall(async (req) => {
    const quien = await exigirMarca(req, true);
    const d = req.data || {};
    const id = idRef(d.id);
    const motivo = txt(d.motivo, 300);
    if (motivo.length < B.MOTIVO_MIN) throw mal(`Escribí el motivo de la anulación (al menos ${B.MOTIVO_MIN} letras).`);
    const ref = doc(B.COLECCION, id);
    const ts = new Date().toISOString();
    return db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) throw new HttpsError('not-found', 'Ese cheque no existe.');
      const c = { ...s.data(), id };
      if (B.anulado(c)) return { ok: true, id, repetido: true };
      tx.update(ref, { estado: 'Anulado', estado_previo: c.estado, anulado: ts, anulado_por: quien.uid, anulado_motivo: motivo, modificado: ts, modificado_por: quien.uid });
      anotar(tx, quien, { cheque: id, numero: c.numero, accion: 'Anulación', detalle: `${B.resumenCheque(c)} · Estaba «${c.estado}» · Motivo: ${motivo}`, cambios: [{ nombre: 'Estado', antes: c.estado, despues: 'Anulado' }], antes: fotoDe(c) });
      return { ok: true, id };
    });
  });

  /** Reactiva un cheque anulado: vuelve al estado que tenía antes de anularlo. */
  const blackReactivar = onCall(async (req) => {
    const quien = await exigirMarca(req, true);
    const id = idRef((req.data || {}).id);
    const ref = doc(B.COLECCION, id);
    const ts = new Date().toISOString();
    return db.runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) throw new HttpsError('not-found', 'Ese cheque no existe.');
      const c = { ...s.data(), id };
      if (!B.anulado(c)) return { ok: true, id, repetido: true };
      const estado = B.ESTADOS_CARGA.includes(c.estado_previo) ? c.estado_previo : 'En cartera';
      tx.update(ref, { estado, estado_previo: FieldValue.delete(), anulado: FieldValue.delete(), anulado_por: FieldValue.delete(), anulado_motivo: FieldValue.delete(), modificado: ts, modificado_por: quien.uid });
      anotar(tx, quien, { cheque: id, numero: c.numero, accion: 'Reactivación', detalle: `${B.resumenCheque(c)} · Vuelve a «${estado}» · Se había anulado por: ${c.anulado_motivo || 'sin motivo escrito'}`, cambios: [{ nombre: 'Estado', antes: 'Anulado', despues: estado }] });
      return { ok: true, id, estado };
    });
  });

  /**
   * Entrega el adjunto de un cheque a quien tiene la habilitación. Es la única forma de abrirlo: las reglas del depósito
   * no dejan leer la carpeta reservada desde el navegador ni existen enlaces de descarga directa.
   */
  const blackAdjunto = onCall({ memory: '512MiB' }, async (req) => {
    await exigirMarca(req);
    const s = await doc(B.COLECCION, idRef((req.data || {}).id)).get();
    const ruta = s.exists ? rutaDe((s.get('adjunto') || {}).url) : '';
    if (!ruta) throw new HttpsError('not-found', 'Ese cheque no tiene adjunto.');
    const archivo = (await bucketRespaldos()).file(ruta);
    let meta;
    try { [meta] = await archivo.getMetadata(); } catch (e) { throw new HttpsError('not-found', 'El adjunto ya no existe.'); }
    const tipo = String(meta.contentType || '').toLowerCase();
    if (!B.TIPOS_ADJUNTO.includes(tipo) || Number(meta.size) > B.TOPE_ADJUNTO) throw new HttpsError('failed-precondition', 'El adjunto no se puede abrir desde la página.');
    const huella = String((s.get('adjunto') || {}).huella || '');
    if (huella && huella !== String(meta.md5Hash || '')) throw new HttpsError('failed-precondition', 'El archivo adjunto cambió después de cargarlo: no se entrega. Adjuntá de nuevo la foto o el PDF desde «Modificar».');
    const [cuerpo] = await archivo.download();
    return { nombre: txt((s.get('adjunto') || {}).nombre, 120) || 'Adjunto', tipo, datos: cuerpo.toString('base64') };
  });

  /** Quiénes tienen la habilitación y a quiénes se les puede otorgar (usuarios activos). Solo para quien ya la tiene. */
  const blackAccesos = onCall(async (req) => {
    await exigirMarca(req);
    const us = await db.collection('usuarios').get();
    return {
      usuarios: us.docs.filter((u) => u.get('activo') !== false).map((u) => ({ uid: u.id, usuario: u.get('usuario') || '', nombre: u.get('nombre') || '', perfil: u.get('perfil') || '', reservado: u.get('reservado') === true }))
        .sort((x, y) => Number(y.reservado) - Number(x.reservado) || String(x.nombre || x.usuario).localeCompare(String(y.nombre || y.usuario), 'es')),
    };
  });

  /* ---------- respaldo reservado: archivo aparte del respaldo general ---------- */
  const json = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && typeof x.toDate === 'function' ? x.toDate().toISOString() : x));
  const huellaDe = (texto) => createHash('sha256').update(texto).digest('hex').slice(0, 16);
  const respaldarReservado = async (origen) => {
    const { gzipSync, gunzipSync } = await import('node:zlib');
    const ahora = new Date();
    const fecha = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONA }).format(ahora);
    const hora = new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ahora).replace(':', '');
    try {
      const registros = {};
      for (const c of [B.COLECCION, B.HISTORIAL]) registros[c] = (await col(c).get()).docs.map((x) => ({ ...x.data(), id: x.id })).sort((x, y) => (x.id < y.id ? -1 : 1));
      const cheques = registros[B.COLECCION].length, movimientos = registros[B.HISTORIAL].length;
      const cuerpoRegistros = json(registros);
      const huella = huellaDe(cuerpoRegistros);
      const paquete = `{"formato":${JSON.stringify(B.FORMATO_RESPALDO)},"generado":${JSON.stringify(ahora.toISOString())},"origen":${JSON.stringify(`respaldo ${origen}`)},"huella":${JSON.stringify(huella)},"registros":${cuerpoRegistros}}`;
      const cuerpo = gzipSync(Buffer.from(paquete));
      const bucket = await bucketRespaldos();
      const nombre = `${CARPETA_RESPALDO_RESERVADO}${fecha}_${hora}.json.gz`;
      await bucket.file(nombre).save(cuerpo, { contentType: 'application/gzip', resumable: false });
      // Prueba de restauración: el archivo guardado se vuelve a bajar, se abre y se compara con lo que hay en la base.
      let verificado = false, verificacion = '';
      try {
        const [vuelta] = await bucket.file(nombre).download();
        const leido = JSON.parse(gunzipSync(vuelta).toString('utf8'));
        const igual = huellaDe(JSON.stringify(leido.registros)) === huella;
        const cuentas = (leido.registros[B.COLECCION] || []).every(B.cuentaOk);
        verificado = leido.formato === B.FORMATO_RESPALDO && igual && (leido.registros[B.COLECCION] || []).length === cheques && cuentas;
        verificacion = verificado ? '' : !igual ? 'El archivo guardado no coincide con la base.' : !cuentas ? 'Hay cheques cuyo importe aplicado no es importe menos diferencia.' : 'El archivo guardado no se pudo comprobar.';
      } catch (e) { verificacion = `No se pudo volver a leer el archivo: ${String(e.message || e).slice(0, 160)}`; }
      let borrados = 0;
      try {
        const limite = new Date(ahora.getTime() - DIAS_RESPALDO * 86400000).toISOString().slice(0, 10);
        const [archivos] = await bucket.getFiles({ prefix: CARPETA_RESPALDO_RESERVADO });
        for (const f of archivos) { if (f.name.slice(CARPETA_RESPALDO_RESERVADO.length, CARPETA_RESPALDO_RESERVADO.length + 10) < limite) { await f.delete().catch(() => {}); borrados += 1; } }
      } catch (e) { logger.warn('Limpieza de respaldos reservados', e.message); }
      const resumen = { ultimo: ahora.toISOString(), destino: nombre.slice(CARPETA_RESPALDO_RESERVADO.length), origen, error: null, cheques, movimientos, verificado, verificacion, huella, tamano_kb: Math.max(1, Math.round(cuerpo.length / 1024)), borrados };
      await ESTADO_RESPALDO.set(resumen, { merge: true });
      logger.info('Respaldo reservado guardado', { nombre });
      return resumen;
    } catch (e) {
      const msg = String(e.message || e).slice(0, 300);
      await ESTADO_RESPALDO.set({ error: msg, intento: new Date().toISOString() }, { merge: true });
      throw new HttpsError('internal', `No se pudo hacer el respaldo reservado: ${msg}`);
    }
  };
  /**
   * Repone desde un respaldo guardado por el servidor (no desde un archivo subido) los cheques y movimientos que hoy no
   * están en la base. Lo que existe no se toca; un cheque que falta pero cuyo número, banco y librador ya están cargados
   * en otro registro tampoco se repone, para no duplicarlo.
   */
  const reponer = async (quien, archivo, cuerpo, probar) => {
    const { gunzipSync } = await import('node:zlib');
    let leido;
    try { leido = JSON.parse(gunzipSync(cuerpo).toString('utf8')); } catch (e) { throw invalido('El respaldo guardado no se pudo abrir.'); }
    const reg = (leido && leido.registros) || {};
    if (leido.formato !== B.FORMATO_RESPALDO || !Array.isArray(reg[B.COLECCION]) || !Array.isArray(reg[B.HISTORIAL])) throw invalido('El archivo no es un respaldo de Black Edition.');
    if (huellaDe(JSON.stringify(reg)) !== leido.huella) throw invalido('El respaldo guardado está dañado: no coincide con su comprobación. Elegí otro.');
    const idOk = (x) => x && typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(x.id);
    const hay = {};
    for (const c of [B.COLECCION, B.HISTORIAL]) hay[c] = new Set((await col(c).select().get()).docs.map((x) => x.id));
    // La clave de cada cheque se vuelve a calcular acá (no se toma la que dice el archivo) y se compara con las de hoy.
    const claves = new Set((await col(B.COLECCION).get()).docs.map((x) => B.claveCheque(x.data()) || x.get('clave')).filter(Boolean));
    const repetidos = [], omitidos = [];
    const cheques = [];
    for (const x of reg[B.COLECCION]) {
      if (!idOk(x) || hay[B.COLECCION].has(x.id)) continue;
      const clave = B.claveCheque(x);
      // un cheque que no cierra (sin número, banco o librador, estado desconocido o aplicado distinto de importe menos diferencia) no entra
      if (!clave || !B.ESTADOS.includes(x.estado) || !(Number(x.importe) > 0) || !B.cuentaOk(x)) { omitidos.push(String(x.numero || x.id).slice(0, 40)); continue; }
      if (claves.has(clave)) { repetidos.push(String(x.numero || x.id).slice(0, 40)); continue; }
      claves.add(clave); cheques.push({ ...x, clave });
    }
    const movimientos = reg[B.HISTORIAL].filter((x) => idOk(x) && !hay[B.HISTORIAL].has(x.id));
    const resumen = { archivo, generado: leido.generado || '', cheques: cheques.length, movimientos: movimientos.length, repetidos: repetidos.slice(0, 20), omitidos: omitidos.slice(0, 20), importe: Math.round(cheques.filter((x) => !B.anulado(x)).reduce((t, x) => t + (Number(x.importe) || 0), 0) * 100) / 100, probar };
    if (probar || (!cheques.length && !movimientos.length)) return { reposicion: resumen };
    const pendientes = [...cheques.map((x) => [B.COLECCION, x]), ...movimientos.map((x) => [B.HISTORIAL, x])];
    const hecho = { [B.COLECCION]: 0, [B.HISTORIAL]: 0 };
    let falla = null;
    for (let i = 0; i < pendientes.length && !falla; i += 400) {
      const parte = pendientes.slice(i, i + 400);
      const lote = db.batch();
      // create() falla si el registro apareció mientras tanto: nunca se pisa nada
      for (const [c, x] of parte) { const { id, ...datos } = x; lote.create(doc(c, id), datos); }
      try { await lote.commit(); parte.forEach(([c]) => { hecho[c] += 1; }); } catch (e) { falla = e; }
    }
    // el renglón del historial se escribe siempre, también si la reposición quedó por la mitad
    const nota2 = [repetidos.length ? `${repetidos.length} no se repusieron porque ya están cargados con otro código` : '', omitidos.length ? `${omitidos.length} no se repusieron porque sus datos no cierran` : '', falla ? 'LA REPOSICIÓN QUEDÓ INCOMPLETA: hay que repetirla' : ''].filter(Boolean).join(' · ');
    await db.runTransaction(async (tx) => { anotar(tx, quien, { accion: 'Reposición', detalle: `Repuso desde el respaldo ${archivo}: ${hecho[B.COLECCION]} cheque(s) y ${hecho[B.HISTORIAL]} movimiento(s) que faltaban${nota2 ? ` · ${nota2}` : ''}. No se modificó ningún registro existente.` }); });
    logger.info('Reposición del espacio reservado', { archivo, cheques: hecho[B.COLECCION], movimientos: hecho[B.HISTORIAL], incompleta: !!falla });
    if (falla) throw new HttpsError('aborted', 'La reposición quedó incompleta porque la base cambió mientras tanto. Volvé a apretar «Reponer lo que falte»: lo que ya entró no se repite.');
    return { reposicion: { ...resumen, cheques: hecho[B.COLECCION], movimientos: hecho[B.HISTORIAL] } };
  };
  /**
   * Respaldo reservado, solo con la habilitación.
   *   modo 'estado' cuándo fue el último y si quedó comprobado
   *   modo 'ahora'  hace uno en este momento
   *   modo 'bajar'  devuelve el más reciente (o el pedido), comprimido
   *   modo 'reponer' vuelve a cargar lo que está en un respaldo guardado y hoy falta en la base. Nunca pisa ni modifica un
   *                  registro que existe. Con `probar: true` solo cuenta qué repondría, sin escribir nada.
   */
  const blackRespaldo = onCall({ timeoutSeconds: 300, memory: '512MiB' }, async (req) => {
    const modo = String((req.data || {}).modo || 'estado');
    if (!['estado', 'ahora', 'bajar', 'reponer'].includes(modo)) throw mal('Indicá qué hacer: estado, ahora, bajar o reponer.');
    const quien = await exigirMarca(req, modo === 'ahora' || modo === 'reponer');
    if (modo === 'estado') { const s = await ESTADO_RESPALDO.get(); return { respaldo: s.exists ? s.data() : null }; }
    if (modo === 'ahora') {
      const r = await respaldarReservado('manual');
      await db.runTransaction(async (tx) => { anotar(tx, quien, { accion: 'Respaldo', detalle: `Respaldo reservado hecho a mano: ${r.destino} · ${r.cheques} cheque(s) · ${r.verificado ? 'comprobado' : `sin comprobar: ${r.verificacion}`}` }); });
      return { respaldo: r };
    }
    const bucket = await bucketRespaldos();
    const [archivos] = await bucket.getFiles({ prefix: CARPETA_RESPALDO_RESERVADO });
    const lista = archivos.map((f) => f.name).sort();
    if (!lista.length) throw new HttpsError('not-found', 'Todavía no hay respaldos reservados guardados.');
    const pedido = String((req.data || {}).nombre || '');
    // si se pide un respaldo por nombre y no está, se avisa: nunca se usa otro en su lugar sin decirlo
    if (pedido && !lista.includes(`${CARPETA_RESPALDO_RESERVADO}${pedido}`)) throw new HttpsError('not-found', 'Ese respaldo ya no está guardado. Volvé a consultar cuál es el último.');
    const nombre = pedido ? `${CARPETA_RESPALDO_RESERVADO}${pedido}` : lista[lista.length - 1];
    const [cuerpo] = await bucket.file(nombre).download();
    if (modo === 'reponer') return reponer(quien, nombre.slice(CARPETA_RESPALDO_RESERVADO.length), cuerpo, (req.data || {}).probar === true);
    if (cuerpo.length > 9e6) throw new HttpsError('resource-exhausted', 'El respaldo es demasiado grande para bajarlo desde la página.');
    await db.runTransaction(async (tx) => { anotar(tx, quien, { accion: 'Descarga de respaldo', detalle: `Bajó el respaldo reservado ${nombre.slice(CARPETA_RESPALDO_RESERVADO.length)}` }); });
    return { nombre: `black-edition_${nombre.slice(CARPETA_RESPALDO_RESERVADO.length)}`, datos: cuerpo.toString('base64'), disponibles: lista.length };
  });

  return { blackGuardar, blackAnular, blackReactivar, blackAdjunto, blackAccesos, blackRespaldo, respaldarReservado };
}
