/**
 * «Tu día»: panel de inicio pensado para la tarea diaria.
 * Responde tres preguntas en una mirada: ¿qué tengo que resolver?, ¿cuánta plata entra y sale en las próximas dos semanas?
 * y ¿cómo cargo lo de siempre? Solo lee datos que ya están en el sistema; no guarda nada.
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
  cheque: 'M3 7h18v10H3zM6 13h6M15 11h3',
  cobrar: 'M12 3v18M7 7h7a3 3 0 010 6H9a3 3 0 000 6h8',
  pagar: 'M3 7h18v10H3zM7 12h.01M17 12h.01M12 10a2 2 0 100 4 2 2 0 000-4',
  venc: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  ok: 'M5 12l4 4 10-10',
  alerta: 'M12 4l9 16H3zM12 10v4M12 17h.01',
};
const MOD_SUB = { Vencimientos: 'adm-venc', 'Por cobrar': 'fin-ctas', 'Por pagar': 'fin-ctas', Cheques: 'fin-chcal', Deuda: 'fin-deudas', Rentabilidad: 'fin-resultados', Planes: 'fin-planes', Flota: 'flota-unid' };

const ir = (sub) => { const E = window.ERP; if (E && E.abrir) E.abrir((E.modDe && E.modDe(sub)) || null, sub, true); };
const nuevo = (texto) => {
  const op = [...document.querySelectorAll('.r-nuevo-op')].find((b) => b.textContent.trim() === texto);
  if (op) op.click();
};

/** Movimientos pendientes (lo que entra y lo que sale) de la unidad elegida. */
const movimientos = () => {
  const en = (r) => !window.ERP.enUnidad || window.ERP.enUnidad(r);
  const m = [];
  filas('cheques_todos').filter(en).forEach((r) => {
    const f = iso(r.fecha_debito || r.fecha_pago); if (!f) return;
    if (r.direccion === 'Recibido' && ['Pendiente de cobro', 'Depositado', 'En cartera'].includes(r.estado)) m.push({ lado: 'entra', tipo: 'cheque', f, imp: num(r.importe), quien: r.beneficiario || r.librador || 'Cheque', sub: 'fin-chcal' });
    if (r.direccion !== 'Recibido' && ['Emitido', 'Entregado'].includes(r.estado)) m.push({ lado: 'sale', tipo: 'cheque', f, imp: num(r.importe), quien: r.beneficiario || 'Cheque', sub: 'fin-chcal' });
  });
  filas('facturas').filter(en).filter((r) => !anulado(r) && !PAGADA.includes(r.estado)).forEach((r) => {
    const f = iso(r.vence || r.fecha); if (!f) return;
    m.push({ lado: r.tipo === 'Recibida' ? 'sale' : 'entra', tipo: 'factura', f, imp: num(r.total), quien: r.tercero || 'Factura', sub: 'adm-fac' });
  });
  const repite = window.SP_CTA_REPITE(filas('facturas'));
  filas('cuentas').filter(en).filter((r) => !anulado(r) && !PAGADA.includes(r.estado) && !repite(r)).forEach((r) => {
    const f = iso(r.vencimiento || r.fecha); if (!f) return;
    m.push({ lado: r.tipo === 'Cobrar' ? 'entra' : 'sale', tipo: 'cuenta', f, imp: num(r.monto), quien: r.tercero || 'Cuenta', sub: 'fin-ctas' });
  });
  return m.filter((x) => x.imp > 0);
};

const estado = (nivel) => {
  const t = { ok: ['Al día', ICO.ok], aviso: ['Atención', ICO.alerta], urgente: ['Urgente', ICO.alerta] }[nivel];
  const s = el('span', `md-est md-${nivel}`); s.innerHTML = SVG(t[1]); s.append(t[0]); return s;
};

const tarjeta = ({ ico, titulo, valor, detalle, nivel, sub, accion }) => {
  const b = el('button', `md-tile md-t-${nivel}`); b.type = 'button';
  const cab = el('div', 'md-tile-cab'); const i = el('span', 'md-ico'); i.innerHTML = SVG(ico);
  cab.append(i, el('span', 'md-tile-tit', titulo), estado(nivel));
  b.append(cab, el('p', 'md-tile-v', valor), el('p', 'md-tile-d', detalle), el('span', 'md-tile-ir', `${accion} →`));
  b.addEventListener('click', () => ir(sub));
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
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'md-svg', role: 'img', 'aria-label': 'Entradas y salidas de los próximos 14 días' });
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
      const neto = c.entra - c.sale;
      window.ERP.mostrarGlobo && window.ERP.mostrarGlobo(hit, c.k === 'atr' ? 'Atrasado (venció y sigue pendiente)' : c.tit, { total: `${neto >= 0 ? '+' : '−'} ${corto(neto)}`, lineas: [`Entra ${corto(c.entra)} · Sale ${corto(c.sale)}`, ...top] });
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
  const box = el('section', 'md'); box.dataset.draw = 'md_dia'; box.setAttribute('aria-label', 'Tu día');
  ancla.after(box);
  const puede = role !== 'consulta';

  window.dash.draw('md_dia', (box) => {
    const hoy = window.SP_HOY(), en7 = window.SP_MAS_DIAS(hoy, 7);
    const en = (r) => !window.ERP.enUnidad || window.ERP.enUnidad(r);
    const movs = movimientos();

    const chq = movs.filter((x) => x.tipo === 'cheque' && x.lado === 'sale' && x.f <= en7);
    const chqAtr = chq.filter((x) => x.f < hoy);
    const cobAtr = movs.filter((x) => x.tipo !== 'cheque' && x.lado === 'entra' && x.f < hoy);
    const pag = movs.filter((x) => x.tipo !== 'cheque' && x.lado === 'sale' && x.f <= en7);
    const pagAtr = pag.filter((x) => x.f < hoy);
    const venc = filas('vencimientos').filter(en).filter((r) => r.estado !== 'Cumplido' && !anulado(r) && iso(r.fecha) && iso(r.fecha) <= en7);
    const vencAtr = venc.filter((r) => iso(r.fecha) < hoy);
    const suma = (a) => a.reduce((t, x) => t + x.imp, 0);
    const prox = (a) => { const f = a.map((x) => x.f).filter((f) => f >= hoy).sort()[0]; return f ? (f === hoy ? 'hoy' : `el ${fecha(f)}`) : ''; };
    const quienes = (a) => new Set(a.map((x) => x.quien)).size;

    const alertas = filas('alertas').filter((a) => (typeof SP_ALERTA_EN === 'function' ? SP_ALERTA_EN(a) : true));
    const urgentes = alertas.filter((a) => a.nivel === 'alta');
    const n = chqAtr.length + cobAtr.length + pagAtr.length + vencAtr.length;

    /* encabezado: fecha y una frase que resume el día */
    const hoyD = new Date(`${hoy}T12:00:00`);
    const cab = el('div', 'md-cab');
    const tx = el('div');
    tx.append(el('p', 'md-fecha', hoyD.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })));
    const frase = el('h2', 'md-frase');
    if (n) frase.append('Tenés ', el('b', 'md-rojo', `${n} ${n === 1 ? 'tema atrasado' : 'temas atrasados'}`), ' para resolver');
    else frase.append(el('b', 'md-verde', 'Todo al día'), ': no hay nada vencido');
    tx.append(frase);
    cab.append(tx);
    if (puede && document.querySelector('.r-nuevo-op')) {
      const r = el('div', 'md-rapidos'); r.setAttribute('aria-label', 'Cargar rápido');
      [['Factura', 'Factura', ICO.cobrar], ['Desde foto', 'Factura desde una foto', 'M4 8h3l2-3h6l2 3h3v11H4zM12 16a3 3 0 100-6 3 3 0 000 6'], ['Cheque', 'Cheque', ICO.cheque], ['Pago', 'Pago a proveedor', ICO.pagar], ['Cliente', 'Cliente', 'M4 21v-2a4 4 0 014-4h4a4 4 0 014 4v2M10 11a4 4 0 100-8 4 4 0 000 8']].forEach(([t, op, ico]) => {
        const b = el('button', 'md-rap'); b.type = 'button'; b.title = `Cargar ${op.toLowerCase()}`; b.innerHTML = `${SVG(ico)}<span></span>`; b.querySelector('span').textContent = t;
        b.addEventListener('click', () => nuevo(op)); r.append(b);
      });
      cab.append(r);
    }

    /* cuatro tarjetas de acción */
    const tiles = el('div', 'md-tiles');
    tiles.append(
      tarjeta({ ico: ICO.cheque, titulo: 'Cheques a cubrir · 7 días', valor: corto(suma(chq)), nivel: chqAtr.length ? 'urgente' : chq.length ? 'aviso' : 'ok', sub: 'fin-chcal', accion: 'Ver cheques',
        detalle: chq.length ? `${chq.length} ${chq.length === 1 ? 'cheque' : 'cheques'}${chqAtr.length ? ` · ${chqAtr.length} sin confirmar el débito` : prox(chq) ? ` · el próximo ${prox(chq)}` : ''}` : 'Ningún cheque debita esta semana' }),
      tarjeta({ ico: ICO.cobrar, titulo: 'Cobros atrasados', valor: corto(suma(cobAtr)), nivel: cobAtr.length ? 'urgente' : 'ok', sub: 'adm-cli', accion: 'Ver clientes',
        detalle: cobAtr.length ? `${quienes(cobAtr)} ${quienes(cobAtr) === 1 ? 'cliente' : 'clientes'} con comprobantes vencidos` : 'Nadie debe nada vencido' }),
      tarjeta({ ico: ICO.pagar, titulo: 'Pagos de la semana', valor: corto(suma(pag)), nivel: pagAtr.length ? 'urgente' : pag.length ? 'aviso' : 'ok', sub: 'adm-fac', accion: 'Ver facturas',
        detalle: pag.length ? `${pag.length} ${pag.length === 1 ? 'pago' : 'pagos'}${pagAtr.length ? ` · ${pagAtr.length} ${pagAtr.length === 1 ? 'vencido' : 'vencidos'}` : prox(pag) ? ` · el próximo ${prox(pag)}` : ''}` : 'No hay facturas a pagar esta semana' }),
      tarjeta({ ico: ICO.venc, titulo: 'Vencimientos · 7 días', valor: String(venc.length), nivel: vencAtr.length ? 'urgente' : venc.length ? 'aviso' : 'ok', sub: 'adm-venc', accion: 'Ver vencimientos',
        detalle: venc.length ? (vencAtr.length ? `${vencAtr.length} ya ${vencAtr.length === 1 ? 'venció' : 'vencieron'}` : `El próximo: ${venc.sort((a, b) => iso(a.fecha).localeCompare(iso(b.fecha)))[0].titulo || 'vencimiento'}`) : 'Nada vence esta semana' }),
    );

    /* flujo de las próximas dos semanas */
    const { svg, cols } = grafico(movs, hoy);
    const en14 = cols.slice(1).reduce((t, c) => t + c.entra, 0), sa14 = cols.slice(1).reduce((t, c) => t + c.sale, 0), neto = en14 - sa14;
    const flujo = el('div', 'sp-card md-flujo');
    const fc = el('div', 'md-flujo-cab');
    const ft = el('div'); ft.append(el('h3', null, 'Plata que entra y sale · próximos 14 días'), el('p', 'sp-note', 'Facturas, cuentas corrientes y cheques pendientes, por fecha de vencimiento. Tocá un día para ver el detalle.'));
    const res = el('div', 'md-res');
    const cifra = (t, v, cls) => { const d = el('div', `md-cifra ${cls}`); d.append(el('span', null, t), el('b', null, v)); return d; };
    res.append(cifra('↑ Entra', corto(en14), 'md-c-entra'), cifra('↓ Sale', corto(sa14), 'md-c-sale'), cifra('Diferencia', `${neto >= 0 ? '+' : '−'} ${corto(neto)}`, neto >= 0 ? 'md-c-pos' : 'md-c-neg'));
    fc.append(ft, res);
    const ley = el('p', 'md-ley'); ley.innerHTML = '<span class="md-sw md-sw-entra"></span>Entra <span class="md-sw md-sw-sale"></span>Sale <span class="md-sw md-sw-atr"></span>Atrasado';
    const graf = el('div', 'md-graf'); graf.append(svg);
    const det = el('details', 'md-det'); det.append(el('summary', null, 'Ver como tabla'));
    const t = el('table', 'sp-table gs-left'); const th = el('thead'); const trh = el('tr');
    ['Día', 'Entra', 'Sale', 'Saldo del día'].forEach((x, i) => trh.append(el('th', i ? 'gs-num' : null, x))); th.append(trh);
    const tb = el('tbody');
    cols.filter((c) => c.entra || c.sale).forEach((c) => { const tr = el('tr'); tr.append(el('td', null, c.k === 'atr' ? 'Atrasado' : c.tit), el('td', 'gs-num', c.entra ? plata(c.entra) : '—'), el('td', 'gs-num', c.sale ? plata(c.sale) : '—'), el('td', 'gs-num', plata(c.entra - c.sale))); tb.append(tr); });
    if (!tb.children.length) { const tr = el('tr'); const td = el('td', 'gs-vacio', 'Sin movimientos pendientes en las próximas dos semanas.'); td.colSpan = 4; tr.append(td); tb.append(tr); }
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
      const b = el('button', 'md-todas', `Ver las ${alertas.length} alertas →`); b.type = 'button';
      b.addEventListener('click', () => document.getElementById('alertas')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      lista.append(b);
    }

    const fila = el('div', 'md-fila'); fila.append(flujo, lista);
    box.replaceChildren(cab, tiles, fila);
  });
}
