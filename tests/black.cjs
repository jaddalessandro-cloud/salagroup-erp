/**
 * Prueba de pantalla de Black Edition (fase 6), en el emulador y con datos inventados.
 *
 * Entra con un Administrador sin la habilitación (no ve el botón ni lee la colección), con una persona habilitada
 * (botón, sus estados, la versión angosta, alta, modificación con diferencia, anulación, reactivación, historial,
 * accesos y respaldo) y con una persona habilitada de perfil Consulta (mira, no carga).
 *
 * Antes: emuladores levantados con el sitio armado (npm run emuladores) y `npm run perfiles:sembrar`.
 * Uso:   NODE_PATH=$(npm root -g) node tests/black.cjs            (opcional: FOTOS=carpeta)
 */
const { chromium } = require('playwright');

const SITIO = process.env.SITIO || 'http://127.0.0.1:5000/';
const CLAVE = process.env.CLAVE_PRUEBA || 'PerfilPrueba2026x';
const FS = 'http://127.0.0.1:8080/v1/projects/demo-salagroup/databases/(default)/documents';
const FOTOS = process.env.FOTOS || '';
const NRO = String(Date.now() % 100000000).padStart(8, '0');
const LIBRADOR = `Transporte El Ceibo ${Date.now().toString(36).toUpperCase().slice(-5)} SRL`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'); // una foto inventada de 1 × 1

let mal = 0, bien = 0;
const ver = (ok, texto, detalle) => { console.log(`${ok ? ' ok ' : ' MAL'} ${texto}${!ok && detalle !== undefined ? ` → ${String(typeof detalle === 'string' ? detalle : JSON.stringify(detalle)).slice(0, 400)}` : ''}`); if (ok) bien += 1; else mal += 1; };

(async () => {
  const navegador = await chromium.launch({ args: ['--no-proxy-server'] });
  const errores = [];
  const entrar = async (usuario, vp = { width: 1400, height: 900 }, extra = {}) => {
    const ctx = await navegador.newContext({ viewport: vp, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires', ...extra });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(`${usuario}: ${e.message}`));
    await p.goto(SITIO);
    await p.waitForSelector('#ac-login:not([hidden])');
    await p.fill('#l-usuario', `prueba.${usuario}`); await p.fill('#l-clave', CLAVE); await p.click('#l-btn');
    await p.waitForSelector('#erp:not([hidden])', { timeout: 90000 });
    await p.waitForTimeout(1200);
    return p;
  };
  const foto = async (p, nombre) => { if (FOTOS) await p.screenshot({ path: `${FOTOS}/${nombre}.png` }); };
  const pedir = (p, ruta) => p.evaluate(async (url) => { const t = await window.__sg.auth.currentUser.getIdToken(); return (await fetch(url, { headers: { Authorization: `Bearer ${t}` } })).status; }, `${FS}/${ruta}`);
  const campoDe = (p, patron) => p.locator('dialog.bk-dlg label').filter({ hasText: patron }).locator('input, select, textarea, output').first();
  const errorVentana = async (p) => { await p.waitForTimeout(350); const e = p.locator('dialog.bk-dlg .ci-err'); return (await e.isVisible()) ? (await e.textContent()) : ''; };
  const confirmacion = (p) => p.locator('dialog.cf-dlg');
  const filaDe = (p, numero) => p.locator('.bk-cartera tbody tr').filter({ hasText: numero });
  const tile = async (p, k) => (await p.locator('.bk-tile').filter({ has: p.locator('.k', { hasText: new RegExp(`^${k}$`, 'i') }) }).locator('.v').textContent()).trim();
  const plataN = (t) => Number(String(t).replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.'));

  /* ---------- 1 · Administrador sin la habilitación ---------- */
  console.log('\n— Administrador sin la habilitación —');
  let p = await entrar('admin');
  ver(await p.locator('#btn-black').count() === 0 && await p.locator('#bk').count() === 0, 'no ve el botón de Black Edition ni existe su pantalla');
  ver(await p.evaluate(() => window.ERP_BLACK === undefined), 'la pantalla no deja ninguna entrada a Black Edition');
  ver(await pedir(p, 'data/erp/black_cheques') === 403 && await pedir(p, 'data/erp/black_historial') === 403, 'no puede leer la colección directo contra la base, con su propia sesión');
  ver(!/black edition/i.test(await p.evaluate(() => document.body.innerText)), 'en su pantalla no aparece el nombre Black Edition');
  await p.context().close();

  /* ---------- 2 · botón ---------- */
  console.log('\n— El botón —');
  p = await entrar('reservado');
  const btn = p.locator('#btn-black');
  const caja = await btn.boundingBox();
  const estilo = () => btn.evaluate((b) => { const c = getComputedStyle(b); const i = b.querySelector('img'); const s = b.querySelector('span'); const cs = getComputedStyle(s); return { fondo: c.backgroundColor, borde: c.borderTopColor, radio: c.borderRadius, alto: b.offsetHeight, ancho: b.offsetWidth, sombra: c.boxShadow, color: cs.color, letra: cs.fontSize, peso: cs.fontWeight, espacio: cs.letterSpacing, img: [i.offsetWidth, i.offsetHeight, i.naturalWidth > 0], texto: s.textContent, visible: cs.display !== 'none' }; });
  let e = await estilo();
  ver(await btn.count() === 1 && await btn.getAttribute('aria-label') === 'Black Edition, espacio reservado', 'con la habilitación ve el botón, con su nombre accesible');
  ver(e.alto === 36 && e.radio === '8px' && e.ancho >= 130 && e.ancho <= 165, 'píldora de 36 px de alto y radio 8, ancho según el texto', e);
  ver(e.fondo === 'rgb(11, 11, 12)' && e.borde === 'rgb(42, 42, 46)' && e.color === 'rgb(232, 230, 225)', 'fondo negro #0B0B0C, borde #2A2A2E y texto marfil #E8E6E1', e);
  ver(e.texto === 'Black Edition' && e.letra === '12.5px' && e.peso === '600' && Math.abs(parseFloat(e.espacio) - 0.75) < 0.01, 'texto «Black Edition» de 12,5 px, peso 600 y 0,06 em de separación', e);
  ver(e.img[0] === 22 && e.img[1] === 22 && e.img[2], 'isotipo de 22 × 22 a la izquierda del texto (la imagen cargó)', e.img);
  const orden = await p.evaluate(() => { const t = document.querySelector('.gs-topbar'); const hijos = [...t.children]; return hijos.indexOf(document.getElementById('btn-black')) - hijos.indexOf(t.querySelector('.gs-notif-wrap')); });
  ver(orden === 1, 'está en la barra superior, a continuación de la campana', orden);
  ver(await p.locator('.gs-side #btn-black, .gs-side [data-go*="black"]').count() === 0, 'no está en el menú lateral');
  await btn.hover(); await p.waitForTimeout(250);
  const h = await estilo();
  ver(h.borde === 'rgb(74, 74, 80)' && /0\.26\)/.test(h.sombra) && h.alto === 36 && h.ancho === e.ancho, 'al pasar el cursor: borde #4A4A50 y la luz sube al 26 %, sin cambiar de tamaño', h);
  await p.mouse.move(caja.x + 10, caja.y + 10); await p.mouse.down(); await p.waitForTimeout(200);
  const pr = await estilo();
  ver(pr.fondo === 'rgb(5, 5, 6)' && /inset/.test(pr.sombra), 'presionado: fondo #050506 y relieve hundido', pr);
  await p.mouse.move(5, 500); await p.mouse.up(); await p.waitForTimeout(200); // se suelta fuera del botón: no entra
  await p.keyboard.press('Tab');
  await btn.focus(); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab'); await p.waitForTimeout(150);
  const foco = await btn.evaluate((b) => { const c = getComputedStyle(b); return { activo: document.activeElement === b, estilo: c.outlineStyle, ancho: c.outlineWidth, sep: c.outlineOffset }; });
  ver(foco.activo && foco.estilo === 'solid' && foco.ancho === '2px' && foco.sep === '2px', 'con el teclado: contorno de 2 px separado 2 px', foco);
  await foto(p, 'black-01-boton');

  /* ---------- 3 · entrar ---------- */
  console.log('\n— La pantalla —');
  await p.keyboard.press('Enter'); await p.waitForSelector('.bk-cartera', { timeout: 20000 });
  await p.waitForTimeout(350);   // la transición del botón dura 120 ms
  const a = await estilo();
  ver(await btn.getAttribute('aria-pressed') === 'true' && a.fondo === 'rgb(23, 23, 26)' && /rgb\(232, 230, 225\) 0px -2px 0px 0px inset/.test(a.sombra), 'activo: fondo #17171A y línea inferior de 2 px color marfil', a);
  const pant = await p.evaluate(() => { const m = document.querySelector('.gs-main'); const img = document.querySelector('.bk-marca'); return { tema: document.documentElement.dataset.tema, bk: document.documentElement.dataset.bk, fondo: getComputedStyle(m).backgroundColor, otros: [...m.children].filter((x) => x.id !== 'bk' && !x.classList.contains('gs-topbar') && getComputedStyle(x).display !== 'none').length, marca: img && img.naturalWidth > 0 && /marca\.webp$/.test(img.src), alt: img && img.alt }; });
  ver(pant.tema === 'oscuro' && pant.bk === '1' && pant.fondo === 'rgb(11, 11, 12)', 'adentro, tema oscuro con el mismo negro del botón como fondo', pant);
  ver(pant.otros === 0, 'la pantalla de Black Edition reemplaza a las secciones del sistema (no quedan mezcladas)', pant.otros);
  ver(pant.marca && pant.alt === 'Black Edition', 'el logo completo encabeza la pantalla');
  ver((await p.locator('.bk-tab').allTextContents()).join('|') === 'Cartera|Historial|Accesos|Respaldo', 'pestañas: Cartera, Historial, Accesos y Respaldo');
  ver((await p.locator('.bk-tile .k').allTextContents()).join('|') === 'En cartera|Importe|Aplicado|DIFERENCIA', 'arriba de la lista: la cartera y los tres totales del período (importe, aplicado y diferencia)');
  await foto(p, 'black-02-cartera');

  /* ---------- 4 · alta ---------- */
  console.log('\n— Agregar un cheque —');
  const cartera0 = plataN(await tile(p, 'En cartera'));
  await p.click('.bk-agregar'); await p.waitForSelector('dialog.bk-dlg[open]');
  ver(await campoDe(p, /^Estado/).isDisabled() && await campoDe(p, /^Estado/).inputValue() === 'En cartera', 'un cheque nuevo arranca «En cartera» (el estado no se elige)');
  ver(await p.locator('dialog.bk-dlg label').filter({ hasText: /^DIFERENCIA/ }).isHidden(), 'mientras está en cartera no se pide diferencia');
  await p.click('dialog.bk-dlg button[type=submit]');
  ver(/número/i.test(await errorVentana(p)), 'sin datos no guarda: avisa qué falta');
  await campoDe(p, /^Número/).fill(NRO);
  await campoDe(p, /^Banco/).selectOption('Banco Nación');
  await campoDe(p, /^Librador/).fill(LIBRADOR);
  await campoDe(p, /^Vencimiento/).fill('2027-01-15');
  await campoDe(p, /^Importe \(\$\)/).fill('2400000');
  await campoDe(p, /^Estación/).selectOption('olmos');
  await p.setInputFiles('dialog.bk-dlg input[type=file]', { name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('no es una foto') });
  await p.click('dialog.bk-dlg button[type=submit]');
  ver(/imagen \(JPG, PNG o WebP\) o un PDF/.test(await errorVentana(p)), 'un adjunto que no es foto ni PDF: la ventana avisa y no llega a confirmar');
  await p.setInputFiles('dialog.bk-dlg input[type=file]', { name: 'cheque frente.png', mimeType: 'image/png', buffer: PNG });
  await p.click('dialog.bk-dlg button[type=submit]');
  await confirmacion(p).waitFor();
  let t = await confirmacion(p).innerText();
  ver(/Vas a agregar un cheque a la cartera/.test(t) && t.includes(NRO) && t.includes('Banco Nación') && t.includes(LIBRADOR) && t.includes('$ 2.400.000,00') && t.includes('15/01/2027') && t.includes('Olmos'), 'el cuadro de confirmación dice qué se agrega: cheque, banco, librador, importe, vencimiento y estación', t);
  ver(t.replace(/\s+/g, ' ').includes(`La cartera pasa de $ ${new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2 }).format(cartera0)} a $ ${new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2 }).format(cartera0 + 2400000)}`) && /Solo lo ven los usuarios con acceso a Black Edition/.test(t) && /Queda en el historial reservado/.test(t), 'y sus consecuencias: cómo queda la cartera, quién lo ve y que queda en el historial reservado', t);
  await foto(p, 'black-03-confirmar-alta');
  await confirmacion(p).locator('.cf-no').click(); await p.waitForTimeout(300);
  ver(await filaDe(p, NRO).count() === 0 && await p.locator('dialog.bk-dlg[open]').count() === 1, 'cancelar la confirmación no guarda nada y deja la ventana abierta');
  await p.click('dialog.bk-dlg button[type=submit]'); await confirmacion(p).waitFor(); await confirmacion(p).locator('.cf-si').click();
  await filaDe(p, NRO).waitFor({ timeout: 15000 });
  let f = filaDe(p, NRO);
  ver(/En cartera/.test(await f.innerText()) && plataN(await tile(p, 'En cartera')) === cartera0 + 2400000, 'el cheque aparece en la lista «En cartera» y la cartera sube lo que decía la confirmación');
  ver((await f.locator('td.bk-dif').textContent()).trim() === '—' && (await f.locator('td.bk-apl').textContent()).trim() === '—', 'un cheque «En cartera» no tiene diferencia: la celda muestra una raya, no un cero');
  // adjunto: se le pide al servidor y se ve en una ventana de la misma pantalla; no hay enlace ni pestaña nueva
  ver(await p.locator('#bk a[href*="adjunto"]').count() === 0 && await f.locator('button.bk-adj').count() === 1, 'el adjunto no es un enlace: es un botón que se lo pide al servidor');
  const pestanas = p.context().pages().length;
  await f.locator('button.bk-adj').click();
  await p.waitForSelector('dialog.bk-ver[open] img.bk-adj-img', { timeout: 15000 });
  const fotoAdj = await p.evaluate(async () => { const i = document.querySelector('dialog.bk-ver img.bk-adj-img'); await i.decode().catch(() => {}); return { src: i.src.slice(0, 5), ancho: i.naturalWidth, tit: document.querySelector('dialog.bk-ver h3').textContent, sub: document.querySelector('dialog.bk-ver .ci-sub').textContent }; });
  ver(fotoAdj.src === 'blob:' && fotoAdj.ancho === 1 && fotoAdj.tit.includes(NRO) && fotoAdj.sub.includes('cheque frente.png') && p.context().pages().length === pestanas, '«Ver adjunto» muestra la foto en una ventana de Black Edition, sin abrir otra pestaña', fotoAdj);
  const [bajada] = await Promise.all([p.waitForEvent('download'), p.click('dialog.bk-ver button[type=submit]')]);
  ver(bajada.suggestedFilename() === 'cheque frente.png', 'desde esa ventana se puede descargar el adjunto', bajada.suggestedFilename());
  await p.locator('dialog.bk-ver .ci-pie button', { hasText: 'Cerrar' }).click(); await p.waitForTimeout(200);
  ver(await p.locator('dialog.bk-ver').count() === 0, 'y se cierra sin dejar nada abierto');
  // duplicado
  await p.click('.bk-agregar'); await p.waitForSelector('dialog.bk-dlg[open]');
  await campoDe(p, /^Número/).fill(String(Number(NRO))); await campoDe(p, /^Banco/).selectOption('Banco Nación'); await campoDe(p, /^Librador/).fill(LIBRADOR.toUpperCase());
  await campoDe(p, /^Vencimiento/).fill('2027-02-10'); await campoDe(p, /^Importe \(\$\)/).fill('100');
  await p.click('dialog.bk-dlg button[type=submit]');
  ver(/Ya hay un cheque con ese número, banco y librador/.test(await errorVentana(p)), 'cheque duplicado: la ventana avisa y no llega a confirmar');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  /* ---------- 5 · modificar con diferencia ---------- */
  console.log('\n— Modificar: destino, DIFERENCIA e importe aplicado —');
  await filaDe(p, NRO).locator('button', { hasText: 'Modificar' }).click(); await p.waitForSelector('dialog.bk-dlg[open]');
  await campoDe(p, /^Estado/).selectOption('Negociado');
  ver(await p.locator('dialog.bk-dlg label').filter({ hasText: /^DIFERENCIA/ }).isVisible(), 'al salir de «En cartera» aparece la DIFERENCIA');
  const apl = campoDe(p, /^Importe aplicado/);
  ver(await apl.evaluate((x) => x.tagName) === 'OUTPUT', 'el importe aplicado no es un campo: no se puede escribir');
  await p.click('dialog.bk-dlg button[type=submit]');
  ver(/DESTINO/.test(await errorVentana(p)), 'sin destino no guarda: es obligatorio cuando deja de estar en cartera');
  await campoDe(p, /^DESTINO/).fill('Cambiado en financiera');
  await p.click('dialog.bk-dlg button[type=submit]');
  ver(/Falta la DIFERENCIA/.test(await errorVentana(p)), 'sin diferencia no guarda: en «Negociado» es obligatoria');
  await campoDe(p, /^DIFERENCIA/).fill('144000');
  ver((await apl.textContent()).trim() === '$ 2.256.000,00', 'al escribir la diferencia, al lado se ve el importe aplicado que resulta (importe menos diferencia)', await apl.textContent());
  await p.click('dialog.bk-dlg button[type=submit]');
  ver(/sin motivo/.test(await errorVentana(p)), 'una diferencia distinta de cero no se guarda sin motivo');
  await campoDe(p, /^DIFERENCIA/).fill('-1500');
  ver((await apl.textContent()).trim() === '$ 2.401.500,00' && await campoDe(p, /^Motivo de la diferencia/).inputValue() === 'Ajuste a favor', 'diferencia negativa: el aplicado sube y propone el motivo «Ajuste a favor»');
  await campoDe(p, /^Motivo de la diferencia/).selectOption('Redondeo');
  await p.click('dialog.bk-dlg button[type=submit]');
  ver(/Ajuste a favor/.test(await errorVentana(p)), 'diferencia negativa con otro motivo: no guarda');
  await campoDe(p, /^DIFERENCIA/).fill('144000'); await campoDe(p, /^Motivo de la diferencia/).selectOption('Descuento por cambio');
  await p.click('dialog.bk-dlg button[type=submit]'); await confirmacion(p).waitFor();
  t = (await confirmacion(p).innerText()).replace(/\s+/g, ' ');
  ver(t.includes(`Vas a modificar el cheque ${NRO}`) && /Estado En cartera Negociado/.test(t) && /Destino \(vacío\) Cambiado en financiera/.test(t) && /Importe aplicado \(vacío\) \$ 2\.256\.000,00/.test(t), 'la confirmación muestra el antes y el después de estado, destino e importe aplicado', t);
  ver(/DIFERENCIA \$ 144\.000,00 \(6 %\) · Motivo: Descuento por cambio/.test(t) && /Sale de la cartera/.test(t) && /La diferencia de enero de 2027 pasa de/.test(t) && /El estado anterior queda en el historial reservado/.test(t), 'y la diferencia con su porcentaje y motivo, que sale de la cartera y cómo queda la diferencia del mes', t);
  ver(await confirmacion(p).locator('input[name=tilde]').count() === 0, 'con una diferencia del 6 % no pide confirmación reforzada');
  await foto(p, 'black-04-confirmar-modificacion');
  await confirmacion(p).locator('.cf-si').click(); await p.waitForSelector('dialog.bk-dlg', { state: 'detached' }); await p.waitForTimeout(600);
  f = filaDe(p, NRO);
  const dif = await f.locator('td.bk-dif').evaluate((td) => ({ texto: td.textContent.trim(), clase: td.className, color: getComputedStyle(td).color, alinea: getComputedStyle(td).textAlign, visible: td.getBoundingClientRect().right <= window.innerWidth && td.getBoundingClientRect().left >= 0 }));
  ver(dif.texto === '$ 144.000,00' && /bk-pos/.test(dif.clase) && dif.color === 'rgb(255, 138, 128)' && dif.alinea === 'right' && dif.visible, 'en la lista la DIFERENCIA queda a la vista, alineada a la derecha y en rojo por ser positiva', dif);
  ver((await f.locator('td.bk-apl').textContent()).trim() === '$ 2.256.000,00' && /Negociado/.test(await f.innerText()) && /Cambiado en financiera/.test(await f.innerText()), 'y la fila muestra estado, destino e importe aplicado');
  // más del 15 %
  await f.locator('button', { hasText: 'Modificar' }).click(); await p.waitForSelector('dialog.bk-dlg[open]');
  await campoDe(p, /^DIFERENCIA/).fill('2400000.01');
  await p.click('dialog.bk-dlg button[type=submit]');
  ver(/mayor que el importe/.test(await errorVentana(p)), 'una diferencia mayor que el importe no se puede guardar');
  await campoDe(p, /^DIFERENCIA/).fill('500000');
  await p.click('dialog.bk-dlg button[type=submit]'); await confirmacion(p).waitFor();
  t = (await confirmacion(p).innerText()).replace(/\s+/g, ' ');
  ver(/La diferencia es el 20,8 % del importe del cheque: supera el 15 %/.test(t) && await confirmacion(p).locator('input[name=tilde]').count() === 1 && /Revisé la diferencia/.test(t), 'diferencia de más del 15 %: la confirmación lo dice en línea aparte y pide tildar «Revisé la diferencia»', t);
  await confirmacion(p).locator('.cf-si').click(); await p.waitForTimeout(300);
  ver(await confirmacion(p).count() === 1 && /Revisé la diferencia/.test(await confirmacion(p).locator('.ci-err').textContent()), 'sin tildar no deja seguir');
  await foto(p, 'black-05-confirmar-15');
  await confirmacion(p).locator('input[name=tilde]').check(); await confirmacion(p).locator('.cf-si').click();
  await p.waitForSelector('dialog.bk-dlg', { state: 'detached' }); await p.waitForTimeout(600);
  ver((await filaDe(p, NRO).locator('td.bk-apl').textContent()).trim() === '$ 1.900.000,00', 'tildando, se guarda y el aplicado se recalcula');
  // diferencia cero: en gris
  await filaDe(p, NRO).locator('button', { hasText: 'Modificar' }).click(); await p.waitForSelector('dialog.bk-dlg[open]');
  await campoDe(p, /^Estado/).selectOption('Cobrado'); await campoDe(p, /^DIFERENCIA/).fill('0');
  await p.click('dialog.bk-dlg button[type=submit]'); await confirmacion(p).waitFor(); await confirmacion(p).locator('.cf-si').click();
  await p.waitForSelector('dialog.bk-dlg', { state: 'detached' }); await p.waitForTimeout(600);
  const cero = await filaDe(p, NRO).locator('td.bk-dif').evaluate((td) => ({ texto: td.textContent.trim(), clase: td.className }));
  ver(cero.texto === '$ 0,00' && /bk-cero/.test(cero.clase), 'una diferencia en cero se muestra en gris', cero);

  /* ---------- 6 · filtros ---------- */
  console.log('\n— Filtros y totales —');
  await p.locator('.bk-barra input[type=search]').fill(NRO); await p.waitForTimeout(300);
  ver(await p.locator('.bk-cartera tbody tr').count() === 1 && plataN(await tile(p, 'Importe')) === 2400000 && plataN(await tile(p, 'Aplicado')) === 2400000 && plataN(await tile(p, 'DIFERENCIA')) === 0, 'al buscar, la lista y los tres totales muestran solo lo filtrado');
  await p.locator('.bk-barra label').filter({ hasText: /^Estación/ }).locator('select').selectOption('shell'); await p.waitForTimeout(300);
  ver(await filaDe(p, NRO).count() === 0, 'la estación solo filtra la cartera: con otra estación el cheque no aparece');
  await p.locator('.bk-barra label').filter({ hasText: /^Estación/ }).locator('select').selectOption('olmos');
  await p.locator('.bk-barra label').filter({ hasText: /^Período/ }).locator('select').selectOption('mes'); await p.waitForTimeout(300);
  ver(await filaDe(p, NRO).count() === 0, 'el período filtra por vencimiento');
  await p.locator('.bk-barra label').filter({ hasText: /^Período/ }).locator('select').selectOption('todo'); await p.waitForTimeout(300);

  /* ---------- 7 · anular y reactivar ---------- */
  console.log('\n— Anular y reactivar —');
  await filaDe(p, NRO).locator('button', { hasText: 'Anular' }).click(); await confirmacion(p).waitFor();
  t = (await confirmacion(p).innerText()).replace(/\s+/g, ' ');
  ver(t.includes(`Vas a anular el cheque ${NRO}`) && /Sale de los totales de importe, aplicado/.test(t) && /No se borra: queda como Anulado en el historial reservado/.test(t) && /Solo un usuario con acceso a Black Edition puede reactivarlo/.test(t) && /Motivo \(obligatorio/.test(t), 'la confirmación de anular dice que no se borra, qué totales cambian y pide el motivo', t);
  await confirmacion(p).locator('.cf-si').click(); await p.waitForTimeout(250);
  ver(await confirmacion(p).count() === 1, 'sin motivo no anula');
  await foto(p, 'black-06-confirmar-anular');
  await confirmacion(p).locator('textarea[name=motivo]').fill('Cargado dos veces en la prueba'); await confirmacion(p).locator('.cf-si').click();
  await p.waitForTimeout(1500);
  ver(await filaDe(p, NRO).count() === 0, 'anulado: sale de la lista y de los totales');
  await p.locator('.bk-chk input').check(); await p.waitForTimeout(300);
  f = filaDe(p, NRO);
  ver(await f.count() === 1 && /Anulado/.test(await f.innerText()) && await f.locator('button', { hasText: 'Reactivar' }).count() === 1 && await f.locator('button', { hasText: 'Modificar' }).count() === 0, 'con «Mostrar anulados» se ve, tachado, y solo se puede reactivar');
  await f.locator('button', { hasText: 'Reactivar' }).click(); await confirmacion(p).waitFor();
  ver(/Estado Anulado Cobrado/.test((await confirmacion(p).innerText()).replace(/\s+/g, ' ')), 'reactivar: la confirmación dice a qué estado vuelve');
  await confirmacion(p).locator('.cf-si').click(); await p.waitForTimeout(1500);
  ver(/Cobrado/.test(await filaDe(p, NRO).innerText()), 'reactivado: vuelve al estado que tenía');
  await p.locator('.bk-chk input').uncheck();

  /* ---------- 8 · historial, accesos, respaldo ---------- */
  console.log('\n— Historial, accesos y respaldo —');
  await p.click('[data-bk-tab="historial"]'); await p.waitForTimeout(800);
  await p.locator('.bk-barra input[type=search]').fill(NRO); await p.waitForTimeout(300);
  const acc = await p.locator('.bk-accion').allTextContents();
  ver(JSON.stringify([...acc].sort()) === JSON.stringify(['Alta', 'Anulación', 'Modificación', 'Modificación', 'Modificación', 'Reactivación']), 'el historial reservado tiene cada movimiento del cheque', acc);
  t = await p.locator('.bk-lista').innerText();
  ver(/Prueba Con Acceso/.test(t) && /Estado: En cartera → Negociado/.test(t) && /Motivo: Cargado dos veces en la prueba/.test(t), 'con quién lo hizo, qué cambió y el motivo de la anulación');
  await foto(p, 'black-07-historial');
  await p.click('[data-bk-tab="accesos"]'); await p.waitForSelector('.bk-lista table'); await p.waitForTimeout(600);
  t = await p.locator('.bk-lista').innerText();
  ver(/Prueba Con Acceso \(vos\)/.test(t) && (t.match(/Con acceso/g) || []).length === 3 && await p.locator('.bk-lista button', { hasText: 'Dar acceso' }).count() >= 9, 'Accesos: quién tiene la habilitación y a quién se le puede dar', t.slice(0, 300));
  await p.locator('.bk-lista tr').filter({ hasText: 'Prueba Administrador' }).locator('button', { hasText: 'Dar acceso' }).first().click(); await confirmacion(p).waitFor();
  t = (await confirmacion(p).innerText()).replace(/\s+/g, ' ');
  ver(/Vas a dar acceso a Black Edition a Prueba Administrador/.test(t) && /sea cual sea su perfil/.test(t) && /Queda en el historial reservado/.test(t), 'dar acceso pide confirmación y explica qué va a poder ver esa persona');
  await confirmacion(p).locator('.cf-no').click();
  await p.click('[data-bk-tab="respaldo"]'); await p.waitForTimeout(1500);
  t = await p.locator('.bk-cuerpo').innerText();
  ver(/no van en el respaldo general/.test(t) && await p.locator('.bk-respaldo button', { hasText: 'Bajar el último respaldo' }).count() === 1 && await p.locator('.bk-respaldo button', { hasText: 'Hacer un respaldo ahora' }).count() === 1, 'Respaldo: explica que va aparte del general y deja bajarlo o hacer uno');
  await p.locator('.bk-respaldo button', { hasText: 'Hacer un respaldo ahora' }).click();
  await p.waitForFunction(() => /Respaldo hecho/.test((document.querySelector('.bk-msg') || {}).textContent || ''), null, { timeout: 30000 });
  ver(/Respaldo hecho y comprobado/.test(await p.locator('.bk-msg').textContent()) && /Comprobado/.test(await p.locator('.bk-respaldo').innerText()), 'el respaldo reservado se hace y queda comprobado');
  const [descarga] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.locator('.bk-respaldo button', { hasText: 'Bajar el último respaldo' }).click()]);
  const ruta = await descarga.path(); const bajado = JSON.parse(require('fs').readFileSync(ruta, 'utf8'));
  ver(/^black-edition_.*\.json$/.test(descarga.suggestedFilename()) && bajado.formato === 'salagroup-erp-black/1' && bajado.registros.black_cheques.some((c) => c.numero === NRO), 'y se baja como archivo, con el cheque adentro', descarga.suggestedFilename());
  await p.locator('.bk-respaldo button', { hasText: 'Reponer lo que falte' }).click();
  await p.waitForFunction(() => /No falta nada/.test((document.querySelector('.bk-msg') || {}).textContent || ''), null, { timeout: 30000 });
  ver(await confirmacion(p).count() === 0, '«Reponer lo que falte»: si no falta nada lo dice y no toca la base');
  await foto(p, 'black-08-respaldo');

  /* ---------- 9 · salir ---------- */
  console.log('\n— Salir —');
  await p.click('[data-bk-tab="cartera"]'); await p.waitForSelector('.bk-cartera');
  await p.locator('.gs-nav [data-mod], .gs-side [data-go], .gs-side button').filter({ hasText: /^Gastos/ }).first().click(); await p.waitForTimeout(700);
  const fuera = await p.evaluate((n) => ({ oculto: document.getElementById('bk').hidden, tema: document.documentElement.dataset.tema || '', bk: document.documentElement.dataset.bk || '', presionado: document.getElementById('btn-black').getAttribute('aria-pressed'), queda: document.getElementById('bk').innerText.includes(n) || document.body.innerText.includes(n), secciones: [...document.querySelector('.gs-main').children].filter((x) => x.id !== 'bk' && getComputedStyle(x).display !== 'none').length }), NRO);
  ver(fuera.oculto && fuera.tema === '' && fuera.bk === '' && fuera.presionado === 'false' && fuera.secciones > 1, 'ir a otra sección del menú sale de Black Edition y vuelve el tema que tenía la persona', fuera);
  ver(!fuera.queda, 'al salir no queda ningún dato de los cheques en la pantalla');
  await btn.click(); await p.waitForSelector('.bk-cartera'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  ver(await p.locator('#bk').isHidden(), 'también se sale con Escape o con el mismo botón');
  await p.context().close();

  /* ---------- 10 · habilitación con perfil Consulta ---------- */
  console.log('\n— Habilitación con perfil Consulta —');
  p = await entrar('reservado.consulta');
  await p.click('#btn-black'); await p.waitForSelector('.bk-cartera');
  ver(await filaDe(p, NRO).count() === 1 && await p.locator('.bk-agregar').count() === 0 && await p.locator('.bk-cartera button', { hasText: /Modificar|Anular|Reactivar/ }).count() === 0, 've la cartera, pero no tiene «Agregar cheque», «Modificar» ni «Anular»');
  await p.click('[data-bk-tab="respaldo"]'); await p.waitForTimeout(1200);
  ver(await p.locator('.bk-respaldo button', { hasText: 'Hacer un respaldo ahora' }).count() === 0 && await p.locator('.bk-respaldo button', { hasText: 'Reponer lo que falte' }).count() === 0 && await p.locator('.bk-respaldo button', { hasText: 'Bajar el último respaldo' }).count() === 1, 'puede bajar el respaldo reservado, no hacer uno nuevo ni reponer');
  await p.context().close();

  /* ---------- 11 · celular ---------- */
  console.log('\n— En el celular —');
  p = await entrar('reservado', { width: 390, height: 800 }, { isMobile: true, hasTouch: true });
  const c = await p.locator('#btn-black').evaluate((b) => ({ ancho: b.offsetWidth, alto: b.offsetHeight, texto: getComputedStyle(b.querySelector('span')).display, img: b.querySelector('img').offsetWidth, nombre: b.getAttribute('aria-label'), visible: b.getBoundingClientRect().right <= window.innerWidth }));
  ver(c.ancho === 36 && c.alto === 36 && c.texto === 'none' && c.img === 22 && c.visible && c.nombre === 'Black Edition, espacio reservado', 'versión angosta: solo el isotipo en un cuadrado de 36 × 36, con su nombre accesible', c);
  await foto(p, 'black-09-celular-boton');
  await p.tap('#btn-black'); await p.waitForSelector('.bk-cartera');
  const m = await p.evaluate(() => ({ ancho: document.documentElement.scrollWidth, vista: window.innerWidth, dif: [...document.querySelectorAll('.bk-cartera td.bk-dif')].every((td) => { const r = td.getBoundingClientRect(); return r.width > 0 && r.right <= window.innerWidth + 1; }) }));
  ver(m.ancho <= m.vista + 1 && m.dif, 'la cartera entra en la pantalla del celular, sin correr hacia el costado, con la DIFERENCIA a la vista', m);
  await p.tap('.bk-agregar'); await p.waitForSelector('dialog.bk-dlg[open]');
  const dl = await p.locator('dialog.bk-dlg').evaluate((d) => { const r = d.getBoundingClientRect(); return { izq: r.left, der: r.right, vista: window.innerWidth }; });
  ver(dl.izq >= 0 && dl.der <= dl.vista + 1, 'la ventana del cheque entra en la pantalla del celular', dl);
  await foto(p, 'black-10-celular-ventana');
  await p.context().close();

  ver(errores.length === 0, 'sin errores de página', errores.join(' | '));
  await navegador.close();
  console.log(`\n${mal ? 'HAY PROBLEMAS' : 'BLACK EDITION (PANTALLA) OK'}: ${bien} bien, ${mal} mal`);
  process.exit(mal ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
