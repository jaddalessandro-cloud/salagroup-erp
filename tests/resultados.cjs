/**
 * Foto de los resultados: todos los cálculos del sistema y el texto de cada sección, para comparar
 * antes y después de un cambio que no debe mover ningún número. Solo lectura.
 *
 *   SITIO=… USUARIO=… CL=… NODE_PATH=$(npm root -g) node tests/resultados.cjs foto.json
 *   node tests/resultados.cjs --comparar antes.json despues.json
 *
 * El archivo de salida contiene datos del sistema: se guarda fuera del repositorio.
 */
const fs = require('node:fs');
const path = require('node:path');

if (process.argv[2] === '--comparar') {
  const a = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')), b = JSON.parse(fs.readFileSync(process.argv[4], 'utf8'));
  let dif = 0;
  // la base no garantiza el orden de los campos de un registro: se comparan ordenados
  const orden = (v) => (Array.isArray(v) ? v.map(orden) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, orden(v[k])])) : v);
  for (const parte of ['calculos', 'secciones']) {
    const claves = [...new Set([...Object.keys(a[parte]), ...Object.keys(b[parte])])].sort();
    for (const k of claves) {
      const x = JSON.stringify(orden(a[parte][k])), y = JSON.stringify(orden(b[parte][k]));
      if (x === y) continue;
      dif += 1;
      let i = 0; while (i < Math.min(x ? x.length : 0, y ? y.length : 0) && x[i] === y[i]) i += 1;
      console.log(`DISTINTO ${parte} · ${k}\n   antes:   ${x === undefined ? '(no estaba)' : x.slice(Math.max(0, i - 60), i + 100)}\n   después: ${y === undefined ? '(no está)' : y.slice(Math.max(0, i - 60), i + 100)}`);
    }
    console.log(`${parte}: ${claves.length} comparados`);
  }
  console.log(dif ? `${dif} DIFERENCIAS` : 'RESULTADOS IGUALES');
  process.exit(dif ? 1 : 0);
}

const { chromium } = require('playwright');
const SITIO = process.env.SITIO || 'http://127.0.0.1:5000/';
const raiz = path.join(__dirname, '..');
// los cálculos se declaran con dash.calc('nombre', …): la lista sale del código
const CALCULOS = [...new Set(['src/erp', 'src/shell'].flatMap((d) => fs.readdirSync(path.join(raiz, d)).filter((f) => f.endsWith('.js'))
  .flatMap((f) => [...fs.readFileSync(path.join(raiz, d, f), 'utf8').matchAll(/dash\.calc\('([a-z0-9_]+)'/g)].map((m) => m[1]))))].sort();

(async () => {
  const b = await chromium.launch({ args: /127\.0\.0\.1|localhost/.test(SITIO) ? ['--no-proxy-server'] : [] });
  const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errores = []; p.on('pageerror', (e) => errores.push(e.message));
  await p.goto(SITIO); await p.waitForSelector('#ac-login:not([hidden])', { timeout: 60000 });
  await p.fill('#l-usuario', process.env.USUARIO || 'hernan'); await p.fill('#l-clave', process.env.CL); await p.click('#l-btn');
  try { await p.waitForSelector('#erp:not([hidden])', { timeout: 60000 }); } catch {
    // si no entró, se dice por qué (pantalla a la vista y mensaje de error) en vez de un tiempo agotado a secas
    const que = await p.evaluate(() => ({ pantalla: [...document.querySelectorAll('#acceso > *')].filter((x) => !x.hidden).map((x) => x.id).join(','), error: (document.querySelector('#l-error') || {}).textContent || '', error2: (document.querySelector('#err-texto') || {}).textContent || '' }));
    throw new Error(`no se llegó al sistema: ${JSON.stringify(que)} · ${errores.join(' | ')}`);
  }
  await p.waitForTimeout(4000);
  const foto = await p.evaluate(async (calculos) => {
    const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const dibujado = () => new Promise((ok) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(ok)), 0));
    const out = { calculos: {}, secciones: {} };
    // lo que se pide a demanda (índice de Drive, historial) se pide antes de la foto, para que los cálculos que lo usan estén completos
    if (window.__sg && window.__sg.aDemanda) { window.__sg.aDemanda().disponibles.forEach((id) => window.dash.data(id)); await espera(2500); }
    const empresas = ['grupo', 'shell', 'ypf', 'alvemem'];
    const original = window.dash.params().emp;
    for (const emp of empresas) {
      if (window.dash.params().emp !== emp) { window.dash.setParams({ emp }); await dibujado(); }
      calculos.forEach((id) => { const d = window.dash.data(id); out.calculos[`${emp} · ${id}`] = { estado: d.status, datos: d.data === undefined ? null : d.data }; });
    }
    window.dash.setParams({ emp: original }); await dibujado();
    const secciones = [...document.querySelectorAll('[data-panel]')].flatMap((mo) => [...mo.querySelectorAll('[data-subpanel]')].map((s) => [mo.dataset.panel, s.dataset.subpanel]));
    for (const [mo, s] of secciones) {
      window.ERP.abrir(mo, s); await dibujado();
      const el = document.querySelector(`[data-subpanel="${s}"]`);
      // lo que llega después de abrir (documentos, historial) se espera hasta que el texto deje de cambiar
      let t = el.innerText, quieto = 0;
      for (let i = 0; i < 40 && quieto < 3; i++) { await espera(150); const n = el.innerText; quieto = n === t ? quieto + 1 : 0; t = n; }
      out.secciones[s] = t.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n');
    }
    return out;
  }, CALCULOS);
  await b.close();
  fs.writeFileSync(process.argv[2], JSON.stringify(foto));
  console.log(`${Object.keys(foto.calculos).length} cálculos y ${Object.keys(foto.secciones).length} secciones guardados · errores de página: ${errores.length}`);
})().catch((e) => { console.error('FALLÓ', e.message); process.exit(1); });
