/**
 * Arma el PDF del manual de usuario a partir de los capítulos (tools/manual/contenido/*.html),
 * la hoja de estilo (tools/manual/manual.css) y las capturas que deja tools/manual/capturar.cjs.
 *
 *   NODE_PATH=$(npm root -g) node tools/manual/armar.cjs [carpeta de capturas]
 *
 * Lenguaje de los capítulos (HTML con pocas etiquetas):
 *   <h1>Título</h1><p class="baj">Bajada</p>      encabezado del capítulo (se numera solo)
 *   <h2>Sección</h2>                               se numera N.1, N.2… y entra en el índice
 *   <fig src="04-egresos" class="w70">Epígrafe</fig>  captura; se numera «Figura N.k». Falta la captura → el armado falla
 *   <n>3</n>                                       referencia a una marca numerada de la captura
 *   <kbd>Botón</kbd> <var>Campo</var> <samp>Menú › Sección</samp>
 *   <aside class="perfil|ojo|tip|ej|no">…</aside>  recuadros
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const RAIZ = path.join(__dirname, '..', '..');
const CAP = path.resolve(process.argv[2] || path.join(RAIZ, 'docs', 'manual', 'capturas'));
const TMP = path.join(CAP, '_armado');
const SALIDA = process.env.SALIDA || path.join(RAIZ, 'docs', 'manual', 'Manual de usuario - ERP Sala Group.pdf');
const VERSION_MANUAL = '1.0';
const PPM = 9.2; // puntos de imagen por milímetro impreso (unos 235 por pulgada): nítido en pantalla y en papel sin que el PDF pese de más
const compilacion = process.env.COMPILACION || execSync('git rev-parse --short HEAD', { cwd: RAIZ }).toString().trim();
const ahora = new Date();
const fecha = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' }).format(ahora);
const mesAnio = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'America/Argentina/Buenos_Aires' }).format(ahora);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const texto = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/* ---------- capítulos ---------- */
const dirCont = path.join(__dirname, 'contenido');
const archivos = fs.readdirSync(dirCont).filter((f) => /^\d\d-.*\.html$/.test(f)).sort();
const usadas = new Map() /* captura → ancho (fracción de la caja) y alto máximo (mm) con que se muestra */; const faltan = [];
const caps = archivos.map((f, i) => {
  const n = i + 1; let h = fs.readFileSync(path.join(dirCont, f), 'utf8');
  const mt = h.match(/<h1>([\s\S]*?)<\/h1>\s*(?:<p class="baj">([\s\S]*?)<\/p>)?/);
  if (!mt) throw new Error(`${f}: falta el <h1>`);
  const titulo = mt[1].trim(); const bajada = (mt[2] || '').trim(); h = h.replace(mt[0], '');
  const secciones = []; let k = 0; let fg = 0;
  h = h.replace(/<h2>([\s\S]*?)<\/h2>/g, (_, t) => { k += 1; secciones.push({ id: `s${n}-${k}`, t: t.trim(), nro: `${n}.${k}` }); return `<h2 id="s${n}-${k}"><span class="nro">${n}.${k}</span>${t.trim()}</h2>`; });
  h = h.replace(/<fig src="([^"]+)"(?: class="([^"]*)")?>([\s\S]*?)<\/fig>/g, (_, src, cls, pie) => {
    fg += 1; { const w = Number(((cls || '').match(/\bw(\d+)\b/) || [])[1] || 100) / 100; const alto = /\bbajo\b/.test(cls || '') ? 120 : /\balto\b/.test(cls || '') ? 205 : 172; const u = usadas.get(src) || { w: 0, alto: 0 }; usadas.set(src, { w: Math.max(u.w, w), alto: Math.max(u.alto, alto) }); }
    if (!fs.existsSync(path.join(CAP, `${src}.png`))) faltan.push(`${f}: ${src}`);
    return `<figure class="${cls || ''}"><img src="IMG/${src}.jpg" alt="${esc(texto(pie)).slice(0, 180)}"><figcaption><b>Figura ${n}.${fg}.</b> ${pie.trim()}</figcaption></figure>`;
  });
  h = h.replace(/<n>(\d+)<\/n>/g, '<span class="mk">$1</span>');
  return { n, f, titulo, bajada, secciones, html: h };
});
if (faltan.length) { console.error(`Faltan capturas:\n - ${faltan.join('\n - ')}`); process.exit(1); }

/* ---------- documento ---------- */
const logo = (() => { const m = fs.readFileSync(path.join(RAIZ, 'src', 'erp', 'index.html'), 'utf8').match(/<svg class="gs-logo-full"[^>]*>([\s\S]*?)<\/svg>/); return m ? `<svg viewBox="215 200 1960 500" role="img" aria-label="Sala Group">${m[1]}</svg>` : ''; })();
const css = fs.readFileSync(path.join(__dirname, 'manual.css'), 'utf8').replace(/FUENTES/g, `file://${path.join(RAIZ, 'src', 'shell', 'fuentes')}`)
  + caps.map((c) => `@page cap${c.n} { @top-right { content: "${c.n} · ${texto(c.titulo).replace(/"/g, '\\"')}"; } }\n#c${c.n} { page: cap${c.n}; }`).join('\n');
const colofon = `<p class="fin">Manual de usuario del ERP Sala Group · versión ${VERSION_MANUAL} · ${esc(mesAnio)} · corresponde a la compilación ${esc(compilacion)} del sistema.<br>Las pantallas se tomaron del sistema definitivo, cargado con datos de ejemplo: los nombres, importes y comprobantes que se ven en las figuras son inventados y no corresponden a operaciones reales del grupo.</p>`;
const documento = (paginas) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Manual de usuario — ERP Sala Group</title><style>${css}</style></head><body>
<div class="portada"><div class="banda"></div><div class="logo">${logo}</div>
<div class="centro"><p class="sobre">Manual de usuario</p><h1>ERP<span>Sala Group</span></h1><div class="regla"></div><p class="baj">Sistema de información y gestión del grupo: ventas, gastos, compras y pagos, facturación, clientes, proveedores, administración, recursos humanos y documentación en un solo lugar.</p></div>
<div class="datos"><p><small>Versión del manual</small>${VERSION_MANUAL}</p><p><small>Versión del sistema</small>Compilación ${esc(compilacion)}</p><p><small>Actualizado</small>${esc(fecha)}</p></div>
<div class="pie"><span>erp-sala-group.web.app</span><span>Desarrollado por <b>D'AVINCI MANAGEMENT</b></span></div></div>
<nav class="indice"><h1>Índice</h1><p class="baj">Tocá cualquier título para ir a esa página. El panel de marcadores del lector de PDF muestra el mismo índice.</p><ol>
${caps.map((c) => `<li class="c"><a href="#c${c.n}"><span class="nro">${c.n}</span><span>${c.titulo}</span><span class="pts"></span><span class="pg">${paginas[`c${c.n}`] || ''}</span></a><ul>${c.secciones.map((s) => `<li><a href="#${s.id}"><span>${s.nro}&ensp;${s.t}</span><span class="pts"></span><span class="pg">${paginas[s.id] || ''}</span></a></li>`).join('')}</ul></li>`).join('\n')}
</ol></nav>
${caps.map((c, i) => `<section class="cap" id="c${c.n}"><header class="cap-cab"><div class="nro">${c.n}</div><div><small>Capítulo ${c.n}</small><h1>${c.titulo}</h1>${c.bajada ? `<p>${c.bajada}</p>` : ''}</div></header>${c.html}${i === caps.length - 1 ? colofon : ''}</section>`).join('\n')}
</body></html>`;

/** Página de cada destino (ancla) del PDF, leída del propio archivo. */
const destinos = (pdf) => {
  const t = pdf.toString('latin1'); const obj = {};
  for (const m of t.matchAll(/(\d+) 0 obj\s*<<([\s\S]*?)>>\s*endobj/g)) obj[m[1]] = m[2];
  const hijos = (id) => { const o = obj[id] || ''; const k = o.match(/\/Kids\s*\[([^\]]*)\]/); return /\/Type\s*\/Pages/.test(o) && k ? [...k[1].matchAll(/(\d+) 0 R/g)].flatMap((x) => hijos(x[1])) : [id]; };
  const raiz = Object.keys(obj).find((id) => /\/Type\s*\/Pages/.test(obj[id]) && !/\/Parent/.test(obj[id]));
  const orden = hijos(raiz); const d = (t.match(/\/Dests (\d+) 0 R/) || [])[1]; const out = {};
  for (const m of (obj[d] || '').matchAll(/\/([\w-]+)\s*\[(\d+) 0 R/g)) out[m[1]] = orden.indexOf(m[2]) + 1;
  return { paginas: out, total: orden.length };
};

(async () => {
  fs.mkdirSync(TMP, { recursive: true }); fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage();
  // las capturas se pasan a JPG a un ancho razonable para imprimir: el PDF queda liviano sin perder nitidez
  let peso = 0;
  for (const [src, uso] of usadas) {
    const png = path.join(CAP, `${src}.png`); const jpg = path.join(TMP, `${src}.jpg`);
    {
      const url = await p.evaluate(async ({ dato, ppm, w, alto }) => {
        const im = new Image(); im.src = dato; await im.decode();
        const e = Math.min(1, (ppm * 176 * w) / im.naturalWidth, (ppm * alto) / im.naturalHeight); /* 176 mm es el ancho de la caja de texto */ const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * e); c.height = Math.round(im.naturalHeight * e);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.8);
      }, { dato: `data:image/png;base64,${fs.readFileSync(png).toString('base64')}`, ppm: PPM, w: uso.w, alto: uso.alto });
      fs.writeFileSync(jpg, Buffer.from(url.split(',')[1], 'base64'));
    }
    peso += fs.statSync(jpg).size;
  }
  const opciones = { preferCSSPageSize: true, printBackground: true, outline: true, tagged: true };
  const html = path.join(TMP, 'manual.html');
  const render = async (paginas) => { fs.writeFileSync(html, documento(paginas).replace(/IMG\//g, `file://${TMP}/`)); await p.goto(`file://${html}`); await p.evaluate(() => document.fonts.ready); return p.pdf(opciones); };
  let d = destinos(await render({}));
  let pdf = await render(d.paginas);
  const d2 = destinos(pdf);
  if (JSON.stringify(d2.paginas) !== JSON.stringify(d.paginas)) { pdf = await render(d2.paginas); d = d2; }
  fs.writeFileSync(SALIDA, pdf); await b.close();
  const sinUsar = fs.readdirSync(CAP).filter((f) => f.endsWith('.png') && !usadas.has(f.slice(0, -4)));
  console.log(`Manual armado: ${path.relative(RAIZ, SALIDA)} · ${d.total} páginas · ${caps.length} capítulos · ${usadas.size} capturas (${(peso / 1048576).toFixed(1)} MB) · PDF ${(pdf.length / 1048576).toFixed(1)} MB · compilación ${compilacion}`);
  if (sinUsar.length) console.log(`Capturas sin usar (${sinUsar.length}): ${sinUsar.map((f) => f.slice(0, -4)).join(', ')}`);
})().catch((e) => { console.error('FALLÓ:', e.message); process.exit(1); });
