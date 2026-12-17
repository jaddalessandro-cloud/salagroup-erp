/**
 * Interacción rápida:
 *  - meses del año en la barra de fechas (un toque = ese mes),
 *  - buscador para ir a cualquier sección o acción (Ctrl+K o la lupa de arriba),
 *  - botón «＋ Nuevo» con las cargas más usadas,
 *  - accesos a cada parte en las secciones que reúnen varias,
 *  - los indicadores destellan cuando cambia su valor.
 */
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const NUEVOS = [
  ['Subir un documento (foto o PDF)', null, null, 'M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3', 'subir'],
  ['Gasto', 'fin-egresos', 'egresos', 'M12 3v18M17 8l-5-5-5 5', 'gasto'],
  ['Comprobante emitido a un cliente', 'adm-fac', 'facturas', 'M7 3h10v18l-2-1.5L13 21l-2-1.5L9 21l-2-1.5zM9 8h6M9 12h6', 'emitido'],
  ['Orden de compra', 'compras-oc', 'ordenes_compra', 'M4 5h2l2 10h10l2-7H7M9 19a1 1 0 100 .1M17 19a1 1 0 100 .1', 'orden'],
  ['Pago a proveedor', 'compras-pagos', 'pagos_prov', 'M3 7h18v10H3zM12 9v6M9.5 10.5A2 2 0 0112 9.5h.5a1.5 1.5 0 010 3h-1a1.5 1.5 0 000 3h.5a2 2 0 002.5-1', 'pago'],
  ['Vencimiento', 'adm-venc', 'vencimientos', 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5'],
  ['Proveedor', 'adm-prov', 'proveedores', 'M4 21v-2a4 4 0 014-4h4a4 4 0 014 4v2M10 11a4 4 0 100-8 4 4 0 000 8M19 8v6M16 11h6'],
  ['Cliente', 'adm-cli', 'clientes', 'M4 21v-2a4 4 0 014-4h4a4 4 0 014 4v2M10 11a4 4 0 100-8 4 4 0 000 8'],
];

// altas que el perfil puede hacer: edita ese conjunto de datos y ve la sección donde está el formulario
// (gastos, comprobantes emitidos, órdenes y pagos los guarda el servidor: los carga quien carga Gastos y Compras, aunque no escriba la colección)
const POR_CUADRO = ['gasto', 'emitido', 'orden', 'pago'];
const nuevosPermitidos = () => { const P = window.ERP_PERMISOS; return NUEVOS.filter(([, sub, ds, , modo]) => (modo === 'subir' ? !!window.ERP_SUBIR : !P || ((POR_CUADRO.includes(modo) ? P.editaArea('pagos') : P.edita(ds)) && P.ve(sub)))); };

const ir = (sub) => { const E = window.ERP; if (!E || !E.abrir) return; E.abrir((E.modDe && E.modDe(sub)) || null, sub, true); };
const abrirFormulario = (sub, ds, modo) => {
  if (modo === 'subir') { if (window.ERP_SUBIR) window.ERP_SUBIR(); return; }
  ir(sub);
  // gastos, comprobantes, órdenes y pagos se cargan en su cuadro (fase 5), no en un formulario de la sección
  const cuadro = { gasto: 'cargarGasto', emitido: 'cargarEmitido', orden: 'cargarOrden', pago: 'cargarPago' }[modo];
  if (cuadro) { setTimeout(() => { if (window.ERP[cuadro]) window.ERP[cuadro]({}); }, 160); return; }
  setTimeout(() => {
    const f = document.querySelector(`form.gs-form[data-ds="${ds}"]`); if (!f) return;
    f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const x = [...f.elements].find((e) => e.name && !e.name.startsWith('_') && e.type !== 'hidden' && !e.readOnly && e.offsetParent !== null);
    if (x) setTimeout(() => { if (!document.querySelector('.r-paleta:not([hidden])')) x.focus({ preventScroll: true }); }, 350);
  }, 160);
};

/* ---------- meses en la barra de fechas ---------- */
const montarMeses = () => {
  const fila = document.querySelector('#filtros .gs-row'); if (!fila || fila.querySelector('.r-meses')) return;
  const p0 = window.dash.params();
  let anio = Number((p0.fecha_desde || '2026').slice(0, 4)); if (anio < 2020 || anio > 2035) anio = 2026;
  const caja = el('div', 'r-meses'); caja.setAttribute('role', 'group'); caja.setAttribute('aria-label', 'Meses');
  const ant = el('button', 'r-anio-flecha'); ant.type = 'button'; ant.innerHTML = svg('M15 6l-6 6 6 6'); ant.title = 'Año anterior';
  const lab = el('button', 'r-anio'); lab.type = 'button'; lab.title = 'Todo el año';
  const sig = el('button', 'r-anio-flecha'); sig.type = 'button'; sig.innerHTML = svg('M9 6l6 6-6 6'); sig.title = 'Año siguiente';
  const meses = MESES.map((m, i) => { const b = el('button', 'r-mes', m); b.type = 'button'; b.dataset.m = String(i + 1).padStart(2, '0'); return b; });
  caja.append(ant, lab, sig, ...meses);
  const todo = fila.querySelector('#f-todo');
  (todo || fila.lastChild).after(caja);
  fila.querySelectorAll('#f-2026').forEach((b) => { b.hidden = true; });
  const poner = (d, h) => window.dash.setParams({ fecha_desde: d, fecha_hasta: h, desde: d.slice(0, 7), hasta: h.slice(0, 7) });
  const ultimo = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  meses.forEach((b) => b.addEventListener('click', () => { const m = Number(b.dataset.m); poner(`${anio}-${b.dataset.m}-01`, `${anio}-${b.dataset.m}-${ultimo(anio, m)}`); }));
  lab.addEventListener('click', () => poner(`${anio}-01-01`, `${anio}-12-31`));
  ant.addEventListener('click', () => { anio -= 1; sync(); });
  sig.addEventListener('click', () => { anio += 1; sync(); });
  const sync = () => {
    const p = window.dash.params(); const d = p.fecha_desde || '', h = p.fecha_hasta || '';
    lab.textContent = String(anio);
    lab.classList.toggle('on', d === `${anio}-01-01` && h === `${anio}-12-31`);
    meses.forEach((b) => { const m = Number(b.dataset.m); const on = d === `${anio}-${b.dataset.m}-01` && h === `${anio}-${b.dataset.m}-${ultimo(anio, m)}`; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
      const anioEntero = d === `${anio}-01-01` && h === `${anio}-12-31`;
      const dentro = !anioEntero && d && h && d <= `${anio}-${b.dataset.m}-28` && h >= `${anio}-${b.dataset.m}-01` && !(d <= '2000-01-01');
      b.classList.toggle('dentro', !on && dentro); });
  };
  window.dash.onData(sync); sync();
};

/* ---------- buscador rápido ---------- */
const montarBuscador = () => {
  const capa = el('div', 'r-paleta'); capa.hidden = true; capa.setAttribute('role', 'dialog'); capa.setAttribute('aria-label', 'Buscar');
  const caja = el('div', 'r-paleta-caja');
  const inp = el('input', 'r-paleta-inp'); inp.type = 'search'; inp.placeholder = 'Buscá una sección o una acción (por ejemplo: egresos, nueva factura, turnos)…'; inp.setAttribute('aria-label', 'Buscar');
  const lista = el('ul', 'r-paleta-lista'); lista.setAttribute('role', 'listbox');
  const pie = el('p', 'r-paleta-pie', '↑ ↓ para moverte · Enter para abrir · Esc para cerrar');
  caja.append(inp, lista, pie); capa.appendChild(caja); document.body.appendChild(capa);
  const opciones = () => {
    const out = [];
    nuevosPermitidos().forEach(([t, sub, ds, , foto]) => out.push({ t: `Nuevo: ${t}`, s: 'Cargar', acc: () => abrirFormulario(sub, ds, foto), extra: 'nuevo nueva cargar agregar alta crear registrar' }));
    document.querySelectorAll('.gs-navgrp').forEach((g) => {
      const mod = g.querySelector('.sp-tab span'); const tab = g.querySelector('.sp-tab');
      if (g.hidden || g.hasAttribute('data-sin-permiso')) return;
      const subs = g.querySelectorAll('.gs-subnav-btn[data-go]:not([hidden]):not([data-sin-permiso])');
      if (!subs.length) out.push({ t: mod.textContent, s: 'Ir a', acc: () => tab.click() });
      subs.forEach((b) => out.push({ t: `${mod.textContent} › ${b.textContent}`, s: 'Ir a', acc: () => b.click(), extra: tab.dataset.busca || '' }));
    });
    return out;
  };
  let todas = [], vis = [], sel = 0;
  const pintar = () => {
    const q = norm(inp.value).split(/\s+/).filter(Boolean);
    // primero lo que coincide con el nombre; después lo que coincide por palabras relacionadas
    const puntaje = (o) => { const t = norm(o.t); let p = 0; for (const w of q) { if (t.includes(w)) p += 2; else if (norm(`${o.s} ${o.extra || ''}`).includes(w)) p += 1; else return -1; } return p; };
    vis = todas.map((o, i) => ({ o, p: puntaje(o), i })).filter((x) => x.p >= 0).sort((a, b) => b.p - a.p || a.i - b.i).slice(0, 12).map((x) => x.o);
    sel = Math.min(sel, Math.max(0, vis.length - 1));
    lista.replaceChildren(...(vis.length ? vis.map((o, i) => { const li = el('li', `r-op${i === sel ? ' sel' : ''}`); li.setAttribute('role', 'option'); li.append(el('span', 'r-op-s', o.s), el('span', 'r-op-t', o.t)); li.addEventListener('mousemove', () => { if (sel !== i) { sel = i; pintar(); } }); li.addEventListener('click', () => elegir(i)); return li; }) : [el('li', 'r-op vacio', 'No hay resultados.')]));
    const s = lista.querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
  };
  const abrir = () => { todas = opciones(); inp.value = ''; sel = 0; capa.hidden = false; pintar(); inp.focus(); };
  const cerrar = () => { capa.hidden = true; };
  const elegir = (i) => { const o = vis[i]; if (!o) return; cerrar(); o.acc(); };
  inp.addEventListener('input', () => { sel = 0; pintar(); });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(vis.length - 1, sel + 1); pintar(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); pintar(); }
    else if (e.key === 'Enter') { e.preventDefault(); elegir(sel); }
    else if (e.key === 'Escape') cerrar();
  });
  capa.addEventListener('click', (e) => { if (e.target === capa) cerrar(); });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); capa.hidden ? abrir() : cerrar(); }
    else if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && capa.hidden) { e.preventDefault(); abrir(); }
  });
  return abrir;
};

/* ---------- barra superior: buscar y nuevo ---------- */
const montarBarra = (abrirBuscador, puedeCargar) => {
  const top = document.querySelector('.gs-topbar'); if (!top) return;
  const zona = el('div', 'r-acciones');
  const buscar = el('button', 'r-buscar'); buscar.type = 'button'; buscar.title = 'Buscar o ir a una sección (Ctrl K)'; buscar.setAttribute('aria-label', 'Buscar o ir a una sección');
  buscar.innerHTML = `${svg('M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4')}<span>Buscar</span><kbd>Ctrl K</kbd>`;
  buscar.addEventListener('click', abrirBuscador);
  zona.appendChild(buscar);
  if (puedeCargar) {
    const w = el('div', 'r-nuevo-w');
    const nuevo = el('button', 'gs-btn r-nuevo'); nuevo.type = 'button'; nuevo.innerHTML = `${svg('M12 5v14M5 12h14')}<span>Nueva operación</span>`;
    nuevo.setAttribute('aria-haspopup', 'menu'); nuevo.setAttribute('aria-expanded', 'false');
    const menu = el('div', 'r-nuevo-menu'); menu.hidden = true; menu.setAttribute('role', 'menu');
    nuevosPermitidos().forEach(([t, sub, ds, ico, foto]) => { const b = el('button', 'r-nuevo-op'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.innerHTML = `${svg(ico)}<span></span>`; b.querySelector('span').textContent = t; if (foto === 'subir') b.classList.add('r-nuevo-dest'); b.addEventListener('click', () => { menu.hidden = true; nuevo.setAttribute('aria-expanded', 'false'); abrirFormulario(sub, ds, foto); }); menu.appendChild(b); });
    nuevo.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; nuevo.setAttribute('aria-expanded', String(!menu.hidden)); });
    document.addEventListener('click', () => { if (!menu.hidden) { menu.hidden = true; nuevo.setAttribute('aria-expanded', 'false'); } });
    w.append(nuevo, menu); zona.appendChild(w);
  }
  const campana = top.querySelector('.gs-notif-wrap');
  if (campana) campana.before(zona); else top.appendChild(zona);
};

/* ---------- accesos a cada parte de las secciones unidas ---------- */
const montarPartes = () => {
  // los accesos quedan fijos justo debajo de la barra de fechas
  const barra = document.getElementById('filtros');
  if (barra && window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty('--r-barra', `${barra.offsetHeight + 12}px`)).observe(barra);
  document.querySelectorAll('[data-subpanel]').forEach((sp) => {
    const partes = [...sp.querySelectorAll(':scope > .gs-parte')];
    if (partes.length < 2) return;
    const nav = el('nav', 'r-partes'); nav.setAttribute('aria-label', 'Partes de esta sección');
    partes.forEach((p) => {
      const h = p.querySelector('h2'); if (!h) return;
      const b = el('button', 'r-parte', h.textContent.trim()); b.type = 'button';
      b.addEventListener('click', () => p.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      nav.appendChild(b);
    });
    sp.prepend(nav);
  });
};

/* ---------- destello cuando cambia un indicador ---------- */
const montarDestellos = () => {
  const previo = new WeakMap();
  new MutationObserver((ms) => {
    const vistos = new Set();
    ms.forEach((m) => { const t = (m.target.nodeType === 3 ? m.target.parentElement : m.target); const v = t && t.closest && t.closest('.sp-tile .v, .gs-tile-s .v'); if (v) vistos.add(v); });
    vistos.forEach((v) => {
      const txt = v.textContent; const ant = previo.get(v); previo.set(v, txt);
      if (ant === undefined || ant === txt || ant === '—') return;
      v.classList.remove('r-cambio'); void v.offsetWidth; v.classList.add('r-cambio');
    });
  }).observe(document.getElementById('erp') || document.body, { childList: true, characterData: true, subtree: true });
};

export function montarInteractivo(role) {
  montarMeses();
  const abrir = montarBuscador();
  void role;
  montarBarra(abrir, nuevosPermitidos().length > 0);
  montarPartes();
  montarDestellos();
}
