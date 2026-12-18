/**
 * Inicio: lo del día en una mirada.
 * Cuatro tarjetas (ventas del día, turnos pendientes de cargar, cerrar o revisar, gastos del mes y vencimientos), los cobros y pagos
 * pendientes de las próximas dos semanas y los avisos urgentes. No muestra resultados, márgenes ni deuda
 * con bancos: eso está en GSala Finanzas. Solo lee datos que ya están en el sistema; no guarda nada.
 */
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const filas = (id) => { const d = window.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? d.data : []; };
const num = (v) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const plata = (v) => (window.SP && window.SP.$ ? window.SP.$(v) : `$ ${Math.round(v).toLocaleString('es-AR')}`);
const corto = (v) => { const a = Math.abs(v); const s = a >= 1e6 ? `${(a / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 })} M` : a >= 1e3 ? `${Math.round(a / 1e3).toLocaleString('es-AR')} mil` : Math.round(a).toLocaleString('es-AR'); return `$ ${s}`; };
const iso = (v) => String(v || '').slice(0, 10);
const fecha = (s) => { const [y, m, d] = s.split('-'); return `${d}/${m}`; };
const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const anulado = (r) => /anulad/i.test(r.estado || '');
const PAGADA = ['Pagada', 'Cobrada', 'Pagado', 'Cobrado', 'Saldado'];
const SVG = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICO = {
  ventas: 'M4 19V5M4 19h16M8 15l3-4 3 2 4-6',
  turnos: 'M12 7v5l3 2M12 3a9 9 0 100 18 9 9 0 000-18',
  gastos: 'M3 7h18v10H3zM7 12h.01M17 12h.01M12 10a2 2 0 100 4 2 2 0 000-4',
  venc: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  ok: 'M5 12l4 4 10-10',
  alerta: 'M12 4l9 16H3zM12 10v4M12 17h.01',
};
const MOD_SUB = { Clientes: 'adm-cli', Vencimientos: 'adm-venc', 'Por cobrar': 'fac-pend', 'Por pagar': 'compras-pend', Planes: 'fin-planes', Flota: 'flota-venc', Proveedores: 'adm-prov', 'Órdenes de Trabajo': 'ot-ordenes' };

const ir = (sub) => { const E = window.ERP; if (E && E.abrir) E.abrir((E.modDe && E.modDe(sub)) || null, sub, true); };

/* cada perfil ve en su inicio solo lo de sus áreas (la tabla de permisos es la del servidor) */
const permisos = () => window.ERP_PERMISOS || null;
const veArea = (a) => { const P = permisos(); return !P || P.leeArea(a); };
const veSub = (s) => { const P = permisos(); return !P || P.ve(s); };

/** Cobros y pagos pendientes (facturas y cuentas corrientes) de la unidad elegida. */
const movimientos = () => {
  const en = (r) => !window.ERP.enUnidad || window.ERP.enUnidad(r);
  const m = [];
  if (!veArea('pagos')) return m; // facturas y cuentas corrientes son del área de pagos y cobros
  // los mismos renglones (y el mismo saldo) de Pendientes de cobro y Pendientes de pago
  const datos = { comprobantes: filas('facturas').filter(en), cuentas: filas('cuentas').filter(en) };
  [['Emitida', 'entra', 'fac-pend'], ['Recibida', 'sale', 'compras-pend']].forEach(([lado, dir, sub]) => window.ERP_LIBRO.pendientes(lado, datos, window.SP_HOY()).forEach((p) => {
    const f = iso(p.vence); if (!f) return;
    m.push({ lado: dir, tipo: p.origen === 'comprobante' ? 'factura' : 'cuenta', f, imp: p.saldo, quien: p.tercero || p.texto, sub });
  }));
  return m.filter((x) => x.imp > 0);
};

const estado = (nivel) => {
  if (nivel === 'info') return ''; // un dato (ventas, gastos) no tiene estado: no lleva etiqueta
  const t = { ok: ['Al día', ICO.ok], aviso: ['Atención', ICO.alerta], urgente: ['Urgente', ICO.alerta] }[nivel];
  const s = el('span', `md-est md-${nivel}`); s.innerHTML = SVG(t[1]); s.append(t[0]); return s;
};

const tarjeta = ({ ico, titulo, valor, detalle, nivel, sub, accion, seg }) => {
  const b = el('button', `md-tile md-t-${nivel}`); b.type = 'button';
  const cab = el('div', 'md-tile-cab'); const i = el('span', 'md-ico'); i.innerHTML = SVG(ico);
  cab.append(i, el('span', 'md-tile-tit', titulo), estado(nivel));
  b.append(cab, el('p', 'md-tile-v', valor), el('p', 'md-tile-d', detalle), el('span', 'md-tile-ir', `${accion} →`));
  b.addEventListener('click', () => { if (seg && window.ERP.crmElegir) window.ERP.crmElegir(seg); ir(sub); });
  return b;
};

/** Gráfico de 14 días: barras hacia arriba (entra) y hacia abajo (sale), más una columna «Atrasado». */
const grafico = (movs, hoy) => {
  const cols = [{ k: 'atr', tit: 'Atrasado', d1: '', d2: 'Atr.' }];
  for (let i = 0; i < 14; i++) { const f = window.SP_MAS_DIAS(hoy, i); const dw = new Date(`${f}T12:00:00`).getDay(); cols.push({ k: f, tit: i === 0 ? 'Hoy' : `${DIAS[dw]} ${fecha(f)}`, d1: i === 0 ? 'Hoy' : DIAS[dw], d2: f.slice(8), finde: dw === 0 || dw === 6, hoy: i === 0 }); }
  const fin = window.SP_MAS_DIAS(hoy, 13);
  cols.forEach((c) => { c.entra = 0; c.sale = 0; c.items = []; });
  const porK = Object.fromEntries(cols.map((c) => [c.k, c]));
  movs.forEach((x) => { if (x.f > fin) return; const c = x.f < hoy ? porK.atr : porK[x.f]; if (!c) return; c[x.lado] += x.imp; c.items.push(x); });
  const max = Math.max(1, ...cols.map((c) => Math.max(c.entra, c.sale)));
  const W = 840, H = 240, IZQ = 8, DER = 8, ARR = 14, ABA = 40, mid = ARR + (H - ARR - ABA) / 2, alto = (H - ARR - ABA) / 2 - 4;
  const paso = (W - IZQ - DER) / cols.length, bw = Math.min(22, paso * 0.42);
  const ns = 'http://www.w3.org/2000/svg';
  const s = (tag, at) => { const e = document.createElementNS(ns, tag); Object.entries(at).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'md-svg', role: 'img', 'aria-label': 'Cobros y pagos pendientes de los próximos 14 días' });
  const barra = (x, h, arriba, cls) => {
    if (h <= 0) return null; h = Math.max(h, 3); const r = Math.min(4, h, bw / 2);
    const y0 = arriba ? mid - 1 : mid + 1, y1 = arriba ? y0 - h : y0 + h, sg = arriba ? 1 : -1;
    const d = `M${x},${y0} V${y1 + sg * r} Q${x},${y1} ${x + r},${y1} H${x + bw - r} Q${x + bw},${y1} ${x + bw},${y1 + sg * r} V${y0} Z`;
    return s('path', { d, class: cls });
  };
  cols.forEach((c, i) => {
    const x0 = IZQ + i * paso, cx = x0 + paso / 2;
    if (c.finde) svg.append(s('rect', { x: x0, y: ARR - 6, width: paso, height: H - ARR - ABA + 12, class: 'md-finde', rx: 6 }));
    if (c.hoy) svg.append(s('rect', { x: x0 + 1, y: ARR - 6, width: paso - 2, height: H - ARR - ABA + 12, class: 'md-hoy', rx: 6 }));
    const a = barra(cx - bw / 2, (c.entra / max) * alto, true, 'md-b-entra'); if (a) svg.append(a);
    const b = barra(cx - bw / 2, (c.sale / max) * alto, false, i === 0 ? 'md-b-atr' : 'md-b-sale'); if (b) svg.append(b);
    const t1 = s('text', { x: cx, y: H - 22, class: `md-eje${c.hoy ? ' md-eje-hoy' : ''}`, 'text-anchor': 'middle' }); t1.textContent = c.d1 || 'Atra-'; svg.append(t1);
    const t2 = s('text', { x: cx, y: H - 8, class: `md-eje md-eje-n${c.hoy ? ' md-eje-hoy' : ''}`, 'text-anchor': 'middle' }); t2.textContent = c.d1 ? c.d2 : 'sado'; svg.append(t2);
    if (i === 0) svg.append(s('line', { x1: x0 + paso, x2: x0 + paso, y1: ARR - 4, y2: H - ABA + 4, class: 'md-sep' }));
    const hit = s('rect', { x: x0, y: 0, width: paso, height: H, class: 'md-hit', tabindex: c.items.length ? 0 : -1 });
    const mostrar = () => {
      if (!c.items.length) { window.ERP.ocultarGlobo && window.ERP.ocultarGlobo(); return; }
      const top = [...c.items].sort((p, q) => q.imp - p.imp).slice(0, 4).map((x) => `${x.lado === 'entra' ? '↑' : '↓'} ${corto(x.imp)} ${x.quien}`);
      if (c.items.length > 4) top.push(`y ${c.items.length - 4} más`);
      window.ERP.mostrarGlobo && window.ERP.mostrarGlobo(hit, c.k === 'atr' ? 'Atrasado (venció y sigue pendiente)' : c.tit, { total: `↑ ${corto(c.entra)} · ↓ ${corto(c.sale)}`, lineas: top });
    };
    hit.addEventListener('mouseenter', mostrar); hit.addEventListener('focus', mostrar); hit.addEventListener('click', mostrar);
    hit.addEventListener('mouseleave', () => window.ERP.ocultarGlobo && window.ERP.ocultarGlobo()); hit.addEventListener('blur', () => window.ERP.ocultarGlobo && window.ERP.ocultarGlobo());
    svg.append(hit);
  });
  svg.insertBefore(s('line', { x1: IZQ, x2: W - DER, y1: mid, y2: mid, class: 'md-base' }), svg.firstChild.nextSibling);
  return { svg, cols };
};

export function montarMiDia(role) {
  const dash = document.getElementById('dash'); if (!dash || dash.querySelector('.md')) return;
  const ancla = dash.querySelector('.gs-unidad') || dash.querySelector('.gs-head');
  const box = el('section', 'md'); box.dataset.draw = 'md_dia'; box.setAttribute('aria-label', 'Inicio');
  window.ERP.pendientes = movimientos; // cobros y pagos pendientes de la unidad elegida, tal como los suma Inicio (también para las pruebas)
  ancla.after(box);
  const retiro = dash.querySelector('#aviso-retiro'); if (retiro) box.before(retiro); // el aviso de una dirección retirada va arriba de todo, no al pie del Inicio

  window.dash.draw('md_dia', (box) => {
    const hoy = window.SP_HOY(), en7 = window.SP_MAS_DIAS(hoy, 7);
    const en = (r) => !window.ERP.enUnidad || window.ERP.enUnidad(r);
    const movs = movimientos();

    const cobAtr = movs.filter((x) => x.lado === 'entra' && x.f < hoy);
    const pagAtr = movs.filter((x) => x.lado === 'sale' && x.f < hoy);
    /* ventas del día y turnos sin cargar: salen de la carga por turno (Ventas › Ventas por turno) */
    const TU = window.ERP.turnos || {};
    const leeTurnos = !!(TU.lee && TU.lee());
    /* la pantalla de carga y cierre la ve quien lee también los cierres: Comercial ve las ventas, no los turnos pendientes */
    const veTurnos = leeTurnos && veSub(TU.seccion());
    const vHoy = leeTurnos ? filas('ventas_fisicas').filter(en).filter((r) => iso(r.fecha) === hoy && !anulado(r)) : [];
    const turnosHoy = new Set(vHoy.map((r) => `${r.estacion}|${r.turno || ''}`)).size;
    const pend = veTurnos ? TU.pendientes().filter(en) : [];
    const pendViejo = pend[0];
    /* cierre de turno: los cargados que falta cerrar y los que cerraron «Con diferencia» y nadie revisó */
    const CZ = window.ERP.cierre || null;
    const d0 = new Date(), ahora = `${hoy}T${String(d0.getHours()).padStart(2, '0')}:${String(d0.getMinutes()).padStart(2, '0')}`;
    const sinCerrar = veTurnos && CZ ? CZ.sinCerrar(ahora).filter(en) : [];
    const conDif = veTurnos && CZ ? CZ.sinRevisar() : [];
    const nTurnos = pend.length + sinCerrar.length;
    const detTurnos = [pend.length && `${pend.length} sin cargar`, sinCerrar.length && `${sinCerrar.length} sin cerrar`, conDif.length && `${conDif.length} con diferencia sin revisar`].filter(Boolean).join(' · ');
    /* gastos del mes en curso: los mismos de Gastos › Todos los gastos, sin lo anulado */
    const mes = hoy.slice(0, 7);
    const egr = veSub('fin-egresos') ? filas('egresos_todos').filter(en).filter((r) => iso(r.fecha).slice(0, 7) === mes && !anulado(r)) : [];
    const egrPend = egr.filter((r) => !PAGADA.includes(r.estado));
    // (fase 7) la agenda calculada de Administración › Vencimientos legales: documentos, trámites, contratos, pólizas y habilitaciones
    const venc = (veSub('adm-venc') && window.ERP_OPE ? window.ERP_OPE.agendaLegal({ societaria: filas('societaria'), tramites: filas('tramites'), contratos: filas('contratos'), seguros: filas('seguros'), habilitaciones: filas('habilitaciones') }, hoy) : [])
      .map((x) => ({ fecha: x.fecha, titulo: `${x.tipo}: ${x.que}`, estacion: x.estacion })).filter(en).filter((r) => r.fecha <= en7);
    const vencAtr = venc.filter((r) => iso(r.fecha) < hoy);

    const alertas = filas('alertas').filter((a) => (typeof SP_ALERTA_EN === 'function' ? SP_ALERTA_EN(a) : true)).filter((a) => !MOD_SUB[a.modulo] || veSub(MOD_SUB[a.modulo]));
    const urgentes = alertas.filter((a) => a.nivel === 'alta');
    const n = cobAtr.length + pagAtr.length + vencAtr.length + nTurnos;

    /* encabezado: fecha y una frase que resume el día */
    const hoyD = new Date(`${hoy}T12:00:00`);
    const cab = el('div', 'md-cab');
    const tx = el('div');
    tx.append(el('p', 'md-fecha', hoyD.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })));
    const frase = el('h2', 'md-frase');
    if (n) frase.append('Tenés ', el('b', 'md-rojo', `${n} ${n === 1 ? 'tema atrasado' : 'temas atrasados'}`), ' para resolver');
    else if (urgentes.length) frase.append('Tenés ', el('b', 'md-rojo', `${urgentes.length} ${urgentes.length === 1 ? 'aviso urgente' : 'avisos urgentes'}`), ' para revisar');
    else frase.append(el('b', 'md-verde', 'Todo al día'), ': no hay nada vencido');
    tx.append(frase);
    cab.append(tx);
    /* cuatro tarjetas de acción */
    const tiles = el('div', 'md-tiles');
    const tarjetas = [
      leeTurnos && (veTurnos || veSub('ven-res')) && tarjeta({ ico: ICO.ventas, titulo: 'Ventas del día', valor: corto(vHoy.reduce((t, r) => t + num(r.importe), 0)), nivel: 'info', sub: veTurnos ? TU.seccion() : 'ven-res', accion: veTurnos ? 'Ver ventas por turno' : 'Ver el resumen de ventas',
        detalle: turnosHoy ? `${turnosHoy} ${turnosHoy === 1 ? 'turno cargado' : 'turnos cargados'} hoy` : 'Todavía no se cargó ningún turno de hoy' }),
      veTurnos && tarjeta({ ico: ICO.turnos, titulo: 'Turnos pendientes', valor: String(nTurnos), nivel: nTurnos ? 'urgente' : conDif.length ? 'aviso' : 'ok', sub: TU.seccion(), accion: pend.length ? 'Cargar turnos' : sinCerrar.length ? 'Cerrar turnos' : conDif.length ? 'Revisar diferencias' : 'Ver ventas por turno',
        detalle: sinCerrar.length || conDif.length ? detTurnos : pendViejo ? `El más viejo: ${pendViejo.estacion}, turno ${pendViejo.turno} del ${fecha(pendViejo.fecha)}` : 'Todos los turnos terminados están cargados y cerrados' }),
      veSub('fin-egresos') && tarjeta({ ico: ICO.gastos, titulo: 'Gastos del mes', valor: corto(egr.reduce((t, r) => t + num(r.importe), 0)), nivel: 'info', sub: 'fin-egresos', accion: 'Ver gastos',
        detalle: egr.length ? `${egr.length} ${egr.length === 1 ? 'gasto' : 'gastos'}${egrPend.length ? ` · ${egrPend.length} sin pagar` : ''}` : 'Sin gastos cargados este mes' }),
      veSub('adm-venc') && tarjeta({ ico: ICO.venc, titulo: 'Vencimientos · 7 días', valor: String(venc.length), nivel: vencAtr.length ? 'urgente' : venc.length ? 'aviso' : 'ok', sub: 'adm-venc', accion: 'Ver vencimientos',
        detalle: venc.length ? (vencAtr.length ? `${vencAtr.length} ya ${vencAtr.length === 1 ? 'venció' : 'vencieron'}` : `El próximo: ${venc.sort((a, b) => iso(a.fecha).localeCompare(iso(b.fecha)))[0].titulo || 'vencimiento'}`) : 'Nada vence esta semana' }),
    ];
    tiles.append(...tarjetas.filter(Boolean));

    /* flujo de las próximas dos semanas */
    const { svg, cols } = grafico(movs, hoy);
    const en14 = cols.slice(1).reduce((t, c) => t + c.entra, 0), sa14 = cols.slice(1).reduce((t, c) => t + c.sale, 0);
    const flujo = el('div', 'sp-card md-flujo');
    const fc = el('div', 'md-flujo-cab');
    const ft = el('div'); ft.append(el('h3', null, 'Cobros y pagos pendientes · próximos 14 días'), el('p', 'sp-note', 'Facturas y cuentas corrientes pendientes, por fecha de vencimiento. Tocá un día para ver el detalle.'));
    const res = el('div', 'md-res');
    const cifra = (t, v, cls) => { const d = el('div', `md-cifra ${cls}`); d.append(el('span', null, t), el('b', null, v)); return d; };
    res.append(cifra('↑ A cobrar', corto(en14), 'md-c-entra'), cifra('↓ A pagar', corto(sa14), 'md-c-sale'));
    fc.append(ft, res);
    const ley = el('p', 'md-ley'); ley.innerHTML = '<span class="md-sw md-sw-entra"></span>A cobrar <span class="md-sw md-sw-sale"></span>A pagar <span class="md-sw md-sw-atr"></span>Atrasado';
    const graf = el('div', 'md-graf'); graf.append(svg);
    const det = el('details', 'md-det'); det.append(el('summary', null, 'Ver como tabla'));
    const t = el('table', 'sp-table gs-left'); const th = el('thead'); const trh = el('tr');
    ['Día', 'A cobrar', 'A pagar'].forEach((x, i) => trh.append(el('th', i ? 'gs-num' : null, x))); th.append(trh);
    const tb = el('tbody');
    cols.filter((c) => c.entra || c.sale).forEach((c) => { const tr = el('tr'); tr.append(el('td', null, c.k === 'atr' ? 'Atrasado' : c.tit), el('td', 'gs-num', c.entra ? plata(c.entra) : '—'), el('td', 'gs-num', c.sale ? plata(c.sale) : '—')); tb.append(tr); });
    if (!tb.children.length) { const tr = el('tr'); const td = el('td', 'gs-vacio', 'Sin movimientos pendientes en las próximas dos semanas.'); td.colSpan = 3; tr.append(td); tb.append(tr); }
    t.append(th, tb); det.append(t);
    flujo.append(fc, ley, graf, det);

    /* lo urgente, en una lista corta */
    const lista = el('div', 'sp-card md-lista');
    lista.append(el('h3', null, 'Para resolver primero'));
    const ul = el('ul', 'md-ul');
    const orden = [...urgentes].sort((a, b) => String(a.fecha || '9').localeCompare(String(b.fecha || '9'))).slice(0, 5);
    if (!orden.length) { const li = el('li', 'md-nada'); li.innerHTML = SVG(ICO.ok); li.append('Nada urgente. Buen momento para cargar lo pendiente.'); ul.append(li); }
    orden.forEach((a) => {
      const li = el('li'); const sub = MOD_SUB[a.modulo];
      li.append(el('span', 'md-mod', a.modulo || 'Aviso'), el('span', 'md-txt', a.texto));
      if (sub) { const b = el('button', 'md-ir', 'Ir'); b.type = 'button'; b.addEventListener('click', () => ir(sub)); li.append(b); }
      ul.append(li);
    });
    lista.append(ul);
    if (alertas.length > orden.length) {
      const b = el('button', 'md-todas', 'Ver todos los avisos →'); b.type = 'button';
      b.addEventListener('click', () => ir('adm-notif'));
      lista.append(b);
    }

    const fila = el('div', 'md-fila'); fila.append(...(veArea('pagos') ? [flujo] : []), lista);
    box.replaceChildren(cab, ...(tiles.children.length ? [tiles] : []), fila);
  });
}
