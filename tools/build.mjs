/**
 * Arma la carpeta public/ que publica Firebase Hosting:
 *   public/index.html   pantalla de acceso + estructura del ERP
 *   public/main.js      arranque (Firebase + adaptadores), empaquetado con esbuild
 *   public/erp/*        código del ERP sin cambios (calc, app, erp, erp2, estilos)
 *   public/vendor/d3    biblioteca de gráficos
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, cpSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (...p) => join(raiz, 'src', ...p);
const pub = (...p) => join(raiz, 'public', ...p);
const leer = (p) => readFileSync(p, 'utf8');

let version;
try { version = execSync('git rev-parse --short HEAD', { cwd: raiz, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { version = ''; }
version = version || Date.now().toString(36);

rmSync(pub(), { recursive: true, force: true });
mkdirSync(pub('erp'), { recursive: true });
mkdirSync(pub('vendor'), { recursive: true });

/* ---------- estructura del ERP ---------- */
let erp = leer(src('erp', 'index.html'))
  .replace(/^<meta name="dash-[^>]*>\n/gm, '')
  .replace(/^<link rel="stylesheet" href="[^"]*">\n/gm, '')
  .replace(/^<script src="[^"]*"><\/script>\n?/gm, '');

const reemplazar = (texto, desde, hasta, nuevo, nombre) => {
  const i = texto.indexOf(desde);

  if (i < 0) {
    throw new Error(`build: no se encontró ${nombre}`);
  }

  const inicio = i + desde.length;

  let j;

  if (hasta instanceof RegExp) {
    const relativo = texto.slice(inicio).search(hasta);
    j = relativo < 0 ? -1 : inicio + relativo;
  } else {
    j = hasta ? texto.indexOf(hasta, inicio) : inicio;
  }

  if (j < 0) {
    throw new Error(`build: no se encontró el final de ${nombre}`);
  }

  return texto.slice(0, i) + nuevo + texto.slice(j);
};
// cuenta (cambiar contraseña, cerrar sesión) al pie del menú lateral
erp = reemplazar(erp, '<p class="gs-side-foot">', null, `${leer(src('shell', 'cuenta.html'))}<p class="gs-side-foot">`, 'pie del menú');
// los perfiles del tablero original pasan a ser usuarios y permisos reales del servidor
erp = reemplazar(erp, '<h2>Perfiles de usuario</h2>', /<\/div>\r?\n<div id="adm-(hist|notif)"/, `${leer(src('shell', 'paneles.html'))}`, 'perfiles de usuario');
const html = `<!doctype html>
<html lang="es-AR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0B1F3A">
<title>Sala Group — Sistema de información y gestión</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="preload" href="/__/firebase/init.json" as="fetch" crossorigin>
<script src="/tema.js?v=${version}"></script>
<link rel="stylesheet" href="/shell.css?v=${version}">
<link rel="stylesheet" href="/erp/app.css?v=${version}">
<link rel="stylesheet" href="/rediseno.css?v=${version}">
<link rel="stylesheet" href="/sistema.css?v=${version}">
<link rel="stylesheet" href="/oscuro.css?v=${version}">
</head>
<body>
<div id="erp" hidden>
${erp}
</div>
${leer(src('shell', 'acceso.html'))}
<script type="module" src="/main.js?v=${version}"></script>
</body>
</html>
`;
writeFileSync(pub('index.html'), html);

/* ---------- archivos ---------- */
// el código del ERP se publica compactado (mismos nombres y mismo orden de carga; solo sin espacios ni comentarios)
for (const f of ['prestamos.js', 'turnos.js', 'calc.js', 'app.js', 'erp.js', 'erp2.js', 'erp3.js', 'erp4.js', 'erp5.js', 'teso.js']) {
  const r = await transform(leer(src('erp', f)), { minify: true, target: 'es2020', legalComments: 'none', logLevel: 'error' });
  writeFileSync(pub('erp', f), r.code);
}
copyFileSync(src('erp', 'app.css'), pub('erp', 'app.css'));
copyFileSync(src('shell', 'shell.css'), pub('shell.css'));
copyFileSync(src('shell', 'rediseno.css'), pub('rediseno.css'));
copyFileSync(src('shell', 'sistema.css'), pub('sistema.css'));
copyFileSync(src('shell', 'oscuro.css'), pub('oscuro.css'));
copyFileSync(src('shell', 'tema.js'), pub('tema.js'));
// tipografías y logos, servidos desde el mismo sitio (la política de seguridad no admite fuentes externas)
cpSync(src('shell', 'fuentes'), pub('fuentes'), { recursive: true });
cpSync(src('shell', 'logos'), pub('logos'), { recursive: true });
copyFileSync(join(raiz, 'node_modules', 'd3', 'dist', 'd3.min.js'), pub('vendor', 'd3.min.js'));

// ícono: isotipo de Sala Group
const iso = erp.match(/<svg class="gs-logo-iso"[^>]*viewBox="([^"]+)"[^>]*>([\s\S]*?)<\/svg>/);
if (!iso) throw new Error('build: no se encontró el isotipo');
writeFileSync(pub('favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${iso[1]}"><rect x="160" y="160" width="880" height="880" rx="160" fill="#0B1F3A"/>${iso[2].replace(/var\(--sg-sky\)/g, '#4FB3E8').replace(/var\(--sg-side\)/g, '#0B1F3A')}</svg>`);

await build({
  entryPoints: [src('shell', 'main.js')],
  bundle: true, format: 'esm', minify: true, target: 'es2020', sourcemap: false,
  outfile: pub('main.js'), define: { __VERSION__: JSON.stringify(version) }, legalComments: 'none',
  // el SDK de Firestore arrastra un motor de expresiones regulares que este sistema no usa (ver src/shell/sin-re2.js)
  alias: { re2js: src('shell', 'sin-re2.js') },
});
writeFileSync(pub('main.js'), leer(pub('main.js')).replaceAll('__VERSION__', version));
console.log(`public/ listo (versión ${version})`);
