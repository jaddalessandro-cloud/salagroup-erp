/**
 * Ventas: cierre de turno, ventas especiales, resumen de ventas y precios vigentes.
 *
 * - Cierre de turno: después de cargar las ventas se rinde lo cobrado por cada medio. El sistema calcula la diferencia
 *   (vendido − cobrado); dentro de la tolerancia el turno queda «Cerrado», por encima pide motivo y queda «Con diferencia»
 *   hasta que Gerencia o un Administrador lo marque «Revisado». Un turno cerrado no se modifica sin reabrirlo.
 * - Ventas especiales: combustible a un precio distinto del de cartel, por surtidor (no suma litros: descuenta),
 *   por cantidad o con envío (suman aparte).
 * - Resumen de ventas: la misma fuente (los turnos y las ventas especiales), por estación, producto, día y turno.
 *
 * Las cuentas son las de functions/lib/cierre.js (las mismas que usa el servidor). Esta pantalla no escribe en la base:
 * cerrar, reabrir, revisar y guardar o anular una venta especial se le piden al servidor, que vuelve a sumar todo.
 */
import * as CI from '../../functions/lib/cierre.js';
import * as TE from '../../functions/lib/terceros.js';
import { reunir } from './cliente.js';

const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const filas = (id) => { const d = window.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
const nf2 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const plata2 = (v) => `$ ${nf2.format(CI.N(v))}`;
const plata = (v) => window.SP.$(Math.round(CI.N(v)));
const cant = (v) => nf0.format(CI.N(v));
const ff = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const hoy = () => window.SP_HOY();
const avisar = (t, err) => { if (window.ERP_AVISAR) window.ERP_AVISAR(t, err); };
const PERM = () => window.ERP_PERMISOS;
const T = () => window.TURNOS;
/* lo que contesta el servidor ya viene escrito para la persona: se muestra tal cual */
const motivoSrv = (ex) => {
  const c = String((ex && ex.code) || '');
  if (/failed-precondition|invalid-argument|permission-denied|aborted/.test(c) && ex.message && !/^(internal|permission-denied)$/i.test(ex.message)) return ex.message;
  return window.ERP.motivo(ex);
};
const COLOR = { Borrador: 'gris', Cerrado: 'verde', 'Con diferencia': 'naranja', Revisado: 'azul' };
const chip = (estado) => el('span', `gs-st ${COLOR[estado] || 'gris'}`, estado);
const difTexto = (d) => (Math.abs(CI.N(d)) < 0.005 ? 'Sin diferencia' : `${plata2(Math.abs(d))} de ${CI.textoDiferencia(d)}`);
const unidadDe = (producto) => (producto === 'GNC' ? 'm³' : producto === 'Lubricantes' ? 'Unidades' : 'Litros');
const enRango = (iso) => {
  const p = window.dash.params(); const d = String(iso || '').slice(0, 10);
  if (p.fecha_desde && p.fecha_hasta) return d >= p.fecha_desde && d <= p.fecha_hasta;
  const [a, b] = window.SP.rango(); const m = d.slice(0, 7); return m >= a && m <= b;
};
const numero = (nombre, valor) => { const i = el('input'); i.type = 'number'; i.name = nombre; i.min = '0'; i.step = '0.01'; i.inputMode = 'decimal'; if (valor != null && valor !== '') i.value = valor; return i; };
const campo = (rot, input, cls) => { const l = el('label', cls || null, rot); l.append(input); return l; };

export function montarVentas(ctx, role) {
  const ERP = window.ERP, dash = window.dash;
  const lee = () => { const P = PERM(); return !!P && P.lee('turnos_cierre'); };
  const puede = () => { const P = PERM(); return !!P && P.lee('ventas_fisicas') && P.editaArea('ventas'); };
  const cfg = () => T().config(filas('config').find((r) => r.id === 'turnos'));
  const de = (fecha, estacion, turno) => { const id = CI.idCierre(fecha, estacion, turno); return filas('turnos_cierre').find((c) => c.id === id) || null; };
  const cuentas = (fecha, estacion, turno, sinId) => CI.cuentasTurno(filas('ventas_fisicas'), filas('ventas_especiales').filter((v) => v.id !== sinId), fecha, estacion, turno);
  /** Desde cuándo se exige cerrar los turnos de una estación: una fecha, { fecha, turno } o null (todavía no se exige). */
  const exigidoDesde = (estacion) => { const C = cfg(); return C.cierre_desde || C.primer_cierre[estacion] || null; };
  const seExige = (fecha, estacion, turno) => CI.seExige(exigidoDesde(estacion), fecha, turno);
  /** Turnos cargados, ya terminados, que se exige cerrar y siguen sin cerrar (del más viejo al más nuevo). */
  const sinCerrar = (ahora) => {
    if (!lee()) return [];
    const C = cfg(), out = [];
    T().cargados(filas('ventas_fisicas')).forEach((c) => {
      if (!T().LISTA.includes(c.turno)) return;
      if (!seExige(c.fecha, c.estacion, c.turno) || ahora < T().vence(c.fecha, c.turno, C.horarios[c.estacion])) return;
      if (!CI.cerrado(de(c.fecha, c.estacion, c.turno))) out.push({ fecha: c.fecha, estacion: c.estacion, turno: c.turno });
    });
    return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.estacion.localeCompare(b.estacion) || T().LISTA.indexOf(a.turno) - T().LISTA.indexOf(b.turno));
  };
  /** Turnos «Con diferencia» que esperan la revisión de Gerencia o de un Administrador. */
  const sinRevisar = () => (lee() ? filas('turnos_cierre').filter((c) => c.estado === 'Con diferencia' && ERP.enUnidad(c)) : []);

  /* ---------- personal de cada estación (para elegir el responsable) ---------- */
  let personal = null;
  const pedirPersonal = () => { if (!personal) personal = ctx.llamar('personalTurnos')({}).then((r) => r.personal || {}).catch((e) => { personal = null; throw e; }); return personal; };

  /* ---------- reabrir ---------- */
  const reabrir = async ({ fecha, estacion, turno }) => {
    const c = de(fecha, estacion, turno);
    if (!CI.cerrado(c)) { avisar('El turno no está cerrado.', true); return false; }
    if (!puede()) { avisar('Tu perfil no reabre turnos.', true); return false; }
    if (!CI.puedeReabrir(role, fecha, hoy())) { avisar(`Pasaron más de ${CI.DIAS_REABRIR} días desde el turno: lo reabre Gerencia o un Administrador.`, true); return false; }
    const r = await ERP.confirmar({
      tipo: 'modificar', titulo: 'Reabrir turno', accion: `Vas a **reabrir** el turno ${turno} del ${ff(fecha)}.`,
      registro: [['Estación', estacion], ['Estado', c.estado], ['Vendido', plata2(c.total_vendido)], ['Cobrado', plata2(c.total_cobrado)], ['Diferencia de cierre', difTexto(c.diferencia)]],
      consecuencias: ['El turno vuelve a «Borrador»: se pueden corregir las ventas y hay que cerrarlo de nuevo.', 'Los valores del cierre anterior quedan guardados en el historial, con tu motivo.', 'Mientras esté abierto, no se puede cerrar el turno siguiente de esa estación.'],
      motivo: true, boton: 'Reabrir turno',
    });
    if (!r) return false;
    try { await ctx.llamar('reabrirTurno')({ fecha, estacion, turno, motivo: r.motivo }); avisar(`Turno reabierto · ${estacion} · ${turno} del ${ff(fecha)}`); return true; } catch (ex) { avisar(motivoSrv(ex), true); return false; }
  };

  /* ---------- ventana de cierre ---------- */
  const abrir = (pre = {}) => {
    const { fecha, estacion, turno } = pre;
    if (!CI.esFecha(fecha) || !CI.ESTACIONES.includes(estacion) || !CI.TURNOS.includes(turno)) return;
    if (!lee()) { avisar('Tu perfil no ve los cierres de turno.', true); return; }
    document.querySelectorAll('dialog.cz-dlg, dialog.tu-dlg').forEach((x) => x.close());
    const previo = de(fecha, estacion, turno), ver = CI.cerrado(previo);
    const cu = cuentas(fecha, estacion, turno), tol = cfg().tolerancia;
    if (!ver && !cu.cargado) { avisar('Primero cargá las ventas del turno (o marcalo «sin ventas»).', true); return; }
    if (!ver && !puede()) { avisar('Tu perfil no cierra turnos.', true); return; }
    // un turno cerrado se muestra con lo que quedó guardado al cerrar
    const tot = ver ? { surtidor: previo.surtidor, descuentos: previo.descuentos, aparte: previo.aparte, vendido: previo.total_vendido, cc: previo.cuenta_corriente } : { surtidor: cu.surtidor, descuentos: cu.descuentos, aparte: cu.aparte, vendido: cu.vendido, cc: cu.cuenta_corriente };

    const d = el('dialog', 'ci-dlg cz-dlg'); d.setAttribute('aria-labelledby', 'cz-tit');
    const cab = el('div', 'ci-cab'); const tit = el('div');
    const h = el('h3', null, ver ? 'Cierre del turno' : 'Cerrar turno'); h.id = 'cz-tit';
    const sub = el('p', 'ci-sub', `${estacion} · ${turno} del ${ff(fecha)}`); if (ver) sub.append(' ', chip(previo.estado));
    tit.append(h, sub);
    const x = el('button', 'cf-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar la ventana'); x.onclick = () => d.close();
    cab.append(tit, x);
    const f = el('form', 'tu-form cz-form'); f.noValidate = true;

    /* lo vendido */
    const tv = el('table', 'tu-tabla cz-vendido'); const tvh = el('thead'); const trh = el('tr');
    [['Producto'], ['Cantidad', 'gs-num'], ['Precio', 'gs-num'], ['Importe', 'gs-num']].forEach(([t, c]) => trh.append(el('th', c || null, t))); tvh.append(trh);
    const tvb = el('tbody');
    Object.entries(cu.productos).forEach(([p, o]) => { const tr = el('tr'); tr.append(el('td', null, p), el('td', 'gs-num', `${cant(o.cantidad)} ${unidadDe(p) === 'm³' ? 'm³' : unidadDe(p) === 'Unidades' ? 'un.' : 'l'}`), el('td', 'gs-num', plata2(o.precio)), el('td', 'gs-num', plata2(o.importe))); tvb.append(tr); });
    if (cu.sin_ventas && !Object.keys(cu.productos).length) { const tr = el('tr'); const td = el('td', null, 'Turno sin ventas por surtidor'); td.colSpan = 4; tr.append(td); tvb.append(tr); }
    const tvf = el('tfoot');
    const pie1 = (rot, v, cls) => { const tr = el('tr', cls || null); const a = el('td', null, rot); a.colSpan = 3; tr.append(a, el('td', 'gs-num', v)); tvf.append(tr); };
    if (CI.N(tot.descuentos) || CI.N(tot.aparte)) {
      pie1('Vendido por surtidor', plata2(tot.surtidor));
      if (CI.N(tot.descuentos)) pie1('Descuentos de ventas especiales por surtidor', `− ${plata2(tot.descuentos)}`);
      if (CI.N(tot.aparte)) pie1('Ventas especiales por cantidad y con envío', `+ ${plata2(tot.aparte)}`);
    }
    pie1('Total vendido', plata2(tot.vendido), 'cz-total');
    tv.append(tvh, tvb, tvf);
    const wv = el('div', 'tu-tabla-w'); wv.append(tv);

    /* lo cobrado */
    const iResp = el('select', 'dash-select'); iResp.name = 'responsable_id'; iResp.add(new Option('Cargando el personal…', ''));
    const iRespTxt = el('input'); iRespTxt.name = 'responsable'; iRespTxt.maxLength = 80; iRespTxt.placeholder = 'Nombre y apellido';
    const lResp = campo('Responsable del turno', iResp, 'cz-ancho'); const lRespTxt = campo('Responsable del turno', iRespTxt, 'cz-ancho'); lRespTxt.hidden = true;
    const iEf = numero('efectivo', ver ? previo.efectivo : ''), iTa = numero('tarjetas', ver ? previo.tarjetas : ''), iQr = numero('qr', ver ? previo.qr : '');
    const iCc = el('input'); iCc.name = 'cuenta_corriente'; iCc.readOnly = true; iCc.tabIndex = -1; iCc.value = plata2(tot.cc); iCc.title = 'Se calcula: suma de las ventas especiales «a cuenta» del turno';
    const iOt = numero('otros', ver ? previo.otros || '' : ''); const iOtDet = el('input'); iOtDet.name = 'otros_detalle'; iOtDet.maxLength = 160; iOtDet.placeholder = 'De qué se trata'; if (ver) iOtDet.value = previo.otros_detalle || '';
    const cobros = el('div', 'tu-campos cz-cobros');
    cobros.append(lResp, lRespTxt, campo('Cobrado en efectivo *', iEf), campo('Cobrado con tarjetas *', iTa), campo('Cobrado con QR y billeteras *', iQr), campo('Vendido en cuenta corriente (calculado)', iCc), campo('Otros medios', iOt), campo('Detalle de otros medios', iOtDet, 'cz-ancho2'));

    /* efectivo que salió */
    const sal = el('div', 'cz-salidas'); const salidas = [];
    const masSal = el('button', 'gs-act', '+ Agregar una salida de efectivo'); masSal.type = 'button';
    const ponerSalida = (s = {}) => {
      if (salidas.length >= CI.MAX_SALIDAS) return;
      const fila = el('div', 'cz-salida');
      const imp = numero('salida_importe', s.importe); imp.setAttribute('aria-label', 'Importe que salió');
      const des = el('select', 'dash-select'); des.setAttribute('aria-label', 'Destino'); CI.DESTINOS.forEach((t) => des.add(new Option(t, t))); if (s.destino) des.value = s.destino;
      const det = el('input'); det.maxLength = 120; det.placeholder = 'Detalle (opcional)'; det.setAttribute('aria-label', 'Detalle de la salida'); det.value = s.detalle || '';
      const q = el('button', 'gs-act', 'Quitar'); q.type = 'button'; q.setAttribute('aria-label', 'Quitar esta salida');
      const o = { imp, des, det };
      q.onclick = () => { salidas.splice(salidas.indexOf(o), 1); fila.remove(); masSal.hidden = false; };
      [imp, des, det, q].forEach((c) => { c.disabled = ver; });
      q.hidden = ver;
      fila.append(imp, des, det, q); sal.append(fila); salidas.push(o);
      masSal.hidden = ver || salidas.length >= CI.MAX_SALIDAS;
    };
    if (ver) (previo.salidas || []).forEach(ponerSalida);
    masSal.onclick = () => { ponerSalida(); salidas[salidas.length - 1].imp.focus(); };
    masSal.hidden = ver;
    const blSal = el('div', 'cz-bloque');
    blSal.append(el('h4', null, 'Efectivo que salió de la estación (opcional)'), el('p', 'sp-note', 'Retiros, depósitos y traslados del efectivo del turno. No cambian la diferencia: dejan dicho adónde fue la plata.'), sal, masSal);
    if (ver && !(previo.salidas || []).length) sal.append(el('p', 'tu-det', 'No se registraron salidas de efectivo.'));

    /* diferencia, en grande */
    const dif = el('div', 'cz-dif'); dif.setAttribute('role', 'status'); dif.setAttribute('aria-live', 'polite');
    const difK = el('span', 'cz-dif-k', 'Diferencia de cierre'); const difV = el('b', 'cz-dif-v'); const difS = el('span', 'cz-dif-s'); dif.append(difK, difV, difS);
    const iMotTipo = el('select', 'dash-select'); iMotTipo.name = 'motivo_tipo'; iMotTipo.add(new Option('Elegí el motivo…', '')); CI.MOTIVOS.forEach((m) => iMotTipo.add(new Option(m, m)));
    const iMot = el('textarea'); iMot.name = 'motivo'; iMot.rows = 2; iMot.maxLength = 400; iMot.placeholder = 'Qué pasó (al menos 10 letras)';
    const blMot = el('div', 'tu-campos tu-abajo cz-motivo'); blMot.append(campo('Motivo de la diferencia *', iMotTipo), campo('Explicación *', iMot)); blMot.hidden = true;
    const iObs = el('input'); iObs.name = 'observaciones'; iObs.maxLength = 300; iObs.placeholder = 'Opcional';
    const lObs = el('div', 'tu-campos cz-obs'); lObs.append(campo('Observaciones del cierre', iObs, 'cz-ancho'));
    const err = el('p', 'ci-err'); err.hidden = true; err.setAttribute('role', 'alert');
    const decir = (t) => { err.textContent = t; err.hidden = !t; if (t) err.scrollIntoView({ block: 'nearest' }); };

    const leer = () => ({
      responsable: lRespTxt.hidden ? (iResp.selectedOptions[0] && iResp.value ? iResp.selectedOptions[0].textContent : '') : iRespTxt.value.trim(), responsable_id: lRespTxt.hidden ? iResp.value : '',
      efectivo: iEf.value, tarjetas: iTa.value, qr: iQr.value, otros: iOt.value, otros_detalle: iOtDet.value.trim(),
      salidas: salidas.filter((s) => s.imp.value !== '').map((s) => ({ importe: s.imp.value, destino: s.des.value, detalle: s.det.value.trim() })),
      motivo_tipo: iMotTipo.value, motivo: iMot.value.trim(), observaciones: iObs.value.trim(),
    });
    const pintar = () => {
      const c = leer();
      const cobrado = ver ? previo.total_cobrado : CI.totalCobrado(c, tot.cc);
      const dv = ver ? previo.diferencia : CI.diferencia(tot.vendido, cobrado);
      const tolV = ver && previo.tolerancia != null ? previo.tolerancia : tol;
      const fuera = CI.estadoPorDiferencia(dv, tolV) === 'Con diferencia';
      const falta = !ver && [iEf, iTa, iQr].some((i) => i.value === '');
      difV.textContent = falta ? '—' : difTexto(dv);
      difS.textContent = falta ? `Escribí lo cobrado por cada medio (puede ser cero). Vendido: ${plata2(tot.vendido)}.` : `Vendido ${plata2(tot.vendido)} − cobrado ${plata2(cobrado)} · tolerancia ${plata2(tolV)}${fuera ? ': la supera' : ''}`;
      dif.className = `cz-dif ${falta ? 'cz-espera' : fuera ? 'cz-fuera' : 'cz-bien'}`;
      blMot.hidden = ver ? !previo.motivo : falta || !fuera;
      return { cobrado, dv, fuera };
    };
    [iEf, iTa, iQr, iOt].forEach((i) => i.addEventListener('input', () => { decir(''); pintar(); }));

    const ok = el('button', 'gs-btn', 'Cerrar turno'); ok.type = 'submit';
    const no = el('button', 'gs-act', ver ? 'Salir' : 'Cancelar'); no.type = 'button'; no.onclick = () => d.close();
    const corregir = el('button', 'gs-act', 'Corregir las ventas'); corregir.type = 'button'; corregir.hidden = ver || !ERP.turnos; corregir.onclick = () => { d.close(); ERP.turnos.abrir({ fecha, estacion, turno }); };
    const bReabrir = el('button', 'gs-btn', 'Reabrir turno'); bReabrir.type = 'button'; bReabrir.hidden = true;
    bReabrir.onclick = async () => { if (await reabrir({ fecha, estacion, turno })) d.close(); };
    const iNota = el('input'); iNota.maxLength = 400; iNota.placeholder = 'Nota de la revisión (opcional)'; iNota.setAttribute('aria-label', 'Nota de la revisión'); iNota.className = 'cz-nota'; iNota.hidden = true;
    const bRev = el('button', 'gs-btn', 'Marcar revisado'); bRev.type = 'button'; bRev.hidden = true;
    bRev.onclick = async () => {
      const r = await ERP.confirmar({ tipo: 'modificar', titulo: 'Marcar turno revisado', accion: `Vas a marcar como **revisado** el turno ${turno} del ${ff(fecha)}.`, registro: [['Estación', estacion], ['Responsable', previo.responsable], ['Diferencia de cierre', difTexto(previo.diferencia)], ['Motivo', `${previo.motivo_tipo}: ${previo.motivo}`], ['Nota de la revisión', iNota.value.trim()]], consecuencias: ['El turno pasa de «Con diferencia» a «Revisado» y deja de figurar entre los pendientes de revisión.', 'No cambia ningún importe: la diferencia y su motivo quedan como están.', 'Queda anotado en el historial quién lo revisó.'], boton: 'Marcar revisado' });
      if (!r) return;
      bRev.disabled = true;
      try { await ctx.llamar('revisarTurno')({ fecha, estacion, turno, nota: iNota.value.trim() }); avisar(`Turno revisado · ${estacion} · ${turno} del ${ff(fecha)}`); d.close(); } catch (ex) { decir(motivoSrv(ex)); bRev.disabled = false; }
    };
    const pie = el('div', 'ci-pie'); pie.append(ok, bReabrir, iNota, bRev, corregir, no);

    if (ver) {
      [iResp, iRespTxt, iEf, iTa, iQr, iOt, iOtDet, iMotTipo, iMot, iObs].forEach((i) => { i.disabled = true; });
      lResp.hidden = true; lRespTxt.hidden = false; iRespTxt.value = previo.responsable || '';
      iMotTipo.value = previo.motivo_tipo || ''; iMot.value = previo.motivo || ''; iObs.value = previo.observaciones || ''; lObs.hidden = !previo.observaciones;
      ok.hidden = true;
      bReabrir.hidden = !puede() || !CI.puedeReabrir(role, fecha, hoy());
      const rev = previo.estado === 'Con diferencia' && CI.puedeRevisar(role); bRev.hidden = !rev; iNota.hidden = !rev;
    }
    const datos = el('p', 'tu-det cz-datos');
    if (ver) {
      ERP.pedirNombres([previo.cerrado_por, previo.revisado_por].filter(Boolean), []);
      const lineas = [`Cerrado por ${ERP.nombre(previo.cerrado_por)} el ${ERP.fechaHora(previo.cerrado)}.`];
      if (previo.estado === 'Revisado') lineas.push(`Revisado por ${ERP.nombre(previo.revisado_por)}${previo.revision_nota ? `: ${previo.revision_nota}` : ''}.`);
      if ((previo.reaperturas || []).length) lineas.push(`Se reabrió ${previo.reaperturas.length === 1 ? 'una vez' : `${previo.reaperturas.length} veces`}; el último motivo: ${previo.reaperturas[previo.reaperturas.length - 1].motivo}.`);
      if (!bReabrir.hidden) lineas.push('Para corregir las ventas o los cobros hay que reabrirlo.');
      else if (puede()) lineas.push(`Pasaron más de ${CI.DIAS_REABRIR} días: lo reabre Gerencia o un Administrador.`);
      datos.textContent = lineas.join(' ');
    } else if (previo && (previo.reaperturas || []).length) datos.textContent = `Este turno se reabrió: ${previo.reaperturas[previo.reaperturas.length - 1].motivo}. Hay que cerrarlo de nuevo.`;
    else datos.hidden = true;

    f.append(el('h4', null, 'Lo vendido'), wv, el('h4', null, 'Lo cobrado'), cobros, blSal, dif, blMot, lObs, datos, err, pie);
    d.append(cab, f); document.body.append(d);
    d.addEventListener('close', () => d.remove());

    /* personal: una lista con los legajos activos de la estación; si no hay ninguno cargado, se escribe el nombre */
    if (!ver) {
      pedirPersonal().then((p) => {
        const lista = p[estacion] || [];
        if (!lista.length) { lResp.hidden = true; lRespTxt.hidden = false; iRespTxt.value = pre.responsable || (previo && previo.responsable) || ''; return; }
        iResp.replaceChildren(new Option('Elegí quién estuvo a cargo…', ''), ...lista.map((l) => new Option(l.nombre, l.id)));
        const antes = previo && previo.responsable_id && lista.some((l) => l.id === previo.responsable_id) ? previo.responsable_id : '';
        const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
        const dicho = norm(pre.responsable || filas('ventas_fisicas').filter((r) => r.fecha === fecha && r.estacion === estacion && r.turno === turno).map((r) => r.responsable).find(Boolean));
        const igual = dicho ? lista.find((l) => norm(l.nombre) === dicho) : null;
        iResp.value = antes || (igual ? igual.id : '');
      }).catch(() => { lResp.hidden = true; lRespTxt.hidden = false; decir('No se pudo traer la lista del personal: revisá la conexión y volvé a abrir el cierre.'); });
    }

    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (ver) return;
      const c = leer(); const ahoraCu = cuentas(fecha, estacion, turno);
      const mal = CI.validarCierre(c, ahoraCu, tol) || CI.continuidad(filas('turnos_cierre'), cfg(), fecha, estacion, turno, exigidoDesde(estacion));
      if (mal) { decir(mal); return; }
      const { cobrado, dv, fuera } = pintar();
      const delDia = CI.TURNOS.reduce((s, t) => CI.r2(s + cuentas(fecha, estacion, t).vendido), 0);
      const r = await ERP.confirmar({
        tipo: 'agregar', titulo: 'Cerrar turno', accion: `Vas a **cerrar** el turno ${turno} del ${ff(fecha)}.`,
        registro: [['Estación', estacion], ['Responsable', c.responsable], ['Vendido', plata2(ahoraCu.vendido)], ['Cobrado', plata2(cobrado)], ['Diferencia de cierre', difTexto(dv)], ['Tolerancia', plata2(tol)], ...(fuera ? [['Motivo de la diferencia', `${c.motivo_tipo}: ${c.motivo}`]] : []), ...(c.salidas.length ? [['Efectivo que salió', plata2(c.salidas.reduce((s, x) => s + CI.N(x.importe), 0))]] : [])],
        consecuencias: [fuera ? 'El turno queda «Con diferencia» hasta que Gerencia o un Administrador lo revise.' : 'El turno queda «Cerrado».', `El día ${ff(fecha).slice(0, 5)} de ${estacion} suma ${plata2(delDia)}.`, 'Después de cerrar, modificarlo pide reabrir con motivo.'],
        boton: 'Cerrar turno',
      });
      if (!r) return;
      ok.disabled = true; ok.textContent = 'Cerrando…';
      try {
        const res = await ctx.llamar('cerrarTurno')({ fecha, estacion, turno, ...c });
        d.close();
        avisar(`Turno cerrado · ${estacion} · ${turno} del ${ff(fecha)} · ${res.estado === 'Con diferencia' ? `con diferencia: ${difTexto(res.diferencia)}` : difTexto(res.diferencia).toLowerCase()}`);
      } catch (ex) { decir(motivoSrv(ex)); ok.disabled = false; ok.textContent = 'Cerrar turno'; }
    });
    d.showModal(); pintar();
    if (!ver) iEf.focus();
  };

  ERP.cierre = { de, cerrado: CI.cerrado, color: (e) => COLOR[e] || 'gris', cuentas, exigidoDesde, seExige, sinCerrar, sinRevisar, abrir, reabrir, puede, lee, difTexto, puedeRevisar: () => CI.puedeRevisar(role), TOLERANCIA: CI.TOLERANCIA };

  /* ================= ventas especiales ================= */
  const VE = 'ventas_especiales';
  const leeVE = () => { const P = PERM(); return !!P && P.lee(VE); };
  const clientes = () => { const P = PERM(); return P && P.lee('clientes') ? filas('clientes').filter((c) => CI.vale(c)) : []; };
  const nombreCliente = (c) => c.razon_social || c.nombre || c.id;
  const precios = () => { const P = PERM(); return P && P.lee('precios') ? filas('precios') : []; };

  const abrirVE = (previa) => {
    if (!puede()) { avisar('Tu perfil no carga ventas especiales.', true); return; }
    document.querySelectorAll('dialog.cz-dlg, dialog.tu-dlg').forEach((x) => x.close());
    const v0 = previa || {};
    const d = el('dialog', 'ci-dlg cz-dlg ve-dlg'); d.setAttribute('aria-labelledby', 've-tit');
    const cab = el('div', 'ci-cab'); const tit = el('div'); const h = el('h3', null, previa ? `Modificar la venta especial ${previa.id}` : 'Cargar venta especial'); h.id = 've-tit';
    tit.append(h, el('p', 'ci-sub', 'Combustible vendido a un precio distinto del de cartel. El importe se calcula solo.'));
    const x = el('button', 'cf-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar la ventana'); x.onclick = () => d.close();
    cab.append(tit, x);
    const f = el('form', 'tu-form ve-form'); f.noValidate = true;

    const iFecha = el('input'); iFecha.type = 'date'; iFecha.max = hoy(); iFecha.value = CI.esFecha(v0.fecha) ? v0.fecha : hoy();
    const sel = window.ERP_EST && window.ERP_EST.normalizarSeleccion ? window.ERP_EST.normalizarSeleccion(dash.params().est || '') : [];
    const nombreEst = (id) => CI.ESTACIONES.find((e) => e.toLowerCase() === String(id).toLowerCase());
    const iEst = el('select', 'dash-select'); CI.ESTACIONES.forEach((e) => iEst.add(new Option(e, e)));
    iEst.value = CI.ESTACIONES.includes(v0.estacion) ? v0.estacion : (sel.length === 1 && nombreEst(sel[0])) || CI.ESTACIONES[0];
    const iTur = el('select', 'dash-select'); CI.TURNOS.forEach((t) => iTur.add(new Option(t, t))); if (v0.turno) iTur.value = v0.turno;
    const iCanal = el('select', 'dash-select'); CI.CANALES.forEach((t) => iCanal.add(new Option(t, t))); if (v0.canal) iCanal.value = v0.canal;
    const iProd = el('select', 'dash-select');
    const iCant = numero('cantidad', v0.cantidad), iPrecio = numero('precio', v0.precio);
    const iImp = el('input'); iImp.readOnly = true; iImp.tabIndex = -1;
    const iCobro = el('select', 'dash-select'); CI.COBROS.forEach((t) => iCobro.add(new Option(t, t))); if (v0.cobro) iCobro.value = v0.cobro;
    const iBus = el('input'); iBus.type = 'search'; iBus.placeholder = 'Buscar cliente…'; iBus.setAttribute('aria-label', 'Buscar cliente');
    const iCli = el('select', 'dash-select');
    const iPat = el('input'); iPat.maxLength = 12; iPat.placeholder = 'AA 123 BB'; iPat.value = v0.patente || ''; iPat.setAttribute('list', 've-patentes');
    const dlPat = el('datalist'); dlPat.id = 've-patentes';
    const iDir = el('input'); iDir.maxLength = 200; iDir.value = v0.direccion || '';
    const iEnt = el('input'); iEnt.type = 'date'; iEnt.value = CI.esFecha(v0.fecha_entrega) ? v0.fecha_entrega : '';
    const iFlete = numero('flete', v0.flete || '');
    const iObs = el('input'); iObs.maxLength = 300; iObs.placeholder = 'Opcional'; iObs.value = v0.observacion || '';
    const lCant = campo('Litros *', iCant), lPrecio = campo('Precio por litro *', iPrecio);
    const lDir = campo('Dirección de entrega *', iDir, 'cz-ancho2'), lEnt = campo('Fecha de entrega *', iEnt), lFlete = campo('Flete (si se cobra)', iFlete);
    const lCli = el('label', 'cz-ancho2', 'Cliente'); lCli.append(iBus, iCli);
    const arriba = el('div', 'tu-campos'); arriba.append(campo('Fecha *', iFecha), campo('Estación *', iEst), campo('Turno *', iTur), campo('Canal *', iCanal));
    const medio = el('div', 'tu-campos ve-medio'); medio.append(campo('Combustible *', iProd), lCant, lPrecio, campo('Importe (calculado)', iImp));
    const abajo = el('div', 'tu-campos'); abajo.append(campo('Forma de cobro *', iCobro), lCli, campo('Patente', iPat), lDir, lEnt, lFlete, campo('Observación', iObs, 'cz-ancho'));
    const info = el('p', 'tu-ya ve-info'); info.setAttribute('role', 'status');
    const err = el('p', 'ci-err'); err.hidden = true; err.setAttribute('role', 'alert');
    const decir = (t) => { err.textContent = t; err.hidden = !t; if (t) err.scrollIntoView({ block: 'nearest' }); };
    const ok = el('button', 'gs-btn', previa ? 'Guardar cambios' : 'Agregar venta especial'); ok.type = 'submit';
    const no = el('button', 'gs-act', 'Cancelar'); no.type = 'button'; no.onclick = () => d.close();
    const pie = el('div', 'ci-pie'); pie.append(ok, no);
    f.append(arriba, medio, abajo, dlPat, info, err, pie);
    d.append(cab, f); document.body.append(d);
    d.addEventListener('close', () => d.remove());

    const armarProductos = () => {
      const antes = iProd.value || v0.producto;
      const lista = T().productosDe(filas('ventas_fisicas'), precios(), iEst.value).filter((p) => !CI.sinEspecial(p));
      const todos = (lista.length ? lista : T().PRODUCTOS.map((p) => p.nombre).filter((p) => !CI.sinEspecial(p)));
      if (antes && !todos.includes(antes) && !CI.sinEspecial(antes)) todos.push(antes);
      iProd.replaceChildren(...todos.map((p) => new Option(p, p)));
      if (todos.includes(antes)) iProd.value = antes;
    };
    const armarClientes = () => {
      const q = iBus.value.trim().toLowerCase(); const antes = iCli.value || v0.cliente || '';
      // un cliente dado de baja no aparece para elegir en una venta nueva (sí el que ya tenía la venta que se está modificando)
      const lista = clientes().filter((c) => TE.activo(c) || c.id === antes).filter((c) => !q || nombreCliente(c).toLowerCase().includes(q) || String(c.cuit || '').includes(q) || c.id === antes).sort((a, b) => nombreCliente(a).localeCompare(nombreCliente(b), 'es'));
      iCli.replaceChildren(new Option('— Sin cliente —', ''), ...lista.map((c) => new Option(`${nombreCliente(c)}${c.cuit ? ` · ${c.cuit}` : ''}`, c.id)));
      iCli.value = lista.some((c) => c.id === antes) ? antes : '';
    };
    // primero las patentes autorizadas en la ficha del cliente; después las que ya se usaron en sus ventas
    const armarPatentes = () => { const c = iCli.value ? clientes().find((x) => x.id === iCli.value) : null; const usadas = new Set([...(c && Array.isArray(c.patentes) ? c.patentes : []), ...filas(VE).filter((v) => v.patente && (!iCli.value || v.cliente === iCli.value)).map((v) => v.patente)]); dlPat.replaceChildren(...[...usadas].slice(0, 60).map((p) => new Option(p))); };
    const leer = () => ({
      ...(previa ? { id: previa.id } : {}), fecha: iFecha.value, estacion: iEst.value, turno: iTur.value, producto: iProd.value, cantidad: iCant.value, precio: iPrecio.value, canal: iCanal.value, cobro: iCobro.value,
      cliente: iCli.value, patente: iPat.value.trim(), observacion: iObs.value.trim(), direccion: iDir.value.trim(), fecha_entrega: iEnt.value, flete: iCanal.value === 'Con envío' ? iFlete.value : '',
    });
    /* precio de cartel con el que se compara: el del turno si la venta pasó por el surtidor; si no, el vigente en Precios */
    const cartelDe = (v, cu) => { const p = cu.productos[v.producto]; if (v.canal === 'Por surtidor') return p ? p.precio : 0; const vig = CI.precioVigente(precios(), v.estacion, v.producto, v.fecha); return (p && p.precio) || (vig ? vig.precio : 0); };
    const pintar = () => {
      const v = leer(); const envio = v.canal === 'Con envío'; const gnc = v.producto === 'GNC';
      [lDir, lEnt, lFlete].forEach((l) => { l.hidden = !envio; });
      lCant.firstChild.textContent = gnc ? 'm³ *' : 'Litros *'; lPrecio.firstChild.textContent = gnc ? 'Precio por m³ *' : 'Precio por litro *';
      lCli.firstChild.textContent = v.cobro === 'A cuenta' ? 'Cliente *' : 'Cliente';
      const imp = CI.importeEspecial(v); iImp.value = CI.N(v.cantidad) > 0 && CI.N(v.precio) > 0 ? plata2(imp) : '';
      const cu = cuentas(v.fecha, v.estacion, v.turno, previa && previa.id); const p = cu.productos[v.producto]; const cartel = cartelDe(v, cu);
      const partes = [];
      if (v.canal === 'Por surtidor') {
        if (!p) partes.push(`${v.producto} no figura en el turno ${v.turno} del ${ff(v.fecha)} de ${v.estacion}: primero hay que cargar el turno. Una venta por surtidor no suma litros; dice que una parte se vendió a otro precio.`);
        else {
          partes.push(`En el turno hay ${cant(p.cantidad)} ${gnc ? 'm³' : 'litros'} de ${v.producto} a ${plata2(p.precio)}${p.especial ? ` (${cant(p.especial)} ya a precio especial)` : ''}.`);
          if (CI.N(v.cantidad) > 0 && CI.N(v.precio) > 0) partes.push(`El total del turno ${p.precio >= CI.N(v.precio) ? 'baja' : 'sube'} ${plata2(Math.abs(CI.r2((p.precio - CI.N(v.precio)) * CI.N(v.cantidad))))}; los litros no cambian.`);
        }
      } else {
        partes.push(`${v.canal === 'Con envío' ? 'Con envío: se entrega en el domicilio del cliente.' : 'Por cantidad: el cliente retira en la estación.'} No pasa por los surtidores: suma al día de ${v.estacion} aparte del turno.`);
        if (cartel) partes.push(`Precio de cartel: ${plata2(cartel)}.`);
      }
      if (cartel && CI.N(v.precio) > cartel + 0.004) partes.push('El precio es mayor que el de cartel: se va a pedir que lo confirmes.');
      if (CI.cerrado(de(v.fecha, v.estacion, v.turno))) partes.push(`El turno ${v.turno} del ${ff(v.fecha)} está cerrado: esta venta lo reabre.`);
      info.textContent = partes.join(' ');
      return { v, cu, cartel };
    };
    armarProductos(); armarClientes(); armarPatentes();
    iEst.addEventListener('change', armarProductos);
    iBus.addEventListener('input', armarClientes);
    iCli.addEventListener('change', armarPatentes);
    f.addEventListener('input', () => { decir(''); pintar(); });
    f.addEventListener('change', () => { decir(''); pintar(); });

    const enviar = async (v, confirma) => ctx.llamar('guardarVentaEspecial')({ ...v, ...(confirma ? { confirma_precio: true } : {}) });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const { v, cu, cartel } = pintar();
      const mal = CI.validarEspecial(v, cu, hoy());
      if (mal) { decir(mal); return; }
      const cli = clientes().find((c) => c.id === v.cliente); const total = CI.totalEspecial(v); const gnc = v.producto === 'GNC'; const u = gnc ? 'm³' : 'litros';
      const caro = cartel > 0 && CI.N(v.precio) > cartel + 0.004;
      const tocados = [...new Map([previa, v].filter(Boolean).map((t) => [CI.idCierre(t.fecha, t.estacion, t.turno), t])).values()].filter((t) => CI.cerrado(de(t.fecha, t.estacion, t.turno)));
      const desc = v.canal === 'Por surtidor' ? CI.r2((cartel - CI.N(v.precio)) * CI.N(v.cantidad)) : 0;
      const cons = [];
      if (v.canal === 'Por surtidor') cons.push(`El total del turno ${desc >= 0 ? 'baja' : 'sube'} ${plata2(Math.abs(desc))} ${desc >= 0 ? 'por el descuento' : 'por el recargo'} (precio de cartel ${plata2(cartel)}).`, 'Los litros del turno no cambian.');
      else cons.push(`Suma ${cant(v.cantidad)} ${u} y ${plata2(total)} al día ${ff(v.fecha).slice(0, 5)} de ${v.estacion}, aparte de los surtidores.`);
      if (v.cobro === 'A cuenta') cons.push(`Se carga ${plata2(total)} en la cuenta corriente de ${cli ? nombreCliente(cli) : 'el cliente'} y queda pendiente de facturar.`);
      else if (previa && previa.cobro === 'A cuenta') cons.push('El cargo que tenía en la cuenta corriente del cliente se anula.');
      cons.push('Queda anotado en el historial y se puede modificar o anular.');
      // control de crédito: avisa con los tres números, no bloquea (la decisión es de quien carga)
      let credito = '';
      if (v.cobro === 'A cuenta' && cli && CI.N(cli.limite_credito) > 0) {
        const d = reunir('clientes', cli);
        if (d.conPagos) {
          const yaEsta = previa && previa.cobro === 'A cuenta' && previa.cliente === v.cliente ? CI.totalEspecial(previa) : 0; // al modificar, el cargo anterior ya está en el saldo
          const x = TE.creditoSuperado(cli, d.saldo - yaEsta, total);
          if (x) credito = `Con esta venta ${nombreCliente(cli)} supera su límite de crédito: debe ${plata2(x.saldo)}, esta venta suma ${plata2(x.venta)} y el límite es ${plata2(x.limite)}. Se puede guardar igual.`;
        }
      }
      const patAut = cli && !TE.patenteAutorizada(cli, v.patente) ? `La patente ${CI.patente(v.patente) || v.patente} no está entre las autorizadas en la ficha de ${nombreCliente(cli)} (${cli.patentes.slice(0, 6).join(', ')}${cli.patentes.length > 6 ? '…' : ''}). Se puede guardar igual.` : '';
      const r = await ERP.confirmar({
        tipo: previa ? 'modificar' : 'agregar', titulo: previa ? 'Modificar venta especial' : 'Agregar venta especial', accion: previa ? `Vas a **modificar** la venta especial ${previa.id}.` : 'Vas a **agregar** una venta especial.',
        registro: [['Combustible', `${v.producto} · ${cant(v.cantidad)} ${u} × ${plata2(v.precio)} = ${plata2(CI.importeEspecial(v))}`], ...(v.canal === 'Con envío' && CI.N(v.flete) > 0 ? [['Flete', plata2(v.flete)], ['Total', plata2(total)]] : []), ['Canal', v.canal], ['Cliente', cli ? nombreCliente(cli) : ''], ['Patente', CI.patente(v.patente) || v.patente], ['Forma de cobro', v.cobro], ['Estación y turno', `${v.estacion} · ${ff(v.fecha)} · Turno ${v.turno}`], ...(v.canal === 'Con envío' ? [['Entrega', `${v.direccion} · ${ff(v.fecha_entrega)}`]] : [])],
        advertencias: [...tocados.map((t) => `El turno ${t.turno} del ${ff(t.fecha).slice(0, 5)} está cerrado. Esta venta lo reabre: después hay que cerrarlo de nuevo.`), caro ? `El precio (${plata2(v.precio)}) es mayor que el de cartel (${plata2(cartel)}). Si es correcto, confirmá.` : '', credito, patAut],
        consecuencias: cons, boton: previa ? 'Guardar cambios' : 'Agregar venta especial',
      });
      if (!r) return;
      ok.disabled = true;
      try {
        let res;
        try { res = await enviar(v, caro); } catch (ex) {
          // el servidor conoce un precio de cartel que la pantalla no tenía: pide la confirmación y vuelve a enviar
          if (!(ex && ex.details && ex.details.pedir === 'confirma_precio')) throw ex;
          const r2 = await ERP.confirmar({ tipo: 'modificar', titulo: 'Confirmar el precio', accion: 'El precio es **mayor** que el de cartel.', registro: [['Precio de la venta', plata2(v.precio)], ['Precio de cartel', plata2(ex.details.cartel)]], consecuencias: ['Si confirmás, la venta se guarda con ese precio.'], boton: 'Confirmar el precio' });
          if (!r2) { ok.disabled = false; return; }
          res = await enviar(v, true);
        }
        d.close();
        avisar(`Venta especial ${res.id} guardada · ${plata2(res.total)}${(res.reabrio || []).length ? ' · el turno quedó reabierto: hay que cerrarlo de nuevo' : ''}`);
      } catch (ex) { decir(motivoSrv(ex)); ok.disabled = false; }
    });
    d.showModal(); pintar();
  };

  const anularVE = async (v) => {
    const cu = cuentas(v.fecha, v.estacion, v.turno, v.id); const p = cu.productos[v.producto];
    const desc = v.canal === 'Por surtidor' && p ? CI.r2((p.precio - CI.N(v.precio)) * CI.N(v.cantidad)) : 0;
    const total = CI.totalEspecial(v); const cerr = CI.cerrado(de(v.fecha, v.estacion, v.turno));
    const r = await ERP.confirmar({
      tipo: 'quitar', titulo: 'Anular venta especial', accion: `Vas a **anular** la venta especial ${v.id}.`,
      registro: [['Combustible', `${v.producto} · ${cant(v.cantidad)} ${v.unidad === 'm³' ? 'm³' : 'litros'} · ${plata2(total)}`], ['Canal', v.canal], ['Cliente', v.cliente_nombre], ['Estación y turno', `${v.estacion} · Turno ${v.turno} del ${ff(v.fecha)}`]],
      advertencias: [cerr ? `El turno ${v.turno} del ${ff(v.fecha).slice(0, 5)} está cerrado. Anular esta venta lo reabre: después hay que cerrarlo de nuevo.` : ''],
      consecuencias: [v.canal === 'Por surtidor' ? `El total del turno ${desc >= 0 ? 'sube' : 'baja'} ${plata2(Math.abs(desc))}, porque esos litros vuelven a precio de cartel.` : `El día de ${v.estacion} deja de sumar ${cant(v.cantidad)} ${v.unidad === 'm³' ? 'm³' : 'litros'} y ${plata2(total)}.`, v.cobro === 'A cuenta' ? `El saldo del cliente baja ${plata2(total)}: se anula el cargo de su cuenta corriente.` : '', 'No se borra: queda como Anulada.'],
      motivo: true, boton: 'Anular venta especial',
    });
    if (!r) return;
    try { await ctx.llamar('anularVentaEspecial')({ id: v.id, motivo: r.motivo }); avisar(`Venta especial ${v.id} anulada`); } catch (ex) { avisar(motivoSrv(ex), true); }
  };

  // la patente se guarda sin espacios; se muestra como se escribe: AA 123 BB o AAA 123
  const patente = (s) => { const t = String(s || ''); const m = /^([A-Z]{2})(\d{3})([A-Z]{2})$/.exec(t) || /^([A-Z]{3})(\d{3})()$/.exec(t); return m ? [m[1], m[2], m[3]].filter(Boolean).join(' ') : t; };
  const vesPeriodo = () => filas(VE).filter((v) => ERP.enUnidad(v) && enRango(v.fecha));
  dash.draw('ve_tiles', (div) => {
    if (!leeVE()) { div.replaceChildren(); return; }
    const v = vesPeriodo().filter(CI.vale);
    const litros = v.filter((x) => x.unidad !== 'm³').reduce((s, x) => s + CI.N(x.cantidad), 0);
    // el descuento se calcula con el precio que el turno tiene hoy (el mismo que usan el cierre y el Resumen de ventas), no con el guardado al cargar la venta
    const turnosV = new Map(); v.filter((x) => x.canal === 'Por surtidor').forEach((x) => turnosV.set(CI.idCierre(x.fecha, x.estacion, x.turno), x));
    let desc = 0; turnosV.forEach((x) => { desc = CI.r2(desc + cuentas(x.fecha, x.estacion, x.turno).descuentos); });
    const aparte = v.filter((x) => x.canal !== 'Por surtidor').reduce((s, x) => CI.r2(s + CI.totalEspecial(x)), 0);
    const cc = v.filter((x) => x.cobro === 'A cuenta' && x.pendiente_facturar).reduce((s, x) => CI.r2(s + CI.totalEspecial(x)), 0);
    const tile = (k, val, s) => { const c = el('div', 'sp-card sp-tile'); c.append(el('p', 'k', k), el('p', 'v', val), el('p', 's', s)); return c; };
    div.replaceChildren(
      tile('Ventas especiales', String(v.length), v.length ? `${cant(litros)} litros a precio especial` : 'Ninguna en el período'),
      tile('Descuento otorgado', plata(desc), 'Por surtidor: lo que bajó el total de los turnos'),
      tile('Por cantidad y con envío', plata(aparte), 'Suman aparte de los surtidores'),
      tile('A cuenta, sin facturar', plata(cc), 'Cargado en la cuenta corriente del cliente'),
    );
  });
  dash.draw('ve_lista', (tb) => {
    document.querySelectorAll('[data-ve-nueva]').forEach((b) => { b.hidden = !puede(); });
    if (!leeVE()) { tb.replaceChildren(); return; }
    const lista = vesPeriodo().sort((a, b) => b.fecha.localeCompare(a.fecha) || String(b.creado || '').localeCompare(String(a.creado || '')));
    if (!lista.length) return window.spVacia(tb, 14, 'No hay ventas especiales en el período y la unidad elegidos.');
    const verL = ERP.tramo(tb, lista);
    tb.replaceChildren(...verL.map((v) => {
      const tr = el('tr'); const anu = !CI.vale(v); if (anu) tr.className = 've-anulada';
      const u = v.unidad === 'm³' ? 'm³' : 'l';
      tr.append(el('td', null, v.id), el('td', null, ff(v.fecha)), el('td', null, v.estacion), el('td', null, v.turno), el('td', null, v.producto), el('td', 'gs-num', `${cant(v.cantidad)} ${u}`), el('td', 'gs-num', plata2(v.precio)), el('td', 'gs-num', plata2(CI.totalEspecial(v))), el('td', null, v.canal), el('td', null, v.cobro), el('td', null, v.cliente_nombre || ''), el('td', null, patente(v.patente)));
      const te = el('td'); te.append(el('span', `gs-st ${anu ? 'gris' : v.pendiente_facturar ? 'naranja' : 'verde'}`, anu ? 'Anulada' : v.pendiente_facturar ? 'Sin facturar' : 'Registrada')); tr.append(te);
      const ta = el('td', 'gs-acciones');
      if (!anu && puede()) {
        const b = ERP.botonIcono('editar', `Modificar la venta especial ${v.id}`); b.onclick = () => abrirVE(v);
        const q = ERP.botonIcono('borrar', `Anular la venta especial ${v.id}`); q.onclick = () => anularVE(v);
        ta.append(b, q);
      }
      tr.append(ta); return tr;
    }));
    if (verL.length < lista.length) ERP.tramoPie(tb, verL.length, lista.length, 14);
  });
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-ve-nueva]'); if (b) { e.preventDefault(); abrirVE(); } });
  ERP.ventasEspeciales = { abrir: abrirVE, anular: anularVE };

  /* ================= resumen de ventas ================= */
  /* Un renglón por cada venta, con la misma cuenta que los turnos:
   *   · las filas de los turnos (cantidad e importe, como siempre);
   *   · los descuentos de las ventas especiales por surtidor (restan pesos, no litros);
   *   · las ventas especiales por cantidad y con envío (suman litros y pesos aparte) y su flete. */
  dash.calc('ven_resumen', {
    title: 'Resumen de ventas',
    description: 'Lo vendido en el período y la unidad elegidos, renglón por renglón: las filas de los turnos (cantidad × precio), menos los descuentos de las ventas especiales por surtidor, más las ventas especiales por cantidad y con envío. La suma por estación y producto es la misma que la de los turnos.',
    inputs: ['ventas_calc', 'ventas_fisicas', VE],
    fn: (vc, vf, ve) => {
      const out = (vc || []).filter((r) => r.importe != null).map((r) => ({ fecha: r.fecha, estacion: r.estacion, turno: r.turno || '', producto: r.producto, unidad: r.unidad || unidadDe(r.producto), cantidad: CI.N(r.cantidad), importe: CI.N(r.importe), origen: 'Turno' }));
      const esp = (ve || []).filter((v) => CI.vale(v) && ERP.enUnidad(v) && enRango(v.fecha));
      const turnos = new Map(); // los turnos que tienen alguna venta por surtidor: su descuento sale de las cuentas del turno
      esp.forEach((v) => {
        if (v.canal === 'Por surtidor') { turnos.set(CI.idCierre(v.fecha, v.estacion, v.turno), v); return; }
        out.push({ fecha: v.fecha, estacion: v.estacion, turno: v.turno, producto: v.producto, unidad: v.unidad || unidadDe(v.producto), cantidad: CI.N(v.cantidad), importe: CI.importeEspecial(v), origen: v.canal });
        if (v.canal === 'Con envío' && CI.N(v.flete) > 0) out.push({ fecha: v.fecha, estacion: v.estacion, turno: v.turno, producto: 'Flete de envíos', unidad: '', cantidad: 0, importe: CI.r2(v.flete), origen: 'Flete' });
      });
      turnos.forEach((v) => {
        const cu = CI.cuentasTurno(vf, ve, v.fecha, v.estacion, v.turno);
        Object.entries(cu.productos).forEach(([producto, p]) => { if (p.descuento) out.push({ fecha: v.fecha, estacion: v.estacion, turno: v.turno, producto, unidad: unidadDe(producto), cantidad: 0, importe: -p.descuento, origen: 'Descuento de venta especial' }); });
      });
      return out;
    },
  });
  const resumen = () => filas('ven_resumen');
  const suma = (a, f) => a.reduce((s, r) => CI.r2(s + f(r)), 0);
  const pct = (v, t) => (t ? window.SP.p(v / t) : '—');
  const filaTotal = (celdas) => { const tr = el('tr', 'vr-total'); celdas.forEach(([t, c]) => tr.append(el('td', c || null, t))); return tr; };

  /* Los indicadores de arriba salen de los mismos renglones que las tablas: no puede haber dos totales distintos en la pantalla. */
  dash.draw('vr_tiles', (div) => {
    const rows = resumen();
    const de1 = (u) => suma(rows.filter((r) => r.unidad === u), (r) => r.cantidad);
    const esp = suma(rows.filter((r) => r.origen !== 'Turno'), (r) => r.importe);
    const tile = (k, val, s) => { const c = el('div', 'sp-card sp-tile'); c.append(el('p', 'k', k), el('p', 'v', val), el('p', 's', s)); return c; };
    div.replaceChildren(
      tile('Ventas del período', rows.length ? plata(suma(rows, (r) => r.importe)) : 'Sin datos', esp ? `Incluye ${plata(esp)} de ventas especiales` : 'Turnos y ventas especiales'),
      tile('Litros vendidos', cant(de1('Litros')), 'Combustibles líquidos'),
      tile('GNC vendido (m³)', cant(de1('m³')), ' '),
      tile('Lubricantes (unidades)', cant(de1('Unidades')), ' '),
    );
  });
  dash.draw('vr_estaciones', (tb) => {
    const rows = resumen();
    if (!rows.length) return window.spVacia(tb, 8, 'Sin ventas cargadas para la unidad y el período elegidos.');
    const total = suma(rows, (r) => r.importe);
    const cierres = lee() ? filas('turnos_cierre').filter((c) => ERP.enUnidad(c) && enRango(c.fecha)) : [];
    const cargados = [...T().cargados(filas('ventas_fisicas').filter((r) => ERP.enUnidad(r) && enRango(r.fecha))).values()];
    const linea = (nombre, a, cls) => {
      const de1 = (u) => suma(a.filter((r) => r.unidad === u), (r) => r.cantidad); const imp = suma(a, (r) => r.importe);
      const est = nombre === 'Total' ? null : nombre;
      const tr = el('tr', cls || null);
      tr.append(el('td', null, nombre), el('td', 'gs-num', cant(de1('Litros'))), el('td', 'gs-num', cant(de1('m³'))), el('td', 'gs-num', cant(de1('Unidades'))), el('td', 'gs-num', plata2(imp)), el('td', 'gs-num', pct(imp, total)),
        el('td', 'gs-num', String(cargados.filter((c) => !est || c.estacion === est).length)), el('td', 'gs-num', lee() ? String(cierres.filter((c) => c.estado === 'Con diferencia' && (!est || c.estacion === est)).length) : '—'));
      return tr;
    };
    const ests = CI.ESTACIONES.filter((e) => rows.some((r) => r.estacion === e));
    const otras = [...new Set(rows.map((r) => r.estacion))].filter((e) => !CI.ESTACIONES.includes(e));
    tb.replaceChildren(...[...ests, ...otras].map((e) => linea(e, rows.filter((r) => r.estacion === e))), linea('Total', rows, 'vr-total'));
  });
  dash.draw('vr_productos', (tb) => {
    const rows = resumen();
    if (!rows.length) return window.spVacia(tb, 8, 'Sin ventas cargadas para la unidad y el período elegidos.');
    const g = new Map();
    rows.forEach((r) => { const k = `${r.estacion}|${r.producto}`; const o = g.get(k) || { estacion: r.estacion, producto: r.producto, unidad: r.unidad, cantidad: 0, importe: 0, dias: new Set() }; o.cantidad = CI.r2(o.cantidad + r.cantidad); o.importe = CI.r2(o.importe + r.importe); if (r.cantidad) o.dias.add(r.fecha); g.set(k, o); });
    const total = suma(rows, (r) => r.importe);
    const orden = (e) => { const i = CI.ESTACIONES.indexOf(e); return i < 0 ? 99 : i; };
    const lista = [...g.values()].sort((a, b) => orden(a.estacion) - orden(b.estacion) || b.importe - a.importe);
    tb.replaceChildren(...lista.map((o) => {
      const tr = el('tr'); const n = o.dias.size;
      tr.append(el('td', null, o.estacion), el('td', null, o.producto), el('td', 'gs-num', o.unidad ? cant(o.cantidad) : '—'), el('td', null, o.unidad), el('td', 'gs-num', plata2(o.importe)), el('td', 'gs-num', n ? String(n) : '—'), el('td', 'gs-num', n && o.unidad ? cant(o.cantidad / n) : '—'), el('td', 'gs-num', pct(o.importe, total)));
      return tr;
    }), filaTotal([['Total'], [''], ['', 'gs-num'], [''], [plata2(total), 'gs-num'], ['', 'gs-num'], ['', 'gs-num'], [total ? window.SP.p(1) : '—', 'gs-num']]));
  });
  dash.draw('vr_dias', (tb) => {
    const rows = resumen();
    if (!rows.length) return window.spVacia(tb, 9, 'Sin ventas cargadas para la unidad y el período elegidos.');
    const g = new Map();
    rows.forEach((r) => { const k = `${r.fecha}|${r.estacion}`; const o = g.get(k) || { fecha: r.fecha, estacion: r.estacion, t: { Mañana: 0, Tarde: 0, Noche: 0, '': 0 }, total: 0, litros: 0, m3: 0 }; const t = CI.TURNOS.includes(r.turno) ? r.turno : ''; o.t[t] = CI.r2(o.t[t] + r.importe); o.total = CI.r2(o.total + r.importe); if (r.unidad === 'Litros') o.litros = CI.r2(o.litros + r.cantidad); else if (r.unidad === 'm³') o.m3 = CI.r2(o.m3 + r.cantidad); g.set(k, o); });
    const lista = [...g.values()].sort((a, b) => b.fecha.localeCompare(a.fecha) || a.estacion.localeCompare(b.estacion));
    const verL = ERP.tramo(tb, lista);
    const celda = (o, t) => {
      const td = el('td', 'gs-num', o.t[t] ? plata2(o.t[t]) : '—');
      const c = t && lee() ? de(o.fecha, o.estacion, t) : null;
      if (CI.cerrado(c) && c.estado !== 'Cerrado') { td.append(' ', chip(c.estado)); td.title = `Diferencia de cierre: ${difTexto(c.diferencia)}`; }
      return td;
    };
    tb.replaceChildren(...verL.map((o) => {
      const tr = el('tr'); tr.append(el('td', null, ff(o.fecha)), el('td', null, o.estacion), celda(o, 'Mañana'), celda(o, 'Tarde'), celda(o, 'Noche'), el('td', 'gs-num', o.t[''] ? plata2(o.t['']) : '—'), el('td', 'gs-num vr-fuerte', plata2(o.total)), el('td', 'gs-num', o.litros ? cant(o.litros) : '—'), el('td', 'gs-num', o.m3 ? cant(o.m3) : '—'));
      return tr;
    }));
    if (verL.length < lista.length) ERP.tramoPie(tb, verL.length, lista.length, 9);
    else tb.append(filaTotal([['Total'], [''], [plata2(suma(lista, (o) => o.t['Mañana'])), 'gs-num'], [plata2(suma(lista, (o) => o.t.Tarde)), 'gs-num'], [plata2(suma(lista, (o) => o.t.Noche)), 'gs-num'], [plata2(suma(lista, (o) => o.t[''])), 'gs-num'], [plata2(suma(lista, (o) => o.total)), 'gs-num'], [cant(suma(lista, (o) => o.litros)), 'gs-num'], [cant(suma(lista, (o) => o.m3)), 'gs-num']]));
  });

  /* ================= precios de cartel vigentes ================= */
  dash.draw('pv_vigentes', (tb) => {
    const pr = precios(); const h = hoy();
    const prods = T().PRODUCTOS.map((p) => p.nombre).filter((p) => p !== 'Sin ventas' && pr.some((r) => r.producto === p && CI.vale(r)));
    const otros = [...new Set(pr.filter(CI.vale).map((r) => r.producto))].filter((p) => p && !prods.includes(p));
    const lista = [...prods, ...otros];
    if (!lista.length) return window.spVacia(tb, 5, 'Todavía no hay precios de cartel cargados.');
    tb.replaceChildren(...lista.map((p) => {
      const tr = el('tr'); tr.append(el('td', null, p));
      CI.ESTACIONES.forEach((e) => {
        const v = CI.precioVigente(pr, e, p, h); const td = el('td', 'gs-num');
        if (v) td.append(el('b', null, plata2(v.precio)), el('span', 'pv-desde', `desde ${ff(v.desde)}`)); else td.textContent = '—';
        tr.append(td);
      });
      return tr;
    }));
  });
}
