/**
 * Libro de comprobantes, gastos, compras, pagos, cobros y planes de pago (reingeniería, fase 5).
 *
 * Estas funciones son la única vía de escritura de facturas (el libro de comprobantes), egresos (los gastos), pagos_prov,
 * cobros, ordenes_compra, recepciones y gastos_b: las reglas de la base no dejan escribirlas desde la pantalla.
 * Las cuentas y las validaciones están en lib/libro.js, que también usa la pantalla.
 *
 *  - Un comprobante no se repite: todas las altas pasan por el documento testigo sistema/libro dentro de una transacción
 *    y se busca la clave (emisor + clase + letra + punto de venta + número) antes de guardar.
 *  - Cargar el comprobante de una compra crea el comprobante y su gasto en la misma transacción: o quedan los dos o no queda
 *    ninguno. La pantalla manda el código de cada uno; si la conexión se corta y se reintenta, el servidor encuentra lo ya
 *    guardado y devuelve lo mismo, sin crear un segundo gasto.
 *  - Pagar o cobrar no crea gastos: cambia lo pagado y el estado del comprobante y de su gasto.
 *  - Lo B (en negro) lo cargan y lo ven solo Administrador y Gerencia; sus movimientos quedan en el propio registro, no en
 *    el historial general (que también lee el perfil Consulta).
 */
import * as LB from './lib/libro.js';
import * as TE from './lib/terceros.js';
import { PRODUCTOS } from './lib/cierre.js';
import { IDS, NOMBRE, SOCIEDAD, alcanceDe, estacionesDe, repartirIguales, leyenda, tieneReparto, sinRepartir, CAMPO_IMPORTE, MINUTOS_DESCARTE } from './lib/estaciones.js';

const r2 = LB.r2, N = LB.N, plata = LB.plata;
const PRODUCTOS_LIQUIDOS = PRODUCTOS.filter((p) => p !== 'GNC' && p !== 'Lubricantes');

export function crearLibro({ db, onCall, HttpsError, FieldValue, exigirSesion, PERFILES, editaArea, hoyLocal, legajosActivos, nombreLegajo, randomBytes }) {
  const col = (c) => db.collection(`data/erp/${c}`);
  const doc = (c, id) => db.doc(`data/erp/${c}/${id}`);
  const TESTIGO = db.doc('sistema/libro');
  const invalido = (t, det) => new HttpsError('failed-precondition', t, det);
  const mal = (t) => new HttpsError('invalid-argument', t);
  const txt = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const filasDe = (snap) => snap.docs.map((d) => ({ ...d.data(), id: d.id }));
  const anotar = (tx, uid, coleccion, registro, accion, detalle) => tx.set(col('historial').doc(), { fecha: new Date().toISOString(), usuario: uid, coleccion, registro, accion, detalle: String(detalle || '').slice(0, 900) });
  const exigir = (req, area, texto) => {
    const a = exigirSesion(req);
    if (a.token.temp === true || !PERFILES.includes(a.token.role) || !editaArea(a.token.role, area)) throw new HttpsError('permission-denied', texto);
    return a;
  };
  const exigirPagos = (req) => exigir(req, 'pagos', 'Tu perfil no carga gastos, compras, pagos ni cobros.');
  const exigirB = (req) => exigir(req, 'compb', 'Los comprobantes B los cargan y los ven solo Gerencia y Administrador.');
  const azar = (n) => [...randomBytes(n)].map((b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
  const codigo = (pref) => `${pref}-${Date.now().toString(36).toUpperCase()}${azar(3)}`;
  /** Código de un registro nuevo: el que manda la pantalla (así un reintento encuentra lo ya guardado) o uno del servidor. */
  const idNuevo = (v, pref) => { if (v == null || v === '') return codigo(pref); const s = String(v); if (!new RegExp(`^${pref}-[A-Z0-9]{6,20}$`).test(s)) throw mal('El código del registro no es válido.'); return s; };
  const idRef = (v, que) => { const s = String(v == null ? '' : v); if (!/^[A-Za-z0-9_-]{1,60}$/.test(s)) throw mal(`Falta ${que}.`); return s; };
  /**
   * Adjunto de un registro del libro: solo un archivo subido por la pantalla a nuestra carpeta (nunca un enlace de afuera,
   * que en la lista se vería como «Factura.pdf» y llevaría a cualquier sitio). Lo B tiene su carpeta propia, que abren solo
   * Gerencia y Administrador.
   */
  const adjuntoDe = (x, carpeta = 'adjuntos') => {
    if (x == null || x === '') return null;
    let ruta = '';
    try { ruta = typeof x === 'object' && typeof x.url === 'string' && x.url.length < 1500 && /^\/adjunto\/[A-Za-z0-9%._~-]+$/.test(x.url) ? decodeURIComponent(x.url.slice(9)) : ''; } catch (e) { ruta = ''; }
    if (!new RegExp(`^${carpeta}/[A-Za-z0-9_-]{1,128}/[^/]{1,300}$`).test(ruta)) throw mal('El adjunto no es válido: subilo de nuevo desde la ventana de carga.');
    return { url: x.url, nombre: txt(x.nombre, 120) || 'Adjunto' };
  };
  const sello = (a, ts) => ({ creado: ts, creado_por: a.uid, creado_ts: FieldValue.serverTimestamp(), modificado: ts, modificado_por: a.uid });
  const toque = (a, ts) => ({ modificado: ts, modificado_por: a.uid });
  const CARPETA_B = 'adjuntos_b';
  /** Código de una operación que se puede reintentar (pagar un gasto, aplicar un anticipo): lo manda la pantalla al abrir la ventana. */
  const opDe = (d) => { if (d.op == null || d.op === '') return ''; const s = String(d.op); if (!/^[A-Za-z0-9_-]{6,40}$/.test(s)) throw mal('El código de la operación no es válido.'); return s; };
  const motivoDe = (d, que) => { const m = txt(d.motivo, 400); if (m.length < LB.MOTIVO_MIN) throw invalido(`${que} pide el motivo (al menos ${LB.MOTIVO_MIN} letras).`); return m; };
  const marcar = (tx, sT, a, ts, extra = {}) => tx.set(TESTIGO, { cambios: FieldValue.increment(1), ultimo: ts, ultimo_por: a.uid, ...(sT.exists ? {} : { creado: ts }), ...extra }, { merge: true });
  /** Un reintento de la misma carga (mismo código, misma persona) devuelve lo ya guardado; el código de otro, error. */
  const yaEsta = (s, a) => { if (!s.exists) return null; if (s.data().creado_por === a.uid) return { ...s.data(), id: s.id }; throw new HttpsError('aborted', 'Volvé a intentar.'); };
  const estDoc = (e) => ({ estacion: e.estacion, ...(e.imputacion ? { imputacion: e.imputacion, imputacion_modo: e.imputacion_modo || 'manual' } : {}) });
  const repetido = async (tx, clave, salvo) => filasDe(await tx.get(col('facturas').where('clave', '==', clave))).find((x) => LB.vale(x) && x.id !== salvo) || null;
  const errorRepetido = (rep) => new HttpsError('already-exists', `Ese comprobante ya está cargado: ${LB.tituloComprobante(rep)} de ${rep.tercero || 'ese emisor'}, del ${rep.fecha} por ${plata(rep.total)} (${rep.id}). Un comprobante no se guarda dos veces.`, { existente: rep.id });
  const gastosDe = async (tx, compId) => filasDe(await tx.get(col('egresos').where('comprobante_id', '==', compId))).filter(LB.vale);

  /* ================= GASTOS ================= */
  /**
   * El gasto (con su comprobante nuevo, uno ya cargado o sin comprobante) se arma en dos pasos: prepararGasto revisa lo que
   * llega y escribirGasto lo guarda dentro de una transacción. Los usa guardarGasto y, con `fijo`, la orden de trabajo que se
   * termina con costo (functions/operativo.js): ahí el rubro, el importe, la estación y el origen los pone la orden.
   */
  const prepararGasto = (a, d) => {
    const modo = String(d.modo || '');
    if (!['nuevo', 'existente', 'sin'].includes(modo)) throw mal('Indicá si el gasto tiene comprobante.');
    const g = d.gasto && typeof d.gasto === 'object' && !Array.isArray(d.gasto) ? d.gasto : {};
    const hoy = hoyLocal();
    const gastoId = idNuevo(d.gasto_id, 'EGR');
    const recIds = Array.isArray(d.recepciones) ? [...new Set(d.recepciones.map((x) => idRef(x, 'la recepción')))] : [];
    if (recIds.length > 20) throw mal('Un comprobante respalda hasta 20 recepciones.');
    const esCompra = recIds.length > 0;
    if (esCompra && modo !== 'nuevo') throw mal('La compra se carga con su comprobante.');
    let comp = null, compId = '';
    if (modo === 'nuevo') {
      const n = LB.normalizarComprobante(d.comprobante && typeof d.comprobante === 'object' ? d.comprobante : {}, 'Recibida', { hoy });
      if (n.error) throw invalido(n.error);
      if (LB.esNota(n.datos)) throw invalido('Las notas de crédito y de débito se cargan desde el comprobante al que corrigen.');
      comp = n.datos; compId = idNuevo(d.comprobante_id, 'FAC');
    } else if (modo === 'existente') compId = idRef(d.comprobante_id, 'el comprobante');
    let terceroId = d.tercero_id ? idRef(d.tercero_id, 'el proveedor') : '';
    let pago = null;
    if (d.pago && typeof d.pago === 'object') { const p = LB.normalizarPago(d.pago, { hoy, medios: modo === 'sin' ? LB.MEDIOS_GASTO : LB.MEDIOS_PAGO }); if (p.error) throw invalido(p.error); pago = p.datos; }
    if (pago && modo === 'existente') throw invalido('El pago de un comprobante ya cargado se registra en Compras y Pagos › Pagos.');
    const pagoId = pago && modo === 'nuevo' ? idNuevo(d.pago_id, 'PAG') : '';
    const adj = adjuntoDe(d.adjunto);
    const motivoSin = txt(d.motivo_sin, 300);
    if (modo === 'sin' && motivoSin.length < LB.MOTIVO_MIN) throw invalido(`Un gasto sin comprobante pide el motivo (al menos ${LB.MOTIVO_MIN} letras): por qué no hay comprobante.`);
    return { d, modo, g, hoy, gastoId, recIds, esCompra, comp, compId, terceroId, pago, pagoId, adj, motivoSin };
  };
  /** Lee y escribe dentro de la transacción `tx`. Lo que quien llama tenga que leer, lo lee antes; lo que escriba, después. */
  const escribirGasto = async (tx, a, p, fijo = null) => {
    const { d, modo, g, hoy, gastoId, recIds, esCompra, comp, compId, pago, pagoId, adj, motivoSin } = p;
    let { terceroId } = p;
    {
      const sT = await tx.get(TESTIGO);
      const refG = doc('egresos', gastoId);
      const ya = yaEsta(await tx.get(refG), a);
      if (ya) return { gasto_id: gastoId, comprobante_id: ya.comprobante_id || '', pago_id: '', repetido: true };
      // el pago que nace con el gasto lleva un código nuevo: nunca reemplaza un pago que ya existe
      if (pagoId && (await tx.get(doc('pagos_prov', pagoId))).exists) throw new HttpsError('aborted', 'Volvé a intentar.');
      // la compra: sus recepciones y su orden
      let orden = null, recs = [];
      if (esCompra) {
        recs = (await Promise.all(recIds.map((id) => tx.get(doc('recepciones', id))))).map((s) => (s.exists ? { ...s.data(), id: s.id } : null));
        if (recs.some((x) => !x || !LB.vale(x))) throw invalido('Alguna de las recepciones no existe o está anulada.');
        if (new Set(recs.map((x) => x.oc_id)).size !== 1) throw invalido('Las recepciones de un comprobante tienen que ser de la misma orden de compra.');
        const ocupada = recs.find((x) => x.comprobante_id);
        if (ocupada) throw invalido(`La recepción del remito ${ocupada.remito} ya tiene su comprobante cargado (${ocupada.comprobante_id}).`);
        const sO = await tx.get(doc('ordenes_compra', recs[0].oc_id));
        if (!sO.exists || !LB.vale(sO.data()) || LB.ordenAnterior(sO.data())) throw invalido('La orden de compra de esas recepciones no existe o está anulada.');
        orden = { ...sO.data(), id: sO.id };
        terceroId = orden.tercero_id || terceroId;
      }
      // el comprobante ya cargado al que se suma este gasto
      let existente = null, hermanos = [];
      if (modo === 'existente') {
        const sC = await tx.get(doc('facturas', compId));
        existente = sC.exists ? { ...sC.data(), id: compId } : null;
        if (!existente || !LB.vale(existente) || existente.tipo !== 'Recibida') throw invalido('El comprobante elegido no existe o está anulado.');
        if (LB.esCredito(existente)) throw invalido('Una nota de crédito no respalda un gasto: resta del gasto de su comprobante.');
        hermanos = await gastosDe(tx, compId);
        terceroId = existente.tercero_id || terceroId;
      }
      const sP = terceroId ? await tx.get(doc('proveedores', terceroId)) : null;
      if (terceroId && (!sP.exists || !LB.vale(sP.data()))) throw invalido('El proveedor elegido no está en el maestro de proveedores.');
      if (terceroId && modo !== 'existente' && !TE.activo(sP.data())) throw invalido('El proveedor elegido está inactivo: reactivalo en Proveedores para cargarle gastos.');
      const P = sP ? { ...sP.data(), id: terceroId } : null;
      // datos del gasto
      const origen = fijo ? fijo.origen : esCompra ? 'Compra' : 'Carga manual';
      const rubro = fijo ? fijo.rubro : esCompra ? LB.RUBRO_OC[orden.categoria] || 'Otros gastos' : String(g.rubro || '');
      const base = comp || existente;
      const importe = fijo ? fijo.importe : g.importe == null || g.importe === '' ? (comp ? comp.total : '') : g.importe;
      const concepto = txt(g.concepto, 160) || (fijo ? fijo.concepto : esCompra ? `Compra orden ${orden.numero || orden.id} · ${(orden.renglones || []).map((x) => x.producto).join(', ')}`.slice(0, 160) : '');
      const ng = LB.normalizarGasto({ ...g, rubro, concepto, importe, fecha: base ? base.fecha : g.fecha, vence: base ? base.vence || g.vence || '' : g.vence }, { hoy: base ? '' : hoy, origen });
      if (ng.error) throw invalido(ng.error);
      const gasto = ng.datos;
      if (!P && !LB.RUBROS_SIN_PROVEEDOR.includes(gasto.rubro)) throw invalido('Elegí el proveedor del maestro (si no está, dalo de alta en Proveedores). Solo Haberes e Impuestos y tasas se cargan sin proveedor.');
      const nombre = P ? txt(P.razon_social, 140) : txt(modo === 'nuevo' ? (d.comprobante || {}).emisor : g.beneficiario, 140) || (existente ? existente.tercero || '' : '');
      // comprobante nuevo: CUIT del emisor y clave única
      let clave = '', cuit = '';
      if (modo === 'nuevo') {
        cuit = TE.soloDig(P ? P.cuit_n || P.cuit : (d.comprobante || {}).cuit);
        if (!TE.cuitValido(cuit)) throw invalido(P ? `La ficha de ${nombre} no tiene un CUIT válido: completalo en Proveedores para cargarle comprobantes.` : 'Falta el CUIT del emisor del comprobante (once números).');
        if (!nombre) throw invalido('Falta el nombre del emisor del comprobante.');
        clave = LB.claveComprobante({ ...comp, tipo: 'Recibida', cuit });
        if (!clave) throw invalido('Falta la letra, el punto de venta o el número del comprobante.');
        const yaC = await tx.get(doc('facturas', compId));
        if (yaC.exists) throw new HttpsError('aborted', 'Volvé a intentar.');
        const rep = await repetido(tx, clave, compId);
        if (rep) throw errorRepetido(rep);
        if (gasto.importe > comp.total + 0.005) throw invalido(`El gasto (${plata(gasto.importe)}) no puede superar el total del comprobante (${plata(comp.total)}).`);
      }
      if (modo === 'existente') {
        const usado = r2(hermanos.reduce((s, x) => s + N(x.importe), 0));
        const tope = r2(N(existente.total) - LB.acreditadoDe(existente));
        if (r2(usado + gasto.importe) > tope + 0.005) throw invalido(`Los gastos de ${LB.tituloComprobante(existente)} sumarían ${plata(usado + gasto.importe)} y el comprobante es de ${plata(tope)}: lo que respalda no puede superar su total.`);
      }
      // estación o reparto
      let est;
      if (fijo) est = LB.repartoPara(fijo.est, gasto.importe);
      else if (esCompra) est = LB.repartoDeRecepciones(orden, recs, gasto.importe);
      else if (modo === 'existente' && !g.estacion && !g.imputacion) est = LB.repartoPara(existente, gasto.importe);
      else est = LB.normalizarEstacion(g, gasto.importe);
      if (est.error) throw invalido(est.error);
      if (!est.estacion) throw invalido('Elegí la estación del gasto.');
      const difs = esCompra ? LB.tresVias(orden, recs, comp) : [];
      const ts = new Date().toISOString();
      const estadoComp = modo === 'nuevo' ? (pago ? 'Pagada' : 'Pendiente') : existente ? LB.estadoComprobante(existente) : '';
      if (modo === 'nuevo') {
        tx.set(doc('facturas', compId), {
          ...comp, cuit: TE.cuitFormato(cuit), tercero: nombre, tercero_id: terceroId, clave, rubro: gasto.rubro, ...estDoc(LB.repartoPara(est, comp.total)), sociedad: LB.sociedadDe(est),
          estado: estadoComp, pagado: pago ? comp.total : 0, acreditado: 0, origen, ...(esCompra ? { oc_id: orden.id, recepciones: recIds } : {}),
          ...(difs.length ? { con_diferencia: true, diferencias: difs.slice(0, 8).map((x) => x.texto.slice(0, 200)) } : {}), ...(adj ? { adjuntos: [adj] } : {}), ...sello(a, ts),
        });
        anotar(tx, a.uid, 'facturas', compId, 'Alta', `${LB.tituloComprobante(comp)} · ${nombre} · CUIT ${TE.cuitFormato(cuit)} · ${comp.fecha} · total ${plata(comp.total)} · ${est.estacion}${esCompra ? ` · compra de la orden ${orden.numero || orden.id}` : ''}${difs.length ? ` · con diferencia: ${difs.map((x) => x.texto).join('; ')}` : ''}`);
      }
      const docG = {
        ...gasto, beneficiario: nombre, tercero_id: terceroId, ...estDoc(est), origen, ...(fijo ? { origen_id: fijo.origen_id, ...(fijo.extra || {}) } : esCompra ? { origen_id: orden.id } : {}),
        ...(modo === 'sin' ? { sin_comprobante: true, motivo_sin_comprobante: motivoSin, pagos: pago ? [{ ...pago, importe: gasto.importe, usuario: a.uid, registrado: ts }] : [], estado: pago ? 'Pagado' : 'Pendiente' } : { comprobante_id: compId, estado: LB.estadoGastoDe(estadoComp) }),
        ...(pago ? { medio: pago.medio, ...(pago.referencia ? { referencia: pago.referencia } : {}) } : {}), ...(adj && modo !== 'nuevo' ? { adjuntos: [adj] } : {}), ...sello(a, ts),
      };
      tx.set(refG, docG);
      anotar(tx, a.uid, 'egresos', gastoId, 'Alta', `${gasto.rubro} · ${gasto.concepto} · ${plata(gasto.importe)} · ${est.estacion}${nombre ? ` · ${nombre}` : ''} · ${modo === 'sin' ? `sin comprobante (${motivoSin})` : `comprobante ${compId}`} · origen ${origen}${pago ? ` · pagado por ${pago.medio.toLowerCase()}` : ''}`);
      if (pagoId) {
        tx.set(doc('pagos_prov', pagoId), { tercero_id: terceroId, proveedor: nombre, fecha: pago.fecha, importe: comp.total, medio: pago.medio, ...(pago.referencia ? { referencia: pago.referencia } : {}), aplicaciones: [{ comprobante_id: compId, importe: comp.total }], estacion: est.estacion, estado: 'Registrado', ...sello(a, ts) });
        anotar(tx, a.uid, 'pagos_prov', pagoId, 'Alta', `Pago de ${plata(comp.total)} a ${nombre} por ${pago.medio.toLowerCase()}${pago.referencia ? ` (${pago.referencia})` : ''} · cancela ${LB.tituloComprobante(comp)}`);
      }
      recs.forEach((x) => tx.update(doc('recepciones', x.id), { comprobante_id: compId, ...toque(a, ts) }));
      marcar(tx, sT, a, ts);
      return { gasto_id: gastoId, comprobante_id: modo === 'sin' ? '' : compId, pago_id: pagoId, con_diferencia: difs.length > 0, diferencias: difs.map((x) => x.texto), importe: gasto.importe };
    }
  };
  const guardarGasto = onCall(async (req) => {
    const a = exigirPagos(req);
    const p = prepararGasto(a, req.data || {});
    return db.runTransaction((tx) => escribirGasto(tx, a, p));
  });

  /**
   * Gastos que nacen en otro módulo (fase 7): no se anulan desde Gastos ni con su comprobante; se corrigen desde su origen.
   * Cada uno dice de dónde viene.
   */
  const DE_OTRO_LADO = {
    'Póliza': (g) => `la póliza ${g.origen_id || ''} (Administración › Seguros)`,
    'Orden de trabajo': (g) => `la orden de trabajo ${g.origen_numero || g.origen_id || ''} (Órdenes de Trabajo)`,
    'Vehículo': (g) => `la ficha del vehículo ${g.dominio || g.origen_id || ''} (Flota y Vehículos)`,
  };
  /** Lee lo necesario para anular un comprobante y devuelve la función que escribe (las lecturas de una transacción van antes que las escrituras). */
  const prepararAnulacion = async (tx, a, c, motivo) => {
    const emitida = c.tipo === 'Emitida';
    if (LB.pagadoDe(c) > 0.005 && !c.contado) {
      if ('pagado' in c) throw invalido(`${LB.tituloComprobante(c)} tiene ${emitida ? 'cobros' : 'pagos'} aplicados por ${plata(c.pagado)}: primero hay que anular ${emitida ? 'el cobro' : 'el pago'}.`);
      // cargado antes de la fase 5 y marcado a mano como pagado o cobrado: no hay un pago que anular primero
      if (!['admin', 'gerencia'].includes(a.token.role)) throw new HttpsError('permission-denied', `${LB.tituloComprobante(c)} figura «${c.estado}» desde antes de que los pagos se registraran uno por uno: lo anula Gerencia o un Administrador.`);
    }
    if (!LB.esCredito(c) && LB.acreditadoDe(c) > 0.005) throw invalido(`${LB.tituloComprobante(c)} tiene notas de crédito aplicadas: primero hay que anular esas notas.`);
    const notas = filasDe(await tx.get(col('facturas').where('aplica_a', '==', c.id))).filter(LB.vale);
    if (notas.length) throw invalido(`${LB.tituloComprobante(c)} tiene notas que lo corrigen (${notas.map((x) => LB.tituloComprobante(x)).join(', ')}): primero hay que anular esas notas.`);
    const gastos = emitida ? [] : await gastosDe(tx, c.id);
    const atado = gastos.find((g) => DE_OTRO_LADO[g.origen]);
    if (atado) throw invalido(`${LB.tituloComprobante(c)} respalda el gasto ${atado.id}, que nace de ${DE_OTRO_LADO[atado.origen](atado)}. Si el importe quedó mal, se corrige con una nota de crédito o de débito sobre este comprobante.`);
    const recs = emitida ? [] : filasDe(await tx.get(col('recepciones').where('comprobante_id', '==', c.id)));
    const cargos = emitida ? filasDe(await tx.get(col('cuentas').where('comprobante_id', '==', c.id))).filter((x) => x.estado === 'Facturado') : [];
    // una nota de crédito anulada devuelve lo que había restado
    let destino = null, gastosDestino = [];
    if (LB.esCredito(c) && c.aplica_a) {
      const s = await tx.get(doc('facturas', c.aplica_a));
      destino = s.exists ? { ...s.data(), id: s.id } : null;
      if (destino && destino.tipo === 'Recibida') gastosDestino = filasDe(await tx.get(col('egresos').where('comprobante_id', '==', destino.id)));
      if (destino && LB.vale(destino) && Array.isArray(destino.ventas) && destino.ventas.length && LB.acreditadoDe(destino) + 0.005 >= N(destino.total)) throw invalido(`Esta nota anuló por completo ${LB.tituloComprobante(destino)}, que respaldaba ventas a cuenta: esas ventas ya volvieron a «Pendientes de facturar». Si la nota se cargó por error, cargá de nuevo el comprobante de esas ventas.`);
    }
    return (ts) => {
      const anul = { estado: 'Anulada', motivo_anulacion: motivo, anulado: ts, anulado_por: a.uid, ...toque(a, ts) };
      tx.update(doc('facturas', c.id), anul);
      gastos.forEach((g) => tx.update(doc('egresos', g.id), { estado: 'Anulado', motivo_anulacion: `Se anuló su comprobante ${LB.tituloComprobante(c)}: ${motivo}`.slice(0, 400), anulado: ts, anulado_por: a.uid, ...toque(a, ts) }));
      recs.forEach((x) => tx.update(doc('recepciones', x.id), { comprobante_id: FieldValue.delete(), ...toque(a, ts) }));
      cargos.forEach((x) => { tx.update(doc('cuentas', x.id), { estado: 'Pendiente', pendiente_facturar: true, comprobante_id: FieldValue.delete(), ...toque(a, ts) }); if (x.origen === 'venta_especial' && x.origen_id) tx.update(doc('ventas_especiales', x.origen_id), { pendiente_facturar: true, comprobante_id: FieldValue.delete(), ...toque(a, ts) }); });
      if (destino && LB.vale(destino)) {
        const acreditado = Math.max(0, r2(LB.acreditadoDe(destino) - N(c.total)));
        const nuevo = { ...destino, acreditado, ...(destino.contado ? { pagado: Math.max(0, r2(N(destino.total) - acreditado)) } : {}) };
        const estado = LB.estadoComprobante(nuevo);
        tx.update(doc('facturas', destino.id), { acreditado, estado, ...(destino.contado ? { pagado: nuevo.pagado } : {}), ...toque(a, ts) });
        (Array.isArray(c.ajustes) ? c.ajustes : []).forEach((aj) => {
          const g = gastosDestino.find((x) => x.id === aj.gasto_id); if (!g) return;
          if (aj.anulo) { if (g.anulado_por_nota === c.id) tx.update(doc('egresos', g.id), { estado: LB.estadoGastoDe(estado), anulado_por_nota: FieldValue.delete(), motivo_anulacion: FieldValue.delete(), ...toque(a, ts) }); return; }
          if (!LB.vale(g)) return;
          const importe = r2(N(g.importe) + N(aj.importe));
          tx.update(doc('egresos', g.id), { importe, ...(tieneReparto(g) ? estDoc(LB.repartoPara(g, importe)) : {}), estado: LB.estadoGastoDe(estado), ...toque(a, ts) });
        });
      }
      anotar(tx, a.uid, 'facturas', c.id, 'Anulación', `Motivo: ${motivo} · ${LB.tituloComprobante(c)} · ${c.tercero || ''} · ${plata(c.total)}${gastos.length ? ` · anula ${gastos.length === 1 ? 'su gasto' : `sus ${gastos.length} gastos`} (${gastos.map((g) => g.id).join(', ')})` : ''}${recs.length ? ` · libera ${recs.length === 1 ? 'la recepción' : 'las recepciones'} ${recs.map((x) => x.remito).join(', ')}` : ''}${cargos.length ? ' · las ventas que respaldaba vuelven a «Pendientes de facturar»' : ''}`);
      return { gastos: gastos.map((g) => g.id) };
    };
  };
  const puedeAnularEmitido = (a, c) => ['admin', 'gerencia'].includes(a.token.role) || (c.creado_por === a.uid && c.creado_ts && typeof c.creado_ts.toMillis === 'function' && Date.now() - c.creado_ts.toMillis() < MINUTOS_DESCARTE * 60000);

  const anularComprobante = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const id = idRef(d.id, 'el comprobante'), motivo = motivoDe(d, 'Anular un comprobante');
    return db.runTransaction(async (tx) => {
      const s = await tx.get(doc('facturas', id));
      if (!s.exists || !LB.vale(s.data())) throw invalido('El comprobante no existe o ya está anulado.');
      const c = { ...s.data(), id };
      if (c.tipo === 'Emitida' && !LB.esNota(c) && !puedeAnularEmitido(a, c)) throw new HttpsError('permission-denied', `Un comprobante emitido no se quita: se anula con una nota de crédito por el total. Si se cargó por error, lo descarta quien lo cargó dentro de los ${MINUTOS_DESCARTE} minutos, o Gerencia o un Administrador.`);
      const escribir = await prepararAnulacion(tx, a, c, motivo);
      const r = escribir(new Date().toISOString());
      return { id, estado: 'Anulada', ...r };
    });
  });

  const anularGasto = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const id = idRef(d.id, 'el gasto'), motivo = motivoDe(d, 'Anular un gasto');
    return db.runTransaction(async (tx) => {
      const s = await tx.get(doc('egresos', id));
      if (!s.exists || !LB.vale(s.data())) throw invalido('El gasto no existe o ya está anulado.');
      const g = { ...s.data(), id };
      if (DE_OTRO_LADO[g.origen]) throw invalido(`Este gasto nace de ${DE_OTRO_LADO[g.origen](g)}: se anula o se corrige desde allá, no desde Gastos.${g.comprobante_id ? ' Si el importe quedó mal, se corrige con una nota de crédito o de débito sobre su comprobante.' : ''}`);
      const ts = new Date().toISOString();
      if (g.comprobante_id) {
        const sC = await tx.get(doc('facturas', g.comprobante_id));
        const c = sC.exists ? { ...sC.data(), id: sC.id } : null;
        if (c && LB.vale(c)) {
          const hermanos = await gastosDe(tx, c.id);
          if (hermanos.length <= 1) { // es el único gasto del comprobante: se anulan juntos
            const escribir = await prepararAnulacion(tx, a, c, motivo);
            escribir(ts);
            return { id, estado: 'Anulado', comprobante_id: c.id };
          }
          if (LB.pagadoDe(c) > 0.005 && !c.contado) throw invalido(`El comprobante de este gasto (${LB.tituloComprobante(c)}) tiene pagos aplicados por ${plata(LB.pagadoDe(c))}: primero hay que anular el pago.`);
        }
      }
      tx.update(doc('egresos', id), { estado: 'Anulado', motivo_anulacion: motivo, anulado: ts, anulado_por: a.uid, ...toque(a, ts) });
      anotar(tx, a.uid, 'egresos', id, 'Anulación', `Motivo: ${motivo} · ${LB.rubroDe(g)} · ${g.concepto || ''} · ${plata(g.importe)} · ${g.estacion || ''}${LB.pagadoGasto(g) > 0 ? ` · tenía pagos por ${plata(LB.pagadoGasto(g))}` : ''}`);
      return { id, estado: 'Anulado', comprobante_id: '' };
    });
  });

  /** Pago de un gasto sin comprobante (o de un egreso cargado antes de la fase 5): cambia su estado, no crea otro gasto. */
  const pagarGasto = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const id = idRef(d.id, 'el gasto');
    const p = LB.normalizarPago(d, { hoy: hoyLocal(), medios: LB.MEDIOS_GASTO });
    if (p.error) throw invalido(p.error);
    const op = opDe(d);
    return db.runTransaction(async (tx) => {
      const s = await tx.get(doc('egresos', id));
      if (!s.exists || !LB.vale(s.data())) throw invalido('El gasto no existe o está anulado.');
      const g = { ...s.data(), id };
      // un reintento de la misma operación (se cortó la conexión) no paga dos veces
      if (op && (Array.isArray(g.pagos) ? g.pagos : []).some((x) => x && x.op === op)) return { id, estado: g.estado, pagado: LB.pagadoGasto(g), repetido: true };
      if (g.comprobante_id) throw invalido('Este gasto tiene comprobante: su pago se registra en Compras y Pagos › Pagos, contra el comprobante.');
      const saldo = r2(N(g.importe) - LB.pagadoGasto(g));
      if (saldo <= 0.005) throw invalido('Este gasto ya está pagado.');
      const importe = d.importe == null || d.importe === '' ? saldo : r2(d.importe);
      if (!(importe > 0)) throw invalido('El importe del pago tiene que ser mayor que cero.');
      if (importe > saldo + 0.005) throw invalido(`El pago de ${plata(importe)} supera lo que falta pagar del gasto, que es ${plata(saldo)}.`);
      const ts = new Date().toISOString();
      const pagos = [...(Array.isArray(g.pagos) ? g.pagos : []), { ...p.datos, importe, usuario: a.uid, registrado: ts, ...(op ? { op } : {}) }].slice(-60);
      const estado = LB.estadoGasto({ ...g, pagos, estado: 'Pendiente' });
      tx.update(doc('egresos', id), { pagos, estado, medio: p.datos.medio, ...(p.datos.referencia ? { referencia: p.datos.referencia } : {}), ...toque(a, ts) });
      anotar(tx, a.uid, 'egresos', id, 'Pago', `${plata(importe)} por ${p.datos.medio.toLowerCase()}${p.datos.referencia ? ` (${p.datos.referencia})` : ''} el ${p.datos.fecha} · ${g.concepto || ''} · queda «${estado}»`);
      return { id, estado, pagado: LB.pagadoGasto({ pagos }) };
    });
  });

  /* ================= NOTAS DE CRÉDITO Y DE DÉBITO ================= */
  const guardarNota = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const id = idNuevo(d.id, 'FAC'), destinoId = idRef(d.aplica_a, 'el comprobante que corrige la nota');
    const adj = adjuntoDe(d.adjunto), hoy = hoyLocal();
    return db.runTransaction(async (tx) => {
      const sT = await tx.get(TESTIGO);
      const ya = yaEsta(await tx.get(doc('facturas', id)), a);
      if (ya) return { id, repetido: true };
      const sC = await tx.get(doc('facturas', destinoId));
      const c = sC.exists ? { ...sC.data(), id: destinoId } : null;
      if (!c || !LB.vale(c)) throw invalido('El comprobante que corrige la nota no existe o está anulado.');
      if (LB.esNota(c)) throw invalido('Una nota se carga sobre una factura, un recibo o un tique, no sobre otra nota.');
      const emitida = c.tipo === 'Emitida';
      const n = LB.normalizarComprobante(d, c.tipo, { hoy });
      if (n.error) throw invalido(n.error);
      const nota = n.datos;
      if (!LB.esNota(nota)) throw invalido('Elegí si es una nota de crédito o de débito.');
      // el gasto de una nota de débito recibida lleva un código nuevo: nunca reemplaza un gasto que ya existe
      const gastoNotaId = !emitida && !LB.esCredito(nota) ? `EGR-${id.slice(4)}` : '';
      if (gastoNotaId && (await tx.get(doc('egresos', gastoNotaId))).exists) throw new HttpsError('aborted', 'Volvé a intentar.');
      if (nota.fecha < String(c.fecha || '').slice(0, 10)) throw invalido('La nota no puede tener fecha anterior a la del comprobante que corrige.');
      // emisor: el mismo del comprobante original
      let cuit = TE.soloDig(c.cuit), sociedad = c.sociedad || LB.sociedadDe(c);
      if (!emitida && !TE.cuitValido(cuit) && c.tercero_id) { const sP = await tx.get(doc('proveedores', c.tercero_id)); cuit = sP.exists ? TE.soloDig(sP.data().cuit_n || sP.data().cuit) : ''; }
      const clave = LB.claveComprobante({ ...nota, tipo: c.tipo, cuit, sociedad });
      if (!clave) throw invalido(emitida ? 'El comprobante original no tiene una sola sociedad emisora: revisá su estación.' : 'El comprobante original no tiene el CUIT del emisor: completá el CUIT en la ficha del proveedor.');
      const rep = await repetido(tx, clave, id);
      if (rep) throw errorRepetido(rep);
      const gastos = emitida ? [] : await gastosDe(tx, c.id);
      const ts = new Date().toISOString();
      const comun = { ...nota, ...(emitida ? {} : { cuit: TE.cuitFormato(cuit) }), tercero: c.tercero || '', tercero_id: c.tercero_id || '', clave, sociedad, rubro: c.rubro || '', ...(c.concepto ? { concepto: c.concepto } : {}), ...estDoc(LB.repartoPara(c, nota.total)), aplica_a: c.id, origen: c.origen || 'Carga manual', ...(adj ? { adjuntos: [adj] } : {}), ...sello(a, ts) };
      if (LB.esCredito(nota)) {
        const saldo = c.contado ? Math.max(0, r2(N(c.total) - LB.acreditadoDe(c))) : LB.saldoDe(c);
        if (nota.total > saldo + 0.005) throw invalido(`La nota de crédito (${plata(nota.total)}) supera el saldo de ${LB.tituloComprobante(c)}, que es ${plata(saldo)}.`);
        const acreditado = r2(LB.acreditadoDe(c) + nota.total);
        // un emitido cobrado de contado: la nota devuelve parte de lo cobrado
        const nuevo = { ...c, acreditado, ...(c.contado ? { pagado: Math.max(0, r2(N(c.total) - acreditado)) } : 'pagado' in c ? {} : { pagado: 0 }) };
        const estado = LB.estadoComprobante(nuevo);
        // un emitido anulado por el total, sin cobros: las ventas que respaldaba vuelven a quedar pendientes de facturar
        const cargos = emitida && estado === 'Anulada' ? filasDe(await tx.get(col('cuentas').where('comprobante_id', '==', c.id))).filter((x) => x.estado === 'Facturado') : [];
        // una compra anulada por el total: sus recepciones quedan libres para cargarles el comprobante que la reemplaza
        const recsLibres = !emitida && estado === 'Anulada' ? filasDe(await tx.get(col('recepciones').where('comprobante_id', '==', c.id))) : [];
        // resta del gasto de su comprobante (en proporción si respalda varios); si lo deja en cero, el gasto queda anulado
        const base = r2(gastos.reduce((s, g) => s + N(g.importe), 0));
        const total = r2(N(c.total) - LB.acreditadoDe(c));
        let resto = base > 0 ? r2(nota.total * Math.min(1, base / (total || base))) : 0;
        const ajustes = [];
        gastos.forEach((g, i) => {
          const parte = i === gastos.length - 1 ? Math.min(resto, N(g.importe)) : Math.min(N(g.importe), r2(nota.total * N(g.importe) / (total || base)));
          resto = r2(resto - parte);
          if (parte <= 0.005) return;
          const importe = r2(N(g.importe) - parte);
          if (importe <= 0.005) { tx.update(doc('egresos', g.id), { estado: 'Anulado', anulado_por_nota: id, motivo_anulacion: `Nota de crédito ${LB.numeroTexto(nota)} por el total del gasto`, anulado: ts, anulado_por: a.uid, ...toque(a, ts) }); ajustes.push({ gasto_id: g.id, importe: parte, anulo: true }); return; }
          tx.update(doc('egresos', g.id), { importe, importe_original: N(g.importe_original) || N(g.importe), ...(tieneReparto(g) ? estDoc(LB.repartoPara(g, importe)) : {}), estado: LB.estadoGastoDe(estado), ...toque(a, ts) });
          ajustes.push({ gasto_id: g.id, importe: parte, anulo: false });
        });
        cargos.forEach((x) => { tx.update(doc('cuentas', x.id), { estado: 'Pendiente', pendiente_facturar: true, comprobante_id: FieldValue.delete(), ...toque(a, ts) }); if (x.origen === 'venta_especial' && x.origen_id) tx.update(doc('ventas_especiales', x.origen_id), { pendiente_facturar: true, comprobante_id: FieldValue.delete(), ...toque(a, ts) }); });
        recsLibres.forEach((x) => tx.update(doc('recepciones', x.id), { comprobante_id: FieldValue.delete(), ...toque(a, ts) }));
        tx.set(doc('facturas', id), { ...comun, estado: 'Aplicada', ajustes });
        tx.update(doc('facturas', c.id), { acreditado, estado, pagado: N(nuevo.pagado), ...toque(a, ts) });
        anotar(tx, a.uid, 'facturas', id, 'Alta', `${LB.tituloComprobante(nota)} por ${plata(nota.total)} sobre ${LB.tituloComprobante(c)} de ${c.tercero || ''} · el comprobante queda «${estado}» con saldo ${plata(LB.saldoDe({ ...nuevo, estado }))}${ajustes.length ? ` · resta del gasto ${ajustes.map((x) => x.gasto_id).join(', ')}` : ''}${recsLibres.length ? ` · libera ${recsLibres.length === 1 ? 'la recepción' : 'las recepciones'} ${recsLibres.map((x) => x.remito).join(', ')}` : ''}`);
        marcar(tx, sT, a, ts);
        return { id, estado: 'Aplicada', comprobante_estado: estado };
      }
      // nota de débito: es un comprobante más, con su saldo; en lo recibido suma su propio gasto
      tx.set(doc('facturas', id), { ...comun, estado: 'Pendiente', pagado: 0, acreditado: 0 });
      let gastoId = '';
      if (!emitida) {
        gastoId = gastoNotaId;
        const ref = gastos[0] || {};
        const rubro = LB.RUBROS.includes(c.rubro) ? c.rubro : LB.rubroDe(ref);
        tx.set(doc('egresos', gastoId), { fecha: nota.fecha, rubro: rubro === LB.FINANCIERO ? 'Otros gastos' : rubro, concepto: `Nota de débito ${LB.numeroTexto(nota)} sobre ${LB.tituloComprobante(c)}`.slice(0, 160), beneficiario: c.tercero || '', tercero_id: c.tercero_id || '', importe: nota.total, ...estDoc(LB.repartoPara(c, nota.total)), comprobante_id: id, origen: LB.origenDe(ref.origen ? ref : c), ...(c.oc_id ? { origen_id: c.oc_id } : {}), estado: 'Pendiente', ...(nota.vence ? { vence: nota.vence } : {}), ...sello(a, ts) });
        anotar(tx, a.uid, 'egresos', gastoId, 'Alta', `Gasto de la nota de débito ${LB.numeroTexto(nota)} · ${plata(nota.total)} · ${c.tercero || ''}`);
      }
      anotar(tx, a.uid, 'facturas', id, 'Alta', `${LB.tituloComprobante(nota)} por ${plata(nota.total)} sobre ${LB.tituloComprobante(c)} de ${c.tercero || ''}`);
      marcar(tx, sT, a, ts);
      return { id, estado: 'Pendiente', gasto_id: gastoId };
    });
  });

  /* ================= PAGOS A PROVEEDORES Y COBROS A CLIENTES ================= */
  const LADO = {
    pago: { col: 'pagos_prov', pref: 'PAG', maestro: 'proveedores', tipo: 'Recibida', campo: 'proveedor', cuenta: 'Pagar', uno: 'pago', quien: 'proveedor' },
    cobro: { col: 'cobros', pref: 'COB', maestro: 'clientes', tipo: 'Emitida', campo: 'cliente', cuenta: 'Cobrar', uno: 'cobro', quien: 'cliente' },
  };
  const ladoDe = (d) => (d.tipo === 'cobro' ? LADO.cobro : LADO.pago);
  /** Aplica importes a comprobantes dentro de una transacción (ya leídos) y a sus gastos. */
  const aplicarEnTx = (tx, a, ts, comps, aplicaciones, gastosPor, signo, medio) => {
    aplicaciones.forEach((ap) => {
      const c = comps.find((x) => x.id === ap.comprobante_id);
      const pagado = Math.max(0, r2(LB.pagadoDe(c) + signo * ap.importe));
      const estado = LB.estadoComprobante({ ...c, pagado });
      tx.update(doc('facturas', c.id), { pagado, estado, ...toque(a, ts) });
      (gastosPor[c.id] || []).forEach((g) => tx.update(doc('egresos', g.id), { estado: LB.estadoGastoDe(estado), ...(medio && signo > 0 ? { medio } : {}), ...toque(a, ts) }));
    });
  };
  const leerAplicados = async (tx, L, lista) => {
    const comps = (await Promise.all(lista.map((x) => tx.get(doc('facturas', idRef(x.comprobante_id, 'el comprobante')))))).map((s) => (s.exists ? { ...s.data(), id: s.id } : null));
    const gastosPor = {};
    if (L.tipo === 'Recibida') for (const c of comps.filter(Boolean)) gastosPor[c.id] = await gastosDe(tx, c.id);
    return { comps, gastosPor };
  };

  const registrarPago = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const L = ladoDe(d);
    const id = idNuevo(d.id, L.pref), terceroId = idRef(d.tercero_id, `el ${L.quien}`);
    const p = LB.normalizarPago(d, { hoy: hoyLocal() });
    if (p.error) throw invalido(p.error.replace('del pago', `del ${L.uno}`));
    const lista = Array.isArray(d.aplicaciones) ? d.aplicaciones.filter((x) => x && typeof x === 'object') : [];
    if (lista.length > 60) throw mal(`Un ${L.uno} cancela hasta 60 comprobantes.`);
    const aComp = lista.filter((x) => x.comprobante_id), aCta = lista.filter((x) => !x.comprobante_id && x.cuenta_id);
    const adj = adjuntoDe(d.adjunto), observaciones = txt(d.observaciones, 300);
    return db.runTransaction(async (tx) => {
      const ya = yaEsta(await tx.get(doc(L.col, id)), a);
      if (ya) return { id, importe: N(ya.importe), repetido: true };
      const sF = await tx.get(doc(L.maestro, terceroId));
      if (!sF.exists || !LB.vale(sF.data())) throw invalido(`El ${L.quien} elegido no está en el maestro.`);
      const F = { ...sF.data(), id: terceroId }, nombre = txt(F.razon_social, 140);
      const { comps, gastosPor } = await leerAplicados(tx, L, aComp);
      let apl = [], total = 0;
      if (aComp.length) { const v = LB.validarAplicaciones(aComp, comps, terceroId, L.tipo, nombre); if (v.error) throw invalido(v.error); apl = v.aplicaciones; total = v.total; }
      // cuentas corrientes cargadas a mano antes de la fase 5 y cargos de ventas especiales sin facturar: se saldan enteros
      const ctas = (await Promise.all(aCta.map((x) => tx.get(doc('cuentas', idRef(x.cuenta_id, 'la cuenta')))))).map((s) => (s.exists ? { ...s.data(), id: s.id } : null));
      const vistos = new Set();
      ctas.forEach((x, i) => {
        if (!x || !LB.vale(x) || x.tipo !== L.cuenta || vistos.has(x.id)) throw invalido('Alguno de los cargos de cuenta corriente no existe, está anulado o está repetido.');
        vistos.add(x.id);
        if (x.estado !== 'Pendiente') throw invalido(`El cargo ${x.comprobante || x.id} está «${x.estado}»: no se puede ${L.uno === 'cobro' ? 'cobrar' : 'pagar'} otra vez.`);
        if (x.tercero_id ? x.tercero_id !== terceroId : TE.claveNombre(x.tercero) !== TE.claveNombre(nombre)) throw invalido(`El cargo ${x.comprobante || x.id} es de otro ${L.quien}.`);
        if (!(N(x.monto) > 0)) throw invalido(`El cargo ${x.comprobante || x.id} no tiene un importe válido: revisalo antes de ${L.uno === 'cobro' ? 'cobrarlo' : 'pagarlo'}.`);
        if (Math.abs(r2(aCta[i].importe) - N(x.monto)) > 0.005) throw invalido(`El cargo ${x.comprobante || x.id} se ${L.uno === 'cobro' ? 'cobra' : 'paga'} entero (${plata(x.monto)}).`);
        apl.push({ cuenta_id: x.id, importe: r2(x.monto) }); total = r2(total + N(x.monto));
      });
      const importe = d.importe == null || d.importe === '' ? total : r2(d.importe);
      if (!(importe > 0) || importe > LB.TOPE) throw invalido(`Marcá al menos un comprobante con el importe que se le aplica, o escribí el importe del ${L.uno === 'cobro' ? 'cobro a cuenta' : 'anticipo'}.`);
      if (importe + 0.005 < total) throw invalido(`El importe del ${L.uno} (${plata(importe)}) es menor que lo aplicado a los comprobantes (${plata(total)}).`);
      const ts = new Date().toISOString();
      const libre = r2(importe - total);
      const est = comps.length === 1 && !ctas.length ? comps[0].estacion || '' : '';
      tx.set(doc(L.col, id), { tercero_id: terceroId, [L.campo]: nombre, fecha: p.datos.fecha, importe, medio: p.datos.medio, ...(p.datos.referencia ? { referencia: p.datos.referencia } : {}), aplicaciones: apl, ...(est ? { estacion: est } : {}), estado: 'Registrado', ...(observaciones ? { observaciones } : {}), ...(adj ? { adjuntos: [adj] } : {}), ...sello(a, ts) });
      aplicarEnTx(tx, a, ts, comps, apl.filter((x) => x.comprobante_id), gastosPor, 1, p.datos.medio);
      ctas.forEach((x) => tx.update(doc('cuentas', x.id), { estado: 'Saldado', saldado_con: id, [L.uno === 'cobro' ? 'fecha_cobro' : 'fecha_pago']: p.datos.fecha, ...toque(a, ts) }));
      anotar(tx, a.uid, L.col, id, 'Alta', `${L.uno === 'cobro' ? 'Cobro' : 'Pago'} de ${plata(importe)} ${L.uno === 'cobro' ? 'de' : 'a'} ${nombre} por ${p.datos.medio.toLowerCase()}${p.datos.referencia ? ` (${p.datos.referencia})` : ''} el ${p.datos.fecha}${apl.length ? ` · cancela ${apl.map((x) => { const c = comps.find((y) => y && y.id === x.comprobante_id); return `${c ? LB.tituloComprobante(c) : x.cuenta_id} ${plata(x.importe)}`; }).join('; ')}` : ''}${libre > 0.005 ? ` · ${plata(libre)} ${L.uno === 'cobro' ? 'a cuenta' : 'de anticipo'}` : ''}`);
      return { id, importe, aplicado: total, sin_aplicar: libre };
    });
  });

  const anularPago = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const L = ladoDe(d);
    const id = idRef(d.id, `el ${L.uno}`), motivo = motivoDe(d, `Anular un ${L.uno}`);
    return db.runTransaction(async (tx) => {
      const s = await tx.get(doc(L.col, id));
      if (!s.exists || !LB.vale(s.data())) throw invalido(`El ${L.uno} no existe o ya está anulado.`);
      const p = { ...s.data(), id };
      const apl = Array.isArray(p.aplicaciones) ? p.aplicaciones : [];
      const { comps, gastosPor } = await leerAplicados(tx, L, apl.filter((x) => x.comprobante_id));
      const ctas = (await Promise.all(apl.filter((x) => x.cuenta_id).map((x) => tx.get(doc('cuentas', x.cuenta_id))))).filter((x) => x.exists).map((x) => ({ ...x.data(), id: x.id }));
      const ts = new Date().toISOString();
      tx.update(doc(L.col, id), { estado: 'Anulado', motivo_anulacion: motivo, anulado: ts, anulado_por: a.uid, ...toque(a, ts) });
      aplicarEnTx(tx, a, ts, comps.filter((c) => c && LB.vale(c)), apl.filter((x) => x.comprobante_id && comps.some((c) => c && c.id === x.comprobante_id && LB.vale(c))), gastosPor, -1, '');
      ctas.filter((x) => x.saldado_con === id && LB.vale(x)).forEach((x) => tx.update(doc('cuentas', x.id), { estado: 'Pendiente', saldado_con: FieldValue.delete(), ...toque(a, ts) }));
      anotar(tx, a.uid, L.col, id, 'Anulación', `Motivo: ${motivo} · ${L.uno} de ${plata(p.importe)} ${L.uno === 'cobro' ? 'de' : 'a'} ${p[L.campo] || ''} del ${p.fecha}${apl.length ? ` · los comprobantes que cancelaba vuelven a deber ${plata(LB.aplicadoDe(p))}` : ''}`);
      return { id, estado: 'Anulado' };
    });
  });

  /** Aplica a comprobantes lo que un pago o un cobro tenía sin aplicar (el anticipo, cuando llega el comprobante). */
  const aplicarAnticipo = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const L = ladoDe(d);
    const id = idRef(d.id, `el ${L.uno}`);
    const lista = (Array.isArray(d.aplicaciones) ? d.aplicaciones : []).filter((x) => x && x.comprobante_id);
    if (lista.length > 60) throw mal(`Un ${L.uno} cancela hasta 60 comprobantes.`);
    const op = opDe(d);
    return db.runTransaction(async (tx) => {
      const s = await tx.get(doc(L.col, id));
      if (!s.exists || !LB.vale(s.data())) throw invalido(`El ${L.uno} no existe o está anulado.`);
      const p = { ...s.data(), id };
      // un reintento de la misma operación (se cortó la conexión) no aplica dos veces
      if (op && Array.isArray(p.ops) && p.ops.includes(op)) return { id, aplicado: 0, sin_aplicar: LB.sinAplicar(p), repetido: true };
      if (LB.pagoAnterior(p)) throw invalido('Ese pago se cargó contra una orden de compra, antes de los comprobantes: no tiene saldo para aplicar.');
      const libre = LB.sinAplicar(p);
      const { comps, gastosPor } = await leerAplicados(tx, L, lista);
      const v = LB.validarAplicaciones(lista, comps, p.tercero_id, L.tipo, p[L.campo]);
      if (v.error) throw invalido(v.error);
      if (v.total > libre + 0.005) throw invalido(`Lo que se aplica (${plata(v.total)}) supera lo que el ${L.uno} tiene sin aplicar (${plata(libre)}).`);
      const ts = new Date().toISOString();
      // un comprobante ya aplicado en este pago suma al renglón que tenía
      const apl = [...p.aplicaciones.map((x) => ({ ...x }))];
      v.aplicaciones.forEach((n) => { const e = apl.find((x) => x.comprobante_id === n.comprobante_id); if (e) e.importe = r2(e.importe + n.importe); else apl.push(n); });
      tx.update(doc(L.col, id), { aplicaciones: apl, ...(op ? { ops: [...(Array.isArray(p.ops) ? p.ops : []), op].slice(-20) } : {}), ...toque(a, ts) });
      aplicarEnTx(tx, a, ts, comps, v.aplicaciones, gastosPor, 1, p.medio);
      anotar(tx, a.uid, L.col, id, 'Aplicación', `Se aplican ${plata(v.total)} del ${L.uno === 'cobro' ? 'cobro a cuenta' : 'anticipo'} a ${v.aplicaciones.map((x) => `${LB.tituloComprobante(comps.find((c) => c.id === x.comprobante_id))} ${plata(x.importe)}`).join('; ')} · quedan ${plata(libre - v.total)} sin aplicar`);
      return { id, aplicado: v.total, sin_aplicar: r2(libre - v.total) };
    });
  });

  /* ================= COMPROBANTES EMITIDOS ================= */
  const guardarEmitido = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const id = idNuevo(d.id, 'FAC');
    const x = d.datos && typeof d.datos === 'object' ? d.datos : {};
    const hoy = hoyLocal();
    const e = estacionesDe(x.estacion);
    if (e.tipo !== 'estacion') throw invalido('Elegí la estación que emitió el comprobante (una sola).');
    const estacion = NOMBRE[e.ids[0]], sociedad = SOCIEDAD[e.ids[0]];
    const n = LB.normalizarComprobante({ ...x, clase: 'Factura', sociedad }, 'Emitida', { hoy });
    if (n.error) throw invalido(n.error);
    const comp = n.datos;
    const concepto = String(x.concepto || '');
    if (!LB.CONCEPTOS_EMITIDOS.includes(concepto)) throw invalido('Elegí el concepto: Combustibles, GNC, Tienda, Servicios u Otro.');
    const cobro = x.cobro === 'Contado' ? 'Contado' : 'A cuenta';
    const clienteId = x.tercero_id ? idRef(x.tercero_id, 'el cliente') : '';
    if (!clienteId && comp.letra === 'A') throw invalido('Una factura A lleva un cliente del maestro (si no está, dalo de alta en Clientes).');
    if (!clienteId && cobro === 'A cuenta') throw invalido('Una factura a «Consumidor final» se carga como cobrada de contado: para dejarla a cuenta hace falta el cliente del maestro.');
    const ventasIds = Array.isArray(x.ventas) ? [...new Set(x.ventas.map((v) => idRef(v, 'la venta')))] : [];
    if (ventasIds.length > 60) throw mal('Un comprobante respalda hasta 60 ventas.');
    if (ventasIds.length && cobro !== 'A cuenta') throw invalido('Las ventas «a cuenta» se facturan a cuenta: el cobro se registra después, en Clientes › Cuentas corrientes.');
    if (cobro === 'A cuenta' && !comp.vence) throw invalido('Un comprobante a cuenta lleva vencimiento.');
    const adj = adjuntoDe(d.adjunto);
    const clave = LB.claveComprobante({ ...comp, tipo: 'Emitida', sociedad });
    return db.runTransaction(async (tx) => {
      const sT = await tx.get(TESTIGO);
      const ya = yaEsta(await tx.get(doc('facturas', id)), a);
      if (ya) return { id, repetido: true };
      const rep = await repetido(tx, clave, id);
      if (rep) throw errorRepetido(rep);
      const sCl = clienteId ? await tx.get(doc('clientes', clienteId)) : null;
      if (clienteId && (!sCl.exists || !LB.vale(sCl.data()))) throw invalido('El cliente elegido no está en el maestro de clientes.');
      const cliente = sCl ? sCl.data() : null;
      const cargos = (await Promise.all(ventasIds.map((v) => tx.get(doc('cuentas', v))))).map((s) => (s.exists ? { ...s.data(), id: s.id } : null));
      cargos.forEach((c) => {
        if (!c || !LB.vale(c) || c.origen !== 'venta_especial' || c.tipo !== 'Cobrar') throw invalido('Alguna de las ventas elegidas no existe o está anulada.');
        if (c.estado !== 'Pendiente') throw invalido(`La venta ${c.origen_id || c.id} ya está «${c.estado}»: no se factura otra vez.`);
        if (c.tercero_id !== clienteId) throw invalido(`La venta ${c.origen_id || c.id} es de otro cliente.`);
      });
      // el cargo se puede tocar desde la pantalla; la venta no: es la que dice si ya se facturó y por cuánto
      const ventasDoc = (await Promise.all(cargos.map((c) => (c.origen_id && /^[A-Za-z0-9_-]{1,60}$/.test(String(c.origen_id)) ? tx.get(doc('ventas_especiales', c.origen_id)) : null)))).map((s) => (s && s.exists ? s.data() : null));
      cargos.forEach((c, i) => {
        const ve = ventasDoc[i];
        if (!ve || !LB.vale(ve)) throw invalido(`La venta ${c.origen_id || c.id} no existe o está anulada.`);
        if (ve.comprobante_id) throw invalido(`La venta ${c.origen_id} ya está facturada (${ve.comprobante_id}): no se factura otra vez.`);
        if (Math.abs(N(ve.total) - N(c.monto)) > 0.005 || !(N(c.monto) > 0)) throw invalido(`El cargo de la venta ${c.origen_id} no coincide con la venta: revisalo antes de facturar.`);
      });
      const sumaVentas = r2(cargos.reduce((s, c) => s + N(c.monto), 0));
      if (sumaVentas > comp.total + 0.005) throw invalido(`Las ventas elegidas suman ${plata(sumaVentas)} y el comprobante es de ${plata(comp.total)}: lo que respalda no puede superar su total.`);
      const ts = new Date().toISOString();
      const nombre = cliente ? txt(cliente.razon_social || cliente.nombre, 140) : 'Consumidor final';
      tx.set(doc('facturas', id), {
        ...comp, tercero: nombre, tercero_id: clienteId, ...(cliente && (cliente.cuit_n || cliente.cuit) ? { cuit: TE.cuitFormato(cliente.cuit_n || cliente.cuit) } : {}), clave, sociedad, estacion, concepto, cobro,
        ...(cargos.length ? { ventas: cargos.map((c) => ({ id: c.id, venta: c.origen_id || '', importe: r2(c.monto) })) } : {}),
        estado: cobro === 'Contado' ? 'Cobrada' : 'Pendiente', pagado: cobro === 'Contado' ? comp.total : 0, ...(cobro === 'Contado' ? { contado: true } : {}), acreditado: 0, ...(adj ? { adjuntos: [adj] } : {}), ...sello(a, ts),
      });
      cargos.forEach((c) => { tx.update(doc('cuentas', c.id), { estado: 'Facturado', pendiente_facturar: false, comprobante_id: id, ...toque(a, ts) }); if (c.origen_id) tx.update(doc('ventas_especiales', c.origen_id), { pendiente_facturar: false, comprobante_id: id, ...toque(a, ts) }); });
      anotar(tx, a.uid, 'facturas', id, 'Alta', `${LB.tituloComprobante(comp)} emitida por ${LB.SOCIEDAD_CORTA[sociedad]} (${estacion}) a ${nombre} · ${comp.fecha} · total ${plata(comp.total)} · ${concepto} · ${cobro}${comp.vence ? ` · vence ${comp.vence}` : ''}${cargos.length ? ` · respalda ${cargos.length === 1 ? 'la venta' : `${cargos.length} ventas`} ${cargos.map((c) => c.origen_id || c.id).join(', ')} por ${plata(sumaVentas)}` : ''}`);
      marcar(tx, sT, a, ts);
      return { id, estado: cobro === 'Contado' ? 'Cobrada' : 'Pendiente', sociedad, ventas: cargos.length };
    });
  });

  /* ================= ÓRDENES DE COMPRA Y RECEPCIONES ================= */
  const ordenCompra = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const accion = String(d.accion || '');
    if (!['guardar', 'emitir', 'cerrar', 'anular'].includes(accion)) throw mal('Acción desconocida.');
    const trae = d.datos && typeof d.datos === 'object' && !Array.isArray(d.datos);
    if (accion === 'guardar' && !trae) throw mal('Faltan los datos de la orden.');
    const esAlta = !!d.nueva || (trae && !d.id);
    const id = esAlta ? idNuevo(d.id, 'OC') : idRef(d.id, 'la orden');
    const hoy = hoyLocal();
    let nueva = null, terceroId = '';
    if (trae && (accion === 'guardar' || accion === 'emitir')) {
      const x = d.datos;
      const fecha = String(x.fecha || '');
      if (!LB.esFecha(fecha) || fecha > hoy || fecha < '2015-01-01') throw invalido('Falta la fecha de la orden (no puede ser futura).');
      terceroId = idRef(x.tercero_id, 'el proveedor');
      const categoria = String(x.categoria || '');
      if (!LB.CATEGORIAS_OC.includes(categoria)) throw invalido('Elegí la categoría de la compra.');
      const rs = LB.normalizarRenglones(x.renglones);
      if (rs.error) throw invalido(rs.error);
      if (categoria === 'Combustibles líquidos' && rs.renglones.some((r) => !PRODUCTOS_LIQUIDOS.includes(r.producto))) throw invalido('En una orden de combustibles líquidos los productos se eligen de la lista de combustibles de Ventas.');
      if (categoria === 'GNC' && rs.renglones.some((r) => r.producto !== 'GNC')) throw invalido('Una orden de GNC lleva solo el producto GNC.');
      const ests = Array.isArray(x.estaciones) ? IDS.filter((i) => x.estaciones.includes(i)) : [];
      if (!ests.length || ests.length !== new Set(x.estaciones).size) throw invalido('Marcá la estación de destino (una o más).');
      const monto = LB.totalRenglones(rs.renglones);
      const entrega = String(x.entrega || '');
      if (entrega && (!LB.esFecha(entrega) || entrega < fecha)) throw invalido('La entrega esperada no puede ser anterior a la fecha de la orden.');
      const imp = ests.length > 1 ? repartirIguales(ests, monto) : null;
      nueva = { fecha, categoria, renglones: rs.renglones, monto, moneda: 'ARS', estacion: imp ? leyenda(imp) : NOMBRE[ests[0]], destinos: ests, ...(imp ? { imputacion: imp, imputacion_modo: 'iguales' } : {}), ...(entrega ? { entrega } : {}), ...(txt(x.observaciones, 300) ? { observaciones: txt(x.observaciones, 300) } : {}) };
    }
    const motivo = accion === 'anular' ? motivoDe(d, 'Anular una orden') : txt(d.motivo, 400);
    return db.runTransaction(async (tx) => {
      const sT = await tx.get(TESTIGO);
      const ref = doc('ordenes_compra', id);
      const s = await tx.get(ref);
      if (esAlta) { const ya = yaEsta(s, a); if (ya) return { id, numero: ya.numero || '', estado: ya.estado, repetido: true }; } else if (!s.exists) throw invalido('La orden de compra no existe.');
      const prev = s.exists ? { ...s.data(), id } : null;
      const ts = new Date().toISOString();
      if (nueva) {
        if (prev && (LB.ordenAnterior(prev) || prev.estado !== 'Borrador')) throw invalido(`La orden está «${prev.estado}»: solo un borrador se puede modificar.`);
        const sP = await tx.get(doc('proveedores', terceroId));
        if (!sP.exists || !TE.activo(sP.data())) throw invalido('El proveedor de la orden tiene que estar activo en el maestro de proveedores.');
        const P = sP.data();
        const estado = accion === 'emitir' ? 'Emitida' : 'Borrador';
        const comun = { ...nueva, tercero_id: terceroId, proveedor: txt(P.razon_social, 140), ...(P.cuit_n || P.cuit ? { cuit: TE.cuitFormato(P.cuit_n || P.cuit) } : {}), concepto: nueva.renglones.map((r) => r.producto).join(', ').slice(0, 160), estado, ...(estado === 'Emitida' ? { emitida: ts, emitida_por: a.uid } : {}) };
        let numero = prev ? prev.numero : '';
        if (!prev) {
          const n = (sT.exists ? N(sT.data().oc_ultimo) : 0) + 1;
          numero = String(n).padStart(6, '0');
          tx.set(ref, { ...comun, numero, ...sello(a, ts) });
          marcar(tx, sT, a, ts, { oc_ultimo: n });
        } else tx.update(ref, { ...comun, ...(nueva.imputacion ? {} : { imputacion: FieldValue.delete(), imputacion_modo: FieldValue.delete() }), ...(nueva.entrega ? {} : { entrega: FieldValue.delete() }), ...toque(a, ts) });
        anotar(tx, a.uid, 'ordenes_compra', id, prev ? 'Modificación' : 'Alta', `Orden ${numero} · ${comun.proveedor} · ${nueva.categoria} · ${nueva.renglones.map((r) => `${r.producto} ${r.cantidad} ${r.unidad} a ${plata(r.precio)}`).join('; ')} · total estimado ${plata(nueva.monto)} · destino ${nueva.estacion} · «${estado}»`);
        return { id, numero, estado, monto: nueva.monto };
      }
      if (!LB.vale(prev)) throw invalido('La orden está anulada.');
      const recs = filasDe(await tx.get(col('recepciones').where('oc_id', '==', id))).filter(LB.vale);
      if (accion === 'emitir') {
        if (LB.ordenAnterior(prev) || prev.estado !== 'Borrador') throw invalido(`La orden está «${prev.estado}»: solo un borrador se emite.`);
        tx.update(ref, { estado: 'Emitida', emitida: ts, emitida_por: a.uid, ...toque(a, ts) });
        anotar(tx, a.uid, 'ordenes_compra', id, 'Emisión', `Orden ${prev.numero || id} · ${prev.proveedor || ''} · total estimado ${plata(prev.monto)}`);
        return { id, numero: prev.numero || '', estado: 'Emitida' };
      }
      if (accion === 'cerrar') {
        if (LB.ordenAnterior(prev) || !['Emitida', 'Recibida en parte', 'Recibida'].includes(prev.estado)) throw invalido(`La orden está «${prev.estado}»: se cierra una orden emitida.`);
        if (prev.estado !== 'Recibida' && motivo.length < LB.MOTIVO_MIN) throw invalido(`Cerrar una orden que no se recibió entera pide el motivo (al menos ${LB.MOTIVO_MIN} letras).`);
        tx.update(ref, { estado: 'Cerrada', cerrada: ts, cerrada_por: a.uid, ...(motivo ? { motivo_cierre: motivo } : {}), ...toque(a, ts) });
        anotar(tx, a.uid, 'ordenes_compra', id, 'Cierre', `Orden ${prev.numero || id} · estaba «${prev.estado}»${motivo ? ` · Motivo: ${motivo}` : ''}`);
        return { id, numero: prev.numero || '', estado: 'Cerrada' };
      }
      if (recs.length) throw invalido(`La orden tiene ${recs.length === 1 ? 'una recepción cargada' : `${recs.length} recepciones cargadas`}: primero hay que anular ${recs.length === 1 ? 'esa recepción' : 'esas recepciones'}, o cerrar la orden.`);
      tx.update(ref, { estado: 'Anulada', motivo_anulacion: motivo, anulado: ts, anulado_por: a.uid, ...toque(a, ts) });
      anotar(tx, a.uid, 'ordenes_compra', id, 'Anulación', `Motivo: ${motivo} · Orden ${prev.numero || id} · ${prev.proveedor || ''} · ${plata(prev.monto)}`);
      return { id, numero: prev.numero || '', estado: 'Anulada' };
    });
  });

  /** Personal que puede figurar en «Recibió»: nombre y estación de los legajos activos (sin ningún otro dato). */
  const personalRecepcion = onCall(async (req) => {
    exigirPagos(req);
    const porEstacion = Object.fromEntries(Object.values(NOMBRE).map((e) => [e, []]));
    (await legajosActivos()).forEach((l) => { (porEstacion[l.estacion] ? [l.estacion] : Object.keys(porEstacion)).forEach((e) => porEstacion[e].push({ id: l.id, nombre: nombreLegajo(l) })); });
    Object.values(porEstacion).forEach((x) => x.sort((p, q) => p.nombre.localeCompare(q.nombre, 'es')));
    return { personal: porEstacion };
  });

  const claveRemito = (terceroId, remito) => `${terceroId}|${String(remito).toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '')}`;
  const guardarRecepcion = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const id = idNuevo(d.id, 'REC'), ocId = idRef(d.oc_id, 'la orden de compra');
    const hoy = hoyLocal();
    const fecha = String(d.fecha || ''), hora = String(d.hora || '');
    if (!LB.esFecha(fecha) || fecha > hoy) throw invalido('Falta la fecha de la recepción (no puede ser futura).');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw invalido('Falta la hora de la recepción.');
    const e = estacionesDe(d.estacion);
    if (e.tipo !== 'estacion') throw invalido('Elegí la estación donde se descargó (una sola).');
    const estacion = NOMBRE[e.ids[0]];
    const remito = txt(d.remito, 40);
    if (remito.replace(/[^A-Za-z0-9]/g, '').length < 2) throw invalido('Falta el número de remito.');
    if (!Array.isArray(d.renglones)) throw mal('Faltan las cantidades recibidas.');
    const personal = (await legajosActivos()).filter((l) => !Object.values(NOMBRE).includes(l.estacion) || l.estacion === estacion);
    let recibio = txt(d.recibio, 80); const recibioId = d.recibio_id ? idRef(d.recibio_id, 'quién recibió') : '';
    if (recibioId) { const l = personal.find((x) => x.id === recibioId); if (!l) throw invalido('Quien recibió tiene que ser un legajo activo de esa estación.'); recibio = nombreLegajo(l); } else if (personal.length) throw invalido('Elegí quién recibió, de la lista del personal de la estación.');
    else if (recibio.length < 3) throw invalido('Falta el nombre de quien recibió.');
    const motivoDif = txt(d.motivo_diferencia, 300), observaciones = txt(d.observaciones, 300), adj = adjuntoDe(d.adjunto);
    return db.runTransaction(async (tx) => {
      const sT = await tx.get(TESTIGO);
      const ya = yaEsta(await tx.get(doc('recepciones', id)), a);
      if (ya) return { id, estado_orden: '', repetido: true };
      const sO = await tx.get(doc('ordenes_compra', ocId));
      const orden = sO.exists ? { ...sO.data(), id: ocId } : null;
      if (!orden || !LB.vale(orden) || LB.ordenAnterior(orden)) throw invalido('La orden de compra no existe o está anulada.');
      if (!['Emitida', 'Recibida en parte'].includes(orden.estado)) throw invalido(`La orden está «${orden.estado}»: se recibe mercadería de una orden emitida.`);
      if (fecha < orden.fecha) throw invalido('La recepción no puede ser anterior a la fecha de la orden.');
      if (!alcanceDe(orden).ids.includes(e.ids[0])) throw invalido(`${estacion} no es una estación de destino de esta orden (${orden.estacion}).`);
      const rs = [];
      const vistos = new Set();
      for (const x of d.renglones) {
        if (!x || typeof x !== 'object') throw mal('Los renglones recibidos no coinciden con los de la orden.');
        const i = Number(x.i);
        if (!Number.isInteger(i) || i < 0 || i >= orden.renglones.length || vistos.has(i)) throw mal('Los renglones recibidos no coinciden con los de la orden.');
        vistos.add(i);
        if (x.cantidad === '' || x.cantidad == null) continue;
        const cantidad = r2(x.cantidad);
        if (!(cantidad >= 0) || cantidad > LB.TOPE) throw invalido(`La cantidad recibida de ${orden.renglones[i].producto} no puede ser negativa.`);
        if (cantidad > 0) rs.push({ i, producto: orden.renglones[i].producto, unidad: orden.renglones[i].unidad, cantidad });
      }
      if (!rs.length) throw invalido('Cargá la cantidad recibida de al menos un renglón.');
      const clave = claveRemito(orden.tercero_id, remito);
      const repR = filasDe(await tx.get(col('recepciones').where('clave', '==', clave))).find((x) => LB.vale(x) && x.id !== id);
      if (repR) throw new HttpsError('already-exists', `El remito ${remito} de ${orden.proveedor} ya está cargado (recepción ${repR.id}, del ${repR.fecha} en ${repR.estacion}). Un remito no se carga dos veces.`, { existente: repR.id });
      const otras = filasDe(await tx.get(col('recepciones').where('oc_id', '==', ocId)));
      const dif = LB.diferenciaRecepcion(orden, otras, rs, id);
      if (dif.pideMotivo && motivoDif.length < LB.MOTIVO_MIN) throw invalido(`Lo recibido supera en más del 2 % lo que faltaba de la orden (${dif.filas.filter((f) => f.dif > 0.005).map((f) => `${f.producto}: ${f.dif} ${f.unidad} de más`).join('; ')}): escribí el motivo de la diferencia (al menos ${LB.MOTIVO_MIN} letras).`, { pedir: 'motivo_diferencia' });
      const ts = new Date().toISOString();
      const rec = { oc_id: ocId, oc_numero: orden.numero || '', tercero_id: orden.tercero_id, proveedor: orden.proveedor || '', fecha, hora, estacion, remito, clave, renglones: rs, recibio, ...(recibioId ? { recibio_id: recibioId } : {}), ...(motivoDif ? { motivo_diferencia: motivoDif } : {}), ...(observaciones ? { observaciones } : {}), ...(adj ? { adjuntos: [adj] } : {}), estado: 'Registrada', ...sello(a, ts) };
      tx.set(doc('recepciones', id), rec);
      const estadoOrden = LB.estadoOrden(orden, [...otras, { ...rec, id }]);
      if (estadoOrden !== orden.estado) tx.update(doc('ordenes_compra', ocId), { estado: estadoOrden, ...toque(a, ts) });
      marcar(tx, sT, a, ts);
      anotar(tx, a.uid, 'recepciones', id, 'Alta', `Remito ${remito} de ${orden.proveedor} · orden ${orden.numero || ocId} · ${fecha} ${hora} en ${estacion} · ${rs.map((x) => `${x.producto} ${x.cantidad} ${x.unidad}`).join('; ')} · recibió ${recibio}${motivoDif ? ` · diferencia: ${motivoDif}` : ''} · la orden queda «${estadoOrden}»`);
      return { id, estado_orden: estadoOrden };
    });
  });

  const anularRecepcion = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const id = idRef(d.id, 'la recepción'), motivo = motivoDe(d, 'Anular una recepción');
    return db.runTransaction(async (tx) => {
      const s = await tx.get(doc('recepciones', id));
      if (!s.exists || !LB.vale(s.data())) throw invalido('La recepción no existe o ya está anulada.');
      const r = { ...s.data(), id };
      if (r.comprobante_id) throw invalido(`Esta recepción ya tiene su comprobante cargado (${r.comprobante_id}): primero hay que anular ese comprobante.`);
      const sO = await tx.get(doc('ordenes_compra', r.oc_id));
      const otras = filasDe(await tx.get(col('recepciones').where('oc_id', '==', r.oc_id))).filter((x) => x.id !== id);
      const ts = new Date().toISOString();
      tx.update(doc('recepciones', id), { estado: 'Anulada', motivo_anulacion: motivo, anulado: ts, anulado_por: a.uid, ...toque(a, ts) });
      let estadoOrden = '';
      if (sO.exists && LB.vale(sO.data()) && ['Recibida en parte', 'Recibida'].includes(sO.data().estado)) {
        estadoOrden = LB.estadoOrden({ ...sO.data(), id: r.oc_id, estado: 'Emitida' }, otras);
        tx.update(doc('ordenes_compra', r.oc_id), { estado: estadoOrden, ...toque(a, ts) });
      }
      anotar(tx, a.uid, 'recepciones', id, 'Anulación', `Motivo: ${motivo} · remito ${r.remito} de ${r.proveedor || ''} · ${r.fecha} en ${r.estacion}${estadoOrden ? ` · la orden queda «${estadoOrden}»` : ''}`);
      return { id, estado: 'Anulada', estado_orden: estadoOrden };
    });
  });

  /* ================= PLANES DE PAGO ================= */
  const guardarPlan = onCall(async (req) => {
    const a = exigir(req, 'deuda', 'Tu perfil no carga planes de pago.');
    const d = req.data || {};
    const id = idNuevo(d.id, 'PLF');
    const x = d.datos && typeof d.datos === 'object' ? d.datos : {};
    const n = LB.normalizarPlan(x);
    if (n.error) throw invalido(n.error);
    const tipo = String(x.tipo || '');
    if (!LB.TIPOS_PLAN.includes(tipo)) throw invalido('Elegí el tipo de plan.');
    if (LB.esBanco(n.datos.nombre) || /pr[eé]stamo/i.test(n.datos.nombre)) throw invalido(`${LB.MENSAJE_BANCO}.`);
    const est = estacionesDe(x.estacion);
    if (!['estacion', 'grupo'].includes(est.tipo)) throw invalido('Elegí la estación del plan (o «Grupo» si es de todas).');
    const terceroId = x.acreedor_tipo === 'Proveedor' && x.tercero_id ? idRef(x.tercero_id, 'el proveedor') : '';
    const adj = adjuntoDe(d.adjunto);
    return db.runTransaction(async (tx) => {
      const ya = yaEsta(await tx.get(doc('planes_fin', id)), a);
      if (ya) return { id, cuotas: (ya.cuotas || []).length, repetido: true };
      const sP = terceroId ? await tx.get(doc('proveedores', terceroId)) : null;
      const P = sP && sP.exists && LB.vale(sP.data()) ? { ...sP.data(), id: terceroId } : null;
      const ac = LB.normalizarAcreedor(x, P);
      if (ac.error) throw invalido(ac.error);
      const ts = new Date().toISOString();
      const plan = { ...n.datos, tipo, ...ac.datos, estacion: est.tipo === 'grupo' ? 'Grupo' : NOMBRE[est.ids[0]], cuotas: LB.cuotasDePlan(n.datos), estado: 'Vigente', ...(adj ? { adjuntos: [adj] } : {}), ...sello(a, ts) };
      tx.set(doc('planes_fin', id), plan);
      anotar(tx, a.uid, 'planes_fin', id, 'Alta', `${plan.nombre} · ${tipo} · acreedor ${plan.acreedor} · capital ${plata(plan.capital)}${plan.interes_total ? ` + intereses ${plata(plan.interes_total)}` : ''} · ${plan.cuotas.length} cuotas de ${plata(plan.cuotas[0].importe)} desde ${plan.primer_vencimiento} · ${plan.estacion}`);
      return { id, cuotas: plan.cuotas.length, acreedor: plan.acreedor };
    });
  });

  /* ================= LO B (EN NEGRO) ================= */
  const guardarGastoB = onCall(async (req) => {
    const a = exigirB(req);
    const d = req.data || {};
    const id = idNuevo(d.id, 'GB');
    const x = d.datos && typeof d.datos === 'object' ? d.datos : {};
    const n = LB.normalizarGastoB(x, { hoy: hoyLocal() });
    if (n.error) throw invalido(n.error);
    const est = LB.normalizarEstacion(x, n.datos.total);
    if (est.error) throw invalido(est.error);
    const adj = adjuntoDe(d.adjunto, CARPETA_B);
    return db.runTransaction(async (tx) => {
      const ya = yaEsta(await tx.get(doc('gastos_b', id)), a);
      if (ya) return { id, repetido: true };
      const rep = LB.repetidoB(filasDe(await tx.get(col('gastos_b').where('fecha', '==', n.datos.fecha))), n.datos, id);
      if (rep && d.confirma_repetido !== true) throw invalido(`Ya hay un comprobante B del ${rep.fecha} a ${rep.persona} por ${plata(rep.total)} (${rep.id}). Si es otro pago distinto, confirmalo.`, { pedir: 'confirma_repetido', existente: rep.id });
      const ts = new Date().toISOString();
      tx.set(doc('gastos_b', id), { ...n.datos, ...estDoc(est), estado: 'Registrado', ...(adj ? { adjuntos: [adj] } : {}), movimientos: [{ fecha: ts, usuario: a.uid, accion: 'Alta' }], ...sello(a, ts) });
      return { id, estado: 'Registrado' };
    });
  });
  const anularGastoB = onCall(async (req) => {
    const a = exigirB(req);
    const d = req.data || {};
    const id = idRef(d.id, 'el comprobante B'), motivo = motivoDe(d, 'Anular un comprobante B');
    return db.runTransaction(async (tx) => {
      const s = await tx.get(doc('gastos_b', id));
      if (!s.exists || !LB.vale(s.data())) throw invalido('El comprobante B no existe o ya está anulado.');
      const ts = new Date().toISOString();
      tx.update(doc('gastos_b', id), { estado: 'Anulado', motivo_anulacion: motivo, anulado: ts, anulado_por: a.uid, movimientos: [...(Array.isArray(s.data().movimientos) ? s.data().movimientos : []), { fecha: ts, usuario: a.uid, accion: 'Anulación', detalle: motivo }].slice(-30), ...toque(a, ts) });
      return { id, estado: 'Anulado' };
    });
  });

  /* ================= RETOQUES QUE NO CAMBIAN IMPORTES ================= */
  const RETOCABLES = { facturas: ['vence', 'observaciones'], egresos: ['vence', 'observaciones'], pagos_prov: ['observaciones'], cobros: ['observaciones'], ordenes_compra: ['observaciones'], recepciones: ['observaciones'], gastos_b: ['observaciones'] };
  /** Vencimiento, observaciones y adjuntos: lo único que se cambia de un registro del libro una vez guardado. */
  const completarRegistro = onCall(async (req) => {
    const d = req.data || {};
    const c = String(d.col || '');
    if (!RETOCABLES[c]) throw mal('Ese registro no se completa por acá.');
    const a = c === 'gastos_b' ? exigirB(req) : exigirPagos(req);
    const id = idRef(d.id, 'el registro');
    const adj = adjuntoDe(d.adjunto, c === 'gastos_b' ? CARPETA_B : 'adjuntos');
    return db.runTransaction(async (tx) => {
      const s = await tx.get(doc(c, id));
      if (!s.exists || !LB.vale(s.data())) throw invalido('El registro no existe o está anulado.');
      const r = s.data(); const cambios = {}; const dice = [];
      if (RETOCABLES[c].includes('vence') && 'vence' in d) {
        const v = String(d.vence || '');
        if (v && (!LB.esFecha(v) || v < String(r.fecha || '').slice(0, 10))) throw invalido('El vencimiento no puede ser anterior a la fecha del registro.');
        if (v !== String(r.vence || '')) { cambios.vence = v; dice.push(`vencimiento: ${r.vence || '—'} → ${v || '—'}`); }
      }
      if ('observaciones' in d) { const o = txt(d.observaciones, 300); if (o !== String(r.observaciones || '')) { cambios.observaciones = o; dice.push(`observaciones: ${o || '—'}`); } }
      if (adj) { cambios.adjuntos = [...(Array.isArray(r.adjuntos) ? r.adjuntos : []), adj].slice(-20); dice.push(`adjunto: ${adj.nombre}`); }
      if (!dice.length) return { id, cambios: 0 };
      const ts = new Date().toISOString();
      if (c === 'gastos_b') cambios.movimientos = [...(Array.isArray(r.movimientos) ? r.movimientos : []), { fecha: ts, usuario: a.uid, accion: 'Modificación', detalle: dice.join(' · ').slice(0, 300) }].slice(-30);
      tx.update(doc(c, id), { ...cambios, ...toque(a, ts) });
      if (c !== 'gastos_b') anotar(tx, a.uid, c, id, 'Modificación', dice.join(' · '));
      return { id, cambios: dice.length };
    });
  });

  /** Estación o reparto de un registro cargado a «Grupo», a una sociedad o sin estación (lista «Sin repartir»). */
  const imputarRegistro = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const c = String(d.col || '');
    if (!['egresos', 'facturas', 'ordenes_compra'].includes(c)) throw mal('Ese registro no se reparte por acá.');
    const id = idRef(d.id, 'el registro');
    return db.runTransaction(async (tx) => {
      const s = await tx.get(doc(c, id));
      if (!s.exists || !LB.vale(s.data())) throw invalido('El registro no existe o está anulado.');
      const r = s.data();
      // solo lo que quedó a «Grupo», a una sociedad o sin estación: la estación de un registro que ya la tiene no se cambia
      if (!sinRepartir(r)) throw invalido(`Este registro ya tiene su estación (${r.estacion}): no se cambia. Si quedó mal, se anula y se carga de nuevo.`);
      const est = LB.normalizarEstacion(d, N(r[CAMPO_IMPORTE[c]]));
      if (est.error) throw invalido(est.error);
      if (c === 'facturas' && r.tipo === 'Emitida' && est.imputacion) throw invalido('Un comprobante emitido es de una sola estación.');
      const ts = new Date().toISOString();
      tx.update(doc(c, id), { estacion: est.estacion, imputacion: est.imputacion || FieldValue.delete(), imputacion_modo: est.imputacion ? est.imputacion_modo : FieldValue.delete(), ...(c === 'ordenes_compra' ? { destinos: alcanceDe(est).ids } : {}), ...(c === 'facturas' ? { sociedad: r.tipo === 'Emitida' ? r.sociedad || LB.sociedadDe(est) : LB.sociedadDe(est) } : {}), ...toque(a, ts) });
      anotar(tx, a.uid, c, id, 'Modificación', `estación: ${r.estacion || '—'} → ${est.estacion}`);
      return { id, estacion: est.estacion };
    });
  });

  /** Vincula con el maestro un gasto, una orden de compra o un comprobante cargado antes de que el proveedor o el cliente fuera obligatorio. */
  const VINCULO = { egresos: ['beneficiario', () => 'proveedores'], ordenes_compra: ['proveedor', () => 'proveedores'], facturas: ['tercero', (r) => (r.tipo === 'Emitida' ? 'clientes' : 'proveedores')] };
  const vincularTercero = onCall(async (req) => {
    const a = exigirPagos(req);
    const d = req.data || {};
    const c = String(d.col || '');
    if (!VINCULO[c]) throw mal('Ese registro no se vincula por acá.');
    const id = idRef(d.id, 'el registro'), terceroId = idRef(d.tercero_id, 'la ficha del maestro');
    return db.runTransaction(async (tx) => {
      const s = await tx.get(doc(c, id));
      if (!s.exists) throw invalido('El registro no existe.');
      const r = s.data();
      // el vínculo se pone una vez: cambiarlo pasaría la deuda de un proveedor o de un cliente a otro
      if (r.tercero_id && r.tercero_id !== terceroId) throw invalido('Este registro ya está vinculado con el maestro: el vínculo no se cambia. Si quedó mal, se anula y se carga de nuevo.');
      if (c === 'facturas' && r.clave && r.tipo === 'Emitida') throw invalido('Este comprobante ya tiene su emisor y su cliente: no se cambia.');
      const [campo, maestro] = VINCULO[c];
      const sF = await tx.get(doc(maestro(r), terceroId));
      if (!sF.exists || !LB.vale(sF.data())) throw invalido('Esa ficha no está en el maestro.');
      const F = sF.data(), ts = new Date().toISOString();
      // un comprobante recibido con clave ya tiene el CUIT de su emisor: solo se vincula con la ficha de ese mismo CUIT
      if (c === 'facturas' && r.clave && TE.soloDig(F.cuit_n || F.cuit) !== TE.soloDig(r.cuit)) throw invalido(`Este comprobante ya tiene su emisor (CUIT ${r.cuit || 'sin dato'}): solo se vincula con la ficha que tiene ese mismo CUIT.`);
      const nombre = txt(F.razon_social || F.nombre, 140);
      // el texto que tenía el registro no se reescribe con el nombre del maestro: solo queda el código de la ficha
      tx.update(doc(c, id), { tercero_id: terceroId, ...toque(a, ts) });
      anotar(tx, a.uid, c, id, 'Vínculo con el maestro', `${terceroId} · ${nombre} · el texto «${r[campo] || ''}» no se cambió`);
      return { id, tercero_id: terceroId, nombre };
    });
  });

  // util: las piezas comunes que usan también Administración, Órdenes de Trabajo y Flota (functions/operativo.js)
  const util = { col, doc, txt, filasDe, anotar, exigir, invalido, mal, idNuevo, idRef, adjuntoDe, sello, toque, yaEsta, motivoDe, estDoc, codigo };
  return { util, prepararGasto, escribirGasto, guardarGasto, anularGasto, pagarGasto, guardarNota, anularComprobante, registrarPago, anularPago, aplicarAnticipo, guardarEmitido, ordenCompra, personalRecepcion, guardarRecepcion, anularRecepcion, guardarPlan, guardarGastoB, anularGastoB, completarRegistro, imputarRegistro, vincularTercero };
}
