/**
 * Adaptador `dash`: la misma interfaz que usaba el tablero original
 * (dash.data, dash.calc, dash.draw, dash.params, dash.setParams, dash.onData…),
 * para que el código del ERP corra sin cambios fuera de Claude.
 */
const PARAMS_INICIALES = {
  emp: 'grupo', fecha_desde: '2026-01-01', fecha_hasta: '2026-12-31', desde: '2026-01', hasta: '2026-12',
  dia: '2026-09-22', dia_alv: '2026-10-07', escenario: 'base', hoja: '2026-10-27',
};
const CLAVE_PARAMS = 'sg_params_v1';

export function instalarDash(datos) {
  const calcs = {}, draws = {}, ons = [];
  let params = { ...PARAMS_INICIALES };
  try { Object.assign(params, JSON.parse(localStorage.getItem(CLAVE_PARAMS) || '{}')); } catch { /* sin almacenamiento */ }
  let cache = {}, cacheVer = -1;
  // los filtros en texto, para la clave de la memoria de cálculos: se arma al cambiarlos y no en cada lectura
  let clave = JSON.stringify(params);

  // Perfiles por área: un cálculo que mezcla datos que el perfil no lee da un número incompleto.
  // Se anota qué dibujo visible usó datos incompletos (dash.parciales()) para comprobar que ninguna
  // sección a la vista los muestre. Los tres cálculos de varias áreas se filtran por sección al dibujar.
  const DE_VARIAS_AREAS = new Set(['kpis', 'alertas', 'notificaciones']);
  const pila = []; let actual = null; const parciales = new Map();
  const anotar = (id, falta) => {
    if (!falta || !falta.length) return;
    if (pila.length) { falta.forEach((x) => pila[pila.length - 1].add(x)); return; }
    if (!actual || DE_VARIAS_AREAS.has(id)) return;
    const s = actual.el.closest('[data-subpanel]'), m = actual.el.closest('[data-panel]');
    parciales.set(`${actual.n}|${id}`, { dibujo: actual.n, datos: id, falta: [...falta], seccion: s ? s.dataset.subpanel : m ? m.dataset.panel : '' });
  };

  const data = (id) => {
    const t = datos.leer(id);
    if (t) { if (t.status === 'restringido') anotar(id, [id]); return t; }
    const c = calcs[id];
    if (!c) return { status: 'missing', data: [] };
    if (cacheVer !== datos.version()) { cache = {}; cacheVer = datos.version(); }
    const key = `${id}|${clave}`;
    if (!(key in cache)) {
      const falta = new Set();
      pila.push(falta);
      try {
        let llegando = false; // una entrada que se pide a demanda y todavía no llegó
        const ins = (c.inputs || []).map((i) => { const d = data(i); if (d && d.status === 'loading') llegando = true; return d && d.status === 'ok' ? d.data : []; });
        if (llegando) cache[key] = { status: 'loading', data: [] }; // se recalcula al llegar: no se muestra un resultado armado con datos a medias
        else try { cache[key] = { status: 'ok', data: c.fn(...ins) }; } catch (e) {
          // sin datos de entrada el cálculo no puede dar nada: no es una falla del sistema y la pantalla muestra «—»
          if (ins.every((x) => Array.isArray(x) && x.length)) console.error(`cálculo ${id}:`, e);
          cache[key] = { status: 'error', data: null, error: String(e.message || e) };
        }
      } finally { pila.pop(); }
      if (falta.size) cache[key].restringidos = [...falta];
    }
    anotar(id, cache[key].restringidos);
    return cache[key];
  };

  const dibujar = (n, el) => {
    const f = draws[n];
    if (!f || el.closest('[hidden], [data-sin-permiso]')) return; // lo oculto y lo que no corresponde al perfil no se dibuja
    const antes = actual; actual = { n, el };
    try {
      if (typeof f === 'object' && f.mount) {
        if (!el.__montado) { el.replaceChildren(); el.__montado = f.mount(el) || true; }
        if (f.update) f.update(el, el.__montado);
      } else f(el);
    } catch (e) { console.error(`dibujo ${n}:`, e); } finally { actual = antes; }
  };
  const nombres = new Set(); let todo = false, pedido = false;
  const programar = () => { if (pedido) return; pedido = true; queueMicrotask(() => setTimeout(correrPendientes, 0)); };
  const correrPendientes = () => {
    pedido = false;
    const lista = todo ? Object.keys(draws) : [...nombres];
    const conOn = todo; todo = false; nombres.clear();
    if (conOn) ons.forEach((f) => { try { f(); } catch (e) { console.error('onData:', e); } });
    lista.forEach((n) => document.querySelectorAll(`[data-draw="${CSS.escape(n)}"]`).forEach((el) => dibujar(n, el)));
  };
  const correr = () => { todo = true; programar(); };

  const dash = {
    data,
    calc: (id, o) => { calcs[id] = o; cache = {}; },
    loader: () => {},
    draw: (n, f) => {
      if (f) { draws[n] = f; document.querySelectorAll(`[data-draw="${CSS.escape(n)}"]`).forEach((el) => dibujar(n, el)); return; }
      nombres.add(n); programar();
    },
    onData: (f) => { ons.push(f); try { f(); } catch (e) { console.error('onData:', e); } },
    params: () => ({ ...params }),
    setParams: (p) => {
      params = { ...params, ...p }; clave = JSON.stringify(params);
      try { localStorage.setItem(CLAVE_PARAMS, JSON.stringify(params)); } catch { /* */ }
      correr();
    },
    resetParams: () => { params = { ...PARAMS_INICIALES }; clave = JSON.stringify(params); correr(); },
    setLink: (x) => { try { history.replaceState(null, '', x ? `#${encodeURIComponent(x)}` : location.pathname); } catch { /* */ } },
    refresh: () => correr(),
    colors: ['var(--sp-c0)', 'var(--sp-c1)', 'var(--sp-c2)', 'var(--sp-c3)', 'var(--sp-c4)'],
    correr,
    /** dibujos a la vista que usaron datos que el perfil no lee (tiene que estar vacío) */
    parciales: () => [...parciales.values()],
    limpiarParciales: () => parciales.clear(),
  };
  window.dash = dash;

  datos.alCambiar(correr);
  // al mostrarse una sección oculta, se dibuja
  let t;
  // solo cuando algo realmente se muestra u oculta (no cuando se reescribe el mismo valor)
  new MutationObserver((ms) => {
    if (!ms.some((m) => (m.oldValue !== null) !== m.target.hasAttribute('hidden'))) return;
    clearTimeout(t); t = setTimeout(correr, 0);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true, subtree: true });
  let r; let ancho = window.innerWidth;
  window.addEventListener('resize', () => { if (window.innerWidth === ancho) return; ancho = window.innerWidth; clearTimeout(r); r = setTimeout(correr, 150); });
  return dash;
}
