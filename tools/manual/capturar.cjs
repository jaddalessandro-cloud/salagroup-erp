/**
 * Capturas del manual de usuario: recorre el sistema armado (sitio local + emuladores con los datos de ejemplo)
 * y guarda cada pantalla, formulario y ventana que el manual muestra, con marcas numeradas donde hace falta.
 * Antes: `node tools/manual/sembrar.mjs` y `node tools/manual/cargar.cjs`.
 *
 *   NODE_PATH=$(npm root -g) node tools/manual/capturar.cjs [carpeta de salida] [prefijos a capturar…]
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const VENTANAS = require('./ventanas.cjs');

const SITIO = process.env.SITIO || 'http://127.0.0.1:5000/';
const CLAVE = 'Ejemplo2026manual';
const OUT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', 'docs', 'manual', 'capturas'));
const SOLO = process.argv.slice(3);
const VP = { width: 1400, height: 860 };
const hoy = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
const dia = (n) => { const d = new Date(`${hoy}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fallas = []; const hechas = [];
fs.mkdirSync(OUT, { recursive: true });

/* ---------- funciones que corren dentro de la página ---------- */
const EN_PAGINA = () => {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const vis = (e) => !!e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  window.__mk = {
    hallar(o) {
      if (typeof o === 'string') o = { sel: o };
      let c = [...document.querySelectorAll(o.sel)].filter(vis);
      if (o.txt) c = c.filter((e) => norm(e.textContent).startsWith(norm(o.txt)));
      if (o.tiene) c = c.filter((e) => norm(e.textContent).includes(norm(o.tiene)));
      let e = c[o.i || 0] || null;
      if (e && o.dentro) e = e.querySelector(o.dentro);
      return e;
    },
    caja(objs) {
      let a = null;
      for (const o of [].concat(objs)) {
        const e = this.hallar(o); if (!e) continue;
        const rs = [e.getBoundingClientRect()];
        let sg = e; for (let k = 0; k < (o.sig || 0); k++) { sg = sg && sg.nextElementSibling; if (sg) rs.push(sg.getBoundingClientRect()); }
        for (const r of rs) a = a ? { x1: Math.min(a.x1, r.left), y1: Math.min(a.y1, r.top), x2: Math.max(a.x2, r.right), y2: Math.max(a.y2, r.bottom) } : { x1: r.left, y1: r.top, x2: r.right, y2: r.bottom };
      }
      return a;
    },
    marcar(ms) {
      this.limpiar();
      const host = document.querySelector('dialog.cf-dlg[open]') || [...document.querySelectorAll('dialog[open]')].pop() || document.body;
      const capa = document.createElement('div'); capa.className = 'mk-capa';
      capa.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:Inter,system-ui,sans-serif';
      const faltan = [];
      for (const m of ms) {
        const e = this.hallar(m); if (!e) { faltan.push(m.n); continue; }
        const r = e.getBoundingClientRect(); const g = m.g === undefined ? 4 : m.g;
        const b = document.createElement('div');
        b.style.cssText = `position:absolute;left:${r.left - g}px;top:${r.top - g}px;width:${r.width + 2 * g}px;height:${r.height + 2 * g}px;border:2.5px solid #E6007E;border-radius:9px;box-sizing:border-box;box-shadow:0 0 0 3px rgba(230,0,126,.16)`;
        const n = document.createElement('span'); n.textContent = m.n;
        const pos = { ne: 'top:-12px;right:-12px', nw: 'top:-12px;left:-12px', se: 'bottom:-12px;right:-12px', sw: 'bottom:-12px;left:-12px', e: 'top:calc(50% - 12px);right:-14px', w: 'top:calc(50% - 12px);left:-14px', n: 'top:-13px;left:calc(50% - 12px)', s: 'bottom:-13px;left:calc(50% - 12px)' }[m.pos || 'nw'];
        n.style.cssText = `position:absolute;${pos};width:24px;height:24px;border-radius:50%;background:#E6007E;color:#fff;font:700 13.5px/24px Inter,system-ui,sans-serif;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.35)`;
        b.appendChild(n); capa.appendChild(b);
      }
      host.appendChild(capa);
      return faltan;
    },
    limpiar() { document.querySelectorAll('.mk-capa').forEach((e) => e.remove()); },
    form(id, campos) {
      const form = document.getElementById(id); if (!form) return `no existe ${id}`;
      if (form.classList.contains('gs-plegado')) { const h3 = form.querySelector(':scope > h3'); if (h3) h3.click(); form.classList.remove('gs-plegado'); }
      form.reset(); form.querySelectorAll('input[name="_rid"]').forEach((i) => { i.value = ''; });
      const mal = [];
      for (const [k, v] of Object.entries(campos || {})) {
        if (Array.isArray(v)) { // casillas (estaciones, rubros)
          const cs = [...form.querySelectorAll(`input[type="checkbox"][name="${k}"]`)]; if (!cs.length) { mal.push(k); continue; }
          cs.forEach((c) => { c.checked = v.includes(c.value); c.dispatchEvent(new Event('change', { bubbles: true })); }); continue;
        }
        const x = form.elements[k]; if (!x) { mal.push(k); continue; }
        x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true }));
      }
      form.querySelectorAll('.gs-saved, .gs-unsaved').forEach((m) => { m.hidden = true; });
      return mal.length ? `campos que no existen: ${mal.join(', ')}` : '';
    },
    plegar(id) { const form = document.getElementById(id); if (!form) return; form.reset(); if (!form.classList.contains('gs-plegado')) { const h3 = form.querySelector(':scope > h3'); if (h3) h3.click(); form.classList.add('gs-plegado'); } },
  };
};

(async () => {
  const navegador = await chromium.launch({ args: ['--no-proxy-server', '--lang=es-AR'], env: { ...process.env, LANGUAGE: 'es_AR', LANG: 'es_AR.UTF-8', LC_ALL: 'es_AR.UTF-8' } }); // con el idioma del sistema, los campos de fecha salen día/mes/año
  const errores = [];
  const quiere = (nombre) => !SOLO.length || SOLO.some((s) => nombre.startsWith(s));

  const sesion = async (usuario, { vp = VP, escala = 2, movil = false, entrar = true } = {}) => {
    const ctx = await navegador.newContext({ viewport: vp, deviceScaleFactor: escala, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires', isMobile: movil, hasTouch: movil });
    await ctx.addInitScript(EN_PAGINA);
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(`${usuario}: ${e.message}`));
    p.on('dialog', (d) => d.dismiss().catch(() => {}));
    await p.goto(SITIO); await p.waitForSelector('#ac-login:not([hidden])', { timeout: 60000 });
    if (usuario && entrar) {
      await p.fill('#l-usuario', usuario); await p.fill('#l-clave', CLAVE); await p.click('#l-btn');
      await p.waitForSelector('#erp:not([hidden])', { timeout: 90000 }); await p.waitForTimeout(2200);
    }
    const K = {
      p, ctx,
      async ir(sec, espera = 650) { await p.evaluate((s) => window.ERP.abrir(null, s, true), sec); await p.waitForTimeout(espera); await p.evaluate(() => window.scrollTo(0, 0)); },
      /** El Inicio (ya no es una sección con dirección propia: se abre como módulo). */
      async inicio(espera = 650) { await p.evaluate(() => window.ERP.abrir('dash', null, true)); await p.waitForTimeout(espera); await p.evaluate(() => window.scrollTo(0, 0)); },
      async unidad(emp) { await p.evaluate((e) => window.dash.setParams({ emp: e }), emp); await p.waitForTimeout(500); },
      /** Pantalla tal como se ve (la ventana completa). */
      async pantalla(nombre, { marcas = [], alto, antes } = {}) {
        if (!quiere(nombre)) return;
        try {
          if (alto) await p.setViewportSize({ width: vp.width, height: alto });
          if (antes) await antes();
          // la franja de turnos pendientes solo se muestra en su propia captura
          if (nombre !== '05-aviso') await p.evaluate(() => { if (!document.getElementById('mk-aviso')) { const st = document.createElement('style'); st.id = 'mk-aviso'; st.textContent = '.tu-aviso.on{display:none!important}'; document.head.appendChild(st); } });
          await p.waitForTimeout(250);
          const f = marcas.length ? await p.evaluate((m) => window.__mk.marcar(m), marcas) : [];
          if (f.length) fallas.push(`${nombre}: no se encontró la marca ${f.join(', ')}`);
          await p.screenshot({ path: path.join(OUT, `${nombre}.png`) }); hechas.push(nombre);
        } catch (e) { fallas.push(`${nombre}: ${e.message.split('\n')[0]}`); }
        await p.evaluate(() => { window.__mk.limpiar(); const a = document.getElementById('mk-aviso'); if (a) a.remove(); }).catch(() => {});
        if (alto) await p.setViewportSize(vp);
      },
      /** Recorte de uno o varios elementos, con margen. */
      async recorte(nombre, objetivo, { marcas = [], pad = 14, maxAlto = 1500, maxAncho, arriba = 96, ancho, fijo, limite } = {}) {
        if (!quiere(nombre)) return;
        try {
          // el botón flotante «volver arriba» y la franja fija de turnos pendientes taparían el recorte: se ocultan solo para
          // la foto (la franja se muestra en su propia captura, 05-aviso, que es de pantalla completa)
          await p.evaluate(() => { if (!document.getElementById('mk-css')) { const st = document.createElement('style'); st.id = 'mk-css'; st.textContent = '.r-arriba{display:none!important}'; document.head.appendChild(st); } if (!document.getElementById('mk-aviso')) { const st = document.createElement('style'); st.id = 'mk-aviso'; st.textContent = '.tu-aviso.on{display:none!important}'; document.head.appendChild(st); } });
          if (ancho) { await p.setViewportSize({ width: ancho, height: vp.height }); await p.waitForTimeout(450); }
          const enDialogo = await p.evaluate(() => !!document.querySelector('dialog[open]'));
          const medir = () => p.evaluate((o) => window.__mk.caja(o), objetivo);
          let c = await medir(); if (!c) throw new Error('no se encontró el objetivo');
          if (!enDialogo && !fijo) {
            await p.evaluate(({ y, arriba }) => window.scrollBy(0, y - arriba), { y: c.y1, arriba }); await p.waitForTimeout(200);
            c = await medir();
            const hace = Math.min(c.y2 - c.y1, maxAlto) + arriba + 60;
            if (hace > vp.height) { await p.setViewportSize({ width: ancho || vp.width, height: Math.ceil(hace) }); await p.waitForTimeout(350); await p.evaluate(({ y, arriba }) => window.scrollBy(0, y - arriba), { y: (await medir()).y1, arriba }); await p.waitForTimeout(200); c = await medir(); }
          }
          const f = marcas.length ? await p.evaluate((m) => window.__mk.marcar(m), marcas) : [];
          if (f.length) fallas.push(`${nombre}: no se encontró la marca ${f.join(', ')}`);
          const v = p.viewportSize();
          let x = Math.max(0, c.x1 - pad); const y = Math.max(0, c.y1 - pad);
          let w = Math.min(v.width - x, c.x2 - c.x1 + 2 * pad), h = Math.min(v.height - y, Math.min(c.y2 - c.y1, maxAlto) + 2 * pad);
          if (maxAncho) w = Math.min(w, maxAncho);
          // «limite»: el recorte no se sale, a lo ancho, de ese elemento (una tabla corrida hacia la derecha no arrastra el menú lateral)
          if (limite) { const L = await p.evaluate((o) => window.__mk.caja(o), limite); if (L) { const x2 = Math.min(x + w, L.x2); x = Math.max(x, L.x1); w = x2 - x; } }
          await p.screenshot({ path: path.join(OUT, `${nombre}.png`), clip: { x, y, width: w, height: h } }); hechas.push(nombre);
        } catch (e) { fallas.push(`${nombre}: ${e.message.split('\n')[0]}`); }
        await p.evaluate(() => { window.__mk.limpiar(); const a = document.getElementById('mk-aviso'); if (a) a.remove(); }).catch(() => {});
        { const vv = p.viewportSize(); if (vv.height !== vp.height || vv.width !== vp.width) { await p.setViewportSize(vp); await p.waitForTimeout(250); } }
      },
      async form(id, campos) { const r = await p.evaluate(({ id, campos }) => window.__mk.form(id, campos), { id, campos }); if (r) fallas.push(`${id}: ${r}`); await p.waitForTimeout(300); },
      async plegar(id) { await p.evaluate((i) => window.__mk.plegar(i), id); await p.waitForTimeout(150); },
      async clic(o, espera = 450) { const ok = await p.evaluate((x) => { const e = window.__mk.hallar(x); if (e) e.click(); return !!e; }, o); if (!ok) fallas.push(`clic sin destino: ${JSON.stringify(o)}`); await p.waitForTimeout(espera); return ok; },
      async cerrar() { await ctx.close(); },
    };
    return K;
  };
  const MARCAS_DASH = [{ sel: '.md > *', i: 0, n: 1, pos: 'nw' }, { sel: '.md > *', i: 1, n: 2, pos: 'nw' }, { sel: '.md-fila > *', i: 0, n: 3, pos: 'nw' }, { sel: '.md-fila > *', i: 1, n: 4, pos: 'nw' }];
  const campo = (form, txt, n, pos) => ({ sel: `#${form} label`, txt, n, pos: pos || 'ne', g: 3 });
  const boton = (form, txt, n, pos) => ({ sel: `#${form} button`, txt, n, pos: pos || 'ne' });

  /* ================= 2 · Ingreso ================= */
  {
    const S = await sesion(null);
    await S.recorte('02-ingreso', '#ac-login', { pad: 40, marcas: [{ sel: '#l-usuario', n: 1, pos: 'w' }, { sel: '.ac-pw', n: 2, pos: 'w' }, { sel: '#l-btn', n: 3, pos: 'w' }, { sel: '#ac-login .ac-nota', n: 4, pos: 'w' }] });
    if (quiere('14-clave-mal')) {
      await S.p.fill('#l-usuario', 'laura'); await S.p.fill('#l-clave', 'clave-equivocada'); await S.p.click('#l-btn'); await S.p.waitForSelector('#l-error:not([hidden])', { timeout: 20000 }).catch(() => {});
      await S.recorte('14-clave-mal', '#ac-login', { pad: 40, marcas: [{ sel: '#l-error', n: 1, pos: 'w' }] });
    }
    await S.cerrar();
    if (quiere('02-provisoria')) {
      const T = await sesion('pablo', { entrar: false });
      await T.p.fill('#l-usuario', 'pablo'); await T.p.fill('#l-clave', CLAVE); await T.p.click('#l-btn');
      await T.p.waitForSelector('#ac-clave:not([hidden])', { timeout: 90000 }); await T.p.waitForTimeout(600);
      await T.recorte('02-provisoria', '#ac-clave', { pad: 40, marcas: [{ sel: '#c-actual', n: 1, pos: 'w' }, { sel: '#c-nueva', n: 2, pos: 'w' }, { sel: '#c-otra', n: 3, pos: 'w' }, { sel: '#c-btn', n: 4, pos: 'w' }] });
      await T.cerrar();
    }
  }

  /* ================= 16 · Black Edition (una persona de ejemplo con la habilitación) ================= */
  // Va antes de la sesión del Administrador de ejemplo, que no tiene acceso a Black Edition.
  if (quiere('16-')) {
    const B = await sesion('carla');
    const q = B.p;
    try {
      await B.recorte('16-boton', '.gs-topbar', { pad: 6, fijo: true, marcas: [{ sel: '#btn-black', n: 1, pos: 's' }] });
      await q.click('#btn-black'); await q.waitForSelector('.bk-cartera tbody tr', { timeout: 20000 }); await q.waitForTimeout(700);
      await B.pantalla('16-cartera', { alto: 980, marcas: [{ sel: '.bk-tiles', n: 1, pos: 'nw', g: 2 }, { sel: '.bk-barra', n: 2, pos: 'ne', g: 2 }, { sel: '.bk-cartera th', txt: 'DIFERENCIA', n: 3, pos: 'n' }, { sel: '.bk-agregar', n: 4, pos: 'n' }] });
      const campo = (t) => q.locator('dialog.bk-dlg label').filter({ hasText: t }).locator('input, select, textarea').first();
      const rot = (t, n, pos = 'ne') => ({ sel: 'dialog.bk-dlg label', txt: t, n, pos, g: 3 });
      await q.locator('.bk-cartera tbody tr', { hasText: '00038215' }).locator('button', { hasText: 'Modificar' }).click(); await q.waitForSelector('dialog.bk-dlg[open]');
      await campo(/^Estado/).selectOption('Negociado'); await campo(/^DESTINO/).fill('Cambiado en financiera');
      await campo(/^DIFERENCIA/).fill('92500'); await campo(/^Motivo/).selectOption('Descuento por cambio'); await q.waitForTimeout(300);
      await B.recorte('16-ventana', 'dialog.bk-dlg[open]', { maxAlto: 1300, marcas: [rot('Estado', 1), rot('DESTINO', 2), rot('DIFERENCIA', 3), { sel: 'dialog.bk-dlg .bk-aplicado', n: 4, pos: 'e', g: 3 }, rot('Motivo', 5)] });
      await q.click('dialog.bk-dlg button[type=submit]'); await q.waitForSelector('dialog.cf-dlg[open]', { timeout: 8000 }); await q.waitForTimeout(300);
      await B.recorte('16-confirmar', 'dialog.cf-dlg', { pad: 26, marcas: [{ sel: 'dialog.cf-dlg .cf-reg', n: 1, pos: 'w' }, { sel: 'dialog.cf-dlg table', n: 2, pos: 'w' }, { sel: 'dialog.cf-dlg .cf-cons', n: 3, pos: 'w' }] });
      await q.click('dialog.cf-dlg .cf-no'); await q.waitForTimeout(250);
      await q.evaluate(() => document.querySelectorAll('dialog.bk-dlg[open]').forEach((d) => d.close())); await q.waitForTimeout(250);
      await q.locator('.bk-cartera tbody tr', { hasText: '7730129' }).locator('button', { hasText: 'Anular' }).click(); await q.waitForSelector('dialog.cf-dlg[open]', { timeout: 8000 }); await q.waitForTimeout(300);
      await B.recorte('16-anular', 'dialog.cf-dlg', { pad: 26, marcas: [{ sel: 'dialog.cf-dlg .cf-cons', n: 1, pos: 'w' }, { sel: 'dialog.cf-dlg .cf-motivo', n: 2, pos: 'w' }] });
      await q.click('dialog.cf-dlg .cf-no'); await q.waitForTimeout(250);
      await q.click('[data-bk-tab="historial"]'); await q.waitForSelector('.bk-lista table'); await q.waitForTimeout(400);
      await B.pantalla('16-historial', { alto: 900 });
      await q.click('[data-bk-tab="accesos"]'); await q.waitForSelector('.bk-lista table'); await q.waitForTimeout(700);
      await B.pantalla('16-accesos', { alto: 820, marcas: [{ sel: '.bk-lista button', txt: 'Quitar acceso', n: 1, pos: 'w' }, { sel: '.bk-lista button', txt: 'Dar acceso', n: 2, pos: 'w' }] });
      await q.click('[data-bk-tab="respaldo"]'); await q.waitForSelector('.bk-respaldo button'); await q.waitForTimeout(1500);
      await B.pantalla('16-respaldo', { alto: 760, marcas: [{ sel: '.bk-respaldo button', txt: 'Bajar el último respaldo', n: 1, pos: 's' }, { sel: '.bk-respaldo button', txt: 'Hacer un respaldo ahora', n: 2, pos: 's' }, { sel: '.bk-respaldo button', txt: 'Reponer lo que falte', n: 3, pos: 's' }] });
    } catch (e) { fallas.push(`16 · Black Edition: ${e.message.split('\n')[0]}`); }
    await B.cerrar();
    if (quiere('16-celular')) {
      const M = await sesion('carla', { vp: { width: 390, height: 800 }, escala: 3, movil: true });
      try { await M.p.tap('#btn-black'); await M.p.waitForSelector('.bk-cartera tbody tr', { timeout: 20000 }); await M.p.waitForTimeout(700); await M.pantalla('16-celular'); } catch (e) { fallas.push(`16-celular: ${e.message.split('\n')[0]}`); }
      await M.cerrar();
    }
  }

  /* ================= sesión de la persona administradora ================= */
  const A = await sesion('laura');
  const p = A.p;
  await A.unidad('grupo');
  /* las ventanas de Gastos, Compras y Pagos, Facturación y Cuentas corrientes: se llenan con un ejemplo, se fotografían y se cierran sin guardar */
  const V = VENTANAS(p); const DLG = V.DLG;
  const rot = (txt, n, pos) => ({ sel: `${DLG} label`, txt, n, pos: pos || 'ne', g: 3 });
  const alta = async () => { await p.setViewportSize({ width: VP.width, height: 1500 }); await p.waitForTimeout(200); };
  const ventana = async (nombres, hacer) => {
    if (![].concat(nombres).some(quiere)) return;
    try { await alta(); await hacer(); } catch (e) { fallas.push(`${[].concat(nombres)[0]}: ${e.message.split('\n')[0]}`); }
    await V.cerrar(); await p.setViewportSize(VP); await p.waitForTimeout(200);
  };
  const abrirGrupo = async (sec, tiene) => { await p.evaluate(({ sec, tiene }) => { const ds = [...document.querySelectorAll(`#${sec} details.lb-grupo`)]; const d = (tiene && ds.find((x) => x.querySelector('summary').textContent.includes(tiene))) || ds[0]; if (d) d.open = true; }, { sec, tiene }); await p.waitForTimeout(500); };

  /* ---------- 3 · Navegación ---------- */
  await A.inicio();
  await A.pantalla('03-pantalla', { marcas: [{ sel: '#menu .gs-nav, #menu nav', n: 1, pos: 'e' }, { sel: '.su-units', n: 2, pos: 's' }, { sel: '.r-buscar', n: 3, pos: 's' }, { sel: '.r-nuevo', n: 4, pos: 's' }, { sel: '#btn-notif', n: 5, pos: 'sw' }, { sel: '#buscar', n: 6, pos: 'e', g: 6 }, { sel: '.gs-cuenta', n: 7, pos: 'e' }] });
  await A.recorte('02-cuenta', '.gs-cuenta', { pad: 16, marcas: [{ sel: '#cta-quien', n: 1, pos: 'e' }, { sel: '#btn-tema', n: 2, pos: 'e' }, { sel: '#btn-clave', n: 3, pos: 'e' }, { sel: '#btn-salir', n: 4, pos: 'e' }] });
  if (quiere('02-cambiar')) {
    await p.click('#btn-clave'); await p.waitForSelector('#ac-clave:not([hidden])'); await p.waitForTimeout(400);
    await A.recorte('02-cambiar', '#ac-clave', { pad: 40 });
    await p.click('#c-cancelar'); await p.waitForTimeout(400);
  }
  if (quiere('03-menu') || quiere('05-menu')) {
    await A.clic({ sel: '#menu .sp-tab', txt: 'Ventas' });
    await A.recorte('03-menu', '#menu', { pad: 0, maxAlto: 700, marcas: [{ sel: '#menu .sp-tab', txt: 'Ventas', n: 1, pos: 'e' }, { sel: '#menu .gs-subnav-btn', txt: 'Resumen de ventas', n: 2, pos: 'e' }, { sel: '#menu .gs-side-colapsar, #menu [aria-label*="menú"], #btn-menu', n: 3, pos: 'w' }] });
    // el menú Ventas desplegado, para el capítulo 5: sus seis secciones
    await A.recorte('05-menu', { sel: '#menu .gs-navgrp', tiene: 'Ventas especiales' }, { pad: 10 });
    await A.inicio();
  }
  if (quiere('03-buscar')) {
    await p.click('.r-buscar'); await p.waitForTimeout(350); await p.keyboard.type('fact'); await p.waitForTimeout(350);
    await A.recorte('03-buscar', '.r-paleta-caja', { pad: 26 });
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  }
  if (quiere('03-nueva')) {
    await p.click('.r-nuevo'); await p.waitForTimeout(350);
    await A.recorte('03-nueva', ['.r-nuevo-w', '.r-nuevo-menu'], { pad: 18, marcas: [{ sel: '.r-nuevo-op', txt: 'Subir un documento', n: 1, pos: 'w' }, { sel: '.r-nuevo-op', txt: 'Gasto', n: 2, pos: 'w' }] });
    await p.click('h1'); await p.waitForTimeout(250);
  }
  if (quiere('03-avisos')) {
    await p.click('#btn-notif'); await p.waitForTimeout(450);
    await A.recorte('03-avisos', ['#btn-notif', '#panel-notif'], { pad: 14, maxAlto: 560 });
    await p.click('#btn-notif'); await p.waitForTimeout(250);
  }
  if (quiere('03-unidad')) {
    await A.unidad('shell'); await A.inicio();
    await A.pantalla('03-unidad', { marcas: [{ sel: '.gs-est[data-est="shell"]', n: 1, pos: 's' }, { sel: '#erp h1', n: 2, pos: 'e' }] });
    await A.unidad('grupo');
  }
  await A.ir('fin-egresos');
  await A.recorte('03-fechas', '#filtros', { pad: 14, marcas: [{ sel: '#filtros input', i: 0, n: 1, pos: 'n' }, { sel: '#filtros input', i: 1, n: 2, pos: 'n' }, { sel: '#filtros button', txt: 'TODO', n: 3, pos: 'n' }, { sel: '#filtros button', txt: '2026', n: 4, pos: 'n' }, { sel: '#filtros button', txt: 'Mar', n: 5, pos: 'n' }] });
  await A.ir('adm-con');
  await A.recorte('03-tabla', '#adm-con .sp-tw', { maxAlto: 430, marcas: [{ sel: '#adm-con .gs-tools input', n: 1, pos: 'n' }, { sel: '#adm-con .gs-tools select', n: 2, pos: 'n' }, { sel: '#adm-con .gs-tools button', txt: 'Excel', n: 3, pos: 'n' }, { sel: '#adm-con .gs-tools button', txt: 'PDF', n: 4, pos: 'n' }, { sel: '#adm-con tbody tr:nth-child(2) td:first-child', n: 5, pos: 'w' }] });
  if (quiere('03-acciones')) {
    await p.evaluate(() => { const w = document.querySelector('#adm-con .sp-tw'); if (w) w.scrollLeft = 99999; });
    const fp = '#adm-con tbody tr:has(.gs-act-estado)';
    await A.recorte('03-acciones', '#adm-con .sp-tw table', { maxAlto: 330, pad: 8, limite: '#adm-con .sp-tw', marcas: [{ sel: `${fp} .gs-st`, n: 1, pos: 'n' }, { sel: `${fp} .gs-act-estado`, n: 2, pos: 'n' }, { sel: `${fp} .gs-acciones [title="Editar"], ${fp} .gs-acciones [aria-label="Editar"]`, n: 3, pos: 'n', g: 2 }, { sel: `${fp} .gs-acciones [data-quitar]`, n: 4, pos: 'n', g: 2 }] });
    await p.evaluate(() => { const w = document.querySelector('#adm-con .sp-tw'); if (w) w.scrollLeft = 0; });
  }
  if (quiere('03-ficha')) {
    await A.clic('#adm-con tbody[data-ds] tr:nth-child(3) td:first-child', 600);
    await A.recorte('03-ficha', '#ficha', { maxAlto: 620 });
    await A.clic({ sel: '#ficha button', txt: 'Cerrar ficha' });
  }
  if (quiere('03-reparto')) {
    // reparto entre estaciones de un contrato: Tolosa y Olmos en partes iguales (no se guarda)
    await A.form('form-con', { tipo: 'Servicios', objeto: 'Mantenimiento de compresores de GNC', contraparte: 'Mantenimiento Industrial Tandil SRL', inicio: hoy, fin: dia(365), monto: 640000, responsable: 'Pablo Sosa' });
    await p.evaluate(() => {
      const f = document.getElementById('form-con'); const sel = f.elements.estacion;
      const o = [...sel.options].find((x) => /varias/i.test(x.textContent)); if (o) { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      f.querySelectorAll('.imp-caja input[data-imp="est"]').forEach((c) => { const on = ['tolosa', 'olmos'].includes(c.value); if (c.checked !== on) { c.checked = on; c.dispatchEvent(new Event('change', { bubbles: true })); } });
      const iguales = f.querySelector('.imp-caja .imp-modo[data-modo="iguales"]'); if (iguales) iguales.click();
    });
    await p.waitForTimeout(350);
    await A.recorte('03-reparto', '#form-con .imp-caja', { pad: 18, arriba: 160 });
    await A.plegar('form-con');
  }
  await A.ir('adm-soc');
  await A.recorte('03-partes', ['#adm-soc .r-partes', '#adm-soc h2'], { pad: 12, marcas: [{ sel: '#adm-soc .r-partes', n: 1, pos: 'e' }] });
  if (quiere('03-oscuro')) {
    await A.inicio(); await p.click('#btn-tema'); await p.waitForTimeout(700);
    await A.pantalla('03-oscuro');
    await p.click('#btn-tema'); await p.waitForTimeout(500);
  }

  /* ---------- 1 y 3 · Inicio ---------- */
  await A.inicio();
  console.log('DASH:', await p.evaluate(() => [...document.querySelectorAll('.md > *, .md > * > *')].filter((e) => e.offsetParent).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).replace(/ /g, '.')}`).slice(0, 30).join(' | ')));
  await A.pantalla('03-inicio', { alto: 1000, marcas: MARCAS_DASH });
  if (quiere('03-retiro')) {
    // una dirección que ya no existe (Tesorería › Préstamos): abre el Inicio con un aviso de una línea
    await A.ir('teso-prest', 900);
    await A.recorte('03-retiro', ['#aviso-retiro', '.md-fila'], { pad: 16, maxAlto: 560, marcas: [{ sel: '#aviso-retiro', n: 1, pos: 'nw' }] });
    await A.inicio(); // al abrir cualquier otra cosa el aviso se va
  }

  /* ---------- 4 · Gastos ---------- */
  await A.ir('gas-res', 1000); await A.pantalla('04-gastos-resumen', { alto: 1000 });
  await A.ir('fin-egresos'); await A.pantalla('04-gastos', { alto: 1000 });
  await ventana(['04-form-gasto', '03-cuadro', '11-foto'], async () => {
    await V.boton('fin-egresos', 'Cargar un gasto');
    await V.llenar([['Rubro', 'Mantenimiento'], ['Concepto', 'Cambio de luminarias de la playa'], ['¿Tiene comprobante?', 'nuevo']]);
    await V.tercero('Servicios Eléctricos Norte SA');
    await V.comprobante({ pv: '0002', nro: '00000431', fecha: hoy, vence: dia(15), neto: 1280000 });
    await V.estacion('YPF');
    await V.pagado({ fecha: hoy, medio: 'Transferencia', referencia: 'TRF 00476120' });
    await A.recorte('11-foto', `${DLG} .gs-ocr`, { pad: 16, marcas: [{ sel: `${DLG} .gs-ocr-btn`, n: 1, pos: 'ne' }] });
    await alta();
    await A.recorte('04-form-gasto', DLG, { maxAlto: 1400, marcas: [{ sel: `${DLG} .gs-ocr-btn`, n: 1, pos: 'ne' }, rot('Rubro', 2), rot('¿Tiene comprobante?', 3), { sel: `${DLG} .lb-tercero`, n: 4, pos: 'ne', g: 3 }, { sel: `${DLG} .lb-bloque h4`, txt: 'Comprobante', n: 5, pos: 'w' }, rot('Estación', 6), { sel: `${DLG} label.tu-sin`, tiene: 'Ya está pagado', n: 7, pos: 'e', g: 3 }] });
    if (quiere('03-cuadro')) {
      // el cuadro único de confirmación: se abre al guardar y se cancela (no se carga nada)
      await alta();
      await p.locator(`${DLG} .ci-pie button[type=submit]`).click();
      await p.waitForSelector('dialog.cf-dlg[open]', { timeout: 8000 });
      await A.recorte('03-cuadro', 'dialog.cf-dlg', { pad: 26, marcas: [{ sel: 'dialog.cf-dlg .cf-accion', n: 1, pos: 'w' }, { sel: 'dialog.cf-dlg .cf-reg', n: 2, pos: 'w' }, { sel: 'dialog.cf-dlg .cf-cons', n: 3, pos: 'w' }, { sel: 'dialog.cf-dlg .cf-pie', n: 4, pos: 'w' }] });
      await p.click('dialog.cf-dlg .cf-no').catch(() => {}); await p.waitForTimeout(300);
    }
  });
  await ventana('04-pagar-gasto', async () => {
    await V.botonFila('fin-egresos', 'IVA de noviembre', 'Pagar');
    await V.llenar([['Medio', 'Transferencia'], ['Referencia', 'VEP 00382240']]);
    await A.recorte('04-pagar-gasto', DLG, { maxAlto: 700 });
  });
  if (quiere('03-cuadro-anular')) {
    // anular: el cuadro pide el motivo; se cancela (no se anula nada)
    const b = p.locator('#fin-egresos tbody button.lb-anular').first();
    if (await b.count()) {
      await b.click(); await p.waitForSelector('dialog.cf-dlg[open]', { timeout: 8000 }).catch(() => fallas.push('03-cuadro-anular: no se abrió el cuadro'));
      await p.fill('dialog.cf-dlg textarea[name="motivo"]', 'Cargado dos veces: es el mismo gasto que el renglón anterior').catch(() => {});
      await A.recorte('03-cuadro-anular', 'dialog.cf-dlg', { pad: 26, marcas: [{ sel: 'dialog.cf-dlg .cf-motivo', n: 1, pos: 'w' }, { sel: 'dialog.cf-dlg .cf-no', n: 2, pos: 's' }] });
      await p.click('dialog.cf-dlg .cf-no').catch(() => {}); await p.waitForTimeout(300);
    } else fallas.push('03-cuadro-anular: no hay un gasto para anular');
  }

  await A.ir('fin-planes'); await A.pantalla('04-planes', { alto: 1080 });
  await A.recorte('04-planes-propios', [{ sel: '#fin-planes h2', txt: 'Planes de pago propios' }, '#fin-planes .sp-card:has(.gs-link)'], { maxAlto: 420 });
  if (quiere('04-form-plan')) {
    await A.form('form-plan', { nombre: 'Acuerdo por servicio de limpieza', tipo: 'Acuerdo de pago', acreedor_tipo: 'Proveedor' });
    const idProv = await p.evaluate(() => { const s = document.getElementById('form-plan').elements.tercero_id; const o = [...s.options].find((x) => x.text === 'Limpieza Integral Plata SA'); return o ? o.value : ''; });
    if (!idProv) fallas.push('04-form-plan: el proveedor acreedor no está en la lista');
    await p.evaluate(({ campos }) => { const f = document.getElementById('form-plan'); for (const [k, v] of Object.entries(campos)) { const x = f.elements[k]; x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); } },
      { campos: { tercero_id: idProv, estacion: 'Grupo', capital: 3600000, interes_total: 180000, cuotas_n: 6, primer_vencimiento: dia(20), frecuencia: 'Mensual' } });
    await p.waitForTimeout(300);
    await A.recorte('04-form-plan', '#form-plan', { maxAlto: 680, marcas: [campo('form-plan', 'Nombre del plan', 1), campo('form-plan', 'Acreedor', 2), campo('form-plan', 'Capital', 3), campo('form-plan', 'Cantidad de cuotas', 4), campo('form-plan', 'Primer vencimiento', 5), boton('form-plan', 'Crear plan', 6, 'ne')] });
    await A.plegar('form-plan');
  }
  if (quiere('04-plan-ficha')) {
    await A.clic({ sel: '#fin-planes .gs-link', txt: 'Financiación de cartelería' }, 800);
    await A.recorte('04-plan-ficha', { sel: '#fin-planes .sp-gap', tiene: 'Reprogramar' }, { maxAlto: 520, ancho: 1560, marcas: [{ sel: '#fin-planes .sp-gap button', txt: 'Registrar pago', n: 1, pos: 'n' }, { sel: '#fin-planes .sp-gap button', txt: 'Reprogramar', n: 2, pos: 'n' }] });
  }
  await A.ir('gas-comp'); await A.pantalla('04-comprobantes', { alto: 900 });
  await ventana('04-comprobante-b', async () => {
    await p.locator('#gas-comp button[data-tab="B"]').click(); await p.waitForTimeout(300);
    await V.boton('gas-comp', 'Cargar comprobante B');
    await V.llenar([['A quién se le pagó', 'Ramón Ibarra'], ['Rubro', 'Mantenimiento'], ['Concepto', 'Pintura del cerco perimetral'], ['Total', '240000']]); await V.estacion('Olmos');
    await A.recorte('04-comprobante-b', DLG, { maxAlto: 900 });
  });
  await p.locator('#gas-comp button[data-tab="A"]').click().catch(() => {});

  /* ---------- 5 · Ventas ---------- */
  {
    const ayer = dia(-1);
    const ALTO = 1500; // las ventanas de carga y de cierre son más altas que la pantalla: se fotografían enteras
    const pon = (sel, v) => p.evaluate(({ sel, v }) => { const x = document.querySelector(sel); if (!x) return; x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); }, { sel, v });
    const cerrarVentanas = async () => { await p.evaluate(() => document.querySelectorAll('dialog.cf-dlg, dialog.tu-dlg, dialog.cz-dlg').forEach((d) => d.close())); await p.waitForTimeout(250); };
    const rotulo = (dlg, txt, n, pos) => ({ sel: `${dlg} label`, txt, n, pos: pos || 'ne', g: 3 });
    const abrirCierre = async (fecha, estacion, turno) => {
      await p.setViewportSize({ width: VP.width, height: ALTO });
      await p.evaluate((o) => window.ERP.cierre.abrir(o), { fecha, estacion, turno });
      await p.waitForSelector('dialog.cz-dlg[open]', { timeout: 8000 }).catch(() => fallas.push(`cierre ${estacion} ${turno}: no se abrió la ventana`));
      await p.waitForFunction(() => { const s = document.querySelector('dialog.cz-dlg [name=responsable_id]'); return !s || s.closest('label').hidden || s.options.length > 1; }, null, { timeout: 8000 }).catch(() => {});
      await p.waitForTimeout(300);
    };

    /* ventas por turno: aviso de pendientes, grilla del día, lista de turnos y configuración */
    await A.ir('caja-ventas');
    await A.pantalla('05-aviso', { alto: 460, marcas: [{ sel: '.tu-aviso', n: 1, pos: 'sw', g: 2 }, { sel: '[data-tu-pend]', i: 0, n: 2, pos: 'e' }] });
    // el día de ayer: turnos cerrados, uno con diferencia, uno revisado, dos sin cerrar y uno que falta cargar (la tarde de Olmos)
    await p.evaluate(() => { const b = document.querySelector('#caja-turnos .tu-nav button'); if (b) b.click(); }); await p.waitForTimeout(500);
    const celda = (txt, n, pos) => ({ sel: '#caja-turnos .tu-celda', txt, n, pos: pos || 'nw', g: 0 });
    await A.recorte('05-turnos', ['#caja-turnos > h3', '#caja-turnos .tu-dia'], { maxAlto: 800, arriba: 220, marcas: [{ sel: '#caja-turnos .tu-nav input', n: 1, pos: 's' }, celda('Cerrado', 2), celda('Con diferencia', 3), celda('Revisado', 4), { sel: '#caja-turnos .tu-celda', tiene: 'Falta cerrar el turno', n: 5, pos: 'nw', g: 0 }, celda('Falta cargar', 6), { sel: '#caja-turnos .tu-cargar', n: 7, pos: 'n' }] });
    await A.recorte('05-turnos-lista', '#caja-turnos .tu-det-lista', { maxAlto: 520, ancho: 1760, marcas: [{ sel: '#caja-turnos .tu-det-lista th', txt: 'Vendido', n: 1, pos: 'n', g: 2 }, { sel: '#caja-turnos .tu-det-lista th', txt: 'Cobrado', n: 2, pos: 'n', g: 2 }, { sel: '#caja-turnos .tu-det-lista th', txt: 'Diferencia', n: 3, pos: 'n', g: 2 }, { sel: '#caja-turnos .tu-det-lista th', txt: 'Estado', n: 4, pos: 'n', g: 2 }] });
    await p.evaluate(() => { const b = [...document.querySelectorAll('#caja-turnos .tu-nav button')].find((x) => x.textContent.trim() === 'Hoy'); if (b) b.click(); }); await p.waitForTimeout(300);
    if (quiere('05-config')) {
      await p.evaluate(() => { const d = document.querySelector('#caja-turnos .tu-det-cfg'); if (d) d.open = true; }); await p.waitForTimeout(400);
      await A.recorte('05-config', '#caja-turnos .tu-det-cfg', { maxAlto: 640, marcas: [{ sel: '#caja-turnos .tu-cfg-form label', txt: 'Exigir la carga diaria', n: 1, pos: 'e', g: 3 }, { sel: '#caja-turnos .tu-cfg-form label', txt: 'Exigir desde', n: 2, pos: 's', g: 3 }, { sel: '#caja-turnos .tu-cfg-form label', txt: 'Tolerancia', n: 3, pos: 's', g: 3 }, { sel: '#caja-turnos .tu-cfg-form label', txt: 'Exigir el cierre de turno desde', n: 4, pos: 's', g: 3 }, { sel: '#caja-turnos .tu-cfg-t', n: 5, pos: 'nw' }] });
      await p.evaluate(() => { const d = document.querySelector('#caja-turnos .tu-det-cfg'); if (d) d.open = false; });
    }
    /* paso 1 · cargar: la ventana de carga, con el precio de cartel propuesto, y un precio cambiado a mano */
    if (quiere('05-form-turno') || quiere('05-precio-modificado')) {
      await p.setViewportSize({ width: VP.width, height: ALTO });
      await p.evaluate((f) => window.ERP.turnos.abrir({ fecha: f, estacion: 'Shell', turno: 'Mañana' }), hoy); await p.waitForTimeout(500);
      await pon('dialog.tu-dlg input[data-producto="Nafta Súper"][data-campo="cantidad"]', 3120);
      await pon('dialog.tu-dlg input[data-producto="Gasoil Evolux / Diesel 500"][data-campo="cantidad"]', 1280);
      await pon('dialog.tu-dlg [name=responsable]', 'Carlos Benítez'); await p.waitForTimeout(250);
      await A.recorte('05-form-turno', 'dialog.tu-dlg[open]', { maxAlto: 1200, marcas: [{ sel: 'dialog.tu-dlg label', txt: 'Fecha', n: 1, g: 3, pos: 'ne' }, { sel: 'dialog.tu-dlg label', txt: 'Turno', n: 2, g: 3, pos: 'ne' }, { sel: 'dialog.tu-dlg th', txt: 'Cantidad', n: 3, g: 3 }, { sel: 'dialog.tu-dlg th', txt: 'Precio por unidad', n: 4, g: 3 }, { sel: 'dialog.tu-dlg .tu-total', n: 5, g: 3 }, { sel: 'dialog.tu-dlg button', txt: 'Guardar turno', n: 6, g: 3 }] });
      // el mismo turno con el precio de la nafta cambiado a mano: queda marcado y pide el motivo
      await p.setViewportSize({ width: VP.width, height: ALTO });
      await pon('dialog.tu-dlg input[data-producto="Nafta Súper"][data-campo="precio"]', 1790);
      await pon('dialog.tu-dlg [name=precio_motivo]', 'Cambio de precio a mitad del turno'); await p.waitForTimeout(250);
      await A.recorte('05-precio-modificado', ['dialog.tu-dlg .tu-tabla-w', 'dialog.tu-dlg .tu-motivo'], { maxAlto: 700, pad: 18, marcas: [{ sel: 'dialog.tu-dlg .tu-pm', n: 1, pos: 'w', g: 9 }, { sel: 'dialog.tu-dlg .tu-motivo', n: 2, pos: 'ne', g: 3 }] });
      await cerrarVentanas();
    }
    /* paso 2 · cerrar: la ventana de cierre de un turno cargado (Tolosa, tarde de ayer), sin guardar nada */
    if (quiere('05-cierre')) {
      await abrirCierre(ayer, 'Tolosa', 'Tarde');
      const v = await p.evaluate((f) => window.ERP.cierre.cuentas(f, 'Tolosa', 'Tarde').vendido, ayer);
      const ef = Math.round((v * 0.5) / 100) * 100, ta = Math.round((v * 0.3) / 100) * 100, qr = Math.round((v - ef - ta - 2500) * 100) / 100;
      await pon('dialog.cz-dlg [name=efectivo]', ef); await pon('dialog.cz-dlg [name=tarjetas]', ta); await pon('dialog.cz-dlg [name=qr]', qr);
      await A.clic({ sel: 'dialog.cz-dlg .cz-bloque > button', txt: '+ Agregar una salida' }, 250);
      await pon('dialog.cz-dlg .cz-salida input[type=number]', Math.round((ef * 0.8) / 1000) * 1000); await pon('dialog.cz-dlg .cz-salida select', 'Depósito en banco'); await pon('dialog.cz-dlg .cz-salida input:not([type=number])', 'Recaudación del turno');
      await p.waitForTimeout(250);
      await A.recorte('05-cierre', 'dialog.cz-dlg[open]', { maxAlto: 1400, marcas: [{ sel: 'dialog.cz-dlg .cz-vendido', n: 1, pos: 'nw', g: 2 }, rotulo('dialog.cz-dlg', 'Responsable del turno', 2), rotulo('dialog.cz-dlg', 'Cobrado en efectivo', 3), rotulo('dialog.cz-dlg', 'Cobrado con tarjetas', 4), rotulo('dialog.cz-dlg', 'Cobrado con QR', 5), rotulo('dialog.cz-dlg', 'Vendido en cuenta corriente', 6), rotulo('dialog.cz-dlg', 'Otros medios', 7), { sel: 'dialog.cz-dlg .cz-bloque', n: 8, pos: 'nw', g: 2 }, { sel: 'dialog.cz-dlg .cz-dif', n: 9, pos: 'nw', g: 2 }, { sel: 'dialog.cz-dlg button', txt: 'Cerrar turno', n: 10, pos: 'n', g: 3 }] });
      // con menos efectivo del que corresponde: la diferencia supera la tolerancia y pide el motivo
      await p.setViewportSize({ width: VP.width, height: ALTO });
      await pon('dialog.cz-dlg [name=efectivo]', ef - 42000);
      await pon('dialog.cz-dlg [name=motivo_tipo]', 'Faltante de caja'); await pon('dialog.cz-dlg [name=motivo]', 'Faltaron billetes al contar la caja del turno: se revisa con el encargado'); await p.waitForTimeout(250);
      await A.recorte('05-cierre-diferencia', ['dialog.cz-dlg .cz-dif', 'dialog.cz-dlg .cz-motivo'], { maxAlto: 520, pad: 18, marcas: [{ sel: 'dialog.cz-dlg .cz-dif', n: 1, pos: 'nw', g: 2 }, rotulo('dialog.cz-dlg', 'Motivo de la diferencia', 2), rotulo('dialog.cz-dlg', 'Explicación', 3)] });
      await cerrarVentanas();
    }
    /* un turno cerrado «Con diferencia» (Shell, tarde de ayer), visto por quien lo revisa; y el cuadro para reabrirlo (se cancela) */
    if (quiere('05-cierre-ver') || quiere('05-reabrir')) {
      await abrirCierre(ayer, 'Shell', 'Tarde');
      await A.recorte('05-cierre-ver', 'dialog.cz-dlg[open]', { maxAlto: 1400, marcas: [{ sel: 'dialog.cz-dlg .ci-sub .gs-st', n: 1, pos: 'e', g: 3 }, { sel: 'dialog.cz-dlg .cz-dif', n: 2, pos: 'nw', g: 2 }, { sel: 'dialog.cz-dlg .cz-motivo', n: 3, pos: 'se', g: 2 }, { sel: 'dialog.cz-dlg .cz-datos', n: 4, pos: 'se', g: 2 }, { sel: 'dialog.cz-dlg button', txt: 'Reabrir turno', n: 5, pos: 'n', g: 3 }, { sel: 'dialog.cz-dlg button', txt: 'Marcar revisado', n: 6, pos: 'n', g: 3 }] });
      if (quiere('05-reabrir')) {
        await A.clic({ sel: 'dialog.cz-dlg button', txt: 'Reabrir turno' }, 300);
        await p.waitForSelector('dialog.cf-dlg[open]', { timeout: 8000 }).catch(() => fallas.push('05-reabrir: no se abrió el cuadro'));
        await p.fill('dialog.cf-dlg textarea[name="motivo"]', 'Se cargaron mal los litros de gasoil: hay que corregirlos').catch(() => {});
        await A.recorte('05-reabrir', 'dialog.cf-dlg', { pad: 26 });
        await p.click('dialog.cf-dlg .cf-no').catch(() => {}); await p.waitForTimeout(300);
      }
      await cerrarVentanas();
    }

    /* ventas especiales: la lista y la ventana de carga (por surtidor a cuenta; con envío), sin guardar nada */
    await A.ir('ven-esp');
    await A.pantalla('05-especiales', { alto: 700, marcas: [{ sel: '[data-ve-nueva]', n: 1, pos: 'e' }, { sel: '#ven-esp .sp-tiles', n: 2, pos: 'nw' }] });
    await A.recorte('05-especiales-lista', '#tabla-ve', { maxAlto: 560, ancho: 1960, marcas: [{ sel: '#tabla-ve th', txt: 'Canal', n: 1, pos: 'n', g: 2 }, { sel: '#tabla-ve th', txt: 'Cobro', n: 2, pos: 'n', g: 2 }, { sel: '#tabla-ve th', txt: 'Estado', n: 3, pos: 'n', g: 2 }, { sel: '#tabla-ve td', txt: 'Anulada', n: 4, pos: 'e', g: 3 }] });
    if (quiere('05-form-especial')) {
      await p.setViewportSize({ width: VP.width, height: ALTO });
      await A.clic('[data-ve-nueva]', 500);
      const elegir = (rot, valor, sel = 'select, input') => p.evaluate(({ rot, valor, sel }) => {
        const d = document.querySelector('dialog.ve-dlg[open]'); if (!d) return;
        const l = [...d.querySelectorAll('label')].find((x) => x.firstChild && String(x.firstChild.textContent).trim().startsWith(rot)); const x = l && l.querySelector(sel); if (!x) return;
        if (x.tagName === 'SELECT' && ![...x.options].some((o) => o.value === valor)) { const o = [...x.options].find((q) => q.textContent.includes(valor)); if (o) valor = o.value; }
        x.value = valor; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true }));
      }, { rot, valor, sel });
      for (const [rot, valor, sel] of [['Fecha', ayer], ['Estación', 'Shell'], ['Turno', 'Noche'], ['Canal', 'Por surtidor'], ['Combustible', 'Gasoil Evolux / Diesel 500'], ['Forma de cobro', 'A cuenta'], ['Cliente', 'Transportes El Cóndor SA', 'select'], ['Patente', 'AC 512 TR'], ['Observación', 'Precio de convenio de flota']]) { await elegir(rot, valor, sel); await p.waitForTimeout(60); }
      await pon('dialog.ve-dlg [name=cantidad]', 300); await pon('dialog.ve-dlg [name=precio]', 1790); await p.waitForTimeout(250);
      await A.recorte('05-form-especial', 'dialog.ve-dlg[open]', { maxAlto: 1200, marcas: [rotulo('dialog.ve-dlg', 'Turno', 1), rotulo('dialog.ve-dlg', 'Canal', 2), rotulo('dialog.ve-dlg', 'Combustible', 3), rotulo('dialog.ve-dlg', 'Litros', 4), rotulo('dialog.ve-dlg', 'Precio por litro', 5), rotulo('dialog.ve-dlg', 'Forma de cobro', 6), rotulo('dialog.ve-dlg', 'Cliente', 7), rotulo('dialog.ve-dlg', 'Patente', 8), { sel: 'dialog.ve-dlg .ve-info', n: 9, pos: 'nw', g: 2 }, { sel: 'dialog.ve-dlg button', txt: 'Agregar venta especial', n: 10, pos: 'n', g: 3 }] });
      // la misma ventana con el canal «Con envío»: aparecen la dirección, la fecha de entrega y el flete
      await p.setViewportSize({ width: VP.width, height: ALTO });
      for (const [rot, valor, sel] of [['Canal', 'Con envío'], ['Cliente', 'Constructora Río Grande SA', 'select'], ['Patente', ''], ['Dirección de entrega', 'Obrador de la Ruta 36, km 44'], ['Fecha de entrega', hoy], ['Observación', 'Gasoil a granel para la obra']]) { await elegir(rot, valor, sel); await p.waitForTimeout(60); }
      await pon('dialog.ve-dlg [name=cantidad]', 5000); await pon('dialog.ve-dlg [name=precio]', 1820); await pon('dialog.ve-dlg [name=flete]', 180000); await p.waitForTimeout(250);
      await A.recorte('05-form-especial-envio', 'dialog.ve-dlg[open]', { maxAlto: 1200, marcas: [rotulo('dialog.ve-dlg', 'Canal', 1), rotulo('dialog.ve-dlg', 'Dirección de entrega', 2), rotulo('dialog.ve-dlg', 'Fecha de entrega', 3), rotulo('dialog.ve-dlg', 'Flete', 4), { sel: 'dialog.ve-dlg .ve-info', n: 5, pos: 'nw', g: 2 }] });
      await cerrarVentanas();
    }

    /* resumen de ventas */
    await A.ir('ven-res', 1200);
    await A.pantalla('05-resumen', { alto: 900 });
    await A.recorte('05-resumen-productos', '#vr-productos', { maxAlto: 620 });
    await A.recorte('05-resumen-dias', '#vr-dias', { maxAlto: 520 });
    await A.recorte('05-resumen-graficos', [{ sel: '#ven-res .sp-card', tiene: 'Evolución diaria por producto' }, { sel: '#ven-res .sp-card', tiene: 'Ventas diarias en pesos' }], { maxAlto: 900 });
    await A.recorte('05-resumen-desplegables', [{ sel: '#ven-res details.vr-det', i: 0 }, { sel: '#ven-res details.vr-det', i: 2 }], { maxAlto: 300 });
    if (quiere('05-resumen-planillas')) {
      await p.evaluate(() => { const d = document.querySelector('#ven-res details.vr-det[data-lee="ventas_netas"]'); if (d) d.open = true; }); await p.waitForTimeout(900);
      await A.recorte('05-resumen-planillas', '#ven-res details.vr-det[data-lee="ventas_netas"]', { maxAlto: 760 });
      await p.evaluate(() => { const d = document.querySelector('#ven-res details.vr-det[data-lee="ventas_netas"]'); if (d) d.open = false; });
    }
    if (quiere('05-resumen-volumenes') || quiere('05-resumen-dia')) {
      await A.unidad('shell');
      await p.evaluate(() => { const d = document.querySelector('#ven-res details.vr-det[data-general]'); if (d) d.open = true; }); await p.waitForTimeout(1200);
      await A.recorte('05-resumen-volumenes', '#parte-ope-res', { maxAlto: 900 });
      await A.recorte('05-resumen-dia', '#parte-ope-dia', { maxAlto: 760 });
      await p.evaluate(() => { const d = document.querySelector('#ven-res details.vr-det[data-general]'); if (d) d.open = false; });
      await A.unidad('grupo');
    }

    /* precios de cartel, tienda y caja histórica */
    await A.ir('com-precios'); await A.pantalla('05-precios', { alto: 900, marcas: [{ sel: '#precios-vigentes', n: 1, pos: 'w', g: 0 }, { sel: '#form-pre', n: 2, pos: 'w', g: 0 }] });
    await A.form('form-pre', { fecha_vigencia: hoy, estacion: 'Shell', producto: 'Nafta Súper', precio: 1849, observaciones: 'Aumento de la petrolera' });
    await A.recorte('05-form-precio', '#form-pre', { maxAlto: 520, marcas: [campo('form-pre', 'Vigente desde', 1), campo('form-pre', 'Estación', 2), campo('form-pre', 'Producto', 3), campo('form-pre', 'Precio de venta', 4), boton('form-pre', 'Guardar', 5, 'ne')] });
    await A.plegar('form-pre');
    await A.recorte('05-precios-historial', '#tabla-pre', { maxAlto: 420 });
    await A.recorte('05-precios-planilla', '#parte-com-costos', { maxAlto: 620 });
    await A.ir('com-tienda'); await A.pantalla('05-tienda', { alto: 1000 });
    await A.ir('teso-caja'); await A.pantalla('05-caja-historica', { alto: 900, marcas: [{ sel: '#caja-hist-nota', n: 1, pos: 'nw' }] });
  }

  /* ---------- 6 · Compras y Pagos, y Facturación ---------- */
  await A.ir('compras-oc'); await A.pantalla('06-compras', { alto: 900 });
  await ventana('06-form-oc', async () => {
    await V.boton('compras-oc', 'Nueva orden de compra');
    await V.tercero('Lubricantes Pampa SRL'); await V.llenar([['Categoría', 'Lubricantes e insumos']]); await V.casilla('Shell');
    await V.renglones([['Aceite 15W40 x 4 L', 140, 12800], ['Líquido de frenos x 500 ml', 60, 4200]]);
    await V.llenar([['Entrega esperada', dia(3)]]);
    await A.recorte('06-form-oc', DLG, { maxAlto: 1200, marcas: [{ sel: `${DLG} .lb-tercero`, n: 1, pos: 'ne', g: 3 }, rot('Categoría', 2), { sel: `${DLG} .lb-destinos`, n: 3, pos: 'ne' }, { sel: `${DLG} .lb-renglones`, n: 4, pos: 'nw' }, { sel: `${DLG} .ci-pie button`, txt: 'Guardar y emitir', n: 5, pos: 'n', g: 3 }] });
  });
  await A.ir('compras-rec'); await A.pantalla('06-recepciones', { alto: 900 });
  await ventana('06-form-recepcion', async () => {
    await V.boton('compras-rec', 'Cargar una recepción');
    // la orden de combustibles emitida que todavía espera la mercadería
    const orden = await p.evaluate(() => { const o = (window.dash.data('ordenes_compra').data || []).find((x) => x.estado === 'Emitida' && /Distribuidora/.test(x.proveedor || '')); return o ? o.id : ''; });
    if (!orden) throw new Error('no hay una orden emitida esperando mercadería');
    await V.llenar([['Orden de compra', orden]]); await p.waitForTimeout(300);
    await V.llenar([['Hora', '06:50'], ['Estación de descarga', 'Shell'], ['Número de remito', '0003-00021934']]);
    await V.recibido([15000, 8960], 'Carlos Benítez');
    await A.recorte('06-form-recepcion', DLG, { maxAlto: 1200, marcas: [rot('Orden de compra', 1), rot('Estación de descarga', 2), rot('Número de remito', 3), { sel: `${DLG} th`, txt: 'Recibido ahora', n: 4, pos: 'n', g: 3 }, rot('Recibió', 5)] });
  });
  await ventana('06-comp-compra', async () => {
    await V.botonFila('compras-rec', '0002-00008231', 'Cargar comprobante');
    await V.comprobante({ pv: '0002', nro: '00001131', fecha: dia(-1), vence: dia(14), neto: 1194000 });
    await A.recorte('06-comp-compra', DLG, { maxAlto: 1300, marcas: [{ sel: `${DLG} .lb-destinos`, n: 1, pos: 'ne' }, { sel: `${DLG} .tu-campos`, tiene: 'Punto de venta', n: 2, pos: 'nw' }, { sel: `${DLG} .lb-control`, n: 3, pos: 'nw' }] });
  });
  await A.ir('compras-pagos'); await A.pantalla('06-pagos', { alto: 800 });
  await ventana('06-form-pago', async () => {
    await V.boton('compras-pagos', 'Registrar un pago'); await V.tercero('Distribuidora del Sur SA');
    await V.aplicar('00001842'); await V.llenar([['Medio', 'Transferencia'], ['Referencia', 'TRF 00476355']]);
    await A.recorte('06-form-pago', DLG, { maxAlto: 1000, marcas: [{ sel: `${DLG} .lb-tercero`, n: 1, pos: 'ne', g: 3 }, rot('Medio', 2), { sel: `${DLG} .lb-aplica`, n: 3, pos: 'nw' }, rot('Importe del pago', 4)] });
  });
  await A.ir('compras-pend'); await abrirGrupo('compras-pend'); await A.pantalla('06-pendientes-pago', { alto: 900 });
  await A.ir('adm-fac'); await A.pantalla('06-facturacion', { alto: 900 });
  await ventana('06-form-factura', async () => {
    await V.boton('adm-fac', 'Cargar un comprobante emitido');
    await V.llenar([['Estación que emitió', 'Shell']]); await V.tercero('Transportes El Cóndor SA'); await V.llenar([['Concepto', 'Combustibles']]);
    await V.llenar([['Punto de venta', '0010'], ['Número', '00004552'], ['Neto gravado 21', '591735.54'], ['IVA 21', '124264.46']]);
    await p.evaluate((DLG) => { const c = document.querySelector(`${DLG} .lb-ventas input[type=checkbox]`); if (c && !c.checked) c.click(); }, DLG); await p.waitForTimeout(200);
    await A.recorte('06-form-factura', DLG, { maxAlto: 1300, marcas: [rot('Estación que emitió', 1), { sel: `${DLG} .lb-tercero`, n: 2, pos: 'ne', g: 3 }, rot('Cobro', 3), { sel: `${DLG} .tu-campos`, tiene: 'Punto de venta', n: 4, pos: 'nw' }, { sel: `${DLG} .lb-ventas`, n: 5, pos: 'nw' }] });
  });
  await A.ir('fac-notas'); await A.pantalla('06-notas', { alto: 760 });
  await A.ir('fac-pend'); await abrirGrupo('fac-pend', 'Constructora'); await A.pantalla('06-pendientes-cobro', { alto: 900 });
  await ventana('13-cobro', async () => {
    await A.ir('adm-fac'); await V.botonFila('adm-fac', '00004521', 'Cobrar');
    await V.llenar([['Medio', 'Transferencia'], ['Referencia', 'TRF 00476401']]);
    await A.recorte('13-cobro', DLG, { maxAlto: 1000, marcas: [{ sel: `${DLG} .lb-tercero`, n: 1, pos: 'ne', g: 3 }, rot('Medio', 2), { sel: `${DLG} .lb-aplica`, n: 3, pos: 'nw' }] });
  });

  /* ---------- 10 · Administración ---------- */
  await A.ir('adm-soc'); await A.pantalla('06-societario', { alto: 900 });
  await A.ir('adm-con'); await A.pantalla('06-contratos', { alto: 900 });
  if (quiere('06-estado')) {
    const QUE = 'Mantenimiento de surtidores';
    await p.evaluate((que) => { const w = document.querySelector('#adm-con .sp-tw'); if (w) w.scrollLeft = 99999; const tr = [...document.querySelectorAll('#adm-con tbody tr')].find((x) => x.textContent.includes(que)); if (tr) { const r = tr.getBoundingClientRect(); window.scrollBy(0, r.top - 300); } }, QUE);
    await p.waitForTimeout(300);
    await A.clic({ sel: '#adm-con tbody tr', tiene: QUE, dentro: '.gs-act-estado' }, 600);
    await A.recorte('06-estado', [{ sel: '#adm-con tbody tr', tiene: QUE }, '.gs-pop'], { pad: 12, fijo: true, limite: '#adm-con .sp-tw', marcas: [{ sel: '#adm-con tbody tr', tiene: QUE, dentro: '.gs-act-estado', n: 1, pos: 'n' }, { sel: '.gs-pop', n: 2, pos: 'nw' }] });
    await A.clic({ sel: '#adm-con tbody tr', tiene: QUE, dentro: '.gs-act-estado' }, 300);
    await p.evaluate(() => { document.querySelectorAll('.gs-pop').forEach((x) => x.remove()); const w = document.querySelector('#adm-con .sp-tw'); if (w) w.scrollLeft = 0; });
  }
  await A.ir('adm-seg'); await A.pantalla('06-seguros', { alto: 900 });
  await ventana('06-form-poliza', async () => {
    await V.boton('adm-seg', 'Cargar póliza');
    await V.tercero('Aseguradora del Centro SA'); await V.llenar([['Número de póliza', 'RC-310044'], ['Ramo', 'Responsabilidad civil'], ['Qué asegura', 'Estación']]);
    await V.casilla('Tolosa');
    await V.llenar([['Vigencia desde', hoy], ['Vigencia hasta', dia(365)], ['Prima total', 960000], ['Cantidad de cuotas', 4], ['Vence la primera', dia(10)], ['Responsable', 'Pablo Sosa']]);
    await p.waitForTimeout(300);
    await A.recorte('06-form-poliza', DLG, { maxAlto: 1300, marcas: [{ sel: `${DLG} .lb-tercero`, n: 1, pos: 'ne', g: 3 }, rot('Ramo', 2), rot('Vigencia desde', 3), rot('Prima total', 4), { sel: `${DLG} .lb-suma`, n: 5, pos: 'nw' }] });
  });
  await A.ir('adm-hab'); await A.pantalla('06-habilitaciones', { alto: 900 });
  await A.ir('adm-venc'); await A.pantalla('06-vencimientos', { alto: 1000 });

  /* ---------- 7 · Órdenes de Trabajo ---------- */
  await A.ir('ot-tablero'); await A.pantalla('07-ot-tablero', { alto: 800 });
  await A.ir('ot-ordenes'); await A.pantalla('07-ordenes', { alto: 800 });
  await ventana('07-form-ot', async () => {
    await V.boton('ot-ordenes', 'Nueva orden');
    await V.llenar([['Título', 'Reparar la iluminación de la isla 2'], ['Tipo', 'Mantenimiento correctivo'], ['Es de', 'Estación'], ['Estación', 'YPF'], ['Sector o equipo', 'Instalación eléctrica'], ['Prioridad', 'Alta'], ['Responsable', 'Sergio Maldonado'], ['Fecha límite', dia(5)], ['Descripción', 'Dos reflectores de la isla 2 no encienden']]);
    await A.recorte('07-form-ot', DLG, { maxAlto: 1200, marcas: [rot('Tipo', 1), rot('Es de', 2), rot('Sector o equipo', 3), rot('Prioridad', 4)] });
  });
  await ventana('07-finalizar', async () => {
    await V.botonFila('ot-ordenes', 'Cambio de cubiertas', 'Finalizar');
    await V.llenar([['Trabajo realizado', 'Se cambiaron las dos cubiertas traseras y se alineó'], ['Costo real', 0]]);
    await A.recorte('07-finalizar', DLG, { maxAlto: 1100 });
  });

  /* ---------- 8 · Clientes y Proveedores ---------- */
  const leyenda = (form, txt, n, pos) => ({ sel: `#${form} fieldset`, tiene: txt, n, pos: pos || 'ne' });
  await A.ir('adm-cli'); await A.pantalla('08-clientes', { alto: 1080, marcas: [{ sel: '#adm-cli .crm-segs', n: 1, pos: 'nw' }] });
  await A.form('form-cli', { razon_social: 'Áridos del Sur SRL', condicion_iva: 'Responsable inscripto', cuit: '30-71633445-0', estaciones: ['shell', 'tolosa'], contacto: 'Mariana Luque', telefono: '221 555 0298', email: 'compras@aridosdelsur.example', cta_cte: 'Sí', limite_credito: 8000000, plazo_pago: 15, patentes: 'AE733KP, AG051MB' });
  await A.recorte('08-form-cliente', '#form-cli', { maxAlto: 640, marcas: [campo('form-cli', 'Razón social', 1), campo('form-cli', 'Condición de IVA', 2), campo('form-cli', 'CUIT', 3), leyenda('form-cli', 'Estaciones en las que opera', 4), campo('form-cli', 'Cuenta corriente habilitada', 5)] });
  await A.plegar('form-cli');
  if (quiere('08-ficha-cliente')) {
    await A.clic({ sel: '#adm-cli tbody[data-ds] tr td:first-child', i: 1 }, 800);
    await A.pantalla('08-ficha-cliente', { marcas: [{ sel: '.cf-panel button', txt: 'Nueva factura', n: 1, pos: 'n' }, { sel: '.cf-panel button', txt: 'Registrar gestión', n: 2, pos: 'n' }, { sel: '.cf-panel button', txt: 'Recordar deuda', n: 3, pos: 's' }, { sel: '.cf-panel button', txt: 'Estado de cuenta', n: 4, pos: 's' }, { sel: '.cf-panel button', txt: 'Cobrar', n: 5, pos: 'e' }] });
    await A.clic('.cf-panel .cf-x', 400);
  }
  await A.ir('adm-cli');
  await A.recorte('08-antiguedad', { sel: '#adm-cli .sp-card', tiene: 'Antigüedad de la deuda de clientes' }, { maxAlto: 520 });
  await A.ir('adm-prov'); await A.pantalla('08-proveedores', { alto: 900 });
  await A.form('form-prv', { razon_social: 'Neumáticos del Oeste SRL', condicion_iva: 'Responsable inscripto', cuit: '30-71512345-2', rubros: ['Mantenimiento'], estaciones: ['shell', 'ypf', 'tolosa', 'olmos'], contacto: 'Gabriel Ibáñez', telefono: '221 555 0199', email: 'ventas@neumaticosdeloeste.example', plazo_pago: 30, medio_pago: 'Transferencia' });
  await A.recorte('08-form-proveedor', '#form-prv', { maxAlto: 760, marcas: [campo('form-prv', 'Razón social', 1), campo('form-prv', 'CUIT', 2), leyenda('form-prv', 'Rubros que provee', 3), leyenda('form-prv', 'Estaciones que abastece', 4), leyenda('form-prv', 'Datos para transferir', 5)] });
  await A.plegar('form-prv');
  if (quiere('08-cbu')) {
    // la confirmación reforzada: se edita un proveedor que ya tiene alias, se le cambia y se cancela (no se guarda nada)
    const id = await p.evaluate(() => { const r = [...document.querySelectorAll('#tabla-prv tbody tr[data-key]')].find((t) => /Distribuidora del Sur SA/.test(t.textContent)); return r ? decodeURIComponent(r.dataset.key) : ''; });
    if (!id) fallas.push('08-cbu: no se encontró el proveedor con alias');
    else {
      await p.evaluate((i) => window.ERP.editores.proveedores({ id: i }), id); await p.waitForTimeout(400);
      await p.evaluate(() => { const x = document.getElementById('form-prv').elements.alias; x.value = 'DISTRI.SUR.NUEVA'; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('form-prv').requestSubmit(); });
      await p.waitForSelector('dialog.cf-dlg[open] .cf-tilde', { timeout: 8000 }).catch(() => fallas.push('08-cbu: no se abrió la confirmación reforzada'));
      await A.recorte('08-cbu', 'dialog.cf-dlg', { pad: 26, marcas: [{ sel: 'dialog.cf-dlg .cf-cambios', n: 1, pos: 'w' }, { sel: 'dialog.cf-dlg .cf-tilde', n: 2, pos: 'w' }] });
      await p.click('dialog.cf-dlg .cf-no').catch(() => {}); await p.waitForTimeout(300);
      await A.plegar('form-prv');
    }
  }
  await A.ir('prov-pend'); await A.pantalla('08-sin-vincular', { alto: 900 });
  await A.ir('prov-ctas'); await A.pantalla('08-ctas-proveedores', { alto: 800 });
  await A.ir('cli-ctas'); await abrirGrupo('cli-ctas', 'Constructora'); await A.pantalla('08-ctas-clientes', { alto: 1000 });
  await ventana('08-form-cobro', async () => {
    await V.boton('cli-ctas', 'Registrar un cobro'); await V.tercero('Transportes El Cóndor SA');
    await V.aplicar('00004521', 4000000); await V.llenar([['Medio', 'Cheque'], ['Referencia', '70114826']]);
    await A.recorte('08-form-cobro', DLG, { maxAlto: 1000, marcas: [{ sel: `${DLG} .lb-tercero`, n: 1, pos: 'ne', g: 3 }, rot('Medio', 2), { sel: `${DLG} .lb-aplica`, n: 3, pos: 'nw' }, rot('Importe del cobro', 4)] });
  });

  /* ---------- 9 · Recursos humanos ---------- */
  await A.ir('rrhh-tablero'); await A.pantalla('09-tablero', { alto: 800 });
  await A.ir('rrhh-costo'); await A.pantalla('09-recibos', { alto: 1000, marcas: [{ sel: '#rrhh-costo .rh-vistas', n: 1, pos: 'nw' }, { sel: '#rrhh-costo .lb-barra', n: 2, pos: 'ne' }, { sel: '#rrhh-costo button', txt: 'Carga en lote', n: 3, pos: 'n' }, { sel: '#rrhh-costo button', txt: 'Subir', n: 4, pos: 'w' }] });
  await ventana('09-form-recibo', async () => {
    await p.locator('#rrhh-costo button', { hasText: 'Subir recibo' }).first().click(); await p.waitForTimeout(400);
    const d = 'dialog.lb-dlg[open]';
    await p.locator(`${d} input[type=file]`).setInputFiles({ name: 'recibo_ejemplo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
    const num = async (rot, v) => p.locator(`${d} label`, { hasText: rot }).locator('input').fill(String(v));
    await num('Remuneración bruta', 1250000); await num('Descuentos', 212500); await num('Neto a pagar', 1037500); await num('Aportes y contribuciones', 300000);
    await A.recorte('09-form-recibo', d, { maxAlto: 1100, marcas: [rot('Período (mes y año)', 1), rot('Tipo de liquidación', 2), rot('Empleado', 3), rot('Archivo del recibo', 4), rot('Neto a pagar', 5)] });
  });
  await p.locator('#rrhh-costo .rh-vistas button', { hasText: 'Matriz anual' }).click(); await p.waitForTimeout(400);
  await A.pantalla('09-matriz', { alto: 900 });
  await p.locator('#rrhh-costo .rh-vistas button', { hasText: 'Costo laboral' }).click(); await p.waitForTimeout(400);
  await A.pantalla('09-costo', { alto: 900 });
  await p.locator('#rrhh-costo .rh-vistas button', { hasText: 'Recibos del mes' }).click(); await p.waitForTimeout(200);
  await A.ir('gas-res'); await A.recorte('09-gastos-haberes', '#gas-haberes', { maxAlto: 520 });
  await A.ir('rrhh-leg'); await A.pantalla('09-legajos', { alto: 900 });
  await A.form('form-legajo', { nombre: 'Agustina', apellido: 'Moreno', dni: '38450112', fecha_nac: '1995-04-22', fecha_ingreso: hoy, puesto: 'Playera', sector: 'Playa', estacion: 'Shell', contratacion: 'Tiempo indeterminado', remuneracion: 1150000, estado: 'Activo', telefono: '221 555 0412' });
  await A.recorte('09-form-legajo', '#form-legajo', { maxAlto: 620, marcas: [campo('form-legajo', 'Nombre', 1), campo('form-legajo', 'Fecha de nacimiento', 2), campo('form-legajo', 'Estación', 3), campo('form-legajo', 'Tipo de contratación', 4), campo('form-legajo', 'Estado laboral', 5)] });
  await A.plegar('form-legajo');
  await A.ir('rrhh-cumple'); await A.pantalla('09-cumple', { alto: 1000 });

  /* ---------- 7 · Flota y Vehículos ---------- */
  await A.ir('flota-unid'); await A.pantalla('10-flota', { alto: 900 });
  if (quiere('10-ficha')) {
    await alta();
    await p.locator('#flota-unid tr').filter({ hasText: 'AC902LM' }).locator('button', { hasText: 'Ficha' }).click(); await p.waitForSelector(DLG); await p.waitForTimeout(400);
    await A.recorte('10-ficha', DLG, { maxAlto: 1100, marcas: [{ sel: `${DLG} .fl-solapas`, n: 1, pos: 'nw' }] });
    await p.locator(`${DLG} .fl-solapas button`, { hasText: 'Seguro' }).click(); await p.waitForTimeout(300);
    await A.recorte('10-ficha-seguro', DLG, { maxAlto: 900 });
    await V.cerrar(); await p.setViewportSize(VP); await p.waitForTimeout(200);
  }
  await A.ir('flota-venc'); await A.pantalla('10-flota-venc', { alto: 900 });
  await A.ir('flota-mant'); await A.pantalla('10-mantenimientos', { alto: 800 });

  /* ---------- 11 · Documentación ---------- */
  await A.ir('docs-fuentes'); await A.pantalla('11-fuentes', { alto: 900 });
  await A.ir('docs-drive', 1200); console.log('DRIVE:', await p.evaluate(() => [...new Set([...document.querySelectorAll('#docs-drive button')].map((b) => String(b.className)))].join(' | ')));
  await A.pantalla('11-drive', { alto: 1080, marcas: [{ sel: '#docs-drive button', txt: 'Extractos bancarios', n: 1, pos: 'n' }, { sel: '#drive-q', n: 2, pos: 'e' }] });
  await A.recorte('11-carpetas', { sel: '#docs-drive .sp-card, #docs-drive .gs-parte', tiene: 'Estructura de carpetas' }, { maxAlto: 520 });
  await A.ir('teso-caja');
  await A.recorte('11-drive-modulo', { sel: '#teso-caja .gs-drive-mod' }, { maxAlto: 360 });

  /* ---------- 12 · Configuración ---------- */
  await A.ir('adm-config', 1500);
  const parteCfg = (t, i) => ({ sel: '#adm-config .gs-parte, #adm-config .sp-card', tiene: t, i: i || 0 });
  await A.recorte('12-control', { sel: '#adm-config h2', txt: 'Control de datos', sig: 1 }, { maxAlto: 420 });
  await A.recorte('12-avisos', { sel: '#form-avisos' }, { maxAlto: 620 });
  await A.recorte('12-usuarios', { sel: '#adm-config h2', txt: 'Usuarios y permisos', sig: 2 }, { maxAlto: 700, marcas: [{ sel: '#us-card select', i: 0, n: 1, pos: 'n' }, { sel: '#adm-config button', txt: 'Contraseña provisoria', n: 2, pos: 'n' }, { sel: '#adm-config button', txt: 'Desactivar', n: 3, pos: 'n' }, { sel: '#us-nuevo', n: 4, pos: 'nw' }] });
  /* ---------- otros perfiles ---------- */
  // Van antes de generar la contraseña provisoria de Martín Paz: después de eso, su usuario entra obligado a cambiarla.
  for (const [usuario, nombre, sec] of [['martin', '12-perfil-tesoreria', 'caja-ventas'], ['sofia', '12-perfil-rrhh', null], ['diego', '12-perfil-consulta', 'adm-fac'], ['gabriel', '09-contador', null]]) {
    if (!quiere(nombre)) continue;
    const T = await sesion(usuario);
    if (sec) await T.ir(sec); else await T.inicio();
    await T.pantalla(nombre, { alto: 760 });
    await T.cerrar();
  }
  if (quiere('12-provisoria')) {
    try {
      // a una persona sin acceso a Black Edition: la de alguien con acceso la genera solo otra persona con acceso
      const fila = p.locator('#us-filas tr', { hasText: 'Martín Paz' });
      await fila.getByRole('button', { name: 'Contraseña provisoria' }).click(); await p.waitForTimeout(300);
      await p.waitForSelector('dialog.cf-dlg[open]', { timeout: 5000 }); await p.click('dialog.cf-dlg .cf-si');
      await p.waitForSelector('#us-clave-box:not([hidden])', { timeout: 20000 });
      await A.recorte('12-provisoria', '#us-clave-box', { pad: 10, marcas: [{ sel: '#us-clave', n: 1, pos: 'e' }, { sel: '#us-clave-ok', n: 2, pos: 'e' }] });
      await p.click('#us-clave-ok');
    } catch (e) { fallas.push(`12-provisoria: ${e.message.split('\n')[0]}`); }
  }
  await A.recorte('12-permisos', { sel: '#adm-config h2', txt: 'Qué puede cada perfil', sig: 1 }, { maxAlto: 620, ancho: 2480 });
  await A.recorte('12-drive', { sel: '#adm-config h2', txt: 'Google Drive', sig: 1 }, { maxAlto: 300 });
  await A.recorte('12-planillas', { sel: '#adm-config h2', txt: 'Planillas vinculadas', sig: 1 }, { maxAlto: 420 });
  await A.recorte('12-ia', { sel: '#adm-config h2', txt: 'Lectura de comprobantes con IA', sig: 1 }, { maxAlto: 420 });
  await A.recorte('12-respaldos', { sel: '#adm-config > div', tiene: 'Hacer un respaldo ahora' }, { maxAlto: 196, marcas: [{ sel: '#adm-config button', txt: 'Hacer un respaldo ahora', n: 1, pos: 'n' }, { sel: '#adm-config button', txt: 'Bajar el último respaldo', n: 2, pos: 'n' }, { sel: '#adm-config button', txt: 'Descargar copia completa', n: 3, pos: 'n' }] });
  // la tarjeta del resumen para GSala Finanzas, tal como viene (apagada): no se genera ninguna clave
  await A.recorte('12-resumen-gsala', '#vd-resumen', { maxAlto: 420 });
  await A.ir('adm-datos', 1200); await A.pantalla('12-anulados', { alto: 900 });
  await A.ir('adm-notif'); await A.pantalla('12-notificaciones', { alto: 900, marcas: [{ sel: '#adm-notif select', i: 0, n: 1, pos: 'n' }, { sel: '#adm-notif button', txt: 'Ir al registro', n: 2, pos: 'n' }, { sel: '#adm-notif button', txt: 'En proceso', n: 3, pos: 'n' }, { sel: '#adm-notif button', txt: 'Resuelta', n: 4, pos: 'n' }] });
  await A.ir('adm-hist', 1500); await A.pantalla('12-historial', { alto: 800 });
  // La «Auditoría del servidor» no se captura: en el emulador local figura un usuario técnico en lugar de la persona.
  await A.cerrar();

  if (quiere('03-celular')) {
    const M = await sesion('laura', { vp: { width: 390, height: 800 }, escala: 3, movil: true });
    await M.pantalla('03-celular');
    await M.cerrar();
  }

  await navegador.close();
  console.log(`\n${hechas.length} capturas en ${OUT}`);
  if (fallas.length) console.log(`PENDIENTES (${fallas.length}):\n - ${fallas.join('\n - ')}`);
  if (errores.length) console.log(`ERRORES DE PÁGINA:\n - ${[...new Set(errores)].slice(0, 6).join('\n - ')}`);
  process.exit(errores.length ? 1 : 0);
})().catch((e) => { console.error('FALLÓ:', e.message); process.exit(1); });
