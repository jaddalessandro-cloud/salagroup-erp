/**
 * Recursos Humanos con recibos de haberes y perfil Contador (reingeniería, fase 8).
 *
 * - Tablero: dotación por estación, sector y contratación; altas y bajas del mes; recibos faltantes por período.
 * - Costo laboral: «Recibos del mes» (una fila por legajo activo en el período: Falta · Cargado · Reemplazado), la carga
 *   en lote (propone la persona por el CUIL del nombre del archivo; nada se guarda sin confirmar fila por fila), la matriz
 *   anual y el costo laboral por mes, estación y persona, calculado desde los recibos (bruto + contribuciones del empleador).
 * - Legajos: la solapa «Recibos» de cada persona, con los mismos botones que la grilla.
 * - Gastos › Resumen: los totales de haberes por estación y mes, sin nombres (los calcula el servidor).
 * Los recibos los escribe solo el servidor (functions/haberes.js); las reglas están en functions/lib/haberes.js.
 */
import * as H from '../../functions/lib/haberes.js';
import { IDS, NOMBRE } from '../../functions/lib/estaciones.js';
import { el, filas, avisar, ff, hoy, plata, edita, lee, campo, entrada, numero, fecha, texto, lista, grupo, nota, boton, chip,
  tabla, fila, num, acciones, tarjeta, dialogo, anular, barra } from './libro-ui.js';

let llamar = () => { throw new Error('sin servidor'); };
const confirmar = (o) => window.ERP.confirmar(o);
const puede = () => edita('haberes');
const P = () => window.ERP_PERMISOS || {};
const esAdmin = () => !!P().admin;
const reabre = () => ['admin', 'gerencia'].includes(P().rol);
const ir = (sub) => { const E = window.ERP; if (E && E.abrir) E.abrir((E.modDe && E.modDe(sub)) || null, sub, true); };
const COLOR = { Falta: 'rojo', Cargado: 'verde', Reemplazado: 'azul', 'No corresponde': 'gris', Futuro: 'gris', Cerrado: 'gris', Abierto: 'amarillo' };
const pill = (e) => chip(e, COLOR[e] || 'gris');
const legajos = () => filas('legajos').filter((l) => !H.anulado(l));
const recibos = () => filas('recibos');
const vigentes = () => recibos().filter(H.vale);
const periodos = () => filas('haberes_periodos');
const estadoPeriodo = (p) => (periodos().find((x) => x.id === p) || {}).estado || 'Abierto';
const diaAviso = () => Number((periodos().find((x) => x.id === 'ajustes') || {}).dia_aviso) || H.DIA_AVISO;
const mesActual = () => hoy().slice(0, 7);
const lista2 = (ops, valor, vacio) => { const s = el('select', 'dash-select'); if (vacio != null) s.add(new Option(vacio, '')); ops.forEach(([v, t]) => s.add(new Option(t, v))); s.value = valor || ''; return s; };
const enlace = (adj, txt) => { if (!adj || !adj.url) return el('span', 'tu-u', '—'); const a = el('a', null, txt || adj.nombre || 'Recibo'); a.href = adj.url; a.target = '_blank'; a.rel = 'noopener'; return a; };
const estIds = (l) => { const t = H.imputacionDe(l, 1); return t.estacion_id ? [t.estacion_id] : Object.keys(t.imputacion || {}); };
const deEstacion = (l, est) => !est || estIds(l).includes(est);
const textoEst = (r) => r.estacion || '';
const mesInput = (valor) => entrada('month', { value: valor || '', max: mesActual() });
const motivo = (ex) => String((ex && (ex.message || ex.code)) || 'no se pudo guardar').replace(/^.*?: /, '');

/* ================= formulario del recibo ================= */
/**
 * Alta, modificación o reemplazo de un recibo. `pre`: { legajo_id, periodo, tipo, archivo (File) }; `r`: el recibo que se
 * modifica o reemplaza; `modo`: 'alta' | 'modificar' | 'reemplazar'.
 */
export function abrirRecibo(pre = {}, r = null, modo = 'alta') {
  if (!puede()) return;
  const titulos = { alta: 'Subir recibo', modificar: 'Modificar recibo', reemplazar: 'Reemplazar el archivo del recibo' };
  const subs = { alta: 'Un recibo por persona, período y tipo de liquidación. El archivo es obligatorio (PDF de hasta 5 MB).', modificar: 'Cambia los importes, la fecha de pago o las observaciones. El archivo se conserva.', reemplazar: 'El archivo nuevo reemplaza al actual; el anterior se conserva como versión, con fecha y autor.' };
  const v = dialogo({ titulo: titulos[modo], sub: subs[modo], boton: modo === 'alta' ? 'Guardar recibo' : 'Guardar', ancho: true });
  const b = r || pre;
  const fijo = modo !== 'alta';
  const iPer = mesInput(b.periodo || H.periodoMas(mesActual(), -1)); iPer.disabled = fijo;
  const iTipo = lista(H.TIPOS_LIQ, b.tipo || 'Mensual'); iTipo.disabled = fijo;
  const iBus = texto('', 60, 'Buscar por apellido, legajo o CUIL'); iBus.disabled = fijo;
  const iLeg = lista2([], '', 'Elegí…'); iLeg.disabled = fijo;
  const est = el('p', 'lb-dato', '—');
  const iArch = entrada('file', { accept: 'application/pdf' });
  const archPre = pre.archivo || null;
  const lArch = el('p', 'sp-note', archPre ? `Archivo de la carga en lote: ${archPre.name}. Podés elegir otro.` : '');
  const iBruto = numero(b.bruto), iDesc = numero(b.descuentos), iNeto = numero(b.neto), iAport = numero(b.aportes);
  const iPago = fecha(b.fecha_pago || '', { max: hoy() });
  const iObs = texto(b.observaciones, 300, 'Opcional');
  const ayudaNeto = el('span', 'tu-u');
  const pintarLegajos = () => {
    const per = iPer.value; const q = iBus.value.trim().toLowerCase(); const dig = q.replace(/\D/g, '');
    const actual = iLeg.value || b.legajo_id || '';
    const ls = legajos().filter((l) => (H.esPeriodo(per) ? H.correspondeEn(l, per) : true) || l.id === actual)
      .filter((l) => !q || l.id === actual || H.nombreDe(l).toLowerCase().includes(q) || String(l.id).toLowerCase().includes(q) || (dig.length >= 3 && String(l.cuil || '').replace(/\D/g, '').includes(dig)))
      .sort((x, y) => H.nombreDe(x).localeCompare(H.nombreDe(y)));
    iLeg.replaceChildren(new Option(ls.length ? 'Elegí…' : 'Nadie activo en ese período coincide', ''), ...ls.map((l) => new Option(`${H.nombreDe(l)} · legajo ${l.id}${l.cuil ? ` · CUIL ${l.cuil}` : ''}`, l.id)));
    iLeg.value = ls.some((l) => l.id === actual) ? actual : '';
    pintarEst();
  };
  const legajo = () => legajos().find((l) => l.id === iLeg.value) || null;
  const pintarEst = () => { const l = legajo(); const t = l ? H.imputacionDe(l, 1) : null; est.textContent = t ? `${t.estacion}${t.imputacion ? ' (partes iguales)' : ''}` : '—'; };
  const pintarNeto = () => {
    const br = Number(iBruto.value), de = Number(iDesc.value), ne = Number(iNeto.value);
    if (iBruto.value === '' || iDesc.value === '') { ayudaNeto.textContent = ''; return; }
    const calc = Math.round((br - de) * 100) / 100;
    ayudaNeto.textContent = iNeto.value === '' ? `bruto − descuentos = ${plata(calc)}` : Math.abs(calc - ne) > H.TOLERANCIA ? `no cierra: bruto − descuentos da ${plata(calc)}` : 'cierra';
  };
  iPer.onchange = pintarLegajos; iBus.oninput = pintarLegajos; iLeg.onchange = pintarEst;
  [iBruto, iDesc, iNeto].forEach((i) => i.addEventListener('input', pintarNeto));
  if (b.legajo_id) iLeg.value = b.legajo_id;
  pintarLegajos(); if (b.legajo_id) { iLeg.value = b.legajo_id; pintarEst(); } pintarNeto();

  const arch = modo === 'modificar' ? null : grupo(campo(modo === 'reemplazar' ? 'Archivo nuevo (PDF, obligatorio)' : 'Archivo del recibo (PDF, obligatorio)', iArch, 'lb-ancho2'));
  v.cuerpo.append(
    grupo(campo('Período (mes y año)', iPer), campo('Tipo de liquidación', iTipo)),
    fijo ? nota(`${r.legajo} · legajo ${r.legajo_id} · ${H.periodoTexto(r.periodo)} · ${r.tipo}`) : grupo(campo('Buscar empleado', iBus), campo('Empleado', iLeg)),
    grupo(campo('Estación (sale del legajo)', est)),
    arch || '', archPre ? lArch : '',
    grupo(campo('Remuneración bruta', iBruto), campo('Descuentos', iDesc), campo('Neto a pagar', iNeto), campo('Aportes y contribuciones del empleador', iAport)),
    ayudaNeto,
    grupo(campo('Fecha de pago (opcional)', iPago), campo('Observaciones (opcional)', iObs)),
  );
  if (modo === 'reemplazar' && r.adjunto) v.cuerpo.append(nota(`Archivo actual: ${r.adjunto.nombre || 'recibo'}.`));

  v.alEnviar(async () => {
    const per = fijo ? r.periodo : iPer.value; const tipo = fijo ? r.tipo : iTipo.value;
    const l = fijo ? (legajos().find((x) => x.id === r.legajo_id) || { id: r.legajo_id, apellido: r.legajo }) : legajo();
    if (!fijo && !l) return 'Elegí la persona (el legajo).';
    if (estadoPeriodo(per) === 'Cerrado') return `El período ${H.periodoTexto(per)} está cerrado: no admite cambios hasta que Gerencia o el Administrador lo reabran.`;
    const f = (iArch.files && iArch.files[0]) || (modo !== 'modificar' ? archPre : null);
    if (modo !== 'modificar') {
      if (!f) return 'Adjuntá el recibo en PDF: es obligatorio.';
      if (f.type !== 'application/pdf') return 'El recibo tiene que ser un PDF.';
      if (f.size > H.MAX_MB * 1024 * 1024) return `El archivo supera los ${H.MAX_MB} MB.`;
    }
    const datos = { periodo: per, tipo, legajo_id: l.id, bruto: iBruto.value, descuentos: iDesc.value, neto: iNeto.value, aportes: iAport.value, fecha_pago: iPago.value, observaciones: iObs.value };
    const n = H.normalizarRecibo(datos, { legajo: fijo ? { ...l, fecha_ingreso: '', fecha_baja: '', estado: 'Activo' } : l, hoy: hoy(), conAdjunto: true });
    if (n.error) return n.error;
    const codigo = H.codigoRecibo(l.id, per, tipo);
    if (modo === 'alta') {
      const ya = recibos().find((x) => x.id === codigo && H.vale(x));
      if (ya) {
        v.cerrar();
        const s = await confirmar({ tipo: 'modificar', titulo: 'El recibo ya está cargado', accion: `${H.nombreDe(l)} ya tiene el recibo **${tipo}** de ${H.periodoTexto(per)}.`, registro: [['Neto cargado', plata(ya.neto)], ['Archivo', (ya.adjunto && ya.adjunto.nombre) || '']], consecuencias: ['Un recibo no se carga dos veces. Si el archivo está mal, **reemplazalo**: el anterior se conserva como versión.'], boton: 'Reemplazar el archivo' });
        if (s) abrirRecibo({ archivo: f }, ya, 'reemplazar');
        return '';
      }
    }
    const t = H.imputacionDe(l, n.datos.neto);
    const variacion = tipo === 'Mensual' ? H.variacion(n.datos.neto, H.anteriorDe(vigentes(), l.id, per)) : null;
    const reg = [['Persona', H.nombreDe(l) || r.legajo], ['Legajo', l.id], ['Período', H.periodoTexto(per)], ['Tipo', tipo], ['Estación', fijo ? textoEst(r) : t.estacion], ['Neto a pagar', plata(n.datos.neto)], ['Costo laboral', plata(n.datos.costo)]];
    const cons = modo === 'alta' ? ['La fila de la persona pasa a **Cargado** en Recibos del mes.', 'El costo laboral y los totales de haberes por estación (los que ve Gastos, sin nombres) se recalculan.']
      : modo === 'reemplazar' ? ['El archivo nuevo **reemplaza** al actual; el anterior se conserva como versión, con fecha y autor.', 'Los totales se recalculan con los importes de esta ventana.']
        : ['Se **modifican** los importes; el archivo se conserva.', 'El costo laboral y los totales de haberes se recalculan.'];
    const adv = variacion ? [`El neto difiere un ${Math.abs(variacion.pct)} % del recibo mensual de ${H.periodoTexto(variacion.periodo)} (${plata(variacion.anterior)}). Revisalo antes de seguir (no impide guardar).`] : [];
    const cambios = modo !== 'alta' ? [['Bruto', plata(r.bruto), plata(n.datos.bruto)], ['Descuentos', plata(r.descuentos), plata(n.datos.descuentos)], ['Neto', plata(r.neto), plata(n.datos.neto)], ['Contribuciones', plata(r.aportes), plata(n.datos.aportes)]].filter((c) => c[1] !== c[2]) : [];
    const ok = await confirmar({ tipo: modo === 'alta' ? 'agregar' : 'modificar', titulo: titulos[modo], accion: modo === 'alta' ? `Vas a **cargar** el recibo de ${H.nombreDe(l)}.` : modo === 'reemplazar' ? 'Vas a **reemplazar** el archivo de este recibo.' : 'Vas a **modificar** este recibo.', registro: reg, cambios, consecuencias: cons, advertencias: adv, boton: modo === 'alta' ? 'Guardar recibo' : 'Guardar' });
    if (!ok) return '';
    let adjunto = null;
    if (f) { try { adjunto = await window.ERP.subirAdjunto(f, { recibo: true }); } catch (ex) { return `No se pudo subir el archivo: ${motivo(ex)}`; } }
    const pedido = modo === 'alta' ? { accion: 'alta', datos, adjunto } : { accion: modo, id: r.id, datos, ...(adjunto ? { adjunto } : {}) };
    await llamar('guardarRecibo')(pedido);
    v.cerrar();
    avisar(modo === 'alta' ? `Recibo de ${H.nombreDe(l)} cargado.` : modo === 'reemplazar' ? 'Archivo reemplazado.' : 'Recibo modificado.');
    if (pre.alGuardar) pre.alGuardar();
    return '';
  });
}

/** Quitar un recibo = anularlo con motivo: la fila vuelve a «Falta». */
async function quitarRecibo(r) {
  if (estadoPeriodo(r.periodo) === 'Cerrado') { avisar(`El período ${H.periodoTexto(r.periodo)} está cerrado.`, true); return; }
  await anular({ titulo: 'Quitar recibo', accion: `Vas a **quitar** el recibo ${r.tipo} de ${r.legajo}.`, registro: [['Período', H.periodoTexto(r.periodo)], ['Neto', plata(r.neto)], ['Archivo', (r.adjunto && r.adjunto.nombre) || '']],
    consecuencias: ['El recibo queda **anulado** (no se borra: se ve en el historial).', 'La fila vuelve a **Falta** y el costo laboral se recalcula.'], hacer: (m) => llamar('guardarRecibo')({ accion: 'anular', id: r.id, motivo: m }), listo: 'Recibo quitado.' });
}

/** Versiones anteriores del archivo (las ve el Administrador). */
function verVersiones(r) {
  const v = dialogo({ titulo: 'Versiones anteriores del recibo', sub: `${r.legajo} · ${H.periodoTexto(r.periodo)} · ${r.tipo}`, boton: 'Cerrar' });
  v.cuerpo.append(tabla(['Archivo', 'Reemplazado el', 'Por', 'Neto de entonces'], (r.versiones || []).slice().reverse().map((x) => fila(enlace(x.adjunto), ff(x.fecha), x.autor_nombre || x.autor || '', num(x.neto))), 'Sin versiones.'));
  v.alEnviar(() => { v.cerrar(); return ''; });
}

const botonesRecibo = (l, r, per, tipo) => {
  if (!puede()) return [];
  const cerrado = estadoPeriodo(per) === 'Cerrado';
  if (cerrado) return [];
  if (!r) return [boton('Subir recibo', 'gs-btn', () => abrirRecibo({ legajo_id: l.id, periodo: per, tipo }))];
  return [boton('Modificar', 'gs-act', () => abrirRecibo({}, r, 'modificar')), boton('Reemplazar', 'gs-act', () => abrirRecibo({}, r, 'reemplazar')), boton('Quitar', 'gs-act', () => quitarRecibo(r))];
};

/* ================= carga en lote ================= */
function cargaEnLote(per, tipo) {
  const v = dialogo({ titulo: 'Carga en lote', sub: 'Elegí varios PDF. Si el nombre del archivo trae el CUIL, el sistema propone la persona; los demás quedan sin asignar. Ningún archivo se guarda sin que confirmes cada fila: «Cargar» abre el formulario con la persona y el archivo.', boton: 'Cerrar', ancho: true });
  const iArch = entrada('file', { accept: 'application/pdf', multiple: true });
  const cuerpo = el('div');
  const ls = () => legajos().filter((l) => H.correspondeEn(l, per));
  let items = [];
  const pintar = () => {
    const opciones = ls().map((l) => [l.id, `${H.nombreDe(l)} · ${l.id}`]);
    cuerpo.replaceChildren(items.length ? tabla(['Archivo', 'Persona', 'Estado', ''], items.map((it) => {
      const s = lista2(opciones, it.legajo_id || '', 'Sin asignar'); s.onchange = () => { it.legajo_id = s.value; pintar(); };
      const ya = it.legajo_id && vigentes().some((r) => r.legajo_id === it.legajo_id && r.periodo === per && r.tipo === tipo);
      const estado = it.cargado ? pill('Cargado') : ya ? el('span', 'tu-u', 'ya tiene recibo') : it.propuesto && it.legajo_id === it.propuesto ? el('span', 'tu-u', 'propuesta por el CUIL') : el('span', 'tu-u', it.legajo_id ? '' : 'falta asignar');
      const b = boton('Cargar', 'gs-btn', () => abrirRecibo({ legajo_id: it.legajo_id, periodo: per, tipo, archivo: it.file, alGuardar: () => { it.cargado = true; } }));
      b.disabled = !it.legajo_id || it.cargado || ya;
      return fila(it.file.name, s, estado, acciones(b));
    })) : nota('Todavía no elegiste archivos.'));
  };
  iArch.onchange = () => {
    items = [...iArch.files].map((file) => { const p = H.propuestaPorArchivo(file.name, ls()); return { file, legajo_id: p ? p.id : '', propuesto: p ? p.id : '' }; });
    pintar();
  };
  v.cuerpo.append(nota(`Período ${H.periodoTexto(per)} · ${tipo}.`), campo('Archivos PDF', iArch), cuerpo);
  pintar();
  v.alEnviar(() => { v.cerrar(); return ''; });
}

/* ================= vistas ================= */
const sm = { per: '', tipo: 'Mensual', est: '', faltan: false, vista: 'mes', anio: '' };

function vistaMes(box) {
  const pintar = () => window.dash.draw('rh_costo');
  const per = sm.per || H.periodoMas(mesActual(), -1);
  const iPer = mesInput(per); iPer.setAttribute('aria-label', 'Período'); iPer.onchange = () => { if (H.esPeriodo(iPer.value)) { sm.per = iPer.value; pintar(); } };
  const iTipo = lista(H.TIPOS_LIQ, sm.tipo); iTipo.setAttribute('aria-label', 'Tipo de liquidación'); iTipo.onchange = () => { sm.tipo = iTipo.value; pintar(); };
  const iEst = lista2(IDS.map((id) => [id, NOMBRE[id]]), sm.est, 'Todas las estaciones'); iEst.setAttribute('aria-label', 'Estación'); iEst.onchange = () => { sm.est = iEst.value; pintar(); };
  const iF = entrada('checkbox', { checked: sm.faltan }); iF.onchange = () => { sm.faltan = iF.checked; pintar(); };
  const lF = el('label', 'imp-chk'); lF.append(iF, document.createTextNode(' Solo faltantes'));
  const g = H.grilla(legajos(), vigentes(), per, sm.tipo).filter((x) => deEstacion(x.legajo, sm.est));
  const ver = sm.faltan ? g.filter((x) => x.estado === 'Falta') : g;
  const falt = H.faltantes(legajos(), vigentes(), per).filter((l) => deEstacion(l, sm.est));
  const estP = estadoPeriodo(per);
  const tiles = el('div', 'sp-tiles gs-tiles4');
  tiles.append(tarjeta('Corresponden', String(g.length), `legajos activos en ${H.periodoTexto(per)}`), tarjeta(`Cargados (${sm.tipo})`, String(g.filter((x) => x.estado !== 'Falta').length)),
    tarjeta('Faltan', String(g.filter((x) => x.estado === 'Falta').length), 'de este tipo de liquidación', g.some((x) => x.estado === 'Falta') ? 'lb-rojo' : ''), tarjeta('Período', estP, falt.length ? `${falt.length} persona(s) sin el período completo` : 'sin faltantes'));
  const btns = [];
  if (puede() && estP !== 'Cerrado') btns.push(boton('Carga en lote', 'gs-btn', () => cargaEnLote(per, sm.tipo)));
  if (puede() && estP !== 'Cerrado') {
    const c = boton('Cerrar período', 'gs-act', async () => {
      if (falt.length) { avisar(`No se puede cerrar: faltan recibos de ${falt.slice(0, 4).map(H.nombreDe).join(', ')}${falt.length > 4 ? '…' : ''}.`, true); return; }
      const ok = await confirmar({ tipo: 'modificar', titulo: 'Cerrar período', accion: `Vas a **cerrar** el período ${H.periodoTexto(per)}.`, registro: [['Recibos', String(vigentes().filter((r) => r.periodo === per).length)]], consecuencias: ['El período **no admite cambios** (ni altas, ni modificaciones, ni quitar) hasta que Gerencia o el Administrador lo reabran.'], boton: 'Cerrar período' });
      if (!ok) return;
      try { await llamar('periodoHaberes')({ accion: 'cerrar', periodo: per }); avisar('Período cerrado.'); } catch (ex) { avisar(motivo(ex), true); }
    });
    btns.push(c);
  }
  if (estP === 'Cerrado' && reabre()) {
    btns.push(boton('Reabrir período', 'gs-act', async () => {
      const ok = await confirmar({ tipo: 'modificar', titulo: 'Reabrir período', accion: `Vas a **reabrir** el período ${H.periodoTexto(per)}.`, consecuencias: ['El período vuelve a admitir cambios. Queda en el historial con el motivo.'], motivo: true, boton: 'Reabrir período' });
      if (!ok) return;
      try { await llamar('periodoHaberes')({ accion: 'reabrir', periodo: per, motivo: ok.motivo }); avisar('Período reabierto.'); } catch (ex) { avisar(motivo(ex), true); }
    }));
  }
  const t = tabla(['Persona', 'Legajo', 'Estación', 'Estado', 'Neto', 'Costo', 'Archivo', ''], ver.map(({ legajo: l, recibo: r, estado }) => fila(H.nombreDe(l), l.id, r ? textoEst(r) : H.imputacionDe(l, 1).estacion, pill(estado), r ? num(r.neto) : '', r ? num(r.costo) : '', r ? enlace(r.adjunto) : '',
    acciones(...botonesRecibo(l, r, per, sm.tipo), r && esAdmin() && (r.versiones || []).length ? boton(`Versiones (${r.versiones.length})`, 'gs-act', () => verVersiones(r)) : null))), sm.faltan ? 'No falta ningún recibo con estos filtros.' : 'No hay legajos activos en ese período.');
  box.append(barra(iPer, iTipo, iEst, lF, ...btns), tiles, estP === 'Cerrado' ? nota(`El período ${H.periodoTexto(per)} está cerrado: no admite cambios.`, 'lb-aviso') : '', t,
    nota('Corresponde recibo a cada legajo activo algún día del período (según las fechas de ingreso y de baja): una licencia sigue contando y una baja a mitad de mes cuenta para ese mes. El período está completo con un recibo Mensual, las dos quincenas o la liquidación final.'));
}

function vistaMatriz(box) {
  const pintar = () => window.dash.draw('rh_costo');
  const anio = sm.anio || mesActual().slice(0, 4);
  const anios = [...new Set([mesActual().slice(0, 4), ...vigentes().map((r) => r.periodo.slice(0, 4))])].sort().reverse();
  const iA = lista(anios, anio); iA.setAttribute('aria-label', 'Año'); iA.onchange = () => { sm.anio = iA.value; pintar(); };
  const iEst = lista2(IDS.map((id) => [id, NOMBRE[id]]), sm.est, 'Todas las estaciones'); iEst.setAttribute('aria-label', 'Estación'); iEst.onchange = () => { sm.est = iEst.value; pintar(); };
  const m = H.matrizAnual(legajos().filter((l) => deEstacion(l, sm.est)), vigentes(), Number(anio), hoy());
  const SIM = { Cargado: '✓', Falta: 'Falta', 'No corresponde': '—', 'En curso': 'en curso', Futuro: '' };
  const t = tabla(['Persona', ...H.NOMBRE_MES.map((x) => x.slice(0, 3))], m.filas.map((f) => {
    const tr = fila(H.nombreDe(f.legajo));
    f.celdas.forEach((c, i) => {
      const td = el('td', `rh-celda rh-${c === 'No corresponde' ? 'nc' : c.toLowerCase().replace(' ', '')}`, SIM[c]); td.title = `${H.periodoTexto(m.meses[i])}: ${c}`;
      if ((c === 'Falta' || c === 'En curso') && puede() && estadoPeriodo(m.meses[i]) !== 'Cerrado') { td.tabIndex = 0; td.setAttribute('role', 'button'); td.onclick = () => abrirRecibo({ legajo_id: f.legajo.id, periodo: m.meses[i], tipo: 'Mensual' }); td.onkeydown = (e) => { if (e.key === 'Enter') td.onclick(); }; }
      tr.append(td);
    });
    return tr;
  }), 'Nadie trabajó ese año.');
  t.classList.add('rh-matriz');
  box.append(barra(iA, iEst), t, nota('✓ cargado · Falta: corresponde y no está completo · — no corresponde (antes del ingreso o después de la baja) · en curso: el mes actual, que todavía no se liquidó. Tocá un «Falta» para subir el recibo.'));
}

function vistaCosto(box) {
  const pintar = () => window.dash.draw('rh_costo');
  const anio = sm.anio || mesActual().slice(0, 4);
  const anios = [...new Set([mesActual().slice(0, 4), ...vigentes().map((r) => r.periodo.slice(0, 4))])].sort().reverse();
  const iA = lista(anios, anio); iA.setAttribute('aria-label', 'Año'); iA.onchange = () => { sm.anio = iA.value; pintar(); };
  const iEst = lista2(IDS.map((id) => [id, NOMBRE[id]]), sm.est, 'Todas las estaciones'); iEst.setAttribute('aria-label', 'Estación'); iEst.onchange = () => { sm.est = iEst.value; pintar(); };
  const c = H.costoLaboral(vigentes(), { desde: `${anio}-01`, hasta: `${anio}-12` });
  const cols = sm.est ? [sm.est] : IDS;
  const tot = Object.fromEntries(cols.map((id) => [id, 0])); let total = 0;
  const filasMes = c.periodos.map((p) => {
    const vs = cols.map((id) => (p.estaciones[id] ? p.estaciones[id].costo : 0)); const s = vs.reduce((a, x) => a + x, 0);
    cols.forEach((id, i) => { tot[id] += vs[i]; }); total += s;
    return fila(H.periodoTexto(p.periodo), ...vs.map(num), num(s));
  });
  const tMes = tabla(['Mes', ...cols.map((id) => NOMBRE[id]), 'Total'], [...filasMes, ...(filasMes.length ? [(() => { const tr = fila('Total del año', ...cols.map((id) => num(tot[id])), num(total)); tr.className = 'sp-tot'; return tr; })()] : [])], 'No hay recibos cargados en ese año.');
  const per = c.personas.filter((x) => !sm.est || vigentes().some((r) => r.legajo_id === x.legajo_id && (r.estacion_id === sm.est || (r.imputacion && r.imputacion[sm.est]))));
  const tPer = tabla(['Persona', 'Estación', 'Recibos', 'Bruto', 'Contribuciones', 'Costo laboral', 'Neto pagado'], per.map((x) => fila(x.nombre, x.estacion, String(x.recibos), num(x.bruto), num(x.aportes), num(x.costo), num(x.neto))), 'No hay recibos cargados en ese año.');
  box.append(barra(iA, iEst), el('h3', null, `Costo laboral por mes y estación · ${anio}`), tMes, el('h3', null, 'Por persona'), tPer,
    nota('Costo laboral = remuneración bruta + aportes y contribuciones del empleador, de los recibos cargados (los anulados no cuentan). Si un legajo es del Grupo, su recibo se reparte en partes iguales entre las cuatro estaciones; si es de Alvemem, entre Tolosa y Olmos. No se compara con las ventas.'));
}

/* ================= montaje ================= */
export function montarRrhh(ctx) {
  const dash = window.dash;
  llamar = (fn) => ctx.llamar(fn);
  window.HABERES = H;
  window.ERP.cargarRecibo = (pre) => abrirRecibo(pre || {});

  // el Contador: sin Inicio, y sin los adjuntos personales de los legajos (los abre solo RRHH)
  const PP = P();
  if (PP.soloRrhh) {
    document.querySelectorAll('[data-tab="dash"]').forEach((t) => { const g = t.closest('.gs-navgrp') || t; g.hidden = true; });
  }
  if (PP.sinAdjuntos) document.body.classList.add('erp-sin-adj');

  /* ---------- RRHH › Tablero ---------- */
  dash.draw('rh_tablero', (box) => {
    const h = hoy(); const mes = h.slice(0, 7);
    const ls = legajos();
    const act = ls.filter((l) => H.correspondeEn(l, mes) && !(H.bajaDe(l) && H.bajaDe(l) < h));
    const altas = ls.filter((l) => String(l.fecha_ingreso || '').slice(0, 7) === mes);
    const bajas = ls.filter((l) => String(l.fecha_baja || '').slice(0, 7) === mes);
    const vr = lee('recibos');
    const fp = vr ? H.faltantesPorPeriodo(ls, vigentes(), h, 12).filter((x) => !x.actual) : [];
    const ant = H.periodoMas(mes, -1);
    const fAnt = fp.find((x) => x.periodo === ant);
    const tiles = el('div', 'sp-tiles gs-tiles4');
    const tF = tarjeta(`Recibos faltantes de ${H.periodoTexto(ant)}`, vr ? String(fAnt ? fAnt.cantidad : 0) : '—', vr ? (fAnt ? 'tocá para ver la grilla' : 'mes completo') : 'se ven con el área de haberes', fAnt ? 'lb-rojo' : '');
    if (vr) { tF.tabIndex = 0; tF.setAttribute('role', 'button'); tF.style.cursor = 'pointer'; tF.onclick = () => { sm.per = ant; sm.faltan = true; sm.vista = 'mes'; ir('rrhh-costo'); }; }
    tiles.append(tarjeta('Dotación', String(act.length), `${act.filter((l) => l.estado === 'Licencia' || l.estado === 'Vacaciones').length} de licencia o vacaciones`), tarjeta('Altas del mes', String(altas.length), altas.slice(0, 3).map(H.nombreDe).join(' · ')),
      tarjeta('Bajas del mes', String(bajas.length), bajas.slice(0, 3).map(H.nombreDe).join(' · ')), tF);
    const sectores = [...new Set(act.map((l) => l.sector || 'Sin sector'))].sort();
    const cuenta = (f) => String(act.filter(f).length);
    const dot = tabla(['Sector', ...IDS.map((id) => NOMBRE[id]), 'Grupo', 'Total'], sectores.map((s) => { const de = (l) => (l.sector || 'Sin sector') === s; return fila(s, ...IDS.map((id) => cuenta((l) => de(l) && estIds(l).length === 1 && estIds(l)[0] === id)), cuenta((l) => de(l) && estIds(l).length !== 1), cuenta(de)); }), 'No hay legajos activos.');
    const falt = vr ? tabla(['Período', 'Faltan', 'Personas', ''], fp.slice().reverse().map((x) => fila(H.periodoTexto(x.periodo), String(x.cantidad), x.personas.slice(0, 5).join(' · ') + (x.personas.length > 5 ? ' …' : ''), acciones(boton('Ver la grilla', 'gs-act', () => { sm.per = x.periodo; sm.faltan = true; sm.vista = 'mes'; ir('rrhh-costo'); })))), 'No falta ningún recibo de los últimos doce meses.') : null;
    box.replaceChildren(tiles, el('h3', null, 'Dotación por sector y estación'), dot, ...(falt ? [el('h3', null, 'Recibos faltantes por período'), falt] : []));
  });

  /* ---------- RRHH › Costo laboral ---------- */
  dash.draw('rh_costo', (box) => {
    const pintar = () => dash.draw('rh_costo');
    const vistas = [['mes', 'Recibos del mes'], ['matriz', 'Matriz anual'], ['costo', 'Costo laboral']];
    const tabs = el('div', 'rh-vistas'); tabs.setAttribute('role', 'tablist');
    vistas.forEach(([k, t]) => { const b = boton(t, 'gs-subtab', () => { sm.vista = k; pintar(); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(sm.vista === k)); tabs.append(b); });
    box.replaceChildren(tabs);
    if (sm.vista === 'matriz') vistaMatriz(box); else if (sm.vista === 'costo') vistaCosto(box); else vistaMes(box);
  });

  /* ---------- RRHH › Legajos › solapa Recibos ---------- */
  const sl = { id: '' };
  dash.draw('rh_leg_recibos', (box) => {
    const pintar = () => dash.draw('rh_leg_recibos');
    const ls = legajos().slice().sort((a, b) => H.nombreDe(a).localeCompare(H.nombreDe(b)));
    const s = lista2(ls.map((l) => [l.id, `${H.nombreDe(l)} · legajo ${l.id}`]), sl.id, 'Elegí la persona…'); s.setAttribute('aria-label', 'Persona'); s.onchange = () => { sl.id = s.value; pintar(); };
    const l = ls.find((x) => x.id === sl.id);
    if (!l) { box.replaceChildren(barra(s), nota('Elegí una persona para ver sus recibos.')); return; }
    const rs = recibos().filter((r) => r.legajo_id === l.id).sort((a, b) => b.periodo.localeCompare(a.periodo) || a.tipo.localeCompare(b.tipo));
    const t = tabla(['Período', 'Tipo', 'Estado', 'Neto', 'Costo', 'Fecha de pago', 'Archivo', ''], rs.map((r) => fila(H.periodoTexto(r.periodo), r.tipo, pill(H.vale(r) ? ((r.versiones || []).length ? 'Reemplazado' : 'Cargado') : 'Anulado'), num(r.neto), num(r.costo), ff(r.fecha_pago), enlace(r.adjunto),
      acciones(...(H.vale(r) ? botonesRecibo(l, r, r.periodo, r.tipo) : []), H.vale(r) && esAdmin() && (r.versiones || []).length ? boton(`Versiones (${r.versiones.length})`, 'gs-act', () => verVersiones(r)) : null))), 'Esta persona no tiene recibos cargados.');
    box.replaceChildren(barra(s, puede() ? boton('Subir recibo', 'gs-btn', () => abrirRecibo({ legajo_id: l.id })) : null),
      nota(`${H.nombreDe(l)} · ingreso ${ff(l.fecha_ingreso) || 'sin fecha'}${l.fecha_baja ? ` · baja ${ff(l.fecha_baja)}` : ''} · ${H.imputacionDe(l, 1).estacion}`), t);
  });

  /* ---------- Gastos › Resumen: haberes por estación (sin nombres) ---------- */
  dash.draw('gas_haberes', (box) => {
    const ts = filas('haberes_totales');
    const pers = [...new Set(ts.map((t) => t.periodo))].sort().reverse().slice(0, 12);
    const de = (p, id) => ts.find((t) => t.periodo === p && t.estacion_id === id) || {};
    const t = tabla(['Mes', ...IDS.flatMap((id) => [`${NOMBRE[id]} · netos`, `${NOMBRE[id]} · cargas sociales`])], pers.map((p) => fila(H.periodoTexto(p), ...IDS.flatMap((id) => [num(de(p, id).netos || 0), num(de(p, id).cargas_sociales || 0)]))), 'Todavía no hay recibos de haberes cargados.');
    box.replaceChildren(t, nota('Total de netos y de cargas sociales (descuentos retenidos + contribuciones del empleador) por estación y mes, calculado por el servidor desde los recibos que suben el Contador o Recursos Humanos. No muestra sueldos individuales ni se suma a los gastos de arriba.'));
  });

  // legajo: la fecha de baja es obligatoria al dar de baja (de ella sale hasta cuándo corresponde recibo)
  const E = window.ERP; E.antes = E.antes || {};
  const previo = E.antes.legajos;
  E.antes.legajos = (filaL, prev, edicion, extra) => {
    if (previo) previo(filaL, prev, edicion, extra);
    const d = { ...(prev || {}), ...filaL };
    const mal = (m) => { const e = new Error(`No se guardó: ${m}`); e.code = 'validacion'; throw e; };
    if (d.estado === 'Baja' && !d.fecha_baja) mal('al dar de baja, escribí la fecha de baja.');
    if (d.fecha_baja && d.fecha_ingreso && d.fecha_baja < d.fecha_ingreso) mal('la fecha de baja no puede ser anterior a la de ingreso.');
    if (d.fecha_baja && d.estado !== 'Baja') mal('una persona con fecha de baja tiene que estar en estado «Baja».');
  };
}
