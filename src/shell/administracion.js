/**
 * Administración (reingeniería, fase 7): Seguros, Habilitaciones y Normativa y Vencimientos legales.
 *
 * - Seguros es la única fuente de una póliza: se carga acá, en un solo formulario, y la leen la ficha del vehículo,
 *   las dos agendas (Vencimientos legales y Flota › Vencimientos) y Gastos (una cuota = un gasto del rubro Seguros).
 *   Lo escribe solo el servidor (guardarPoliza).
 * - Habilitaciones: un permiso por tipo y por estación, con su matriz (guardarHabilitacion).
 * - Vencimientos legales: no tiene formulario; es la agenda calculada de documentos, trámites, contratos, pólizas y
 *   habilitaciones. Los vencimientos cargados a mano antes se revisan uno por uno (revisarVencimiento).
 * - Documentos, Trámites y Contratos siguen en el formulario general: acá se les agregan las revisiones de la fase 7.
 * Las reglas están en functions/lib/operativo.js (las mismas que usa el servidor).
 */
import * as O from '../../functions/lib/operativo.js';
import { IDS, NOMBRE } from '../../functions/lib/estaciones.js';
import { LB, el, filas, avisar, ff, hoy, plata, edita, nuevoId, coincide, campo, entrada, numero, fecha, texto, lista, grupo, nota, boton, chip, enlaces,
  tabla, fila, num, acciones, tramo, tarjeta, dialogo, subir, archivo, anular, terceroCtl, barra, buscador } from './libro-ui.js';

let llamar = () => { throw new Error('sin servidor'); };
const confirmar = (o) => window.ERP.confirmar(o);
const puede = () => edita('adm');
const ir = (sub) => { const E = window.ERP; if (E && E.abrir) E.abrir((E.modDe && E.modDe(sub)) || null, sub, true); };
const COLOR = { Vigente: 'verde', 'Por vencer': 'amarillo', Vencida: 'rojo', Anulada: 'gris', Renovada: 'azul', Futura: 'azul', 'En renovación': 'naranja', 'Sin vencimiento': 'azul', Pendiente: 'amarillo', Pagada: 'verde', 'Pagada en parte': 'naranja' };
const NIVEL = { rojo: ['Vencido', 'rojo'], amarillo: ['Por vencer', 'amarillo'], verde: ['Al día', 'verde'] };
// un perfil que no lee un área no la pide: así ningún total ni lista queda armado con datos a medias
const lee = (ds) => !window.ERP_PERMISOS || window.ERP_PERMISOS.lee(ds);
const vehiculos = () => (lee('flota') ? filas('flota').filter((v) => !O.anulado(v)) : []);
const activos = () => vehiculos().filter((v) => v.estado !== 'Vendido o dado de baja');
const cuotasDe = (p) => (lee('egresos') ? filas('egresos').filter((g) => g.origen === 'Póliza' && g.origen_id === p.id) : []);
const mesesEntre = (a, b) => Math.max(1, Math.round(O.dias(a, b) / 30.44));
const lista2 = (ops, valor, vacio) => { const s = el('select', 'dash-select'); if (vacio != null) s.add(new Option(vacio, '')); ops.forEach(([v, t]) => s.add(new Option(t, v))); s.value = valor || ''; return s; };
const marcas = (ops, elegidas, leyenda) => {
  const set = new Set(elegidas || []);
  const f = el('fieldset', 'imp-caja lb-destinos'); f.append(el('legend', null, leyenda));
  const caja = el('div', 'imp-est'); f.append(caja);
  ops.forEach(([v, t]) => { const l = el('label', 'imp-chk'); const c = entrada('checkbox', { value: v, checked: set.has(v) }); c.onchange = () => { if (c.checked) set.add(v); else set.delete(v); }; l.append(c, document.createTextNode(` ${t}`)); caja.append(l); });
  return { nodo: f, valores: () => ops.map(([v]) => v).filter((v) => set.has(v)) };
};

/* ================= SEGUROS ================= */
/**
 * Alta, modificación o renovación de una póliza. `modo`: 'alta' | 'modificar' | 'renovar'.
 * `pre`: datos para empezar (desde la ficha del vehículo: { vehiculo_id }).
 */
export function abrirPoliza(p, modo = p ? 'modificar' : 'alta', pre = {}) {
  const ren = modo === 'renovar';
  const base = p || {};
  const pagadas = modo === 'modificar' ? cuotasDe(base).filter((g) => LB.vale(g) && LB.pagadoGasto(g) > 0.005).length : 0;
  const v = dialogo({ titulo: ren ? `Renovar la póliza ${base.poliza}` : modo === 'modificar' ? `Modificar la póliza ${base.poliza}` : 'Cargar una póliza',
    sub: ren ? 'La renovación empieza el día que termina la anterior y lleva su propio número de póliza y su PDF. La anterior queda «Renovada».'
      : 'Una póliza se carga una sola vez, acá. Sus cuotas pasan solas a Gastos (rubro Seguros) y la póliza aparece en la ficha del vehículo y en las dos agendas.', boton: ren ? 'Renovar' : 'Guardar', ancho: true });
  const comp = terceroCtl('proveedores', { valor: base.compania_id || '', rotulo: 'Compañía de seguros *' });
  const iPol = texto(ren ? '' : base.poliza, 40, ren ? 'Número de la renovación' : 'Número de póliza');
  const iRamo = lista(O.RAMOS, base.ramo || '', 'Elegí…');
  const iBien = lista(O.BIENES, base.bien || (pre.vehiculo_id ? 'Vehículo' : ''), 'Elegí…');
  if (pre.vehiculo_id && !base.ramo) iRamo.value = 'Automotor';
  const vehs = marcas(activos().map((x) => [x.id, `${x.dominio} · ${x.marca || ''} ${x.modelo || ''}`.trim()]), base.vehiculos || (pre.vehiculo_id ? [pre.vehiculo_id] : []), 'Vehículos que cubre *');
  if (!activos().length) vehs.nodo.append(nota('No hay vehículos en la flota: se cargan en Flota y Vehículos › Vehículos.'));
  const ests = marcas(IDS.map((id) => [id, NOMBRE[id]]), base.estaciones || [], 'Estaciones que cubre *');
  const iEstP = lista2(IDS.map((id) => [id, NOMBRE[id]]), base.estacion_elegida || '', 'Elegí…');
  const cEstP = campo('Estación a la que se imputa *', iEstP);
  const desde0 = ren ? base.hasta : base.desde || '';
  const iDesde = fecha(desde0); if (ren) iDesde.readOnly = true;
  const iHasta = fecha(ren ? O.sumarMeses(base.hasta, mesesEntre(base.desde, base.hasta)) : base.hasta || '');
  const iSuma = numero(ren ? '' : base.suma);
  const iPrima = numero(ren ? '' : base.prima);
  const cuotas0 = Array.isArray(base.cuotas) ? base.cuotas : [];
  const iCant = numero(ren || !cuotas0.length ? '' : cuotas0.length, { step: '1', min: '1', max: String(O.MAX_CUOTAS) });
  const iPrimer = fecha(ren ? '' : (cuotas0[0] || {}).vence || '');
  const iImp = numero(ren || !cuotas0.length ? '' : cuotas0[0].importe, { placeholder: 'Vacío: partes iguales' });
  const iDet = texto(base.detalle, 200, 'Opcional: coberturas, franquicia, endoso…');
  const iResp = texto(base.responsable, 80, 'Quién la sigue');
  const iAdj = archivo(); iAdj.accept = 'application/pdf,image/*';
  const plan = el('p', 'tu-ya lb-suma'); plan.setAttribute('role', 'status');
  const verPlan = () => {
    if (!iCant.value || !iPrimer.value || !iPrima.value) { plan.textContent = 'Completá la prima, la cantidad de cuotas y el primer vencimiento para ver el plan.'; return; }
    const r = O.planCuotas({ cantidad: Number(iCant.value), primer: iPrimer.value, importe: iImp.value, prima: Number(iPrima.value) });
    plan.textContent = r.error ? r.error : `Plan: ${r.cuotas.length} cuota${r.cuotas.length === 1 ? '' : 's'} mensual${r.cuotas.length === 1 ? '' : 'es'} — ${r.cuotas.map((c) => `${ff(c.vence)} ${plata(c.importe)}`).join(' · ')}`;
  };
  [iCant, iPrimer, iImp, iPrima].forEach((x) => x.addEventListener('input', verPlan));
  const mostrar = () => { vehs.nodo.hidden = iBien.value !== 'Vehículo'; ests.nodo.hidden = iBien.value !== 'Estación'; cEstP.hidden = iBien.value !== 'Personal'; };
  iBien.addEventListener('change', mostrar);
  v.cuerpo.append(grupo(comp.nodo, campo('Número de póliza *', iPol), campo('Ramo *', iRamo), campo('Qué asegura *', iBien)), vehs.nodo, ests.nodo, grupo(cEstP),
    grupo(campo('Vigencia desde *', iDesde), campo('Vigencia hasta *', iHasta), campo('Suma asegurada', iSuma), campo('Prima total *', iPrima)),
    grupo(campo('Cantidad de cuotas *', iCant), campo('Vence la primera *', iPrimer), campo('Importe de cada cuota', iImp)), plan,
    grupo(campo('Detalle', iDet, 'cz-ancho'), campo('Responsable', iResp), campo(modo === 'modificar' ? 'Agregar un PDF (opcional)' : 'Póliza en PDF *', iAdj)));
  if (pagadas) v.cuerpo.prepend(nota(`Esta póliza tiene ${pagadas === 1 ? 'una cuota pagada' : `${pagadas} cuotas pagadas`}: solo se pueden cambiar el detalle, el responsable, la suma asegurada y agregar un PDF. Si quedó mal, se anula desde una fecha y se carga de nuevo.`, 'lb-aviso'));
  mostrar(); verPlan();
  v.alEnviar(async () => {
    const c = comp.ficha(); if (!c) return 'Elegí la compañía (si no está, dala de alta en Proveedores).';
    const datos = { compania_id: c.id, poliza: iPol.value.trim(), ramo: iRamo.value, bien: iBien.value, vehiculos: vehs.valores(), estaciones: ests.valores(), estacion_id: iEstP.value,
      desde: iDesde.value, hasta: iHasta.value, suma: iSuma.value, prima: iPrima.value === '' ? '' : Number(iPrima.value), cuotas_cantidad: Number(iCant.value), primer_vence: iPrimer.value,
      cuota_importe: iImp.value === '' ? '' : Number(iImp.value), detalle: iDet.value.trim(), responsable: iResp.value.trim() };
    const n = O.normalizarPoliza(datos); if (n.error) return n.error;
    if (datos.bien === 'Personal' && !datos.estacion_id) return 'Elegí la estación a la que se imputa la póliza del personal.';
    if (ren && datos.desde !== base.hasta) return `La renovación empieza el ${ff(base.hasta)}, el día que termina la anterior.`;
    const otras = filas('seguros').filter((x) => x.id !== base.id);
    const ch = O.choquesPoliza({ ...n.datos, id: ren ? '' : base.id }, otras.filter((x) => !(ren && x.id === base.id)));
    if (ch.length) return `Ese vehículo ya tiene la póliza ${ch[0].poliza} del ramo ${datos.ramo} vigente del ${ff(ch[0].desde)} al ${ff(ch[0].hasta)}: no puede tener dos el mismo día.`;
    if (modo !== 'modificar' && !(iAdj.files && iAdj.files[0])) return 'Adjuntá la póliza (el PDF): es obligatoria.';
    const cubre = datos.bien === 'Vehículo' ? datos.vehiculos.map((id) => (vehiculos().find((x) => x.id === id) || {}).dominio || id).join(', ') : datos.bien === 'Estación' ? datos.estaciones.map((id) => NOMBRE[id]).join(', ') : `Personal (${NOMBRE[datos.estacion_id]})`;
    const r = await confirmar({ tipo: modo === 'modificar' ? 'modificar' : 'agregar', titulo: ren ? 'Renovar la póliza' : modo === 'modificar' ? 'Modificar la póliza' : 'Cargar la póliza',
      accion: `Vas a **${ren ? 'renovar' : modo === 'modificar' ? 'modificar' : 'cargar'}** la póliza ${datos.poliza} de ${c.razon_social}.`,
      registro: [['Compañía', c.razon_social], ['Póliza', datos.poliza], ['Ramo', datos.ramo], ['Cubre', cubre], ['Vigencia', `${ff(datos.desde)} al ${ff(datos.hasta)}`], ['Prima', plata(n.datos.prima)], ['Cuotas', `${n.datos.cuotas.length}: ${n.datos.cuotas.map((x) => `${ff(x.vence)} ${plata(x.importe)}`).join(' · ')}`]],
      consecuencias: [`Cada cuota queda como un gasto pendiente en Gastos (rubro Seguros, origen «Póliza»), con su vencimiento. Se pagan ahí.`, modo === 'modificar' ? 'Si cambian la vigencia, la prima, las cuotas o lo que cubre, las cuotas anteriores se anulan y se arman de nuevo.' : 'La póliza aparece en la ficha del vehículo y en las agendas de vencimientos.', ...(ren ? [`La póliza ${base.poliza} queda «Renovada».`] : [])],
      boton: ren ? 'Renovar' : 'Guardar' });
    if (!r) return '';
    const adj = await subir(iAdj);
    const res = await llamar('guardarPoliza')({ accion: modo, id: modo === 'modificar' ? base.id : nuevoId('SEG'), ...(ren ? { renueva_a: base.id } : {}), datos, ...(adj ? { adjunto: adj } : {}) });
    v.cerrar();
    avisar(res && res.cambio === 'datos' ? 'Póliza actualizada (sin cambios en las cuotas).' : `Póliza guardada: ${res && res.cuotas ? `${res.cuotas} cuota${res.cuotas === 1 ? '' : 's'} en Gastos` : 'listo'}.`);
    return '';
  });
}

function anularPoliza(p) {
  const v = dialogo({ titulo: `Anular la póliza ${p.poliza}`, sub: 'Se anula desde una fecha: las cuotas que vencen desde ese día quedan anuladas en Gastos. Las cuotas pagadas no se tocan.', boton: 'Seguir' });
  const iDesde = fecha(O.esFecha(p.desde) && p.desde > hoy() ? p.desde : hoy(), { min: p.desde, max: p.hasta });
  const caen = () => cuotasDe(p).filter((g) => LB.vale(g) && String(g.vence || g.fecha) >= (iDesde.value < p.desde ? p.desde : iDesde.value));
  const info = el('p', 'tu-ya'); const pinta = () => { const c = caen(); info.textContent = `Se anulan ${c.length} cuota${c.length === 1 ? '' : 's'} por ${plata(c.reduce((s, g) => s + LB.N(g.importe), 0))}.`; };
  iDesde.addEventListener('input', pinta); pinta();
  v.cuerpo.append(grupo(campo('Anular desde *', iDesde)), info);
  v.alEnviar(async () => {
    if (!O.esFecha(iDesde.value)) return 'Falta la fecha desde la que se anula.';
    const c = caen();
    const paga = c.find((g) => LB.pagadoGasto(g) > 0.005);
    if (paga) return `La cuota que vence el ${ff(paga.vence || paga.fecha)} ya tiene pagos: elegí una fecha posterior o anulá antes ese pago en Gastos.`;
    v.cerrar();
    await anular({ titulo: 'Anular la póliza', accion: `Vas a **anular** la póliza ${p.poliza} (${p.compania || ''}) desde el ${ff(iDesde.value)}.`,
      registro: [['Póliza', `${p.poliza} · ${p.ramo}`], ['Cubre', p.cubre || ''], ['Vigencia', `${ff(p.desde)} al ${ff(p.hasta)}`], ['Cuotas que se anulan', `${c.length} (${plata(c.reduce((s, g) => s + LB.N(g.importe), 0))})`]],
      consecuencias: ['La póliza no se borra: queda «Anulada» con el motivo y deja de cubrir desde esa fecha.', 'Si cubría un vehículo, la ficha muestra «Sin seguro vigente» desde esa fecha.'],
      hacer: (motivo) => llamar('guardarPoliza')({ accion: 'anular', id: p.id, desde: iDesde.value, motivo }), listo: 'Póliza anulada.' });
    return '';
  });
}

function verCuotas(p) {
  const v = dialogo({ titulo: `Cuotas de la póliza ${p.poliza}`, sub: 'Cada cuota es un gasto en Gastos (rubro Seguros). Se pagan desde Gastos; acá solo se ven.', boton: 'Ir a Gastos', ancho: true });
  const gs = cuotasDe(p);
  v.cuerpo.append(tabla(['Cuota', 'Vence', ['Importe', 'gs-num'], 'Gasto', 'Estado'], (p.cuotas || []).map((c) => { const g = gs.find((x) => x.id === c.gasto_id); return fila(String(c.n), ff(c.vence), num(c.importe), c.gasto_id || '', lee('egresos') ? chip(O.estadoCuota(c, g)) : '—'); }), 'La póliza no tiene cuotas.'), enlaces(p.adjuntos));
  v.alEnviar(async () => { v.cerrar(); ir('fin-egresos'); return ''; });
}

/* ================= HABILITACIONES ================= */
export function abrirHabilitacion(h, pre = {}) {
  const base = h || pre;
  const v = dialogo({ titulo: h ? `Modificar: ${h.tipo} · ${NOMBRE[h.estacion] || ''}` : 'Cargar un permiso', sub: 'Un permiso por tipo y por estación. Si no vence, se marca «Sin vencimiento» con el motivo. «En renovación» pide el trámite.', boton: 'Guardar', ancho: true });
  const iEst = lista2(IDS.map((id) => [id, NOMBRE[id]]), base.estacion || '', 'Elegí…');
  const iTipo = lista(O.TIPOS_HAB, base.tipo || '', 'Elegí…');
  const iOrg = texto(base.organismo, 80, 'Municipalidad, Bomberos, OPDS…');
  const iNum = texto(base.numero, 60, 'Opcional');
  const iOtor = fecha(base.otorgada || '', { max: hoy() });
  const iVence = fecha(base.vence || '');
  const iSin = entrada('checkbox', { checked: !!base.sin_vencimiento });
  const iMotSin = texto(base.motivo_sin_vencimiento, 200, 'Por qué no vence');
  const iResp = texto(base.responsable, 80);
  const iRen = entrada('checkbox', { checked: !!base.en_renovacion });
  const tramites = filas('tramites').filter((t) => !O.anulado(t) && t.estado !== 'Terminado');
  const iTra = lista2(tramites.map((t) => [t.id, `${t.titulo || t.id}${t.organismo ? ` (${t.organismo})` : ''}`]), base.tramite_id || '', tramites.length ? 'Elegí el trámite…' : 'No hay trámites abiertos: cargalo en Trámites');
  const iObs = texto(base.observaciones, 300, 'Opcional');
  const iAdj = archivo(); iAdj.accept = 'application/pdf,image/*';
  const lSin = el('label', 'imp-chk'); lSin.append(iSin, document.createTextNode(' Sin vencimiento'));
  const lRen = el('label', 'imp-chk'); lRen.append(iRen, document.createTextNode(' En renovación'));
  const cVence = campo('Vence *', iVence); const cMot = campo('Motivo *', iMotSin, 'cz-ancho'); const cTra = campo('Trámite de la renovación *', iTra, 'cz-ancho');
  const mostrar = () => { cVence.hidden = iSin.checked; cMot.hidden = !iSin.checked; cTra.hidden = !iRen.checked; };
  iSin.onchange = mostrar; iRen.onchange = mostrar;
  v.cuerpo.append(grupo(campo('Estación *', iEst), campo('Tipo de permiso *', iTipo), campo('Organismo *', iOrg), campo('Número', iNum)),
    grupo(campo('Otorgado el *', iOtor), cVence, lSin, cMot), grupo(campo('Responsable *', iResp), lRen, cTra), grupo(campo('Observaciones', iObs, 'cz-ancho'), campo(h ? 'Agregar un archivo (opcional)' : 'Permiso (PDF o foto) *', iAdj)));
  mostrar();
  v.alEnviar(async () => {
    const datos = { estacion: iEst.value, tipo: iTipo.value, organismo: iOrg.value.trim(), numero: iNum.value.trim(), otorgada: iOtor.value, vence: iSin.checked ? '' : iVence.value, sin_vencimiento: iSin.checked, motivo_sin_vencimiento: iMotSin.value.trim(), responsable: iResp.value.trim(), en_renovacion: iRen.checked, tramite_id: iRen.checked ? iTra.value : '', observaciones: iObs.value.trim() };
    const n = O.normalizarHabilitacion(datos); if (n.error) return n.error;
    if (!h && !(iAdj.files && iAdj.files[0])) return 'Adjuntá el permiso (PDF o foto): es obligatorio.';
    const ya = !h && filas('habilitaciones').find((x) => !O.anulado(x) && x.estacion === datos.estacion && x.tipo === datos.tipo);
    const r = await confirmar({ tipo: h ? 'modificar' : 'agregar', titulo: h ? 'Modificar el permiso' : 'Cargar el permiso', accion: `Vas a **${h ? 'modificar' : 'cargar'}** el permiso «${datos.tipo}» de ${NOMBRE[datos.estacion]}.`,
      registro: [['Estación', NOMBRE[datos.estacion]], ['Tipo', datos.tipo], ['Organismo', datos.organismo], ['Otorgado', ff(datos.otorgada)], ['Vence', datos.sin_vencimiento ? `Sin vencimiento: ${datos.motivo_sin_vencimiento}` : ff(datos.vence)], ['Responsable', datos.responsable]],
      consecuencias: ['Aparece en la matriz de Habilitaciones y en Vencimientos legales (con aviso 60 días antes).'], advertencias: ya ? [`${NOMBRE[datos.estacion]} ya tiene un permiso «${datos.tipo}» (otorgado el ${ff(ya.otorgada)}). La matriz muestra el más nuevo; el anterior se puede anular.`] : [], boton: 'Guardar' });
    if (!r) return '';
    const adj = await subir(iAdj);
    await llamar('guardarHabilitacion')({ accion: h ? 'modificar' : 'alta', id: h ? h.id : nuevoId('HAB'), datos, ...(adj ? { adjunto: adj } : {}) });
    v.cerrar(); avisar('Permiso guardado.'); return '';
  });
}

/* ================= VENCIMIENTOS MANUALES: revisión uno por uno ================= */
const COL_NOMBRE = { contratos: 'Contrato', seguros: 'Póliza', habilitaciones: 'Habilitación', tramites: 'Trámite', societaria: 'Documento societario' };
const textoDe = (col, r) => (col === 'seguros' ? `${r.poliza} · ${r.ramo} · ${r.compania || ''}` : col === 'habilitaciones' ? `${r.tipo} · ${NOMBRE[r.estacion] || ''}` : col === 'contratos' ? `${r.objeto || r.id}${r.contraparte ? ` · ${r.contraparte}` : ''}` : `${r.titulo || r.descripcion || r.id}`);
function revisarManual(vm) {
  const v = dialogo({ titulo: 'Revisar un vencimiento cargado a mano', sub: 'Vinculalo al registro de donde sale (el contrato, la póliza, el permiso, el trámite o el documento) o explicá por qué no tiene origen. No se borra.', boton: 'Guardar la revisión', ancho: true });
  const dest = O.DESTINO_MANUAL[vm.tipo] || O.DESTINO_MANUAL.Otro;
  v.cuerpo.append(nota(`«${vm.titulo || vm.concepto || vm.id}» · ${vm.tipo || 'Otro'} · ${ff(String(vm.fecha || '').slice(0, 10))}${vm.estacion ? ` · ${vm.estacion}` : ''}. Lo de este tipo va en: ${dest}.`));
  const iCol = lista2(Object.entries(COL_NOMBRE), O.COLECCIONES_ORIGEN[vm.tipo] || '', 'Sin origen: lo explico');
  const iReg = el('select', 'dash-select');
  const iExp = texto(vm.explicacion, 400, 'Ej.: era un recordatorio de un pago que ya se cargó en Gastos');
  const cReg = campo('Registro de origen *', iReg, 'cz-ancho'); const cExp = campo('Explicación (al menos 10 letras) *', iExp, 'cz-ancho');
  const pintar = () => {
    const col = iCol.value; cReg.hidden = !col; cExp.hidden = !!col;
    iReg.replaceChildren(new Option('Elegí…', ''));
    if (col) filas(col).filter((r) => !O.anulado(r)).sort((a, b) => textoDe(col, a).localeCompare(textoDe(col, b))).forEach((r) => iReg.add(new Option(textoDe(col, r), r.id)));
    if (vm.vinculo && vm.vinculo.col === col) iReg.value = vm.vinculo.id;
  };
  iCol.onchange = pintar; pintar();
  v.cuerpo.append(grupo(campo('Sale de', iCol)), grupo(cReg, cExp));
  v.alEnviar(async () => {
    const col = iCol.value;
    if (col && !iReg.value) return `Elegí ${COL_NOMBRE[col].toLowerCase()} de donde sale (si todavía no está cargado, cargalo primero en su lugar).`;
    if (!col && iExp.value.trim().length < O.MOTIVO_MIN) return 'Escribí la explicación (al menos 10 letras).';
    const r = await confirmar({ tipo: 'modificar', titulo: 'Guardar la revisión', accion: `Vas a **marcar como revisado** el vencimiento «${vm.titulo || vm.id}».`,
      registro: [['Vencimiento', `${vm.id} · ${ff(String(vm.fecha || '').slice(0, 10))}`], col ? ['Vinculado a', `${COL_NOMBRE[col]}: ${iReg.selectedOptions[0].text}`] : ['Explicación', iExp.value.trim()]],
      consecuencias: ['Deja de avisar como «cargado a mano, sin revisar». La fecha la toma ahora el registro de origen (o ya no hace falta).', 'El vencimiento no se borra: queda en el historial con la revisión.'], boton: 'Guardar' });
    if (!r) return '';
    await llamar('revisarVencimiento')(col ? { id: vm.id, vinculo: { col, id: iReg.value } } : { id: vm.id, explicacion: iExp.value.trim() });
    v.cerrar(); avisar('Revisión guardada.'); return '';
  });
}

/* ================= formulario general: Documentos, Trámites y Contratos ================= */
function revisionesDelFormulario() {
  const E = window.ERP; E.antes = E.antes || {};
  const valida = (m) => { const e = new Error(`No se guardó: ${m}`); e.code = 'validacion'; throw e; };
  const sobre = (ds, fn) => { const previo = E.antes[ds]; E.antes[ds] = (fila, prev, edicion, extra = {}) => { if (previo) previo(fila, prev, edicion, extra); const m = fn({ ...prev, ...fila }, edicion, extra, fila); if (m) valida(m); }; };
  sobre('societaria', (d, edicion, extra) => O.revisarDocumento(d, { alta: !edicion, conAdjunto: !!extra.archivo || (Array.isArray(d.adjuntos) && d.adjuntos.length > 0) }));
  sobre('tramites', (d) => O.revisarTramite(d));
  sobre('contratos', (d, edicion, extra, fila) => {
    const m = O.revisarContrato(d); if (m) return m;
    // la contraparte se elige del maestro (proveedores o clientes): se guarda también su código
    if ('contraparte' in fila) {
      const t = String(fila.contraparte || '').trim().toLowerCase();
      const f = [...filas('proveedores'), ...filas('clientes')].find((x) => String(x.razon_social || '').trim().toLowerCase() === t);
      if (t && !f) return 'La contraparte se elige del maestro de Proveedores o de Clientes (si no está, dala de alta primero).';
      fila.contraparte_id = f ? f.id : '';
    }
    return '';
  });
  // la sociedad propone la estación
  ['form-soc', 'form-tra'].forEach((id) => {
    const f = document.getElementById(id); if (!f) return;
    const s = f.elements.namedItem('sociedad'); const e = f.elements.namedItem('estacion');
    if (s && e) s.addEventListener('change', () => { const x = O.estacionDeSociedad(s.value); if (x) e.value = x; });
  });
  // la lista de contrapartes sale del maestro
  const dl = document.getElementById('dl-contrapartes');
  const inp = document.querySelector('#form-con [name="contraparte"]');
  if (dl && inp) inp.addEventListener('focus', () => { dl.replaceChildren(...[...filas('proveedores'), ...filas('clientes')].filter((x) => LB.vale(x) && x.razon_social).map((x) => new Option(x.razon_social))); });
}

/* ================= montaje ================= */
export function montarAdministracion(ctx) {
  const dash = window.dash;
  llamar = (fn) => ctx.llamar(fn);
  window.ERP.cargarPoliza = (pre) => abrirPoliza(null, 'alta', pre || {});
  window.ERP.abrirPoliza = abrirPoliza;
  revisionesDelFormulario();

  /* ---------- Seguros ---------- */
  const ss = { q: '', estado: '', lim: 0 };
  dash.draw('adm_seguros', (box) => {
    const pintar = () => dash.draw('adm_seguros');
    const h = hoy();
    const todas = filas('seguros').map((p) => ({ ...p, _est: O.estadoPoliza(p, h) }));
    const ls = todas.filter((p) => (!ss.estado || p._est === ss.estado) && coincide(ss.q, p.poliza, p.compania, p.ramo, p.cubre, (p.dominios || []).join(' ')))
      .sort((a, b) => String(b.hasta || '').localeCompare(String(a.hasta || '')));
    const veFlota = lee('flota'), veGastos = lee('egresos');
    const { sinPoliza } = O.agendaFlota({ flota: vehiculos(), seguros: todas, ordenes: [] }, h);
    const tiles = el('div', 'sp-tiles gs-tiles4');
    const vig = todas.filter((p) => ['Vigente', 'Por vencer', 'Renovada'].includes(p._est));
    const t3 = veFlota ? tarjeta('Vehículos sin póliza', String(sinPoliza.length), sinPoliza.length ? sinPoliza.slice(0, 4).map((x) => x.dominio).join(', ') : 'todos cubiertos', sinPoliza.length ? 'lb-rojo' : '') : tarjeta('Vehículos sin póliza', '—', 'se ve en Flota y Vehículos');
    tiles.append(tarjeta('Pólizas vigentes', String(vig.length), `prima ${plata(vig.reduce((s, p) => s + LB.N(p.prima), 0))}`), tarjeta('Por vencer (30 días)', String(todas.filter((p) => p._est === 'Por vencer').length)), t3,
      veGastos ? tarjeta('Cuotas pendientes', String(filas('egresos').filter((g) => g.origen === 'Póliza' && LB.vale(g) && LB.pagadoGasto(g) < LB.N(g.importe) - 0.005).length), 'se pagan en Gastos') : tarjeta('Cuotas', String(todas.filter((p) => !O.anulado(p)).reduce((n, p) => n + (p.cuotas || []).length, 0)), 'se pagan en Gastos'));
    const iEst = lista(['Vigente', 'Por vencer', 'Renovada', 'Futura', 'Vencida', 'Anulada'], ss.estado, 'Todos los estados'); iEst.setAttribute('aria-label', 'Filtrar por estado'); iEst.onchange = () => { ss.estado = iEst.value; ss.lim = 0; pintar(); };
    const { ver, pie } = tramo(ls, ss, pintar);
    const t = tabla(['Póliza', 'Compañía', 'Ramo', 'Cubre', 'Vigencia', ['Prima', 'gs-num'], 'Cuotas', 'Estado', ''], ver.map((p) => {
      const gs = cuotasDe(p).filter(LB.vale); const pag = gs.filter((g) => LB.pagadoGasto(g) >= LB.N(g.importe) - 0.005).length;
      const bs = [boton('Cuotas', 'gs-act', () => verCuotas(p))];
      if (puede() && !O.anulado(p)) {
        bs.push(boton('Modificar', 'gs-act', () => abrirPoliza(p, 'modificar')));
        if (!p.renovada_por && ['Vigente', 'Por vencer', 'Vencida'].includes(p._est)) bs.push(boton('Renovar', 'gs-act', () => abrirPoliza(p, 'renovar')));
        bs.push(boton('Anular', 'gs-act gs-act-rojo', () => anularPoliza(p)));
      }
      const pol = el('td'); pol.append(el('b', null, p.poliza || p.id), ' ', enlaces(p.adjuntos));
      return fila(pol, p.compania || '', p.ramo || '', p.cubre || '', `${ff(p.desde)} al ${ff(p.hasta)}`, num(p.prima), veGastos ? `${pag} de ${(p.cuotas || []).length} pagas` : `${(p.cuotas || []).length}`, chip(p._est, COLOR[p._est]), acciones(...bs));
    }), todas.length ? 'Ninguna póliza coincide con el filtro.' : 'Todavía no hay pólizas cargadas.');
    const nueva = puede() ? boton('Cargar póliza', 'gs-btn', () => abrirPoliza(null, 'alta')) : null;
    const sinP = sinPoliza.length ? el('div', 'sp-card lb-aviso') : null;
    if (sinP) { sinP.append(el('h3', null, 'Vehículos sin póliza vigente'), nota('Cada vehículo tiene que tener su póliza o figurar acá. La fecha «escrita» es la que tenía la ficha antes de la fase 7: sirve para buscar la póliza.')); sinP.append(tabla(['Dominio', 'Fecha escrita antes en la ficha', ''], sinPoliza.map((x) => fila(x.dominio, x.escrita ? ff(x.escrita) : '—', acciones(puede() ? boton('Cargar póliza', 'gs-act', () => abrirPoliza(null, 'alta', { vehiculo_id: x.vehiculo_id })) : null))))); }
    box.replaceChildren(tiles, barra(nueva, buscador(ss, pintar, 'Buscar póliza, compañía, dominio…'), iEst), t, pie || '', sinP || '');
  });

  /* ---------- Habilitaciones y Normativa ---------- */
  const sh = { q: '', lim: 0 };
  dash.draw('adm_habilitaciones', (box) => {
    const pintar = () => dash.draw('adm_habilitaciones');
    const h = hoy();
    const habs = filas('habilitaciones');
    const m = O.matrizHabilitaciones(habs);
    const cab = el('tr'); cab.append(el('th', null, 'Estación'), ...O.TIPOS_HAB.map((t) => el('th', null, t)));
    const cuerpo = IDS.map((id) => {
      const tr = el('tr'); tr.append(el('th', null, NOMBRE[id]));
      O.TIPOS_HAB.forEach((t) => {
        const x = m[id][t]; const td = el('td', 'adm-celda');
        if (x) { const e = O.estadoHabilitacion(x, h); const b = boton('', `adm-hab-b c-${COLOR[e] || 'gris'}`, () => (puede() ? abrirHabilitacion(x) : null)); b.append(chip(e, COLOR[e]), el('span', 'tu-u', x.sin_vencimiento ? 'no vence' : ff(x.vence))); b.title = `${t} · ${NOMBRE[id]} · ${x.organismo}`; td.append(b); }
        else if (puede()) { const b = boton('Falta · cargar', 'gs-act adm-falta', () => abrirHabilitacion(null, { estacion: id, tipo: t })); td.append(b); } else td.append(el('span', 'tu-u', '—'));
        tr.append(td);
      });
      return tr;
    });
    const mat = el('table', 'sp-table adm-matriz'); const th = el('thead'); th.append(cab); const tb = el('tbody'); tb.append(...cuerpo); mat.append(th, tb);
    const caja = el('div', 'sp-card sp-tw adm-matriz-caja'); caja.append(el('h3', null, 'Matriz de permisos por estación'), nota('Cada celda es el permiso vigente (el más nuevo). Las vacías dicen «Falta»: no todos los tipos aplican a todas las estaciones; si no aplica, no se carga.'), mat);
    const ls = habs.filter((x) => coincide(sh.q, x.tipo, x.organismo, NOMBRE[x.estacion], x.numero, x.responsable)).sort((a, b) => String(a.vence || '9999').localeCompare(String(b.vence || '9999')));
    const { ver, pie } = tramo(ls, sh, pintar);
    const t = tabla(['Estación', 'Tipo', 'Organismo', 'Número', 'Otorgado', 'Vence', 'Responsable', 'Estado', ''], ver.map((x) => {
      const e = O.estadoHabilitacion(x, h);
      const bs = puede() && !O.anulado(x) ? [boton('Modificar', 'gs-act', () => abrirHabilitacion(x)), boton('Anular', 'gs-act gs-act-rojo', () => anular({ titulo: 'Anular el permiso', accion: `Vas a **anular** el permiso «${x.tipo}» de ${NOMBRE[x.estacion]}.`, registro: [['Permiso', `${x.tipo} · ${x.organismo}`], ['Vence', x.sin_vencimiento ? 'Sin vencimiento' : ff(x.vence)]], consecuencias: ['No se borra: queda «Anulado» con el motivo y sale de la matriz y de la agenda.'], hacer: (motivo) => llamar('guardarHabilitacion')({ accion: 'anular', id: x.id, motivo }), listo: 'Permiso anulado.' }))] : [];
      const tp = el('td'); tp.append(x.tipo, ' ', enlaces(x.adjuntos));
      return fila(NOMBRE[x.estacion] || x.estacion, tp, x.organismo || '', x.numero || '', ff(x.otorgada), x.sin_vencimiento ? `No vence: ${x.motivo_sin_vencimiento}` : ff(x.vence), x.responsable || '', chip(e, COLOR[e]), acciones(...bs));
    }), 'Todavía no hay permisos cargados.');
    box.replaceChildren(caja, barra(puede() ? boton('Cargar permiso', 'gs-btn', () => abrirHabilitacion(null)) : null, buscador(sh, pintar, 'Buscar permiso, organismo, estación…')), t, pie || '');
  });

  /* ---------- Vencimientos legales ---------- */
  const sv = { q: '', tipo: '', lim: 0 };
  const SUB = { societaria: 'adm-doc', tramites: 'adm-tra', contratos: 'adm-con', seguros: 'adm-seg', habilitaciones: 'adm-hab' };
  dash.draw('adm_venc_legales', (box) => {
    const pintar = () => dash.draw('adm_venc_legales');
    const h = hoy();
    const ag = O.agendaLegal({ societaria: filas('societaria'), tramites: filas('tramites'), contratos: filas('contratos'), seguros: filas('seguros'), habilitaciones: filas('habilitaciones') }, h);
    const tiles = el('div', 'sp-tiles gs-tiles4');
    const cuenta = (n) => ag.filter((x) => x.nivel === n).length;
    tiles.append(tarjeta('Vencidos', String(cuenta('rojo')), '', cuenta('rojo') ? 'lb-rojo' : ''), tarjeta('Por vencer', String(cuenta('amarillo')), 'dentro del aviso de cada uno'), tarjeta('Al día', String(cuenta('verde'))));
    const manual = filas('vencimientos').filter((x) => !O.anulado(x));
    const sinRev = manual.filter((x) => !O.manualRevisado(x));
    tiles.append(tarjeta('Cargados a mano sin revisar', String(sinRev.length), manual.length ? `de ${manual.length}` : 'no hay', sinRev.length ? 'lb-rojo' : ''));
    const tipos = [...new Set(ag.map((x) => x.tipo))];
    const iTipo = lista(tipos, sv.tipo, 'Todo'); iTipo.setAttribute('aria-label', 'Filtrar por tipo'); iTipo.onchange = () => { sv.tipo = iTipo.value; sv.lim = 0; pintar(); };
    const ls = ag.filter((x) => (!sv.tipo || x.tipo === sv.tipo) && coincide(sv.q, x.que, x.tipo, x.estacion, x.responsable));
    const { ver, pie } = tramo(ls, sv, pintar);
    const t = tabla(['Vence', 'Qué', 'Tipo', 'Estación o sociedad', 'Responsable', 'Situación', ''], ver.map((x) => fila(ff(x.fecha), x.que, x.tipo, x.estacion, x.responsable, chip(...(NIVEL[x.nivel] || ['—', 'gris'])), acciones(boton('Ver', 'gs-act', () => ir(SUB[x.col]))))), 'No hay nada que venza.');
    const intro = nota('Esta agenda no se carga: sale sola de Documentos, Trámites, Contratos, Seguros y Habilitaciones. Para cambiar una fecha, se cambia en su lugar.');
    const kids = [intro, tiles, barra(buscador(sv, pintar, 'Buscar…'), iTipo), t, pie || ''];
    if (manual.length) {
      const c = el('div', 'sp-card sp-gap'); c.append(el('h3', null, 'Vencimientos cargados a mano antes de la fase 7'), nota('Ya no se cargan a mano. Cada uno se revisa una vez: se vincula al registro de donde sale o se explica. Mientras no se revisa, sigue avisando.'));
      c.append(tabla(['Fecha', 'Vencimiento', 'Tipo', 'Va en', 'Revisión', ''], manual.sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || ''))).map((x) => {
        const rev = O.manualRevisado(x);
        const r = rev ? (x.vinculo && x.vinculo.col ? `Vinculado: ${COL_NOMBRE[x.vinculo.col] || x.vinculo.col} ${x.vinculo.id}` : `Explicado: ${x.explicacion}`) : '';
        return fila(ff(String(x.fecha || '').slice(0, 10)), x.titulo || x.concepto || x.id, x.tipo || 'Otro', O.DESTINO_MANUAL[x.tipo] || O.DESTINO_MANUAL.Otro, rev ? r : chip('Sin revisar', 'rojo'), acciones(puede() ? boton(rev ? 'Cambiar' : 'Revisar', 'gs-act', () => revisarManual(x)) : null));
      })));
      kids.push(c);
    }
    box.replaceChildren(...kids);
  });
}
