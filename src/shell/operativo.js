/**
 * Órdenes de Trabajo y Flota y Vehículos (reingeniería, fase 7).
 *
 * - Órdenes de Trabajo: número correlativo, objeto (estación con su sector, o vehículo con su kilometraje), prioridad,
 *   responsable, fechas y costos. Estados: Pendiente → En proceso → (En espera) → Finalizada → Cerrada; Anulada.
 *   Finalizar con costo crea un gasto (uno solo) en Gastos, rubro Mantenimiento, con su comprobante. Lo escribe el
 *   servidor (guardarOrden).
 * - Flota y Vehículos: ficha con seis solapas (Datos · Seguro · VTV · Trámites · Mantenimiento · Asignación),
 *   vencimientos de la flota y mantenimientos (las órdenes de trabajo de los vehículos). Lo escribe el servidor
 *   (guardarVehiculo). El seguro se lee de Administración › Seguros: acá no se carga.
 * Las reglas están en functions/lib/operativo.js (las mismas que usa el servidor).
 */
import * as O from '../../functions/lib/operativo.js';
import { IDS, NOMBRE } from '../../functions/lib/estaciones.js';
import { LB, el, filas, avisar, ff, hoy, plata, edita, nuevoId, coincide, campo, entrada, numero, fecha, texto, lista, grupo, nota, boton, chip, enlaces,
  tabla, fila, num, acciones, tramo, tarjeta, dialogo, subir, archivo, anular, terceroCtl, comprobanteCtl, barra, buscador } from './libro-ui.js';

let llamar = () => { throw new Error('sin servidor'); };
const confirmar = (o) => window.ERP.confirmar(o);
const puede = () => edita('ope');
const ir = (sub) => { const E = window.ERP; if (E && E.abrir) E.abrir((E.modDe && E.modDe(sub)) || null, sub, true); };
const COLOR = { Pendiente: 'amarillo', 'En proceso': 'azul', 'En espera': 'naranja', Finalizada: 'verde', Cerrada: 'gris', Anulada: 'gris', Alta: 'rojo', Media: 'amarillo', Baja: 'azul',
  'En servicio': 'verde', 'En taller': 'naranja', 'Fuera de servicio': 'rojo', 'Vendido o dado de baja': 'gris', Aprobada: 'verde', Condicional: 'amarillo', Rechazada: 'rojo', Iniciado: 'amarillo', 'En curso': 'azul', Terminado: 'verde' };
const NIVEL = { rojo: ['Vencido', 'rojo'], amarillo: ['Por vencer', 'amarillo'], verde: ['Al día', 'verde'] };
const lista2 = (ops, valor, vacio) => { const s = el('select', 'dash-select'); if (vacio != null) s.add(new Option(vacio, '')); ops.forEach(([v, t]) => s.add(new Option(t, v))); s.value = valor || ''; return s; };
const ordenes = () => filas('ordenes_trabajo').map((o) => ({ ...o, estado: O.estadoOT(o) }));
// un perfil que no lee un área no la pide (Comercial ve la flota pero no Administración: no ve las pólizas)
const lee = (ds) => !window.ERP_PERMISOS || window.ERP_PERMISOS.lee(ds);
const polizas = () => (lee('seguros') ? filas('seguros') : null);
const vehiculos = () => filas('flota').filter((v) => !O.anulado(v));
const activos = () => vehiculos().filter((v) => v.estado !== 'Vendido o dado de baja');
const objetoDe = (o) => (o.objeto === 'Vehículo' || o.vehiculo_id ? `${o.dominio || ''}${o.km ? ` · ${o.km} km` : ''}` : `${o.estacion || ''}${o.sector ? ` · ${o.sector}` : ''}${o.surtidor ? ` ${o.surtidor}` : ''}`);
const PRI = { Alta: 0, Media: 1, Baja: 2 };
const urgencia = (h) => (a, b) => (O.vencidaOT(b, h) - O.vencidaOT(a, h)) || ((PRI[a.prioridad] ?? 1) - (PRI[b.prioridad] ?? 1)) || String(a.fecha || '').localeCompare(String(b.fecha || ''));

/* ================= ÓRDENES DE TRABAJO ================= */
/** Alta o modificación de una orden. `pre`: { objeto, vehiculo_id, estacion_id } para empezar. */
export function abrirOrden(o, pre = {}) {
  const b = o || pre;
  const v = dialogo({ titulo: o ? `Modificar ${o.numero || 'la orden'}` : 'Nueva orden de trabajo', sub: 'El número lo pone el sistema. Mientras está abierta se puede modificar; el costo real se carga al finalizarla.', boton: 'Guardar', ancho: true });
  const iTit = texto(b.titulo, 140, 'Ej.: pérdida en el surtidor 3');
  const iTipo = lista(O.TIPOS_OT, b.tipo || '', 'Elegí…');
  const iObj = lista(O.OBJETOS, b.objeto || (b.vehiculo_id ? 'Vehículo' : ''), 'Elegí…');
  const sug = (() => { const s = window.dash && window.dash.params ? String(window.dash.params().est || '') : ''; return IDS.includes(s) ? s : ''; })();
  const iEst = lista2(IDS.map((id) => [id, NOMBRE[id]]), b.estacion_id || sug, 'Elegí…');
  const iSec = lista(O.SECTORES, b.sector || '', 'Elegí…');
  const iSurt = texto(b.surtidor, 10, 'Nº');
  const vs = activos().filter((x) => x.estado !== 'Vendido o dado de baja' || x.id === b.vehiculo_id);
  const iVeh = lista2(vs.map((x) => [x.id, `${x.dominio} · ${x.marca || ''} ${x.modelo || ''}`.trim()]), b.vehiculo_id || '', vs.length ? 'Elegí…' : 'No hay vehículos en la flota');
  const iKm = numero(b.km, { step: '1' });
  const kmAyuda = el('span', 'tu-u');
  const iPri = lista(O.PRIORIDADES, b.prioridad || 'Media');
  const iResp = texto(b.responsable, 80, 'Quién la sigue');
  const iFecha = fecha(b.fecha || hoy(), { max: hoy() });
  const iLim = fecha(b.limite || '');
  const iDesc = texto(b.descripcion, 600, 'Qué hay que hacer'); iDesc.className = 'lb-largo';
  const iEstim = numero(b.costo_estimado);
  const prov = terceroCtl('proveedores', { valor: b.proveedor_id || '', rotulo: 'Proveedor o taller (opcional)', vacio: 'Todavía no se sabe' });
  const iAfecta = entrada('checkbox', { checked: !!b.afecta_ventas });
  const lAfecta = el('label', 'imp-chk'); lAfecta.append(iAfecta, document.createTextNode(' Afecta las ventas (se avisa en Inicio mientras esté abierta)'));
  const iPF = fecha(b.proximo_fecha || ''); const iPK = numero(b.proximo_km, { step: '1' });
  const habs = filas('habilitaciones').filter((h) => !O.anulado(h));
  const iHab = lista2(habs.map((h) => [h.id, `${h.tipo} · ${NOMBRE[h.estacion] || ''}`]), b.habilitacion_id || '', 'Ninguno');
  const iAdj = archivo(); iAdj.accept = 'application/pdf,image/*';
  const cEst = campo('Estación *', iEst); const cSec = campo('Sector o equipo *', iSec); const cSurt = campo('Surtidor *', iSurt);
  const cVeh = campo('Vehículo *', iVeh); const cKm = campo('Kilometraje *', iKm); cKm.append(kmAyuda);
  const cProx = grupo(campo('Próximo servicio (fecha)', iPF), campo('Próximo servicio (km)', iPK));
  const mostrar = () => {
    const veh = iObj.value === 'Vehículo'; cEst.hidden = cSec.hidden = veh || !iObj.value; cSurt.hidden = veh || iSec.value !== 'Surtidor'; cVeh.hidden = cKm.hidden = !veh;
    cProx.hidden = iTipo.value !== 'Mantenimiento preventivo';
    const x = vs.find((y) => y.id === iVeh.value);
    kmAyuda.textContent = x ? `Último registrado: ${LB.N(x.km)} km · estación: ${NOMBRE[O.estacionDeVehiculo(x, iFecha.value || hoy())] || 'sin asignar'}` : '';
  };
  [iObj, iSec, iTipo, iVeh, iFecha].forEach((x) => x.addEventListener('change', mostrar));
  v.cuerpo.append(grupo(campo('Título *', iTit, 'cz-ancho'), campo('Tipo *', iTipo), campo('Es de *', iObj)), grupo(cEst, cSec, cSurt, cVeh, cKm),
    grupo(campo('Prioridad *', iPri), campo('Responsable *', iResp), campo('Fecha del pedido *', iFecha), campo('Fecha límite', iLim)),
    grupo(campo('Descripción *', iDesc, 'cz-ancho'), campo('Costo estimado', iEstim)), grupo(prov.nodo, campo('Permiso vinculado', iHab)), cProx, lAfecta, grupo(campo('Adjunto (opcional)', iAdj)));
  mostrar();
  v.alEnviar(async () => {
    const veh = vs.find((y) => y.id === iVeh.value) || null;
    const datos = { titulo: iTit.value.trim(), tipo: iTipo.value, objeto: iObj.value, prioridad: iPri.value, responsable: iResp.value.trim(), fecha: iFecha.value, limite: iLim.value, descripcion: iDesc.value.trim(),
      costo_estimado: iEstim.value === '' ? '' : Number(iEstim.value), afecta_ventas: iAfecta.checked, estacion_id: iEst.value, sector: iSec.value, surtidor: iSurt.value.trim(), vehiculo_id: iVeh.value,
      km: iKm.value === '' ? '' : Number(iKm.value), proximo_fecha: iPF.value, proximo_km: iPK.value === '' ? '' : Number(iPK.value), habilitacion_id: iHab.value, proveedor_id: prov.id() };
    const kmMin = veh && o && o.vehiculo_id === veh.id ? { ...veh, km: Math.min(LB.N(veh.km), LB.N(o.km)) } : veh;
    const n = O.normalizarOrden(datos, { vehiculo: kmMin, hoy: hoy() }); if (n.error) return n.error;
    const r = await confirmar({ tipo: o ? 'modificar' : 'agregar', titulo: o ? 'Modificar la orden' : 'Abrir la orden de trabajo', accion: `Vas a **${o ? 'modificar' : 'abrir'}** una orden de trabajo: «${datos.titulo}».`,
      registro: [['Tipo', datos.tipo], ['Es de', objetoDe(n.datos)], ['Prioridad', datos.prioridad], ['Responsable', datos.responsable], ['Pedido', ff(datos.fecha)], ['Límite', datos.limite ? ff(datos.limite) : ''], ['Costo estimado', datos.costo_estimado === '' ? '' : plata(datos.costo_estimado)]],
      consecuencias: [o ? 'Se actualiza la orden; el estado no cambia.' : 'Queda «Pendiente» con el número siguiente.', 'La orden no es un gasto: el gasto nace al finalizarla con su costo real.', ...(datos.afecta_ventas ? ['Se avisa en Inicio mientras esté abierta.'] : [])], boton: 'Guardar' });
    if (!r) return '';
    const adj = await subir(iAdj);
    const res = await llamar('guardarOrden')({ accion: o ? 'modificar' : 'alta', id: o ? o.id : nuevoId('OT'), datos, ...(adj ? { adjunto: adj } : {}) });
    v.cerrar(); avisar(o ? 'Orden actualizada.' : `Orden abierta: ${res && res.numero ? res.numero : ''}.`); return '';
  });
}

async function pasar(o, a) {
  const de = O.estadoOT(o);
  const no = O.puedePasar(de, a); if (no) { avisar(no, true); return; }
  if (O.pideMotivo(a)) {
    await anular({ titulo: a === 'Anulada' ? 'Anular la orden' : 'Poner en espera', accion: `Vas a pasar la orden ${o.numero || o.id} de «${de}» a **«${a}»**.`, registro: [['Orden', `${o.numero || o.id} · ${o.titulo || ''}`], ['Es de', objetoDe(o)]],
      consecuencias: [a === 'Anulada' ? 'No se borra: queda «Anulada» con el motivo.' : 'Queda «En espera» con el motivo (repuesto, presupuesto, proveedor…). Se retoma con «En proceso».'],
      hacer: (motivo) => llamar('guardarOrden')({ accion: 'estado', id: o.id, estado: a, motivo }), listo: a === 'Anulada' ? 'Orden anulada.' : 'Orden en espera.' });
    return;
  }
  const r = await confirmar({ tipo: 'modificar', titulo: a === 'Cerrada' ? 'Cerrar la orden' : 'Cambiar el estado', accion: `Vas a pasar la orden ${o.numero || o.id} de «${de}» a **«${a}»**.`, registro: [['Orden', `${o.numero || o.id} · ${o.titulo || ''}`]],
    consecuencias: [a === 'Cerrada' ? 'Queda cerrada: ya no se modifica (se puede reabrir con el motivo).' : a === 'En proceso' && o.objeto === 'Vehículo' ? 'El vehículo figura «En taller» mientras la orden esté en proceso.' : 'Queda anotado en el historial de la orden.'], boton: 'Confirmar' });
  if (!r) return;
  try { await llamar('guardarOrden')(a === 'Cerrada' ? { accion: 'cerrar', id: o.id } : { accion: 'estado', id: o.id, estado: a }); avisar(`Orden «${a}».`); } catch (ex) { avisar(ex.message, true); }
}

function finalizar(o) {
  const v = dialogo({ titulo: `Finalizar ${o.numero || 'la orden'}`, sub: 'Fecha de fin, trabajo realizado y costo real (si no costó nada, 0). Con costo, la orden lleva su comprobante y crea un gasto (uno solo) en Mantenimiento.', boton: 'Finalizar', ancho: true });
  const iFin = fecha(hoy(), { max: hoy(), min: o.fecha });
  const iTrab = texto('', 600, 'Qué se hizo'); iTrab.className = 'lb-largo';
  const iCosto = numero('');
  const iKm = numero('', { step: '1', min: String(LB.N(o.km)) });
  const iModo = lista2([['nuevo', 'Cargo el comprobante ahora'], ['existente', 'El comprobante ya está cargado en el libro']], 'nuevo');
  const prov = terceroCtl('proveedores', { valor: o.proveedor_id || '', rotulo: 'Proveedor o taller *' });
  const cc = comprobanteCtl({ tipo: 'Recibida', clases: ['Factura', 'Recibo', 'Tique'] });
  const iExist = el('select', 'dash-select');
  const iObs = texto('', 300, 'Opcional');
  const iAdj = archivo(); iAdj.accept = 'application/pdf,image/*';
  const cajaNuevo = el('div'); cajaNuevo.append(...cc.nodos, grupo(campo('Comprobante (PDF o foto)', iAdj)));
  const cajaExist = el('div'); cajaExist.append(grupo(campo('Comprobante ya cargado *', iExist, 'cz-ancho')));
  const cajaCosto = el('div'); cajaCosto.append(grupo(campo('El comprobante', iModo), prov.nodo), cajaNuevo, cajaExist, grupo(campo('Observaciones del gasto', iObs, 'cz-ancho')));
  const mostrar = () => {
    const hay = LB.N(iCosto.value) > 0; cajaCosto.hidden = !hay;
    cajaNuevo.hidden = iModo.value !== 'nuevo'; cajaExist.hidden = iModo.value !== 'existente';
    const act = iExist.value; const pid = prov.id();
    const cs = filas('facturas').filter((c) => c.tipo === 'Recibida' && LB.vale(c) && !LB.esCredito(c) && (!pid || c.tercero_id === pid)).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, 200);
    iExist.replaceChildren(new Option(cs.length ? 'Elegí…' : 'No hay comprobantes cargados de ese proveedor', ''), ...cs.map((c) => new Option(`${LB.tituloComprobante(c)} · ${c.tercero || ''} · ${ff(c.fecha)} · ${plata(c.total)}`, c.id)));
    iExist.value = act;
  };
  [iCosto, iModo, prov.sel].forEach((x) => { x.addEventListener('input', mostrar); x.addEventListener('change', mostrar); });
  if (o.gasto_id) v.cuerpo.append(nota(`Esta orden ya tiene su gasto (${o.gasto_id}): el costo real no cambia (${plata(o.costo_real)}). Una corrección se hace con una nota de crédito o de débito.`, 'lb-aviso'));
  v.cuerpo.append(grupo(campo('Fecha de fin *', iFin), campo('Costo real *', iCosto), o.objeto === 'Vehículo' ? campo(`Kilometraje al terminar (último: ${LB.N(o.km)})`, iKm) : null), grupo(campo('Trabajo realizado *', iTrab, 'cz-ancho')), cajaCosto);
  if (o.gasto_id) { iCosto.value = o.costo_real; iCosto.readOnly = true; }
  mostrar();
  v.alEnviar(async () => {
    const fin = { fecha_fin: iFin.value, trabajo: iTrab.value.trim(), costo_real: iCosto.value === '' ? '' : Number(iCosto.value), km: iKm.value === '' ? '' : Number(iKm.value) };
    const n = O.normalizarFin(fin, o, { hoy: hoy() }); if (n.error) return n.error;
    const costo = n.datos.costo_real; const conGasto = costo > 0 && !o.gasto_id;
    let extra = {}; let compTxt = '';
    if (conGasto) {
      const P = prov.ficha(); if (!P && iModo.value === 'nuevo') return 'Elegí el proveedor o taller (si no está, dalo de alta en Proveedores).';
      if (iModo.value === 'nuevo') {
        const c = LB.normalizarComprobante({ ...cc.leer(), tercero_id: P.id }, 'Recibida'); if (c.error) return c.error;
        compTxt = `${LB.tituloComprobante(c.datos)} · ${plata(cc.total())}`;
        extra = { modo: 'nuevo', proveedor_id: P.id, comprobante_id: nuevoId('FAC'), gasto_id: nuevoId('EGR'), comprobante: cc.leer() };
      } else {
        const c = filas('facturas').find((x) => x.id === iExist.value); if (!c) return 'Elegí el comprobante ya cargado.';
        compTxt = LB.tituloComprobante(c);
        extra = { modo: 'existente', proveedor_id: c.tercero_id, comprobante_id: c.id, gasto_id: nuevoId('EGR') };
      }
    }
    const r = await confirmar({ tipo: 'modificar', titulo: 'Finalizar la orden', accion: `Vas a **finalizar** la orden ${o.numero || o.id}: «${o.titulo || ''}».`,
      registro: [['Fin', ff(n.datos.fecha_fin)], ['Trabajo', n.datos.trabajo], ['Costo real', plata(costo)], ...(compTxt ? [['Comprobante', compTxt]] : [])],
      consecuencias: [conGasto ? `Se crea un gasto de ${plata(costo)} en Gastos, rubro Mantenimiento, imputado a ${o.estacion || 'la estación de la orden'}. Es uno solo: aunque se reintente, no se duplica.` : costo > 0 ? 'La orden ya tiene su gasto: no se crea otro.' : 'Sin costo: no se crea ningún gasto.', 'Después se cierra con «Cerrar».'], boton: 'Finalizar' });
    if (!r) return '';
    const adj = conGasto && iModo.value === 'nuevo' ? await subir(iAdj) : null;
    const res = await llamar('guardarOrden')({ accion: 'finalizar', id: o.id, fin, observaciones: iObs.value.trim(), ...extra, ...(adj ? { adjunto: adj } : {}) });
    v.cerrar(); avisar(res && res.gasto_id ? `Orden finalizada. Gasto ${res.gasto_id} creado en Mantenimiento.` : 'Orden finalizada.'); return '';
  });
}

function reabrir(o) {
  anular({ titulo: 'Reabrir la orden', accion: `Vas a **reabrir** la orden ${o.numero || o.id} (vuelve a «En proceso»).`, registro: [['Orden', `${o.numero || o.id} · ${o.titulo || ''}`], ['Costo real', plata(o.costo_real)]],
    consecuencias: [o.gasto_id ? `Su gasto (${o.gasto_id}) no se toca y el costo no cambia: una corrección va con nota de crédito o de débito.` : 'Al finalizarla de nuevo se cargan el fin y el costo.'],
    hacer: (motivo) => llamar('guardarOrden')({ accion: 'reabrir', id: o.id, motivo }), listo: 'Orden reabierta.' });
}

function verOrden(o) {
  const v = dialogo({ titulo: `${o.numero || o.id} · ${o.titulo || ''}`, sub: `${o.tipo || ''} · ${objetoDe(o)}`, boton: 'Cerrar la ventana', ancho: true });
  const datos = [['Estado', o.estado], ['Prioridad', o.prioridad], ['Responsable', o.responsable], ['Pidió', o.solicito], ['Pedido', ff(o.fecha)], ['Límite', ff(o.limite)], ['Descripción', o.descripcion], ['Proveedor o taller', o.proveedor],
    ['Costo estimado', o.costo_estimado != null ? plata(o.costo_estimado) : ''], ['Fin', ff(o.fecha_fin)], ['Trabajo realizado', o.trabajo], ['Costo real', o.costo_real != null ? plata(o.costo_real) : ''], ['Gasto', o.gasto_id],
    ['Próximo servicio', [o.proximo_fecha ? ff(o.proximo_fecha) : '', o.proximo_km ? `${o.proximo_km} km` : ''].filter(Boolean).join(' o ')], ['Permiso', o.habilitacion], ['Afecta ventas', o.afecta_ventas ? 'Sí' : ''], ['Convertido de', o.convertido_de ? `mantenimiento ${o.convertido_de.id}` : '']].filter(([, x]) => x);
  v.cuerpo.append(tabla(['Dato', 'Valor'], datos.map(([k, x]) => fila(k, String(x)))), el('h4', null, 'Historial de estados'),
    tabla(['Fecha', 'Estado', 'Motivo'], (o.estados || []).map((e) => fila(ff(String(e.fecha || '').slice(0, 10)), e.estado, e.motivo || '')), 'Sin cambios de estado registrados.'), enlaces(o.adjuntos));
  v.alEnviar(async () => { v.cerrar(); return ''; });
}

function botonesOrden(o) {
  const bs = [boton('Ver', 'gs-act', () => verOrden(o))];
  if (!puede()) return bs;
  const e = o.estado;
  if (O.abierta(o)) bs.push(boton('Modificar', 'gs-act', () => abrirOrden(o)));
  if (e === 'Pendiente' || e === 'En espera') bs.push(boton('En proceso', 'gs-act', () => pasar(o, 'En proceso')));
  if (e === 'En proceso') { bs.push(boton('Finalizar', 'gs-act gs-act-ok', () => finalizar(o))); bs.push(boton('En espera', 'gs-act', () => pasar(o, 'En espera'))); }
  if (e === 'Finalizada') bs.push(boton('Cerrar', 'gs-act', () => pasar(o, 'Cerrada')));
  if (O.terminada(o)) bs.push(boton('Reabrir', 'gs-act', () => reabrir(o)));
  if (e === 'Pendiente' || e === 'En espera') bs.push(boton('Anular', 'gs-act gs-act-rojo', () => pasar(o, 'Anulada')));
  return bs;
}
const tablaOrdenes = (ls, h, vacio) => tabla(['Número', 'Pedido', 'Título', 'Es de', 'Prioridad', 'Responsable', 'Límite', 'Estado', ['Costo', 'gs-num'], ''], ls.map((o) => {
  const lim = el('td', O.vencidaOT(o, h) ? 'lb-rojo' : null, o.limite ? `${ff(o.limite)}${O.vencidaOT(o, h) ? ' · vencida' : ''}` : '');
  const tit = el('td'); tit.append(o.titulo || ''); if (o.afecta_ventas && O.abierta(o)) tit.append(' ', chip('Afecta ventas', 'rojo'));
  return fila(o.numero || o.id, ff(o.fecha), tit, objetoDe(o), chip(o.prioridad || 'Media', COLOR[o.prioridad]), o.responsable || '', lim, chip(o.estado, COLOR[o.estado]), num(o.costo_real != null ? o.costo_real : ''), acciones(...botonesOrden(o)));
}), vacio);

/* ================= FLOTA ================= */
export function abrirVehiculo(x) {
  const v = dialogo({ titulo: x ? `Modificar ${x.dominio}` : 'Agregar un vehículo', sub: 'El dominio es único. El kilometraje nunca baja. La estación asignada se cambia desde la solapa Asignación (queda el historial).', boton: 'Guardar', ancho: true });
  const b = x || {};
  const iDom = texto(b.dominio, 9, 'AB123CD o ABC123');
  const iTipo = lista(O.TIPOS_VEH, b.tipo || '', 'Elegí…');
  const iMarca = texto(b.marca, 40); const iMod = texto(b.modelo, 60); const iAnio = numero(b.anio, { step: '1', min: '1960', max: '2100' });
  const iTit = lista(O.TITULARES, b.titular || '', 'Elegí…');
  const iMotor = texto(b.motor, 40, 'Opcional'); const iChasis = texto(b.chasis, 40, 'Opcional');
  const iResp = texto(b.responsable, 80, 'Chofer o responsable');
  const iKm = numero(b.km, { step: '1' });
  const iEst = lista2(IDS.map((id) => [id, NOMBRE[id]]), '', 'Elegí…'); const iDesde = fecha(hoy());
  const iAdj = archivo(); iAdj.accept = 'application/pdf,image/*';
  v.cuerpo.append(grupo(campo('Dominio *', iDom), campo('Tipo *', iTipo), campo('Marca *', iMarca), campo('Modelo *', iMod), campo('Año *', iAnio), campo('Titular *', iTit)),
    grupo(campo('Motor', iMotor), campo('Chasis', iChasis), campo('Responsable', iResp), campo('Kilometraje', iKm)),
    x ? null : grupo(campo('Estación asignada *', iEst), campo('Asignado desde *', iDesde)), grupo(campo('Título o cédula (opcional)', iAdj)));
  v.alEnviar(async () => {
    const datos = { dominio: iDom.value, tipo: iTipo.value, marca: iMarca.value.trim(), modelo: iMod.value.trim(), anio: Number(iAnio.value), titular: iTit.value, motor: iMotor.value.trim(), chasis: iChasis.value.trim(), responsable: iResp.value.trim(), km: iKm.value === '' ? '' : Number(iKm.value), ...(x ? {} : { estacion_id: iEst.value, desde: iDesde.value }) };
    const n = O.normalizarVehiculo(datos); if (n.error) return n.error;
    if (!x && (!iEst.value || !O.esFecha(iDesde.value))) return 'Elegí la estación asignada y desde qué fecha.';
    if (x && n.datos.km < LB.N(x.km)) return `El kilometraje no baja: el último registrado es ${LB.N(x.km)}.`;
    const otro = vehiculos().find((y) => y.id !== (x && x.id) && O.dominioLimpio(y.dominio) === n.datos.dominio); if (otro) return `El dominio ${n.datos.dominio} ya está en la flota.`;
    const r = await confirmar({ tipo: x ? 'modificar' : 'agregar', titulo: x ? 'Modificar el vehículo' : 'Agregar el vehículo', accion: `Vas a **${x ? 'modificar' : 'agregar'}** el vehículo ${n.datos.dominio}.`,
      registro: [['Dominio', n.datos.dominio], ['Vehículo', `${n.datos.tipo} · ${n.datos.marca} ${n.datos.modelo} ${n.datos.anio}`], ['Titular', n.datos.titular], ['Kilometraje', String(n.datos.km)], ...(x ? [] : [['Asignado a', `${NOMBRE[iEst.value]} desde el ${ff(iDesde.value)}`]])],
      consecuencias: [x ? 'Se actualiza la ficha.' : 'Queda «En servicio». Si no tiene póliza, figura en la lista de vehículos sin póliza hasta que se cargue en Administración › Seguros.'], boton: 'Guardar' });
    if (!r) return '';
    const adj = await subir(iAdj);
    await llamar('guardarVehiculo')({ accion: x ? 'modificar' : 'alta', id: x ? x.id : nuevoId('UNI'), datos, ...(adj ? { adjunto: adj } : {}) });
    v.cerrar(); avisar('Vehículo guardado.'); return '';
  });
}

function registrarVTV(x) {
  const v = dialogo({ titulo: `Registrar la VTV de ${x.dominio}`, sub: 'Cada verificación es un registro nuevo, con su certificado. Si tuvo costo, se crea el gasto en Mantenimiento (se paga en Gastos).', boton: 'Guardar', ancho: true });
  const iF = fecha(hoy(), { max: hoy() }); const iRes = lista(O.RESULTADOS_VTV, 'Aprobada'); const iV = fecha(''); const iPlanta = texto('', 80); const iOblea = texto('', 40); const iCosto = numero('');
  const prov = terceroCtl('proveedores', { rotulo: 'Planta verificadora (del maestro) *' }); const cProv = prov.nodo;
  const iAdj = archivo(); iAdj.accept = 'application/pdf,image/*';
  const mostrar = () => { cProv.hidden = !(LB.N(iCosto.value) > 0); }; iCosto.addEventListener('input', mostrar);
  v.cuerpo.append(grupo(campo('Fecha *', iF), campo('Resultado *', iRes), campo('Vence *', iV), campo('Planta', iPlanta), campo('Oblea', iOblea), campo('Costo', iCosto)), cProv, grupo(campo('Certificado u oblea (PDF o foto) *', iAdj)));
  mostrar();
  v.alEnviar(async () => {
    const datos = { fecha: iF.value, resultado: iRes.value, vence: iV.value, planta: iPlanta.value.trim(), oblea: iOblea.value.trim(), costo: iCosto.value === '' ? '' : Number(iCosto.value) };
    const n = O.normalizarVTV(datos, { hoy: hoy() }); if (n.error) return n.error;
    if (!(iAdj.files && iAdj.files[0])) return 'Adjuntá el certificado o la oblea de la VTV: es obligatorio.';
    if (n.datos.costo && !prov.id()) return 'Con costo, elegí la planta verificadora del maestro de proveedores (es a quien se le paga).';
    const r = await confirmar({ tipo: 'agregar', titulo: 'Registrar la VTV', accion: `Vas a **registrar** la VTV de ${x.dominio}.`, registro: [['Fecha', ff(n.datos.fecha)], ['Resultado', n.datos.resultado], ['Vence', ff(n.datos.vence)], ['Costo', n.datos.costo ? plata(n.datos.costo) : 'Sin costo']],
      consecuencias: [n.datos.costo ? `Se crea un gasto de ${plata(n.datos.costo)} en Mantenimiento, pendiente de pago.` : 'Sin costo: no se crea gasto.', 'El vencimiento aparece en Flota y Vehículos › Vencimientos.'], boton: 'Guardar' });
    if (!r) return '';
    const adj = await subir(iAdj);
    await llamar('guardarVehiculo')({ accion: 'vtv', id: x.id, datos, adjunto: adj, ...(n.datos.costo ? { proveedor_id: prov.id(), gasto_id: nuevoId('EGR') } : {}) });
    v.cerrar(); avisar('VTV registrada.'); return '';
  });
}

function registrarTramite(x) {
  const v = dialogo({ titulo: `Registrar un trámite de ${x.dominio}`, sub: 'Patente, transferencia, cédula o habilitación de cisterna. Con costo, se crea el gasto en Impuestos y tasas.', boton: 'Guardar', ancho: true });
  const iTipo = lista(O.TIPOS_TRAMITE_VEH, '', 'Elegí…'); const iOrg = texto('', 80, 'ARBA, Registro automotor…'); const iF = fecha(hoy()); const iV = fecha(''); const iE = lista(O.ESTADOS_TRAMITE_VEH, 'Iniciado'); const iCosto = numero(''); const iDet = texto('', 200, 'Opcional');
  const iAdj = archivo(); iAdj.accept = 'application/pdf,image/*';
  v.cuerpo.append(grupo(campo('Trámite *', iTipo), campo('Organismo *', iOrg), campo('Fecha *', iF), campo('Vence', iV), campo('Estado *', iE), campo('Costo', iCosto)), grupo(campo('Detalle', iDet, 'cz-ancho'), campo('Comprobante (opcional)', iAdj)));
  v.alEnviar(async () => {
    const datos = { tipo: iTipo.value, organismo: iOrg.value.trim(), fecha: iF.value, vence: iV.value, estado: iE.value, costo: iCosto.value === '' ? '' : Number(iCosto.value), detalle: iDet.value.trim() };
    const n = O.normalizarTramiteVeh(datos); if (n.error) return n.error;
    if (n.datos.costo && n.datos.fecha > hoy()) return 'Un trámite con costo lleva la fecha en que se pagó (no futura).';
    const r = await confirmar({ tipo: 'agregar', titulo: 'Registrar el trámite', accion: `Vas a **registrar** «${n.datos.tipo}» de ${x.dominio}.`, registro: [['Organismo', n.datos.organismo], ['Fecha', ff(n.datos.fecha)], ['Vence', ff(n.datos.vence)], ['Estado', n.datos.estado], ['Costo', n.datos.costo ? plata(n.datos.costo) : 'Sin costo']],
      consecuencias: [n.datos.costo ? `Se crea un gasto de ${plata(n.datos.costo)} en Impuestos y tasas, pendiente de pago.` : 'Sin costo: no se crea gasto.'], boton: 'Guardar' });
    if (!r) return '';
    const adj = await subir(iAdj);
    await llamar('guardarVehiculo')({ accion: 'tramite', id: x.id, datos, ...(adj ? { adjunto: adj } : {}), ...(n.datos.costo ? { gasto_id: nuevoId('EGR') } : {}) });
    v.cerrar(); avisar('Trámite registrado.'); return '';
  });
}

function asignarVehiculo(x) {
  const v = dialogo({ titulo: `Cambiar la asignación de ${x.dominio}`, sub: 'La asignación actual se cierra el día que empieza la nueva. El historial queda en la solapa Asignación y decide a qué estación van sus gastos.', boton: 'Guardar' });
  const iEst = lista2(IDS.map((id) => [id, NOMBRE[id]]), '', 'Elegí…'); const iDesde = fecha(hoy()); const iMot = texto('', 200, 'Opcional');
  v.cuerpo.append(grupo(campo('Nueva estación *', iEst), campo('Desde *', iDesde), campo('Motivo', iMot, 'cz-ancho')));
  v.alEnviar(async () => {
    const r0 = O.asignar(x.asignaciones && x.asignaciones.length ? x : { asignaciones: x.estacion_id ? [{ estacion: x.estacion_id, desde: '2000-01-01' }] : [] }, iEst.value, iDesde.value, iMot.value.trim()); if (r0.error) return r0.error;
    const r = await confirmar({ tipo: 'modificar', titulo: 'Cambiar la asignación', accion: `Vas a **asignar** ${x.dominio} a ${NOMBRE[iEst.value]} desde el ${ff(iDesde.value)}.`, registro: [['Antes', x.estacion || ''], ['Ahora', NOMBRE[iEst.value]]], consecuencias: ['Los gastos y las cuotas del seguro del vehículo desde esa fecha se imputan a la nueva estación.'], boton: 'Guardar' });
    if (!r) return '';
    await llamar('guardarVehiculo')({ accion: 'asignar', id: x.id, estacion_id: iEst.value, desde: iDesde.value, motivo: iMot.value.trim() });
    v.cerrar(); avisar('Asignación actualizada.'); return '';
  });
}

function darDeBaja(x) {
  const v = dialogo({ titulo: `Dar de baja ${x.dominio}`, sub: 'Vendido o dado de baja: no se borra. Conserva su historia (órdenes, VTV, trámites y pólizas) y deja de recibir datos nuevos.', boton: 'Seguir' });
  const iF = fecha(hoy(), { max: hoy() }); v.cuerpo.append(grupo(campo('Fecha de la baja *', iF)));
  const pol = O.polizaDeVehiculo(x.id, polizas() || [], hoy());
  const abiertas = ordenes().filter((o) => o.vehiculo_id === x.id && O.abierta(o));
  v.alEnviar(async () => {
    if (!O.esFecha(iF.value) || iF.value > hoy()) return 'Falta la fecha de la baja (no futura).';
    v.cerrar();
    await anular({ titulo: 'Dar de baja el vehículo', accion: `Vas a **dar de baja** ${x.dominio} desde el ${ff(iF.value)}.`, registro: [['Vehículo', `${x.dominio} · ${x.marca || ''} ${x.modelo || ''}`]],
      consecuencias: ['Queda «Vendido o dado de baja»: no se borra y conserva su historia.'],
      advertencias: [pol ? `Tiene la póliza ${pol.poliza} vigente: anulala desde la fecha de la baja en Administración › Seguros.` : '', abiertas.length ? `Tiene ${abiertas.length} orden${abiertas.length === 1 ? '' : 'es'} de trabajo abierta${abiertas.length === 1 ? '' : 's'}.` : ''].filter(Boolean),
      hacer: (motivo) => llamar('guardarVehiculo')({ accion: 'baja', id: x.id, fecha: iF.value, motivo }), listo: 'Vehículo dado de baja.' });
    return '';
  });
}

const SOLAPAS = ['Datos', 'Seguro', 'VTV', 'Trámites', 'Mantenimiento', 'Asignación'];
export function fichaVehiculo(id, solapa = 'Datos') {
  const x = vehiculos().find((y) => y.id === id); if (!x) return;
  const h = hoy(); const baja = x.estado === 'Vendido o dado de baja'; const p = puede() && !baja;
  const est = O.estadoVehiculo(x, ordenes());
  const v = dialogo({ titulo: `${x.dominio} · ${x.marca || ''} ${x.modelo || ''} ${x.anio || ''}`.trim(), sub: `${x.tipo || ''} · ${NOMBRE[O.estacionDeVehiculo(x, h)] || 'sin asignar'} · ${est}`, boton: 'Cerrar la ventana', ancho: true });
  const tabs = el('div', 'gs-subtabs fl-solapas'); tabs.setAttribute('role', 'tablist');
  const cuerpo = el('div', 'fl-solapa');
  const mostrar = (s) => {
    tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.textContent === s)));
    const k = [];
    if (s === 'Datos') {
      k.push(tabla(['Dato', 'Valor'], [['Dominio', x.dominio], ['Tipo', x.tipo], ['Marca y modelo', `${x.marca || ''} ${x.modelo || ''}`], ['Año', x.anio], ['Titular', x.titular], ['Motor', x.motor], ['Chasis', x.chasis], ['Responsable', x.responsable], ['Kilometraje', `${LB.N(x.km)} km`], ['Estado', est], ...(baja && x.baja ? [['Baja', `${ff(x.baja.fecha)} · ${x.baja.motivo}`]] : [])].filter(([, y]) => y != null && y !== '').map(([a, y]) => fila(a, String(y)))), enlaces(x.adjuntos));
      if (p) k.push(barra(boton('Modificar', 'gs-act', () => abrirVehiculo(x)), est === 'Fuera de servicio' ? boton('Volver a «En servicio»', 'gs-act', () => cambiarEstado(x, 'En servicio')) : est === 'En servicio' ? boton('Fuera de servicio', 'gs-act', () => cambiarEstado(x, 'Fuera de servicio')) : null, boton('Vendido o dado de baja', 'gs-act gs-act-rojo', () => darDeBaja(x))));
    } else if (s === 'Seguro') {
      const segs = polizas();
      const pol = segs ? O.polizaDeVehiculo(x.id, segs, h) : null;
      if (!segs) k.push(nota('Las pólizas se ven con el área Administración, que este perfil no tiene.'));
      else if (pol) k.push(tabla(['Dato', 'Valor'], [['Póliza', pol.poliza], ['Compañía', pol.compania], ['Ramo', pol.ramo], ['Vigencia', `${ff(pol.desde)} al ${ff(pol.hasta)}`], ['Estado', O.estadoPoliza(pol, h)], ['Prima', plata(pol.prima)]].map(([a, y]) => fila(a, String(y || '')))), enlaces(pol.adjuntos));
      else { k.push(el('p', 'lb-rojo fl-sin', 'Sin seguro vigente')); if (x.vto_seguro) k.push(nota(`La ficha tenía escrita la fecha ${ff(x.vto_seguro)} (de antes de la fase 7): sirve para buscar la póliza.`)); }
      k.push(nota('La póliza se carga y se modifica en Administración › Seguros (es la única fuente).'));
      const todas = (segs || []).filter((y) => (y.vehiculos || []).includes(x.id)).sort((a, b) => String(b.desde).localeCompare(String(a.desde)));
      if (todas.length) k.push(tabla(['Póliza', 'Ramo', 'Vigencia', 'Estado'], todas.map((y) => fila(y.poliza, y.ramo, `${ff(y.desde)} al ${ff(y.hasta)}`, chip(O.estadoPoliza(y, h))))));
      if (!segs) { /* sin acceso a Seguros */ } else if (!pol && edita('adm') && !baja) k.push(barra(boton('Cargar póliza', 'gs-btn', () => window.ERP.cargarPoliza({ vehiculo_id: x.id }))));
      else k.push(barra(boton('Ir a Seguros', 'gs-act', () => { v.cerrar(); ir('adm-seg'); })));
    } else if (s === 'VTV') {
      const vig = O.vtvVigente(x);
      k.push(nota(vig ? `VTV vigente: ${vig.resultado.toLowerCase()}, vence el ${ff(vig.vence)}.` : x.vto_vtv ? `Sin VTV registrada. La ficha tenía escrita la fecha ${ff(x.vto_vtv)}.` : 'Sin VTV registrada.'));
      k.push(tabla(['Fecha', 'Resultado', 'Vence', 'Planta', 'Oblea', ['Costo', 'gs-num'], 'Gasto', ''], (x.vtv || []).slice().reverse().map((t) => fila(ff(t.fecha), O.anulado(t) || t.estado_registro === 'Anulado' ? chip('Anulada', 'gris') : chip(t.resultado, COLOR[t.resultado]), ff(t.vence), t.planta || '', t.oblea || '', num(t.costo || ''), t.gasto_id || '', acciones(enlaces(t.adjuntos), p && t.estado_registro !== 'Anulado' ? boton('Anular', 'gs-act gs-act-rojo', () => anularItem(x, 'vtv', t)) : null))), 'Sin verificaciones registradas.'));
      if (p) k.push(barra(boton('Registrar VTV', 'gs-btn', () => registrarVTV(x))));
    } else if (s === 'Trámites') {
      k.push(tabla(['Trámite', 'Organismo', 'Fecha', 'Vence', 'Estado', ['Costo', 'gs-num'], 'Gasto', ''], (x.tramites || []).slice().reverse().map((t) => fila(t.tipo, t.organismo, ff(t.fecha), ff(t.vence), t.estado_registro === 'Anulado' ? chip('Anulado', 'gris') : chip(t.estado, COLOR[t.estado]), num(t.costo || ''), t.gasto_id || '', acciones(enlaces(t.adjuntos), p && t.estado_registro !== 'Anulado' ? boton('Anular', 'gs-act gs-act-rojo', () => anularItem(x, 'tramites', t)) : null))), 'Sin trámites registrados.'));
      if (p) k.push(barra(boton('Registrar trámite', 'gs-btn', () => registrarTramite(x))));
    } else if (s === 'Mantenimiento') {
      const t = O.totalesMantenimiento(x.id, ordenes(), h);
      const tiles = el('div', 'sp-tiles gs-tiles4'); tiles.append(tarjeta('Costo últimos 12 meses', plata(t.costo12)), tarjeta('Intervenciones', String(t.intervenciones)), tarjeta('Días en taller', String(t.diasTaller)));
      k.push(tiles, tablaOrdenes(ordenes().filter((o) => o.vehiculo_id === x.id).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))), h, 'Sin órdenes de trabajo de este vehículo.'));
      if (p) k.push(barra(boton('Nueva orden de trabajo', 'gs-btn', () => abrirOrden(null, { objeto: 'Vehículo', vehiculo_id: x.id }))));
    } else {
      const asig = (x.asignaciones && x.asignaciones.length ? x.asignaciones : x.estacion ? [{ estacion: x.estacion_id, desde: '', motivo: 'Asignación anterior a la fase 7' }] : []).slice().sort((a, b) => String(b.desde).localeCompare(String(a.desde)));
      k.push(tabla(['Estación', 'Desde', 'Hasta', 'Motivo'], asig.map((a) => fila(NOMBRE[a.estacion] || a.estacion || x.estacion || '', ff(a.desde), a.hasta ? ff(a.hasta) : 'actual', a.motivo || '')), 'Sin asignaciones.'));
      if (p) k.push(barra(boton('Cambiar asignación', 'gs-btn', () => asignarVehiculo(x))));
    }
    cuerpo.replaceChildren(...k);
  };
  SOLAPAS.forEach((s) => { const b = boton(s, 'gs-subtab'); b.setAttribute('role', 'tab'); b.onclick = () => mostrar(s); tabs.append(b); });
  v.cuerpo.append(tabs, cuerpo); mostrar(solapa);
  v.alEnviar(async () => { v.cerrar(); return ''; });
}
async function cambiarEstado(x, e) {
  const r = await confirmar({ tipo: 'modificar', titulo: 'Cambiar el estado', accion: `Vas a pasar ${x.dominio} a **«${e}»**.`, registro: [['Vehículo', x.dominio]], consecuencias: ['«En taller» no se elige: sale solo mientras haya una orden de trabajo en proceso.'], boton: 'Confirmar' });
  if (!r) return;
  try { await llamar('guardarVehiculo')({ accion: 'estado', id: x.id, estado: e }); avisar(`${x.dominio}: ${e}.`); } catch (ex) { avisar(ex.message, true); }
}
function anularItem(x, ls, t) {
  anular({ titulo: ls === 'vtv' ? 'Anular la VTV' : 'Anular el trámite', accion: `Vas a **anular** ${ls === 'vtv' ? 'la VTV' : `el trámite «${t.tipo}»`} del ${ff(t.fecha)} de ${x.dominio}.`, registro: [['Vehículo', x.dominio], ['Fecha', ff(t.fecha)], ['Costo', t.costo ? plata(t.costo) : 'Sin costo']],
    consecuencias: ['No se borra: queda «Anulado» con el motivo.', ...(t.gasto_id ? [`Su gasto ${t.gasto_id} también se anula (si ya tiene pagos, primero se anula el pago en Gastos).`] : [])],
    hacer: (motivo) => llamar('guardarVehiculo')({ accion: 'anular_item', id: x.id, lista: ls, item_id: t.id, motivo }), listo: 'Anulado.' });
}

/* ================= montaje ================= */
export function montarOperativo(ctx) {
  const dash = window.dash;
  llamar = (fn) => ctx.llamar(fn);
  window.ERP.cargarOrdenTrabajo = (pre) => abrirOrden(null, pre || {});
  window.ERP.fichaVehiculo = fichaVehiculo;

  /* ---------- Órdenes de Trabajo › Tablero ---------- */
  dash.draw('ot_tablero', (box) => {
    const h = hoy();
    const ab = ordenes().filter(O.abierta).filter((o) => window.ERP.enUnidad(o));
    const tiles = el('div', 'sp-tiles gs-tiles4');
    const venc = ab.filter((o) => O.vencidaOT(o, h)); const afecta = ab.filter((o) => o.afecta_ventas);
    tiles.append(tarjeta('Abiertas', String(ab.length), `${ab.filter((o) => o.estado === 'En espera').length} en espera`), tarjeta('Vencidas', String(venc.length), 'pasaron su fecha límite', venc.length ? 'lb-rojo' : ''),
      tarjeta('Prioridad alta', String(ab.filter((o) => o.prioridad === 'Alta').length)), tarjeta('Afectan las ventas', String(afecta.length), afecta.map((o) => o.estacion).filter(Boolean).join(', '), afecta.length ? 'lb-rojo' : ''));
    const porEst = tabla(['Estación', 'Abiertas', 'En proceso', 'En espera', 'Vencidas', 'Más vieja'], IDS.map((id) => { const ls = ab.filter((o) => o.estacion_id === id); const vieja = ls.slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))[0]; return fila(NOMBRE[id], String(ls.length), String(ls.filter((o) => o.estado === 'En proceso').length), String(ls.filter((o) => o.estado === 'En espera').length), String(ls.filter((o) => O.vencidaOT(o, h)).length), vieja ? `${ff(vieja.fecha)} (${O.dias(vieja.fecha, h)} días)` : ''); }));
    const urg = tablaOrdenes(ab.slice().sort(urgencia(h)).slice(0, 15), h, 'No hay órdenes abiertas.');
    box.replaceChildren(barra(puede() ? boton('Nueva orden', 'gs-btn', () => abrirOrden(null)) : null), tiles, el('h3', null, 'Por estación'), porEst, el('h3', null, 'Lo más urgente (vencidas, prioridad y antigüedad)'), urg);
  });

  /* ---------- Órdenes de Trabajo › Órdenes ---------- */
  const so = { q: '', estado: 'abiertas', objeto: '', lim: 0 };
  dash.draw('ot_ordenes', (box) => {
    const pintar = () => dash.draw('ot_ordenes'); const h = hoy();
    const ls = ordenes().filter((o) => window.ERP.enUnidad(o)).filter((o) => (so.estado === 'abiertas' ? O.abierta(o) : !so.estado || o.estado === so.estado) && (!so.objeto || o.objeto === so.objeto || (so.objeto === 'Vehículo' && o.vehiculo_id)) && coincide(so.q, o.numero, o.titulo, o.descripcion, o.responsable, o.dominio, o.estacion, o.sector, o.proveedor))
      .sort((a, b) => (so.estado === 'abiertas' ? urgencia(h)(a, b) : String(b.fecha || '').localeCompare(String(a.fecha || ''))));
    const iE = lista2([['abiertas', 'Abiertas'], ...O.ESTADOS_OT.map((e) => [e, e])], so.estado, 'Todas'); iE.setAttribute('aria-label', 'Filtrar por estado'); iE.onchange = () => { so.estado = iE.value; so.lim = 0; pintar(); };
    const iO = lista(O.OBJETOS, so.objeto, 'Estaciones y vehículos'); iO.setAttribute('aria-label', 'Filtrar por objeto'); iO.onchange = () => { so.objeto = iO.value; so.lim = 0; pintar(); };
    const { ver, pie } = tramo(ls, so, pintar);
    box.replaceChildren(barra(puede() ? boton('Nueva orden', 'gs-btn', () => abrirOrden(null)) : null, buscador(so, pintar, 'Buscar número, título, dominio…'), iE, iO), tablaOrdenes(ver, h, 'Ninguna orden coincide con el filtro.'), pie || '');
  });

  /* ---------- Flota › Vehículos ---------- */
  const sv = { q: '', bajas: false, lim: 0 };
  dash.draw('fl_vehiculos', (box) => {
    const pintar = () => dash.draw('fl_vehiculos'); const h = hoy();
    const ots = ordenes(); const seg = polizas(); const veSeg = !!seg;
    const todos = vehiculos().map((x) => ({ ...x, _est: O.estadoVehiculo(x, ots), _pol: veSeg ? O.polizaDeVehiculo(x.id, seg, h) : null, _vtv: O.vtvVigente(x), _e: O.estacionDeVehiculo(x, h) }));
    const act = todos.filter((x) => x._est !== 'Vendido o dado de baja');
    const tiles = el('div', 'sp-tiles gs-tiles4');
    const sinP = veSeg ? act.filter((x) => !x._pol) : [];
    tiles.append(tarjeta('En servicio', String(act.filter((x) => x._est === 'En servicio').length)), tarjeta('En taller', String(act.filter((x) => x._est === 'En taller').length), 'con una orden en proceso'), tarjeta('Fuera de servicio', String(act.filter((x) => x._est === 'Fuera de servicio').length)), veSeg ? tarjeta('Sin seguro vigente', String(sinP.length), sinP.slice(0, 4).map((x) => x.dominio).join(', '), sinP.length ? 'lb-rojo' : '') : tarjeta('Sin seguro vigente', '—', 'se ve con Administración'));
    const ls = todos.filter((x) => (sv.bajas || x._est !== 'Vendido o dado de baja') && window.ERP.enUnidad({ estacion: NOMBRE[x._e] || x.estacion }) && coincide(sv.q, x.dominio, x.marca, x.modelo, x.responsable, x.tipo)).sort((a, b) => String(a.dominio).localeCompare(String(b.dominio)));
    const { ver, pie } = tramo(ls, sv, pintar);
    const t = tabla(['Dominio', 'Vehículo', 'Estación', 'Responsable', 'Kilometraje', 'Seguro', 'VTV', 'Estado', ''], ver.map((x) => fila(el('b', null, x.dominio), `${x.tipo || ''} · ${x.marca || ''} ${x.modelo || ''} ${x.anio || ''}`, NOMBRE[x._e] || x.estacion || '', x.responsable || '', `${LB.N(x.km)} km`,
      !veSeg ? '—' : x._pol ? `${x._pol.compania || ''} · hasta ${ff(x._pol.hasta)}` : chip('Sin seguro vigente', 'rojo'), x._vtv ? `vence ${ff(x._vtv.vence)}` : chip('Sin VTV', 'amarillo'), chip(x._est, COLOR[x._est]), acciones(boton('Ficha', 'gs-act', () => fichaVehiculo(x.id))))), 'Todavía no hay vehículos en la flota.');
    const bajas = entrada('checkbox', { checked: sv.bajas }); bajas.onchange = () => { sv.bajas = bajas.checked; pintar(); }; const lB = el('label', 'imp-chk'); lB.append(bajas, document.createTextNode(' Mostrar los dados de baja'));
    box.replaceChildren(tiles, barra(puede() ? boton('Agregar vehículo', 'gs-btn', () => abrirVehiculo(null)) : null, buscador(sv, pintar, 'Buscar dominio, marca, responsable…'), lB), t, pie || '');
  });

  /* ---------- Flota › Vencimientos ---------- */
  dash.draw('fl_venc', (box) => {
    const h = hoy();
    const segs = polizas();
    const ag = O.agendaFlota({ flota: vehiculos(), seguros: segs || [], ordenes: ordenes() }, h);
    const items = ag.items; const sinPoliza = segs ? ag.sinPoliza : [];
    const ls = items.filter((x) => window.ERP.enUnidad({ estacion: x.estacion }));
    const tiles = el('div', 'sp-tiles gs-tiles4'); const c = (n) => ls.filter((x) => x.nivel === n).length;
    tiles.append(tarjeta('Vencidos', String(c('rojo')), '', c('rojo') ? 'lb-rojo' : ''), tarjeta('Por vencer (30 días)', String(c('amarillo'))), tarjeta('Al día', String(c('verde'))), segs ? tarjeta('Sin póliza', String(sinPoliza.length), 'figuran abajo', sinPoliza.length ? 'lb-rojo' : '') : tarjeta('Sin póliza', '—', 'se ve con Administración'));
    const t = tabla(['Vence', 'Dominio', 'Qué', 'Estación', 'Responsable', 'Situación', ''], ls.map((x) => fila(x.fecha ? ff(x.fecha) : '—', x.dominio, x.que, x.estacion, x.responsable, chip(...(NIVEL[x.nivel] || ['—', 'gris'])), acciones(boton('Ficha', 'gs-act', () => fichaVehiculo(x.vehiculo_id, x.tipo === 'VTV' ? 'VTV' : x.tipo === 'Póliza' ? 'Seguro' : x.tipo === 'Servicio' ? 'Mantenimiento' : 'Trámites'))))), 'Nada para vencer en la flota.');
    const kids = [nota('Sale sola de las fichas: VTV, póliza (de Administración › Seguros), trámites y próximo servicio. La póliza de un vehículo figura también en Administración › Vencimientos legales.'), tiles, t];
    if (sinPoliza.length) {
      const cj = el('div', 'sp-card lb-aviso sp-gap'); cj.append(el('h3', null, 'Vehículos sin póliza vigente'), nota('Ningún vehículo queda sin su fecha de seguro: o tiene póliza, o figura acá. La fecha «escrita» es la que tenía la ficha antes.'));
      cj.append(tabla(['Dominio', 'Fecha escrita antes', ''], sinPoliza.map((x) => fila(x.dominio, x.escrita ? ff(x.escrita) : '—', acciones(edita('adm') ? boton('Cargar póliza', 'gs-act', () => window.ERP.cargarPoliza({ vehiculo_id: x.vehiculo_id })) : null)))));
      kids.push(cj);
    }
    box.replaceChildren(...kids);
  });

  /* ---------- Flota › Mantenimientos ---------- */
  const sm = { q: '', lim: 0 };
  dash.draw('fl_mant', (box) => {
    const pintar = () => dash.draw('fl_mant'); const h = hoy();
    const ls = ordenes().filter((o) => o.objeto === 'Vehículo' || o.vehiculo_id).filter((o) => window.ERP.enUnidad(o) && coincide(sm.q, o.numero, o.titulo, o.dominio, o.proveedor, o.responsable)).sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
    const { ver, pie } = tramo(ls, sm, pintar);
    const hechas = ls.filter(O.terminada); const desde = O.sumarMeses(h, -12);
    const tiles = el('div', 'sp-tiles gs-tiles4'); tiles.append(tarjeta('Abiertas', String(ls.filter(O.abierta).length)), tarjeta('Hechas', String(hechas.length)), tarjeta('Costo últimos 12 meses', plata(hechas.filter((o) => (o.fecha_fin || o.fecha) >= desde).reduce((s, o) => s + LB.N(o.costo_real), 0))));
    const kids = [nota('Un mantenimiento es una orden de trabajo de un vehículo: se abre, se finaliza con su costo real y crea su gasto en Mantenimiento.'), tiles,
      barra(puede() ? boton('Nuevo mantenimiento', 'gs-btn', () => abrirOrden(null, { objeto: 'Vehículo', tipo: 'Mantenimiento preventivo' })) : null, buscador(sm, pintar, 'Buscar dominio, taller…')), tablaOrdenes(ver, h, 'Sin mantenimientos.'), pie || ''];
    const P = window.ERP_PERMISOS;
    if (P && P.admin) kids.push(barra(boton('Convertir los mantenimientos cargados antes', 'gs-act', async () => {
      const r = await confirmar({ tipo: 'modificar', titulo: 'Convertir los mantenimientos', accion: 'Vas a **convertir** cada mantenimiento cargado antes de la fase 7 en una orden de trabajo (con el mismo código).', registro: [],
        consecuencias: ['Los mantenimientos no se borran: quedan congelados y marcados con la orden que los reemplaza.', 'Se comparan la cantidad y el costo total antes y después: tienen que ser iguales.', 'No crea gastos: lo que ya estaba pagado sigue en Gastos como estaba.'], boton: 'Convertir' });
      if (!r) return;
      try { const x = await llamar('convertirMantenimientos')({}); avisar(`Convertidos: ${x.convertidas}. Antes ${x.antes.cantidad} por ${plata(x.antes.costo)}; después ${x.despues.cantidad} por ${plata(x.despues.costo)}${x.iguales ? ' — coinciden.' : ' — NO coinciden: revisar.'}`, !x.iguales); } catch (ex) { avisar(ex.message, true); }
    })));
    box.replaceChildren(...kids);
  });
}
