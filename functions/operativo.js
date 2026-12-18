/**
 * Administración, Órdenes de Trabajo y Flota y Vehículos en el servidor (reingeniería, fase 7).
 *
 * Son la única vía de escritura de seguros, habilitaciones, ordenes_trabajo y flota, y de la revisión de los vencimientos
 * cargados a mano. Las reglas de cada dato están en lib/operativo.js; los gastos que nacen acá (cuotas de póliza, costo de
 * una orden terminada, VTV y trámites de un vehículo) se escriben con las mismas piezas que el libro (functions/libro.js),
 * dentro de la misma transacción: el gasto y su origen se guardan juntos o no se guarda ninguno.
 *
 *  guardarPoliza        alta · modificar · renovar · anular desde una fecha        (Administración)
 *  guardarHabilitacion  alta · modificar · anular                                    (Administración)
 *  revisarVencimiento   vincula a su origen o explica un vencimiento cargado a mano  (Administración)
 *  guardarOrden         alta · modificar · estado · finalizar · cerrar · reabrir     (Operaciones)
 *  guardarVehiculo      alta · modificar · asignar · estado · baja · vtv · tramite · anular_item (Operaciones)
 *  convertirMantenimientos  pasa los mantenimientos de la solapa vieja a órdenes finalizadas (Administrador)
 */
import * as O from './lib/operativo.js';
import * as LB from './lib/libro.js';
import * as TE from './lib/terceros.js';
import { NOMBRE } from './lib/estaciones.js';

export function crearOperativo({ db, onCall, HttpsError, FieldValue, hoyLocal, libro }) {
  const { col, doc, txt, filasDe, anotar, exigir, invalido, mal, idNuevo, idRef, adjuntoDe, sello, toque, yaEsta, motivoDe, estDoc } = libro.util;
  const { prepararGasto, escribirGasto } = libro;
  const exigirAdm = (req) => exigir(req, 'adm', 'Tu perfil no carga seguros, habilitaciones ni documentos de Administración.');
  const exigirOpe = (req) => exigir(req, 'ope', 'Tu perfil no carga órdenes de trabajo ni vehículos.');
  const plata = LB.plata;
  const r2 = LB.r2;
  const N = LB.N;
  const ACCIONES = (d, lista) => { const x = String(d.accion || ''); if (!lista.includes(x)) throw mal('No se entiende qué hay que hacer.'); return x; };
  const datosDe = (d) => (d.datos && typeof d.datos === 'object' && !Array.isArray(d.datos) ? d.datos : {});
  const proveedor = async (tx, id, que) => {
    const s = await tx.get(doc('proveedores', idRef(id, que)));
    if (!s.exists || !LB.vale(s.data())) throw invalido(`Elegí ${que} del maestro de proveedores (si no está, dalo de alta en Proveedores).`);
    if (!TE.activo(s.data())) throw invalido(`${s.data().razon_social} está inactivo en Proveedores: reactivalo para usarlo.`);
    return { ...s.data(), id: s.id };
  };
  const nombreUsuario = async (uid) => { try { const u = await db.doc(`usuarios/${uid}`).get(); return txt(u.get('nombre') || u.get('usuario') || '', 80); } catch (e) { return ''; } };

  /* ================= SEGUROS ================= */
  const cubreTexto = (p, vehiculos) => (p.bien === 'Vehículo' ? p.vehiculos.map((id) => (vehiculos.find((v) => v.id === id) || {}).dominio || id).join(', ') : p.bien === 'Estación' ? p.estaciones.map((id) => NOMBRE[id]).join(', ') : 'Personal');
  /** Las cuotas de la póliza en Gastos: un gasto por cuota, rubro Seguros, origen «Póliza», pendiente de pago. */
  const escribirCuotas = (tx, a, ts, id, p, comp, vehiculos) => p.cuotas.map((c) => {
    const est = O.imputacionPoliza(p, vehiculos, c.vence, c.importe);
    if (est.error) throw invalido(est.error);
    const gid = libro.util.codigo('EGR');
    tx.set(doc('egresos', gid), {
      fecha: c.vence, vence: c.vence, rubro: 'Seguros', concepto: `Cuota ${c.n} de ${p.cuotas.length} · póliza ${p.poliza} · ${p.ramo}`.slice(0, 160), importe: c.importe,
      beneficiario: comp.razon_social, tercero_id: comp.id, ...estDoc(est), origen: 'Póliza', origen_id: id, sin_comprobante: true,
      motivo_sin_comprobante: 'La póliza es el respaldo de la cuota (adjunta en Administración › Seguros).', pagos: [], estado: 'Pendiente', ...sello(a, ts),
    });
    anotar(tx, a.uid, 'egresos', gid, 'Alta', `Seguros · cuota ${c.n} de ${p.cuotas.length} de la póliza ${p.poliza} · ${plata(c.importe)} · vence ${c.vence} · ${est.estacion} · ${comp.razon_social} · origen Póliza`);
    return { ...c, gasto_id: gid, estacion: est.estacion };
  });
  const leerVehiculos = async (tx, ids) => {
    const vs = (await Promise.all(ids.map((v) => tx.get(doc('flota', idRef(v, 'el vehículo')))))).map((s) => (s.exists ? { ...s.data(), id: s.id } : null));
    const falta = vs.findIndex((v) => !v || v.estado === 'Vendido o dado de baja' || LB.anulado(v));
    if (falta >= 0) throw invalido(`El vehículo ${ids[falta]} no está en la flota o está dado de baja.`);
    return vs;
  };

  const guardarPoliza = onCall(async (req) => {
    const a = exigirAdm(req);
    const d = req.data || {};
    const accion = ACCIONES(d, ['alta', 'modificar', 'renovar', 'anular']);
    if (accion === 'anular') return anularPoliza(a, d);
    const x = datosDe(d);
    const n = O.normalizarPoliza(x);
    if (n.error) throw invalido(n.error);
    const p = n.datos;
    if (p.bien === 'Personal') { if (!NOMBRE[x.estacion_id]) throw invalido('Elegí la estación a la que se imputa la póliza del personal.'); p.estacion_elegida = x.estacion_id; }
    const adj = adjuntoDe(d.adjunto);
    const id = accion === 'modificar' ? idRef(d.id, 'la póliza') : idNuevo(d.id, 'SEG');
    if (accion !== 'modificar' && !adj) throw invalido('Adjuntá la póliza (el PDF): es obligatoria.');
    const companiaId = idRef(x.compania_id, 'la compañía');
    const clave = O.clavePoliza(companiaId, p.poliza);
    return db.runTransaction(async (tx) => {
      const ref = doc('seguros', id);
      const s = await tx.get(ref);
      const previa = s.exists ? { ...s.data(), id } : null;
      if (accion !== 'modificar') { const ya = yaEsta(s, a); if (ya) return { id, repetido: true }; }
      else if (!previa || LB.anulado(previa)) throw invalido('La póliza no existe o está anulada.');
      const comp = await proveedor(tx, companiaId, 'la compañía');
      const mismas = filasDe(await tx.get(col('seguros').where('clave', '==', clave))).filter((y) => y.id !== id && !LB.anulado(y));
      if (mismas.length) throw new HttpsError('already-exists', `La póliza ${p.poliza} de ${comp.razon_social} ya está cargada (${mismas[0].id}). Una póliza no se carga dos veces: para el período siguiente, usá «Renovar».`);
      const vehiculos = p.bien === 'Vehículo' ? await leerVehiculos(tx, p.vehiculos) : [];
      const otras = p.bien === 'Vehículo' ? filasDe(await tx.get(col('seguros').where('ramo', '==', p.ramo))) : [];
      const choques = O.choquesPoliza({ ...p, id }, otras);
      if (choques.length) {
        const c = choques[0]; const dom = (vehiculos.find((v) => (c.vehiculos || []).includes(v.id)) || {}).dominio || '';
        throw invalido(`El vehículo ${dom} ya tiene la póliza ${c.poliza} del ramo ${p.ramo} vigente del ${c.desde.split('-').reverse().join('/')} al ${c.hasta.split('-').reverse().join('/')}: no puede tener dos el mismo día.`);
      }
      let anterior = null;
      if (accion === 'renovar') {
        const sA = await tx.get(doc('seguros', idRef(d.renueva_a, 'la póliza que se renueva')));
        anterior = sA.exists ? { ...sA.data(), id: sA.id } : null;
        if (!anterior || LB.anulado(anterior)) throw invalido('La póliza que se renueva no existe o está anulada.');
        if (anterior.renovada_por) throw invalido(`Esa póliza ya se renovó (${anterior.renovada_por}).`);
        if (p.desde !== anterior.hasta) throw invalido(`La renovación empieza el día que termina la anterior: el ${anterior.hasta.split('-').reverse().join('/')}.`);
      }
      // la que se modifica: sus cuotas en Gastos
      let cuotasViejas = [];
      if (previa) {
        cuotasViejas = filasDe(await tx.get(col('egresos').where('origen_id', '==', id))).filter((g) => g.origen === 'Póliza' && LB.vale(g));
        const pagadas = cuotasViejas.filter((g) => LB.pagadoGasto(g) > 0.005);
        const economico = ['poliza_n', 'ramo', 'bien', 'desde', 'hasta', 'prima', 'compania_id'].some((k) => String(k === 'compania_id' ? companiaId : p[k]) !== String(previa[k]))
          || JSON.stringify(p.vehiculos) !== JSON.stringify(previa.vehiculos || []) || JSON.stringify(p.estaciones) !== JSON.stringify(previa.estaciones || [])
          || JSON.stringify(p.cuotas.map((c) => [c.vence, c.importe])) !== JSON.stringify((previa.cuotas || []).map((c) => [c.vence, c.importe])) || (p.estacion_elegida || '') !== (previa.estacion_elegida || '');
        if (economico && pagadas.length) throw invalido(`La póliza tiene ${pagadas.length === 1 ? 'una cuota pagada' : `${pagadas.length} cuotas pagadas`}: su compañía, número, vigencia, prima, cuotas y lo que cubre ya no se cambian. Si quedó mal, se anula desde una fecha y se carga de nuevo.`);
        const ts = new Date().toISOString();
        if (!economico) {
          tx.update(ref, { detalle: p.detalle, responsable: p.responsable, ...(p.suma ? { suma: p.suma } : { suma: FieldValue.delete() }), ...(adj ? { adjuntos: [...(previa.adjuntos || []), adj].slice(-10) } : {}), ...toque(a, ts) });
          anotar(tx, a.uid, 'seguros', id, 'Modificación', `Póliza ${p.poliza}: detalle, responsable o suma asegurada${adj ? ` · adjunto ${adj.nombre}` : ''}`);
          return { id, cuotas: (previa.cuotas || []).length, cambio: 'datos' };
        }
        cuotasViejas.forEach((g) => { tx.update(doc('egresos', g.id), { estado: 'Anulado', motivo_anulacion: `Se modificó la póliza ${previa.poliza}: sus cuotas se volvieron a armar.`, anulado: ts, anulado_por: a.uid, ...toque(a, ts) }); anotar(tx, a.uid, 'egresos', g.id, 'Anulación', `Se modificó la póliza ${previa.poliza}: la cuota se reemplaza`); });
      }
      const ts = new Date().toISOString();
      const cuotas = escribirCuotas(tx, a, ts, id, p, comp, vehiculos);
      const est = O.imputacionPoliza(p, vehiculos, p.desde, p.prima);
      const docP = { ...p, cuotas, compania_id: companiaId, compania: comp.razon_social, clave, cubre: cubreTexto(p, vehiculos), dominios: vehiculos.map((v) => v.dominio), ...estDoc(est.error ? { estacion: '' } : est), estado: 'Vigente',
        ...(anterior ? { renueva_a: anterior.id } : {}) };
      if (previa) tx.update(ref, { ...docP, ...(adj ? { adjuntos: [...(previa.adjuntos || []), adj].slice(-10) } : {}), ...toque(a, ts) });
      else tx.set(ref, { ...docP, adjuntos: [adj], ...sello(a, ts) });
      if (anterior) { tx.update(doc('seguros', anterior.id), { renovada_por: id, ...toque(a, ts) }); anotar(tx, a.uid, 'seguros', anterior.id, 'Modificación', `Renovada por la póliza ${p.poliza} (${id}) desde el ${p.desde}`); }
      anotar(tx, a.uid, 'seguros', id, previa ? 'Modificación' : 'Alta', `Póliza ${p.poliza} · ${comp.razon_social} · ${p.ramo} · cubre ${docP.cubre} · del ${p.desde} al ${p.hasta} · prima ${plata(p.prima)} en ${cuotas.length} cuota${cuotas.length === 1 ? '' : 's'}${anterior ? ` · renueva ${anterior.poliza}` : ''}${previa ? ` · reemplaza ${cuotasViejas.length} cuotas` : ''}`);
      return { id, cuotas: cuotas.length, gastos: cuotas.map((c) => c.gasto_id) };
    });
  });

  /** Anular desde una fecha: las cuotas que vencen desde ese día quedan anuladas; las pagadas no se tocan (y no dejan anular antes). */
  const anularPoliza = (a, d) => {
    const id = idRef(d.id, 'la póliza');
    const motivo = motivoDe(d, 'Anular una póliza');
    const desde = String(d.desde || '');
    if (!O.esFecha(desde)) throw invalido('Falta la fecha desde la que se anula.');
    return db.runTransaction(async (tx) => {
      const s = await tx.get(doc('seguros', id));
      if (!s.exists || LB.anulado(s.data())) throw invalido('La póliza no existe o ya está anulada.');
      const p = { ...s.data(), id };
      if (desde > p.hasta) throw invalido('La fecha de anulación no puede ser posterior al fin de la vigencia.');
      const desdeReal = desde < p.desde ? p.desde : desde;
      const gastos = filasDe(await tx.get(col('egresos').where('origen_id', '==', id))).filter((g) => g.origen === 'Póliza' && LB.vale(g));
      const caen = gastos.filter((g) => String(g.vence || g.fecha) >= desdeReal);
      const pagada = caen.find((g) => LB.pagadoGasto(g) > 0.005);
      if (pagada) throw invalido(`La cuota que vence el ${String(pagada.vence || pagada.fecha).split('-').reverse().join('/')} ya tiene pagos por ${plata(LB.pagadoGasto(pagada))}: elegí una fecha posterior o anulá antes ese pago en Gastos.`);
      let anterior = null;
      if (p.renueva_a && desdeReal <= p.desde) { const sA = await tx.get(doc('seguros', p.renueva_a)); anterior = sA.exists && sA.data().renovada_por === id ? sA.id : null; }
      const ts = new Date().toISOString();
      caen.forEach((g) => { tx.update(doc('egresos', g.id), { estado: 'Anulado', motivo_anulacion: `Se anuló la póliza ${p.poliza} desde el ${desdeReal}: ${motivo}`.slice(0, 400), anulado: ts, anulado_por: a.uid, ...toque(a, ts) }); anotar(tx, a.uid, 'egresos', g.id, 'Anulación', `Cuota de la póliza ${p.poliza}, anulada desde el ${desdeReal}`); });
      const cuotas = (p.cuotas || []).map((c) => (caen.some((g) => g.id === c.gasto_id) ? { ...c, estado: 'Anulada' } : c));
      tx.update(doc('seguros', id), { estado: 'Anulada', anulada_desde: desdeReal, motivo_anulacion: motivo, anulado: ts, anulado_por: a.uid, cuotas, ...toque(a, ts) });
      if (anterior) tx.update(doc('seguros', anterior), { renovada_por: FieldValue.delete(), ...toque(a, ts) });
      anotar(tx, a.uid, 'seguros', id, 'Anulación', `Motivo: ${motivo} · póliza ${p.poliza} anulada desde el ${desdeReal} · ${caen.length} cuota${caen.length === 1 ? '' : 's'} anulada${caen.length === 1 ? '' : 's'} en Gastos (${plata(caen.reduce((x, g) => x + N(g.importe), 0))})`);
      return { id, estado: 'Anulada', desde: desdeReal, cuotas_anuladas: caen.length };
    });
  };

  /* ================= HABILITACIONES ================= */
  const guardarHabilitacion = onCall(async (req) => {
    const a = exigirAdm(req);
    const d = req.data || {};
    const accion = ACCIONES(d, ['alta', 'modificar', 'anular']);
    if (accion === 'anular') {
      const id = idRef(d.id, 'el permiso'); const motivo = motivoDe(d, 'Anular un permiso');
      return db.runTransaction(async (tx) => {
        const s = await tx.get(doc('habilitaciones', id));
        if (!s.exists || LB.anulado(s.data())) throw invalido('El permiso no existe o ya está anulado.');
        const ts = new Date().toISOString();
        tx.update(doc('habilitaciones', id), { estado: 'Anulada', motivo_anulacion: motivo, anulado: ts, anulado_por: a.uid, ...toque(a, ts) });
        anotar(tx, a.uid, 'habilitaciones', id, 'Anulación', `Motivo: ${motivo} · ${s.data().tipo} · ${NOMBRE[s.data().estacion] || ''}`);
        return { id, estado: 'Anulada' };
      });
    }
    const n = O.normalizarHabilitacion(datosDe(d));
    if (n.error) throw invalido(n.error);
    const h = n.datos;
    const adj = adjuntoDe(d.adjunto);
    const id = accion === 'alta' ? idNuevo(d.id, 'HAB') : idRef(d.id, 'el permiso');
    if (accion === 'alta' && !adj) throw invalido('Adjuntá el permiso (PDF o foto): es obligatorio.');
    return db.runTransaction(async (tx) => {
      const ref = doc('habilitaciones', id);
      const s = await tx.get(ref);
      if (accion === 'alta') { const ya = yaEsta(s, a); if (ya) return { id, repetido: true }; } else if (!s.exists || LB.anulado(s.data())) throw invalido('El permiso no existe o está anulado.');
      if (h.tramite_id) { const sT = await tx.get(doc('tramites', idRef(h.tramite_id, 'el trámite'))); if (!sT.exists || LB.anulado(sT.data())) throw invalido('El trámite de la renovación no existe.'); h.tramite = txt(sT.data().titulo, 160); }
      const ts = new Date().toISOString();
      const resumen = `${h.tipo} · ${NOMBRE[h.estacion]} · ${h.organismo}${h.numero ? ` · ${h.numero}` : ''} · otorgada ${h.otorgada} · ${h.sin_vencimiento ? `sin vencimiento (${h.motivo_sin_vencimiento})` : `vence ${h.vence}`}${h.en_renovacion ? ` · en renovación (${h.tramite_id})` : ''}`;
      if (accion === 'alta') tx.set(ref, { ...h, estado: 'Vigente', adjuntos: [adj], ...sello(a, ts) });
      else {
        const prev = s.data();
        tx.update(ref, { ...h, ...(h.sin_vencimiento ? { vence: FieldValue.delete() } : { sin_vencimiento: FieldValue.delete(), motivo_sin_vencimiento: FieldValue.delete() }), ...(h.en_renovacion ? {} : { tramite_id: FieldValue.delete(), tramite: FieldValue.delete() }), ...(adj ? { adjuntos: [...(prev.adjuntos || []), adj].slice(-10) } : {}), ...toque(a, ts) });
      }
      anotar(tx, a.uid, 'habilitaciones', id, accion === 'alta' ? 'Alta' : 'Modificación', resumen);
      return { id };
    });
  });

  /* ================= VENCIMIENTOS CARGADOS A MANO ================= */
  const ORIGENES_VINCULO = ['contratos', 'seguros', 'habilitaciones', 'tramites', 'societaria'];
  const revisarVencimiento = onCall(async (req) => {
    const a = exigirAdm(req);
    const d = req.data || {};
    const id = idRef(d.id, 'el vencimiento');
    const vinculo = d.vinculo && typeof d.vinculo === 'object' ? { col: String(d.vinculo.col || ''), id: d.vinculo.id ? idRef(d.vinculo.id, 'el registro de origen') : '' } : null;
    const explicacion = txt(d.explicacion, 400);
    if (vinculo && !ORIGENES_VINCULO.includes(vinculo.col)) throw mal('Ese origen no existe.');
    if (!vinculo && explicacion.length < O.MOTIVO_MIN) throw invalido('Vinculalo con su origen o escribí la explicación (al menos 10 letras).');
    return db.runTransaction(async (tx) => {
      const s = await tx.get(doc('vencimientos', id));
      if (!s.exists) throw invalido('El vencimiento no existe.');
      let origen = null;
      if (vinculo) { const sO = await tx.get(doc(vinculo.col, vinculo.id)); if (!sO.exists) throw invalido('El registro de origen no existe.'); origen = sO.data(); }
      const ts = new Date().toISOString();
      tx.update(doc('vencimientos', id), { ...(vinculo ? { vinculo, explicacion: FieldValue.delete() } : { explicacion, vinculo: FieldValue.delete() }), revisado: ts, revisado_por: a.uid, ...toque(a, ts) });
      anotar(tx, a.uid, 'vencimientos', id, 'Revisión', vinculo ? `Vinculado con ${vinculo.col} ${vinculo.id} (${txt(origen.objeto || origen.poliza || origen.tipo || origen.titulo || origen.descripcion || '', 80)})` : `Explicado: ${explicacion}`);
      return { id };
    });
  });

  /* ================= ÓRDENES DE TRABAJO ================= */
  const CONTADOR_OT = db.doc('sistema/ordenes_trabajo');
  const leerOrden = async (tx, id) => { const s = await tx.get(doc('ordenes_trabajo', id)); if (!s.exists) throw invalido('La orden no existe.'); return { ...s.data(), id }; };
  const leerVehiculo = async (tx, id) => { const s = await tx.get(doc('flota', idRef(id, 'el vehículo'))); if (!s.exists || LB.anulado(s.data())) throw invalido('El vehículo no está en la flota.'); return { ...s.data(), id: s.id }; };
  const paso = (o, estado, a, ts, motivo) => [...(Array.isArray(o.estados) ? o.estados : []), { estado, fecha: ts, usuario: a.uid, ...(motivo ? { motivo } : {}) }].slice(-40);

  const guardarOrden = onCall(async (req) => {
    const a = exigirOpe(req);
    const d = req.data || {};
    const accion = ACCIONES(d, ['alta', 'modificar', 'estado', 'finalizar', 'cerrar', 'reabrir']);
    const hoy = hoyLocal();
    if (accion === 'alta' || accion === 'modificar') {
      const x = datosDe(d);
      const adj = adjuntoDe(d.adjunto);
      const id = accion === 'alta' ? idNuevo(d.id, 'OT') : idRef(d.id, 'la orden');
      const quien = accion === 'alta' ? await nombreUsuario(a.uid) : '';
      return db.runTransaction(async (tx) => {
        const ref = doc('ordenes_trabajo', id);
        const s = await tx.get(ref);
        let prev = null;
        if (accion === 'alta') { const ya = yaEsta(s, a); if (ya) return { id, numero: ya.numero, repetido: true }; } else {
          prev = s.exists ? { ...s.data(), id } : null;
          if (!prev) throw invalido('La orden no existe.');
          if (!O.abierta({ estado: O.estadoOT(prev) })) throw invalido(`La orden está «${O.estadoOT(prev)}»: no se modifica${O.terminada(prev) ? ' (para corregirla, reabrila con el motivo)' : ''}.`);
        }
        const veh = x.objeto === 'Vehículo' ? await leerVehiculo(tx, x.vehiculo_id) : null;
        const n = O.normalizarOrden(x, { vehiculo: veh && prev && prev.vehiculo_id === veh.id ? { ...veh, km: Math.min(N(veh.km), N(prev.km)) } : veh, hoy });
        if (n.error) throw invalido(n.error);
        const o = n.datos;
        if (x.proveedor_id) { const P = await proveedor(tx, x.proveedor_id, 'el proveedor o taller'); o.proveedor_id = P.id; o.proveedor = txt(P.razon_social, 140); }
        if (o.habilitacion_id) { const sH = await tx.get(doc('habilitaciones', idRef(o.habilitacion_id, 'el permiso'))); if (!sH.exists) throw invalido('El permiso vinculado no existe.'); o.habilitacion = `${sH.data().tipo} · ${NOMBRE[sH.data().estacion] || ''}`; }
        let numero = prev ? prev.numero : '';
        let sC = null;
        if (!prev) sC = await tx.get(CONTADOR_OT);
        const ts = new Date().toISOString();
        if (!prev) {
          const n2 = (sC.exists ? N(sC.data().ultimo) : 0) + 1;
          numero = O.numeroOT(n2);
          tx.set(CONTADOR_OT, { ultimo: n2, modificado: ts }, { merge: true });
          tx.set(ref, { ...o, numero, solicito: quien || a.uid, solicito_uid: a.uid, estado: 'Pendiente', estados: [{ estado: 'Pendiente', fecha: ts, usuario: a.uid }], ...(adj ? { adjuntos: [adj] } : {}), ...sello(a, ts) });
        } else {
          const quitar = ['limite', 'costo_estimado', 'proximo_fecha', 'proximo_km', 'surtidor', 'sector', 'vehiculo_id', 'dominio', 'km', 'habilitacion_id', 'habilitacion', 'proveedor_id', 'proveedor'].filter((k) => !(k in o) && k in prev);
          tx.update(ref, { ...o, ...Object.fromEntries(quitar.map((k) => [k, FieldValue.delete()])), ...(adj ? { adjuntos: [...(prev.adjuntos || []), adj].slice(-20) } : {}), ...toque(a, ts) });
        }
        if (veh && N(o.km) > N(veh.km)) tx.update(doc('flota', veh.id), { km: o.km, km_fecha: o.fecha, ...toque(a, ts) });
        anotar(tx, a.uid, 'ordenes_trabajo', id, prev ? 'Modificación' : 'Alta', `${numero} · ${o.titulo} · ${o.tipo} · ${o.objeto === 'Vehículo' ? `vehículo ${o.dominio} (${o.km} km)` : `${o.estacion} · ${o.sector}${o.surtidor ? ` ${o.surtidor}` : ''}`} · prioridad ${o.prioridad} · responsable ${o.responsable}${o.afecta_ventas ? ' · afecta ventas' : ''}`);
        return { id, numero };
      });
    }
    const id = idRef(d.id, 'la orden');
    if (accion === 'estado' || accion === 'cerrar' || accion === 'reabrir') {
      const a2 = accion === 'cerrar' ? 'Cerrada' : accion === 'reabrir' ? 'En proceso' : String(d.estado || '');
      const motivo = accion === 'reabrir' || O.pideMotivo(a2) ? motivoDe(d, accion === 'reabrir' ? 'Reabrir una orden' : `Pasar a «${a2}»`) : '';
      return db.runTransaction(async (tx) => {
        const o = await leerOrden(tx, id);
        const de = O.estadoOT(o);
        if (accion === 'reabrir') { if (!O.terminada({ estado: de })) throw invalido('Solo se reabre una orden finalizada o cerrada.'); } else {
          if (a2 === 'Finalizada') throw invalido('Para terminar la orden usá «Finalizar»: pide la fecha de fin, el trabajo realizado y el costo real.');
          const no = O.puedePasar(de, a2); if (no) throw invalido(no);
        }
        const ts = new Date().toISOString();
        tx.update(doc('ordenes_trabajo', id), { estado: a2, estados: paso(o, a2, a, ts, motivo), ...(a2 === 'En proceso' && !o.inicio ? { inicio: hoy } : {}), ...(a2 === 'En espera' ? { motivo_espera: motivo } : {}),
          ...(a2 === 'Anulada' ? { motivo_anulacion: motivo, anulado: ts, anulado_por: a.uid } : {}), ...(a2 === 'Cerrada' ? { cerrada: ts, cerrada_por: a.uid } : {}), ...(accion === 'reabrir' ? { reabierta: ts, motivo_reapertura: motivo } : {}), ...toque(a, ts) });
        anotar(tx, a.uid, 'ordenes_trabajo', id, a2 === 'Anulada' ? 'Anulación' : 'Modificación', `${o.numero || id}: ${de} → ${a2}${motivo ? ` · Motivo: ${motivo}` : ''}${accion === 'reabrir' && o.gasto_id ? ` · conserva su gasto ${o.gasto_id} (el costo no cambia)` : ''}`);
        return { id, estado: a2 };
      });
    }
    // finalizar: fecha de fin, trabajo realizado y costo real; con costo, el gasto (uno solo) con su comprobante
    const fin = d.fin && typeof d.fin === 'object' ? d.fin : {};
    const sPre = await doc('ordenes_trabajo', id).get(); if (!sPre.exists) throw invalido('La orden no existe.');
    const pre = { ...sPre.data(), id }; // para saber si hace falta armar el gasto antes de la transacción
    const nf = O.normalizarFin(fin, pre, { hoy });
    if (nf.error) throw invalido(nf.error);
    const costo = nf.datos.costo_real;
    let pg = null;
    if (costo > 0 && !pre.gasto_id) {
      const modo = String(d.modo || '');
      if (!['nuevo', 'existente'].includes(modo)) throw invalido('Con costo, la orden lleva su comprobante: cargalo o elegí uno que ya esté en el libro.');
      if (modo === 'nuevo' && !d.proveedor_id) throw invalido('Con costo, falta el proveedor o taller que hizo el trabajo.');
      pg = prepararGasto(a, { modo, gasto_id: d.gasto_id, comprobante_id: d.comprobante_id, comprobante: d.comprobante, tercero_id: d.proveedor_id, gasto: { observaciones: txt(d.observaciones, 300) }, adjunto: d.adjunto });
    }
    return db.runTransaction(async (tx) => {
      const o = await leerOrden(tx, id);
      const de = O.estadoOT(o);
      if (de !== 'En proceso') { if (O.terminada(o) && o.fecha_fin === nf.datos.fecha_fin && N(o.costo_real) === costo) return { id, estado: o.estado, gasto_id: o.gasto_id || '', repetido: true }; throw invalido(`La orden está «${de}»: solo se finaliza una orden en proceso.`); }
      if (o.gasto_id && Math.abs(N(o.costo_real) - costo) > 0.005) throw invalido(`La orden ya tiene su gasto ${o.gasto_id} por ${plata(o.costo_real)}: el costo no cambia. Si quedó mal, se corrige con una nota de crédito o de débito sobre su comprobante.`);
      if (costo > 0 && !o.gasto_id && !pg) throw new HttpsError('aborted', 'Volvé a intentar.');
      const veh = o.objeto === 'Vehículo' && o.vehiculo_id && nf.datos.km_fin ? await leerVehiculo(tx, o.vehiculo_id) : null;
      let res = null;
      if (pg) res = await escribirGasto(tx, a, pg, { origen: 'Orden de trabajo', origen_id: id, rubro: 'Mantenimiento', importe: costo, concepto: `Orden ${o.numero || id} · ${o.titulo}`.slice(0, 160), est: { estacion: o.estacion }, extra: { origen_numero: o.numero || id, ...(o.dominio ? { dominio: o.dominio } : {}) } });
      if (res && res.repetido) throw new HttpsError('aborted', 'Volvé a intentar.');
      const ts = new Date().toISOString();
      const gastoId = res ? res.gasto_id : o.gasto_id || '';
      tx.update(doc('ordenes_trabajo', id), { ...nf.datos, estado: 'Finalizada', estados: paso(o, 'Finalizada', a, ts), ...(gastoId ? { gasto_id: gastoId } : {}), ...(res && res.comprobante_id ? { comprobante_id: res.comprobante_id } : {}), ...(pg && pg.terceroId && !o.proveedor_id ? { proveedor_id: pg.terceroId } : {}), ...toque(a, ts) });
      if (veh && nf.datos.km_fin > N(veh.km)) tx.update(doc('flota', veh.id), { km: nf.datos.km_fin, km_fecha: nf.datos.fecha_fin, ...toque(a, ts) });
      anotar(tx, a.uid, 'ordenes_trabajo', id, 'Modificación', `${o.numero || id}: En proceso → Finalizada · fin ${nf.datos.fecha_fin} · costo real ${plata(costo)}${res ? ` · crea el gasto ${res.gasto_id} (Mantenimiento) con el comprobante ${res.comprobante_id}` : o.gasto_id ? ` · conserva su gasto ${o.gasto_id}` : ' · sin gasto'}`);
      return { id, estado: 'Finalizada', gasto_id: gastoId, comprobante_id: res ? res.comprobante_id : o.comprobante_id || '' };
    });
  });

  /* ================= FLOTA Y VEHÍCULOS ================= */
  const unicoDominio = async (tx, dominio, salvo) => {
    const ya = filasDe(await tx.get(col('flota').where('dominio', '==', dominio))).find((v) => v.id !== salvo && !LB.anulado(v));
    if (ya) throw new HttpsError('already-exists', `El dominio ${dominio} ya está en la flota (${ya.id}). Un vehículo no se carga dos veces.`);
  };
  const itemId = (pref) => libro.util.codigo(pref);
  const guardarVehiculo = onCall(async (req) => {
    const a = exigirOpe(req);
    const d = req.data || {};
    const accion = ACCIONES(d, ['alta', 'modificar', 'asignar', 'estado', 'baja', 'vtv', 'tramite', 'anular_item']);
    const hoy = hoyLocal();
    const adj = adjuntoDe(d.adjunto);
    if (accion === 'alta' || accion === 'modificar') {
      const n = O.normalizarVehiculo(datosDe(d));
      if (n.error) throw invalido(n.error);
      const v = n.datos;
      const id = accion === 'alta' ? idNuevo(d.id, 'UNI') : idRef(d.id, 'el vehículo');
      const x = datosDe(d);
      if (accion === 'alta' && (!NOMBRE[x.estacion_id] || !O.esFecha(x.desde))) throw invalido('Elegí la estación asignada y desde qué fecha.');
      return db.runTransaction(async (tx) => {
        const ref = doc('flota', id);
        const s = await tx.get(ref);
        let prev = null;
        if (accion === 'alta') { const ya = yaEsta(s, a); if (ya) return { id, repetido: true }; } else { prev = s.exists ? { ...s.data(), id } : null; if (!prev || LB.anulado(prev)) throw invalido('El vehículo no está en la flota.'); }
        await unicoDominio(tx, v.dominio, id);
        if (prev && v.km < N(prev.km)) throw invalido(`El kilometraje no baja: el último registrado es ${N(prev.km)}.`);
        const ts = new Date().toISOString();
        if (!prev) tx.set(ref, { ...v, estacion_id: x.estacion_id, estacion: NOMBRE[x.estacion_id], asignaciones: [{ estacion: x.estacion_id, desde: x.desde }], estado: 'En servicio', vtv: [], tramites: [], ...(adj ? { adjuntos: [adj] } : {}), ...sello(a, ts) });
        else tx.update(ref, { ...v, ...(adj ? { adjuntos: [...(prev.adjuntos || []), adj].slice(-20) } : {}), ...toque(a, ts) });
        anotar(tx, a.uid, 'flota', id, prev ? 'Modificación' : 'Alta', `${v.dominio} · ${v.tipo} · ${v.marca} ${v.modelo} ${v.anio} · titular ${v.titular} · ${v.km} km${prev ? '' : ` · asignado a ${NOMBRE[x.estacion_id]} desde ${x.desde}`}`);
        return { id, dominio: v.dominio };
      });
    }
    const id = idRef(d.id, 'el vehículo');
    // lo que puede llevar un gasto (VTV o trámite con costo) se arma antes de la transacción
    let item = null, pg = null, rubro = '';
    if (accion === 'vtv') {
      const n = O.normalizarVTV(datosDe(d), { hoy }); if (n.error) throw invalido(n.error);
      if (!adj) throw invalido('Adjuntá el certificado o la oblea de la VTV: es obligatorio.');
      item = { ...n.datos, id: itemId('VTV'), adjuntos: [adj] }; rubro = 'Mantenimiento';
      if (item.costo) { if (!d.proveedor_id) throw invalido('Con costo, elegí la planta verificadora del maestro de proveedores (es a quien se le paga).'); pg = prepararGasto(a, { modo: 'sin', gasto_id: d.gasto_id, tercero_id: d.proveedor_id, gasto: { fecha: item.fecha }, motivo_sin: 'Pago de la VTV: el respaldo es el certificado adjunto en la ficha del vehículo.' }); }
    }
    if (accion === 'tramite') {
      const n = O.normalizarTramiteVeh(datosDe(d)); if (n.error) throw invalido(n.error);
      item = { ...n.datos, id: itemId('TRV'), ...(adj ? { adjuntos: [adj] } : {}) }; rubro = 'Impuestos y tasas';
      if (item.costo) { if (item.fecha > hoy) throw invalido('Un trámite con costo lleva la fecha en que se pagó (no futura).'); pg = prepararGasto(a, { modo: 'sin', gasto_id: d.gasto_id, ...(d.proveedor_id ? { tercero_id: d.proveedor_id } : {}), gasto: { fecha: item.fecha, beneficiario: item.organismo }, motivo_sin: `${item.tipo} del vehículo: el respaldo es el comprobante del trámite en la ficha.` }); }
    }
    const motivo = ['baja', 'anular_item'].includes(accion) ? motivoDe(d, accion === 'baja' ? 'Dar de baja un vehículo' : 'Anular un registro') : '';
    return db.runTransaction(async (tx) => {
      const ref = doc('flota', id);
      const s = await tx.get(ref);
      if (!s.exists || LB.anulado(s.data())) throw invalido('El vehículo no está en la flota.');
      const v = { ...s.data(), id };
      const baja = v.estado === 'Vendido o dado de baja';
      if (baja && accion !== 'anular_item') throw invalido(`El vehículo ${v.dominio} está dado de baja: no se le cargan datos nuevos.`);
      const ts = new Date().toISOString();
      if (accion === 'asignar') {
        const r = O.asignar(v.asignaciones && v.asignaciones.length ? v : { asignaciones: v.estacion_id ? [{ estacion: v.estacion_id, desde: '2000-01-01' }] : [] }, String(d.estacion_id || ''), String(d.desde || ''), txt(d.motivo, 200));
        if (r.error) throw invalido(r.error);
        tx.update(ref, { asignaciones: r.asignaciones, estacion_id: d.estacion_id, estacion: NOMBRE[d.estacion_id], ...toque(a, ts) });
        anotar(tx, a.uid, 'flota', id, 'Modificación', `${v.dominio}: asignado a ${NOMBRE[d.estacion_id]} desde ${d.desde}${v.estacion ? ` (antes ${v.estacion})` : ''}`);
        return { id, estacion: NOMBRE[d.estacion_id] };
      }
      if (accion === 'estado') {
        const e = String(d.estado || '');
        if (!['En servicio', 'Fuera de servicio'].includes(e)) throw invalido('El estado a mano es «En servicio» o «Fuera de servicio» («En taller» sale solo, de las órdenes en proceso).');
        tx.update(ref, { estado: e, ...toque(a, ts) });
        anotar(tx, a.uid, 'flota', id, 'Modificación', `${v.dominio}: ${v.estado || 'En servicio'} → ${e}`);
        return { id, estado: e };
      }
      if (accion === 'baja') {
        const f = String(d.fecha || '');
        if (!O.esFecha(f) || f > hoy) throw invalido('Falta la fecha de la baja (no futura).');
        tx.update(ref, { estado: 'Vendido o dado de baja', baja: { fecha: f, motivo, usuario: a.uid }, asignaciones: (v.asignaciones || []).map((x) => (x.hasta ? x : { ...x, hasta: f })), ...toque(a, ts) });
        anotar(tx, a.uid, 'flota', id, 'Baja', `${v.dominio}: vendido o dado de baja el ${f} · Motivo: ${motivo} (no se borra: conserva su historia)`);
        return { id, estado: 'Vendido o dado de baja' };
      }
      if (accion === 'anular_item') {
        const lista = String(d.lista || '');
        if (!['vtv', 'tramites'].includes(lista)) throw mal('No se entiende qué hay que anular.');
        const iid = idRef(d.item_id, 'el registro');
        const it = (v[lista] || []).find((x) => x && x.id === iid);
        if (!it || LB.anulado(it)) throw invalido('El registro no existe o ya está anulado.');
        let g = null;
        if (it.gasto_id) { const sG = await tx.get(doc('egresos', it.gasto_id)); g = sG.exists ? { ...sG.data(), id: sG.id } : null; if (g && LB.vale(g) && LB.pagadoGasto(g) > 0.005) throw invalido(`Su gasto ${g.id} ya tiene pagos por ${plata(LB.pagadoGasto(g))}: primero se anula el pago en Gastos.`); }
        if (g && LB.vale(g)) { tx.update(doc('egresos', g.id), { estado: 'Anulado', motivo_anulacion: `Se anuló en la ficha del vehículo ${v.dominio}: ${motivo}`.slice(0, 400), anulado: ts, anulado_por: a.uid, ...toque(a, ts) }); anotar(tx, a.uid, 'egresos', g.id, 'Anulación', `Desde la ficha del vehículo ${v.dominio}: ${motivo}`); }
        tx.update(ref, { [lista]: (v[lista] || []).map((x) => (x && x.id === iid ? { ...x, estado_registro: 'Anulado', estado: lista === 'vtv' ? 'Anulada' : x.estado, motivo_anulacion: motivo, anulado: ts } : x)), ...toque(a, ts) });
        anotar(tx, a.uid, 'flota', id, 'Anulación', `${v.dominio}: ${lista === 'vtv' ? 'VTV' : 'trámite'} ${it.fecha} anulado · Motivo: ${motivo}${g ? ` · anula su gasto ${g.id}` : ''}`);
        return { id };
      }
      // vtv o trámite
      const lista = accion === 'vtv' ? 'vtv' : 'tramites';
      if ((v[lista] || []).some((x) => x && x.id === item.id)) return { id, repetido: true };
      let res = null;
      if (pg) {
        const est = O.estacionDeVehiculo(v, item.fecha);
        res = await escribirGasto(tx, a, pg, { origen: 'Vehículo', origen_id: id, rubro, importe: item.costo, concepto: `${accion === 'vtv' ? 'VTV' : item.tipo} · ${v.dominio}`, est: { estacion: NOMBRE[est] || '' }, extra: { dominio: v.dominio } });
        if (res.repetido) return { id, repetido: true };
      }
      const nuevo = { ...item, ...(res ? { gasto_id: res.gasto_id } : {}), usuario: a.uid, registrado: ts };
      tx.update(ref, { [lista]: [...(v[lista] || []), nuevo].slice(-80), ...toque(a, ts) });
      anotar(tx, a.uid, 'flota', id, 'Modificación', `${v.dominio}: ${accion === 'vtv' ? `VTV ${item.resultado.toLowerCase()} del ${item.fecha}${item.vence ? `, vence ${item.vence}` : ''}` : `${item.tipo} (${item.organismo}) del ${item.fecha} · ${item.estado}`}${res ? ` · crea el gasto ${res.gasto_id} por ${plata(item.costo)} (${rubro})` : ''}`);
      return { id, item_id: item.id, gasto_id: res ? res.gasto_id : '' };
    });
  });

  /* ================= CONVERSIÓN DE LOS MANTENIMIENTOS ================= */
  /**
   * Cada mantenimiento de la solapa vieja pasa a ser una orden de trabajo (finalizada si estaba realizado), con el mismo
   * código MAN-…. No crea gastos (lo que se pagó ya estaba en Gastos) y no borra nada: el mantenimiento queda congelado,
   * marcado con la orden que lo reemplaza. Se puede correr más de una vez: lo ya convertido se saltea.
   */
  const convertirMantenimientos = onCall({ timeoutSeconds: 120 }, async (req) => {
    const a = exigirOpe(req);
    if (a.token.role !== 'admin') throw new HttpsError('permission-denied', 'La conversión la hace un Administrador.');
    const ms = filasDe(await col('mantenimientos').get());
    const flota = filasDe(await col('flota').get());
    const antes = { cantidad: ms.length, costo: r2(ms.reduce((s, m) => s + N(m.costo), 0)) };
    let convertidas = 0;
    for (let i = 0; i < ms.length; i += 200) {
      const batch = db.batch(); const ts = new Date().toISOString();
      for (const m of ms.slice(i, i + 200)) {
        if (!/^[A-Za-z0-9_-]{1,60}$/.test(m.id)) throw new HttpsError('failed-precondition', `El mantenimiento «${String(m.id).slice(0, 80)}» tiene un código que no se puede usar: no se convirtió nada más. Avisá al Administrador del sistema.`);
        // la orden lleva el mismo código; si ese código ya lo usa otra orden (que no es esta conversión), va con «-MAN»
        const esSuya = (s) => s.exists && s.data().convertido_de && s.data().convertido_de.coleccion === 'mantenimientos' && s.data().convertido_de.id === m.id;
        let destino = m.id;
        let ya = await doc('ordenes_trabajo', destino).get();
        if (esSuya(ya)) continue;
        if (ya.exists) { destino = `${m.id}-MAN`; ya = await doc('ordenes_trabajo', destino).get(); if (esSuya(ya)) continue; if (ya.exists) throw new HttpsError('failed-precondition', `No hay un código libre para el mantenimiento ${m.id}: no se convirtió nada más.`); }
        const v = flota.find((x) => O.dominioLimpio(x.dominio) === O.dominioLimpio(m.dominio)) || null;
        batch.set(doc('ordenes_trabajo', destino), { ...O.ordenDeMantenimiento(m, v), ...sello(a, ts) });
        batch.update(doc('mantenimientos', m.id), { convertido_a: destino, convertido: ts });
        batch.set(col('historial').doc(), { fecha: ts, usuario: a.uid, coleccion: 'ordenes_trabajo', registro: destino, accion: 'Alta', detalle: `Convertido del mantenimiento ${m.id} (${m.dominio || ''} · ${m.tipo || ''} · ${plata(m.costo)})` });
        convertidas += 1;
      }
      await batch.commit();
    }
    const ots = filasDe(await col('ordenes_trabajo').get()).filter((o) => o.convertido_de && o.convertido_de.coleccion === 'mantenimientos');
    const despues = { cantidad: ots.length, costo: r2(ots.reduce((s, o) => s + N(o.costo_real), 0)) };
    return { antes, despues, convertidas, iguales: antes.cantidad === despues.cantidad && Math.abs(antes.costo - despues.costo) < 0.005 };
  });

  return { guardarPoliza, guardarHabilitacion, revisarVencimiento, guardarOrden, guardarVehiculo, convertirMantenimientos };
}
