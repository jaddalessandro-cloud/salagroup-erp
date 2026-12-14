/**
 * Medición de rendimiento, solo lectura: carga inicial, ingreso, lecturas a la base y cambio de sección.
 * No escribe nada (el ingreso deja el registro de acceso propio del sistema).
 *
 *   SITIO=https://… USUARIO=… CL=… NODE_PATH=$(npm root -g) node tests/rendimiento.cjs [corridas]
 *   RED=lenta  simula una conexión común (150 ms de demora, 4 Mbps de bajada) y una computadora 4 veces más lenta
 *
 * Imprime un JSON con la mediana de las corridas. Los tiempos dependen de la red de quien mide:
 * sirven para comparar antes y después desde el mismo lugar. Pesos, pedidos y lecturas no dependen de la red.
 */
const { chromium } = require('playwright');

const SITIO = process.env.SITIO || 'http://127.0.0.1:5000/';
const USUARIO = process.env.USUARIO || 'hernan';
const CLAVE = process.env.CL;
const CORRIDAS = Number(process.argv[2]) || 3;
const LENTA = process.env.RED === 'lenta';
const local = /127\.0\.0\.1|localhost/.test(SITIO);
const mediana = (v) => { const s = v.filter((x) => typeof x === 'number').sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };

async function corrida(navegador, P) {
  const ctx = await navegador.newContext({ viewport: { width: 1400, height: 900 } });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Network.enable'); await cdp.send('Performance.enable');
  if (LENTA) {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 4e6 / 8, uploadThroughput: 1e6 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  const red = new Map(); // id → { url, bytes, tipo }
  cdp.on('Network.responseReceived', (e) => red.set(e.requestId, { url: e.response.url, tipo: e.type, bytes: 0 }));
  cdp.on('Network.loadingFinished', (e) => { const r = red.get(e.requestId); if (r) r.bytes = e.encodedDataLength; });
  const errores = []; p.on('pageerror', (e) => errores.push(e.message));
  const resumenRed = (desde) => {
    const propio = [...red.values()].slice(desde).filter((r) => r.url.startsWith(SITIO));
    const base = [...red.values()].slice(desde).filter((r) => /firestore|googleapis|cloudfunctions|:8080|:9099|:5001/.test(r.url) && !r.url.startsWith(SITIO));
    return { pedidos: propio.length, kb: Math.round(propio.reduce((a, r) => a + r.bytes, 0) / 1024), pedidosServicios: base.length, kbServicios: Math.round(base.reduce((a, r) => a + r.bytes, 0) / 1024) };
  };
  await p.addInitScript(() => {
    window.__largas = [];
    try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__largas.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }); } catch { /* */ }
  });
  const largasDesde = (t) => p.evaluate((t0) => window.__largas.filter(([s]) => s >= t0).reduce((a, [, d]) => a + d, 0), t);

  /* 1 · hasta la pantalla de ingreso */
  const t0 = Date.now();
  await p.goto(SITIO, { waitUntil: 'commit' });
  await p.waitForSelector('#ac-login:not([hidden])', { timeout: 60000 });
  const aLogin = Date.now() - t0;
  await p.waitForLoadState('networkidle');
  const redLogin = resumenRed(0); const nRed = red.size;

  /* 2 · del clic en «Ingresar» al sistema a la vista y dibujado */
  await p.fill('#l-usuario', USUARIO); await p.fill('#l-clave', CLAVE);
  const marca = await p.evaluate(() => performance.now());
  const t1 = Date.now();
  await p.click('#l-btn');
  await p.waitForSelector('#erp:not([hidden])', { timeout: 90000 });
  const aSistema = Date.now() - t1;
  // dibujado: dos cuadros seguidos sin tareas pendientes del motor de dibujo
  await p.evaluate(() => new Promise((ok) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(ok)), 0)));
  const aDibujado = Date.now() - t1;
  await p.waitForLoadState('networkidle'); await p.waitForTimeout(1500);
  const bloqueoIngreso = await largasDesde(marca);
  const redIngreso = resumenRed(nRed);
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));

  /* 3 · qué se leyó de la base al entrar */
  const lecturas = await p.evaluate(({ cols, planillas }) => {
    const peso = (d) => { try { return JSON.stringify(d).length; } catch { return 0; } };
    const uno = (id) => { const d = window.dash.data(id); return d && d.status === 'ok' && Array.isArray(d.data) ? [d.data.length, peso(d.data)] : null; };
    const c = cols.map((id) => [id, uno(id)]).filter(([, v]) => v); const pl = planillas.map((id) => [id, uno(id)]).filter(([, v]) => v);
    const suma = (l, k) => l.reduce((a, [, v]) => a + v[k], 0);
    const mayores = (l) => l.sort((a, b) => b[1][1] - a[1][1]).slice(0, 5).map(([id, v]) => `${id} ${v[0]} (${Math.round(v[1] / 1024)} KB)`);
    return { registros: suma(c, 0), registrosKb: Math.round(suma(c, 1) / 1024), colecciones: c.length, filasPlanillas: suma(pl, 0), planillasKb: Math.round(suma(pl, 1) / 1024), planillas: pl.length,
      mayores: mayores(c), mayoresPlanillas: mayores(pl), nodos: document.querySelectorAll('*').length };
  }, { cols: [...Object.keys(P.COLECCION_AREA).map((c) => (c === 'cheques' ? 'cheques_reg' : c)), 'historial', 'notif_estado'], planillas: Object.keys(P.PLANILLA_AREAS) });

  /* 4 · cambio de sección: del pedido a la pantalla dibujada */
  const cambios = await p.evaluate(async () => {
    const secciones = [...document.querySelectorAll('[data-panel]')].flatMap((mo) => [...mo.querySelectorAll('[data-subpanel]')].map((s) => [mo.dataset.panel, s.dataset.subpanel]));
    const out = [];
    for (const [mo, s] of secciones) {
      const a = performance.now();
      window.ERP.abrir(mo, s);
      await new Promise((ok) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(ok)), 0));
      out.push([s, Math.round(performance.now() - a)]);
    }
    return out;
  });
  const ms = cambios.map(([, t]) => t).sort((a, b) => a - b);
  await ctx.close();
  return {
    aLogin, kbLogin: redLogin.kb, pedidosLogin: redLogin.pedidos,
    aSistema, aDibujado, bloqueoIngreso, kbIngreso: redIngreso.kb, pedidosIngreso: redIngreso.pedidos, kbBase: redIngreso.kbServicios,
    scriptSeg: Math.round(m.ScriptDuration * 100) / 100, memoriaMb: Math.round(m.JSHeapUsedSize / 1048576),
    ...lecturas,
    seccionMediana: ms[Math.floor(ms.length / 2)], seccionPeor: ms[ms.length - 1], seccionPeorCual: cambios.find(([, t]) => t === ms[ms.length - 1])[0], secciones: ms.length,
    errores: errores.length,
  };
}

(async () => {
  if (!CLAVE) { console.error('Falta la contraseña en la variable CL.'); process.exit(1); }
  const P = await import('../functions/lib/permisos.js');
  const navegador = await chromium.launch({ args: local ? ['--no-proxy-server'] : [] });
  const todas = [];
  for (let i = 0; i < CORRIDAS; i++) todas.push(await corrida(navegador, P));
  await navegador.close();
  const fin = {};
  Object.keys(todas[0]).forEach((k) => { fin[k] = typeof todas[0][k] === 'number' ? mediana(todas.map((c) => c[k])) : todas[todas.length - 1][k]; });
  console.log(JSON.stringify({ sitio: SITIO, red: LENTA ? 'lenta' : 'directa', corridas: CORRIDAS, ...fin }, null, 1));
})().catch((e) => { console.error('FALLÓ', e.message); process.exit(1); });
