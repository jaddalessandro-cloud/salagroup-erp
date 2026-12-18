/**
 * Fase 7 en pantalla, contra el emulador y con datos inventados: Administración (Seguros, Habilitaciones, Vencimientos
 * legales), Órdenes de Trabajo y Flota y Vehículos. Carga un vehículo, su póliza y una orden desde las ventanas, abre la
 * ficha con sus seis solapas, recorre las agendas y comprueba que las direcciones viejas no quedan en blanco.
 *
 * Antes: `npm run emuladores`, `npm run perfiles:sembrar` (y, para tener más datos, `npm run operativo`).
 * Después: `npm run operativo:pantalla`.
 */
const { chromium } = require('playwright');

const SITIO = process.env.SITIO || 'http://127.0.0.1:5000/';
const CLAVE = process.env.CLAVE_PRUEBA || 'PerfilPrueba2026x';
const FOTOS = process.env.FOTOS || '';
const R = Date.now().toString(36).toUpperCase().slice(-4);
const DOM = `AC${String(Date.now() % 900 + 100)}${String.fromCharCode(65 + (Date.now() % 26))}Z`;
let mal = 0, bien = 0;
const ver = (ok, texto, detalle) => { console.log(`${ok ? ' ok ' : ' MAL'} ${texto}${!ok && detalle !== undefined ? ` → ${String(typeof detalle === 'string' ? detalle : JSON.stringify(detalle)).slice(0, 400)}` : ''}`); if (ok) bien += 1; else mal += 1; };
const PDF = Buffer.from('%PDF-1.4\n% póliza inventada\n%%EOF\n');

(async () => {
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
    await p.waitForTimeout(1500);
    return p;
  };
  const ir = async (p, sub) => { await p.evaluate((s) => window.ERP.abrir(window.ERP.modDe(s), s, true), sub); await p.waitForTimeout(700); };
  const dlg = (p) => p.locator('dialog.lb-dlg[open]');
  const campo = (p, patron) => dlg(p).locator('label').filter({ hasText: patron }).locator('input, select, textarea').first();
  const error = async (p) => { await p.waitForTimeout(400); const e = dlg(p).locator('.ci-err'); return (await e.isVisible()) ? (await e.textContent()) : ''; };
  const confirmar = async (p) => { await p.locator('dialog.cf-dlg').waitFor({ timeout: 10000 }); const t = await p.locator('dialog.cf-dlg').innerText(); await p.locator('dialog.cf-dlg .cf-si').click(); return t; };
  const foto = async (p, n) => { if (FOTOS) await p.screenshot({ path: `${FOTOS}/${n}.png` }); };
  const visible = async (p, sel) => p.locator(sel).first().isVisible();

  const p = await entrar('admin');

  console.log('\n— Menús nuevos y direcciones viejas —');
  const menus = await p.evaluate(() => [...document.querySelectorAll('[data-tab]')].map((b) => b.dataset.tab));
  ver(menus.includes('ot') && menus.includes('flota') && !menus.includes('ope'), 'Órdenes de Trabajo y Flota y Vehículos son menús propios (sin «Operativo»)', menus);
  const subs = await p.evaluate(() => [...document.querySelectorAll('#adm .gs-subtab')].map((b) => b.textContent.trim()));
  ver(JSON.stringify(subs) === JSON.stringify(['Trámites y Societario', 'Contratos', 'Seguros', 'Habilitaciones y Normativa', 'Vencimientos legales']), 'Administración tiene sus cinco submenús', subs);
  for (const [viejo, sub] of [['ope', 'ot-ordenes'], ['adm-tablero', 'adm-venc'], ['flota-tablero', 'flota-unid'], ['adm-doc', 'adm-soc'], ['ope-ot', 'ot-ordenes']]) {
    await p.evaluate((h) => { location.hash = h; }, viejo); await p.waitForTimeout(900);
    ver(await visible(p, `#${sub}:not([hidden])`), `la dirección vieja #${viejo} lleva a ${sub}`);
  }

  console.log('\n— Flota: alta de un vehículo desde la ventana —');
  await ir(p, 'flota-unid');
  await p.locator('#flota-unid button', { hasText: 'Agregar vehículo' }).click();
  await campo(p, /^Dominio/).fill('X1');
  await dlg(p).locator('button[type=submit]').click();
  ver(/formato argentino/.test(await error(p)), 'un dominio mal escrito se avisa en la ventana');
  await campo(p, /^Dominio/).fill(DOM); await campo(p, /^Tipo/).selectOption('Utilitario'); await campo(p, /^Marca/).fill('Marca'); await campo(p, /^Modelo/).fill(`Modelo ${R}`);
  await campo(p, /^Año/).fill('2022'); await campo(p, /^Titular/).selectOption('DSB Asociados'); await campo(p, /^Kilometraje/).fill('1500'); await campo(p, /^Estación asignada/).selectOption('shell');
  await dlg(p).locator('button[type=submit]').click();
  await confirmar(p); await p.waitForTimeout(2500);
  const filaV = p.locator('#flota-unid tr').filter({ hasText: DOM });
  ver(await filaV.count() === 1 && /Sin seguro vigente/.test(await filaV.innerText()), `el vehículo ${DOM} aparece en la lista, «Sin seguro vigente»`);
  await ir(p, 'flota-venc');
  ver(await p.locator('#flota-venc tr').filter({ hasText: DOM }).count() >= 1, 'sin póliza: figura en la lista de faltantes de Flota › Vencimientos');

  console.log('\n— Seguros: la póliza desde la ficha del vehículo —');
  await ir(p, 'flota-unid');
  await p.locator('#flota-unid tr').filter({ hasText: DOM }).locator('button', { hasText: 'Ficha' }).click();
  const solapas = await dlg(p).locator('.fl-solapas button').allTextContents();
  ver(JSON.stringify(solapas) === JSON.stringify(['Datos', 'Seguro', 'VTV', 'Trámites', 'Mantenimiento', 'Asignación']), 'la ficha tiene sus seis solapas', solapas);
  for (const s of solapas) { await dlg(p).locator('.fl-solapas button', { hasText: s }).click(); await p.waitForTimeout(150); }
  await dlg(p).locator('.fl-solapas button', { hasText: 'Seguro' }).click();
  ver(/Sin seguro vigente/.test(await dlg(p).innerText()), 'solapa Seguro: «Sin seguro vigente» con «Cargar póliza»');
  await foto(p, 'f7-ficha-sin-seguro');
  await dlg(p).locator('button', { hasText: 'Cargar póliza' }).click(); await p.waitForTimeout(500);
  ver(await campo(p, /^Ramo/).inputValue() === 'Automotor', 'la póliza abre con el ramo Automotor y el vehículo marcado');
  const comp = await p.evaluate(() => (window.dash.data('proveedores').data || []).find((x) => /Aseguradora/.test(x.razon_social || '')));
  if (!comp) { console.log(' (no hay aseguradora inventada: corré antes npm run operativo)'); }
  else {
    await dlg(p).locator('label').filter({ hasText: /^Compañía/ }).locator('select').selectOption(comp.id);
    const hoy = await p.evaluate(() => window.SP_HOY());
    const fin = `${Number(hoy.slice(0, 4)) + 1}${hoy.slice(4)}`;
    await campo(p, /^Número de póliza/).fill(`PANT-${R}`); await campo(p, /^Vigencia desde/).fill(hoy); await campo(p, /^Vigencia hasta/).fill(fin);
    await campo(p, /^Prima total/).fill('1200'); await campo(p, /^Cantidad de cuotas/).fill('2'); await campo(p, /^Vence la primera/).fill(hoy);
    ver(/2 cuotas mensuales/.test(await dlg(p).locator('.lb-suma').innerText()), 'el plan de cuotas se ve antes de guardar');
    await dlg(p).locator('button[type=submit]').click();
    ver(/PDF/.test(await error(p)), 'sin el PDF no se guarda');
    await dlg(p).locator('input[type=file]').setInputFiles({ name: 'poliza.pdf', mimeType: 'application/pdf', buffer: PDF });
    await dlg(p).locator('button[type=submit]').click();
    const t = await confirmar(p); await p.waitForTimeout(3000);
    ver(/rubro Seguros/.test(t), 'la confirmación dice que las cuotas van a Gastos (rubro Seguros)');
    const cuotas = await p.evaluate((d) => (window.dash.data('egresos').data || []).filter((g) => g.origen === 'Póliza' && /PANT/.test(g.concepto || '') || (g.origen === 'Póliza' && (g.concepto || '').includes(d))).length, DOM);
    ver(cuotas === 2, 'en Gastos aparecen las 2 cuotas', cuotas);
    await ir(p, 'flota-unid');
    ver(!/Sin seguro vigente/.test(await p.locator('#flota-unid tr').filter({ hasText: DOM }).innerText()), 'la lista de la flota ya muestra el seguro (se lee de la póliza)');
    await ir(p, 'adm-seg');
    ver(await p.locator('#adm-seg tr').filter({ hasText: `PANT-${R}` }).count() === 1, 'la póliza aparece en Administración › Seguros');
    await foto(p, 'f7-seguros');
    await ir(p, 'adm-venc');
    ver(await p.locator('#adm-venc tr').filter({ hasText: `PANT-${R}` }).count() >= 1, 'y en Vencimientos legales');
    await ir(p, 'flota-venc');
    ver(await p.locator('#flota-venc tr').filter({ hasText: `PANT-${R}` }).count() >= 1, 'y en Flota › Vencimientos (las dos agendas)');
  }

  console.log('\n— Órdenes de trabajo desde la pantalla —');
  await ir(p, 'ot-ordenes');
  await p.locator('#ot-ordenes button', { hasText: 'Nueva orden' }).click();
  await campo(p, /^Título/).fill(`Revisar surtidor ${R}`); await campo(p, /^Tipo/).selectOption('Reclamo'); await campo(p, /^Es de/).selectOption('Estación');
  await campo(p, /^Estación/).selectOption('ypf'); await campo(p, /^Sector/).selectOption('Surtidor');
  await campo(p, /^Responsable/).fill('Prueba'); await campo(p, /^Descripción/).fill('Gotea la manguera');
  await dlg(p).locator('button[type=submit]').click();
  ver(/surtidor/i.test(await error(p)), 'sector Surtidor pide el número de surtidor');
  await campo(p, /^Surtidor/).fill('2'); await dlg(p).locator('label', { hasText: 'Afecta las ventas' }).locator('input').check();
  await dlg(p).locator('button[type=submit]').click(); await confirmar(p); await p.waitForTimeout(2500);
  const filaO = p.locator('#ot-ordenes tr').filter({ hasText: `Revisar surtidor ${R}` });
  ver(await filaO.count() === 1 && /OT \d{4}/.test(await filaO.innerText()) && /Pendiente/.test(await filaO.innerText()), 'la orden aparece con su número, «Pendiente»');
  await filaO.locator('button', { hasText: 'En proceso' }).click(); await confirmar(p); await p.waitForTimeout(2000);
  await p.locator('#ot-ordenes tr').filter({ hasText: `Revisar surtidor ${R}` }).locator('button', { hasText: 'Finalizar' }).click();
  await campo(p, /^Trabajo realizado/).fill('Se cambió la manguera'); await campo(p, /^Costo real/).fill('0');
  await dlg(p).locator('button[type=submit]').click(); await confirmar(p); await p.waitForTimeout(2000);
  const fin = await p.evaluate((t) => { const o = (window.dash.data('ordenes_trabajo').data || []).find((x) => x.titulo === t); return o ? [o.estado, o.costo_real, o.gasto_id || ''] : null; }, `Revisar surtidor ${R}`);
  ver(fin && fin[0] === 'Finalizada' && fin[1] === 0 && !fin[2], 'finalizada sin costo y sin gasto (sale de la lista de abiertas)', fin);
  await ir(p, 'ot-tablero');
  ver(await visible(p, '#ot-tablero table'), 'el tablero de órdenes muestra el cuadro por estación');
  await foto(p, 'f7-ot-tablero');

  console.log('\n— Habilitaciones y vencimientos —');
  await ir(p, 'adm-hab');
  ver(await p.locator('#adm-hab table.adm-matriz tbody tr').count() === 4, 'la matriz tiene una fila por estación');
  await foto(p, 'f7-habilitaciones');
  await ir(p, 'adm-venc');
  ver(await visible(p, '#adm-venc .sp-tiles'), 'Vencimientos legales: agenda calculada, sin formulario');
  ver(await p.locator('#adm-venc form').count() === 0, 'no tiene formulario de carga');
  await ir(p, 'flota-mant');
  ver(await visible(p, '#flota-mant button:has-text("Convertir")'), 'el Administrador ve «Convertir los mantenimientos cargados antes»');
  await ir(p, 'dash'); await p.waitForTimeout(1500);

  console.log('\n— Perfiles —');
  const q = await entrar('administracion');
  await ir(q, 'adm-seg');
  ver(await visible(q, '#adm-seg button:has-text("Cargar póliza")'), 'Administración carga pólizas');
  const veOT = await q.evaluate(() => window.ERP_PERMISOS.ve('ot-ordenes'));
  ver(!veOT, 'Administración no ve Órdenes de Trabajo');
  const o = await entrar('operaciones');
  await ir(o, 'ot-ordenes');
  ver(await visible(o, '#ot-ordenes button:has-text("Nueva orden")'), 'Operaciones carga órdenes');
  await ir(o, 'flota-unid');
  ver(await visible(o, '#flota-unid button:has-text("Agregar vehículo")'), 'Operaciones carga vehículos');
  const c = await entrar('consulta');
  await ir(c, 'flota-unid');
  ver(!(await visible(c, '#flota-unid button:has-text("Agregar vehículo")')), 'Consulta mira sin botones de carga');
  const cel = await entrar('admin', { width: 390, height: 844 });
  await ir(cel, 'flota-unid');
  const ancho = await cel.evaluate(() => document.documentElement.scrollWidth);
  ver(ancho <= 400, 'en el celular la lista de la flota no ensancha la página', ancho);

  ver(!errores.length, 'sin errores en la página', errores);
  console.log(`\n${bien} bien, ${mal} mal`);
  await navegador.close();
  process.exit(mal ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
