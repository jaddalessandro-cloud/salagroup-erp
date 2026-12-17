/**
 * Prueba integral: recorre los 25 puntos del plan de pruebas con operaciones reales sobre los emuladores
 * (ingreso, altas por formulario, edición, anulación, baja, pagos, planes, caja, exportaciones, adjuntos,
 * auditoría, respaldo y restauración). Las cifras son inventadas.
 * El foco está en que un mismo movimiento no se compute dos veces: cada operación se mide por lo que cambia
 * en el consolidado de egresos, en la caja y en lo pendiente de cobro y de pago.
 * Bancos, cheques, préstamos, conciliación, resultados y proyectos se retiraron del ERP (fase 2): se comprueba
 * que no queden pantallas ni formularios, que las direcciones viejas abran Inicio y que lo guardado siga guardado.
 *
 * Antes: emuladores con el sitio armado y `node tests/integral-sembrar.mjs`.
 * Uso:   NODE_PATH=$(npm root -g) node tests/integral.cjs      (INFORME=archivo.json guarda el resultado)
 */
const { chromium } = require('playwright');
const fs = require('node:fs');
const CUADRO = require('./cuadro.cjs');

const SITIO = process.env.SITIO || 'http://127.0.0.1:5000/';
const PROYECTO = process.env.GCLOUD_PROJECT || 'demo-salagroup';
const FS = `http://127.0.0.1:8080/v1/projects/${PROYECTO}/databases/(default)/documents`;
const CLAVE_INI = process.env.CLAVE_INICIAL || 'Provisoria2026x';
const ADMIN = 'integral.admin';

const PUNTOS = ['', 'Inicio y cierre de sesión', 'Cambio de contraseña', 'Permisos por perfil', 'Navegación entre módulos', 'Filtros por empresa', 'Carga de registros', 'Edición de registros', 'Eliminación autorizada', 'Validación de campos', 'Prevención de duplicados', 'Cálculos financieros', 'Calendarios de vencimientos', 'Pagos y cobros con cheque', 'Planes de pago', 'Caja', 'Retiros de la fase 2', 'Resumen para GSala', 'Sin doble cómputo', 'Reportes', 'Exportaciones', 'Documentación', 'Google Drive', 'Auditoría', 'Respaldos', 'Rendimiento'];
const res = PUNTOS.map(() => ({ bien: 0, mal: [] }));
const ver = (punto, ok, texto, detalle) => { if (ok) res[punto].bien += 1; else { res[punto].mal.push(`${texto}${detalle !== undefined ? ` → ${typeof detalle === 'string' ? detalle : JSON.stringify(detalle)}` : ''}`); console.log(`   MAL  [${punto}] ${texto}${detalle !== undefined ? ` → ${typeof detalle === 'string' ? detalle : JSON.stringify(detalle)}` : ''}`); } };
const cerca = (a, b) => Math.abs(a - b) < 0.011;
const dueño = { headers: { Authorization: 'Bearer owner' } };
const valor = (v) => (v == null ? null : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue : 'timestampValue' in v ? v.timestampValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(valor) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, valor(x)])) : null);
const docDe = (d) => ({ id: d.name.split('/').pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, valor(v)])) });
/** lee, con la credencial del emulador, lo que quedó guardado de verdad en la base */
const enBase = async (ruta) => {
  const todos = []; let pagina = '';
  for (;;) { // el listado viene de a tramos: se recorren todos
    const r = await fetch(`${FS}/${ruta}?pageSize=300${pagina ? `&pageToken=${encodeURIComponent(pagina)}` : ''}`, dueño); if (!r.ok) return null;
    const j = await r.json(); if (j.name) return docDe(j);
    todos.push(...(j.documents || []).map(docDe)); pagina = j.nextPageToken || ''; if (!pagina) return todos;
  }
};
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

(async () => {
  const navegador = await chromium.launch({ args: ['--no-proxy-server'] });
  const errores = [];
  const sesion = async () => {
    const ctx = await navegador.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
    await CUADRO.instalar(ctx); // confirma el cuadro único y anota lo que mostró
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(e.message));
    CUADRO.sinNativos(p, errores);
    await p.goto(SITIO); await p.waitForSelector('#ac-login:not([hidden])');
    return p;
  };
  const entrar = async (p, usuario, clave) => { await p.fill('#l-usuario', usuario); await p.fill('#l-clave', clave); await p.click('#l-btn'); };
  const adentro = async (p) => { await p.waitForSelector('#erp:not([hidden])', { timeout: 30000 }); if (await p.isVisible('#btn-ingresar')) await p.click('#btn-ingresar'); await p.waitForTimeout(1200); };
  const abrir = async (p, s) => { await p.evaluate((s) => window.ERP.abrir(null, s, true), s); await p.waitForTimeout(250); };
  const filas = (p, ds) => p.evaluate((ds) => { const d = window.dash.data(ds); return Array.isArray(d.data) ? d.data : []; }, ds);
  const token = (p) => p.evaluate(() => window.__sg.auth.currentUser.getIdToken());
  const pedir = async (ruta, tk) => (await fetch(`${FS}/${ruta}`, tk ? { headers: { Authorization: `Bearer ${tk}` } } : {})).status;

  /** Carga (o edita, si el formulario ya está en edición) por el formulario de la pantalla. Devuelve { ok, id, mensaje, invalido }. */
  const cargar = async (p, sec, formId, campos, opciones = {}) => {
    await abrir(p, sec);
    const ds = await p.evaluate((f) => document.getElementById(f).dataset.ds, formId);
    const antes = new Set((await filas(p, ds)).map((r) => r.id));
    const r = await p.evaluate(async ({ formId, campos, editar }) => {
      const form = document.getElementById(formId);
      if (form.classList.contains('gs-plegado')) { const h3 = form.querySelector(':scope > h3'); if (h3) h3.click(); form.classList.remove('gs-plegado'); } // como la persona: primero despliega el formulario
      if (!editar) { form.reset(); form.querySelectorAll('input[name="_rid"]').forEach((i) => { i.value = ''; }); }
      await new Promise((ok) => setTimeout(ok, 60));
      const faltan = [];
      for (const [k, v] of Object.entries(campos)) {
        if (Array.isArray(v)) { // casillas (estaciones, rubros): la lista de las que quedan marcadas
          const cs = [...form.querySelectorAll(`input[type="checkbox"][name="${k}"]`)]; if (!cs.length) { faltan.push(k); continue; }
          cs.forEach((c) => { c.checked = v.includes(c.value); c.dispatchEvent(new Event('change', { bubbles: true })); }); continue;
        }
        const x = form.elements[k]; if (!x) { faltan.push(k); continue; }
        if (x.tagName === 'SELECT' && ![...x.options].some((o) => o.value === String(v))) { faltan.push(`${k}=${v} (opciones: ${[...x.options].map((o) => o.value).slice(0, 6).join('|')})`); continue; }
        x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((ok) => setTimeout(ok, 15));
      }
      if (faltan.length) return { ok: false, mensaje: `campos que el formulario no tiene: ${faltan.join(', ')}` };
      if (!form.checkValidity()) return { ok: false, invalido: [...form.elements].filter((e) => e.name && !e.checkValidity()).map((e) => e.name) };
      const visibles = (sel) => [...form.querySelectorAll(sel)].filter((m) => !m.hidden && getComputedStyle(m).display !== 'none' && m.textContent.trim());
      form.querySelectorAll('.gs-saved, .gs-unsaved').forEach((m) => { m.hidden = true; });
      form.requestSubmit();
      for (let i = 0; i < 80; i++) {
        await new Promise((ok) => setTimeout(ok, 100));
        if (visibles('.gs-saved').length) return { ok: true, mensaje: visibles('.gs-saved')[0].textContent };
        const mal = visibles('.gs-unsaved, .gs-imp-nota, .chq-aviso'); if (mal.length) return { ok: false, mensaje: mal[0].textContent };
      }
      return { ok: false, mensaje: 'el formulario no respondió' };
    }, { formId, campos, editar: !!opciones.editar });
    await p.waitForTimeout(350);
    const nuevos = (await filas(p, ds)).filter((x) => !antes.has(x.id)).map((x) => x.id);
    return { ...r, ds, id: nuevos[0] || null, ids: nuevos };
  };
  /** consolidado de egresos, caja, cobros y pagos pendientes (los de Inicio) y cuotas de planes, para la empresa elegida */
  const foto = async (p, emp = 'grupo') => {
    await p.evaluate((emp) => window.dash.setParams({ emp }), emp); await p.waitForTimeout(250);
    return p.evaluate(() => {
      const D = (id) => { const d = window.dash.data(id); return Array.isArray(d.data) ? d.data : []; };
      const s = (a, f) => a.reduce((t, r) => t + (Number(f(r)) || 0), 0);
      const en = (r) => window.ERP.enUnidad(r);
      const eg = D('egresos_todos').filter(en), caja = D('caja_saldos').filter(en), pen = window.ERP.pendientes(), cuotas = D('planes_cuotas');
      const pagado = s(eg.filter((r) => r.estado === 'Pagado'), (r) => r.importe), consolidado = s(eg, (r) => r.importe);
      return {
        consolidado, consolidadoN: eg.length, pagado, pendiente: consolidado - pagado,
        efectivo: s(caja, (r) => r.saldo),
        cobrar: s(pen.filter((x) => x.lado === 'entra'), (x) => x.imp), pagar: s(pen.filter((x) => x.lado === 'sale'), (x) => x.imp),
        planPend: s(cuotas.filter((c) => !(Number(c.pagado) > 0)), (c) => c.importe), planPag: s(cuotas, (c) => c.pagado),
      };
    });
  };
  const delta = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, Math.round((b[k] - a[k]) * 100) / 100]));
  const S = {}; // lo que cada bloque deja para los siguientes

  /* ============ 1 y 2 · sesión y contraseña ============ */
  console.log('1-2 · sesión y contraseña');
  let p = await sesion();
  ver(1, (await pedir('data/erp/egresos')) === 403, 'sin sesión el servidor no entrega registros');
  ver(1, (await pedir('datasets/planes_pago')) === 403, 'sin sesión el servidor no entrega planillas');
  await entrar(p, ADMIN, 'ClaveEquivocada99');
  await p.waitForSelector('#l-error:not([hidden])');
  ver(1, /incorrectos/.test(await p.textContent('#l-error')), 'contraseña equivocada: avisa y no entra');
  ver(1, !(await p.isVisible('#erp')), 'con contraseña equivocada no se ve el sistema');
  await p.fill('#l-clave', CLAVE_INI); await p.click('#l-btn');
  await p.waitForSelector('#ac-clave:not([hidden])');
  ver(2, !(await p.isVisible('#erp')), 'con contraseña provisoria no se entra sin cambiarla');
  ver(2, (await pedir('data/erp/egresos', await token(p))) === 403, 'con contraseña provisoria el servidor no entrega datos');
  const cambio = async (actual, nueva, otra) => { await p.fill('#c-actual', actual); await p.fill('#c-nueva', nueva); await p.fill('#c-otra', otra == null ? nueva : otra); await p.click('#c-btn'); };
  for (const [clave, por] of [['corta1', 'corta'], ['solamenteletras', 'sin números'], ['12345678901234', 'sin letras'], ['integral.admin2026', 'contiene el usuario']]) {
    await p.evaluate(() => { document.querySelector('#c-error').hidden = true; });
    await cambio(CLAVE_INI, clave);
    await p.waitForSelector('#c-error:not([hidden])', { timeout: 8000 }).catch(() => {});
    ver(2, (await p.isVisible('#c-error')) && !(await p.isVisible('#erp')), `rechaza una contraseña ${por}`, await p.textContent('#c-error'));
  }
  await p.evaluate(() => { document.querySelector('#c-error').hidden = true; });
  await cambio(CLAVE_INI, 'Definitiva2026abc', 'Distinta2026abc');
  await p.waitForSelector('#c-error:not([hidden])', { timeout: 8000 }).catch(() => {});
  ver(2, await p.isVisible('#c-error'), 'rechaza si las dos contraseñas nuevas no coinciden');
  await cambio(CLAVE_INI, 'Definitiva2026abc');
  await adentro(p);
  ver(2, await p.isVisible('#erp'), 'con la contraseña nueva entra al sistema');
  ver(1, /Integral/.test(await p.textContent('.gs-saludo')), 'saluda por el nombre', await p.textContent('.gs-saludo'));
  ver(1, (await pedir('data/erp/egresos', await token(p))) === 200, 'con sesión el servidor entrega los datos');
  S.hoy = await p.evaluate(() => window.SP_HOY());
  S.uid = await p.evaluate(() => window.ERP.uid);
  S.mas = (n) => { const [y, m, d] = S.hoy.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  // cambio voluntario
  await p.click('#btn-clave'); await p.waitForSelector('#ac-clave:not([hidden])');
  await cambio('Definitiva2026abc', 'Voluntaria2026xyz');
  await p.waitForSelector('#c-ok:not([hidden]), #erp:not([hidden])', { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(1500);
  if (await p.isVisible('#c-cancelar')) await p.click('#c-cancelar').catch(() => {});
  // cierre de sesión
  await p.waitForSelector('#erp:not([hidden])', { timeout: 15000 }).catch(() => {});
  await p.click('#btn-salir'); await p.waitForSelector('#ac-login:not([hidden])');
  ver(1, !(await p.isVisible('#erp')), 'al salir se oculta el sistema');
  ver(1, (await p.evaluate(() => window.__sg && window.__sg.auth.currentUser)) == null, 'al salir no queda sesión en el navegador');
  for (const [clave, texto] of [[CLAVE_INI, 'la provisoria'], ['Definitiva2026abc', 'la anterior']]) {
    await p.evaluate(() => { document.querySelector('#l-error').hidden = true; });
    await entrar(p, ADMIN, clave); await p.waitForSelector('#l-error:not([hidden])', { timeout: 10000 }).catch(() => {});
    ver(2, (await p.isVisible('#l-error')) && !(await p.isVisible('#erp')), `después del cambio, ${texto} ya no sirve`);
  }
  S.clave = 'Voluntaria2026xyz';
  await entrar(p, ADMIN, S.clave); await adentro(p);
  ver(2, await p.isVisible('#erp'), 'el cambio voluntario quedó: entra con la última contraseña');
  // sesión por pestaña: otra pestaña del mismo navegador pide ingresar
  const otra = await p.context().newPage(); await otra.goto(SITIO);
  await otra.waitForSelector('#ac-login:not([hidden]), #erp:not([hidden])');
  ver(1, await otra.isVisible('#ac-login'), 'una pestaña nueva pide usuario y contraseña (sesión por pestaña)');
  await otra.close();

  /* ============ 4 · navegación ============ */
  console.log('4 · navegación');
  const mapa = await p.evaluate(() => ({
    secciones: Object.fromEntries([...document.querySelectorAll('[data-panel]')].map((m) => [m.dataset.panel, [...m.querySelectorAll('[data-subpanel]')].map((s) => s.dataset.subpanel)])),
    botones: [...document.querySelectorAll('.gs-subnav-btn[data-go]')].map((b) => b.dataset.go), alias: window.ERP_ALIAS,
    pestanas: [...document.querySelectorAll('.gs-navgrp .sp-tab[data-tab]')].map((b) => b.dataset.tab),
  }));
  const enMenu = (m) => mapa.pestanas.includes(m);
  const todas = Object.values(mapa.secciones).flat();
  const igualMenu = (ms) => ['dash', 'fin', 'ventas', 'adm', 'ope', 'cli', 'prov', 'rrhh', 'docs', 'cfg'].join() === ms.join();
  ver(4, igualMenu(Object.keys(mapa.secciones)), 'diez módulos: Clientes y Proveedores con menú propio; sin Comercial, Tesorería ni Proyectos', Object.keys(mapa.secciones));
  let abiertas = 0; const vacias = [];
  for (const s of todas) {
    await abrir(p, s);
    const e = await p.evaluate((s) => { const el = document.querySelector(`[data-subpanel="${s}"]`); const r = el.getBoundingClientRect(); return { nav: window.ERP.nav.sub, visible: !el.closest('[hidden]') && r.height > 40, titulo: (document.querySelector('.gs-titulo, .r-titulo, h1') || {}).textContent || '', hash: location.hash }; }, s);
    if (e.nav === s && e.visible) abiertas += 1; else vacias.push(`${s}:${JSON.stringify(e)}`);
  }
  S.secciones = todas;
  ver(4, abiertas === todas.length, `las ${todas.length} secciones abren y muestran contenido`, vacias.slice(0, 4));
  // un menú de una sola sección (Clientes) no tiene submenú: se entra por el botón del menú mismo
  const solas = Object.entries(mapa.secciones).filter(([m, ss]) => ss.length === 1 && enMenu(m)).map(([, ss]) => ss[0]);
  ver(4, todas.every((s) => solas.includes(s) || mapa.botones.some((b) => (mapa.alias[b] || b) === s)), 'el menú lateral llega a todas las secciones', todas.filter((s) => !solas.includes(s) && !mapa.botones.some((b) => (mapa.alias[b] || b) === s)));
  ver(4, new Set(mapa.botones.map((b) => mapa.alias[b] || b)).size === mapa.botones.length, 'ninguna sección aparece dos veces en el menú', mapa.botones.length);
  for (const [de, a] of Object.entries(mapa.alias)) { await abrir(p, de); ver(4, (await p.evaluate(() => window.ERP.nav.sub)) === a, `la dirección anterior ${de} lleva a ${a}`); }
  await p.evaluate(() => document.querySelector('.gs-subnav-btn[data-go="fin-egresos"]').click()); await p.waitForTimeout(250);
  ver(4, (await p.evaluate(() => window.ERP.nav)).sub === 'fin-egresos', 'el clic en el menú abre la sección');
  await p.evaluate(() => { location.hash = '#teso-caja'; }); await p.waitForTimeout(350);
  ver(4, (await p.evaluate(() => window.ERP.nav.sub)) === 'teso-caja', 'la dirección con #sección abre esa sección');
  await p.reload(); await p.waitForSelector('#erp:not([hidden]), #ac-login:not([hidden])'); await p.waitForTimeout(800);
  if (await p.isVisible('#ac-login')) { await entrar(p, ADMIN, S.clave); }
  await adentro(p);
  ver(4, await p.isVisible('#erp'), 'después de recargar la página el sistema sigue disponible');
  S.p = p;

  S.fin = async () => {
    try { const sc = await CUADRO.sinConfirmar(S.p); ver(7, sc.length === 0, 'ninguna escritura salió sin pasar por el cuadro de confirmación', [...new Set(sc)].slice(0, 12)); } catch { /* la página ya se cerró */ }
    console.log('');
    let mal = 0, bien = 0;
    PUNTOS.forEach((t, i) => { if (!i) return; const r = res[i]; bien += r.bien; mal += r.mal.length; console.log(`${String(i).padStart(2)}. ${t.padEnd(28)} ${String(r.bien).padStart(3)} bien${r.mal.length ? ` · ${r.mal.length} MAL` : ''}${!r.bien && !r.mal.length ? ' · (sin comprobaciones)' : ''}`); });
    const unicos = [...new Set(errores)];
    console.log(unicos.length ? `\nErrores en la página (${unicos.length}):\n${unicos.slice(0, 10).join('\n')}` : '\nSin errores en la página.');
    if (process.env.INFORME) fs.writeFileSync(process.env.INFORME, JSON.stringify({ fecha: new Date().toISOString(), puntos: PUNTOS.map((t, i) => ({ n: i, titulo: t, bien: res[i].bien, mal: res[i].mal })).slice(1), medidas: S.medidas || null, errores: unicos }, null, 1));
    await navegador.close();
    console.log(mal || unicos.length ? `\nINTEGRAL: ${mal} comprobaciones mal, ${unicos.length} errores de página (${bien} bien)` : `\nINTEGRAL OK · ${bien} comprobaciones`);
    process.exit(mal || unicos.length ? 1 : 0);
  };
  /** hace pasar el tiempo para un registro: corre su sello de carga 20 minutos atrás (ya no se puede descartar; se anula) */
  const envejecer = async (ruta) => { await fetch(`${FS}/${ruta}?updateMask.fieldPaths=creado_ts`, { method: 'PATCH', headers: { ...dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { creado_ts: { timestampValue: new Date(Date.now() - 20 * 60000).toISOString() } } }) }); await espera(500); };
  const solo = (process.env.BLOQUES || '').split(',').filter(Boolean);
  const bloques = [...require('./integral-bloques.cjs'), ...require('./integral-bloques2.cjs'), ...require('./integral-bloques3.cjs')].filter((b) => !solo.length || solo.includes(b.name));
  for (const b of bloques) await b({ S, ver, cerca, cargar, abrir, filas, foto, delta, token, pedir, enBase, espera, sesion, entrar, adentro, FS, dueño, docDe, ADMIN, errores, envejecer, CUADRO });
  await S.fin();
})().catch((e) => { console.error('FALLÓ:', e); process.exit(1); });
