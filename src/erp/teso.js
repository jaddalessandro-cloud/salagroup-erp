/* ================= Sala Group · Tesorería con el diseño de GSala Finanzas =================
 * Solo pantalla: cada número sale de los cálculos que ya existían (posicion, flujo, deuda_bancos, agenda_fin,
 * legajo de préstamos y líneas en prestamos.js / erp4.js). Acá no se guarda nada ni se cambia ninguna fórmula:
 * Tesorería se ordena por banco: «Bancos» es un directorio de tarjetas y cada banco abre su vista con cuentas,
 * préstamos y leasing, acuerdos, valores negociados, cheques y vencimientos de esa entidad (los mismos bloques de
 * siempre, filtrados por el parámetro tb_bk). Además, Dashboard y Calendario. Las cargas viven en el menú Caja.
 */
(() => {
  const ERP = window.ERP, PMO = window.PMO, dash = window.dash;
  const TG = () => ERP.tg;
  const SP = () => window.SP;
  const N = PMO.N;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const filas = (id) => { const d = dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
  const listo = (...ids) => ids.every((id) => { const d = dash.data(id); return d && d.status === 'ok'; });
  const hoy = () => window.SP_HOY();
  const mas = (iso, k) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + k)).toISOString().slice(0, 10); };
  const ff = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
  const M = (v) => SP().m(v); // compacto: $ 1,2 M
  const plata = (v) => SP().$(Math.round(N(v)));
  const pc = (v) => (Number.isFinite(v) ? `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(v)}%` : '—');
  const banco = (b) => window.ERP_BANCO(b);
  const bnom = (b, t) => window.ERP_BNOMBRE(banco(b), t || 20);
  const pill = (c, t) => el('span', `gs-st ${c}`, t);
  const num = (td) => { td.classList.add('gs-num'); return td; };
  const boton = (txt, fn, cls) => { const b = el('button', cls || 'gs-act', txt); b.type = 'button'; b.onclick = fn; return b; };
  const ir = (sub) => ERP.abrir(null, sub, true);
  const UNI = { grupo: 'Grupo consolidado', shell: 'Shell Magdalena', ypf: 'YPF Magdalena', alvemem: 'Alvemem (Tolosa + Olmos)', tolosa: 'Alvemem Tolosa', olmos: 'Alvemem Olmos' };
  const unidad = () => UNI[dash.params().emp || 'grupo'] || 'Grupo consolidado';
  const COLOR = { pmo: 'var(--tg-pmo)', acc: 'var(--tg-acc)', vn: 'var(--tg-vn)', int: 'var(--tg-int)', otr: 'var(--tg-otr)' };

  dash.draw('tg_unidad', (s) => { s.textContent = s.dataset.sola ? unidad() : `${unidad()} · al ${ff(hoy())} · importes en pesos`; });

  /* ---------- números comunes: deuda bancaria por banco y por tipo (legajo; si está vacío, la planilla Situación) ---------- */
  /* banco elegido en Bancos: '' = ninguno (directorio o vista de todos); si no, la clave normalizada del banco */
  const bkSel = () => { const v = dash.params().tb_bk; return v && v !== '*' ? v : ''; };
  const enBk = (b) => !bkSel() || banco(b) === bkSel();
  const deuda = (soloBanco) => {
    const t = TG(); const leg = t.legajo(); const ok = (x) => !soloBanco || enBk(x.banco);
    if (leg.activo) {
      const P = t.prestamosU().filter(ok).map((p) => ({ ...p, banco: banco(p.banco) })), L = t.lineasU().filter(ok).map((l) => ({ ...l, banco: banco(l.banco) }));
      const bancos = PMO.porBanco(P, L, hoy());
      const acc = L.filter((l) => l.tipo === 'ACC' && l.estado !== 'Anulado' && l.estado !== 'Baja'), vn = L.filter((l) => l.tipo === 'VN' && l.estado !== 'Anulado' && l.estado !== 'Baja'), pmo = L.filter((l) => l.tipo === 'PMO' && l.estado !== 'Anulado' && l.estado !== 'Baja');
      const todos = leg.prestamos;
      const aut = (xs) => xs.reduce((a, l) => a + PMO.enPesos(l.autorizado, l), 0);
      const uso = (xs) => xs.reduce((a, l) => a + t.usoDe(l, todos), 0);
      const r = { fuente: 'legajo', bancos, P, L, accA: aut(acc), accU: uso(acc), vnA: aut(vn), vnU: uso(vn), pmA: aut(pmo), pmUcal: uso(pmo) };
      r.pmU = bancos.reduce((a, b) => a + b.saldo_prestamos, 0);
      r.accL = Math.max(0, r.accA - r.accU); r.vnL = Math.max(0, r.vnA - r.vnU); r.pmL = Math.max(0, r.pmA - r.pmUcal);
      r.deuda = r.pmU + r.accU + r.vnU; r.calif = r.accA + r.vnA + r.pmA;
      return r;
    }
    const rows = filas('deuda_bancos').filter((x) => x.banco !== 'Total' && ok(x));
    const r = { fuente: 'planilla', bancos: rows.map((x) => ({ ...x, saldo_acc: x.saldo_lineas, saldo_vn: 0 })), P: [], L: [], accA: 0, accU: 0, vnA: 0, vnU: 0, pmA: 0, pmUcal: 0 };
    r.pmU = rows.reduce((a, b) => a + N(b.saldo_prestamos), 0); r.accU = rows.reduce((a, b) => a + N(b.saldo_lineas), 0); r.accA = rows.reduce((a, b) => a + N(b.calificacion), 0);
    r.accL = Math.max(0, r.accA - r.accU); r.vnL = 0; r.pmL = 0;
    r.deuda = r.pmU + r.accU; r.calif = r.accA;
    return r;
  };
  /* último saldo cargado de cada cuenta (igual que la posición financiera) */
  const cuentas = () => {
    const bc = filas('cuentas_banco').filter((r) => ERP.enUnidad(r) && r.estado !== 'Anulado');
    return Object.values(bc.reduce((o, r) => { const k = `${banco(r.banco)}|${r.cuenta || ''}`; if (!o[k] || (r.fecha_actualizacion || '') > (o[k].fecha_actualizacion || '')) o[k] = r; return o; }, {}));
  };
  const agendaU = () => filas('agenda_fin').filter((r) => TG().ag.deUnidad(r));

  /* ---------- piezas gráficas ---------- */
  const card = (titulo, sub, cuerpo, extra) => {
    const s = el('section', 'sp-card tg-card'); const h = el('header', 'tg-ch'); const d = el('div'); d.append(el('h3', null, titulo)); if (sub) d.append(el('p', 'tg-chs', sub)); h.append(d); if (extra) h.append(extra); s.append(h, ...[].concat(cuerpo)); return s;
  };
  const leyenda = (items) => { const d = el('div', 'tg-leg'); items.forEach(([t, c]) => { const s = el('span'); const i = el('i'); i.style.background = c; s.append(i, document.createTextNode(t)); d.append(s); }); return d; };
  const vacio = (t) => el('p', 'gs-vacio', t);
  /* barras horizontales apiladas, con la marca de la calificación */
  const hbars = (items) => {
    const mx = Math.max(1, ...items.map((x) => Math.max(x.seg.reduce((a, s) => a + s.v, 0), x.cap || 0)));
    const d = el('div', 'tg-hbars');
    items.forEach((x) => {
      const tot = x.seg.reduce((a, s) => a + s.v, 0);
      const fila = el(x.go ? 'button' : 'div', 'tg-hb'); if (x.go) { fila.type = 'button'; fila.onclick = x.go; }
      if (x.tip) fila.title = x.tip;
      const n = el('span', 'tg-hbn'); n.append(x.logo ? bnom(x.l, 18) : el('b', null, x.l)); if (x.sub) n.append(el('small', null, x.sub));
      const tr = el('span', 'tg-tr'); x.seg.forEach((s) => { const i = el('i'); i.style.width = `${(s.v / mx) * 100}%`; i.style.background = s.c; tr.append(i); });
      if (x.cap) { const c = el('span', 'tg-cap'); c.style.left = `${Math.min(100, (x.cap / mx) * 100)}%`; tr.append(c); }
      const v = el('span', 'tg-hbv'); v.append(el('b', null, M(tot))); if (x.small) v.append(el('small', null, x.small));
      fila.append(n, tr, v); d.append(fila);
    });
    return d;
  };
  /* columnas apiladas por mes */
  const columnas = (items, segs) => {
    const mx = Math.max(1, ...items.map((x) => segs.reduce((a, s) => a + x[s.k], 0)));
    const w = el('div', 'tg-colsw'); const d = el('div', 'tg-cols'); const xl = el('div', 'tg-xl');
    items.forEach((x) => {
      const c = el('div', 'tg-col'); c.title = `${x.l}: ${segs.map((s) => `${s.l} ${M(x[s.k])}`).join(' · ')}`;
      segs.forEach((s) => { const i = el('i'); i.style.height = `${(x[s.k] / mx) * 100}%`; i.style.background = s.c; c.append(i); });
      d.append(c); xl.append(el('span', null, x.s));
    });
    w.append(d, xl); return w;
  };
  /* línea del saldo proyectado */
  const linea = (pts, neg) => {
    const W = 1000, H = 200, vs = pts.map((p) => p.v), mn = Math.min(0, ...vs), mx = Math.max(1, ...vs);
    const sx = (i) => (pts.length < 2 ? W / 2 : (i / (pts.length - 1)) * W), sy = (v) => H - ((v - mn) / (mx - mn || 1)) * (H - 20) - 10;
    const ns = 'http://www.w3.org/2000/svg'; const mk = (t, a) => { const e = document.createElementNS(ns, t); Object.entries(a).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
    const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true', class: 'tg-svg' });
    const dd = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)} ${sy(p.v).toFixed(1)}`).join(' '); const z = sy(0);
    const c = neg ? 'var(--tg-mal)' : 'var(--tg-sky)';
    svg.append(mk('line', { x1: 0, x2: W, y1: z, y2: z, stroke: 'var(--tg-linea)', 'stroke-width': 1.5, 'vector-effect': 'non-scaling-stroke' }),
      mk('path', { d: `${dd} L${W} ${z} L0 ${z}Z`, fill: c, opacity: '.14' }),
      mk('path', { d: dd, fill: 'none', stroke: c, 'stroke-width': 3, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }));
    pts.forEach((p, i) => { const k = mk('circle', { cx: sx(i), cy: sy(p.v), r: 5, fill: p.v < 0 ? 'var(--tg-mal)' : c, 'vector-effect': 'non-scaling-stroke' }); const t = document.createElementNS(ns, 'title'); t.textContent = `${p.l}: ${M(p.v)}`; k.append(t); svg.append(k); });
    const w = el('div'); const sw = el('div', 'tg-svgw'); sw.append(svg); const xl = el('div', 'tg-xl'); pts.forEach((p) => xl.append(el('span', null, p.s))); w.append(sw, xl); return w;
  };
  const stat = (items) => { const d = el('div', 'tg-stat'); items.forEach(([k, v, cls]) => { const x = el('div'); x.append(el('small', null, k), el('b', cls || null, v)); d.append(x); }); return d; };
  const medidor = (u, a, c) => { const m = el('div', 'tg-meter'); const i = el('i'); i.style.width = `${Math.min(100, a ? (u / a) * 100 : (u ? 100 : 0))}%`; i.style.background = a && u > a ? 'var(--tg-mal)' : c; m.append(i); return m; };
  const NIVEL = { rojo: ['rojo', 'Crítico'], amarillo: ['amarillo', 'Atención'], verde: ['verde', 'En orden'] };

  /* ================= Dashboard · Posición financiera ================= */
  const pendientes = (dd) => {
    const out = []; const t = TG(); const edita = ERP.puedeEditar('prestamos');
    t.prestamosU().filter(PMO.VIVO).forEach((p) => {
      const m = PMO.metricas(p, hoy()); const nm = `${banco(p.banco)} · ${M(PMO.enPesos(p.capital, p))}${p.estacion ? ` · ${p.estacion}` : ''}`;
      if (!m.completo) out.push({ k: 'rojo', t: `Completar condiciones · ${nm}`, s: 'Faltan datos para armar el cronograma (tasa, cuotas o primer vencimiento).', b: edita ? ['Completar', () => ERP.editar('prestamos', p)] : ['Ver', () => ERP.verPrestamo(p.id)] });
      else if (m.vencidas) out.push({ k: 'rojo', t: `${m.vencidas} cuota${m.vencidas > 1 ? 's' : ''} vencida${m.vencidas > 1 ? 's' : ''} · ${nm}`, s: '¿Se pagaron? Registrá el pago o actualizá lo que se debe.', b: ['Revisar', () => ERP.verPrestamo(p.id)] });
      if (p.fecha_estimada) out.push({ k: 'amarillo', t: `Confirmar día de vencimiento · ${nm}`, s: 'El día de las cuotas está estimado.', b: ['Revisar', () => ERP.verPrestamo(p.id)] });
    });
    t.lineasU().filter((l) => l.estado !== 'Anulado' && l.dato && l.dato !== 'Real').forEach((l) => out.push({ k: 'amarillo', t: `Confirmar ${PMO.TIPOS_LINEA[l.tipo] ? PMO.TIPOS_LINEA[l.tipo].toLowerCase() : 'línea'} · ${banco(l.banco)}`, s: `Dato ${String(l.dato).toLowerCase()}${l.estacion ? ` · ${l.estacion}` : ''}`, b: ERP.puedeEditar('lineas_credito') ? ['Confirmar', () => ERP.editar('lineas_credito', l)] : ['Ver', () => ir('teso-acu')] }));
    if (!cuentas().length) out.push({ k: 'amarillo', t: 'Cargar los saldos de las cuentas bancarias', s: 'Con su saldo, para saber cuánto dinero propio hay.', b: ['Cargar', () => ir('caja-bancos')] });
    if (dd.fuente === 'planilla') out.push({ k: 'amarillo', t: 'Cargar el legajo de préstamos y acuerdos', s: 'Hoy la deuda sale de la planilla Situación.', b: ['Ver', () => ir('teso-prest')] });
    return out.sort((a, b) => (a.k === 'rojo' ? 0 : 1) - (b.k === 'rojo' ? 0 : 1));
  };
  const alertas = (dd, pos, fl) => {
    const out = []; const h = hoy();
    const atr = agendaU().filter((r) => !r.hecho && r.sentido === 'sale' && r.fecha < h);
    if (atr.length) out.push({ k: 'rojo', t: `${atr.length} vencimiento${atr.length > 1 ? 's' : ''} atrasado${atr.length > 1 ? 's' : ''} sin registrar`, s: `Por ${plata(atr.reduce((a, r) => a + r.importe, 0))}`, go: () => ir('teso-cal') });
    dd.L.filter((l) => l.tipo !== 'PMO' && l.estado !== 'Anulado' && l.estado !== 'Baja').forEach((l) => {
      const e = TG().estadoLinea(l); if (e.nivel === 'verde') return;
      out.push({ k: e.nivel, t: `${l.tipo === 'ACC' ? 'Acuerdo' : 'Valores negociados'} ${banco(l.banco)}${l.estacion ? ` · ${l.estacion}` : ''}: ${e.texto.toLowerCase()}`, s: Number.isFinite(e.uso) ? `Usa el ${pc(e.uso)} de lo autorizado` : 'Sin calificación cargada', go: () => ir('teso-acu') });
    });
    dd.L.filter((l) => l.vencimiento && l.estado !== 'Anulado' && l.vencimiento >= h && l.vencimiento <= mas(h, 30)).forEach((l) => out.push({ k: 'amarillo', t: `Vence ${l.tipo === 'ACC' ? 'el acuerdo' : l.tipo === 'VN' ? 'la línea de valores' : 'la calificación'} con ${banco(l.banco)}`, s: `El ${ff(l.vencimiento)}: hay que renovarlo`, go: () => ir('teso-acu') }));
    const rech = filas('cheques_todos').filter((r) => ERP.enUnidad(r) && r.estado === 'Rechazado');
    if (rech.length) out.push({ k: 'rojo', t: `${rech.length} cheque${rech.length > 1 ? 's' : ''} rechazado${rech.length > 1 ? 's' : ''}`, s: plata(rech.reduce((a, r) => a + N(r.importe), 0)), go: () => ir('fin-chcal') });
    const neg = fl.find((r) => r.saldo_final < 0);
    if (neg) out.push({ k: 'rojo', t: 'El saldo proyectado queda negativo', s: `Desde el período del ${ff(neg.periodo.length === 7 ? `${neg.periodo}-01` : neg.periodo)}`, go: () => { ERP.abrir(null, 'teso-flujo', true); } });
    if (pos && pos.disponibilidad_neta < 0) out.push({ k: 'amarillo', t: 'Disponibilidad neta negativa', s: plata(pos.disponibilidad_neta), go: () => ERP.abrir(null, 'teso-pos', true) });
    return out.sort((a, b) => (a.k === 'rojo' ? 0 : 1) - (b.k === 'rojo' ? 0 : 1));
  };
  const listaAvisos = (xs, accion) => {
    const ul = el('ul', 'tg-alerts');
    xs.forEach((x) => {
      const li = el('li', `tg-al ${x.k}`);
      const txt = el('div'); txt.append(el('b', null, x.t), el('small', null, x.s));
      li.append(pill(x.k, accion ? (x.k === 'rojo' ? 'Urgente' : 'Falta') : NIVEL[x.k][1]), txt);
      if (x.b) li.append(boton(x.b[0], x.b[1], 'gs-btn tg-sm'));
      else if (x.go) { li.classList.add('tg-ck'); li.tabIndex = 0; li.setAttribute('role', 'button'); li.onclick = x.go; li.onkeydown = (e) => { if (e.key === 'Enter') x.go(); }; li.append(el('span', 'tg-chev', '›')); }
      ul.append(li);
    });
    return ul;
  };
  dash.draw('tg_dash', (raiz) => {
    if (!listo('posicion', 'agenda_fin', 'deuda_bancos', 'flujo')) { raiz.replaceChildren(vacio('Cargando…')); return; }
    const dd = deuda(); const pos = filas('posicion')[0] || {}; const h = hoy();
    const ag = agendaU().filter((r) => !r.hecho && r.sentido === 'sale');
    const egr = (dias) => ag.filter((r) => r.fecha <= mas(h, dias)).reduce((a, r) => a + r.importe, 0);
    const fl = filas('flujo'); const g = dash.params().flujo_g || 'semana';
    const fl12 = g === 'semana' ? fl.slice(0, 12) : fl;
    const ing = fl12.reduce((a, r) => a + r.ing_proy + r.ing_real, 0), egrF = fl12.reduce((a, r) => a + r.egr_proy + r.egr_real, 0);
    const per = g === 'semana' ? '12 sem.' : g === 'mes' ? `${fl.length} meses` : `${fl.length} días`;
    const usoT = dd.calif ? (dd.deuda / dd.calif) * 100 : 0;

    /* héroe */
    const hero = el('section', 'tg-hero');
    const izq = el('div', 'tg-hero-i');
    izq.append(el('span', 'tg-lbl', 'Deuda bancaria total (préstamos + acuerdos usados + valores negociados)'), el('div', 'tg-big', plata(dd.deuda)));
    const sub = el('div', 'tg-hsub'); sub.innerHTML = ''; sub.append(document.createTextNode('Usa el '), el('b', null, pc(usoT)), document.createTextNode(` de ${M(dd.calif)} calificados · capacidad libre ${M(dd.accL + dd.vnL + dd.pmL)}`)); izq.append(sub);
    const base = Math.max(dd.calif, dd.deuda) || 1;
    const bar = el('div', 'tg-posb'); [[dd.pmU, COLOR.pmo], [dd.accU, COLOR.acc], [dd.vnU, COLOR.vn], [Math.max(0, dd.calif - dd.deuda), 'rgba(255,255,255,.14)']].forEach(([v, c]) => { const i = el('i'); i.style.width = `${(v / base) * 100}%`; i.style.background = c; bar.append(i); });
    const lg = leyenda([[`Préstamos ${M(dd.pmU)}`, COLOR.pmo], [`Acuerdos ${M(dd.accU)}`, COLOR.acc], [`Valores neg. ${M(dd.vnU)}`, COLOR.vn], [`Disponible ${M(Math.max(0, dd.calif - dd.deuda))}`, 'rgba(255,255,255,.3)']]);
    izq.append(bar, lg);
    if (dd.fuente === 'planilla') izq.append(el('p', 'tg-hnota', 'Fuente: planilla Situación (el legajo de préstamos y líneas todavía está vacío).'));
    const hk = el('div', 'tg-hk');
    const mini = (k, v, e, go, mal) => { const b = el('button', 'tg-hkb'); b.type = 'button'; b.onclick = go; b.append(el('small', null, k), el('b', mal ? 'tg-mal' : null, v), el('em', null, e)); return b; };
    hk.append(
      mini('Dinero propio disponible', pos.bancos_n || pos.efectivo_n ? M(N(pos.efectivo) + N(pos.bancos)) : 'Sin saldos', `Caja ${M(pos.efectivo)} · Bancos ${M(pos.bancos)}`, () => ir('teso-bancos')),
      mini('Crédito no utilizado', M(dd.accL + dd.vnL), `ACC ${M(dd.accL)} · VN ${M(dd.vnL)} (no es dinero propio)`, () => ir('teso-acu')),
      mini('Vencen próximos 30 días', M(egr(30)), `7 días ${M(egr(7))} · 15 días ${M(egr(15))}`, () => ir('teso-cal')),
      mini(`Flujo neto proyectado ${per}`, M(ing - egrF), `Ingresos ${M(ing)} · Egresos ${M(egrF)}`, () => ERP.abrir(null, 'teso-flujo', true), ing - egrF < 0),
    );
    hero.append(izq, hk);

    /* tres categorías */
    const cats = el('div', 'tg-cats');
    const nPmo = dd.P.filter(PMO.VIVO); const cuotas = nPmo.reduce((a, p) => a + N(PMO.metricas(p, h).pendientes), 0);
    [['PRÉSTAMOS', COLOR.pmo, dd.pmU, dd.pmA, `${nPmo.length} préstamo${nPmo.length === 1 ? '' : 's'} · ${cuotas} cuota${cuotas === 1 ? '' : 's'} por pagar`, 'teso-prest'],
      ['ACUERDOS', COLOR.acc, dd.accU, dd.accA, `Disponible ${M(dd.accL)}`, 'teso-acu'],
      ['VALORES NEGOCIADOS', COLOR.vn, dd.vnU, dd.vnA, `Disponible ${M(dd.vnL)}`, 'teso-vn']].forEach(([n, c, u, a, em, go]) => {
      const b = el('button', 'tg-cat'); b.type = 'button'; b.style.setProperty('--c', c); b.onclick = () => ir(go);
      const ico = el('span', 'tg-ico'); const x = el('span', 'tg-catx');
      x.append(el('span', 'tg-nm', n), el('b', null, M(u)), el('em', null, a ? `usa el ${pc((u / a) * 100)} de ${M(a)}` : 'sin calificación'), el('em', null, em), medidor(u, a, c));
      b.append(ico, x); cats.append(b);
    });

    /* para completar */
    const pe = pendientes(dd);
    const bloques = [hero, cats];
    if (pe.length) {
      const c = card(`Para completar · ${pe.length} pendiente${pe.length > 1 ? 's' : ''}`, 'Datos que faltan o están estimados.', listaAvisos(pe.slice(0, 8), true));
      c.classList.add('tg-warn');
      if (pe.length > 8) { const det = el('details'); det.append(el('summary', null, `Ver ${pe.length - 8} más`), listaAvisos(pe.slice(8), true)); c.append(det); }
      bloques.push(c);
    }

    /* endeudamiento por banco + alertas */
    const bItems = dd.bancos.map((b) => ({ l: b.banco, logo: true, go: () => abrirBanco(banco(b.banco)), seg: [{ v: N(b.saldo_prestamos), c: COLOR.pmo }, { v: N(b.saldo_acc), c: COLOR.acc }, { v: N(b.saldo_vn), c: COLOR.vn }], cap: N(b.calificacion) + N(b.calificacion_prestamos), small: N(b.calificacion) + N(b.calificacion_prestamos) ? `${pc(((N(b.saldo_prestamos) + N(b.saldo_lineas)) / (N(b.calificacion) + N(b.calificacion_prestamos))) * 100)} de ${M(N(b.calificacion) + N(b.calificacion_prestamos))}` : 'sin calificación', tip: `${b.banco} — Préstamos ${M(b.saldo_prestamos)} · ACC ${M(b.saldo_acc)} · VN ${M(b.saldo_vn)}`, go: () => { ERP.bancoSel = b.banco; ir('teso-bancos'); ['sel_bancos', 'tb_banco_ops', 'dbk', 'banco_tit'].forEach((x) => dash.draw(x)); setTimeout(() => document.querySelectorAll('#banco-ficha').forEach((x) => x.scrollIntoView({ behavior: 'smooth', block: 'start' })), 120); } }))
      .filter((x) => x.seg.some((s) => s.v) || x.cap);
    const al = alertas(dd, pos, fl);
    const g21 = el('div', 'tg-g21');
    g21.append(card('Endeudamiento por banco', 'La marca vertical es la calificación otorgada. Tocá un banco para ver su detalle.', bItems.length ? hbars(bItems) : vacio('Sin deuda registrada.'), leyenda([['Préstamos', COLOR.pmo], ['ACC', COLOR.acc], ['VN', COLOR.vn]])),
      card('Alertas', `${al.length} para revisar`, al.length ? listaAvisos(al.slice(0, 8)) : vacio('Todo en orden.')));
    bloques.push(g21);

    /* vencimientos mensuales y proyección */
    const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const mm = []; { const [y, m] = h.split('-').map(Number); for (let i = 0; i < 12; i++) { const d = new Date(Date.UTC(y, m - 1 + i, 1)); const k = d.toISOString().slice(0, 7); mm.push({ k, l: `${TG().ag.MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`, s: MES[d.getUTCMonth()], cap: 0, int: 0, otr: 0 }); } }
    const enMes = (f) => mm.find((y) => f.startsWith(y.k)) || (f < h ? mm[0] : null);
    nPmo.forEach((p) => PMO.metricas(p, h).filas.forEach((f) => { if (f.estado === 'Pagada') return; const m = enMes(f.fecha); if (!m) return; const debe = Math.max(0, f.pagar - N(f.pagado)); const ii = Math.min(debe, N(f.interes)); m.int += PMO.enPesos(ii, p); m.cap += PMO.enPesos(debe - ii, p); }));
    ag.filter((r) => r.tipo !== 'prestamo').forEach((r) => { const m = enMes(r.fecha); if (m) m.otr += r.importe; });
    const proy = fl.map((r) => ({ l: r.periodo, s: g === 'mes' ? MES[Number(r.periodo.slice(5, 7)) - 1] : `${r.periodo.slice(8, 10)}/${r.periodo.slice(5, 7)}`, v: r.saldo_final }));
    const minimo = fl.reduce((a, r) => (a == null || r.saldo_final < a.saldo_final ? r : a), null);
    const cuerpoP = [proy.length ? linea(proy, minimo && minimo.saldo_final < 0) : vacio('Sin datos para proyectar.')];
    if (minimo && minimo.saldo_final < 0) cuerpoP.push(el('p', 'sp-note tg-mal', `Necesidad de financiamiento estimada: ${plata(-minimo.saldo_final)} (período del ${ff(minimo.periodo.length === 7 ? `${minimo.periodo}-01` : minimo.periodo)}).`));
    const g2 = el('div', 'tg-g2');
    g2.append(card('Vencimientos mensuales', 'Próximos 12 meses · capital, interés y otros compromisos', columnas(mm, [{ k: 'cap', l: 'Capital', c: COLOR.pmo }, { k: 'int', l: 'Interés', c: COLOR.int }, { k: 'otr', l: 'Cheques y pagos', c: COLOR.otr }]), leyenda([['Capital', COLOR.pmo], ['Interés', COLOR.int], ['Cheques y pagos', COLOR.otr]])),
      card('Proyección de saldo', `${g === 'semana' ? '13 semanas' : g === 'mes' ? '12 meses' : '30 días'} · parte de la caja y los bancos de hoy`, cuerpoP));
    bloques.push(g2);

    /* deuda por estación */
    const est = {};
    const o = (e) => (est[e] ??= { pm: 0, acc: 0, vn: 0, cap: 0 });
    nPmo.forEach((p) => { o(p.estacion || 'Sin estación').pm += PMO.metricas(p, h).saldo_pesos; });
    dd.L.filter((l) => l.estado !== 'Anulado' && l.estado !== 'Baja').forEach((l) => { const x = o(l.estacion || 'Sin estación'); x.cap += PMO.enPesos(l.autorizado, l); if (l.tipo === 'ACC') x.acc += TG().usoDe(l, TG().legajo().prestamos); if (l.tipo === 'VN') x.vn += TG().usoDe(l, TG().legajo().prestamos); });
    const su = Object.entries(est).map(([e, x]) => ({ l: e, seg: [{ v: x.pm, c: COLOR.pmo }, { v: x.acc, c: COLOR.acc }, { v: x.vn, c: COLOR.vn }], cap: x.cap, tip: `${e}: Préstamos ${M(x.pm)} · ACC ${M(x.acc)} · VN ${M(x.vn)}` })).sort((a, b) => b.seg.reduce((s, q) => s + q.v, 0) - a.seg.reduce((s, q) => s + q.v, 0));
    bloques.push(card('Deuda por estación', 'Consolidación sin duplicados', su.length ? hbars(su) : vacio(dd.fuente === 'planilla' ? 'La planilla Situación no separa la deuda por estación.' : 'Sin deuda registrada.')));

    /* próximos vencimientos (15 días) */
    const prox = agendaU().filter((r) => !r.hecho && r.fecha <= mas(h, 15) && r.importe).slice(0, 12);
    const NOMBRE = { cheque: 'Cheque', prestamo: 'Cuota de préstamo', plan: 'Plan de pago', venc: 'Vencimiento' };
    let tabla;
    if (prox.length) {
      tabla = el('div', 'sp-tw'); const t = el('table', 'sp-table gs-left'); const th = el('thead'); const tr0 = el('tr');
      ['Fecha', 'Obligación', 'Estación', 'Importe', 'Estado', ''].forEach((x, i) => tr0.append(i === 3 ? num(el('th', null, x)) : el('th', null, x))); th.append(tr0);
      const tb = el('tbody');
      prox.forEach((r) => { const tr = el('tr'); const ob = el('td'); ob.append(el('b', null, NOMBRE[r.tipo] || r.tipo), el('span', 'tg-s', r.titulo)); const st = el('td'); st.append(pill(r.c, r.t)); const ac = el('td'); ac.append(boton(r.sentido === 'entra' ? 'Registrar cobro' : 'Registrar pago', () => TG().ag.ir(r), 'gs-act tg-sm')); tr.append(el('td', null, ff(r.fecha)), ob, el('td', null, r.estacion || r.empresa || ''), num(el('td', r.sentido === 'entra' ? 'tg-ok' : null, `${r.sentido === 'entra' ? '+ ' : ''}${plata(r.importe)}`)), st, ac); tb.append(tr); });
      t.append(th, tb); tabla.append(t);
    } else tabla = vacio('Nada que pagar o cobrar en los próximos 15 días.');
    bloques.push(card('Próximos vencimientos', 'Lo que hay que pagar o cobrar en los próximos 15 días (incluye lo atrasado)', tabla, boton('Ver calendario', () => ir('teso-cal'))));
    raiz.replaceChildren(...bloques);
  });

  /* ================= Bancos: directorio de tarjetas y vista unificada de cada banco ================= */
  /* Catálogo inicial (Argentina). «k» es el nombre normalizado (ERP_BANCO), el mismo con que se agrupan los registros;
     «form» es como se escribe en los formularios al cargar desde la vista del banco. */
  const CATALOGO = [
    { k: 'Nación', nombre: 'Banco de la Nación Argentina', sigla: 'BNA', form: 'Banco Nación' },
    { k: 'Provincia', nombre: 'Banco de la Provincia de Buenos Aires', sigla: 'BAPRO', form: 'Banco Provincia' },
    { k: 'Galicia', nombre: 'Banco Galicia', form: 'Banco Galicia' },
    { k: 'Santander', nombre: 'Banco Santander Argentina', form: 'Banco Santander' },
    { k: 'BBVA (Francés)', nombre: 'Banco BBVA Argentina', form: 'Banco BBVA' },
    { k: 'Macro', nombre: 'Banco Macro', form: 'Banco Macro' },
    { k: 'Santa Fe', nombre: 'Banco de Santa Fe', form: 'Banco Santa Fe' },
    { k: 'Mercado Pago', nombre: 'Mercado Pago', sigla: 'Billetera', form: 'Mercado Pago' },
  ];
  const SIN = '(sin banco)';
  /* registro de bancos (Tesorería › Bancos › Registro): ocultar un banco es cambiar su estado a «Oculto»; nada se borra */
  const registro = () => filas('bancos').filter((r) => r.nombre && r.estado !== 'Anulado');
  const ultimoReg = (k) => registro().filter((r) => banco(r.nombre) === k).sort((a, b) => String(b.modificado || b.creado || '').localeCompare(String(a.modificado || a.creado || '')))[0];
  const oculto = (k) => { const r = ultimoReg(k); return !!r && r.estado === 'Oculto'; };
  const chequesU = () => { const E = window.SP_EMP_CH[dash.params().emp || 'grupo']; return filas('cheques_todos').filter((r) => !E || E.includes(r.empresa)); };
  const chqPend = (r) => r.direccion !== 'Recibido' && ['Planificado', 'Emitido', 'Entregado'].includes(r.estado);
  /* todos los bancos conocidos: catálogo, registro y los que aparecen en préstamos, líneas, cuentas y cheques emitidos */
  const universo = () => {
    const m = new Map();
    const pon = (k, nombre, form, cat) => { if (!k || k === SIN || k === 'Total') return; if (!m.has(k)) m.set(k, { k, nombre: nombre || k, form: form || nombre || k, cat: !!cat }); };
    CATALOGO.forEach((c) => { m.set(c.k, { ...c, cat: true }); });
    registro().forEach((r) => pon(banco(r.nombre), r.nombre, r.nombre));
    const dd = deuda();
    dd.P.forEach((p) => pon(p.banco, p.banco, p.banco)); dd.L.forEach((l) => pon(l.banco, l.banco, l.banco));
    dd.bancos.forEach((b) => pon(banco(b.banco), b.banco, b.banco));
    cuentas().forEach((c) => pon(banco(c.banco), c.banco, c.banco));
    chequesU().filter((r) => r.direccion !== 'Recibido' && r.banco).forEach((r) => pon(banco(r.banco), r.banco, r.banco));
    return m;
  };
  /* números de cada banco, con los mismos cálculos de los bloques (deuda por banco, último saldo de cada cuenta) */
  const metricas = () => {
    const dd = deuda(); const cs = cuentas(); const ch = chequesU().filter(chqPend); const o = {};
    const x = (k) => (o[k] ??= { deuda: 0, calif: 0, saldo: 0, nCtas: 0, nPrest: 0, nLin: 0, nChq: 0 });
    dd.bancos.forEach((b) => { const r = x(banco(b.banco)); r.deuda += N(b.saldo_prestamos) + N(b.saldo_lineas); r.calif += N(b.calificacion) + N(b.calificacion_prestamos); });
    dd.P.filter(PMO.VIVO).forEach((p) => { x(p.banco).nPrest += 1; });
    dd.L.filter((l) => l.estado !== 'Anulado' && l.estado !== 'Baja').forEach((l) => { x(l.banco).nLin += 1; });
    cs.forEach((c) => { const r = x(banco(c.banco)); r.nCtas += 1; r.saldo += N(c.saldo_disponible); });
    ch.forEach((c) => { x(banco(c.banco)).nChq += 1; });
    Object.values(o).forEach((r) => { r.ops = r.nPrest + r.nLin + r.nCtas + r.nChq; });
    return o;
  };
  const SVG = 'http://www.w3.org/2000/svg';
  const icoBancos = (t) => { const s = document.createElementNS(SVG, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', t); s.setAttribute('height', t); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'tb-ico'); const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', 'M3 9.5 12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18'); s.append(p); return s; };
  const logo = (b, t) => { const w = el('span', 'tb-logo'); const l = window.ERP_BLOGO(b.form || b.nombre || b.k, t); if (l) w.append(l); return w; };
  const opsTexto = (r) => { if (!r || !r.ops) return 'Sin operaciones vigentes'; const p = []; if (r.nPrest) p.push(`${r.nPrest} préstamo${r.nPrest > 1 ? 's' : ''}`); if (r.nLin) p.push(`${r.nLin} línea${r.nLin > 1 ? 's' : ''}`); if (r.nChq) p.push(`${r.nChq} cheque${r.nChq > 1 ? 's' : ''}`); if (r.nCtas) p.push(`${r.nCtas} cuenta${r.nCtas > 1 ? 's' : ''}`); return p.join(' · '); };

  /* ---------- navegación: directorio ↔ vista de un banco (parámetro tb_bk: vacío, '*' = todos, o la clave del banco) ---------- */
  const vista = () => {
    const v = dash.params().tb_bk;
    document.querySelectorAll('#tb-dir').forEach((x) => { x.hidden = !!v; });
    document.querySelectorAll('#tb-det').forEach((x) => { x.hidden = !v; });
    if ((ERP.bancoSel || '') !== bkSel()) { ERP.bancoSel = bkSel(); ['tb_banco_ops', 'dbk'].forEach((d) => dash.draw(d)); }
  };
  const abrirBanco = (k) => {
    dash.setParams(k ? { tb_bk: k, chq_banco: null } : { tb_bk: '*' });
    if (!ERP.nav || ERP.nav.sub !== 'teso-bancos') ERP.abrir(null, 'teso-bancos', false);
    vista();
    try { history.pushState(null, '', `#banco/${encodeURIComponent(k || 'todos')}`); } catch { /* sin historial */ }
    window.scrollTo({ top: 0 });
  };
  const irDirectorio = () => { dash.setParams({ tb_bk: null }); vista(); dash.setLink('teso-bancos'); window.scrollTo({ top: 0 }); };
  ERP.abrirBanco = abrirBanco;
  // las secciones que se unieron a Bancos (préstamos, acuerdos, valores negociados, cheques) abren la vista de todos los bancos
  const UNIDAS = ['teso-prest', 'teso-acu', 'teso-vn', 'fin-chcal', 'fin-deudas'];
  ERP.alAbrir = (sub, parte, link) => {
    if (sub !== 'teso-bancos') return;
    // desde otra sección se abre la vista de todos los bancos; estando ya en la vista de un banco, se queda en ese banco
    if (parte && UNIDAS.includes(parte)) { if (!dash.params().tb_bk || !ERP.nav || ERP.nav.sub !== 'teso-bancos') dash.setParams({ tb_bk: '*' }); } else if (link && !parte) dash.setParams({ tb_bk: null });
    vista();
  };
  dash.draw('tb_vista', vista);

  /* ---------- directorio: una tarjeta por banco ---------- */
  dash.draw('tb_grid', (raiz) => {
    if (!listo('prestamos', 'lineas_credito', 'cuentas_banco')) { raiz.replaceChildren(vacio('Cargando…')); return; }
    const U = universo(); const mt = metricas(); const edita = ERP.puedeEditar('bancos');
    const lista = [...U.values()].filter((b) => !oculto(b.k));
    const nOcultos = U.size - lista.length;
    lista.sort((a, b) => ((mt[b.k] || {}).deuda || 0) - ((mt[a.k] || {}).deuda || 0) || ((mt[b.k] || {}).ops || 0) - ((mt[a.k] || {}).ops || 0) || (a.cat === b.cat ? 0 : a.cat ? -1 : 1) || a.nombre.localeCompare(b.nombre, 'es'));
    const item = (contenido, cls, fn, etiqueta) => { const li = el('div', 'tb-li'); li.setAttribute('role', 'listitem'); const b = el('button', `tb-card${cls ? ` ${cls}` : ''}`); b.type = 'button'; b.setAttribute('aria-label', etiqueta); b.onclick = fn; b.append(...contenido); li.append(b); return li; };
    const kp = (pares) => { const d = el('span', 'tb-kp'); pares.forEach(([k, v, c]) => { const x = el('span'); x.append(el('small', null, k), el('b', c || null, v)); d.append(x); }); return d; };
    const tot = Object.entries(mt).filter(([k]) => U.has(k)).reduce((t, [, r]) => { t.deuda += r.deuda; t.saldo += r.saldo; if (r.ops) t.n += 1; return t; }, { deuda: 0, saldo: 0, n: 0 });
    const todos = el('span', 'tb-logo tb-logo-todos'); todos.append(icoBancos(26));
    const cards = [item([todos, (() => { const n = el('span', 'tb-nom'); n.append(el('b', null, 'Todos los bancos'), el('small', null, 'Vista consolidada')); return n; })(), kp([['Deuda', M(tot.deuda)], ['En cuentas', M(tot.saldo)]]), el('span', 'tb-pie', `${tot.n} banco${tot.n === 1 ? '' : 's'} con operaciones`)], 'tb-todos', () => abrirBanco(''), 'Ver todos los bancos juntos')];
    lista.forEach((b) => {
      const r = mt[b.k];
      const n = el('span', 'tb-nom'); n.append(el('b', null, b.nombre)); if (b.sigla) n.append(el('small', null, b.sigla));
      cards.push(item([logo(b, 44), n, kp([['Deuda', r && r.deuda ? M(r.deuda) : '—'], ['En cuentas', r && r.nCtas ? M(r.saldo) : '—']]), el('span', `tb-pie${r && r.ops ? '' : ' tb-sinop'}`, opsTexto(r))], r && r.ops ? '' : 'tb-vacia', () => abrirBanco(b.k), `Abrir ${b.nombre}`));
    });
    if (nOcultos) cards.push(item([el('span', 'tb-ocu-n', String(nOcultos)), (() => { const s = el('span', 'tb-nom'); s.append(el('b', null, `banco${nOcultos > 1 ? 's' : ''} oculto${nOcultos > 1 ? 's' : ''}`), el('small', null, edita ? 'Tocá para volver a mostrarlos' : 'Los oculta quien administra Tesorería')); return s; })()], 'tb-ocultos', edita ? () => gestion(true) : () => {}, `${nOcultos} bancos ocultos`));
    raiz.replaceChildren(...cards);
  });

  /* ---------- gestionar: ocultar o volver a mostrar ---------- */
  const gestion = (abrir) => {
    document.querySelectorAll('#tb-gestion').forEach((x) => { x.hidden = !abrir; if (abrir) x.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    document.querySelectorAll('#tb-gestionar').forEach((b) => b.setAttribute('aria-expanded', String(!!abrir)));
  };
  document.querySelectorAll('#tb-gestionar').forEach((b) => b.addEventListener('click', () => gestion(document.querySelector('#tb-gestion').hidden)));
  document.querySelectorAll('#tb-gestion-cerrar').forEach((b) => b.addEventListener('click', () => gestion(false)));
  const cambiar = async (b, estado, btn) => {
    btn.disabled = true;
    try {
      const fila = ultimoReg(b.k);
      if (fila) { if (fila.estado !== estado) await ERP.cambiarEstado('bancos', fila, estado); } else {
        const db = await ERP.db(); const ahora = new Date().toISOString();
        const id = `${(window.ERP_PREF && window.ERP_PREF.bancos) || 'BAN'}-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
        await db.collection(window.ERP_PATHS.bancos).doc(id).set({ nombre: b.form, observaciones: '', estado, creado: ahora, creado_por: ERP.uid || '', modificado: ahora, modificado_por: ERP.uid || '' });
        await ERP.log(db, 'bancos', id, 'Alta', `nombre: ${b.form}; estado: ${estado}`);
      }
    } catch (e) { btn.disabled = false; window.alert(`No se pudo guardar el cambio: ${(e && e.message) || e}`); }
  };
  dash.draw('tb_gestion', (raiz) => {
    const U = universo(); const mt = metricas(); const edita = ERP.puedeEditar('bancos');
    const ul = el('ul', 'tb-gl');
    [...U.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).forEach((b) => {
      const oc = oculto(b.k); const r = mt[b.k];
      const li = el('li', oc ? 'tb-gl-oc' : null); const n = el('span', 'tb-gln'); n.append(logo(b, 28)); const t = el('span'); t.append(el('b', null, b.nombre), el('small', null, `${oc ? 'Oculto · ' : ''}${opsTexto(r)}`)); n.append(t);
      li.append(n);
      if (edita) { const bt = boton(oc ? 'Mostrar' : 'Ocultar', (ev) => cambiar(b, oc ? 'Activa' : 'Oculto', ev.currentTarget), oc ? 'gs-btn tg-sm' : 'gs-act tg-sm'); bt.setAttribute('aria-label', `${oc ? 'Mostrar' : 'Ocultar'} ${b.nombre}`); if (!oc && r && r.ops) bt.title = 'Sus registros no se borran: solo deja de verse en la grilla'; li.append(bt); }
      ul.append(li);
    });
    raiz.replaceChildren(ul);
  });

  /* ---------- vista del banco: cabecera con sus números ---------- */
  dash.draw('tb_cab', (raiz) => {
    if (!dash.params().tb_bk) { raiz.replaceChildren(); return; }
    const k = bkSel(); const b = k ? (universo().get(k) || { k, nombre: k, form: k }) : null;
    const dd = deuda(true); const cs = cuentas().filter((c) => enBk(c.banco)); const ch = chequesU().filter((r) => chqPend(r) && enBk(r.banco));
    const h = hoy(); const prox = filas('agenda_fin').filter((r) => (r.tipo === 'prestamo' || r.tipo === 'cheque') && !r.hecho && r.fecha >= h && r.importe && (!k || r.banco === k) && TG().ag.deUnidad(r))[0];
    const vivos = dd.P.filter(PMO.VIVO); const leas = vivos.filter((p) => /leasing/i.test(p.tipo || ''));
    const top = el('div', 'tb-top'); top.append(boton('← Volver a Bancos', irDirectorio, 'gs-act tb-volver'));
    const id = el('div', 'tb-id');
    if (b) id.append(logo(b, 56)); else { const t = el('span', 'tb-logo tb-logo-todos'); t.append(icoBancos(32)); id.append(t); }
    const tx = el('div'); tx.append(el('h2', 'tb-h', b ? b.nombre : 'Todos los bancos'), el('p', 'tg-sub', `${b && b.sigla ? `${b.sigla} · ` : ''}${unidad()} · al ${ff(h)} · importes en pesos`)); id.append(tx);
    const k1 = stat([
      ['Deuda total', M(dd.deuda)],
      ['Préstamos y leasing', M(dd.pmU), null], ['Acuerdos usados', `${M(dd.accU)}${dd.accA ? ` de ${M(dd.accA)}` : ''}`, dd.accU > dd.accA ? 'tg-mal' : null],
      ['Valores negociados', `${M(dd.vnU)}${dd.vnA ? ` de ${M(dd.vnA)}` : ''}`], ['Saldo en cuentas', cs.length ? M(cs.reduce((a, c) => a + N(c.saldo_disponible), 0)) : '—', 'tg-ok'],
      ['Cheques a debitar', ch.length ? M(ch.reduce((a, r) => a + N(r.importe), 0)) : '—'], ['Próximo vencimiento', prox ? `${ff(prox.fecha)} · ${M(prox.importe)}` : '—'],
    ]);
    k1.classList.add('tb-kpis');
    const nota = el('p', 'sp-note', `${vivos.length} préstamo${vivos.length === 1 ? '' : 's'} vigente${vivos.length === 1 ? '' : 's'}${leas.length ? ` (${leas.length} leasing)` : ''} · deuda = préstamos y leasing + acuerdos y valores negociados usados${dd.fuente === 'planilla' ? ' · según la planilla Situación, porque el legajo está vacío' : ''}.`);
    raiz.replaceChildren(top, id, k1, nota);
  });

  /* ---------- vista del banco: próximos vencimientos (cuotas y cheques) ---------- */
  dash.draw('tb_venc', (raiz) => {
    if (!dash.params().tb_bk) { raiz.replaceChildren(); return; }
    if (!listo('agenda_fin')) { raiz.replaceChildren(vacio('Cargando…')); return; }
    const a = TG().ag; const h = hoy(); const lim = mas(h, 60); const k = bkSel();
    const xs = filas('agenda_fin').filter((r) => (r.tipo === 'prestamo' || r.tipo === 'cheque') && !r.hecho && r.fecha <= lim && (!k || r.banco === k) && a.deUnidad(r));
    if (!xs.length) { raiz.replaceChildren(vacio('Sin cuotas ni cheques por vencer en los próximos 60 días.')); return; }
    const NOMBRE = { cheque: 'Cheque', prestamo: 'Cuota' };
    const ul = el('ul', 'tg-dl');
    xs.slice(0, 15).forEach((r) => {
      const li = el('li', `tg-di ${r.tipo === 'cheque' ? 'chq' : 'pmo'}`); const t = el('div'); t.append(el('small', null, `${ff(r.fecha)} · ${NOMBRE[r.tipo] || r.tipo}`), el('b', null, r.titulo)); if (r.detalle) t.append(el('span', 'tg-s', r.detalle));
      const der = el('div', 'tg-dr'); if (r.importe) der.append(el('b', r.sentido === 'entra' ? 'tg-ok' : null, `${r.sentido === 'entra' ? '+ ' : ''}${plata(r.importe)}`)); der.append(pill(r.c, r.t), boton('Ver', () => a.ir(r), 'gs-act tg-sm'));
      li.append(t, der); ul.append(li);
    });
    const out = [ul]; if (xs.length > 15) out.push(el('p', 'sp-note', `Y ${xs.length - 15} más en el calendario.`));
    raiz.replaceChildren(...out);
  });
  document.querySelectorAll('#tb-ver-cal').forEach((b) => b.addEventListener('click', () => { dash.setParams({ ag_tipos: 'prestamo,cheque' }); ir('teso-cal'); TG().ag.redibujar(); }));
  /* al cargar desde la vista de un banco, el formulario ya trae ese banco */
  const ponerBanco = (f) => {
    const k = bkSel(); if (!k) return;
    const x = f.elements.namedItem('banco'); if (!x) return;
    const b = universo().get(k); x.value = (b && b.form) || k;
    x.dispatchEvent(new Event('input', { bubbles: true }));
  };
  document.querySelectorAll('#btn-nuevo-cheque').forEach((b) => b.addEventListener('click', () => setTimeout(() => document.querySelectorAll('#form-cheque').forEach(ponerBanco), 120)));

  /* deja el formulario listo para una carga nueva: sale del modo edición (como «Cancelar») y lo despliega */
  const nuevo = (f) => {
    const c = f.querySelector('.gs-btn-cancel'); if (c && f.classList.contains('gs-form-edit')) c.click();
    f.reset(); f.querySelectorAll('input[name="_rid"]').forEach((i) => { i.value = ''; });
    const det = f.closest('details:not([open])'); if (det) det.open = true;
  };
  const actualizarSaldo = (c) => {
    ir('caja-bancos');
    setTimeout(() => document.querySelectorAll('#form-bco').forEach((f) => {
      nuevo(f);
      const pon = (n, v) => { const x = f.elements.namedItem(n); if (x && v != null && v !== '') x.value = v; };
      ['banco', 'cuenta', 'cbu', 'titular', 'estacion', 'moneda'].forEach((k) => pon(k, c[k])); pon('fecha_actualizacion', hoy());
      f.dispatchEvent(new CustomEvent('gs-cargado'));
      f.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const s = f.elements.namedItem('saldo_disponible'); if (s) setTimeout(() => s.focus(), 300);
    }), 80);
  };
  dash.draw('tg_cuentas', (tb) => {
    const h = hoy(); const edita = ERP.puedeEditar('cuentas_banco');
    const cs = cuentas().filter((c) => enBk(c.banco)).sort((a, b) => banco(a.banco).localeCompare(banco(b.banco), 'es') || String(a.cuenta || '').localeCompare(String(b.cuenta || '')));
    const caja = bkSel() ? [] : filas('caja_saldos').filter((r) => ERP.enUnidad(r));
    if (!cs.length && !caja.length) return window.spVacia(tb, 7, bkSel() ? 'Este banco no tiene cuentas con saldo cargado. Agregala con «+ Nueva cuenta».' : 'Todavía no hay saldos cargados. Cargá cada cuenta con su saldo en Caja › Saldos bancarios.');
    const estado = (f) => { if (!f) return ['gris', 'SIN FECHA']; const d = PMO.dias(f, h); return d <= 7 ? ['verde', 'AL DÍA'] : d <= 30 ? ['amarillo', `HACE ${d} DÍAS`] : ['rojo', 'DESACTUALIZADO']; };
    const trs = cs.map((c) => {
      const tr = el('tr'); tr.dataset.key = encodeURIComponent(c.id || '');
      const cta = el('td'); cta.append(bnom(c.banco, 20), el('span', 'tg-s', [c.cuenta, c.titular].filter(Boolean).join(' · ')));
      const sal = num(el('td')); sal.append(el('b', null, plata(c.saldo_disponible))); if (N(c.saldo_contable) && N(c.saldo_contable) !== N(c.saldo_disponible)) sal.append(el('span', 'tg-s', `contable ${plata(c.saldo_contable)}`));
      const [ec, et] = estado(c.fecha_actualizacion); const st = el('td'); st.append(pill(ec, et));
      const ac = el('td', 'gs-acciones'); if (edita) ac.append(boton('Actualizar saldo', () => actualizarSaldo(c), 'gs-act tg-sm'));
      tr.append(cta, el('td', null, c.estacion || ''), el('td', null, c.moneda || 'ARS'), sal, el('td', null, ff(c.fecha_actualizacion)), st, ac);
      return tr;
    });
    const trc = caja.map((r) => {
      const tr = el('tr'); const cta = el('td'); cta.append(el('b', null, 'Caja (efectivo)'), el('span', 'tg-s', `${r.n || 0} movimientos`));
      const sal = num(el('td')); sal.append(el('b', r.saldo < 0 ? 'tg-mal' : null, plata(r.saldo)));
      const [ec, et] = estado(r.ultimo); const st = el('td'); st.append(pill(ec, et));
      const ac = el('td', 'gs-acciones'); ac.append(boton('Ver caja', () => ir('teso-caja'), 'gs-act tg-sm'));
      tr.append(cta, el('td', null, r.estacion), el('td', null, 'ARS'), sal, el('td', null, ff(r.ultimo)), st, ac);
      return tr;
    });
    tb.replaceChildren(...trs, ...trc);
  });

  /* ================= Acuerdos y calificaciones ================= */
  const AC = { tipo: '', banco: '' };
  dash.draw('tg_acuerdos', (raiz) => {
    if (!listo('lineas_credito', 'prestamos')) { raiz.replaceChildren(vacio('Cargando…')); return; }
    const t = TG(); const dd = deuda(true); const todos = t.legajo().prestamos;
    if (dd.fuente === 'planilla') { raiz.replaceChildren(card('Todavía no hay acuerdos cargados', 'Cargá cada acuerdo, línea de valores negociados y calificación para préstamos con «+ Nuevo acuerdo». Mientras tanto, la deuda sale de la planilla Situación (ver Bancos y cuentas).', [])); return; }
    const vivas = t.lineasU().filter((l) => l.estado !== 'Anulado' && l.estado !== 'Baja' && enBk(l.banco));
    const k = stat([['Acuerdos ACC autorizados', M(dd.accA)], ['ACC utilizado', M(dd.accU), dd.accU > dd.accA ? 'tg-mal' : null], ['ACC disponible', M(dd.accL)], ['VN calificado', M(dd.vnA)], ['VN utilizado', M(dd.vnU)], ['Calificación préstamos libre', M(dd.pmL)]]);
    const medidas = vivas.filter((l) => l.tipo !== 'PMO').map((l) => ({ l, u: t.usoDe(l, todos), a: PMO.enPesos(l.autorizado, l), e: t.estadoLinea(l) })).sort((x, y) => (y.a ? y.u / y.a : 9) - (x.a ? x.u / x.a : 9));
    const grid = el('div', 'tg-g2 tg-meters');
    medidas.forEach((x) => {
      const d = el('div', 'tg-mt'); const top = el('div', 'tg-mtt'); const n = el('span'); n.append(bnom(x.l.banco, 18), document.createTextNode(` · ${x.l.tipo === 'ACC' ? 'Acuerdo' : 'Valores neg.'}${x.l.estacion ? ` · ${x.l.estacion}` : ''}`));
      top.append(n, pill(NIVEL[x.e.nivel][0], x.e.texto.toUpperCase()));
      d.append(top, medidor(x.u, x.a, x.e.nivel === 'rojo' ? 'var(--tg-mal)' : x.e.nivel === 'amarillo' ? 'var(--tg-warn)' : 'var(--tg-ok)'), el('span', 'sp-note', `${M(x.u)} de ${M(x.a)} · disponible ${M(x.a - x.u)}`));
      grid.append(d);
    });
    const c1 = card('Utilización de acuerdos y líneas de descuento', 'Disponible = autorizado − utilizado.', medidas.length ? grid : vacio('No hay acuerdos ni líneas de valores cargados.'));
    /* todas las líneas */
    const tabs = el('div', 'tg-tabs'); [['', 'Todas'], ['ACC', 'Acuerdos ACC'], ['VN', 'Valores negociados'], ['PMO', 'Calificación préstamos']].forEach(([kk, tx]) => { const b = boton(tx, () => { AC.tipo = kk; dash.draw('tg_acuerdos'); }, ''); b.setAttribute('aria-pressed', AC.tipo === kk ? 'true' : 'false'); tabs.append(b); });
    const sel = el('select', 'dash-select'); sel.setAttribute('aria-label', 'Banco'); sel.append(new Option('Todos los bancos', ''));
    [...new Set(vivas.map((l) => banco(l.banco)))].sort((a, b) => a.localeCompare(b, 'es')).forEach((b) => sel.append(new Option(b, b))); sel.value = AC.banco; sel.onchange = () => { AC.banco = sel.value; dash.draw('tg_acuerdos'); };
    const tools = el('div', 'tg-tools'); if (bkSel()) tools.append(tabs); else tools.append(tabs, sel);
    const ls = vivas.filter((l) => (!AC.tipo || l.tipo === AC.tipo) && (bkSel() || !AC.banco || banco(l.banco) === AC.banco)).sort((a, b) => ({ ACC: 0, VN: 1, PMO: 2 }[a.tipo] ?? 9) - ({ ACC: 0, VN: 1, PMO: 2 }[b.tipo] ?? 9) || banco(a.banco).localeCompare(banco(b.banco), 'es'));
    const edita = ERP.puedeEditar('lineas_credito');
    const w = el('div', 'sp-tw'); const tb = el('table', 'sp-table gs-left'); const th = el('thead'); const tr0 = el('tr');
    ['Línea', 'Estación', 'Autorizado', 'Utilizado', 'Disponible', 'Uso', 'Vence', 'Estado', ''].forEach((x, i) => tr0.append(i >= 2 && i <= 5 ? num(el('th', null, x)) : el('th', null, x))); th.append(tr0);
    const body = el('tbody'); const tot = { a: 0, u: 0 };
    ls.forEach((l) => {
      const a = PMO.enPesos(l.autorizado, l), u = t.usoDe(l, todos), e = t.estadoLinea(l); tot.a += a; tot.u += u;
      const tr = el('tr'); tr.dataset.key = encodeURIComponent(l.id);
      const ln = el('td'); ln.append(bnom(l.banco, 18), el('span', 'tg-s', PMO.TIPOS_LINEA[l.tipo] || l.tipo));
      const ut = num(el('td')); ut.append(el('b', null, plata(u))); if (l.tipo === 'PMO') ut.append(el('span', 'tg-s', 'desde préstamos'));
      const st = el('td'); st.append(pill(NIVEL[e.nivel][0], e.texto.toUpperCase())); if (l.dato && l.dato !== 'Real') { st.append(document.createTextNode(' ')); st.append(pill('naranja', 'A CONFIRMAR')); }
      const ac = el('td', 'gs-acciones');
      if (edita) { const ed = ERP.botonIcono('editar', 'Editar'); ed.onclick = () => ERP.editar('lineas_credito', l); const an = ERP.botonIcono('anular', 'Anular (queda registrado con el motivo)'); an.classList.add('gs-ico-peligro'); an.onclick = () => t.anular('lineas_credito', l, `${PMO.TIPOS_LINEA[l.tipo] || l.tipo} ${banco(l.banco)}`); ac.append(ed, an); }
      tr.append(ln, el('td', null, l.estacion || ''), num(el('td', null, plata(a))), ut, num(el('td', a - u < 0 ? 'tg-mal' : null, plata(a - u))), num(el('td', null, Number.isFinite(e.uso) ? pc(e.uso) : '—')), el('td', null, ff(l.vencimiento)), st, ac);
      body.append(tr);
    });
    if (ls.length) { const tt = el('tr', 'sp-tot'); tt.append(el('td', null, 'Total'), el('td'), num(el('td', null, plata(tot.a))), num(el('td', null, plata(tot.u))), num(el('td', null, plata(tot.a - tot.u))), num(el('td', null, tot.a ? pc((tot.u / tot.a) * 100) : '')), el('td'), el('td'), el('td')); body.append(tt); }
    else { const tr = el('tr'); const td = el('td', 'gs-vacio', 'No hay líneas con estos filtros.'); td.colSpan = 9; tr.append(td); body.append(tr); }
    tb.append(th, body); w.append(tb);
    const c2 = card('Todas las líneas', '', [w, el('p', 'sp-note', 'El utilizado de «Calificación préstamos» se calcula solo desde los préstamos cargados, para no cargar dos veces la misma deuda.')], tools);
    raiz.replaceChildren(k, c1, c2);
  });

  /* ================= Valores negociados ================= */
  dash.draw('tg_vn', (raiz) => {
    if (!listo('lineas_credito', 'prestamos')) { raiz.replaceChildren(vacio('Cargando…')); return; }
    const t = TG(); const dd = deuda(true); const todos = t.legajo().prestamos;
    const vn = t.lineasU().filter((l) => l.tipo === 'VN' && l.estado !== 'Anulado' && l.estado !== 'Baja' && enBk(l.banco));
    const k = stat([['Calificación VN', M(dd.vnA)], ['Valores vigentes negociados', M(dd.vnU)], ['Disponible para descontar', M(dd.vnL)], ['Líneas de valores', String(vn.length)]]);
    const items = vn.map((l) => { const a = PMO.enPesos(l.autorizado, l), u = t.usoDe(l, todos); return { l: banco(l.banco), logo: true, sub: l.estacion || '', seg: [{ v: u, c: COLOR.vn }], cap: a, small: `de ${M(a)}`, tip: `Utilizado ${M(u)} · disponible ${M(a - u)}`, go: ERP.puedeEditar('lineas_credito') ? () => ERP.editar('lineas_credito', l) : null }; }).sort((a, b) => b.seg[0].v - a.seg[0].v);
    raiz.replaceChildren(k, card('Por banco', 'Monto vigente negociado según el último saldo informado por cada banco', items.length ? hbars(items) : vacio('No hay líneas de valores negociados cargadas. Agregalas con «+ Línea VN».')),
      el('p', 'sp-note', 'El total vigente por banco sale de la línea VN de cada banco. Los cheques que se entregan al banco se registran en Cheques.'));
  });

  /* ================= Cheques ================= */
  dash.draw('tg_cheques', (raiz) => {
    const u = dash.params().emp || 'grupo'; const E = window.SP_EMP_CH[u]; const h = hoy();
    const all = filas('cheques_todos').filter((r) => (!E || E.includes(r.empresa)) && enBk(r.banco));
    const emP = all.filter((r) => r.direccion !== 'Recibido' && ['Emitido', 'Entregado'].includes(r.estado));
    const reC = all.filter((r) => r.direccion === 'Recibido' && ['Pendiente de cobro', 'Depositado', 'En cartera'].includes(r.estado));
    const rech = all.filter((r) => r.estado === 'Rechazado');
    const s = (xs) => xs.reduce((a, r) => a + N(r.importe), 0);
    const v7 = emP.filter((r) => (r.fecha_debito || '') <= mas(h, 7));
    raiz.replaceChildren(stat([['Emitidos a debitar', M(s(emP))], ['Recibidos en cartera', M(s(reC)), 'tg-ok'], ['Vencen próximos 7 días', M(s(v7))], ['Rechazados', String(rech.length), rech.length ? 'tg-mal' : null]]));
    const dir = dash.params().chq_dir || '';
    document.querySelectorAll('[data-tg-dir]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tgDir === dir ? 'true' : 'false'));
  });
  document.querySelectorAll('[data-tg-dir]').forEach((b) => b.addEventListener('click', () => { dash.setParams({ chq_dir: b.dataset.tgDir || null }); dash.draw('tg_cheques'); }));
  document.querySelectorAll('[data-tg-cal]').forEach((b) => b.addEventListener('click', () => { dash.setParams({ ag_tipos: b.dataset.tgCal }); ir('teso-cal'); TG().ag.redibujar(); }));

  /* ================= Calendario ================= */
  const TIPO_C = { prestamo: 'pmo', cheque: 'chq', plan: 'acu', venc: 'ven' };
  dash.draw('tg_calk', (raiz) => {
    if (!listo('agenda_fin')) { raiz.replaceChildren(vacio('Cargando…')); return; }
    const a = TG().ag; const h = hoy(); const mes = a.mes(); const rs = a.filas();
    const suma = (xs) => xs.reduce((s, r) => s + r.importe, 0);
    const venc = rs.filter((r) => !r.hecho && r.fecha < h && r.importe), hoyR = rs.filter((r) => !r.hecho && r.fecha === h), p7 = rs.filter((r) => !r.hecho && r.fecha > h && r.fecha <= mas(h, 7));
    const pag = rs.filter((r) => r.hecho && r.fecha.startsWith(h.slice(0, 7)));
    const est = el('div', 'tg-est');
    [['rojo', 'Vencidas sin registrar', venc], ['amarillo', 'Vencen hoy', hoyR], ['azul', 'Próximos 7 días', p7], ['verde', 'Pagadas este mes', pag]].forEach(([c, t, xs]) => {
      const b = el('div', `tg-estc ${c}`); b.append(el('small', null, t), el('b', null, M(suma(xs))), el('em', null, `${xs.length} ${xs.length === 1 ? 'movimiento' : 'movimientos'}`)); est.append(b);
    });
    const dm = rs.filter((r) => r.fecha.startsWith(mes));
    const k = stat([['Egresos del mes', M(suma(dm.filter((r) => r.sentido === 'sale')))], ['Ingresos del mes', M(suma(dm.filter((r) => r.sentido === 'entra'))), 'tg-ok'], ['Pendiente del mes', M(suma(dm.filter((r) => !r.hecho && r.sentido === 'sale')))], ['Eventos', String(dm.length)]]);
    raiz.replaceChildren(est, k);
  });
  const burbuja = (xs, h) => {
    const pend = xs.filter((r) => !r.hecho);
    if (!pend.length) return 'verde';
    if (pend.some((r) => r.fecha < h)) return 'rojo';
    if (pend.some((r) => PMO.dias(h, r.fecha) <= 7)) return 'amarillo';
    return 'azul';
  };
  const elegir = (iso) => { const a = TG().ag; a.setDia(a.dia() === iso ? '' : iso); ['tg_cal', 'tg_caldia', 'ag_lista', 'ag_lista_tit'].forEach((x) => dash.draw(x)); };
  dash.draw('tg_cal', (cont) => {
    if (!listo('agenda_fin')) { cont.replaceChildren(vacio('Cargando…')); return; }
    const a = TG().ag; const h = hoy(); const mes = a.mes(); const [y, m] = mes.split('-').map(Number);
    const porDia = {}; a.filas().filter((r) => r.fecha.startsWith(mes)).forEach((r) => (porDia[r.fecha] ??= []).push(r));
    const primero = new Date(Date.UTC(y, m - 1, 1)); const lead = (primero.getUTCDay() + 6) % 7; const dias = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const celdas = [];
    for (let i = 0; i < lead; i++) celdas.push(el('div', 'tg-d tg-dx'));
    for (let d = 1; d <= dias; d++) {
      const iso = `${mes}-${String(d).padStart(2, '0')}`; const xs = porDia[iso] || [];
      const c = el('button', `tg-d${iso === h ? ' tg-hoy' : ''}${iso === a.dia() ? ' tg-sel' : ''}${xs.length ? ' tg-con' : ''}`); c.type = 'button';
      c.setAttribute('aria-label', `${d} de ${a.MESES[m - 1].toLowerCase()}: ${xs.length ? `${xs.length} movimientos` : 'sin movimientos'}`);
      c.onclick = () => elegir(iso);
      const top = el('span', 'tg-dn'); top.append(el('span', null, String(d)));
      const tot = xs.reduce((s, r) => s + (r.sentido === 'entra' ? 0 : r.importe), 0);
      if (xs.length) top.append(el('span', `tg-bub ${burbuja(xs, h)}`, tot ? M(tot) : String(xs.length)));
      c.append(top);
      xs.slice(0, 3).forEach((r) => c.append(el('span', `tg-chip ${TIPO_C[r.tipo] || ''}${r.hecho ? ' hecho' : ''}`, `${r.sentido === 'entra' ? '↓ ' : ''}${r.titulo}`)));
      if (xs.length > 3) c.append(el('span', 'tg-mas3', `+${xs.length - 3} más`));
      celdas.push(c);
    }
    while (celdas.length % 7) celdas.push(el('div', 'tg-d tg-dx'));
    cont.replaceChildren(...celdas);
  });
  dash.draw('tg_caldia', (p) => {
    if (!listo('agenda_fin')) { p.replaceChildren(vacio('Cargando…')); return; }
    const a = TG().ag; const h = hoy(); const mes = a.mes();
    const dia = a.dia() || (h.startsWith(mes) ? h : '');
    const NOMBRE = { cheque: 'Cheque', prestamo: 'Préstamo', plan: 'Plan de pago', venc: 'Vencimiento' };
    if (!dia) { p.replaceChildren(el('h3', null, 'Día'), vacio('Tocá un día del calendario para ver sus movimientos.')); return; }
    const xs = a.filas().filter((r) => r.fecha === dia);
    const [, mm, dd] = dia.split('-');
    const tit = el('h3', null, `${dia === h ? 'Hoy · ' : ''}${Number(dd)} de ${a.MESES[Number(mm) - 1].toLowerCase()}`);
    const sale = xs.filter((r) => r.sentido === 'sale').reduce((s, r) => s + r.importe, 0), entra = xs.filter((r) => r.sentido === 'entra').reduce((s, r) => s + r.importe, 0);
    const res = el('p', 'tg-s', xs.length ? [sale ? `Sale ${plata(sale)}` : '', entra ? `Entra ${plata(entra)}` : ''].filter(Boolean).join(' · ') || `${xs.length} movimientos` : 'Sin movimientos.');
    const ul = el('ul', 'tg-dl');
    xs.forEach((r) => {
      const li = el('li', `tg-di ${TIPO_C[r.tipo] || ''}`); const t = el('div'); t.append(el('small', null, NOMBRE[r.tipo] || r.tipo), el('b', null, r.titulo)); if (r.detalle) t.append(el('span', 'tg-s', r.detalle));
      const der = el('div', 'tg-dr'); if (r.importe) der.append(el('b', r.sentido === 'entra' ? 'tg-ok' : null, `${r.sentido === 'entra' ? '+ ' : ''}${plata(r.importe)}`)); der.append(pill(r.c, r.t), boton('Ver', () => a.ir(r), 'gs-act tg-sm'));
      li.append(t, der); ul.append(li);
    });
    p.replaceChildren(tit, res, ul);
  });

  /* ================= botones de las cabeceras ================= */
  /* «+ Nuevo …»: abre el formulario de la misma sección, vacío y desplegado (los formularios arrancan plegados) */
  document.querySelectorAll('[data-tg-form]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll(`#${b.dataset.tgForm}`).forEach((f) => {
      nuevo(f);
      if (b.dataset.tgTipo) { const t = f.elements.namedItem('tipo'); if (t) t.value = b.dataset.tgTipo; }
      ponerBanco(f);
      f.dispatchEvent(new CustomEvent('gs-cargado'));
      f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }));
  document.querySelectorAll('[data-tg-ir]').forEach((b) => b.addEventListener('click', () => {
    ir(b.dataset.tgIr);
    setTimeout(() => document.querySelectorAll('#form-bco').forEach((f) => { nuevo(f); ponerBanco(f); f.dispatchEvent(new CustomEvent('gs-cargado')); f.scrollIntoView({ behavior: 'smooth', block: 'start' }); }), 80);
  }));
  document.querySelectorAll('[data-tg-print]').forEach((b) => b.addEventListener('click', () => window.print()));
})();
