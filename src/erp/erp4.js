/* ================= Sala Group · etapa 3: legajo de deuda bancaria =================
 * Préstamos (con cuadro de cuotas, pagos, cambios de tasa, adelantos y cancelación), acuerdos, valores negociados
 * y calificación, el control cruzado contra la planilla Situación y el traspaso desde GSala Finanzas.
 * Los cálculos están en prestamos.js (window.PMO); acá solo hay pantalla y guardado.
 */
(() => {
  const ERP = window.ERP, PMO = window.PMO, dash = window.dash;
  const SP = () => window.SP;
  const N = PMO.N, r2 = PMO.r2;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const filas = (id) => { const d = dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
  const hoy = () => window.SP_HOY();
  const ff = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
  const plata = (v) => SP().$(Math.round(N(v)));
  const pct = (v) => `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(N(v))}%`;
  const banco = (b) => window.ERP_BANCO(b);
  const marca = (color, texto) => el('span', `gs-st ${color}`, texto);
  const avisar = (t, err) => { if (window.ERP_AVISAR) window.ERP_AVISAR(t, err); };
  const nuevoId = (pref) => `${pref}-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const rechazo = (t) => { const e = new Error(t); e.code = 'validacion'; return e; };
  const num = (td) => { td.classList.add('gs-num'); return td; };
  const MEDIOS = ['Débito automático', 'Transferencia', 'E-Cheq', 'Cheque', 'Efectivo', 'Otro'];

  Object.assign(window.ERP_PATHS, { prestamos: 'data/erp/prestamos', lineas_credito: 'data/erp/lineas_credito', bancos: 'data/erp/bancos' });
  Object.assign(window.ERP_PREF, { prestamos: 'PMO', lineas_credito: 'LIN', bancos: 'BAN' });
  Object.assign(window.ERP_ETIQ, { prestamos: 'Préstamos', lineas_credito: 'Acuerdos, valores y calificación', bancos: 'Bancos' });

  /* ---------- controles antes de guardar desde los formularios ---------- */
  ERP.antes = ERP.antes || {};
  ERP.antes.prestamos = (fila, prev, edicion) => {
    const m = PMO.validar({ ...prev, ...fila }); if (m) throw rechazo(m);
    // fechas: no se puede cargar (ni cambiar a) un primer vencimiento anterior al desembolso; un préstamo ya cargado así se puede seguir editando
    const l = { ...prev, ...fila };
    if (l.desembolso && l.primer_vencimiento && l.primer_vencimiento < l.desembolso && (!edicion || l.desembolso !== prev.desembolso || l.primer_vencimiento !== prev.primer_vencimiento)) throw rechazo('El primer vencimiento no puede ser anterior a la fecha de desembolso.');
    if (!edicion) { fila.tasas = []; fila.eventos = []; fila.pagos = []; }
  };
  ERP.antes.lineas_credito = (fila, prev) => {
    const l = { ...prev, ...fila };
    if (N(l.autorizado) < 0 || N(l.utilizado) < 0) throw rechazo('Los importes no pueden ser negativos.');
    if (l.moneda && l.moneda !== 'ARS' && !(N(l.cotizacion) > 0)) throw rechazo('Para una moneda distinta del peso indicá la cotización.');
    if (!fila.fecha_dato && !prev.fecha_dato) fila.fecha_dato = hoy();
  };

  /* ---------- datos del legajo, con el banco normalizado y filtrados por la unidad elegida ---------- */
  const legajo = () => PMO.legajo(filas('prestamos'), filas('lineas_credito'));
  const prestamosU = () => legajo().prestamos.filter((p) => ERP.enUnidad(p));
  const lineasU = () => legajo().lineas.filter((l) => ERP.enUnidad(l));
  const usoDe = (l, todos) => PMO.usoLinea({ ...l, banco: banco(l.banco) }, todos.map((p) => ({ ...p, banco: banco(p.banco) })), hoy());

  /* ---------- guardado ---------- */
  const guardar = async (p, cambios, accion, detalle) => {
    const db = await ERP.db();
    await db.doc(`data/erp/prestamos/${p.id}`).update({ ...cambios, modificado: new Date().toISOString(), modificado_por: ERP.uid || '' });
    await ERP.log(db, 'prestamos', p.id, accion, detalle);
  };
  /* el pago de una cuota deja el mismo egreso que cualquier otro pago del ERP (Finanzas → Egresos) */
  const crearEgreso = async (p, pago, concepto) => {
    const db = await ERP.db(); const ahora = new Date().toISOString(); const id = nuevoId('EGR');
    await db.collection('data/erp/egresos').doc(id).set({
      fecha: pago.fecha, concepto: concepto.slice(0, 160), categoria: 'Deudas y préstamos', beneficiario: `Banco ${p.banco}`.replace(/^Banco Banco /, 'Banco '), importe: r2(PMO.enPesos(pago.importe, p)),
      estacion: p.estacion || 'Grupo', estado: 'Pagado', medio: pago.medio || '', banco: p.banco || '', comprobante_nro: pago.operacion || '', origen_id: `${p.id}#${pago.id}`,
      creado: ahora, creado_por: ERP.uid || '', modificado: ahora, modificado_por: ERP.uid || '',
    });
    await ERP.log(db, 'egresos', id, 'Alta', `Generado por el pago de ${p.id}: ${concepto}`);
    return id;
  };
  const anularEgreso = async (p, pago) => {
    if (!pago.egreso_id) return;
    const e = filas('egresos').find((x) => x.id === pago.egreso_id); if (!e || e.estado === 'Anulado') return;
    await ERP.cambiarEstado('egresos', e, 'Anulado', { motivo_anulacion: `Pago anulado en el préstamo ${p.id}`, anulado_por: ERP.uid || '', anulado_el: new Date().toISOString() });
  };

  /* ---------- ventana con un formulario corto ---------- */
  /* Cada ventana valida, muestra el cuadro único de confirmación y recién después guarda.
     Si la persona cancela el cuadro, la ventana queda abierta con lo que escribió. */
  const CANCELO = Symbol('cancelo');
  const P2 = (v) => ERP.plata2(v);
  const conf = async (p, spec) => ((await ERP.confirmar({ ...spec, registro: [['Préstamo', nombre(p)], ['Código', p.id], ['Estación', p.estacion || 'Sin estación'], ...(spec.registro || [])] })) ? null : CANCELO);
  const pedir = (titulo, sub, campos, alAceptar, textoOk) => {
    const d = el('dialog', 'ci-dlg');
    const cab = el('div', 'ci-cab'); const t = el('div'); t.append(el('h3', null, titulo), el('p', 'ci-sub', sub));
    const x = el('button', 'cf-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.onclick = () => d.close();
    cab.append(t, x);
    const f = el('form', 'ci-form'); const entradas = {};
    campos.forEach((c) => {
      let i;
      if (c.t === 'sel') { i = el('select', 'dash-select'); c.ops.forEach((o) => { const [v, tx] = Array.isArray(o) ? o : [o, o]; i.add(new Option(tx, v)); }); }
      else { i = el('input'); i.type = c.t === 'fecha' ? 'date' : c.t === 'texto' ? 'text' : 'number'; if (i.type === 'number') { i.min = '0'; i.step = c.t === 'entero' ? '1' : '0.01'; } if (c.t === 'texto') i.maxLength = c.max || 120; }
      if (c.v != null && c.v !== '') i.value = String(c.v);
      i.required = !!c.req; i.name = c.n;
      const l = el('label', c.ancho ? 'ci-ancho' : null, c.l + (c.req ? ' *' : '')); l.append(i); f.append(l); entradas[c.n] = i;
    });
    const err = el('p', 'ci-err'); err.style.display = 'none';
    const ok = el('button', 'gs-btn', textoOk || 'Guardar'); ok.type = 'submit';
    const no = el('button', 'gs-act', 'Cancelar'); no.type = 'button'; no.onclick = () => d.close();
    const pie = el('div', 'ci-pie'); pie.append(ok, no); f.append(err, pie);
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); ok.disabled = true; err.style.display = 'none';
      const v = {}; campos.forEach((c) => { const s = entradas[c.n].value.trim(); v[c.n] = ['texto', 'fecha', 'sel'].includes(c.t) ? s : (s === '' ? '' : Number(s)); });
      try { const r = await alAceptar(v); if (r === CANCELO) { ok.disabled = false; return; } if (typeof r === 'string') { err.textContent = r; err.style.display = ''; ok.disabled = false; return; } d.close(); }
      catch (ex) { err.textContent = ERP.motivo(ex); err.style.display = ''; ok.disabled = false; }
    });
    d.append(cab, f);
    d.addEventListener('close', () => d.remove());
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    document.body.append(d); d.showModal();
    return d;
  };

  /* ---------- acciones sobre un préstamo (mismas reglas que el legajo de GSala) ---------- */
  const nombre = (p) => `${banco(p.banco)} · ${p.descripcion || p.id}`;
  const pagarCuota = (p, m, n, parcial) => {
    const primera = m.filas.find((f) => f.estado !== 'Pagada');
    if (primera && primera.n < N(n)) { avisar(`Primero corresponde la cuota ${primera.n} (vence el ${ff(primera.fecha)}).`); n = primera.n; }
    const f = m.filas.find((x) => x.n === N(n)); if (!f) return;
    const cuota = r2(f.pagar), ya = f.estado === 'Parcial' ? N(f.pagado) : 0, falta = r2(Math.max(0, cuota - ya)), bullet = p.sistema === 'Bullet';
    const rotulo = bullet ? 'Cancelación al vencimiento' : `Cuota ${f.n} de ${m.filas.length}`;
    pedir(`Pagar ${rotulo.toLowerCase()}`, `${nombre(p)} · vence ${ff(f.fecha)} · según el cuadro ${plata(cuota)}${ya ? ` · ya pagado ${plata(ya)} · falta ${plata(falta)}` : ''}`, [
      { n: 'monto', l: '¿Cuánto se pagó?', t: 'plata', req: 1, v: parcial ? '' : falta },
      { n: 'completa', l: '¿Cancela la cuota?', t: 'sel', ops: [['1', 'Sí, cuota completa'], ['0', 'No, es un pago parcial']], v: parcial ? '0' : '1' },
      { n: 'fecha', l: 'Fecha de pago', t: 'fecha', req: 1, v: hoy() },
      { n: 'medio', l: '¿Cómo se pagó?', t: 'sel', ops: MEDIOS, v: 'Débito automático' },
      { n: 'operacion', l: 'Comprobante u operación', t: 'texto', max: 60 },
    ], async (v) => {
      if (!(v.monto > 0)) return 'Ingresá el monto pagado.';
      let completa = v.completa === '1'; if (!completa && ya + v.monto >= cuota - 1) completa = true;
      if (completa && PMO.pagosDe(p, f.n).some((x) => x.cancela)) return 'Esa cuota ya figura pagada.';
      if (await conf(p, { tipo: 'agregar', titulo: `Registrar pago de ${bullet ? 'la cancelación' : `la cuota ${f.n}`}`, accion: `Vas a **registrar el pago** de ${rotulo.toLowerCase()}.`, registro: [['Importe pagado', P2(v.monto)], ['Fecha de pago', ff(v.fecha)], ['Medio', v.medio], ['Comprobante', v.operacion]], consecuencias: [completa ? `La cuota ${f.n} queda **pagada**.` : `La cuota ${f.n} queda con **pago parcial**: faltan ${P2(Math.max(0, falta - v.monto))}.`, `Se genera un egreso por ${P2(PMO.enPesos(v.monto, p))} en Finanzas, estación ${p.estacion || 'Grupo'}.`, bullet && completa ? 'El préstamo pasa a **Cancelado**.' : 'La deuda con el banco baja por el capital de la cuota.', 'Se puede deshacer con «Anular el último pago».'], boton: 'Registrar pago' })) return CANCELO;
      const pago = { id: nuevoId('PG'), n: f.n, fecha: v.fecha, importe: v.monto, estado: completa ? 'Pagado' : 'Parcial', cancela: completa, medio: v.medio, operacion: v.operacion, concepto: `${bullet ? 'Cancelación' : `Cuota ${f.n}`} ${p.descripcion || ''}`.trim(), usuario: ERP.uid || '', creado: new Date().toISOString() };
      pago.egreso_id = await crearEgreso(p, pago, `${rotulo} · ${nombre(p)}`);
      const cambios = { pagos: [...(p.pagos || []), pago] };
      if (bullet && completa) Object.assign(cambios, { estado: 'Cancelado', cancel_fecha: v.fecha, cancel_monto: v.monto });
      await guardar(p, cambios, completa ? 'Pago de cuota' : 'Pago parcial de cuota', `${rotulo}: ${plata(v.monto)} el ${ff(v.fecha)} · ${v.medio}${v.operacion ? ` · ${v.operacion}` : ''}`);
      avisar(completa ? `${rotulo} pagada. Quedó el egreso ${pago.egreso_id}.` : `Pago parcial registrado. Quedó el egreso ${pago.egreso_id}.`);
    }, 'Registrar pago');
  };
  const pagoLibre = (p, m) => {
    const conCuadro = m.completo && p.sistema !== 'Bullet';
    pedir('Registrar un pago', `${nombre(p)} · hoy debe ${plata(m.saldo)}${conCuadro ? ' · se aplica como adelanto de capital y recalcula las cuotas que faltan (para pagar una cuota usá «Pagar cuota»)' : ''}`, [
      { n: 'monto', l: '¿Cuánto se pagó?', t: 'plata', req: 1 },
      { n: 'fecha', l: 'Fecha de pago', t: 'fecha', req: 1, v: hoy() },
      { n: 'medio', l: '¿Cómo se pagó?', t: 'sel', ops: MEDIOS, v: 'Transferencia' },
      { n: 'operacion', l: 'Comprobante u operación', t: 'texto', max: 60 },
    ], async (v) => {
      if (!(v.monto > 0)) return 'Ingresá el monto pagado.';
      if (conCuadro && v.monto > m.saldo + 1) return `Supera lo que se debe (${plata(m.saldo)}): usá «Cancelación total».`;
      if (await conf(p, { tipo: 'agregar', titulo: conCuadro ? 'Registrar adelanto de capital' : 'Registrar pago', accion: conCuadro ? 'Vas a **registrar un adelanto de capital**.' : 'Vas a **registrar un pago** de este préstamo.', registro: [['Importe pagado', P2(v.monto)], ['Fecha de pago', ff(v.fecha)], ['Medio', v.medio], ['Comprobante', v.operacion]], consecuencias: [conCuadro ? `El saldo de capital baja de ${P2(m.saldo)} a **${P2(Math.max(0, m.saldo - v.monto))}** y se recalculan las cuotas que faltan.` : 'El pago queda anotado en el préstamo.', `Se genera un egreso por ${P2(PMO.enPesos(v.monto, p))} en Finanzas, estación ${p.estacion || 'Grupo'}.`, 'Se puede deshacer con «Anular el último pago».'], boton: 'Registrar pago' })) return CANCELO;
      const evento = conCuadro ? nuevoId('EV') : '';
      const pago = { id: nuevoId('PG'), n: 0, fecha: v.fecha, importe: v.monto, estado: 'Pagado', cancela: false, medio: v.medio, operacion: v.operacion, concepto: `${conCuadro ? 'Adelanto de capital' : 'Pago'} ${p.descripcion || ''}`.trim(), evento, usuario: ERP.uid || '', creado: new Date().toISOString() };
      pago.egreso_id = await crearEgreso(p, pago, `${conCuadro ? 'Adelanto de capital' : 'Pago'} · ${nombre(p)}`);
      const cambios = { pagos: [...(p.pagos || []), pago] };
      if (conCuadro) cambios.eventos = [...(p.eventos || []), { id: evento, tipo: 'Cancelación parcial', importe: v.monto, cuota: m.pagadas, fecha: v.fecha, obs: 'Pago libre aplicado a capital' }];
      await guardar(p, cambios, conCuadro ? 'Adelanto de capital' : 'Pago', `${plata(v.monto)} el ${ff(v.fecha)} · ${v.medio}`);
      avisar(conCuadro ? 'Adelanto de capital registrado: se recalcularon las cuotas que faltan.' : 'Pago registrado.');
    }, 'Registrar pago');
  };
  const actualizarSaldo = (p, m) => {
    const conCuotas = p.sistema !== 'Bullet' && N(p.cuotas_n) > 0;
    pedir('Actualizar lo que se debe', `${nombre(p)} · con el dato del resumen o de la consulta al banco`, [
      { n: 'cuotas', l: `Cuotas pagadas a la fecha${N(p.cuotas_n) ? ` (de ${p.cuotas_n})` : ''}`, t: 'entero', req: conCuotas, v: m.completo ? m.pagadas : (p.corte_cuotas ?? '') },
      { n: 'saldo', l: 'Saldo de capital adeudado', t: 'plata', req: 1, v: Math.round(m.saldo) },
      { n: 'fecha', l: 'Fecha del dato', t: 'fecha', req: 1, v: hoy() },
    ], async (v) => {
      if (N(p.cuotas_n) && N(v.cuotas) > N(p.cuotas_n)) return `Las cuotas pagadas superan el total (${p.cuotas_n}).`;
      if (v.saldo === '' || v.saldo < 0) return 'Indicá el saldo de capital.';
      if (await conf(p, { tipo: 'modificar', titulo: 'Actualizar saldo del préstamo', accion: 'Vas a **actualizar** lo que se debe de este préstamo con el dato del banco.', cambios: [['Saldo de capital', P2(m.saldo), P2(v.saldo)], ...(v.cuotas === '' ? [] : [['Cuotas pagadas', String(m.completo ? m.pagadas : (p.corte_cuotas ?? '—')), String(v.cuotas)]]), ['Fecha del dato', p.corte_fecha ? ff(p.corte_fecha) : '—', ff(v.fecha)]], consecuencias: [`La deuda bancaria ${v.saldo > m.saldo ? 'sube' : 'baja'} ${P2(Math.abs(v.saldo - m.saldo))}.`, v.saldo <= 0 ? 'El préstamo pasa a **Cancelado**.' : 'El préstamo queda marcado con dato «Real».', 'No genera ningún egreso. Queda anotado en el historial y se puede volver a actualizar.'], boton: 'Actualizar saldo' })) return CANCELO;
      await guardar(p, { corte_cuotas: v.cuotas === '' ? '' : v.cuotas, corte_saldo: v.saldo, corte_fecha: v.fecha, dato: 'Real', estado: v.saldo <= 0 ? 'Cancelado' : p.estado }, 'Actualización de saldo', `Saldo ${plata(m.saldo)} → ${plata(v.saldo)} · ${v.cuotas === '' ? '' : `${v.cuotas} cuotas pagas · `}dato del ${ff(v.fecha)}`);
      avisar('Saldo actualizado.');
    });
  };
  const cambiarTasa = (p, m) => {
    pedir('Cambio de tasa', `${nombre(p)} · TNA vigente ${pct(PMO.tasaEn(p, m.proxima ? m.proxima.n : 1))}`, [
      { n: 'desde', l: 'Desde la cuota Nº', t: 'entero', req: 1, v: m.proxima ? m.proxima.n : '' },
      { n: 'tna', l: 'Nueva TNA (%)', t: 'plata', req: 1 },
      { n: 'fecha', l: 'Fecha del cambio', t: 'fecha', v: hoy() },
    ], async (v) => {
      if (!(v.desde >= 1) || v.desde > N(p.cuotas_n)) return `La cuota tiene que estar entre 1 y ${p.cuotas_n}.`;
      if (v.tna === '' || v.tna < 0) return 'Indicá la nueva tasa.';
      if (await conf(p, { tipo: 'modificar', titulo: 'Cambiar tasa del préstamo', accion: `Vas a **cambiar la tasa** desde la cuota ${v.desde}.`, cambios: [['TNA', pct(PMO.tasaEn(p, v.desde)), pct(v.tna)]], consecuencias: [`Se recalculan los intereses y las cuotas desde la cuota ${v.desde}.`, 'Las cuotas ya pagadas no cambian. No genera ningún egreso.', 'Queda anotado en el historial; se puede corregir cargando otro cambio de tasa.'], boton: 'Cambiar tasa' })) return CANCELO;
      await guardar(p, { tasas: [...(p.tasas || []).filter((t) => N(t.desde) !== v.desde), { desde: v.desde, tna: v.tna, fecha: v.fecha }], tasa_tipo: 'Variable' }, 'Cambio de tasa', `TNA ${pct(v.tna)} desde la cuota ${v.desde}`);
      avisar('Tasa actualizada: se recalcularon las cuotas desde ese vencimiento.');
    });
  };
  const cancelarTotal = (p, m) => {
    pedir('Cancelación total', `${nombre(p)} · saldo de capital ${plata(m.saldo)}`, [
      { n: 'monto', l: 'Monto con el que se canceló (capital + intereses + gastos)', t: 'plata', req: 1, v: Math.round(m.saldo), ancho: 1 },
      { n: 'fecha', l: 'Fecha de cancelación', t: 'fecha', req: 1, v: hoy() },
      { n: 'medio', l: '¿Cómo se pagó?', t: 'sel', ops: MEDIOS, v: 'Transferencia' },
      { n: 'obs', l: 'Observación', t: 'texto', max: 160, ancho: 1 },
    ], async (v) => {
      if (!(v.monto > 0)) return 'Indicá el monto de la cancelación.';
      if (await conf(p, { tipo: 'agregar', titulo: 'Cancelar el préstamo', accion: 'Vas a **cancelar por completo** este préstamo.', registro: [['Importe de la cancelación', P2(v.monto)], ['Fecha', ff(v.fecha)], ['Medio', v.medio], ['Observación', v.obs]], consecuencias: [`El préstamo pasa a **Cancelado**: la deuda bancaria baja ${P2(m.saldo)}.`, `Se genera un egreso por ${P2(PMO.enPesos(v.monto, p))} en Finanzas, estación ${p.estacion || 'Grupo'}.`, 'Se puede deshacer con «Volver a vigente» (anula el pago de la cancelación).'], boton: 'Cancelar el préstamo' })) return CANCELO;
      const pago = { id: nuevoId('PG'), n: 0, fecha: v.fecha, importe: v.monto, estado: 'Pagado', cancela: false, medio: v.medio, operacion: '', concepto: `Cancelación total ${p.descripcion || ''}`.trim(), usuario: ERP.uid || '', creado: new Date().toISOString() };
      pago.egreso_id = await crearEgreso(p, pago, `Cancelación total · ${nombre(p)}`);
      await guardar(p, { estado: 'Cancelado', cancel_fecha: v.fecha, cancel_monto: v.monto, cancel_saldo: Math.round(m.saldo), pagos: [...(p.pagos || []), pago], ...(v.obs ? { cancel_obs: v.obs } : {}) }, 'Cancelación total', `${plata(v.monto)} el ${ff(v.fecha)} (saldo de capital antes de cancelar: ${plata(m.saldo)})`);
      avisar('Préstamo cancelado.');
    }, 'Cancelar el préstamo');
  };
  const esCancelacion = (x) => /^cancelaci[oó]n/i.test(x.concepto || '');
  const anularUltimoPago = async (p) => {
    const vivos = PMO.pagosVivos(p); if (!vivos.length) return;
    const x = [...vivos].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || N(b.n) - N(a.n) || (b.creado || '').localeCompare(a.creado || ''))[0];
    const c0 = await ERP.confirmar({ tipo: 'quitar', titulo: 'Anular pago del préstamo', accion: 'Vas a **anular** el último pago de este préstamo.', registro: [['Préstamo', nombre(p)], ['Pago', x.concepto], ['Importe', P2(x.importe)], ['Fecha', ff(x.fecha)], ['Estación', p.estacion || 'Sin estación']], motivo: true, consecuencias: [x.n ? `La cuota ${x.n} vuelve a **pendiente**.` : 'El pago deja de contarse en el préstamo.', x.egreso_id ? `Se anula también su egreso ${x.egreso_id}: los egresos bajan ${P2(PMO.enPesos(x.importe, p))}.` : 'No tiene un egreso vinculado.', p.estado === 'Cancelado' && esCancelacion(x) ? 'El préstamo vuelve a **Vigente**.' : '', 'El pago no se borra: queda en el préstamo como anulado, con el motivo.'], boton: 'Anular pago' });
    if (!c0) return;
    const cambios = { pagos: (p.pagos || []).map((y) => (y.id === x.id ? { ...y, estado: 'Anulado', motivo_anulacion: c0.motivo, anulado_el: new Date().toISOString(), anulado_por: ERP.uid || '' } : y)) };
    if (x.evento) cambios.eventos = (p.eventos || []).filter((e) => e.id !== x.evento);
    if (p.estado === 'Cancelado' && esCancelacion(x)) Object.assign(cambios, { estado: 'Vigente', cancel_fecha: '', cancel_monto: '' });
    try { await guardar(p, cambios, 'Anulación de pago', `${x.concepto}: ${plata(x.importe)} del ${ff(x.fecha)} · Motivo: ${c0.motivo}`); await anularEgreso(p, x); avisar('Pago anulado.'); } catch (ex) { avisar(ERP.motivo(ex), true); }
  };
  const cambiarEstado = async (p, a) => {
    const cancel = a === 'Vigente' && p.estado === 'Cancelado' ? PMO.pagosVivos(p).filter((x) => esCancelacion(x)) : [];
    const c0 = await ERP.confirmar({ tipo: 'modificar', titulo: 'Cambiar estado del préstamo', accion: 'Vas a **cambiar el estado** de este préstamo.', registro: [['Préstamo', nombre(p)], ['Código', p.id], ['Estación', p.estacion || 'Sin estación']], cambios: [['Estado', p.estado || 'Vigente', a]], motivo: a === 'Vigente', consecuencias: [a === 'Vigente' ? 'El préstamo vuelve a contarse en la deuda bancaria.' : 'El préstamo deja de contarse como deuda vigente.', cancel.length ? `Se anula el pago de la cancelación (${P2(cancel.reduce((t, x) => t + N(x.importe), 0))}) y su egreso, para que no quede contado dos veces.` : 'No cambia ningún pago ni egreso.', 'Queda anotado en el historial y se puede volver a cambiar.'], boton: `Pasar a ${a}` });
    if (!c0) return;
    const cambios = { estado: a };
    if (a === 'Vigente') Object.assign(cambios, { cancel_fecha: '', cancel_monto: '' });
    if (cancel.length) cambios.pagos = (p.pagos || []).map((y) => (cancel.some((c) => c.id === y.id) ? { ...y, estado: 'Anulado', anulado_el: new Date().toISOString(), anulado_por: ERP.uid || '' } : y));
    try { await guardar(p, cambios, 'Cambio de estado', `${p.estado || 'Vigente'} → ${a}${c0.motivo ? ` · Motivo: ${c0.motivo}` : ''}`); for (const x of cancel) await anularEgreso(p, x); avisar(`Estado: ${a}.`); } catch (ex) { avisar(ERP.motivo(ex), true); }
  };
  const anular = (ds, r) => ERP.quitar(ds, r);

  /* ---------- tabla de préstamos ---------- */
  let sel = '';
  const situacion = (p, m) => {
    if (p.estado === 'Cancelado') return ['verde', 'CANCELADO'];
    if (p.estado === 'Refinanciado') return ['gris', 'REFINANCIADO'];
    if (!m.completo) return ['naranja', 'SIN CUADRO'];
    if (m.vencidas) return ['rojo', `${m.vencidas} VENCIDA${m.vencidas > 1 ? 'S' : ''}`];
    if (m.proxima && PMO.dias(hoy(), m.proxima.fecha) <= 7) return ['amarillo', 'POR VENCER'];
    return ['azul', 'AL DÍA'];
  };
  const siguiente = (m) => m.filas.find((f) => f.estado !== 'Pagada' && f.fecha >= hoy()) || m.proxima;
  dash.draw('tb_prestamos', (tb) => {
    const ps = prestamosU().map((p) => ({ p, m: PMO.metricas(p, hoy()) })).sort((a, b) => banco(a.p.banco).localeCompare(banco(b.p.banco)) || b.m.saldo_pesos - a.m.saldo_pesos);
    if (!ps.length) return window.spVacia(tb, 11, legajo().activo ? 'No hay préstamos cargados para la unidad elegida.' : 'El legajo de préstamos está vacío. Se puede traer de GSala Finanzas (arriba) o cargar con el formulario.');
    const tot = { capital: 0, saldo: 0, cuota: 0 };
    const trs = ps.map(({ p, m }) => {
      const tr = el('tr', sel === p.id ? 'pm-sel' : null); tr.dataset.key = encodeURIComponent(p.id);
      const vivo = PMO.VIVO(p); const sig = siguiente(m); const s = situacion(p, m);
      const n = el('td'); const b = el('button', 'gs-link', p.descripcion || p.id); b.type = 'button'; b.onclick = () => { sel = p.id; ['tb_prestamos', 'pmo_ficha'].forEach((d) => dash.draw(d)); document.querySelectorAll('#pmo-ficha').forEach((c) => c.scrollIntoView({ behavior: 'smooth', block: 'start' })); }; n.appendChild(b);
      const cuota = vivo && m.proxima && p.sistema !== 'Bullet' ? PMO.enPesos(m.proxima.pagar, p) : null;
      if (vivo) { tot.capital += PMO.enPesos(p.capital, p); tot.saldo += m.saldo_pesos; tot.cuota += N(cuota); }
      const sit = el('td'); sit.appendChild(marca(s[0], s[1]));
      const dato = el('td'); if (p.dato && p.dato !== 'Real') dato.appendChild(marca('naranja', 'A CONFIRMAR')); else dato.textContent = 'Real';
      const tdb = el('td'); tdb.append(window.ERP_BNOMBRE(banco(p.banco), 20));
      tr.append(tdb, el('td', null, p.estacion || ''), n, num(el('td', null, plata(PMO.enPesos(p.capital, p)))), num(el('td', null, plata(m.saldo_pesos))), num(el('td', null, cuota == null ? '' : plata(cuota))),
        num(el('td', null, m.pagadas == null ? '' : `${m.pagadas} de ${m.completo ? m.filas.length : (p.cuotas_n || '?')}`)), el('td', null, vivo && sig ? ff(sig.fecha) + (p.fecha_estimada ? ' (día estimado)' : '') : ''), num(el('td', null, p.tna === '' || p.tna == null ? '' : pct(p.tna))), sit, dato);
      return tr;
    });
    const t = el('tr', 'sp-tot'); t.append(el('td', null, 'Total vigente'), el('td'), el('td'), num(el('td', null, plata(tot.capital))), num(el('td', null, plata(tot.saldo))), num(el('td', null, plata(tot.cuota))), el('td'), el('td'), el('td'), el('td'), el('td'));
    tb.replaceChildren(...trs, t);
  });

  /* ---------- vista de préstamos como en GSala Finanzas: resumen, préstamos por banco y tarjetas ---------- */
  const V = { abierto: '', modo: 'tarjetas', q: '', banco: '', estado: 'Vigente' };
  const M = (v) => SP().m(v);
  const abrirLegajo = (p) => { sel = p.id; ['tb_prestamos', 'pmo_ficha', 'pmo_vista'].forEach((d) => dash.draw(d)); setTimeout(() => document.querySelectorAll('#pmo-ficha').forEach((c) => c.scrollIntoView({ behavior: 'smooth', block: 'start' })), 60); };
  const unidadNombre = (e) => ({ Shell: 'Shell Magdalena', YPF: 'YPF Magdalena', Alvemem: 'Alvemem', Tolosa: 'Tolosa', Olmos: 'Olmos', Grupo: 'Grupo' }[e] || e || '');
  const pagoUnico = (p) => p.sistema === 'Bullet' || (N(p.cuotas_n) <= 1 && /corto/i.test(p.tipo || ''));
  /* lo que se debe hoy: saldo de capital más los intereses de las cuotas ya vencidas e impagas */
  const debeHoy = (p, m) => PMO.enPesos(m.saldo + m.filas.filter((f) => f.estado === 'Vencida').reduce((a, f) => a + N(f.interes), 0), p);
  const estadoV = (p, m) => {
    if (p.estado === 'Cancelado') return ['verde', 'Cancelado', 'ok'];
    if (p.estado === 'Refinanciado') return ['gris', 'Refinanciado', 'gris'];
    if (m.vencidas) return ['rojo', 'Vencida', 'mal'];
    if (!m.completo || (p.dato && p.dato !== 'Real')) return ['naranja', 'a confirmar', 'conf'];
    return ['azul', 'Vigente', 'vig'];
  };
  const pasaFiltro = (p, m) => {
    const e = estadoV(p, m)[1];
    if (V.estado === 'Vigente' && !PMO.VIVO(p)) return false;
    if (V.estado === 'Vencida' && e !== 'Vencida') return false;
    if (V.estado === 'a confirmar' && e !== 'a confirmar') return false;
    if (V.estado === 'Cancelado' && PMO.VIVO(p)) return false;
    if (V.banco && banco(p.banco) !== V.banco) return false;
    if (V.q) { const t = `${banco(p.banco)} ${p.descripcion || ''} ${p.estacion || ''} ${unidadNombre(p.estacion)} ${p.numero || ''}`.toLowerCase(); if (!V.q.toLowerCase().split(/\s+/).every((w) => t.includes(w))) return false; }
    return true;
  };
  const tarjeta = (p, m, edita) => {
    const [, etq, cls] = estadoV(p, m); const vivo = PMO.VIVO(p);
    const c = el('article', `pmv-card pmv-${cls}`); c.tabIndex = 0; c.setAttribute('role', 'button'); c.setAttribute('aria-label', `Abrir el legajo de ${nombre(p)}`);
    c.onclick = (ev) => { if (!ev.target.closest('button')) abrirLegajo(p); };
    c.onkeydown = (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === c) { ev.preventDefault(); abrirLegajo(p); } };
    const hd = el('div', 'pmv-hd'); const tt = el('div', 'pmv-tt');
    const b = el('b'); b.append(window.ERP_BNOMBRE(`${banco(p.banco)} · ${M(PMO.enPesos(p.capital, p))}`, 22));
    tt.append(b, el('small', null, [p.descripcion, unidadNombre(p.estacion)].filter(Boolean).join(' · ')));
    hd.append(tt, el('span', `pmv-pill pmv-p-${cls}`, etq)); c.append(hd);
    const total = m.completo ? m.filas.length : N(p.cuotas_n);
    if (pagoUnico(p)) {
      const f = p.primer_vencimiento;
      c.append(el('p', 'pmv-big', 'Pago único'), el('p', 'pmv-sub', p.estado === 'Cancelado' ? `cancelado${p.cancel_fecha ? ` el ${ff(p.cancel_fecha)}` : ''}` : f ? `vence el ${ff(f)}` : 'vencimiento a confirmar'));
    } else if (total) {
      const pag = N(m.pagadas); const big = el('p', 'pmv-big'); big.append(document.createTextNode(String(pag)), el('span', null, ` / ${total}`)); c.append(big);
      const va = m.proxima ? m.proxima.n : pag + 1; const faltan = Math.max(0, total - pag);
      c.append(el('p', 'pmv-sub', vivo && faltan ? `cuotas pagadas · va por la cuota ${va} · faltan ${faltan}` : 'cuotas pagadas · sin cuotas pendientes'));
      const bar = el('div', 'pmv-cuotas'); bar.setAttribute('aria-hidden', 'true');
      const est = m.completo ? m.filas.map((x) => x.estado) : Array.from({ length: total }, (_, i) => (i < pag ? 'Pagada' : 'Pendiente'));
      est.slice(0, 120).forEach((e) => bar.append(el('i', e === 'Pagada' ? 'ok' : e === 'Vencida' ? 'mal' : e === 'Parcial' ? 'par' : null)));
      if (total > 60) bar.classList.add('fina');
      c.append(bar);
    } else {
      const big = el('p', 'pmv-big'); big.textContent = '—'; c.append(big, el('p', 'pmv-sub', 'cantidad de cuotas a confirmar'));
    }
    const k = el('div', 'pmv-k');
    [['Original', PMO.enPesos(p.capital, p)], ['Pagado', PMO.enPesos(m.amortizado, p), 'ok'], ['Debe hoy', vivo ? debeHoy(p, m) : 0]].forEach(([t, v, x]) => { const d = el('div'); d.append(el('small', null, t), el('b', x || null, M(v))); k.append(d); });
    c.append(k);
    const pie = el('div', 'pmv-pie');
    if (!vivo) pie.append(el('span', 'pmv-nota', p.estado === 'Cancelado' ? 'Préstamo cancelado' : p.estado || ''));
    else if (!m.completo) pie.append(el('span', 'pmv-nota', 'Sin cronograma: completá tasa, cuotas o vencimiento'));
    else {
      const izq = el('div');
      if (m.proxima) { const pr = el('span', 'pmv-nota'); pr.append(document.createTextNode('Próxima: '), el('b', null, ff(m.proxima.fecha)), document.createTextNode(` · ${plata(PMO.enPesos(m.proxima.pagar, p))}`)); izq.append(pr); }
      if (m.vencidas) izq.append(el('span', 'pmv-venc', `${m.vencidas} vencida${m.vencidas > 1 ? 's' : ''}`));
      pie.append(izq);
      if (edita && m.proxima) { const bt = el('button', 'gs-btn pmv-pagar', p.sistema === 'Bullet' ? 'Pagar al vencimiento' : `Pagar cuota ${m.proxima.n}`); bt.type = 'button'; bt.onclick = () => pagarCuota(p, m, m.proxima.n, false); pie.append(bt); }
    }
    c.append(pie);
    return c;
  };
  dash.draw('pmo_vista', (cont) => {
    const todos = prestamosU().map((p) => ({ p, m: PMO.metricas(p, hoy()) }));
    if (!todos.length) { cont.replaceChildren(); document.querySelectorAll('#tabla-prestamos').forEach((t) => { t.hidden = false; }); return; }
    const edita = ERP.puedeEditar('prestamos');
    const vivos = todos.filter((x) => PMO.VIVO(x.p));
    const sum = (f) => vivos.reduce((a, x) => a + N(f(x)), 0);
    // resumen
    const kp = el('div', 'pmv-kpis');
    [['Capital original', M(sum((x) => PMO.enPesos(x.p.capital, x.p)))], ['Capital amortizado', M(sum((x) => PMO.enPesos(x.m.amortizado, x.p)))], ['Saldo de capital', M(sum((x) => x.m.saldo_pesos))],
      ['Intereses pagados (teórico)', M(sum((x) => PMO.enPesos(x.m.interes_pagado || 0, x.p)))], ['Intereses futuros estimados', M(sum((x) => PMO.enPesos(x.m.interes_futuro || 0, x.p)))], ['Operaciones', String(vivos.length)]]
      .forEach(([k, v]) => { const d = el('div', 'pmv-kpi'); d.append(el('small', null, k), el('b', null, v)); kp.append(d); });
    // préstamos por banco
    const porB = new Map();
    vivos.forEach((x) => { const b = banco(x.p.banco); const o = porB.get(b) || { b, l: [], cap: 0, int: 0, venc: 0 }; o.l.push(x); o.cap += x.m.saldo_pesos; o.int += PMO.enPesos(x.m.interes_futuro || 0, x.p); o.venc += N(x.m.vencidas); porB.set(b, o); });
    const bancos = [...porB.values()].sort((a, b) => b.cap - a.cap);
    const max = Math.max(1, ...bancos.map((o) => o.cap + o.int));
    const cb = el('section', 'sp-card pmv-bancos');
    const cbh = el('div', 'pmv-sec-h'); const cbt = el('div'); cbt.append(el('h3', null, 'Préstamos por banco'), el('p', 'sp-note', 'Tocá un banco para ver solo sus préstamos'));
    const ley = el('div', 'pmv-ley'); ley.append(el('span', 'cap', 'Capital'), el('span', 'int', 'Intereses futuros')); cbh.append(cbt, ley); cb.append(cbh);
    bancos.forEach((o) => {
      const ab = V.abierto === o.b;
      const bk = el('div', `pmv-bk${ab ? ' open' : ''}`);
      const h = el('button', 'pmv-bkh'); h.type = 'button'; h.setAttribute('aria-expanded', String(ab));
      h.onclick = () => { V.abierto = ab ? '' : o.b; dash.draw('pmo_vista'); };
      const nm = el('span', 'pmv-bkn'); nm.append(el('b', null, o.b)); const sm = el('small', null, `${o.l.length} préstamo${o.l.length > 1 ? 's' : ''}`); if (o.venc) sm.append(document.createTextNode(' · '), el('span', 'pmv-venc', `${o.venc} cuota${o.venc > 1 ? 's' : ''} vencida${o.venc > 1 ? 's' : ''}`)); nm.append(sm);
      const tr = el('span', 'pmv-tr'); const i1 = el('i', 'cap'); i1.style.width = `${(o.cap / max) * 100}%`; const i2 = el('i', 'int'); i2.style.width = `${(o.int / max) * 100}%`; tr.append(i1, i2);
      const mt = el('span', 'pmv-bkm'); mt.append(el('b', null, M(o.cap)), el('small', null, `+ int. ${M(o.int)}`));
      h.append(window.ERP_BLOGO(o.b, 30), nm, tr, mt, el('span', 'pmv-chev', ab ? '⌄' : '›'));
      bk.append(h);
      if (ab) { const g = el('div', 'pmv-grid'); o.l.sort((a, b) => b.m.saldo_pesos - a.m.saldo_pesos).forEach((x) => g.append(tarjeta(x.p, x.m, edita))); bk.append(g); }
      cb.append(bk);
    });
    // todos los préstamos
    const ct = el('section', 'sp-card pmv-todos');
    const cth = el('div', 'pmv-sec-h'); const ctt = el('div'); ctt.append(el('h3', null, 'Todos los préstamos'), el('p', 'sp-note', 'Con buscador y filtros · cuotas pagadas y lo que se debe'));
    const sw = el('div', 'pmv-sw'); [['tarjetas', 'Tarjetas'], ['tabla', 'Tabla']].forEach(([k, t]) => { const b = el('button', V.modo === k ? 'on' : null, t); b.type = 'button'; b.setAttribute('aria-pressed', String(V.modo === k)); b.onclick = () => { V.modo = k; dash.draw('pmo_vista'); if (k === 'tabla') dash.draw('tb_prestamos'); }; sw.append(b); });
    cth.append(ctt, sw); ct.append(cth);
    const fl = el('div', 'pmv-filtros');
    const q = el('input', 'pmv-q'); q.type = 'search'; q.placeholder = 'Buscar'; q.value = V.q; q.setAttribute('aria-label', 'Buscar préstamos');
    const sb = el('select', 'dash-select'); sb.setAttribute('aria-label', 'Banco'); sb.add(new Option('Todos los bancos', '')); [...new Set(todos.map((x) => banco(x.p.banco)))].sort().forEach((b) => sb.add(new Option(b, b))); sb.value = V.banco;
    const se = el('select', 'dash-select'); se.setAttribute('aria-label', 'Estado'); [['Vigente', 'Vigentes'], ['Vencida', 'Con cuotas vencidas'], ['a confirmar', 'A confirmar'], ['Cancelado', 'Cancelados'], ['', 'Todos']].forEach(([v, t]) => se.add(new Option(t, v))); se.value = V.estado;
    fl.append(q, sb, se);
    const grid = el('div', 'pmv-grid');
    const pinta = () => { const l = todos.filter((x) => pasaFiltro(x.p, x.m)).sort((a, b) => banco(a.p.banco).localeCompare(banco(b.p.banco)) || b.m.saldo_pesos - a.m.saldo_pesos); grid.replaceChildren(...(l.length ? l.map((x) => tarjeta(x.p, x.m, edita)) : [el('p', 'sp-note', 'Ningún préstamo coincide con la búsqueda.')])); };
    q.addEventListener('input', () => { V.q = q.value.trim(); pinta(); });
    sb.addEventListener('change', () => { V.banco = sb.value; pinta(); });
    se.addEventListener('change', () => { V.estado = se.value; pinta(); });
    ct.append(fl);
    if (V.modo === 'tarjetas') { pinta(); ct.append(grid); }
    document.querySelectorAll('#tabla-prestamos').forEach((t) => { t.hidden = V.modo !== 'tabla'; });
    const foco = document.activeElement && document.activeElement.classList.contains('pmv-q');
    cont.replaceChildren(kp, cb, ct);
    if (foco) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
  });

  /* ---------- legajo del préstamo elegido ---------- */
  const tile = (k, v, s) => { const d = el('div', 'sp-card sp-tile gs-tile-s'); d.append(el('p', 'k', k), el('p', 'v', v)); if (s) d.append(el('p', 's', s)); return d; };
  const COLOR = { Pagada: 'verde', Parcial: 'naranja', Vencida: 'rojo', 'Vence hoy': 'amarillo', 'Próxima': 'amarillo', Pendiente: 'azul' };
  dash.draw('pmo_ficha', (div) => {
    const p = legajo().prestamos.find((x) => x.id === sel);
    if (!p) { div.replaceChildren(); return; }
    const m = PMO.metricas(p, hoy()); const vivo = PMO.VIVO(p); const edita = ERP.puedeEditar('prestamos');
    const card = el('div', 'sp-card pm-ficha');
    const cab = el('div', 'gs-ficha-cab'); const tit = el('div');
    tit.append(el('h3', null, nombre(p)), el('p', 'sp-note', [p.estacion, p.tipo, p.sistema, p.tna === '' || p.tna == null ? 'sin tasa cargada' : `TNA ${pct(p.tna)} (TEA ${pct(PMO.tea(N(p.tna)))})`, p.sistema !== 'Bullet' ? (p.frecuencia || 'Mensual') : '', p.base || '', p.moneda && p.moneda !== 'ARS' ? `${p.moneda} a ${plata(p.cotizacion)}` : ''].filter(Boolean).join(' · ')));
    const bot = el('div', 'pm-acc');
    const boton = (txt, fn, cls) => { const b = el('button', cls || 'gs-act', txt); b.type = 'button'; b.onclick = fn; bot.appendChild(b); return b; };
    if (edita) {
      if (vivo && m.completo && m.proxima) boton(p.sistema === 'Bullet' ? 'Pagar al vencimiento' : `Pagar cuota ${m.proxima.n}`, () => pagarCuota(p, m, m.proxima.n, false), 'gs-btn');
      if (vivo) boton(m.completo && p.sistema !== 'Bullet' ? 'Adelantar capital' : 'Registrar un pago', () => pagoLibre(p, m));
      if (vivo) boton('Actualizar saldo', () => actualizarSaldo(p, m));
      if (vivo && m.completo && p.sistema !== 'Bullet') boton('Cambio de tasa', () => cambiarTasa(p, m));
      if (vivo) boton('Cancelación total', () => cancelarTotal(p, m));
      if (vivo) boton('Marcar refinanciado', () => cambiarEstado(p, 'Refinanciado'));
      if (!vivo) boton('Volver a vigente', () => cambiarEstado(p, 'Vigente'));
      if (PMO.pagosVivos(p).length) boton('Anular el último pago', () => anularUltimoPago(p));
      boton('Editar datos', () => ERP.editar('prestamos', p));
      boton('Anular préstamo', () => anular('prestamos', p, p.descripcion || p.id));
    }
    const cerrar = el('button', 'cf-x', '×'); cerrar.type = 'button'; cerrar.setAttribute('aria-label', 'Cerrar el legajo'); cerrar.onclick = () => { sel = ''; ['tb_prestamos', 'pmo_ficha'].forEach((d) => dash.draw(d)); };
    cab.append(tit, cerrar);
    card.append(cab);
    if (p.dato && p.dato !== 'Real') card.append(el('p', 'pm-aviso', `Dato pendiente de confirmar${p.observaciones ? `: ${p.observaciones}` : '.'}`));
    else if (p.observaciones) card.append(el('p', 'sp-note', p.observaciones));
    const sig = siguiente(m);
    const tiles = el('div', 'gs-tiles-s');
    tiles.append(
      tile('Capital original', plata(p.capital)),
      tile('Saldo de capital', plata(m.saldo), p.corte_fecha && !vacioTxt(p.corte_saldo) ? `saldo informado al ${ff(p.corte_fecha)}` : ''),
      tile('Capital amortizado', plata(m.amortizado), N(p.capital) ? pct((m.amortizado / N(p.capital)) * 100) : ''),
      tile('Intereses pendientes', m.interes_futuro == null ? '—' : plata(m.interes_futuro), m.interes_futuro == null ? 'faltan datos para el cuadro' : 'según el cuadro vigente'),
      tile('Cuotas', m.pagadas == null ? '—' : `${m.pagadas} ${m.pagadas === 1 ? 'paga' : 'pagas'}`, m.pendientes == null ? '' : `${m.pendientes} pendientes${m.vencidas ? ` · ${m.vencidas} ${m.vencidas === 1 ? 'vencida' : 'vencidas'} sin pago registrado` : ''}`),
      tile(p.sistema === 'Bullet' ? 'Vencimiento' : 'Próxima cuota', vivo && sig ? plata(sig.pagar) : '—', vivo && sig ? `${ff(sig.fecha)}${p.fecha_estimada ? ' (día estimado)' : ''}` : ''),
    );
    card.append(tiles, bot);
    if (vivo && !m.completo) {
      const falta = [p.sistema !== 'Bullet' && !(N(p.cuotas_n) > 0) ? 'la cantidad de cuotas' : '', p.tna === '' || p.tna == null ? 'la tasa (TNA)' : '', !p.primer_vencimiento ? (p.sistema === 'Bullet' ? 'la fecha de vencimiento' : 'el primer vencimiento') : ''].filter(Boolean);
      card.append(el('p', 'pm-aviso', `Para armar el cuadro de cuotas falta cargar ${falta.join(', ')}. Mientras tanto se toma el saldo ${vacioTxt(p.corte_saldo) ? 'igual al capital' : `informado al ${ff(p.corte_fecha) || 'corte'}`} menos los pagos registrados. Completalo con «Editar datos».`));
    }
    if (m.filas.length) {
      const tabla = el('table', 'sp-table gs-left');
      const th = el('thead'); const trh = el('tr'); [['Cuota', 0], ['Vence', 0], ['Saldo inicial', 1], ['Interés', 1], ['Amortización', 1], ['Cuota del cuadro', 1], ['A pagar', 1], ['Pagado', 1], ['Estado', 0], ['', 0]].forEach(([t, n]) => trh.appendChild(el('th', n ? 'gs-num' : null, t))); th.appendChild(trh);
      const tb = el('tbody');
      const primera = m.filas.find((f) => f.estado !== 'Pagada');
      m.filas.forEach((f) => {
        const tr = el('tr', f.estado === 'Pagada' ? 'pm-paga' : null);
        const e = el('td'); e.appendChild(marca(COLOR[f.estado] || 'azul', f.por === 'corte' ? 'PAGADA (AL CORTE)' : f.estado.toUpperCase()));
        const a = el('td', 'gs-acciones');
        if (edita && vivo && primera && f.n === primera.n) { const b = el('button', 'gs-act', 'Pagar'); b.type = 'button'; b.onclick = () => pagarCuota(p, m, f.n, false); a.appendChild(b); }
        tr.append(el('td', null, String(f.n)), el('td', null, ff(f.fecha)), num(el('td', null, plata(f.inicial))), num(el('td', null, plata(f.interes))), num(el('td', null, plata(f.amortizacion))), num(el('td', null, plata(f.cuota))), num(el('td', null, plata(f.pagar))), num(el('td', null, f.pagado ? plata(f.pagado) : '')), e, a);
        tb.appendChild(tr);
      });
      tabla.append(th, tb);
      const w = el('div', 'sp-tw pm-cuadro'); w.appendChild(tabla);
      card.append(el('h3', 'sp-gap', p.sistema === 'Bullet' ? 'Vencimiento' : 'Cuadro de cuotas'), w);
      const notas = [];
      if (N(p.cuota_informada) > 0 && p.sistema === 'Francés') notas.push((p.tasas || []).length || (p.eventos || []).length ? 'Como hubo cambio de tasa o adelanto de capital, «a pagar» es la cuota recalculada del cuadro.' : `«A pagar» es la cuota que informó el banco (${plata(p.cuota_informada)}); la del cuadro es capital más interés, sin impuestos, seguros ni gastos.`);
      if (!vacioTxt(p.corte_saldo)) notas.push(`Las cuotas anteriores al ${ff(p.corte_fecha) || 'corte'} figuran pagas por el saldo informado a esa fecha.`);
      if (m.filas[0] && m.filas[0].estimado) notas.push('Sin fecha de desembolso ni de corte no se puede calcular el interés al vencimiento.');
      if (notas.length) card.append(el('p', 'sp-note', notas.join(' ')));
    }
    const pagos = [...(p.pagos || [])].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
    if (pagos.length) {
      const tabla = el('table', 'sp-table gs-left'); const th = el('thead'); const trh = el('tr'); ['Fecha', 'Concepto', 'Importe', 'Medio', 'Comprobante', 'Egreso', 'Estado', 'Registró'].forEach((t, i) => trh.appendChild(el('th', i === 2 ? 'gs-num' : null, t))); th.appendChild(trh);
      const tb = el('tbody');
      pagos.forEach((x) => { const tr = el('tr', x.estado === 'Anulado' ? 'pm-anulado' : null); const e = el('td'); e.appendChild(marca(x.estado === 'Anulado' ? 'gris' : x.estado === 'Parcial' ? 'naranja' : 'verde', (x.estado || '').toUpperCase())); tr.append(el('td', null, ff(x.fecha)), el('td', null, x.concepto || ''), num(el('td', null, plata(x.importe))), el('td', null, x.medio || ''), el('td', null, x.operacion || ''), el('td', null, x.egreso_id || ''), e, el('td', null, x.usuario ? ERP.nombre(x.usuario) : '')); tb.appendChild(tr); });
      tabla.append(th, tb); const w = el('div', 'sp-tw'); w.appendChild(tabla);
      card.append(el('h3', 'sp-gap', 'Pagos registrados'), w);
    }
    const hist = [...(p.tasas || []).map((t) => `TNA ${pct(t.tna)} desde la cuota ${t.desde}${t.fecha ? ` (${ff(t.fecha)})` : ''}`), ...(p.eventos || []).map((e) => `${e.tipo} de ${plata(e.importe)}${e.fecha ? ` el ${ff(e.fecha)}` : ''}`), p.cancel_fecha ? `Cancelado el ${ff(p.cancel_fecha)} por ${plata(p.cancel_monto)}` : ''].filter(Boolean);
    if (hist.length) card.append(el('p', 'sp-note', `Cambios: ${hist.join(' · ')}.`));
    card.append(el('p', 'sp-note', [p.fuente ? `Fuente: ${p.fuente}` : '', p.origen ? `Traído de ${p.origen} el ${ff(p.migrado)}` : '', p.modificado ? `Última modificación ${ff(p.modificado)}${p.modificado_por ? ` por ${ERP.nombre(p.modificado_por)}` : ''}` : '', `Código ${p.id}`].filter(Boolean).join(' · ')));
    if (Array.isArray(p.adjuntos)) p.adjuntos.forEach((a) => { if (a && typeof a.url === 'string' && /^(\/_blob\/|\/adjunto\/)/.test(a.url)) { const l = el('a', 'gs-adj', a.nombre); l.href = a.url; l.target = '_blank'; card.appendChild(l); } });
    div.replaceChildren(card);
  });
  function vacioTxt(v) { return v === '' || v == null; }

  /* ---------- acuerdos, valores negociados y calificación ---------- */
  const NIVEL = { rojo: 'rojo', amarillo: 'amarillo', verde: 'verde' };
  dash.draw('tb_lineas_credito', (tb) => {
    const todos = legajo().prestamos; const ls = lineasU();
    if (!ls.length) return window.spVacia(tb, 12, legajo().activo ? 'No hay líneas cargadas para la unidad elegida.' : 'Todavía no hay acuerdos ni calificaciones cargados.');
    const orden = { ACC: 0, VN: 1, PMO: 2 }; const edita = ERP.puedeEditar('lineas_credito');
    const sub = {};
    const trs = [...ls].sort((a, b) => (orden[a.tipo] ?? 9) - (orden[b.tipo] ?? 9) || banco(a.banco).localeCompare(banco(b.banco))).map((l) => {
      const aut = PMO.enPesos(l.autorizado, l), uso = usoDe(l, todos), e = PMO.estadoLinea({ ...l, banco: banco(l.banco) }, todos.map((p) => ({ ...p, banco: banco(p.banco) })), hoy());
      const s = (sub[l.tipo] = sub[l.tipo] || { aut: 0, uso: 0, libre: 0 }); s.aut += aut; s.uso += uso; s.libre += Math.max(0, aut - uso);
      const tr = el('tr'); tr.dataset.key = encodeURIComponent(l.id);
      const sit = el('td'); sit.appendChild(marca(NIVEL[e.nivel], e.texto.toUpperCase()));
      const dato = el('td'); if (l.dato && l.dato !== 'Real') dato.appendChild(marca('naranja', 'A CONFIRMAR')); else dato.textContent = `Real${l.fecha_dato ? ` · ${ff(l.fecha_dato)}` : ''}`;
      const obs = el('td', null, l.observaciones || ''); obs.style.whiteSpace = 'normal'; obs.style.minWidth = '180px';
      const acc = el('td', 'gs-acciones');
      if (edita) { const ed = ERP.botonIcono('editar', 'Editar'); ed.onclick = () => ERP.editar('lineas_credito', l); const an = ERP.botonIcono('anular', 'Anular (queda registrado con el motivo)'); an.classList.add('gs-ico-peligro'); an.onclick = () => anular('lineas_credito', l, `${PMO.TIPOS_LINEA[l.tipo] || l.tipo} ${banco(l.banco)}`); acc.append(ed, an); }
      const tdb = el('td'); tdb.append(window.ERP_BNOMBRE(banco(l.banco), 20));
      tr.append(tdb, el('td', null, l.estacion || ''), el('td', null, PMO.TIPOS_LINEA[l.tipo] || l.tipo), num(el('td', null, plata(aut))), num(el('td', null, plata(uso))), num(el('td', null, plata(Math.max(0, aut - uso)))), num(el('td', null, Number.isFinite(e.uso) ? pct(e.uso) : 'sin calificación')), el('td', null, ff(l.vencimiento)), sit, dato, obs, acc);
      return tr;
    });
    const totales = Object.keys(orden).filter((k) => sub[k]).map((k) => { const s = sub[k]; const t = el('tr', 'sp-tot'); t.append(el('td', null, `Total ${PMO.TIPOS_LINEA[k].toLowerCase()}`), el('td'), el('td'), num(el('td', null, plata(s.aut))), num(el('td', null, plata(s.uso))), num(el('td', null, plata(s.libre))), num(el('td', null, s.aut ? pct((s.uso / s.aut) * 100) : '')), el('td'), el('td'), el('td'), el('td'), el('td')); return t; });
    tb.replaceChildren(...trs, ...totales);
  });

  /* ---------- control cruzado: legajo contra la planilla Situación ---------- */
  const planillaPorBanco = () => {
    const g = {};
    filas('lineas_bancarias').filter((r) => ERP.enUnidad(r)).forEach((r) => { const x = (g[banco(r.banco)] = g[banco(r.banco)] || { prestamos: 0, lineas: 0 }); if (r.tipo === 'Línea') x.lineas += N(r.saldo); else x.prestamos += N(r.saldo); });
    return g;
  };
  const control = () => {
    const leg = Object.fromEntries(PMO.porBanco(prestamosU().map((p) => ({ ...p, banco: banco(p.banco) })), lineasU().map((l) => ({ ...l, banco: banco(l.banco) })), hoy()).map((x) => [x.banco, x]));
    const pla = planillaPorBanco();
    const rows = [...new Set([...Object.keys(leg), ...Object.keys(pla)])].map((b) => { const a = leg[b] || {}, c = pla[b] || {}; return { banco: b, lp: N(a.saldo_prestamos), pp: N(c.prestamos), ll: N(a.saldo_lineas), pl: N(c.lineas) }; }).sort((a, b) => (b.lp + b.ll) - (a.lp + a.ll));
    const tot = rows.reduce((t, r) => { ['lp', 'pp', 'll', 'pl'].forEach((k) => { t[k] += r[k]; }); return t; }, { banco: 'Total', lp: 0, pp: 0, ll: 0, pl: 0 });
    return { rows, tot, hayPlanilla: Object.keys(pla).length > 0 };
  };
  ERP.controlDeuda = control;
  dash.draw('tb_control_deuda', (tb) => {
    if (!legajo().activo) return window.spVacia(tb, 10, 'El legajo todavía está vacío: no hay nada que comparar. Hoy la deuda sale de la planilla Situación.');
    const { rows, tot, hayPlanilla } = control();
    if (!hayPlanilla) return window.spVacia(tb, 10, 'No hay planilla Situación cargada para comparar con la unidad elegida.');
    const dif = (a, b) => { const d = a - b; const td = num(el('td', Math.abs(d) >= 1 ? 'pm-dif' : null, Math.abs(d) < 1 ? '—' : `${d > 0 ? '+' : '−'}${plata(Math.abs(d))}`)); return td; };
    const fila = (r, cls) => { const tr = el('tr', cls); tr.append(el('td', null, r.banco), num(el('td', null, plata(r.lp))), num(el('td', null, plata(r.pp))), dif(r.lp, r.pp), num(el('td', null, plata(r.ll))), num(el('td', null, plata(r.pl))), dif(r.ll, r.pl), num(el('td', null, plata(r.lp + r.ll))), num(el('td', null, plata(r.pp + r.pl))), dif(r.lp + r.ll, r.pp + r.pl)); return tr; };
    tb.replaceChildren(...rows.map((r) => fila(r)), fila(tot, 'sp-tot'));
  });
  dash.draw('control_nota', (p) => {
    const d = dash.data('lineas_bancarias'); const cuando = d && d.meta && d.meta.actualizado ? ff(String(typeof d.meta.actualizado === 'string' ? d.meta.actualizado : new Date((d.meta.actualizado.seconds || 0) * 1000).toISOString())) : '';
    p.textContent = `La planilla Situación${cuando ? ` (importada el ${cuando})` : ''} no se suma a la deuda: queda como control. Diferencia = legajo menos planilla; donde no es cero, el legajo y la planilla no dicen lo mismo y hay que confirmarlo con el banco y corregir el legajo.`;
  });

  /* ---------- de dónde sale la deuda, y el traspaso desde GSala Finanzas ---------- */
  const llamar = (n, d) => window.__sg.llamar(n)(d);
  const tablaChica = (cab, filasT) => { const t = el('table', 'sp-table gs-left pm-mini'); const th = el('thead'); const tr = el('tr'); cab.forEach((c, i) => tr.appendChild(el('th', i ? 'gs-num' : null, c))); th.appendChild(tr); const tb = el('tbody'); filasT.forEach((f) => { const r = el('tr', f.tot ? 'sp-tot' : null); f.c.forEach((c, i) => r.appendChild(el('td', i ? 'gs-num' : null, c))); tb.appendChild(r); }); t.append(th, tb); const w = el('div', 'sp-tw'); w.appendChild(t); return w; };
  const abrirTraspaso = async () => {
    const d = el('dialog', 'ci-dlg pm-dlg');
    const cab = el('div', 'ci-cab'); const t = el('div'); t.append(el('h3', null, 'Traer los datos de GSala Finanzas'), el('p', 'ci-sub', 'Se copian al ERP los préstamos, líneas, bancos, cuentas y cheques. GSala no se modifica.'));
    const x = el('button', 'cf-x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Cerrar'); x.onclick = () => d.close(); cab.append(t, x);
    const cuerpo = el('div', 'pm-cuerpo'); cuerpo.append(el('p', 'sp-note', 'Leyendo GSala Finanzas…'));
    d.append(cab, cuerpo); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
    let v;
    try { v = await llamar('migrarGsala', { modo: 'vista' }); } catch (ex) { cuerpo.replaceChildren(el('p', 'ci-err', (ex && ex.message) || 'No se pudo leer GSala Finanzas.')); return; }
    const R = v.registros; const nuevo = (c) => R[c].filter((r) => !v.ya[c].includes(r.id)).length;
    const pb = PMO.porBanco(R.prestamos.map((p) => ({ ...p, banco: banco(p.banco) })), R.lineas_credito.map((l) => ({ ...l, banco: banco(l.banco) })), hoy());
    const sum = (k) => pb.reduce((s, r) => s + N(r[k]), 0);
    const pla = (() => { const g = {}; filas('lineas_bancarias').forEach((r) => { const y = (g[banco(r.banco)] = g[banco(r.banco)] || 0); g[banco(r.banco)] = y + N(r.saldo); }); return g; })();
    const totPla = Object.values(pla).reduce((s, n) => s + n, 0);
    const sinCuadro = R.prestamos.filter((p) => !PMO.completo(p)).length, aConf = R.prestamos.filter((p) => p.dato !== 'Real').length + R.lineas_credito.filter((l) => l.dato !== 'Real').length;
    const etiquetas = { prestamos: 'Préstamos', lineas_credito: 'Acuerdos, valores y calificaciones', bancos: 'Bancos', cuentas_banco: 'Cuentas (sin saldo)', cheques: 'Cheques' };
    cuerpo.replaceChildren(
      el('h4', null, 'Qué se trae'),
      tablaChica(['Registro', 'En GSala', 'Nuevos', 'Ya están en el ERP'], Object.keys(etiquetas).map((c) => ({ c: [etiquetas[c], String(R[c].length), String(nuevo(c)), String(v.ya[c].length)] }))),
      el('h4', null, 'Cómo queda la deuda por banco (todo el grupo)'),
      tablaChica(['Banco', 'Préstamos', 'Acuerdos y valores', 'Deuda según GSala', 'Planilla Situación', 'Diferencia'], [...pb.map((r) => ({ c: [r.banco, plata(r.saldo_prestamos), plata(r.saldo_lineas), plata(r.deuda_total), plata(pla[r.banco] || 0), plata(r.deuda_total - (pla[r.banco] || 0))] })), ...Object.keys(pla).filter((b) => !pb.some((r) => r.banco === b)).map((b) => ({ c: [b, plata(0), plata(0), plata(0), plata(pla[b]), plata(-pla[b])] })), { tot: 1, c: ['Total', plata(sum('saldo_prestamos')), plata(sum('saldo_lineas')), plata(sum('deuda_total')), plata(totPla), plata(sum('deuda_total') - totPla)] }]),
      el('p', 'ci-que', `Al traer los datos, la deuda del ERP pasa a calcularse con este legajo (${plata(sum('deuda_total'))}) en lugar de la planilla Situación (${plata(totPla)}). La planilla queda como control cruzado. ${sinCuadro} préstamos llegan sin datos suficientes para armar el cuadro de cuotas y ${aConf} registros figuran «a confirmar»: quedan marcados para completarlos. Lo que ya exista en el ERP no se pisa, y el traspaso se puede deshacer.`),
    );
    const err = el('p', 'ci-err'); err.style.display = 'none';
    const total = Object.keys(etiquetas).reduce((s, c) => s + nuevo(c), 0);
    const ok = el('button', 'gs-btn', total ? `Traer ${total} registros al ERP` : 'No hay nada nuevo para traer'); ok.type = 'button'; ok.disabled = !total;
    const no = el('button', 'gs-act', 'Cerrar'); no.type = 'button'; no.onclick = () => d.close();
    ok.onclick = async () => {
      if (!(await ERP.confirmar({ tipo: 'agregar', titulo: 'Traer registros de GSala Finanzas', accion: `Vas a **traer** ${total} registros de GSala Finanzas al ERP.`, registro: [['Registros', String(total)], ['Origen', 'GSala Finanzas (solo se lee)']], consecuencias: ['Se agregan al legajo de préstamos, líneas y bancos del ERP.', 'En GSala Finanzas no se modifica ni se borra nada.', 'Se puede deshacer con «Deshacer el traspaso»: anula lo traído que nadie haya modificado.'], boton: 'Traer registros' }))) return;
      ok.disabled = true; err.style.display = 'none'; ok.textContent = 'Trayendo…';
      try { const r = await llamar('migrarGsala', { modo: 'traer' }); d.close(); avisar(`Listo: se trajeron ${Object.values(r.cargados).reduce((s, n) => s + n, 0)} registros de GSala Finanzas.`); }
      catch (ex) { err.textContent = (ex && ex.message) || 'No se pudo completar el traspaso.'; err.style.display = ''; ok.disabled = false; ok.textContent = `Traer ${total} registros al ERP`; }
    };
    const pie = el('div', 'ci-pie'); pie.append(ok, no); cuerpo.append(err, pie);
  };
  const deshacerTraspaso = async () => {
    if (!(await ERP.confirmar({ tipo: 'quitar', titulo: 'Deshacer el traspaso de GSala', accion: 'Vas a **deshacer** el traspaso de GSala Finanzas.', consecuencias: ['Se anulan los registros traídos que nadie modificó después; los modificados se conservan.', 'Si el legajo queda vacío, la deuda vuelve a calcularse con la planilla Situación.', 'No se borra nada: lo anulado queda guardado y el traspaso se puede volver a hacer.'], boton: 'Deshacer el traspaso' }))) return;
    try { const r = await llamar('migrarGsala', { modo: 'deshacer' }); avisar(`Traspaso deshecho: ${Object.values(r.anulados).reduce((s, n) => s + n, 0)} registros anulados${r.conservados.length ? `; ${r.conservados.length} se conservaron porque fueron modificados` : ''}.`); } catch (ex) { avisar((ex && ex.message) || 'No se pudo deshacer.', true); }
  };
  ERP.traspasoGsala = abrirTraspaso;
  dash.draw('pmo_fuente', (div) => {
    const leg = legajo(); const admin = ERP.perfil === 'Administrador';
    const caja = el('div', `pm-fuente-caja${leg.activo ? '' : ' pm-fuente-pla'}`);
    const txt = el('div');
    if (leg.activo) {
      const deG = [...leg.prestamos, ...leg.lineas].filter((r) => r.origen === 'GSala Finanzas');
      const aConf = [...leg.prestamos.filter(PMO.VIVO), ...leg.lineas].filter((r) => r.dato && r.dato !== 'Real').length;
      const sinCuadro = leg.prestamos.filter((p) => PMO.VIVO(p) && !PMO.completo(p)).length;
      txt.append(el('p', 'pm-fuente-t', 'La deuda sale del legajo cargado en el sistema'), el('p', 'pm-fuente-s', `${leg.prestamos.filter(PMO.VIVO).length} préstamos vigentes y ${leg.lineas.length} líneas.${deG.length ? ` ${deG.length} registros vienen de GSala Finanzas (traídos el ${ff(deG[0].migrado)}).` : ''}${aConf ? ` ${aConf} con dato a confirmar.` : ''}${sinCuadro ? ` ${sinCuadro} préstamos sin cuadro de cuotas por falta de datos.` : ''} La planilla Situación queda como control cruzado, más abajo.`));
      caja.append(txt);
      if (admin && deG.length) { const b = el('button', 'gs-act', 'Deshacer el traspaso de GSala'); b.type = 'button'; b.onclick = deshacerTraspaso; caja.append(b); }
    } else {
      txt.append(el('p', 'pm-fuente-t', 'Hoy la deuda sale de la planilla Situación'), el('p', 'pm-fuente-s', admin ? 'El legajo de préstamos del sistema está vacío. Podés traer los préstamos, líneas, bancos, cuentas y cheques de GSala Finanzas (antes se muestra qué se trae y cómo queda la deuda) o cargarlos con los formularios de esta pantalla.' : 'El legajo de préstamos del sistema está vacío. Un Administrador puede traerlo de GSala Finanzas o cargarlo desde esta pantalla.'));
      caja.append(txt);
      if (admin) { const b = el('button', 'gs-btn', 'Traer los datos de GSala Finanzas'); b.type = 'button'; b.onclick = abrirTraspaso; caja.append(b); }
    }
    div.replaceChildren(caja);
  });

  /* ---------- calendario financiero único (Tesorería › Calendario) ----------
   * Junta en un solo mes lo que antes había que mirar en cuatro pantallas: cheques, cuotas de préstamos del legajo,
   * cuotas de planes de pago y vencimientos administrativos. No guarda nada: cada renglón lleva a su módulo. */
  const TIPOS_AG = [['cheque', 'Cheques'], ['prestamo', 'Cuotas de préstamos'], ['plan', 'Planes de pago'], ['venc', 'Vencimientos administrativos']];
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  dash.calc('agenda_fin', {
    title: 'Calendario financiero',
    description: 'Cheques por su fecha de pago, cuotas de los préstamos del legajo, cuotas de planes de pago y vencimientos administrativos, con su importe, su estado y la unidad. Cada renglón sale del módulo que lo administra; acá no se carga nada.',
    inputs: ['cheques_todos', 'planes_cuotas', 'vencimientos', 'prestamos'],
    fn: (cheques, cuotasPlan, venc, prestamos) => {
      const h = hoy(); const out = [];
      const sit = (fecha, hecho, parcial) => (hecho ? ['verde', 'CUMPLIDO'] : fecha < h ? ['rojo', 'VENCIDO'] : parcial ? ['naranja', 'PAGO PARCIAL'] : PMO.dias(h, fecha) <= 7 ? ['amarillo', fecha === h ? 'VENCE HOY' : 'POR VENCER'] : ['azul', 'PROGRAMADO']);
      (cheques || []).forEach((r) => {
        if (!r.fecha_debito || r.estado === 'Anulado') return;
        const entra = r.direccion === 'Recibido'; const hecho = window.ERP_OK.cheque.includes(r.estado);
        const [c, t] = r.estado === 'Rechazado' ? ['rojo', 'RECHAZADO'] : sit(r.fecha_debito, hecho);
        out.push({ id: `cheque:${r.id}`, tipo: 'cheque', fecha: r.fecha_debito, titulo: `Cheque${r.numero ? ` ${r.numero}` : ''} · ${r.beneficiario || '(sin dato)'}`, detalle: [entra ? 'Recibido' : 'Emitido', r.banco && banco(r.banco)].filter(Boolean).join(' · '), importe: N(r.importe), sentido: entra ? 'entra' : 'sale', empresa: r.empresa || '', estacion: r.estacion || '', c, t: hecho ? (entra ? 'COBRADO' : 'PAGADO') : t, hecho, ir: 'fin-chcal', ref: r.fecha_debito });
      });
      (prestamos || []).filter(PMO.VIVO).forEach((p) => {
        PMO.metricas(p, h).filas.forEach((f) => {
          const hecho = f.estado === 'Pagada'; const [c, t] = sit(f.fecha, hecho, f.estado === 'Parcial');
          out.push({ id: `prestamo:${p.id}:${f.n}`, tipo: 'prestamo', fecha: f.fecha, titulo: `Cuota ${f.n} · ${banco(p.banco)}`, detalle: `${p.descripcion || p.id}${p.fecha_estimada ? ' · día estimado' : ''}`, importe: r2(PMO.enPesos(hecho ? f.cuota : Math.max(0, f.pagar - N(f.pagado)), p)), sentido: 'sale', empresa: '', estacion: p.estacion || '', c, t: hecho ? 'PAGADA' : t, hecho, ir: 'teso-prest', ref: p.id });
        });
      });
      (cuotasPlan || []).forEach((q) => {
        if (!q.vence) return;
        const hecho = q.estado === 'Pagada'; const [c, t] = sit(q.vence, hecho, q.estado === 'Pago parcial');
        out.push({ id: `plan:${q.id}`, tipo: 'plan', fecha: q.vence, titulo: `Cuota ${q.n}${q.de ? ` de ${q.de}` : ''} · ${q.plan}`, detalle: [q.acreedor, q.obligaciones].filter(Boolean).join(' · '), importe: hecho ? N(q.importe) : N(q.saldo), sentido: 'sale', empresa: q.empresa || '', estacion: q.estacion || '', c, t: hecho ? 'PAGADA' : t, hecho, ir: 'fin-planes', ref: q.vence });
      });
      (venc || []).forEach((v) => {
        if (!v.fecha || v.estado === 'Anulado') return;
        const s = window.ERP_SIT(v.fecha, v.estado, 'venc', null, v.tipo);
        out.push({ id: `venc:${v.id}`, tipo: 'venc', fecha: v.fecha, titulo: v.titulo || v.id, detalle: [v.tipo, v.responsable].filter(Boolean).join(' · '), importe: N(v.monto), sentido: N(v.monto) ? 'sale' : '', empresa: '', estacion: v.estacion || '', c: s.c, t: s.t, hecho: s.c === 'verde', ir: 'adm-venc', ref: v.id });
      });
      return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.tipo.localeCompare(b.tipo));
    },
  });
  // la unidad elegida arriba vale también acá; lo cargado a «Grupo» se ve solo en el consolidado, igual que en el resto del sistema
  const UNI_EMP = { shell: ['Shell (DSB)'], ypf: ['YPF (Comb. Magdalena)'], alvemem: ['Alvemem'], tolosa: ['Alvemem'], olmos: ['Alvemem'] };
  const agDeUnidad = (r) => { const u = dash.params().emp || 'grupo'; if (u === 'grupo') return true; if (r.estacion) return ERP.enUnidad({ estacion: r.estacion }); return !UNI_EMP[u] || UNI_EMP[u].includes(r.empresa); };
  const agTipos = () => { const v = dash.params().ag_tipos; return v ? String(v).split(',') : TIPOS_AG.map((t) => t[0]); };
  const agMes = () => dash.params().ag_mes || hoy().slice(0, 7);
  let agDia = '';
  const agFilas = () => { const ts = agTipos(); return filas('agenda_fin').filter((r) => ts.includes(r.tipo) && agDeUnidad(r)); };
  const agRedibujar = () => ['ag_tipos', 'ag_titulo', 'ag_k', 'ag_cal', 'ag_lista', 'ag_lista_tit', 'tg_calk', 'tg_cal', 'tg_caldia'].forEach((d) => dash.draw(d));
  const agMover = (d) => { const [y, m] = agMes().split('-').map(Number); const f = new Date(Date.UTC(y, m - 1 + d, 1)); agDia = ''; dash.setParams({ ag_mes: f.toISOString().slice(0, 7) }); agRedibujar(); };
  ERP.verPrestamo = (id) => { sel = id; ERP.abrir(null, 'teso-prest', true); ['tb_prestamos', 'pmo_ficha'].forEach((d) => dash.draw(d)); setTimeout(() => document.querySelectorAll('#pmo-ficha').forEach((c) => c.scrollIntoView({ behavior: 'smooth', block: 'start' })), 80); };
  const agIr = (r) => {
    if (r.tipo === 'prestamo') { ERP.verPrestamo(r.ref); return; }
    if (r.tipo === 'cheque') { ERP.diaSel = r.fecha; dash.setParams({ cal_mes: r.fecha.slice(0, 7) }); }
    if (r.tipo === 'plan') dash.setParams({ plcal_mes: r.fecha.slice(0, 7) });
    ERP.abrir(null, r.ir, true);
  };
  dash.draw('ag_tipos', (div) => {
    const ts = agTipos(); const todos = ts.length === TIPOS_AG.length;
    const mk = (clave, texto, on, fn) => { const b = el('button', `sp-chip${on ? ' on' : ''}`, texto); b.type = 'button'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.onclick = fn; return b; };
    div.replaceChildren(
      mk('', 'Todo', todos, () => { dash.setParams({ ag_tipos: '' }); agRedibujar(); }),
      ...TIPOS_AG.map(([k, t]) => mk(k, t, !todos && ts.includes(k), () => {
        // desde «Todo», tocar un tipo lo deja solo; después se suman o se quitan de a uno
        let n = todos ? [k] : ts.includes(k) ? ts.filter((x) => x !== k) : [...ts, k];
        if (!n.length || n.length === TIPOS_AG.length) n = [];
        dash.setParams({ ag_tipos: n.join(',') }); agRedibujar();
      })),
    );
  });
  dash.draw('ag_titulo', (e) => { const [y, m] = agMes().split('-'); e.textContent = `${MESES[Number(m) - 1]} ${y}`; });
  dash.draw('ag_k', (e) => {
    const mes = agMes(); const h = hoy(); const rs = agFilas(); const delMes = rs.filter((r) => r.fecha.startsWith(mes) && !r.hecho);
    const suma = (xs) => xs.reduce((a, r) => a + r.importe, 0);
    const k = e.dataset.k; let lista;
    if (k === 'sale') lista = delMes.filter((r) => r.sentido === 'sale');
    else if (k === 'entra') lista = delMes.filter((r) => r.sentido === 'entra');
    else if (k === 'vencido') lista = rs.filter((r) => !r.hecho && r.fecha < h);
    else lista = rs.filter((r) => !r.hecho && r.fecha >= h && PMO.dias(h, r.fecha) <= 7);
    e.textContent = e.dataset.v === 'n' ? `${lista.length} ${lista.length === 1 ? 'movimiento' : 'movimientos'}` : SP().m(suma(lista));
  });
  dash.draw('ag_cal', (cont) => {
    const d = dash.data('agenda_fin'); if (!d || d.status !== 'ok') { cont.replaceChildren(el('p', 'gs-vacio', 'Cargando…')); return; }
    const mes = agMes(); const ev = {}; const tot = {}; const det = {};
    agFilas().filter((r) => r.fecha.startsWith(mes)).forEach((r) => {
      (ev[r.fecha] ??= []).push({ c: r.c, t: `${r.sentido === 'entra' ? '↓ ' : r.sentido === 'sale' ? '↑ ' : ''}${r.titulo}` });
      const o = (det[r.fecha] ??= { n: 0, sale: 0, entra: 0, pend: 0 });
      o.n += 1; if (r.sentido) o[r.sentido] += r.importe; if (!r.hecho && r.sentido === 'sale') o.pend += r.importe;
    });
    Object.entries(det).forEach(([k, o]) => { if (o.sale || o.entra) tot[k] = o.sale && o.entra ? `↑ ${SP().m(o.sale)} · ↓ ${SP().m(o.entra)}` : `${o.sale ? '↑' : '↓'} ${SP().m(o.sale || o.entra)}`; });
    const globo = Object.fromEntries(Object.entries(det).map(([k, o]) => [k, { total: `${o.n} ${o.n === 1 ? 'movimiento' : 'movimientos'}`, lineas: [...(o.sale ? [`↑ Sale: ${plata(o.sale)}${o.pend && o.pend !== o.sale ? ` (pendiente ${plata(o.pend)})` : ''}`] : []), ...(o.entra ? [`↓ Entra: ${plata(o.entra)}`] : [])] }]));
    ERP.calendario(cont, mes, ev, { sel: agDia, total: tot, globo, onClick: (iso) => { agDia = agDia === iso ? '' : iso; ['ag_cal', 'ag_lista', 'ag_lista_tit'].forEach((x) => dash.draw(x)); if (agDia) document.querySelectorAll('#ag-lista-card').forEach((x) => x.scrollIntoView({ behavior: 'smooth', block: 'nearest' })); } });
  });
  dash.draw('ag_lista_tit', (e) => { const [y, m] = agMes().split('-'); e.textContent = agDia ? `Movimientos del ${ff(agDia)}` : `Movimientos de ${MESES[Number(m) - 1].toLowerCase()} de ${y}`; });
  dash.draw('ag_lista', (tb) => {
    const mes = agMes(); const rs = agFilas().filter((r) => (agDia ? r.fecha === agDia : r.fecha.startsWith(mes)));
    if (!rs.length) { window.spVacia(tb, 7, agDia ? 'Ese día no tiene movimientos con los filtros elegidos.' : 'El mes no tiene movimientos con los filtros elegidos.'); return; }
    const NOMBRE = { cheque: 'Cheque', prestamo: 'Préstamo', plan: 'Plan de pago', venc: 'Vencimiento' };
    tb.replaceChildren(...rs.map((r) => {
      const tr = el('tr');
      const ver = el('button', 'gs-act', 'Ver'); ver.type = 'button'; ver.setAttribute('aria-label', `Ver ${r.titulo} en su módulo`); ver.onclick = () => agIr(r);
      const acc = el('td'); acc.appendChild(ver);
      const est = el('td'); est.appendChild(marca(r.c, r.t));
      const det = el('td', 'pm-det', r.detalle || ''); if (r.detalle) det.title = r.detalle;
      tr.append(el('td', null, ff(r.fecha)), el('td', null, NOMBRE[r.tipo]), el('td', null, r.titulo), det, el('td', null, r.estacion || r.empresa || ''),
        num(el('td', null, r.importe ? `${r.sentido === 'entra' ? '+ ' : ''}${plata(r.importe)}` : '')), est, acc);
      return tr;
    }));
  });
  /* lo que usa la Tesorería con el diseño de GSala (teso.js): mismas fuentes y mismas cuentas, sin repetirlas */
  ERP.tg = {
    legajo, prestamosU, lineasU, usoDe, anular, debeHoy,
    estadoLinea: (l) => PMO.estadoLinea({ ...l, banco: banco(l.banco) }, legajo().prestamos.map((p) => ({ ...p, banco: banco(p.banco) })), hoy()),
    ag: { filas: agFilas, deUnidad: agDeUnidad, mes: agMes, ir: agIr, mover: agMover, redibujar: agRedibujar, dia: () => agDia, setDia: (d) => { agDia = d; }, TIPOS: TIPOS_AG, MESES },
  };
  document.querySelectorAll('#ag-prev').forEach((b) => b.addEventListener('click', () => agMover(-1)));
  document.querySelectorAll('#ag-next').forEach((b) => b.addEventListener('click', () => agMover(1)));
  document.querySelectorAll('#ag-hoy').forEach((b) => b.addEventListener('click', () => { agDia = hoy(); dash.setParams({ ag_mes: hoy().slice(0, 7) }); agRedibujar(); }));

  /* ---------- registro único de bancos: alimenta las listas de bancos de todos los formularios ---------- */
  const llenarBancos = (dl) => {
    const base = ['Banco Galicia', 'Banco Macro', 'Banco Santander', 'Banco Nación', 'Banco Santa Fe', 'Banco Francés', 'Banco Provincia'];
    const propios = filas('bancos').filter((b) => b.estado !== 'Anulado' && b.estado !== 'Baja' && b.nombre).map((b) => b.nombre);
    // un banco del registro reemplaza al de la lista fija con el mismo nombre (Galicia y Banco Galicia son el mismo)
    const ya = new Set(propios.map((n) => banco(n)));
    dl.replaceChildren(...[...new Set([...propios, ...base.filter((n) => !ya.has(banco(n)))])].sort((a, b) => a.localeCompare(b, 'es')).map((n) => new Option(n, n)));
  };
  dash.draw('lista_bancos', llenarBancos);
  // la lista vive dentro de una pantalla que puede estar oculta: se pone al día al entrar a cualquier campo que la use
  document.addEventListener('focusin', (ev) => { const t = ev.target; if (t && t.getAttribute && t.getAttribute('list') === 'lista-bancos') document.querySelectorAll('#lista-bancos').forEach(llenarBancos); });
})();
