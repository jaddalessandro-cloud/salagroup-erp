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
      const host = document.querySelector('dialog[open]') || document.body;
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
  const MARCAS_DASH = [{ sel: '.md > *', i: 0, n: 1, pos: 'nw' }, { sel: '.md > *', i: 1, n: 2, pos: 'nw' }, { sel: '.md-fila > *', i: 0, n: 3, pos: 'nw' }, { sel: '.md-fila > *', i: 1, n: 4, pos: 'nw' }, { sel: '#kpis-dash', n: 5, pos: 'nw' }];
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

  /* ================= sesión de la persona administradora ================= */
  const A = await sesion('laura');
  const p = A.p;
  await A.unidad('grupo');

  /* ---------- 3 · Navegación ---------- */
  await A.ir('dash-resultados');
  await A.pantalla('03-pantalla', { marcas: [{ sel: '#menu .gs-nav, #menu nav', n: 1, pos: 'e' }, { sel: '.su-units', n: 2, pos: 's' }, { sel: '.r-buscar', n: 3, pos: 's' }, { sel: '.r-nuevo', n: 4, pos: 's' }, { sel: '#btn-notif', n: 5, pos: 'sw' }, { sel: '#buscar', n: 6, pos: 'e', g: 6 }, { sel: '.gs-cuenta', n: 7, pos: 'e' }] });
  await A.recorte('02-cuenta', '.gs-cuenta', { pad: 16, marcas: [{ sel: '#cta-quien', n: 1, pos: 'e' }, { sel: '#btn-tema', n: 2, pos: 'e' }, { sel: '#btn-clave', n: 3, pos: 'e' }, { sel: '#btn-salir', n: 4, pos: 'e' }] });
  if (quiere('02-cambiar')) {
    await p.click('#btn-clave'); await p.waitForSelector('#ac-clave:not([hidden])'); await p.waitForTimeout(400);
    await A.recorte('02-cambiar', '#ac-clave', { pad: 40 });
    await p.click('#c-cancelar'); await p.waitForTimeout(400);
  }
  if (quiere('03-menu')) {
    await A.clic({ sel: '#menu .sp-tab', txt: 'Tesorería' });
    await A.recorte('03-menu', '#menu', { pad: 0, maxAlto: 700, marcas: [{ sel: '#menu .sp-tab', txt: 'Tesorería', n: 1, pos: 'e' }, { sel: '#menu .gs-subnav-btn', txt: 'Préstamos', n: 2, pos: 'e' }, { sel: '#menu .gs-side-colapsar, #menu [aria-label*="menú"], #btn-menu', n: 3, pos: 'w' }] });
    await A.ir('dash-resultados');
  }
  if (quiere('03-buscar')) {
    await p.click('.r-buscar'); await p.waitForTimeout(350); await p.keyboard.type('cheq'); await p.waitForTimeout(350);
    await A.recorte('03-buscar', '.r-paleta-caja', { pad: 26 });
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
  }
  if (quiere('03-nueva')) {
    await p.click('.r-nuevo'); await p.waitForTimeout(350);
    await A.recorte('03-nueva', ['.r-nuevo-w', '.r-nuevo-menu'], { pad: 18, marcas: [{ sel: '.r-nuevo-op', txt: 'Subir un documento', n: 1, pos: 'w' }, { sel: '.r-nuevo-op', txt: 'Factura', n: 2, pos: 'w' }] });
    await p.click('h1'); await p.waitForTimeout(250);
  }
  if (quiere('03-avisos')) {
    await p.click('#btn-notif'); await p.waitForTimeout(450);
    await A.recorte('03-avisos', ['#btn-notif', '#panel-notif'], { pad: 14, maxAlto: 560 });
    await p.click('#btn-notif'); await p.waitForTimeout(250);
  }
  if (quiere('03-unidad')) {
    await A.unidad('shell'); await A.ir('dash-resultados');
    await A.pantalla('03-unidad', { marcas: [{ sel: '.gs-est[data-est="shell"]', n: 1, pos: 's' }, { sel: '#erp h1', n: 2, pos: 'e' }] });
    await A.unidad('grupo');
  }
  await A.ir('fin-resultados');
  await A.recorte('03-fechas', '#filtros', { pad: 14, marcas: [{ sel: '#filtros input', i: 0, n: 1, pos: 'n' }, { sel: '#filtros input', i: 1, n: 2, pos: 'n' }, { sel: '#filtros button', txt: 'TODO', n: 3, pos: 'n' }, { sel: '#filtros button', txt: '2026', n: 4, pos: 'n' }, { sel: '#filtros button', txt: 'Mar', n: 5, pos: 'n' }] });
  await A.ir('adm-fac');
  await A.recorte('03-tabla', '#adm-fac .sp-tw', { maxAlto: 430, marcas: [{ sel: '#adm-fac .gs-tools input', n: 1, pos: 'n' }, { sel: '#adm-fac .gs-tools select', n: 2, pos: 'n' }, { sel: '#adm-fac .gs-tools button', txt: 'Excel', n: 3, pos: 'n' }, { sel: '#adm-fac .gs-tools button', txt: 'PDF', n: 4, pos: 'n' }, { sel: '#adm-fac tbody tr:nth-child(2) td:first-child', n: 5, pos: 'w' }] });
  if (quiere('03-acciones')) {
    await p.evaluate(() => { const w = document.querySelector('#adm-fac .sp-tw'); if (w) w.scrollLeft = 99999; });
    const fp = '#adm-fac tbody tr:has(.ci-pagar)';
    await A.recorte('03-acciones', '#adm-fac .sp-tw table', { maxAlto: 330, pad: 8, limite: '#adm-fac .sp-tw', marcas: [{ sel: `${fp} .gs-st`, n: 1, pos: 'n' }, { sel: `${fp} .ci-pagar`, n: 2, pos: 'n' }, { sel: `${fp} .gs-act-estado`, n: 3, pos: 'n' }, { sel: `${fp} .gs-acciones [title="Editar"], ${fp} .gs-acciones [aria-label="Editar"]`, n: 4, pos: 'n', g: 2 }, { sel: `${fp} .gs-acciones [data-quitar]`, n: 5, pos: 'n', g: 2 }] });
    await p.evaluate(() => { const w = document.querySelector('#adm-fac .sp-tw'); if (w) w.scrollLeft = 0; });
  }
  if (quiere('03-ficha')) {
    await A.clic('#adm-fac tbody[data-ds] tr:nth-child(3) td:first-child', 600);
    await A.recorte('03-ficha', '#ficha', { maxAlto: 620 });
    await A.clic({ sel: '#ficha button', txt: 'Cerrar ficha' });
  }
  await A.ir('caja-ext');
  await A.recorte('03-partes', ['#caja-ext .r-partes', '#parte-teso-extractos h2'], { pad: 12, marcas: [{ sel: '#caja-ext .r-partes', n: 1, pos: 'e' }] });
  if (quiere('03-oscuro')) {
    await A.ir('dash-resultados'); await p.click('#btn-tema'); await p.waitForTimeout(700);
    await A.pantalla('03-oscuro');
    await p.click('#btn-tema'); await p.waitForTimeout(500);
  }

  /* ---------- 1 y 3 · Dashboard ---------- */
  await A.ir('dash-resultados');
  console.log('DASH:', await p.evaluate(() => [...document.querySelectorAll('.md > *, .md > * > *')].filter((e) => e.offsetParent).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).replace(/ /g, '.')}`).slice(0, 30).join(' | ')));
  await A.pantalla('03-dashboard', { alto: 1000, marcas: MARCAS_DASH });

  /* ---------- 4 · Finanzas ---------- */
  await A.ir('fin-tablero'); await A.pantalla('04-tablero', { alto: 1080 });
  await A.ir('fin-resultados'); await A.pantalla('04-resultados', { alto: 1100 });
  await A.clic({ sel: '#fin-resultados .r-parte', txt: 'Balance certificado' }, 900);
  await A.recorte('04-balance', { sel: '#fin-resultados .gs-parte', tiene: 'Balance certificado 2025' }, { maxAlto: 760 });
  await A.ir('fin-egresos'); await A.pantalla('04-egresos', { alto: 1000 });
  await A.recorte('04-egresos-lista', '#fin-egresos .sp-card:has(tbody[data-ds])', { maxAlto: 430 });
  await A.form('form-egr', { fecha: hoy, concepto: 'Reparación del compresor de aire', categoria: 'Mantenimiento', beneficiario: 'Mantenimiento Industrial Tandil SRL', medio: 'Transferencia', banco: 'Banco Federal', estacion: 'Tolosa', estado: 'Pagado', neto: 1280000, iva: 268800 });
  await A.recorte('04-form-egreso', '#form-egr', { maxAlto: 640, marcas: [boton('form-egr', 'Completar desde', 1, 'ne'), campo('form-egr', 'Fecha', 2), campo('form-egr', 'Concepto', 3), campo('form-egr', 'Categoría', 4), campo('form-egr', 'Medio de pago', 5), campo('form-egr', 'Estado del pago', 6), campo('form-egr', 'Vincula a', 7), campo('form-egr', 'Subtotal', 8)] });
  if (quiere('03-cuadro')) {
    // el cuadro único de confirmación: se abre al guardar y se cancela (no se carga nada)
    await p.evaluate(() => document.getElementById('form-egr').requestSubmit()); await p.waitForSelector('dialog.cf-dlg[open]', { timeout: 8000 }).catch(() => fallas.push('03-cuadro: no se abrió el cuadro'));
    await A.recorte('03-cuadro', 'dialog.cf-dlg', { pad: 26, marcas: [{ sel: 'dialog.cf-dlg .cf-accion', n: 1, pos: 'w' }, { sel: 'dialog.cf-dlg .cf-reg', n: 2, pos: 'w' }, { sel: 'dialog.cf-dlg .cf-cons', n: 3, pos: 'w' }, { sel: 'dialog.cf-dlg .cf-pie', n: 4, pos: 'w' }] });
    await p.click('dialog.cf-dlg .cf-no').catch(() => {}); await p.waitForTimeout(300);
  }
  if (quiere('03-reparto')) {
    // reparto entre estaciones: Tolosa y Olmos en partes iguales
    await p.evaluate(() => {
      const f = document.getElementById('form-egr'); const sel = f.elements.estacion;
      const o = [...sel.options].find((x) => /varias/i.test(x.textContent)); if (o) { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      f.querySelectorAll('.imp-caja input[data-imp="est"]').forEach((c) => { const on = ['tolosa', 'olmos'].includes(c.value); if (c.checked !== on) { c.checked = on; c.dispatchEvent(new Event('change', { bubbles: true })); } });
      const iguales = f.querySelector('.imp-caja .imp-modo[data-modo="iguales"]'); if (iguales) iguales.click();
    });
    await p.waitForTimeout(350);
    await A.recorte('03-reparto', '#form-egr .imp-caja', { pad: 18, arriba: 160 });
  }
  await A.plegar('form-egr');
  if (quiere('03-cuadro-anular')) {
    // anular: el cuadro pide el motivo; se cancela (no se anula nada)
    const b = p.locator('#fin-egresos tbody[data-ds] button[data-quitar="anular"]').first();
    if (await b.count()) {
      await b.click(); await p.waitForSelector('dialog.cf-dlg[open]', { timeout: 8000 }).catch(() => fallas.push('03-cuadro-anular: no se abrió el cuadro'));
      await p.fill('dialog.cf-dlg textarea[name="motivo"]', 'Cargado dos veces: es el mismo gasto que el egreso anterior').catch(() => {});
      await A.recorte('03-cuadro-anular', 'dialog.cf-dlg', { pad: 26, marcas: [{ sel: 'dialog.cf-dlg .cf-motivo', n: 1, pos: 'w' }, { sel: 'dialog.cf-dlg .cf-no', n: 2, pos: 's' }] });
      await p.click('dialog.cf-dlg .cf-no').catch(() => {}); await p.waitForTimeout(300);
    } else fallas.push('03-cuadro-anular: no hay un egreso para anular');
  }

  await A.ir('fin-planes'); await A.pantalla('04-planes', { alto: 1080 });
  await A.recorte('04-planes-propios', [{ sel: '#fin-planes h2', txt: 'Planes de pago propios' }, '#fin-planes .sp-card:has(.gs-link)'], { maxAlto: 420 });
  await A.form('form-plan', { nombre: 'Acuerdo por servicio de limpieza', tipo: 'Acuerdo de pago', acreedor: 'Limpieza Integral Plata SA', estacion: 'Grupo', capital: 3600000, interes_total: 180000, cuotas_n: 6, primer_vencimiento: dia(20), frecuencia: 'Mensual' });
  await A.recorte('04-form-plan', '#form-plan', { maxAlto: 620, marcas: [campo('form-plan', 'Nombre del plan', 1), campo('form-plan', 'Capital', 2), campo('form-plan', 'Intereses totales', 3), campo('form-plan', 'Cantidad de cuotas', 4), campo('form-plan', 'Primer vencimiento', 5), boton('form-plan', 'Guardar', 6, 'ne')] });
  await A.plegar('form-plan');
  if (quiere('04-plan-ficha')) {
    await A.clic({ sel: '#fin-planes .gs-link', txt: 'Financiación de cartelería' }, 800);
    await A.recorte('04-plan-ficha', { sel: '#fin-planes .sp-gap', tiene: 'Reprogramar' }, { maxAlto: 520, ancho: 1560, marcas: [{ sel: '#fin-planes .sp-gap button', txt: 'Registrar pago', n: 1, pos: 'n' }, { sel: '#fin-planes .sp-gap button', txt: 'Reprogramar', n: 2, pos: 'n' }] });
  }
  await A.ir('fin-ctas'); await A.pantalla('04-ctas');
  if (quiere('13-cobro')) {
    await A.ir('adm-fac');
    if (await A.clic({ sel: '#adm-fac tbody tr', tiene: '0010-00004521', dentro: '.ci-pagar' }, 700)) {
      await A.recorte('13-cobro', 'dialog.ci-dlg', { pad: 26, marcas: [{ sel: 'dialog.ci-dlg input[type="date"]', n: 1, pos: 'w' }, { sel: 'dialog.ci-dlg select', n: 2, pos: 'e' }, { sel: 'dialog.ci-dlg button[type=submit]', n: 3, pos: 'w' }] });
      await A.clic('dialog.ci-dlg .cf-x');
    }
    await A.ir('fin-ctas');
  }
  await A.form('form-cuentas', { tipo: 'Cobrar', tercero: 'Transportes El Cóndor SA', comprobante: 'Remitos 3301 a 3318', estacion: 'Shell', fecha: hoy, vencimiento: dia(15), neto: 2950000 });
  await A.recorte('04-form-cuenta', '#form-cuentas', { maxAlto: 560, marcas: [campo('form-cuentas', 'Tipo', 1), campo('form-cuentas', 'Cliente o proveedor', 2), campo('form-cuentas', 'Vencimiento', 3), campo('form-cuentas', 'Subtotal', 4)] });
  await A.plegar('form-cuentas');

  /* ---------- 5 · Tesorería ---------- */
  await A.ir('teso-dash'); await A.pantalla('05-dashboard', { alto: 1300 });
  await p.evaluate(() => { const d = document.getElementById('tg-detalle'); if (d) d.open = true; }); await p.waitForTimeout(600);
  await A.recorte('05-posicion', { sel: '#parte-teso-pos' }, { maxAlto: 520 });
  await A.recorte('05-flujo', { sel: '#parte-teso-flujo' }, { maxAlto: 980, marcas: [{ sel: '#teso-dash [data-flujo]', txt: 'Día', n: 1, pos: 'n' }, { sel: '#teso-dash [data-flujo]', txt: 'Semana', n: 2, pos: 'n' }, { sel: '#teso-dash [data-flujo]', txt: 'Mes', n: 3, pos: 'n' }] });
  await p.evaluate(() => { const d = document.getElementById('tg-detalle'); if (d) d.open = false; });
  await A.ir('teso-bancos'); await A.pantalla('05-bancos', { alto: 1100 });
  await A.ir('teso-prest'); await A.pantalla('05-prestamos', { alto: 1080 });
  await A.recorte('05-prestamos-lista', { sel: '#teso-prest .pmv-todos', tiene: 'Todos los préstamos' }, { maxAlto: 640 });
  if (quiere('05-prestamo') || quiere('05-pagar-cuota')) {
    const id = await p.evaluate(() => { const r = (window.dash.data('prestamos').data || []).find((x) => /Capital de trabajo/.test(x.descripcion)); return r && r.id; });
    await p.evaluate((x) => window.ERP.verPrestamo(x), id); await p.waitForTimeout(700);
    await A.recorte('05-prestamo', '[data-draw="pmo_ficha"]', { maxAlto: 900, marcas: [{ sel: '[data-draw="pmo_ficha"] button', txt: 'Pagar cuota', n: 1, pos: 'n' }, { sel: '[data-draw="pmo_ficha"] button', txt: 'Anular el último pago', n: 2, pos: 'n' }] });
    if (await A.clic({ sel: '[data-draw="pmo_ficha"] button', txt: 'Pagar cuota' }, 600)) {
      await A.recorte('05-pagar-cuota', 'dialog.ci-dlg', { pad: 26, marcas: [{ sel: 'dialog.ci-dlg input[name="monto"]', n: 1, pos: 'w' }, { sel: 'dialog.ci-dlg input[name="fecha"]', n: 2, pos: 'w' }, { sel: 'dialog.ci-dlg select[name="medio"]', n: 3, pos: 'w' }, { sel: 'dialog.ci-dlg button[type=submit]', n: 4, pos: 'w' }] });
      await A.clic('dialog.ci-dlg .cf-x');
    }
  }
  await A.ir('teso-prest');
  await A.form('form-pmo', { banco: 'Banco Federal', estacion: 'Shell', descripcion: 'Compra de camioneta', tipo: 'Amortizable', capital: 48000000, moneda: 'ARS', sistema: 'Francés', cuotas_n: 24, tna: 42, tasa_tipo: 'Fija', frecuencia: 'Mensual', desembolso: hoy, primer_vencimiento: dia(30), dato: 'Real', fuente: 'Contrato' });
  await A.recorte('05-form-prestamo', '#form-pmo', { maxAlto: 620, marcas: [campo('form-pmo', 'Banco', 1), campo('form-pmo', 'Capital', 2), campo('form-pmo', 'Sistema', 3), campo('form-pmo', 'Cantidad de cuotas', 4), campo('form-pmo', 'TNA', 5), campo('form-pmo', 'Primer vencimiento', 6)] });
  await A.plegar('form-pmo');

  await A.ir('teso-acu'); await A.pantalla('05-acuerdos', { alto: 1100 });
  await A.ir('teso-vn'); await A.pantalla('05-valores', { alto: 900 });
  await A.ir('teso-cal'); await A.pantalla('05-calendario', { alto: 1120 });
  await A.ir('fin-chcal'); await A.pantalla('05-cheques', { alto: 1120 });
  await A.recorte('05-cheques-lista', '#tabla-cheques', { maxAlto: 460 });
  console.log('CHEQUES:', await p.evaluate(() => [...document.querySelectorAll('#fin-chcal .sp-card')].filter((e) => e.offsetParent).map((e) => `${String(e.className).replace(/ /g, '.')}#${e.id}:${e.innerText.replace(/\s+/g, ' ').slice(0, 50)}`).join(' | ')));
  await A.form('form-cheque', { direccion: 'Emitido', estado: 'Emitido', empresa: 'Shell (DSB)', banco: 'Banco del Plata', cuenta: 'CC 0142-7', tipo: 'E-Cheq', numero: '48210950', beneficiario: 'Transportes La Unión SRL', importe: 3320000, moneda: 'ARS', fecha_emision: hoy, fecha_pago: dia(30), concepto: 'Fletes de noviembre' });
  await A.recorte('05-form-cheque', '#form-cheque', { maxAlto: 660, marcas: [campo('form-cheque', 'Tipo de movimiento', 1), campo('form-cheque', 'Estado', 2), campo('form-cheque', 'Empresa', 3), campo('form-cheque', 'Banco', 4), campo('form-cheque', 'Beneficiario', 5), campo('form-cheque', 'Importe', 6), campo('form-cheque', 'Fecha de pago', 7), campo('form-cheque', 'Cantidad de cheques', 8)] });
  await A.plegar('form-cheque');
  await A.ir('teso-caja'); await A.pantalla('05-caja', { alto: 900 });
  await A.form('form-caja', { fecha: hoy, estacion: 'Shell', tipo: 'Depósito en banco', importe: 5800000, responsable: 'Julieta Fernández', concepto: 'Depósito de la recaudación del día' });
  await A.recorte('05-form-caja', '#form-caja', { maxAlto: 480, marcas: [campo('form-caja', 'Fecha', 1), campo('form-caja', 'Estación', 2), campo('form-caja', 'Tipo', 3), campo('form-caja', 'Importe', 4), boton('form-caja', 'Guardar', 5, 'ne')] });
  await A.plegar('form-caja');
  // ventas por turno: aviso de carga pendiente, grilla del día y formulario
  await A.ir('caja-ventas');
  await A.pantalla('05-aviso', { alto: 460, marcas: [{ sel: '.tu-aviso', n: 1, pos: 'sw', g: 2 }, { sel: '[data-tu-pend]', i: 0, n: 2, pos: 'e' }] });
  // el día de ayer: turnos cargados y uno que falta (la noche de Olmos)
  await p.evaluate(() => { const b = document.querySelector('#caja-turnos .tu-nav button'); if (b) b.click(); }); await p.waitForTimeout(500);
  await A.recorte('05-turnos', '#caja-turnos', { maxAlto: 640, arriba: 220 });
  await p.evaluate(() => { const b = [...document.querySelectorAll('#caja-turnos .tu-nav button')].find((x) => x.textContent.trim() === 'Hoy'); if (b) b.click(); }); await p.waitForTimeout(300);
  if (quiere('05-form-turno')) {
    await p.evaluate((f) => window.ERP.turnos.abrir({ fecha: f, estacion: 'Shell', turno: 'Mañana' }), hoy); await p.waitForTimeout(500);
    await p.evaluate(() => {
      const d = document.querySelector('dialog.tu-dlg[open]');
      const pon = (x, v) => { if (!x) return; x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); };
      pon(d.querySelector('input[data-producto="Nafta Súper"][data-campo="cantidad"]'), 3120);
      pon(d.querySelector('input[data-producto="Gasoil Evolux / Diesel 500"][data-campo="cantidad"]'), 1280);
      pon(d.querySelector('[name=responsable]'), 'Carlos Benítez');
    }); await p.waitForTimeout(250);
    await A.recorte('05-form-turno', 'dialog.tu-dlg[open]', { maxAlto: 900, marcas: [{ sel: 'dialog.tu-dlg label', txt: 'Fecha', n: 1, g: 3, pos: 'ne' }, { sel: 'dialog.tu-dlg label', txt: 'Turno', n: 2, g: 3, pos: 'ne' }, { sel: 'dialog.tu-dlg th', txt: 'Cantidad', n: 3, g: 3 }, { sel: 'dialog.tu-dlg th', txt: 'Precio por unidad', n: 4, g: 3 }, { sel: 'dialog.tu-dlg .tu-total', n: 5, g: 3 }, { sel: 'dialog.tu-dlg button', txt: 'Guardar turno', n: 6, g: 3 }] });
    await p.evaluate(() => document.querySelectorAll('dialog.tu-dlg').forEach((d) => d.close())); await p.waitForTimeout(200);
  }
  await A.ir('caja-bancos');
  await A.form('form-bco', { banco: 'Banco del Plata', cuenta: 'CC 0142-7', titular: 'Empresa de ejemplo', estacion: 'Shell', moneda: 'ARS', saldo_disponible: 91250000, saldo_contable: 93100000, fecha_actualizacion: hoy });
  await A.recorte('05-form-saldo', '#form-bco', { maxAlto: 480, marcas: [campo('form-bco', 'Banco', 1), campo('form-bco', 'Cuenta', 2), campo('form-bco', 'Saldo disponible', 3), campo('form-bco', 'Fecha de actualización', 4), boton('form-bco', 'Guardar', 5, 'ne')] });
  await A.plegar('form-bco');
  await A.ir('caja-ext'); await A.clic({ sel: '#caja-ext .r-parte', txt: 'Extractos bancarios' }, 900);
  await A.recorte('05-extractos', '#parte-teso-extractos', { maxAlto: 520 });
  await A.clic({ sel: '#caja-ext .r-parte', txt: 'Conciliaciones bancarias' }, 900);
  if (quiere('05-conciliacion')) {
    await p.evaluate(() => { const s = document.querySelector('select[data-draw="sel_extracto"]'); if (s && s.options.length > 1) { s.value = s.options[1].value; s.dispatchEvent(new Event('change', { bubbles: true })); } }); await p.waitForTimeout(700);
    await A.recorte('05-conciliacion', '#parte-teso-conc', { maxAlto: 760, ancho: 1640, marcas: [{ sel: '#form-importar', n: 1, pos: 'nw' }, { sel: 'select[data-draw="sel_extracto"]', n: 2, pos: 'e' }, { sel: '#parte-teso-conc .gs-tiles-s', n: 3, pos: 'nw' }] });
  }

  /* ---------- 6 · Administración ---------- */
  await A.ir('adm-tablero'); await A.pantalla('06-tablero', { alto: 560 });
  await A.ir('adm-prov'); await A.pantalla('06-proveedores', { alto: 900 });
  await A.form('form-prv', { razon_social: 'Neumáticos del Oeste SRL', cuit: '30-71512345-2', rubro: 'Mantenimiento', contacto: 'Gabriel Ibáñez', telefono: '221 555 0199', email: 'ventas@neumaticosdeloeste.example', estacion: 'Grupo', condiciones: '30 días fecha de factura' });
  await A.recorte('06-form-proveedor', '#form-prv', { maxAlto: 520, marcas: [campo('form-prv', 'Razón social', 1), campo('form-prv', 'CUIT', 2), campo('form-prv', 'Rubro', 3), campo('form-prv', 'Condiciones de pago', 4), boton('form-prv', 'Guardar', 5, 'ne')] });
  await A.plegar('form-prv');
  await A.ir('adm-fac'); await A.pantalla('06-facturacion', { alto: 900 });
  await A.form('form-fac', { tipo: 'Recibida', comprobante: 'Factura A', numero: '0003-00001866', tercero: 'Distribuidora del Sur SA', fecha: hoy, vence: dia(15), categoria: 'Compras', estacion: 'Shell', neto: 19850000, iva: 4168500 });
  await A.recorte('06-form-factura', '#form-fac', { maxAlto: 700, marcas: [boton('form-fac', 'Completar desde', 1, 'ne'), campo('form-fac', 'Tipo', 2), campo('form-fac', 'Número', 3), campo('form-fac', 'Proveedor o cliente', 4), campo('form-fac', 'Vencimiento', 5), campo('form-fac', 'Subtotal', 6), campo('form-fac', 'IVA $', 7)] });
  await A.plegar('form-fac');
  if (quiere('06-pagar-factura')) {
    await A.ir('adm-fac');
    if (await A.clic({ sel: '#adm-fac tbody tr', tiene: '0002-00000418', dentro: '.ci-pagar' }, 700)) {
      await p.evaluate(() => { const s = document.querySelector('dialog.ci-dlg select'); if (s) { s.value = [...s.options].find((o) => /cheque/i.test(o.textContent)).value; s.dispatchEvent(new Event('change', { bubbles: true })); } }); await p.waitForTimeout(300);
      await A.recorte('06-pagar-factura', 'dialog.ci-dlg', { pad: 26, marcas: [{ sel: 'dialog.ci-dlg select', n: 1, pos: 'w' }, { sel: 'dialog.ci-dlg label.ci-chq', n: 2, pos: 'w' }, { sel: 'dialog.ci-dlg button[type=submit]', n: 3, pos: 'w' }] });
      await A.clic('dialog.ci-dlg .cf-x');
    }
  }
  if (quiere('06-estado')) {
    await p.evaluate(() => { const w = document.querySelector('#adm-fac .sp-tw'); if (w) w.scrollLeft = 99999; const tr = [...document.querySelectorAll('#adm-fac tbody tr')].find((x) => x.textContent.includes('0004-00000977')); if (tr) { const r = tr.getBoundingClientRect(); window.scrollBy(0, r.top - 300); } });
    await p.waitForTimeout(300);
    await A.clic({ sel: '#adm-fac tbody tr', tiene: '0004-00000977', dentro: '.gs-act-estado' }, 600);
    await A.recorte('06-estado', [{ sel: '#adm-fac tbody tr', tiene: '0004-00000977' }, '.gs-pop'], { pad: 12, fijo: true, limite: '#adm-fac .sp-tw', marcas: [{ sel: '#adm-fac tbody tr', tiene: '0004-00000977', dentro: '.gs-act-estado', n: 1, pos: 'n' }, { sel: '.gs-pop', n: 2, pos: 'nw' }] });
    await A.clic({ sel: '#adm-fac tbody tr', tiene: '0004-00000977', dentro: '.gs-act-estado' }, 300);
    await p.evaluate(() => { document.querySelectorAll('.gs-pop').forEach((x) => x.remove()); const w = document.querySelector('#adm-fac .sp-tw'); if (w) w.scrollLeft = 0; });
  }
  await A.ir('adm-venc'); await A.pantalla('06-vencimientos', { alto: 760 });
  await A.ir('adm-con'); await A.pantalla('06-contratos', { alto: 900 });
  await A.ir('adm-soc'); await A.pantalla('06-societario', { alto: 900 });
  await A.ir('compras-oc'); await A.pantalla('06-compras', { alto: 900 });
  await A.form('form-oc', { numero: 'OC-0044', fecha: hoy, proveedor: 'Lubricantes Pampa SRL', estacion: 'Shell', categoria: 'Lubricantes', concepto: 'Reposición de lubricantes para el lubricentro', moneda: 'ARS', fecha_pago: dia(20), neto: 2640000, iva: 554400, responsable: 'Laura Giménez' });
  await A.recorte('06-form-oc', '#form-oc', { maxAlto: 600, marcas: [campo('form-oc', 'Número de orden', 1), campo('form-oc', 'Proveedor', 2), campo('form-oc', 'Vencimiento del pago', 3), campo('form-oc', 'Subtotal', 4)] });
  await A.plegar('form-oc');
  await A.clic({ sel: '#compras-oc .r-parte', txt: 'Pago a proveedores' }, 900);
  if (quiere('06-form-pago')) {
    await p.evaluate(() => { const f = document.getElementById('form-pago'); if (f.classList.contains('gs-plegado')) { f.querySelector(':scope > h3').click(); f.classList.remove('gs-plegado'); } const s = f.elements.oc_id || f.querySelector('select'); const o = [...s.options].find((x) => /OC-0041/.test(x.textContent)); if (o) { s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); } });
    await p.evaluate(({ hoy }) => { const f = document.getElementById('form-pago'); const pon = (k, v) => { const x = f.elements[k]; if (x) { x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); } }; pon('fecha', hoy); pon('importe', 10000000); pon('medio', 'Transferencia'); pon('banco', 'Banco del Plata'); pon('operacion', 'TRF 00481522'); }, { hoy }); await p.waitForTimeout(300);
    await A.recorte('06-form-pago', '#form-pago', { maxAlto: 520, marcas: [{ sel: '#form-pago label', txt: 'Orden de compra', n: 1, g: 3 }, { sel: '#form-pago label', txt: 'Fecha de pago', n: 2, g: 3 }, { sel: '#form-pago label', txt: 'Importe pagado', n: 3, g: 3 }, { sel: '#form-pago label', txt: 'Medio de pago', n: 4, g: 3 }, boton('form-pago', 'Guardar', 5, 'ne')] });
    await A.recorte('06-pagos', '#parte-compras-pagos', { maxAlto: 900 });
    await A.plegar('form-pago');
  }

  /* ---------- 7 · Operaciones ---------- */
  await A.ir('ope-tablero'); await A.pantalla('07-tablero', { alto: 520 });
  await A.ir('ope-per'); await A.pantalla('07-periodo', { alto: 1000 });
  await A.recorte('07-turnos', '#ope-turnos', { maxAlto: 640, arriba: 220 });
  await A.ir('ope-res'); await A.pantalla('07-volumenes', { alto: 1080 });
  await A.clic({ sel: '#ope-res .r-parte', txt: 'Ventas de un día puntual' }, 900);
  await A.unidad('shell');
  await A.recorte('07-dia-puntual', '#parte-ope-dia', { maxAlto: 760, arriba: 190 });
  await A.unidad('grupo');
  await A.ir('ope-ot'); await A.pantalla('07-ordenes', { alto: 720 });
  await A.form('form-ot', { titulo: 'Reparar la iluminación de la isla 2', tipo: 'Mantenimiento de estación', estacion: 'YPF', responsable: 'Sergio Maldonado', fecha: hoy, vence: dia(5), prioridad: 'Alta', estado: 'Pendiente' });
  await A.recorte('07-form-ot', '#form-ot', { maxAlto: 460 });
  await A.plegar('form-ot');

  /* ---------- 8 · Comercial ---------- */
  await A.ir('com-tablero'); await A.pantalla('08-tablero', { alto: 560 });
  await A.ir('adm-cli'); await A.pantalla('08-clientes', { alto: 1080 });
  if (quiere('08-ficha-cliente')) {
    await A.clic({ sel: '#adm-cli tbody[data-ds] tr td:first-child', i: 1 }, 800);
    await A.pantalla('08-ficha-cliente', { marcas: [{ sel: '.cf-panel button', txt: 'Nueva factura', n: 1, pos: 'n' }, { sel: '.cf-panel button', txt: 'Registrar gestión', n: 2, pos: 'n' }, { sel: '.cf-panel button', txt: 'Recordar deuda', n: 3, pos: 's' }, { sel: '.cf-panel button', txt: 'Estado de cuenta', n: 4, pos: 's' }, { sel: '.cf-panel button', txt: 'Cobrar', n: 5, pos: 'e' }] });
    await A.clic('.cf-panel .cf-x', 400);
  }
  await A.ir('adm-cli');
  await A.recorte('08-antiguedad', { sel: '#adm-cli .sp-card', tiene: 'Antigüedad de la deuda de clientes' }, { maxAlto: 520 });
  await A.ir('com-opor'); await A.pantalla('08-oportunidades', { alto: 760 });
  await A.ir('com-precios'); await A.pantalla('08-precios', { alto: 900 });
  await A.clic({ sel: '#com-precios .r-parte', txt: 'Precios y márgenes por litro' }, 900);
  await A.recorte('08-margenes', { sel: '#com-precios .gs-parte', tiene: 'El costo incluye' }, { maxAlto: 700 });
  await A.ir('com-tienda'); await A.pantalla('08-tienda', { alto: 1000 });
  await A.ir('com-ventas'); await A.pantalla('08-ventas', { alto: 1080 });
  await A.ir('est-comp'); await A.pantalla('08-estaciones', { alto: 1080 });

  /* ---------- 9 · Recursos humanos ---------- */
  await A.ir('rrhh-tablero'); await A.pantalla('09-tablero', { alto: 800 });
  await A.ir('rrhh-costo'); await A.pantalla('09-costo', { alto: 640 });
  await A.ir('rrhh-leg'); await A.pantalla('09-legajos', { alto: 900 });
  await A.form('form-legajo', { nombre: 'Agustina', apellido: 'Moreno', dni: '38450112', fecha_nac: '1995-04-22', fecha_ingreso: hoy, puesto: 'Playera', sector: 'Playa', estacion: 'Shell', contratacion: 'Tiempo indeterminado', remuneracion: 1150000, estado: 'Activo', telefono: '221 555 0412' });
  await A.recorte('09-form-legajo', '#form-legajo', { maxAlto: 620, marcas: [campo('form-legajo', 'Nombre', 1), campo('form-legajo', 'Fecha de nacimiento', 2), campo('form-legajo', 'Estación', 3), campo('form-legajo', 'Tipo de contratación', 4), campo('form-legajo', 'Estado laboral', 5)] });
  await A.plegar('form-legajo');
  await A.ir('rrhh-cumple'); await A.pantalla('09-cumple', { alto: 1000 });

  /* ---------- 10 · Flota y proyectos ---------- */
  await A.ir('flota-unid'); await A.pantalla('10-flota', { alto: 900 });
  await A.clic({ sel: '#flota-unid .r-parte', txt: 'Mantenimientos' }, 900);
  await A.recorte('10-mantenimientos', { sel: '#flota-unid .gs-parte', tiene: 'Registrar un mantenimiento' }, { maxAlto: 620 });
  await A.ir('pry-tablero'); await A.pantalla('10-proyectos', { alto: 1000 });
  await A.clic({ sel: '#pry-tablero .r-parte', txt: 'Proyectos de inversión' }, 900);
  await A.recorte('10-proyectos-lista', { sel: '#pry-tablero .gs-parte', tiene: 'Código' }, { maxAlto: 520 });
  await A.ir('pry-roi'); await A.pantalla('10-roi', { alto: 1100 });

  /* ---------- 11 · Documentación ---------- */
  await A.ir('docs-fuentes'); await A.pantalla('11-fuentes', { alto: 900 });
  await A.ir('docs-drive', 1200); console.log('DRIVE:', await p.evaluate(() => [...new Set([...document.querySelectorAll('#docs-drive button')].map((b) => String(b.className)))].join(' | ')));
  await A.pantalla('11-drive', { alto: 1080, marcas: [{ sel: '#docs-drive button', txt: 'Extractos bancarios', n: 1, pos: 'n' }, { sel: '#drive-q', n: 2, pos: 'e' }] });
  await A.recorte('11-carpetas', { sel: '#docs-drive .sp-card, #docs-drive .gs-parte', tiene: 'Estructura de carpetas' }, { maxAlto: 520 });
  await A.ir('rep-met'); await p.evaluate(() => { const d = document.querySelector('#rep-met details'); if (d) d.open = true; }); await A.pantalla('11-metodologia', { alto: 980 });
  await A.ir('adm-fac');
  await A.recorte('11-foto', '#form-fac', { maxAlto: 96, marcas: [boton('form-fac', 'Completar desde', 1, 'ne')] });
  await A.ir('teso-caja');
  await A.recorte('11-drive-modulo', { sel: '#teso-caja .gs-drive-mod' }, { maxAlto: 360 });

  /* ---------- 12 · Configuración ---------- */
  await A.ir('adm-config', 1500);
  const parteCfg = (t, i) => ({ sel: '#adm-config .gs-parte, #adm-config .sp-card', tiene: t, i: i || 0 });
  await A.recorte('12-control', { sel: '#adm-config h2', txt: 'Control de datos', sig: 1 }, { maxAlto: 420 });
  await A.recorte('12-avisos', { sel: '#form-avisos' }, { maxAlto: 620 });
  await A.recorte('12-usuarios', { sel: '#adm-config h2', txt: 'Usuarios y permisos', sig: 2 }, { maxAlto: 700, marcas: [{ sel: '#us-card select', i: 0, n: 1, pos: 'n' }, { sel: '#adm-config button', txt: 'Contraseña provisoria', n: 2, pos: 'n' }, { sel: '#adm-config button', txt: 'Desactivar', n: 3, pos: 'n' }, { sel: '#us-nuevo', n: 4, pos: 'nw' }] });
  if (quiere('12-provisoria')) {
    try {
      const fila = p.locator('#us-filas tr', { hasText: 'Carla Vera' });
      await fila.getByRole('button', { name: 'Contraseña provisoria' }).click(); await p.waitForTimeout(300);
      await p.waitForSelector('dialog.cf-dlg[open]', { timeout: 5000 }); await p.click('dialog.cf-dlg .cf-si');
      await p.waitForSelector('#us-clave-box:not([hidden])', { timeout: 20000 });
      await A.recorte('12-provisoria', '#us-clave-box', { pad: 10, marcas: [{ sel: '#us-clave', n: 1, pos: 'e' }, { sel: '#us-clave-ok', n: 2, pos: 'e' }] });
      await p.click('#us-clave-ok');
    } catch (e) { fallas.push(`12-provisoria: ${e.message.split('\n')[0]}`); }
  }
  await A.recorte('12-permisos', { sel: '#adm-config h2', txt: 'Qué puede cada perfil', sig: 1 }, { maxAlto: 620, ancho: 2300 });
  await A.recorte('12-drive', { sel: '#adm-config h2', txt: 'Google Drive', sig: 1 }, { maxAlto: 300 });
  await A.recorte('12-planillas', { sel: '#adm-config h2', txt: 'Planillas vinculadas', sig: 1 }, { maxAlto: 420 });
  await A.recorte('12-ia', { sel: '#adm-config h2', txt: 'Lectura de comprobantes con IA', sig: 1 }, { maxAlto: 420 });
  await A.recorte('12-respaldos', { sel: '#adm-config > div', tiene: 'Hacer un respaldo ahora' }, { maxAlto: 196, marcas: [{ sel: '#adm-config button', txt: 'Hacer un respaldo ahora', n: 1, pos: 'n' }, { sel: '#adm-config button', txt: 'Bajar el último respaldo', n: 2, pos: 'n' }, { sel: '#adm-config button', txt: 'Descargar copia completa', n: 3, pos: 'n' }] });
  await A.ir('adm-datos', 1200); await A.pantalla('12-anulados', { alto: 900 });
  await A.ir('adm-notif'); await A.pantalla('12-notificaciones', { alto: 900, marcas: [{ sel: '#adm-notif select', i: 0, n: 1, pos: 'n' }, { sel: '#adm-notif button', txt: 'Ir al registro', n: 2, pos: 'n' }, { sel: '#adm-notif button', txt: 'En proceso', n: 3, pos: 'n' }, { sel: '#adm-notif button', txt: 'Resuelta', n: 4, pos: 'n' }] });
  await A.ir('adm-hist', 1500); await A.pantalla('12-historial', { alto: 800 });
  // La «Auditoría del servidor» no se captura: en el emulador local figura un usuario técnico en lugar de la persona.
  await A.cerrar();

  /* ================= otros perfiles ================= */
  for (const [usuario, nombre, sec] of [['martin', '12-perfil-tesoreria', 'teso-caja'], ['sofia', '12-perfil-rrhh', 'dash-resultados'], ['diego', '12-perfil-consulta', 'adm-fac']]) {
    if (!quiere(nombre)) continue;
    const T = await sesion(usuario);
    await T.ir(sec); await T.pantalla(nombre, { alto: 760 });
    await T.cerrar();
  }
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
