/**
 * Recibos de haberes en el servidor (reingeniería, fase 8).
 *
 * Son la única vía de escritura de recibos, haberes_periodos y haberes_totales. Las reglas de cada dato están en
 * lib/haberes.js. Cada cambio de un recibo vuelve a calcular, en la misma transacción, los totales del período por estación
 * (haberes_totales/<período>_<estación>): netos, descuentos, contribuciones y cargas sociales, sin nombres. Esos totales
 * los ve quien ve Gastos; el detalle (los recibos) lo ven solo Contador, Recursos Humanos, Gerencia y Administrador.
 *
 *  guardarRecibo   alta · modificar (importes y observaciones; conserva el archivo) · reemplazar (otro archivo: el anterior
 *                  queda como versión, con fecha y autor) · anular (con motivo: la fila vuelve a «Falta»)
 *  periodoHaberes  cerrar (sin faltantes) · reabrir (Gerencia o Administrador, con motivo) · aviso (día del mes del aviso)
 */
import * as H from './lib/haberes.js';
import * as LB from './lib/libro.js';
import { IDS, NOMBRE, validarImputacion, leyenda } from './lib/estaciones.js';

export function crearHaberes({ db, onCall, HttpsError, FieldValue, hoyLocal, libro }) {
  const { col, doc, txt, filasDe, anotar, exigir, invalido, mal, idRef, adjuntoDe, sello, toque, motivoDe } = libro.util;
  const exigirHab = (req) => exigir(req, 'haberes', 'Tu perfil no carga recibos de haberes.');
  const plata = LB.plata;
  const ACCION = (d, lista) => { const x = String(d.accion || ''); if (!lista.includes(x)) throw mal('No se entiende qué hay que hacer.'); return x; };
  const datosDe = (d) => (d.datos && typeof d.datos === 'object' && !Array.isArray(d.datos) ? d.datos : {});
  const periodoDe = (v) => { const p = String(v || ''); if (!H.esPeriodo(p)) throw mal('Falta el período (mes y año).'); return p; };
  const AJUSTES = 'ajustes'; // haberes_periodos/ajustes: día del mes desde el que se avisa si faltan recibos

  const cerrado = async (tx, periodo) => {
    const s = await tx.get(doc('haberes_periodos', periodo));
    return s.exists && s.data().estado === 'Cerrado' ? s.data() : null;
  };
  const exigirAbierto = async (tx, periodo) => {
    if (await cerrado(tx, periodo)) throw invalido(`El período ${H.periodoTexto(periodo)} está cerrado: no admite cambios hasta que Gerencia o el Administrador lo reabran.`);
  };
  /** Vuelve a escribir los totales del período por estación, con la lista de recibos ya actualizada. */
  const escribirTotales = (tx, a, ts, periodo, recibos) => {
    const t = H.totalesPeriodo(recibos, periodo);
    [...IDS, 'sin'].forEach((id) => {
      if (id === 'sin' && !t.sin) return;
      const x = t[id] || { periodo, estacion_id: id, estacion: NOMBRE[id], netos: 0, descuentos: 0, contribuciones: 0, cargas_sociales: 0, bruto: 0, costo: 0, recibos: 0 };
      tx.set(doc('haberes_totales', `${periodo.replace('-', '')}_${id}`), { ...x, calculado: ts, calculado_por: a.uid });
    });
    return t;
  };
  const recibosDelPeriodo = async (tx, periodo) => filasDe(await tx.get(col('recibos').where('periodo', '==', periodo)));
  /** Recibo mensual anterior de la persona, para avisar si el neto cambia más de un 30 % (no bloquea). */
  const avisoDe = async (tx, legajoId, periodo, tipo, neto) => (tipo === 'Mensual' ? H.variacion(neto, H.anteriorDe(filasDe(await tx.get(col('recibos').where('legajo_id', '==', legajoId))), legajoId, periodo)) : null);
  const legajoDe = async (tx, id) => {
    const s = await tx.get(doc('legajos', idRef(id, 'la persona (el legajo)')));
    if (!s.exists || H.anulado(s.data())) throw invalido('Elegí la persona de la lista de legajos.');
    return { ...s.data(), id: s.id };
  };
  /** Estación del recibo: la del legajo, o el reparto manual que se cargue (por ejemplo, un cambio de estación a mitad de mes). */
  const estacionDe = (l, x, neto) => {
    if (x.imputacion && typeof x.imputacion === 'object' && Object.keys(x.imputacion).length) {
      const err = validarImputacion(x.imputacion, neto);
      if (err) throw invalido(err);
      const imp = Object.fromEntries(IDS.filter((k) => x.imputacion[k]).map((k) => [k, { p: Number(x.imputacion[k].p), m: Number(x.imputacion[k].m) }]));
      return { estacion: leyenda(imp), imputacion: imp, imputacion_modo: 'manual' };
    }
    return H.imputacionDe(l, neto);
  };
  const nombreUsuario = async (uid) => { try { const u = await db.doc(`usuarios/${uid}`).get(); return txt(u.get('nombre') || u.get('usuario') || '', 80); } catch (e) { return ''; } };
  const sinImputacion = { estacion_id: null, imputacion: null, imputacion_modo: null };
  const limpiar = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));

  const guardarRecibo = onCall(async (req) => {
    const a = exigirHab(req);
    const d = req.data || {};
    const accion = ACCION(d, ['alta', 'modificar', 'reemplazar', 'anular']);
    const hoy = hoyLocal();
    const autor = await nombreUsuario(a.uid);

    if (accion === 'alta') {
      const x = datosDe(d);
      const periodo = periodoDe(x.periodo);
      const legajoId = idRef(x.legajo_id, 'la persona (el legajo)');
      const id = H.codigoRecibo(legajoId, periodo, String(x.tipo || ''));
      if (!id) throw invalido('Elegí el tipo de liquidación.');
      const adj = adjuntoDe(d.adjunto, 'recibos');
      return db.runTransaction(async (tx) => {
        const l = await legajoDe(tx, legajoId);
        const n = H.normalizarRecibo(x, { legajo: l, hoy, conAdjunto: !!adj });
        if (n.error) throw invalido(n.error);
        await exigirAbierto(tx, periodo);
        const ref = doc('recibos', id);
        const s = await tx.get(ref);
        const previo = s.exists ? { ...s.data(), id } : null;
        if (previo && H.vale(previo)) {
          if (previo.creado_por === a.uid && previo.adjunto && previo.adjunto.url === adj.url) return { id, repetido: true };
          throw new HttpsError('already-exists', `${H.nombreDe(l)} ya tiene el recibo ${n.datos.tipo} de ${H.periodoTexto(periodo)} (neto ${plata(previo.neto)}). Un recibo no se carga dos veces: si querés cambiar el archivo, usá «Reemplazar».`, { existente: id });
        }
        const ts = new Date().toISOString();
        const est = estacionDe(l, x, n.datos.neto);
        const recibos = (await recibosDelPeriodo(tx, periodo)).filter((r) => r.id !== id);
        const aviso = await avisoDe(tx, l.id, periodo, n.datos.tipo, n.datos.neto);
        const nuevo = limpiar({
          ...n.datos, legajo_id: l.id, legajo: H.nombreDe(l), cuil: txt(l.cuil, 20), ...sinImputacion, ...est,
          adjunto: adj, versiones: [], estado: 'Cargado',
          // si el código ya existía anulado, se conserva lo anulado como antecedente
          anulaciones: previo ? [...(previo.anulaciones || []), { fecha: previo.anulado_el || ts, autor: previo.anulado_por || '', motivo: previo.motivo_anulacion || '', neto: previo.neto, adjunto: previo.adjunto || null }].slice(-10) : [],
        });
        tx.set(ref, { ...nuevo, ...sello(a, ts), creado_por_nombre: autor });
        escribirTotales(tx, a, ts, periodo, [...recibos, { ...nuevo, id }]);
        anotar(tx, a.uid, 'recibos', id, 'Alta', `Recibo ${n.datos.tipo} · ${H.periodoTexto(periodo)} · ${H.nombreDe(l)} · neto ${plata(n.datos.neto)} · ${est.estacion}`);
        return { id, aviso };
      });
    }

    const id = idRef(d.id, 'el recibo');
    return db.runTransaction(async (tx) => {
      const ref = doc('recibos', id);
      const s = await tx.get(ref);
      if (!s.exists || !H.vale(s.data())) throw invalido('El recibo no existe o está anulado.');
      const r = { ...s.data(), id };
      await exigirAbierto(tx, r.periodo);
      const ts = new Date().toISOString();
      const recibos = (await recibosDelPeriodo(tx, r.periodo)).filter((y) => y.id !== id);

      if (accion === 'anular') {
        const motivo = motivoDe(d, 'Quitar un recibo');
        tx.update(ref, { estado: 'Anulado', anulado_el: ts, anulado_por: a.uid, anulado_por_nombre: autor, motivo_anulacion: motivo, ...toque(a, ts) });
        escribirTotales(tx, a, ts, r.periodo, recibos);
        anotar(tx, a.uid, 'recibos', id, 'Anulación', `Recibo ${r.tipo} · ${H.periodoTexto(r.periodo)} · ${r.legajo} · neto ${plata(r.neto)} · motivo: ${motivo}`);
        return { id, anulado: true };
      }

      const x = datosDe(d);
      const l = await legajoDe(tx, r.legajo_id);
      // la persona, el período y el tipo no cambian: para eso se quita el recibo y se carga el correcto
      const n = H.normalizarRecibo({ ...x, periodo: r.periodo, tipo: r.tipo }, { legajo: l, hoy: r.periodo <= hoy.slice(0, 7) ? hoy : `${r.periodo}-01` });
      if (n.error) throw invalido(n.error);
      const est = estacionDe(l, x, n.datos.neto);
      const aviso = await avisoDe(tx, r.legajo_id, r.periodo, r.tipo, n.datos.neto);
      let cambio = { ...n.datos, ...sinImputacion, ...est };
      let detalle = `Recibo ${r.tipo} · ${H.periodoTexto(r.periodo)} · ${r.legajo} · neto ${plata(r.neto)} → ${plata(n.datos.neto)}`;
      if (accion === 'reemplazar') {
        const adj = adjuntoDe(d.adjunto, 'recibos');
        if (!adj) throw invalido('Adjuntá el recibo nuevo en PDF.');
        if (r.adjunto && adj.url === r.adjunto.url) throw invalido('Ese es el mismo archivo que ya tiene el recibo.');
        cambio = { ...cambio, adjunto: adj, versiones: [...(r.versiones || []), { adjunto: r.adjunto, fecha: ts, autor: a.uid, autor_nombre: autor, neto: r.neto }].slice(-20) };
        detalle += ` · archivo reemplazado (${(r.adjunto && r.adjunto.nombre) || 'anterior'} → ${adj.nombre}; el anterior se conserva como versión)`;
      }
      if (!n.datos.fecha_pago) cambio.fecha_pago = null;
      const quitar = Object.keys(cambio).filter((k) => cambio[k] === null);
      const escrito = limpiar(cambio);
      tx.update(ref, { ...escrito, ...Object.fromEntries(quitar.map((k) => [k, FieldValue.delete()])), ...toque(a, ts) });
      const actualizado = { ...r, ...escrito };
      quitar.forEach((k) => delete actualizado[k]);
      escribirTotales(tx, a, ts, r.periodo, [...recibos, actualizado]);
      anotar(tx, a.uid, 'recibos', id, accion === 'reemplazar' ? 'Reemplazo' : 'Modificación', detalle);
      return { id, aviso };
    });
  });

  const periodoHaberes = onCall(async (req) => {
    const a = exigirHab(req);
    const d = req.data || {};
    const accion = ACCION(d, ['cerrar', 'reabrir', 'aviso']);
    const autor = await nombreUsuario(a.uid);
    if (accion === 'aviso') {
      if (!['admin', 'gerencia', 'rrhh'].includes(a.token.role)) throw new HttpsError('permission-denied', 'El día del aviso lo cambian Recursos Humanos, Gerencia o el Administrador.');
      const dia = Number(d.dia);
      if (!Number.isInteger(dia) || dia < 1 || dia > 28) throw invalido('El día del aviso va del 1 al 28.');
      const ts = new Date().toISOString();
      await db.runTransaction(async (tx) => {
        tx.set(doc('haberes_periodos', AJUSTES), { dia_aviso: dia, ...toque(a, ts) }, { merge: true });
        anotar(tx, a.uid, 'haberes_periodos', AJUSTES, 'Modificación', `Aviso de recibos faltantes desde el día ${dia} de cada mes`);
      });
      return { dia };
    }
    const periodo = periodoDe(d.periodo);
    if (periodo > hoyLocal().slice(0, 7)) throw invalido('No se cierra un período que todavía no llegó.');
    return db.runTransaction(async (tx) => {
      const ref = doc('haberes_periodos', periodo);
      const s = await tx.get(ref);
      const actual = s.exists ? s.data() : {};
      const ts = new Date().toISOString();
      if (accion === 'cerrar') {
        if (actual.estado === 'Cerrado') throw invalido(`El período ${H.periodoTexto(periodo)} ya está cerrado.`);
        const legajos = filasDe(await tx.get(col('legajos')));
        const recibos = await recibosDelPeriodo(tx, periodo);
        const f = H.faltantes(legajos, recibos, periodo);
        if (f.length) throw invalido(`No se puede cerrar ${H.periodoTexto(periodo)}: ${f.length === 1 ? 'falta el recibo de' : `faltan ${f.length} recibos:`} ${f.slice(0, 5).map(H.nombreDe).join(', ')}${f.length > 5 ? '…' : ''}.`);
        const cant = recibos.filter(H.vale).length;
        tx.set(ref, { periodo, estado: 'Cerrado', cerrado_el: ts, cerrado_por: a.uid, cerrado_por_nombre: autor, recibos: cant, historial: [...(actual.historial || []), { accion: 'Cierre', fecha: ts, autor: a.uid, autor_nombre: autor }].slice(-30), ...toque(a, ts) }, { merge: true });
        anotar(tx, a.uid, 'haberes_periodos', periodo, 'Cierre', `Período de haberes ${H.periodoTexto(periodo)} cerrado con ${cant} recibo${cant === 1 ? '' : 's'}`);
        return { periodo, estado: 'Cerrado' };
      }
      // reabrir
      if (!['admin', 'gerencia'].includes(a.token.role)) throw new HttpsError('permission-denied', 'Un período cerrado lo reabren solo Gerencia o el Administrador.');
      if (actual.estado !== 'Cerrado') throw invalido(`El período ${H.periodoTexto(periodo)} no está cerrado.`);
      const motivo = motivoDe(d, 'Reabrir un período');
      tx.set(ref, { estado: 'Abierto', reabierto_el: ts, reabierto_por: a.uid, motivo_reapertura: motivo, historial: [...(actual.historial || []), { accion: 'Reapertura', fecha: ts, autor: a.uid, autor_nombre: autor, motivo }].slice(-30), ...toque(a, ts) }, { merge: true });
      anotar(tx, a.uid, 'haberes_periodos', periodo, 'Reapertura', `Período de haberes ${H.periodoTexto(periodo)} reabierto · motivo: ${motivo}`);
      return { periodo, estado: 'Abierto' };
    });
  });

  return { guardarRecibo, periodoHaberes };
}
