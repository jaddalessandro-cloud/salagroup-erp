/**
 * Fase 8 en pantalla, contra el emulador y con datos inventados: recibos de haberes, costo laboral y perfil Contador.
 *  - el Contador entra directo a RRHH › Tablero, ve los cuatro submenús y ningún otro menú; la campana, solo recibos;
 *  - sube un recibo desde la grilla del mes (la fila pasa a «Cargado»); el repetido ofrece reemplazar;
 *  - la matriz anual marca «Falta» y «no corresponde»; el costo laboral sale de los recibos;
 *  - los legajos, sin la columna de adjuntos personales; la baja pide la fecha;
 *  - Gastos muestra el total de haberes por estación sin nombres y sin abrir el detalle.
 *
 * Antes: `npm run emuladores` y `npm run perfiles:sembrar` (y `npm run haberes`). Después: `npm run haberes:pantalla`.
 */
const { chromium } = require('playwright');

const SITIO = process.env.SITIO || 'http://127.0.0.1:5000/';
const CLAVE = process.env.CLAVE_PRUEBA || 'PerfilPrueba2026x';
const FOTOS = process.env.FOTOS || '';
const PROY = 'demo-salagroup';
const FS = `http://127.0.0.1:8080/v1/projects/${PROY}/databases/(default)/documents/data/erp`;
const R = Date.now().toString(36).toUpperCase().slice(-5);
const HOY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
const mesMas = (p, n) => { const [y, m] = p.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const ACTUAL = HOY.slice(0, 7), P = mesMas(ACTUAL, -1), P3 = mesMas(ACTUAL, -3);
let mal = 0, bien = 0;
const ver = (ok, texto, detalle) => { console.log(`${ok ? ' ok ' : ' MAL'} ${texto}${!ok && detalle !== undefined ? ` → ${String(typeof detalle === 'string' ? detalle : JSON.stringify(detalle)).slice(0, 400)}` : ''}`); if (ok) bien += 1; else mal += 1; };
const PDF = Buffer.from('%PDF-1.4\n% recibo inventado\n%%EOF\n');
const aValor = (v) => (v === null ? { nullValue: null } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aValor(x)])) } });
const poner = async (col, id, datos) => { const r = await fetch(`${FS}/${col}/${id}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: aValor(datos).mapValue.fields }) }); if (!r.ok) throw new Error(`no se pudo sembrar ${col}/${id}`); };

(async () => {
  // legajos inventados: una persona activa desde hace tres meses y otra que ingresó este mes
  const LA = `LEG-PA${R}`, LC = `LEG-PC${R}`;
  await poner('legajos', LA, { apellido: 'Pantalla', nombre: `Ana ${R}`, cuil: '27-31222333-4', estacion: 'YPF', sector: 'Playa', contratacion: 'Tiempo indeterminado', fecha_ingreso: `${P3}-05`, estado: 'Activo' });
  await poner('legajos', LC, { apellido: 'Pantalla', nombre: `Caro ${R}`, estacion: 'Olmos', sector: 'Tienda', contratacion: 'Plazo fijo', fecha_ingreso: `${ACTUAL}-01`, estado: 'Activo' });

  const navegador = await chromium.launch({ args: ['--no-proxy-server'] });
  const errores = [];
  const entrar = async (usuario, vp = { width: 1400, height: 900 }) => {
    const ctx = await navegador.newContext({ viewport: vp, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errores.push(`${usuario}: ${e.message}`));
    await p.goto(SITIO);
    await p.waitForSelector('#ac-login:not([hidden])');
    await p.fill('#l-usuario', `prueba.${usuario}`); await p.fill('#l-clave', CLAVE); await p.click('#l-btn');
    await p.waitForSelector('#erp:not([hidden])', { timeout: 90000 });
    await p.waitForTimeout(2000);
    return p;
  };
  const ir = async (p, sub) => { await p.evaluate((s) => window.ERP.abrir(window.ERP.modDe(s), s, true), sub); await p.waitForTimeout(700); };
  const dlg = (p) => p.locator('dialog.lb-dlg[open]');
  const campo = (p, patron) => dlg(p).locator('label').filter({ hasText: patron }).locator('input, select, textarea').first();
  const error = async (p) => { await p.waitForTimeout(400); const e = dlg(p).locator('.ci-err'); return (await e.isVisible()) ? (await e.textContent()) : ''; };
  const confirmar = async (p) => { await p.locator('dialog.cf-dlg').waitFor({ timeout: 10000 }); const t = await p.locator('dialog.cf-dlg').innerText(); await p.locator('dialog.cf-dlg .cf-si').click(); return t; };
  const foto = async (p, n) => { if (FOTOS) await p.screenshot({ path: `${FOTOS}/${n}.png` }); };

  console.log('\n— Contador: entra directo a RRHH y no ve otra cosa —');
  const c = await entrar('contador');
  ver(await c.locator('#rrhh-tablero').isVisible() && await c.locator('[data-panel="dash"]').isHidden(), 'entra directo a RRHH › Tablero (sin pasar por Inicio)');
  const menus = await c.evaluate(() => [...document.querySelectorAll('.gs-navgrp')].filter((g) => !g.hidden && !g.hasAttribute('data-sin-permiso') && g.offsetParent !== null).map((g) => (g.querySelector('.sp-tab') || {}).dataset?.tab));
  ver(JSON.stringify(menus) === JSON.stringify(['rrhh']), 'el único menú es RRHH (sin Inicio)', menus);
  const subs = await c.evaluate(() => [...document.querySelectorAll('#rrhh .gs-subtabs[aria-label] .gs-subtab')].filter((b) => !b.hasAttribute('data-sin-permiso')).map((b) => b.textContent.trim()));
  ver(JSON.stringify(subs) === JSON.stringify(['Tablero', 'Costo laboral', 'Legajos', 'Cumpleaños']), 'RRHH tiene exactamente sus cuatro submenús', subs);
  await c.evaluate(() => { location.hash = 'dash'; }); await c.waitForTimeout(900);
  ver(await c.locator('#rrhh:not([hidden])').isVisible() && await c.locator('[data-panel="dash"]').isHidden(), 'la dirección de Inicio lo lleva a RRHH');
  for (const sub of ['gas-res', 'adm-venc', 'caja-ventas', 'adm-cli']) { await c.evaluate((h) => { location.hash = h; }, sub); await c.waitForTimeout(700); ver(await c.locator(`#${sub}`).isHidden(), `la dirección #${sub} no se abre`); }
  ver(!(await c.locator('#btn-black:visible, .bk-btn:visible').count()), 'no ve el botón de Black Edition');
  const tablero = await c.locator('#rrhh-tablero').innerText();
  ver(/Dotación/.test(tablero) && /Recibos faltantes de/.test(tablero) && /Altas del mes/.test(tablero), 'el tablero muestra dotación, altas, bajas y recibos faltantes');
  await foto(c, 'f8-contador-tablero');

  console.log('\n— Recibos del mes: subir desde la grilla —');
  await ir(c, 'rrhh-costo');
  const grilla = c.locator('#rrhh-costo');
  await grilla.locator('input[type=month]').fill(P); await grilla.locator('input[type=month]').dispatchEvent('change'); await c.waitForTimeout(500);
  const filaA = grilla.locator('tr', { hasText: `Ana ${R}` });
  ver(/Falta/.test(await filaA.innerText()), `la persona activa figura como «Falta» en ${P}`);
  ver(!(await grilla.locator('tr', { hasText: `Caro ${R}` }).count()), 'quien ingresó después del período no figura en la grilla');
  await filaA.locator('button', { hasText: 'Subir recibo' }).click();
  await dlg(c).waitFor();
  ver(/YPF/.test(await dlg(c).innerText()), 'el formulario trae la persona y la estación del legajo');
  await campo(c, /^Remuneración bruta/).fill('1000000'); await campo(c, /^Descuentos/).fill('170000'); await campo(c, /^Neto a pagar/).fill('800000'); await campo(c, /^Aportes y contribuciones/).fill('250000');
  await dlg(c).locator('button[type=submit]').click();
  ver(/PDF/.test(await error(c)), 'sin archivo no se guarda');
  await dlg(c).locator('input[type=file]').setInputFiles({ name: `recibo_${R}.pdf`, mimeType: 'application/pdf', buffer: PDF });
  await dlg(c).locator('button[type=submit]').click();
  ver(/No cierra/.test(await error(c)), 'bruto − descuentos ≠ neto se avisa');
  await campo(c, /^Neto a pagar/).fill('830000');
  await dlg(c).locator('button[type=submit]').click();
  const conf = await confirmar(c);
  ver(/Ana/.test(conf) && /YPF/.test(conf) && /830\.000/.test(conf) && new RegExp(P.slice(0, 4)).test(conf) && /Cargado/.test(conf), 'la confirmación muestra persona, legajo, período, estación, neto y la consecuencia', conf);
  await c.waitForTimeout(3500);
  ver(/Cargado/.test(await grilla.locator('tr', { hasText: `Ana ${R}` }).innerText()), 'la fila pasa a «Cargado»');
  await foto(c, 'f8-recibos-del-mes');

  console.log('\n— Repetido: ofrece reemplazar —');
  await ir(c, 'rrhh-leg');
  const sol = c.locator('#rh-leg-recibos');
  await sol.locator('select').selectOption(LA); await c.waitForTimeout(400);
  ver(/Cargado/.test(await sol.innerText()), 'la solapa Recibos del legajo muestra el recibo');
  await sol.locator('button', { hasText: 'Subir recibo' }).click(); await dlg(c).waitFor();
  await campo(c, /^Período/).fill(P); await campo(c, /^Período/).dispatchEvent('change');
  await campo(c, /^Empleado/).selectOption(LA);
  await campo(c, /^Remuneración bruta/).fill('1'); await campo(c, /^Descuentos/).fill('0'); await campo(c, /^Neto a pagar/).fill('1'); await campo(c, /^Aportes y contribuciones/).fill('0');
  await dlg(c).locator('input[type=file]').setInputFiles({ name: `otro_${R}.pdf`, mimeType: 'application/pdf', buffer: PDF });
  await dlg(c).locator('button[type=submit]').click();
  const rep = await c.locator('dialog.cf-dlg').waitFor({ timeout: 8000 }).then(() => c.locator('dialog.cf-dlg').innerText()).catch(async () => `sin cuadro; error: ${await error(c)}`);
  ver(/ya está cargado/i.test(rep) && /Reemplazar/.test(rep), 'el mismo recibo otra vez ofrece reemplazar', rep);
  if (await c.locator('dialog.cf-dlg').count()) await c.locator('dialog.cf-dlg .cf-no').click(); else await c.keyboard.press('Escape');
  const cols = await c.evaluate(() => [...document.querySelectorAll('#tabla-legajos thead th')].filter((t) => getComputedStyle(t).display !== 'none').map((t) => t.textContent.trim()));
  ver(!cols.includes('Documentos'), 'el Contador no ve la columna de adjuntos personales de los legajos', cols);
  ver(await c.locator('#form-legajo').isHidden(), 'el Contador no modifica legajos (sin formulario)');

  console.log('\n— Matriz anual y costo laboral —');
  await ir(c, 'rrhh-costo');
  await grilla.locator('button', { hasText: 'Matriz anual' }).click(); await c.waitForTimeout(400);
  if (P.slice(0, 4) !== ACTUAL.slice(0, 4)) { await grilla.locator('select').first().selectOption(P.slice(0, 4)); await c.waitForTimeout(400); }
  const filaM = grilla.locator('tr', { hasText: `Ana ${R}` });
  const celdas = await filaM.locator('td.rh-celda').evaluateAll((ts) => ts.map((t) => t.textContent));
  const iP = Number(P.slice(5, 7)) - 1, iP3 = Number(P3.slice(5, 7)) - 1;
  ver(celdas[iP] === '✓' && (P3.slice(0, 4) !== P.slice(0, 4) || celdas[iP3] === 'Falta') && (iP3 === 0 || P3.slice(0, 4) !== P.slice(0, 4) || celdas[iP3 - 1] === '—'), 'la matriz marca cargado, falta y «no corresponde» antes del ingreso', celdas);
  await foto(c, 'f8-matriz');
  await grilla.locator('button', { hasText: 'Costo laboral' }).click(); await c.waitForTimeout(400);
  if (P.slice(0, 4) !== ACTUAL.slice(0, 4)) { await grilla.locator('select').first().selectOption(P.slice(0, 4)); await c.waitForTimeout(400); }
  const costo = await grilla.innerText();
  ver(/Costo laboral por mes y estación/.test(costo) && /1\.250\.000/.test(costo), 'el costo laboral sale de los recibos (bruto + contribuciones)');
  ver(!/% de (las )?ventas/i.test(costo), 'nunca como porcentaje de las ventas');

  console.log('\n— Campana del Contador: solo recibos —');
  const notifs = await c.evaluate(() => { const d = window.dash.data('notificaciones'); return (d.data || []).length; });
  const vis = await c.evaluate(() => [...document.querySelectorAll('#panel-notif li.gs-notif b')].map((b) => b.textContent));
  ver(vis.every((t) => /recibo/i.test(t)), 'la campana muestra solo avisos de recibos', { notifs, vis });

  console.log('\n— Contador en el celular —');
  const m = await entrar('contador', { width: 390, height: 844 });
  await ir(m, 'rrhh-costo');
  const ancho = await m.evaluate(() => document.documentElement.scrollWidth);
  ver(ancho <= 400, 'en el celular la página no se desborda a lo ancho', ancho);
  await foto(m, 'f8-celular');

  console.log('\n— RRHH: la baja pide la fecha —');
  const rh = await entrar('rrhh');
  await ir(rh, 'rrhh-leg');
  const f = rh.locator('#form-legajo');
  if (await f.evaluate((x) => x.classList.contains('gs-plegado'))) await f.locator(':scope > h3').click();
  await f.locator('[name=nombre]').fill(`Dani ${R}`); await f.locator('[name=apellido]').fill('Pantalla'); await f.locator('[name=fecha_ingreso]').fill(`${P3}-01`); await f.locator('[name=estado]').selectOption('Baja');
  await f.locator('button[type=submit]').first().click(); await rh.waitForTimeout(800);
  ver(/fecha de baja/.test(await f.innerText()), 'dar de baja sin fecha de baja no se guarda');
  ver(await rh.locator('#rrhh .gs-subtab[data-sub="rrhh-costo"]:not([data-sin-permiso])').count() === 1, 'RRHH ve Costo laboral');

  console.log('\n— Gastos: total de haberes por estación, sin nombres —');
  const fi = await entrar('finanzas');
  await ir(fi, 'gas-res');
  const hab = await fi.locator('#gas-haberes').innerText().catch(() => '');
  ver(/Haberes por estación/.test(hab) && /YPF · netos/.test(hab), 'Gastos muestra los netos y las cargas sociales por estación', hab.slice(0, 200));
  ver(!/Ana|Pantalla/.test(hab), 'sin nombres');
  ver(await fi.locator('[data-tab="rrhh"]').evaluate((t) => { const g = t.closest('.gs-navgrp'); return !!g && (g.hidden || g.hasAttribute('data-sin-permiso')); }), 'Finanzas no ve el menú RRHH (no abre el detalle)');
  await foto(fi, 'f8-gastos-haberes');

  ver(!errores.length, 'sin errores en la página', errores);
  console.log(`\n${bien} comprobaciones bien, ${mal} mal`);
  await navegador.close();
  process.exit(mal ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
