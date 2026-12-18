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
    // El navegador de la prueba usa la hora de la Argentina, como el de quien usa el sistema: el servidor fecha con esa
    // hora, y con otra la prueba fallaba cada noche entre las 21 y las 24 (la máquina de prueba ya estaba en «mañana»).
    const ctx = await navegador.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true, timezoneId: 'America/Argentina/Buenos_Aires' });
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
        if (x.type === 'file') { const dt = new DataTransfer(); dt.items.add(new File([`%PDF-1.4 ${v}`], 'prueba.pdf', { type: 'application/pdf' })); x.files = dt.files; x.dispatchEvent(new Event('change', { bubbles: true })); continue; } // un PDF inventado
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
  /* ---- ventanas de carga de la fase 5 (dialog.lb-dlg): gastos, comprobantes, órdenes, recepciones, pagos y cobros ---- */
  const V = {
    /** abre la sección y toca el botón que abre la ventana */
    boton: async (p, sec, texto) => { await abrir(p, sec); await p.locator(`[data-subpanel="${sec}"] button:visible`, { hasText: texto }).first().click(); await p.waitForSelector('dialog.lb-dlg[open]'); await p.waitForTimeout(150); },
    /** pone un valor en el campo cuyo rótulo empieza con `rot`; devuelve '' o lo que faltó */
    poner: (p, rot, valor) => p.evaluate(({ rot, valor }) => {
      const d = document.querySelector('dialog.lb-dlg[open]'); if (!d) return 'no hay una ventana abierta';
      const l = [...d.querySelectorAll('label')].find((x) => x.offsetParent !== null && ((x.firstChild && x.firstChild.textContent) || '').trim().startsWith(rot));
      if (!l) return `no está el campo «${rot}»`;
      const x = l.querySelector('select, input:not([type=search]):not([type=file])') || l.querySelector('input');
      if (x.type === 'checkbox') { if (x.checked !== !!valor) x.click(); return ''; }
      if (x.tagName === 'SELECT') { const o = [...x.options].find((o) => o.value === String(valor) || o.text === String(valor) || o.text.startsWith(String(valor))); if (!o) return `«${rot}» no tiene la opción ${valor}: ${[...x.options].map((o) => o.text).slice(0, 8).join('|')}`; x.value = o.value; } else x.value = valor;
      x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); return '';
    }, { rot, valor }),
    /** llena en orden [[rótulo, valor], …]; devuelve los campos que no encontró (vacío si están todos) */
    // (dos rótulos especiales: '@tercero' elige la ficha por su código y '@casilla' marca una casilla por su texto)
    llenar: async (p, campos) => { const mal = []; for (const [k, v] of campos) { const e = k === '@tercero' ? await V.tercero(p, v) : k === '@casilla' ? await V.casilla(p, v) : await V.poner(p, k, v); if (e) mal.push(e); await p.waitForTimeout(40); } return mal.join(' · '); },
    casilla: (p, texto, on = true) => p.evaluate(({ texto, on }) => { const d = document.querySelector('dialog.lb-dlg[open]'); const l = [...d.querySelectorAll('label')].find((x) => x.offsetParent !== null && x.textContent.includes(texto) && x.querySelector('input[type=checkbox]')); if (!l) return `no está la casilla «${texto}»`; const c = l.querySelector('input'); if (c.checked !== on) c.click(); return ''; }, { texto, on }),
    /** elige la ficha del cliente o del proveedor (por su código) */
    tercero: async (p, id) => { const e = await p.evaluate((id) => { const d = document.querySelector('dialog.lb-dlg[open]'); const s = d.querySelector('.lb-tercero select'); if (!s) return 'la ventana no pide cliente o proveedor'; if (![...s.options].some((o) => o.value === id)) return `la ficha ${id} no está en la lista`; s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); return ''; }, id); await p.waitForTimeout(250); return e; },
    /** envía la ventana; devuelve '' si cerró (se guardó) o el mensaje que quedó a la vista */
    enviar: async (p, rotulo) => {
      if (rotulo) await p.locator('dialog.lb-dlg[open] .ci-pie button', { hasText: rotulo }).first().click(); else await p.locator('dialog.lb-dlg[open] .ci-pie button[type=submit]').click();
      for (let i = 0; i < 100; i += 1) {
        await p.waitForTimeout(150);
        const e = await p.evaluate(() => { const d = document.querySelector('dialog.lb-dlg[open]'); if (!d) return { cerro: true }; const er = d.querySelector('.ci-err'); return { cerro: false, err: er && !er.hidden ? er.textContent : '', ocupado: d.querySelector('.ci-pie button[type=submit]').disabled }; });
        if (e.cerro) { await p.waitForTimeout(700); return ''; }
        if (e.err && !e.ocupado) return e.err;
      }
      return '(no cerró ni dio error)';
    },
    /** reparto entre estaciones de la ventana abierta («Varias estaciones…»): marca `ids`, elige el modo y, a mano, pone los importes; devuelve lo que quedó a la vista */
    reparto: (p, { ids, modo, importes } = {}) => p.evaluate(async ({ ids, modo, importes }) => {
      const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const c = document.querySelector('dialog.lb-dlg[open] .lb-reparto'); if (!c) return { error: 'la ventana no tiene reparto entre estaciones' };
      const cs = [...c.querySelectorAll('.imp-est input[type=checkbox]')];
      const inicial = { visible: !c.hidden, marcadas: cs.filter((x) => x.checked).map((x) => x.value) };
      if (ids) for (const x of cs) if (x.checked !== ids.includes(x.value)) { x.click(); await pausa(30); }
      if (modo) { [...c.querySelectorAll('.imp-modo')].find((b) => (modo === 'manual' ? /mano/i : /iguales/i).test(b.textContent)).click(); await pausa(40); }
      for (const [nombre, v] of Object.entries(importes || {})) { const i = [...c.querySelectorAll('.imp-fila input')].find((x) => (x.getAttribute('aria-label') || '').endsWith(` ${nombre}`)); if (!i) return { error: `el reparto no tiene a ${nombre}` }; i.value = String(v); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); await pausa(40); }
      const pie = c.querySelector('.imp-pie');
      return { inicial, marcadas: cs.filter((x) => x.checked).map((x) => x.value), pie: pie.textContent, mal: pie.classList.contains('mal') };
    }, { ids, modo, importes }),
    cerrar: async (p) => { await p.evaluate(() => document.querySelectorAll('dialog.lb-dlg[open]').forEach((d) => d.close())); await p.waitForTimeout(120); },
    abierta: (p) => p.evaluate(() => !!document.querySelector('dialog.lb-dlg[open]')),
    /** marca en la ventana de pago o de cobro el renglón que contiene `texto` (y, si se da, el importe que se le aplica) */
    aplicar: (p, texto, importe) => p.evaluate(({ texto, importe }) => {
      const d = document.querySelector('dialog.lb-dlg[open]'); const tr = [...d.querySelectorAll('.lb-aplica tr')].find((t) => t.textContent.includes(texto));
      if (!tr) return `no está «${texto}» entre lo pendiente: ${(d.querySelector('.lb-aplica') || d).innerText.slice(0, 300)}`;
      const c = tr.querySelector('input[type=checkbox]'); if (!c.checked) c.click();
      if (importe != null) { const n = tr.querySelector('input[type=number]'); n.value = String(importe); n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); }
      return '';
    }, { texto, importe }),
    /** toca un botón del renglón de la tabla (o del grupo) que contiene `texto` */
    enFila: async (p, sec, texto, rotulo) => {
      await abrir(p, sec);
      const r = await p.evaluate(({ sec, texto, rotulo }) => {
        const tr = [...document.querySelectorAll(`[data-subpanel="${sec}"] tbody tr`)].find((t) => t.textContent.includes(texto)); if (!tr) return `no está el renglón «${texto}»`;
        const b = [...tr.querySelectorAll('button')].find((x) => x.textContent.trim() === rotulo); if (!b) return `el renglón no ofrece «${rotulo}»: ${[...tr.querySelectorAll('button')].map((x) => x.textContent.trim()).join('|')}`;
        b.click(); return '';
      }, { sec, texto, rotulo });
      await p.waitForTimeout(350); return r;
    },
    /** anula desde el renglón y espera a que el servidor termine (el renglón sale de la lista o deja de ofrecer «Anular») */
    anular: async (p, sec, texto) => {
      const e = await V.enFila(p, sec, texto, 'Anular'); if (e) return e;
      for (let i = 0; i < 50; i += 1) {
        await p.waitForTimeout(300);
        const sigue = await p.evaluate(({ sec, texto }) => { const tr = [...document.querySelectorAll(`[data-subpanel="${sec}"] tbody tr`)].find((t) => t.textContent.includes(texto)); return !!tr && [...tr.querySelectorAll('button')].some((x) => x.textContent.trim() === 'Anular'); }, { sec, texto });
        if (!sigue) break;
      }
      await p.waitForTimeout(700); return '';
    },
    /** botones que ofrece el renglón que contiene `texto` */
    botonesDe: async (p, sec, texto) => { await abrir(p, sec); return p.evaluate(({ sec, texto }) => { const tr = [...document.querySelectorAll(`[data-subpanel="${sec}"] tbody tr`)].find((t) => t.textContent.includes(texto)); return tr ? [...tr.querySelectorAll('button')].map((x) => x.textContent.trim()) : null; }, { sec, texto }); },
    /** rótulos de los campos que la ventana abierta tiene a la vista */
    rotulos: (p) => p.evaluate(() => { const d = document.querySelector('dialog.lb-dlg[open]'); return d ? [...d.querySelectorAll('label')].filter((x) => x.offsetParent !== null).map((x) => ((x.firstChild && x.firstChild.textContent) || x.textContent || '').trim()) : []; }),
    /** carga por una ventana (botón de la sección → campos → guardar) y devuelve { e: '' o el mensaje que quedó a la vista, id del registro nuevo de `col`, rotulos } */
    cargar: async (p, sec, boton, col, campos, opciones = {}) => {
      const antes = new Set(((await enBase(`data/erp/${col}`)) || []).map((x) => x.id));
      await V.boton(p, sec, boton);
      const rotulos = await V.rotulos(p);
      const e = (await V.llenar(p, campos)) || (opciones.antes ? await opciones.antes() : '') || await V.enviar(p, opciones.enviar);
      if (e) await V.cerrar(p);
      const nuevos = ((await enBase(`data/erp/${col}`)) || []).filter((x) => !antes.has(x.id));
      return { e, id: nuevos[0] ? nuevos[0].id : null, doc: nuevos[0] || null, n: nuevos.length, rotulos };
    },
    /** Gastos › Todos los gastos › «Cargar un gasto» */
    gasto: (p, campos) => V.cargar(p, 'fin-egresos', 'Cargar un gasto', 'egresos', campos),
    /** Facturación › Comprobantes emitidos › «Cargar un comprobante emitido» */
    emitido: (p, campos) => V.cargar(p, 'adm-fac', 'Cargar un comprobante emitido', 'facturas', campos),
    /** pago a un proveedor o cobro a un cliente: elige la ficha, marca lo que cancela y completa el medio */
    pago: async (p, { sec, boton, col, tercero, aplicar = [], campos = [] }) => V.cargar(p, sec, boton, col, [['@tercero', tercero]], { antes: async () => { for (const [texto, importe] of aplicar) { const e = await V.aplicar(p, texto, importe); if (e) return e; } return V.llenar(p, campos); } }),
    /** Compras y Pagos › Órdenes de compra › «Nueva orden de compra»: renglones [[producto, cantidad, precio estimado sin impuestos]] */
    orden: (p, { tercero, categoria, destinos = ['Shell'], renglones = [], campos = [], emitir = true }) => V.cargar(p, 'compras-oc', 'Nueva orden de compra', 'ordenes_compra', [...(tercero ? [['@tercero', tercero]] : []), ['Categoría', categoria], ...destinos.map((d) => ['@casilla', d]), ...campos], { enviar: emitir ? 'Guardar y emitir' : '', antes: () => p.evaluate(async (renglones) => {
      const d = document.querySelector('dialog.lb-dlg[open]'); const poner = (x, v) => { x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); };
      for (const [i, [producto, cantidad, precio]] of renglones.entries()) {
        if (i) { d.querySelector('.lb-mas-r').click(); await new Promise((ok) => setTimeout(ok, 80)); }
        const tr = d.querySelectorAll('.lb-renglones tbody tr')[i]; if (!tr) return `falta el renglón ${i + 1} de la orden`;
        const ins = tr.querySelectorAll('input, select'); poner(ins[0], producto); poner(ins[1], String(cantidad)); poner(ins[3], String(precio));
      }
      return '';
    }, renglones) }),
    /** Compras y Pagos › Recepciones › «Cargar una recepción» de una orden (recibe lo que falta, salvo que se den las cantidades) */
    recepcion: (p, { oc, remito, cantidades = null, campos = [] }) => V.cargar(p, 'compras-rec', 'Cargar una recepción', 'recepciones', [['Orden de compra', oc]], { antes: async () => {
      await p.waitForTimeout(350);
      const e = await V.llenar(p, [['Número de remito', remito], ...campos]); if (e) return e;
      for (let i = 0; i < 60; i += 1) { if (await p.evaluate(() => { const d = document.querySelector('dialog.lb-dlg[open]'); const l = [...d.querySelectorAll('label')].find((x) => /^Recibió/.test(x.textContent)); return !!(l && l.querySelector('select, input')); })) break; await p.waitForTimeout(250); }
      return p.evaluate((cantidades) => {
        const d = document.querySelector('dialog.lb-dlg[open]'); const poner = (x, v) => { x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); };
        if (cantidades) [...d.querySelectorAll('table input[type=number]')].forEach((x, i) => { if (cantidades[i] != null) poner(x, String(cantidades[i])); });
        const l = [...d.querySelectorAll('label')].find((x) => /^Recibió/.test(x.textContent)); const x = l && l.querySelector('select, input'); if (!x) return 'no está «Recibió»';
        if (x.tagName === 'SELECT') { if (x.options.length < 2) return 'la estación no tiene personal para elegir'; x.selectedIndex = 1; x.dispatchEvent(new Event('change', { bubbles: true })); } else poner(x, 'Encargado De Prueba');
        return '';
      }, cantidades);
    } }),
    /** deja un registro en la base con la credencial del emulador (lo que ya no se carga por pantalla: datos anteriores a la fase 5) */
    sembrar: async (col, id, campos) => {
      const c = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'boolean' ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(c) } } : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, c(x)])) } } : { stringValue: String(v) });
      const r = await fetch(`${FS}/data/erp/${col}/${id}`, { method: 'PATCH', headers: { ...dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, c(v)])) }) });
      await espera(900); return r.status;
    },
    /** llama a una función del servidor con la sesión de la página: { ok, r } o { ok: false, cod, msg } */
    servidor: (p, nombre, datos) => p.evaluate(async ({ nombre, datos }) => { try { const r = await window.__sg.llamar(nombre)(datos); return { ok: true, r: r || {} }; } catch (e) { return { ok: false, cod: String((e && e.code) || ''), msg: String((e && e.message) || e) }; } }, { nombre, datos }),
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
  // se espera el aviso de «contraseña cambiada»: el sistema sigue visible detrás de la ventana, así que mirar solo eso
  // dejaba seguir (y cerrar la sesión) antes de que el cambio terminara cuando el servidor tardaba más de un segundo
  await p.waitForSelector('#c-ok:not([hidden])', { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(1700);
  if (await p.isVisible('#c-cancelar')) await p.click('#c-cancelar').catch(() => {});
  // cierre de sesión
  await p.waitForSelector('#erp:not([hidden])', { timeout: 15000 }).catch(() => {});
  // al salir el sistema recarga la página: se espera esa recarga antes de escribir en el ingreso (si no, lo escrito se pierde)
  await Promise.all([p.waitForNavigation({ waitUntil: 'load', timeout: 30000 }), p.click('#btn-salir')]); await p.waitForSelector('#ac-login:not([hidden])'); await p.waitForTimeout(600);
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
  const igualMenu = (ms) => ['dash', 'fin', 'comp', 'fac', 'ventas', 'adm', 'ot', 'flota', 'cli', 'prov', 'rrhh', 'docs', 'cfg'].join() === ms.join();
  ver(4, igualMenu(Object.keys(mapa.secciones)), 'trece módulos: Gastos, Compras y Pagos y Facturación con menú propio (fase 5), Órdenes de Trabajo y Flota y Vehículos en lugar de Operativo (fase 7); sin Comercial, Tesorería ni Proyectos', Object.keys(mapa.secciones));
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
  for (const b of bloques) await b({ S, ver, cerca, cargar, abrir, filas, foto, delta, token, pedir, enBase, espera, sesion, entrar, adentro, FS, dueño, docDe, ADMIN, errores, envejecer, CUADRO, V });
  await S.fin();
})().catch((e) => { console.error('FALLÓ:', e); process.exit(1); });
