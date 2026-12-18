/**
 * Carga los registros de ejemplo del manual por los formularios y las ventanas de la pantalla, como una persona:
 * cada registro queda con su código, su historial y sus vínculos tal como los deja el sistema. Incluye las ventas por turno
 * con su cierre, las ventas especiales y el circuito de gastos, compras (orden, recepción, comprobante y pago), comprobantes
 * emitidos y cobros. Lo único que va directo a la base es lo que ya no tiene formulario y quedó de consulta: los movimientos
 * de la Caja histórica y las cuentas corrientes anteriores.
 * Antes: emuladores levantados con el sitio armado y `node tools/manual/sembrar.mjs`.
 *
 *   NODE_PATH=$(npm root -g) node tools/manual/cargar.cjs
 */
const { chromium } = require('playwright');
const CUADRO = require('../../tests/cuadro.cjs');
const VENTANAS = require('./ventanas.cjs');

const SITIO = process.env.SITIO || 'http://127.0.0.1:5000/';
// la base del emulador, para lo único que no se carga por pantalla: la Caja histórica y las cuentas corrientes anteriores (ya no tienen formulario)
const BASE = `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'}/v1/projects/${process.env.GCLOUD_PROJECT || 'demo-salagroup'}/databases/(default)/documents`;
const CLAVE = 'Ejemplo2026manual';
const hoy = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
const dia = (n) => { const d = new Date(`${hoy}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const cuit = (base) => { const p = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; const s = String(base).split('').reduce((a, c, i) => a + Number(c) * p[i], 0); let d = 11 - (s % 11); if (d === 11) d = 0; if (d === 10) d = 9; return `${String(base).slice(0, 2)}-${String(base).slice(2)}-${d}`; };
const B = ['Banco del Plata', 'Banco Federal', 'Banco Litoral'];

const PROVEEDORES = [
  ['Distribuidora del Sur SA', '3070912345', 'Combustibles', 'Shell', 'Raúl Benítez', '221 555 0142', 'ventas@distribuidoradelsur.example'],
  ['Lubricantes Pampa SRL', '3071123456', 'Lubricantes', 'Shell', 'Marta Ojeda', '221 555 0177', 'pedidos@lubricantespampa.example'],
  ['Servicios Eléctricos Norte SA', '3070834567', 'Mantenimiento', 'YPF', 'Jorge Peralta', '221 555 0119', 'obras@electricosnorte.example'],
  ['Limpieza Integral Plata SA', '3071045678', 'Servicios', 'Grupo', 'Silvia Rojas', '221 555 0163', 'admin@limpiezaplata.example'],
  ['Seguridad Austral SA', '3070756789', 'Servicios', 'Grupo', 'Néstor Vidal', '221 555 0108', 'cuentas@seguridadaustral.example'],
  ['Estudio Ríos y Asociados', '3071267890', 'Profesionales', 'Grupo', 'Cdra. Ana Ríos', '221 555 0191', 'estudio@riosyasociados.example'],
  ['Transportes La Unión SRL', '3070678901', 'Logística', 'Shell', 'Hugo Maidana', '221 555 0126', 'trafico@launion.example'],
  ['Bebidas del Litoral SA', '3071389012', 'Tienda', 'YPF', 'Paula Sáenz', '221 555 0154', 'ventas@bebidaslitoral.example'],
  ['Mantenimiento Industrial Tandil SRL', '3070590123', 'Mantenimiento', 'Tolosa', 'Omar Ledesma', '221 555 0135', 'servicio@mitandil.example'],
  ['Gráfica Centro SH', '3071401234', 'Otro', 'Grupo', 'Inés Coria', '221 555 0180', 'hola@graficacentro.example'],
  ['Energía del Sur SA', '3070845678', 'Servicios', 'Grupo', 'Atención a comercios', '0800 555 0144', 'comercios@energiadelsur.example'],
];
const CLIENTES = [
  ['Transportes El Cóndor SA', '3070211111', 'Shell', 'Daniel Ferreyra', '221 555 0210', 'pagos@elcondor.example', 'Cuenta corriente a 15 días'],
  ['Agropecuaria Los Álamos SRL', '3070322222', 'YPF', 'Lucía Bravo', '221 555 0221', 'administracion@losalamos.example', 'Cuenta corriente a 30 días'],
  ['Constructora Río Grande SA', '3070433333', 'Shell', 'Marcos Quiroga', '221 555 0232', 'compras@riogrande.example', 'Cuenta corriente a 30 días'],
  ['Logística Ruta 2 SA', '3070544444', 'Tolosa', 'Verónica Acosta', '221 555 0243', 'flota@ruta2.example', 'Cuenta corriente a 7 días'],
  ['Remises Centro SRL', '3070655555', 'Olmos', 'Ricardo Molina', '221 555 0254', 'remisescentro@correo.example', 'GNC con vales'],
  ['Cooperativa La Esperanza Ltda.', '3070766666', 'YPF', 'Elena Paz', '221 555 0265', 'tesoreria@laesperanza.example', 'Cuenta corriente a 15 días'],
  ['Fletes Don Pedro', '2030877777', 'Shell', 'Pedro Aguirre', '221 555 0276', 'fletesdonpedro@correo.example', 'Contado'],
  ['Viveros del Parque SA', '3070988888', 'Tolosa', 'Carolina Méndez', '221 555 0287', 'viverosdelparque@correo.example', 'Cuenta corriente a 15 días'],  ['Tarjetas Unidas SA', '3070199999', 'Grupo', 'Mesa de comercios', '0800 555 0100', 'comercios@tarjetasunidas.example', 'Acreditación semanal de cupones'],
];
const LEGAJOS = [
  ['Martín', 'Gómez', 'Playa', 'Playero', 'Shell', -2, 1991, '2019-03-04'], ['Julieta', 'Fernández', 'Tienda', 'Cajera', 'Shell', 3, 1996, '2021-08-16'], ['Carlos', 'Benítez', 'Playa', 'Encargado de turno', 'Shell', 19, 1984, '2012-05-02'],
  ['Romina', 'Sosa', 'Administración', 'Administrativa', 'Shell', 62, 1989, '2017-11-20'], ['Diego', 'Luna', 'GNC', 'Operador de GNC', 'Tolosa', 6, 1993, '2020-02-10'], ['Paola', 'Ríos', 'Tienda', 'Encargada de tienda', 'YPF', 110, 1987, '2015-09-01'],
  ['Hernán', 'Vega', 'Playa', 'Playero', 'YPF', 1, 1998, '2023-04-03'], ['Noelia', 'Castro', 'Playa', 'Playera', 'YPF', 201, 1995, '2022-01-17'], ['Sergio', 'Maldonado', 'Mantenimiento', 'Técnico', 'Grupo', 150, 1979, '2010-06-14'],
  ['Valeria', 'Ortiz', 'GNC', 'Operadora de GNC', 'Olmos', 33, 1992, '2018-10-08'], ['Gustavo', 'Peralta', 'Playa', 'Playero', 'Olmos', 240, 1990, '2016-12-05'], ['Florencia', 'Acuña', 'Administración', 'Tesorería', 'Grupo', 290, 1986, '2014-03-24'],
];
const cumple = (n, anio) => `${anio}${dia(n).slice(4)}`;

(async () => {
  const b = await chromium.launch({ args: ['--no-proxy-server'] });
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires' });
  // cada carga pasa por el cuadro de confirmación del sistema: se acepta solo, con este motivo cuando lo pide
  await CUADRO.instalar(ctx); await ctx.addInitScript(() => { window.__cf.motivo = 'Cargada por error en la carga de ejemplo'; });
  const p = await ctx.newPage();
  const errores = []; p.on('pageerror', (e) => errores.push(e.message));
  CUADRO.sinNativos(p, errores);
  await p.goto(SITIO); await p.waitForSelector('#ac-login:not([hidden])');
  await p.fill('#l-usuario', 'laura'); await p.fill('#l-clave', CLAVE); await p.click('#l-btn');
  await p.waitForSelector('#erp:not([hidden])', { timeout: 90000 }); await p.waitForTimeout(2000);
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' }));

  const abrir = async (s) => { await p.evaluate((x) => window.ERP.abrir(null, x, true), s); await p.waitForTimeout(250); };
  const filas = (ds) => p.evaluate((x) => { const d = window.dash.data(x); return Array.isArray(d.data) ? d.data : []; }, ds);
  let n = 0;
  const cargar = async (sec, formId, campos) => {
    await abrir(sec);
    const ds = await p.evaluate((f) => document.getElementById(f).dataset.ds, formId);
    const antes = new Set((await filas(ds)).map((r) => r.id));
    const r = await p.evaluate(async ({ formId, campos }) => {
      const form = document.getElementById(formId);
      if (form.classList.contains('gs-plegado')) { const h3 = form.querySelector(':scope > h3'); if (h3) h3.click(); form.classList.remove('gs-plegado'); }
      form.reset(); form.querySelectorAll('input[name="_rid"]').forEach((i) => { i.value = ''; });
      await new Promise((ok) => setTimeout(ok, 60));
      for (const k of Object.keys(campos)) {
        if (Array.isArray(campos[k])) { // casillas (estaciones, rubros)
          const cs = [...form.querySelectorAll(`input[type="checkbox"][name="${k}"]`)]; if (!cs.length) return { ok: false, mensaje: `el formulario no tiene las casillas ${k}` };
          cs.forEach((c) => { c.checked = campos[k].includes(c.value); c.dispatchEvent(new Event('change', { bubbles: true })); }); continue;
        }
        const x = form.elements[k]; if (!x) return { ok: false, mensaje: `el formulario no tiene el campo ${k}` };
        if (x.type === 'file') { const dt = new DataTransfer(); dt.items.add(new File([`%PDF-1.4 ${campos[k]}`], `${campos[k]}.pdf`, { type: 'application/pdf' })); x.files = dt.files; x.dispatchEvent(new Event('change', { bubbles: true })); continue; } // un PDF inventado
        // lo que es de todo el grupo ya no se carga a «Grupo»: se reparte entre las cuatro estaciones en partes iguales
        let v = campos[k]; if (k === 'estacion' && v === 'Grupo' && x.tagName === 'SELECT' && ![...x.options].some((o) => o.value === 'Grupo') && [...x.options].some((o) => o.value === '__varias')) v = '__varias';
        if (x.tagName === 'SELECT' && ![...x.options].some((o) => o.value === String(v))) return { ok: false, mensaje: `${k}=${v} no es una opción (${[...x.options].map((o) => o.value).slice(0, 8).join('|')})` };
        x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((ok) => setTimeout(ok, 15));
      }
      if (!form.checkValidity()) return { ok: false, mensaje: `inválidos: ${[...form.elements].filter((e) => e.name && !e.checkValidity()).map((e) => e.name).join(', ')}` };
      const visibles = (sel) => [...form.querySelectorAll(sel)].filter((m) => !m.hidden && getComputedStyle(m).display !== 'none' && m.textContent.trim());
      form.querySelectorAll('.gs-saved, .gs-unsaved').forEach((m) => { m.hidden = true; });
      form.requestSubmit();
      for (let i = 0; i < 80; i++) {
        await new Promise((ok) => setTimeout(ok, 100));
        if (visibles('.gs-saved').length) return { ok: true };
        const mal = visibles('.gs-unsaved, .gs-imp-nota'); if (mal.length) return { ok: false, mensaje: mal[0].textContent };
      }
      return { ok: false, mensaje: 'el formulario no respondió' };
    }, { formId, campos });
    await p.waitForTimeout(300);
    if (!r.ok) throw new Error(`${formId} ${JSON.stringify(campos).slice(0, 120)} → ${r.mensaje}`);
    n += 1;
    return (await filas(ds)).filter((x) => !antes.has(x.id)).map((x) => x.id)[0];
  };
  /* Gastos, Compras y Pagos, Facturación y Cuentas corrientes se cargan por sus ventanas (tools/manual/ventanas.cjs) */
  const V = VENTANAS(p);
  let nLibro = 0;
  const nuevos = async (ds, hacer) => { const antes = new Set((await filas(ds)).map((r) => r.id)); await hacer(); for (let i = 0; i < 60; i++) { const x = (await filas(ds)).filter((r) => !antes.has(r.id)); if (x.length) return x[0]; await p.waitForTimeout(150); } throw new Error(`no llegó el registro nuevo de ${ds}`); };
  /** Gastos › Todos los gastos › «Cargar un gasto»: con su comprobante (`comp`) o sin comprobante (con su motivo). */
  const gasto = async (g) => {
    await abrir('fin-egresos'); await V.boton('fin-egresos', 'Cargar un gasto');
    await V.llenar([['Rubro', g.rubro], ['Concepto', g.concepto], ['¿Tiene comprobante?', g.comp ? 'nuevo' : 'sin']]);
    if (g.proveedor) await V.tercero(g.proveedor); else await V.llenar([['A quién se le pagó', g.beneficiario]]);
    if (g.comp) await V.comprobante(g.comp); else await V.llenar([['Fecha del gasto', g.fecha], ['Vencimiento', g.vence], ['Motivo', g.motivo], ['Importe del gasto', String(g.importe)]]);
    await V.estacion(g.estacion);
    if (g.pago) await V.pagado(g.pago);
    await V.guardar(`gasto «${g.concepto}»`); nLibro += 1;
  };
  /** Compras y Pagos: la orden (emitida o en borrador), sus recepciones y, si llegó, el comprobante de cada una (crea el gasto). */
  const compra = async (c) => {
    await abrir('compras-oc'); await V.boton('compras-oc', 'Nueva orden de compra');
    await V.llenar([['Fecha', c.fecha]]); await V.tercero(c.proveedor); await V.llenar([['Categoría', c.categoria]]);
    for (const e of c.destinos) await V.casilla(e);
    await V.renglones(c.renglones);
    await V.llenar([['Entrega esperada', c.entrega], ['Observaciones', c.obs]]);
    const oc = await nuevos('ordenes_compra', () => V.guardar(`orden de compra a ${c.proveedor}`, c.borrador ? undefined : 'Guardar y emitir')); nLibro += 1;
    for (const r of c.recepciones || []) {
      await abrir('compras-rec'); await V.boton('compras-rec', 'Cargar una recepción');
      await V.llenar([['Orden de compra', oc.id]]); await p.waitForTimeout(250);
      await V.llenar([['Fecha', r.fecha], ['Hora', r.hora], ['Estación de descarga', r.estacion], ['Número de remito', r.remito]]);
      await V.recibido(r.cantidades, r.recibio);
      await V.guardar(`recepción del remito ${r.remito}`); nLibro += 1;
      if (!r.comp) continue;
      await abrir('compras-rec'); await V.botonFila('compras-rec', r.remito, 'Cargar comprobante');
      await V.comprobante(r.comp);
      if (r.pago) await V.pagado(r.pago);
      await V.guardar(`comprobante ${r.comp.pv}-${r.comp.nro} de ${c.proveedor}`); nLibro += 1;
    }
  };
  /** Un pago a un proveedor (Compras y Pagos › Pagos) o un cobro de un cliente (Clientes › Cuentas corrientes). */
  const movimiento = async (uno, quien, o) => {
    const [sec, rot] = uno === 'pago' ? ['compras-pagos', 'Registrar un pago'] : ['cli-ctas', 'Registrar un cobro'];
    await abrir(sec); await V.boton(sec, rot); await V.tercero(quien);
    for (const [tiene, parte] of o.aplica || []) await V.aplicar(tiene, parte);
    await V.llenar([['Fecha del', o.fecha], ['Medio', o.medio], ['Referencia', o.referencia], ['Importe del', o.importe ? String(o.importe) : '']]);
    await V.guardar(`${uno} de ${quien}`); nLibro += 1;
  };
  /** Facturación › Comprobantes emitidos › «Cargar un comprobante emitido». */
  const emitido = async (e) => {
    await abrir('adm-fac'); await V.boton('adm-fac', 'Cargar un comprobante emitido');
    await V.llenar([['Estación que emitió', e.estacion]]);
    if (e.cliente) await V.tercero(e.cliente);
    await V.llenar([['Concepto', e.concepto], ['Cobro', e.cobro || 'A cuenta']]);
    await V.comprobante(e.comp);
    await V.guardar(`comprobante emitido ${e.comp.pv}-${e.comp.nro}`); nLibro += 1;
  };
  /** Lo que ya no tiene formulario (quedó de antes del cambio) va directo a la base del emulador, como está guardado en el sistema real. */
  const directo = async (col, id, campos) => {
    const r = await fetch(`${BASE}/data/erp/${col}?documentId=${id}`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v }])) }) });
    if (!r.ok) throw new Error(`${col} ${id} → ${r.status} ${(await r.text()).slice(0, 160)}`);
  };
  /* terceros */
  // las fichas llevan lo que pide el maestro: condición de IVA, estaciones (una a cuatro), rubros, contacto y, si corresponde, cuenta corriente
  const TODAS = ['shell', 'ypf', 'tolosa', 'olmos'];
  const estacionesDe = (e) => (e === 'Grupo' ? TODAS : [e.toLowerCase()]);
  const ALIAS = { 'Distribuidora del Sur SA': 'DISTRI.SUR.PAGOS', 'Limpieza Integral Plata SA': 'LIMPIEZA.PLATA.SA' };
  const ASEGURADORAS = [['Aseguradora del Centro SA', '3070512121', 'Seguros', 'Grupo', 'Mesa de productores', '221 555 0301', 'productores@aseguradoradelcentro.example'], ['Seguros Río de la Plata SA', '3070623232', 'Seguros', 'Grupo', 'Gabriela Sosa', '221 555 0312', 'empresas@segurosriodelaplata.example'],
    // la contraparte de un contrato se elige del maestro (fase 7): el alquiler del predio es con esta inmobiliaria
    ['Inmobiliaria del Parque SA', '3070634343', 'Otro', 'Olmos', 'Lucía Ferreyra', '221 555 0320', 'administracion@inmobiliariadelparque.example']];
  for (const [razon_social, base, rubro, estacion, contacto, telefono, email] of [...PROVEEDORES, ...ASEGURADORAS]) {
    await cargar('adm-prov', 'form-prv', { razon_social, condicion_iva: /\bSH$/.test(razon_social) ? 'Monotributo' : 'Responsable inscripto', cuit: cuit(base), rubros: [rubro], estaciones: estacionesDe(estacion), contacto, telefono, email,
      plazo_pago: 30, medio_pago: 'Transferencia', ...(ALIAS[razon_social] ? { alias: ALIAS[razon_social], titular: razon_social } : {}), condiciones: '30 días fecha de factura' });
  }
  const PATENTES = { 'Transportes El Cóndor SA': 'AG214RT, AF902LM, AD377QX', 'Logística Ruta 2 SA': 'AC551TR, AE120PB' };
  for (const [razon_social, base, estacion, contacto, telefono, email, condiciones] of CLIENTES) {
    const plazo = (/a (\d+) días/.exec(condiciones) || [])[1];
    await cargar('adm-cli', 'form-cli', { razon_social, condicion_iva: /^20/.test(base) ? 'Monotributo' : 'Responsable inscripto', cuit: cuit(base), estaciones: estacionesDe(estacion), contacto, telefono, email,
      cta_cte: plazo ? 'Sí' : 'No', ...(plazo ? { limite_credito: 12000000, plazo_pago: Number(plazo) } : {}), ...(PATENTES[razon_social] ? { patentes: PATENTES[razon_social] } : {}), condiciones });
  }

  /* caja histórica: los movimientos de caja ya no se cargan (el efectivo se rinde en el cierre de cada turno). Los de ejemplo
     van directo a la base del emulador, como quedaron los que se cargaron antes del cambio: en la pantalla son solo de consulta. */
  let nCaja = 0;
  {
    const uid = await p.evaluate(() => window.ERP.uid || '');
    for (const [f, estacion, tipo, sentido, importe, concepto] of [[-6, 'Shell', 'Saldo inicial', 'Entrada', 1850000, 'Saldo de caja al inicio de la semana'], [-5, 'Shell', 'Ingreso', 'Entrada', 6420000, 'Ventas de contado del turno mañana'], [-5, 'Shell', 'Depósito en banco', 'Salida', 5500000, 'Depósito de la recaudación'],
      [-4, 'Shell', 'Egreso', 'Salida', 185000, 'Artículos de limpieza'], [-3, 'Shell', 'Ingreso', 'Entrada', 5980000, 'Ventas de contado del turno tarde'], [-2, 'Shell', 'Retiro', 'Salida', 400000, 'Retiro para cambio'], [-1, 'Shell', 'Ingreso', 'Entrada', 6105000, 'Ventas de contado'],
      [-6, 'Tolosa', 'Saldo inicial', 'Entrada', 920000, 'Saldo de caja al inicio de la semana'], [-4, 'Tolosa', 'Ingreso', 'Entrada', 2760000, 'Ventas de contado'], [-3, 'Tolosa', 'Depósito en banco', 'Salida', 2400000, 'Depósito de la recaudación'], [-1, 'Tolosa', 'Egreso', 'Salida', 96000, 'Flete de garrafas']]) {
      nCaja += 1;
      const ts = `${dia(f)}T${String(11 + (nCaja % 8)).padStart(2, '0')}:${String(7 * nCaja % 60).padStart(2, '0')}:00.000Z`;
      const id = `CAJ-${Date.parse(ts).toString(36).toUpperCase()}${'KDRMTBQXNLH'[nCaja - 1]}${nCaja % 10}`;
      const campos = { fecha: dia(f), estacion, tipo, sentido, importe, concepto, responsable: estacion === 'Shell' ? 'Julieta Fernández' : 'Diego Luna', estado: 'Registrado', creado: ts, creado_por: uid, modificado: ts, modificado_por: uid };
      await directo('caja', id, campos);
    }
  }
  /* cuentas corrientes anteriores: desde la fase 5 la cuenta de cada cliente y de cada proveedor se calcula sola y ya no hay
     formulario para cargar una cuenta suelta. Las de ejemplo van directo a la base, como quedaron las que se cargaron antes:
     en la pantalla figuran con la marca «Cuenta anterior». */
  let nCtas = 0;
  {
    const uid = await p.evaluate(() => window.ERP.uid || '');
    for (const [tipo, tercero, comprobante, estacion, f, v, monto] of [['Cobrar', 'Remises Centro SRL', 'Vales de GNC noviembre', 'Olmos', -18, -3, 1500400], ['Cobrar', 'Cooperativa La Esperanza Ltda.', 'Remitos de gasoil 2211 a 2230', 'YPF', -9, 6, 6425100],
      ['Cobrar', 'Viveros del Parque SA', 'Remitos de nafta noviembre', 'Tolosa', -30, -15, 1040600],
      ...[[3, 58], [10, 61], [17, 55], [24, 60], [31, 57], [38, 62]].map(([v, m], i) => ['Cobrar', 'Tarjetas Unidas SA', `Liquidación de cupones, semana ${i + 1}`, i % 2 ? 'YPF' : 'Shell', v - 7, v, m * 1e6]), ['Cobrar', 'Fletes Don Pedro', 'Saldo de octubre', 'Shell', -50, -35, 502150], ['Pagar', 'Transportes La Unión SRL', 'Fletes de noviembre', 'Shell', -7, 8, 4017200]]) {
      nCtas += 1;
      const ts = `${dia(Math.min(f, -1))}T${String(12 + (nCtas % 6)).padStart(2, '0')}:${String(11 * nCtas % 60).padStart(2, '0')}:00.000Z`;
      const id = `CTA-${Date.parse(ts).toString(36).toUpperCase()}${'MKDRTBQXNLHP'[nCtas - 1]}${nCtas % 10}`;
      const neto = Math.round(monto / 1.21);
      await directo('cuentas', id, { tipo, tercero, comprobante, estacion, fecha: dia(f), vencimiento: dia(v), neto, iva: monto - neto, monto, moneda: 'ARS', estado: 'Pendiente', creado: ts, creado_por: uid, modificado: ts, modificado_por: uid });
    }
  }

  /* administración (fase 7): documentos, trámites y contratos por sus formularios; pólizas, permisos, vehículos y órdenes por las
     mismas funciones del servidor que usan sus ventanas (con el PDF inventado que piden). Dos vencimientos «cargados a mano antes
     del cambio» van directo a la base, como quedaron en el sistema: en la pantalla figuran para revisar. */
  const srv = (fn, datos, pdf) => p.evaluate(async ({ fn, datos, pdf }) => {
    try {
      if (pdf) datos.adjunto = await window.ERP.subirAdjunto(new File([`%PDF-1.4\n% ${pdf} (documento inventado)\n%%EOF\n`], `${pdf}.pdf`, { type: 'application/pdf' }));
      const r = await window.__sg.llamar(fn)(datos); return { ok: true, r: r && r.data !== undefined ? r.data : r };
    } catch (e) { return { ok: false, mensaje: String((e && e.message) || e) }; }
  }, { fn, datos, pdf });
  const deben = async (fn, datos, pdf) => { const r = await srv(fn, datos, pdf); if (!r.ok) throw new Error(`${fn}: ${r.mensaje}`); return r.r || {}; };
  const nid = (pre) => `${pre}-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  for (const [sociedad, estacion, tipo, descripcion, f, v] of [['DSB Asociados', 'Shell', 'Balance presentado', 'Balance del ejercicio 2025', -230, 135], ['DSB Asociados', 'Shell', 'Acta', 'Acta de asamblea ordinaria', -200, 165], ['Combustibles Magdalena', 'YPF', 'Constancia', 'Constancia de inscripción en Ingresos Brutos', -500, 48], ['Alvemem', 'Alvemem', 'Estatuto', 'Estatuto social', -2000, 0]]) {
    await cargar('adm-soc', 'form-soc', { sociedad, estacion, tipo, descripcion, fecha: dia(f), ...(v ? { vence: dia(v) } : {}), responsable: 'Estudio Ríos y Asociados', _adjunto: descripcion });
  }
  for (const [titulo, sociedad, organismo, f, v, estacion, estado] of [['Renovación de habilitación de GNC', 'DSB Asociados', 'Ente regulador del gas', -20, 12, 'Tolosa', 'En curso'], ['Inscripción de bocas de expendio', 'Combustibles Magdalena', 'Secretaría de Energía', -35, 30, 'YPF', 'Iniciado'], ['Certificado de aptitud ambiental', 'DSB Asociados', 'Organismo provincial', -60, 75, 'Shell', 'En curso']]) {
    await cargar('adm-soc', 'form-tra', { titulo, sociedad, organismo, fecha: dia(f), vence: dia(v), estacion, estado, responsable: 'Pablo Sosa' });
  }
  for (const [tipo, objeto, contraparte, i, f, monto, estacion, renovacion] of [['Alquiler', 'Alquiler del predio', 'Inmobiliaria del Parque SA', -400, 330, 4600000, 'Olmos', 'Manual'], ['Servicios', 'Monitoreo y alarmas', 'Seguridad Austral SA', -200, 165, 3120000, 'Grupo', 'Automática'], ['Servicios', 'Mantenimiento de surtidores', 'Mantenimiento Industrial Tandil SRL', -340, 25, 1450000, 'Shell', 'Manual']]) {
    await cargar('adm-con', 'form-con', { tipo, objeto, contraparte, partes: `Empresa de ejemplo y ${contraparte}`, inicio: dia(i), fin: dia(f), monto, estacion, renovacion, responsable: 'Pablo Sosa' });
  }
  /* flota: cuatro vehículos inventados; dos con VTV y uno con su patente anual */
  const VEH = {};
  for (const [dominio, tipo, marca, modelo, anio, titular, estacion_id, km] of [['AE418KD', 'Utilitario', 'Furgón', '1.6 carga', 2021, 'DSB Asociados', 'shell', 84200], ['AC902LM', 'Camión cisterna', 'Cisterna', '15.000 L', 2018, 'DSB Asociados', 'shell', 212500], ['AF127QT', 'Auto', 'Sedán', '1.4', 2023, 'Combustibles Magdalena', 'ypf', 31800], ['AB655RS', 'Autoelevador', 'Autoelevador', '2,5 t', 2017, 'Combustibles Magdalena', 'ypf', 0]]) {
    VEH[dominio] = nid('UNI');
    await deben('guardarVehiculo', { accion: 'alta', id: VEH[dominio], datos: { dominio, tipo, marca, modelo, anio, titular, km, responsable: 'Sergio Maldonado', estacion_id, desde: dia(-400) } });
  }
  await deben('guardarVehiculo', { accion: 'vtv', id: VEH.AC902LM, datos: { fecha: dia(-356), resultado: 'Aprobada', vence: dia(9), planta: 'Planta verificadora de ejemplo', oblea: 'OB-552107' } }, 'vtv-AC902LM');
  await deben('guardarVehiculo', { accion: 'vtv', id: VEH.AE418KD, datos: { fecha: dia(-303), resultado: 'Aprobada', vence: dia(62), planta: 'Planta verificadora de ejemplo', oblea: 'OB-551944' } }, 'vtv-AE418KD');
  await deben('guardarVehiculo', { accion: 'tramite', id: VEH.AF127QT, datos: { tipo: 'Patente anual', organismo: 'Agencia de recaudación', fecha: dia(-20), vence: dia(40), estado: 'En curso', detalle: 'Cuota anual de la patente' } });
  /* seguros: la compañía es un proveedor del maestro; cada póliza lleva su PDF y sus cuotas van solas a Gastos */
  const prov = async (nombre) => p.evaluate((n) => ((window.dash.data('proveedores').data || []).find((x) => x.razon_social === n) || {}).id, nombre);
  const CENTRO = await prov('Aseguradora del Centro SA'), RIO = await prov('Seguros Río de la Plata SA');
  for (const [compania_id, poliza, ramo, bien, cubre, d, h, prima, cuotas] of [[CENTRO, 'IC-204518', 'Integral de comercio', 'Estación', ['shell'], -300, 65, 2850000, 3], [CENTRO, 'IC-204519', 'Integral de comercio', 'Estación', ['ypf'], -300, 65, 2100000, 3], [RIO, 'AMB-88120', 'Ambiental', 'Estación', ['shell', 'ypf', 'tolosa', 'olmos'], -120, 245, 1640000, 4],
    [RIO, 'AU-551207', 'Automotor', 'Vehículo', [VEH.AC902LM, VEH.AE418KD], -350, 15, 780000, 2], [RIO, 'AU-551390', 'Automotor', 'Vehículo', [VEH.AF127QT], -30, 335, 420000, 3]]) {
    await deben('guardarPoliza', { accion: 'alta', id: nid('SEG'), datos: { compania_id, poliza, ramo, bien, ...(bien === 'Vehículo' ? { vehiculos: cubre } : { estaciones: cubre }), desde: dia(d), hasta: dia(h), prima, cuotas_cantidad: cuotas, primer_vence: dia(d + 10), responsable: 'Pablo Sosa', detalle: '' } }, `poliza-${poliza}`);
  }
  /* habilitaciones y normativa: algunas celdas quedan vacías a propósito, para que la matriz muestre lo que falta */
  for (const [estacion, tipo, organismo, o, v, extra] of [['shell', 'Habilitación municipal', 'Municipalidad', -700, 395], ['shell', 'Bomberos', 'Bomberos de la provincia', -330, 35], ['shell', 'Ambiental', 'Organismo provincial', -500, 230], ['ypf', 'Habilitación municipal', 'Municipalidad', -900, 190],
    ['ypf', 'Surtidores y metrología', 'Secretaría de Comercio', -340, 25], ['tolosa', 'GNC', 'Ente regulador del gas', -360, 5, { en_renovacion: true }], ['olmos', 'Habilitación municipal', 'Municipalidad', -1200, 0, { sin_vencimiento: true, motivo_sin_vencimiento: 'La ordenanza la otorga por tiempo indeterminado' }]]) {
    const ext = { ...(extra || {}) };
    if (ext.en_renovacion) ext.tramite_id = await p.evaluate(() => ((window.dash.data('tramites').data || []).find((x) => /GNC/.test(x.titulo || '')) || {}).id);
    await deben('guardarHabilitacion', { accion: 'alta', id: nid('HAB'), datos: { estacion, tipo, organismo, otorgada: dia(o), ...(v ? { vence: dia(v) } : {}), numero: `EXP-${Math.abs(o)}`, responsable: 'Pablo Sosa', ...ext } }, `permiso-${estacion}-${tipo}`);
  }
  /* órdenes de trabajo: de estaciones y de vehículos, en distintos estados; una finalizada con costo crea su gasto */
  const OT = {};
  for (const [k, datos] of [['manguera', { titulo: 'Cambio de manguera en surtidor 4', tipo: 'Mantenimiento correctivo', objeto: 'Estación', estacion_id: 'shell', sector: 'Surtidor', surtidor: '4', prioridad: 'Alta', fecha: dia(-3), limite: dia(1), descripcion: 'La manguera del surtidor 4 pierde en el acople', afecta_ventas: true }],
    ['cordones', { titulo: 'Pintura de cordones y sendas', tipo: 'Obra menor', objeto: 'Estación', estacion_id: 'ypf', sector: 'Playa', prioridad: 'Media', fecha: dia(-6), limite: dia(9), descripcion: 'Repintar cordones y sendas peatonales de la playa', costo_estimado: 650000 }],
    ['calibracion', { titulo: 'Calibración de surtidores', tipo: 'Control o inspección', objeto: 'Estación', estacion_id: 'ypf', sector: 'Surtidor', surtidor: '1 a 6', prioridad: 'Media', fecha: dia(-1), limite: dia(14), descripcion: 'Control anual de metrología antes de la inspección' }],
    ['compresor', { titulo: 'Ruido en el compresor de GNC', tipo: 'Reclamo', objeto: 'Estación', estacion_id: 'tolosa', sector: 'Compresor de GNC', prioridad: 'Alta', fecha: dia(-4), limite: dia(-1), descripcion: 'Los clientes avisan un ruido fuerte al cargar' }],
    ['service', { titulo: 'Service de los 85.000 km', tipo: 'Mantenimiento preventivo', objeto: 'Vehículo', vehiculo_id: VEH.AE418KD, km: 84900, prioridad: 'Media', fecha: dia(-12), descripcion: 'Aceite, filtros y revisión general', proximo_km: 95000, proximo_fecha: dia(170) }],
    ['cubiertas', { titulo: 'Cambio de cubiertas traseras', tipo: 'Mantenimiento correctivo', objeto: 'Vehículo', vehiculo_id: VEH.AC902LM, km: 212800, prioridad: 'Alta', fecha: dia(-2), descripcion: 'Desgaste irregular en el eje trasero' }]]) {
    OT[k] = nid('OT');
    await deben('guardarOrden', { accion: 'alta', id: OT[k], datos: { responsable: 'Sergio Maldonado', ...datos } });
  }
  await deben('guardarOrden', { accion: 'estado', id: OT.manguera, estado: 'En proceso' });
  await deben('guardarOrden', { accion: 'estado', id: OT.cubiertas, estado: 'En proceso' });
  await deben('guardarOrden', { accion: 'estado', id: OT.cordones, estado: 'En proceso' }); // a «En espera» se llega desde «En proceso»
  await deben('guardarOrden', { accion: 'estado', id: OT.cordones, estado: 'En espera', motivo: 'Esperando el presupuesto de la pintura' });
  await deben('guardarOrden', { accion: 'estado', id: OT.service, estado: 'En proceso' });
  const TALLER = await prov('Mantenimiento Industrial Tandil SRL');
  await deben('guardarOrden', { accion: 'finalizar', id: OT.service, fin: { fecha_fin: dia(-10), trabajo: 'Cambio de aceite y filtros, revisión de frenos', costo_real: 385000, km: 84950 }, modo: 'nuevo', proveedor_id: TALLER, comprobante_id: nid('FAC'), gasto_id: nid('EGR'), comprobante: { clase: 'Factura', letra: 'A', pv: '00003', nro: '00001877', fecha: dia(-10), neto_21: 318181.82, iva_21: 66818.18, total: 385000 }, observaciones: '' }, 'factura-taller');
  for (const [titulo, tipo, f, monto] of [['Patente de utilitario', 'Impuesto', 5, 310000], ['Vencimiento de póliza integral', 'Seguro', 21, 0]]) {
    const ts = `${dia(-90)}T13:00:00.000Z`;
    await directo('vencimientos', `VEN-${titulo.length}${tipo.length}EJ`, { titulo, tipo, estacion: 'Grupo', fecha: dia(f), ...(monto ? { monto } : {}), prioridad: 'Media', responsable: 'Pablo Sosa', estado: 'Pendiente', creado: ts, modificado: ts });
  }
  for (const [estacion, producto, precio] of [['Shell', 'Nafta Súper', 1805], ['Shell', 'Nafta V-Power', 2222], ['Shell', 'Gasoil Evolux / Diesel 500', 1869], ['Shell', 'Gasoil V-Power / Infinia Diesel', 2286], ['YPF', 'Nafta Súper', 1793], ['YPF', 'Nafta Infinia', 2210], ['Tolosa', 'GNC', 640], ['Olmos', 'GNC', 640]]) {
    await cargar('com-precios', 'form-pre', { fecha_vigencia: dia(-9), estacion, producto, precio });
  }
  /* ventas por turno (Ventas › Ventas por turno), con la misma ventana que usa la gente; el precio lo propone la lista de arriba
     (Ventas › Precios). Falta a propósito la Tarde de ayer en Olmos, para que el manual muestre el aviso de carga pendiente (ese
     turno cerró ayer a las 22: está pendiente a cualquier hora en que se corra esto; la Noche de ayer recién cierra hoy a las 6).
     Al guardar, la pantalla abre sola el cierre del turno: en esta carga en tanda se deja para el final (ver «cierres»). */
  const cargarTurno = async (fecha, estacion, turno, cantidades, responsable) => {
    const r = await p.evaluate(async ({ fecha, estacion, turno, cantidades, responsable }) => {
      const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const pon = (x, v) => { x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); };
      window.ERP.turnos.abrir({ fecha, estacion, turno }); await espera(80);
      const d = document.querySelector('dialog.tu-dlg[open]'); if (!d) return { ok: false, mensaje: 'no se abrió el formulario' };
      const campo = (prod, c) => d.querySelector(`input[data-producto="${prod}"][data-campo="${c}"]`);
      for (const [prod, q] of Object.entries(cantidades)) {
        if (!campo(prod, 'cantidad')) { pon(d.querySelector('select.tu-mas'), prod); await espera(30); }
        if (!campo(prod, 'cantidad')) return { ok: false, mensaje: `${prod}: no está en el formulario` };
        pon(campo(prod, 'cantidad'), q);
        if (!(Number(campo(prod, 'precio').value) > 0)) return { ok: false, mensaje: `${prod}: sin precio propuesto` };
      }
      pon(d.querySelector('[name=responsable]'), responsable);
      d.querySelector('form').requestSubmit();
      for (let i = 0; i < 80; i++) {
        await espera(100);
        if (!d.isConnected || !d.open) return { ok: true };
        const e = d.querySelector('.ci-err'); if (e && e.textContent.trim()) return { ok: false, mensaje: e.textContent };
      }
      return { ok: false, mensaje: 'el formulario no respondió' };
    }, { fecha, estacion, turno, cantidades, responsable });
    await p.waitForTimeout(150);
    if (!r.ok) throw new Error(`turno ${fecha} ${estacion} ${turno} → ${r.mensaje}`);
    n += 1;
  };
  await abrir('caja-ventas');
  await p.evaluate(() => { window.ERP.turnos.abrir.sinCierre = true; });
  const DIARIO = { Shell: { 'Nafta Súper': 7800, 'Gasoil Evolux / Diesel 500': 3200 }, YPF: { 'Nafta Súper': 5200, 'Nafta Infinia': 1400 }, Tolosa: { GNC: 2600 }, Olmos: { GNC: 1900 } };
  const RESP = { Shell: 'Carlos Benítez', YPF: 'Paola Ríos', Tolosa: 'Diego Luna', Olmos: 'Valeria Ortiz' };
  for (let d = -7; d <= -1; d++) for (const [estacion, prods] of Object.entries(DIARIO)) for (const [turno, parte] of [['Mañana', 0.4], ['Tarde', 0.35], ['Noche', 0.25]]) {
    if (d === -1 && estacion === 'Olmos' && turno === 'Tarde') continue;
    const cant = Object.fromEntries(Object.entries(prods).map(([prod, q]) => [prod, Math.round(q * parte * (1 + ((d * 7 + turno.length) % 5) / 40))]));
    await cargarTurno(dia(d), estacion, turno, cant, RESP[estacion]);
  }
  for (let d = -5; d <= -1; d++) for (const [estacion, categoria, producto, importe] of [['Shell', 'Cafetería', 'Café y medialunas', 412000], ['Shell', 'Bebidas', 'Gaseosas y aguas', 536000], ['YPF', 'Comidas', 'Sándwiches y minutas', 688000], ['YPF', 'Kiosco y golosinas', 'Kiosco', 301000]]) {
    await cargar('com-tienda', 'form-tie', { fecha: dia(d), estacion, categoria, producto, importe: Math.round(importe * (1 + ((d * 3) % 7) / 30)) });
  }

  /* recursos humanos */
  for (const [nombre, apellido, sector, puesto, estacion, c, anio, ingreso] of LEGAJOS) {
    await cargar('rrhh-leg', 'form-legajo', { nombre, apellido, dni: String(20000000 + (anio - 1970) * 400000 + n * 137), fecha_nac: cumple(c, anio), fecha_ingreso: ingreso, puesto, sector, estacion, contratacion: 'Tiempo indeterminado', remuneracion: 1150000 + (2026 - Number(ingreso.slice(0, 4))) * 42000, estado: nombre === 'Noelia' ? 'Vacaciones' : 'Activo', telefono: `221 555 0${300 + n}` });
  }
  /* recibos de haberes (inventados): los dos meses anteriores completos menos dos del mes pasado, para que se vean
     los faltantes, la matriz y el aviso. Cada uno pasa por la ventana «Subir recibo» y su confirmación. */
  const mesMenos = (k) => { const [a, m] = hoy.slice(0, 7).split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 - k, 1)); return d.toISOString().slice(0, 7); };
  const legs = await filas('legajos');
  await abrir('rrhh-costo');
  for (const [k, faltan] of [[2, []], [1, ['Castro', 'Peralta']]]) {
    for (const l of legs.filter((x) => !faltan.includes(x.apellido))) {
      const bruto = Number(l.remuneracion) + (k === 1 ? 38000 : 0);
      const desc = Math.round(bruto * 0.17); const aport = Math.round(bruto * 0.24);
      const r = await p.evaluate(async ({ id, periodo, bruto, desc, aport, nombre }) => {
        const espera = (ms) => new Promise((s) => setTimeout(s, ms));
        window.ERP.cargarRecibo({ legajo_id: id, periodo, tipo: 'Mensual', archivo: new File([`%PDF-1.4\n% recibo de ejemplo\n%%EOF\n`], nombre, { type: 'application/pdf' }) });
        await espera(150);
        const d = document.querySelector('dialog.lb-dlg[open]'); if (!d) return { ok: false, mensaje: 'no abrió la ventana' };
        const pon = (rot, v) => { const lab = [...d.querySelectorAll('label')].find((x) => x.textContent.trim().startsWith(rot)); const i = lab.querySelector('input'); i.value = String(v); i.dispatchEvent(new Event('input', { bubbles: true })); };
        pon('Remuneración bruta', bruto); pon('Descuentos', desc); pon('Neto a pagar', bruto - desc); pon('Aportes y contribuciones', aport);
        d.querySelector('form').requestSubmit();
        for (let i = 0; i < 100; i++) {
          await espera(100);
          if (!d.isConnected || !d.open) return { ok: true };
          const e = d.querySelector('.ci-err'); if (e && e.textContent.trim()) return { ok: false, mensaje: e.textContent };
        }
        return { ok: false, mensaje: 'el formulario no respondió' };
      }, { id: l.id, periodo: mesMenos(k), bruto, desc, aport, nombre: `recibo_${l.apellido.toLowerCase()}_${mesMenos(k)}.pdf` });
      if (!r.ok) throw new Error(`recibo ${l.apellido} ${mesMenos(k)} → ${r.mensaje}`);
      await p.waitForTimeout(150); n += 1;
    }
  }
  /* gastos, compras, pagos, facturación y cobros: todo por las ventanas, después de los legajos (la recepción pide quién recibió,
     de la lista del personal de la estación). El gasto de una compra nace solo, al cargar el comprobante del proveedor. */
  const F = (pv, nro, f, v, neto) => ({ pv, nro, fecha: dia(f), ...(v === null ? {} : { vence: dia(v) }), neto });
  const TRF = (n, f) => ({ fecha: dia(f), medio: 'Transferencia', referencia: `TRF ${n}` });
  // gastos con su comprobante
  await gasto({ rubro: 'Servicios', concepto: 'Energía eléctrica de noviembre', proveedor: 'Energía del Sur SA', comp: F('0008', '00091244', -13, -13, 7900000), estacion: 'Shell', pago: { fecha: dia(-13), medio: 'Débito automático' } });
  await gasto({ rubro: 'Mantenimiento', concepto: 'Reparación del compresor de aire', proveedor: 'Mantenimiento Industrial Tandil SRL', comp: F('0001', '00000081', -20, -5, 1450000), estacion: 'Tolosa', pago: TRF('00471903', -18) });
  await gasto({ rubro: 'Mantenimiento', concepto: 'Recambio del tablero eléctrico de playa', proveedor: 'Servicios Eléctricos Norte SA', comp: F('0002', '00000418', -6, 9, 3980000), estacion: 'YPF' });
  await gasto({ rubro: 'Servicios', concepto: 'Limpieza de playas y baños, noviembre', proveedor: 'Limpieza Integral Plata SA', comp: F('0005', '00003310', -12, 3, 1620000), estacion: 'Grupo' });
  await gasto({ rubro: 'Servicios', concepto: 'Monitoreo y alarmas, noviembre', proveedor: 'Seguridad Austral SA', comp: F('0004', '00000977', -15, 1, 3120000), estacion: 'Grupo' });
  await gasto({ rubro: 'Honorarios', concepto: 'Honorarios contables de noviembre', proveedor: 'Estudio Ríos y Asociados', comp: F('0001', '00000256', -3, 27, 2400000), estacion: 'Grupo' });
  await gasto({ rubro: 'Mantenimiento', concepto: 'Service de surtidores', proveedor: 'Mantenimiento Industrial Tandil SRL', comp: F('0001', '00000089', -2, 13, 2860000), estacion: 'Tolosa' });
  // gastos sin comprobante: llevan el motivo; haberes e impuestos no piden proveedor
  const RECIBOS = 'Se paga por transferencia a cada persona: el respaldo son los recibos de sueldo';
  const PORTAL = 'Se paga por el portal del organismo: queda el volante de pago';
  await gasto({ rubro: 'Haberes', concepto: 'Sueldos de noviembre', beneficiario: 'Personal', fecha: dia(-10), motivo: RECIBOS, importe: 41200000, estacion: 'Shell', pago: TRF('lote 2611', -10) });
  await gasto({ rubro: 'Haberes', concepto: 'Sueldos de noviembre', beneficiario: 'Personal', fecha: dia(-10), motivo: RECIBOS, importe: 28600000, estacion: 'YPF', pago: TRF('lote 2612', -10) });
  await gasto({ rubro: 'Impuestos y tasas', concepto: 'Ingresos Brutos de noviembre', beneficiario: 'ARBA', fecha: dia(-6), motivo: PORTAL, importe: 15800000, estacion: 'Shell', pago: TRF('00381127', -6) });
  await gasto({ rubro: 'Impuestos y tasas', concepto: 'IVA de noviembre', beneficiario: 'ARCA', fecha: dia(-1), vence: dia(2), motivo: PORTAL, importe: 36500000, estacion: 'Shell' });
  await gasto({ rubro: 'Haberes', concepto: 'Aguinaldo, segunda cuota', beneficiario: 'Personal', fecha: dia(-1), vence: dia(6), motivo: RECIBOS, importe: 52000000, estacion: 'Grupo' });

  // compras: orden → recepción → comprobante. Las cantidades por el precio estimado dan el neto del comprobante: el control «coincide»
  const SUPER = 'Nafta Súper', VPOWER = 'Nafta V-Power', DIESEL = 'Gasoil Evolux / Diesel 500';
  await compra({ fecha: dia(-47), proveedor: 'Lubricantes Pampa SRL', categoria: 'Lubricantes e insumos', destinos: ['Shell'], renglones: [['Aceite 15W40 x 4 L', 120, 12000], ['Refrigerante x 1 L', 150, 3600]],
    recepciones: [{ fecha: dia(-46), hora: '10:20', estacion: 'Shell', remito: '0001-00004410', recibio: 'Carlos Benítez', comp: F('0001', '00000702', -45, -30, 1980000) }] });
  await compra({ fecha: dia(-36), proveedor: 'Distribuidora del Sur SA', categoria: 'Combustibles líquidos', destinos: ['Shell'], renglones: [[SUPER, 12000, 890], [DIESEL, 8000, 870]],
    recepciones: [{ fecha: dia(-35), hora: '06:40', estacion: 'Shell', remito: '0003-00021790', recibio: 'Carlos Benítez', comp: F('0003', '00001790', -34, -19, 17640000) }] });
  await compra({ fecha: dia(-27), proveedor: 'Bebidas del Litoral SA', categoria: 'Tienda', destinos: ['YPF'], renglones: [['Gaseosas x 2,25 L (pack x 6)', 150, 5100], ['Agua mineral x 500 ml (pack x 12)', 170, 3000]],
    recepciones: [{ fecha: dia(-26), hora: '09:15', estacion: 'YPF', remito: '0002-00008105', recibio: 'Paola Ríos', comp: F('0002', '00001105', -25, -10, 1275000) }] });
  await compra({ fecha: dia(-22), proveedor: 'Lubricantes Pampa SRL', categoria: 'Lubricantes e insumos', destinos: ['Shell'], renglones: [['Aceite 15W40 x 4 L', 130, 12500], ['Aceite 10W40 x 1 L', 150, 3500]],
    recepciones: [{ fecha: dia(-21), hora: '11:05', estacion: 'Shell', remito: '0001-00004468', recibio: 'Martín Gómez', comp: F('0001', '00000731', -20, -4, 2150000) }] });
  await compra({ fecha: dia(-10), proveedor: 'Distribuidora del Sur SA', categoria: 'Combustibles líquidos', destinos: ['Shell'], renglones: [[SUPER, 14000, 900], [VPOWER, 3000, 1100], [DIESEL, 3000, 880]],
    recepciones: [{ fecha: dia(-9), hora: '06:55', estacion: 'Shell', remito: '0003-00021877', recibio: 'Carlos Benítez', comp: F('0003', '00001842', -9, 5, 18540000) }] });
  // una orden recibida en parte, con su recepción todavía sin comprobante; una emitida que espera la mercadería; y un borrador
  await compra({ fecha: dia(-4), proveedor: 'Bebidas del Litoral SA', categoria: 'Tienda', destinos: ['YPF'], renglones: [['Gaseosas x 2,25 L (pack x 6)', 200, 5200], ['Snacks surtidos (caja x 24)', 60, 9500]], entrega: dia(-2),
    recepciones: [{ fecha: dia(-2), hora: '09:40', estacion: 'YPF', remito: '0002-00008231', recibio: 'Paola Ríos', cantidades: [120, 60] }] });
  await compra({ fecha: dia(-1), proveedor: 'Distribuidora del Sur SA', categoria: 'Combustibles líquidos', destinos: ['Shell'], renglones: [[SUPER, 15000, 905], [DIESEL, 9000, 885]], entrega: dia(1) });
  await compra({ fecha: dia(0), proveedor: 'Gráfica Centro SH', categoria: 'Otro', destinos: ['Shell', 'YPF', 'Tolosa', 'Olmos'], renglones: [['Cartelería de precios', 4, 222500]], obs: 'Un cartel por estación', borrador: true });

  // pagos a proveedores: enteros, uno en parte y un anticipo
  await movimiento('pago', 'Lubricantes Pampa SRL', { aplica: [['00000702']], ...TRF('00459914', -30) });
  await movimiento('pago', 'Distribuidora del Sur SA', { aplica: [['00001790']], ...TRF('00462201', -19) });
  await movimiento('pago', 'Bebidas del Litoral SA', { aplica: [['00001105']], fecha: dia(-12), medio: 'Cheque', referencia: '48210937' });
  await movimiento('pago', 'Seguridad Austral SA', { aplica: [['00000977', 1500000]], ...TRF('00474390', -2) });
  await movimiento('pago', 'Gráfica Centro SH', { ...TRF('00475012', -1), importe: 300000 });

  // comprobantes emitidos (A a cuenta, y uno B de contado), sus cobros y una nota de crédito
  await emitido({ estacion: 'Shell', cliente: 'Transportes El Cóndor SA', concepto: 'Combustibles', comp: F('0010', '00004498', -40, -25, 5150000) });
  await emitido({ estacion: 'Shell', cliente: 'Constructora Río Grande SA', concepto: 'Combustibles', comp: F('0010', '00004533', -24, -9, 3875000) });
  await emitido({ estacion: 'Shell', cliente: 'Transportes El Cóndor SA', concepto: 'Combustibles', comp: F('0010', '00004521', -11, 4, 6240000) });
  await emitido({ estacion: 'Tolosa', cliente: 'Logística Ruta 2 SA', concepto: 'GNC', comp: F('0030', '00000615', -8, -1, 1930000) });
  await emitido({ estacion: 'YPF', cliente: 'Agropecuaria Los Álamos SRL', concepto: 'Combustibles', comp: F('0020', '00001208', -5, 25, 4410000) });
  await emitido({ estacion: 'Shell', cliente: 'Fletes Don Pedro', concepto: 'Combustibles', cobro: 'Contado', comp: { letra: 'B', pv: '0010', nro: '00004540', fecha: dia(-2), total: 1800000 } });
  await movimiento('cobro', 'Transportes El Cóndor SA', { aplica: [['00004498']], ...TRF('00455127', -22) });
  await movimiento('cobro', 'Constructora Río Grande SA', { aplica: [['00004533', 2000000]], ...TRF('00470218', -3) });
  await movimiento('cobro', 'Logística Ruta 2 SA', { fecha: dia(-1), medio: 'Efectivo', importe: 500000 });
  await abrir('adm-fac'); await V.botonFila('adm-fac', '00001208', 'Nota');
  await V.llenar([['Número', '00000087'], ['Neto gravado 21', '210000'], ['IVA 21', '44100']]); await V.guardar('nota de crédito sobre 0020-00001208'); nLibro += 1;

  // comprobantes B (en negro): aparte de los A, solo los ven Gerencia y Administrador
  for (const [f, persona, rubro, concepto, total, estacion] of [[-5, 'Ramón Ibarra', 'Mantenimiento', 'Arreglo de la vereda del acceso', 380000, 'Tolosa'], [-2, 'Fletes El Rápido', 'Otros gastos', 'Flete de garrafas', 96000, 'Olmos']]) {
    await abrir('gas-comp'); await p.locator('#gas-comp button[data-tab="B"]').click(); await p.waitForTimeout(250);
    await V.boton('gas-comp', 'Cargar comprobante B');
    await V.llenar([['Fecha', dia(f)], ['A quién se le pagó', persona], ['Rubro', rubro], ['Concepto', concepto], ['Total', String(total)]]); await V.estacion(estacion);
    await V.guardar(`comprobante B de ${persona}`); nLibro += 1;
  }

  /* un plan de pago propio (Gastos › Planes de pago): el acreedor es un proveedor del maestro */
  {
    await abrir('fin-planes');
    const r = await p.evaluate(async (campos) => {
      const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const f = document.getElementById('form-plan'); if (!f) return 'no está el formulario de plan';
      if (f.classList.contains('gs-plegado')) { const h = f.querySelector(':scope > h3'); if (h) h.click(); f.classList.remove('gs-plegado'); }
      const cuantos = () => (window.dash.data('planes_fin').data || []).length; const antes = cuantos();
      for (const [k, v] of Object.entries(campos)) {
        const x = f.elements.namedItem(k); if (!x) return `el formulario no tiene el campo ${k}`;
        if (x.tagName === 'SELECT') { const o = [...x.options].find((q) => q.value === String(v) || q.text === String(v)); if (!o) return `${k}: «${v}» no es una opción`; x.value = o.value; } else x.value = v;
        x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); await espera(30);
      }
      f.requestSubmit();
      for (let i = 0; i < 150; i++) { await espera(100); const e = f.querySelector('.lb-err'); if (e && !e.hidden) return e.textContent; if (cuantos() > antes) return ''; }
      return 'el plan no llegó a la lista';
    }, { nombre: 'Financiación de cartelería', tipo: 'Financiación de proveedor', acreedor_tipo: 'Proveedor', tercero_id: 'Gráfica Centro SH', estacion: 'Grupo', capital: 2400000, interes_total: 240000, cuotas_n: 6, primer_vencimiento: dia(11), frecuencia: 'Mensual' });
    if (r) throw new Error(`plan de pago → ${r}`);
    nLibro += 1;
  }

  /* ventas especiales (Ventas › Ventas especiales), por la misma ventana que usa la gente. Van antes de cerrar los turnos:
     una venta especial sobre un turno cerrado lo reabre. La última se anula, para que la lista muestre una «Anulada». */
  let nVE = 0;
  const ventaEspecial = async (v) => {
    const r = await p.evaluate(async (v) => {
      const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const pon = (x, valor) => { x.value = valor; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); };
      const cuantas = () => (window.dash.data('ventas_especiales').data || []).length;
      const antes = cuantas();
      window.ERP.ventasEspeciales.abrir(); await espera(80);
      const d = document.querySelector('dialog.ve-dlg[open]'); if (!d) return { ok: false, mensaje: 'no se abrió la ventana' };
      const rot = (t) => [...d.querySelectorAll('label')].find((l) => l.firstChild && String(l.firstChild.textContent).trim().startsWith(t));
      const en = (t, sel = 'select, input') => { const l = rot(t); return l ? l.querySelector(sel) : null; };
      const elegir = (t, valor) => { const x = en(t, 'select'); if (!x || ![...x.options].some((o) => o.value === valor)) return `${t}: «${valor}» no es una opción`; pon(x, valor); return ''; };
      pon(en('Fecha'), v.fecha);
      for (const [t, valor] of [['Estación', v.estacion], ['Turno', v.turno], ['Canal', v.canal], ['Combustible', v.producto], ['Forma de cobro', v.cobro]]) { const mal = elegir(t, valor); if (mal) return { ok: false, mensaje: mal }; await espera(20); }
      pon(d.querySelector('[name=cantidad]'), v.cantidad); pon(d.querySelector('[name=precio]'), v.precio);
      if (v.cliente) { const x = en('Cliente', 'select'); const o = [...x.options].find((q) => q.textContent.includes(v.cliente)); if (!o) return { ok: false, mensaje: `cliente ${v.cliente}: no está en la lista` }; pon(x, o.value); }
      if (v.patente) pon(en('Patente'), v.patente);
      if (v.canal === 'Con envío') { pon(en('Dirección de entrega'), v.direccion); pon(en('Fecha de entrega'), v.entrega); pon(d.querySelector('[name=flete]'), v.flete || ''); }
      if (v.observacion) pon(en('Observación'), v.observacion);
      await espera(40);
      d.querySelector('form').requestSubmit();
      for (let i = 0; i < 200 && d.isConnected; i++) { await espera(100); const e = d.querySelector('.ci-err'); if (e && !e.hidden && e.textContent.trim()) return { ok: false, mensaje: e.textContent }; }
      if (d.isConnected) return { ok: false, mensaje: 'la ventana no respondió' };
      for (let i = 0; i < 100 && cuantas() === antes; i++) await espera(100);
      return cuantas() > antes ? { ok: true } : { ok: false, mensaje: 'la venta no llegó a la lista' };
    }, v);
    await p.waitForTimeout(200);
    if (!r.ok) throw new Error(`venta especial ${v.fecha} ${v.estacion} ${v.turno} → ${r.mensaje}`);
    nVE += 1;
  };
  await abrir('ven-esp');
  const GASOIL = 'Gasoil Evolux / Diesel 500';
  await ventaEspecial({ fecha: dia(-4), estacion: 'YPF', turno: 'Noche', canal: 'Por surtidor', producto: 'Nafta Infinia', cantidad: 150, precio: 2150, cobro: 'Contado', cliente: 'Agropecuaria Los Álamos SRL', patente: 'AE 733 HG', observacion: 'Precio acordado por la campaña' });
  await ventaEspecial({ fecha: dia(-3), estacion: 'Shell', turno: 'Mañana', canal: 'Por surtidor', producto: GASOIL, cantidad: 400, precio: 1790, cobro: 'A cuenta', cliente: 'Transportes El Cóndor SA', patente: 'AC 512 TR', observacion: 'Precio de convenio de flota' });
  await ventaEspecial({ fecha: dia(-2), estacion: 'Shell', turno: 'Tarde', canal: 'Por cantidad', producto: GASOIL, cantidad: 1000, precio: 1800, cobro: 'Contado', cliente: 'Fletes Don Pedro', patente: 'AB 345 CD', observacion: 'Retira en tambores' });
  await ventaEspecial({ fecha: dia(-1), estacion: 'Shell', turno: 'Mañana', canal: 'Con envío', producto: GASOIL, cantidad: 5000, precio: 1820, cobro: 'A cuenta', cliente: 'Constructora Río Grande SA', direccion: 'Obrador de la Ruta 36, km 44', entrega: dia(0), flete: 180000, observacion: 'Gasoil a granel para la obra' });
  await ventaEspecial({ fecha: dia(-2), estacion: 'Tolosa', turno: 'Mañana', canal: 'Por surtidor', producto: 'GNC', cantidad: 300, precio: 610, cobro: 'Contado', cliente: 'Logística Ruta 2 SA', patente: 'AA 190 MN' });
  {
    // la de Tolosa se anula (queda en la lista como «Anulada»: no se borra)
    await p.evaluate(() => { window.__cf.motivo = 'Se cargó en la estación equivocada'; });
    const r = await p.evaluate(async () => {
      const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const lista = () => [...(window.dash.data('ventas_especiales').data || []), ...(((window.dash.data('ventas_especiales_anulados') || {}).data) || [])];
      const v = lista().find((x) => x.estacion === 'Tolosa' && !/^anulad/i.test(x.estado || '')); if (!v) return 'no se encontró la venta especial de Tolosa';
      await window.ERP.ventasEspeciales.anular(v);
      for (let i = 0; i < 100; i++) { await espera(100); const w = lista().find((x) => x.id === v.id); if (!w || /^anulad/i.test(w.estado || '')) return ''; }
      return 'la venta especial de Tolosa no quedó anulada';
    });
    if (r) throw new Error(r);
    await p.evaluate(() => { window.__cf.motivo = 'Cargada por error en la carga de ejemplo'; });
  }

  /* cierres (Ventas › Ventas por turno › Cerrar turno), con la ventana de cierre real y en orden: desde el primer turno cerrado de
     una estación, cada turno se cierra después del anterior. Lo cobrado se reparte entre efectivo, tarjetas y QR; la mayoría cierra
     sin diferencia o con una chica (dentro de la tolerancia: «Cerrado»). Para que el manual muestre todos los estados:
       · Shell, Tarde de ayer: faltante por encima de la tolerancia, con su motivo → «Con diferencia» (espera la revisión);
       · YPF, Mañana de ayer: sobrante por encima de la tolerancia → «Con diferencia», y después se marca «Revisado»;
       · Tolosa, Tarde y Noche de ayer: cargados y sin cerrar (los avisa la franja);
       · Olmos, Noche de ayer: cargada y sin cerrar, porque antes falta la Tarde, que no se cargó. */
  let nCierres = 0;
  const cerrarTurno = async (fecha, estacion, turno, o = {}) => {
    const r = await p.evaluate(async ({ fecha, estacion, turno, o }) => {
      const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const pon = (x, valor) => { x.value = valor; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); };
      const Z = window.ERP.cierre;
      if (Z.cerrado(Z.de(fecha, estacion, turno))) return { ok: false, mensaje: 'ya estaba cerrado' };
      Z.abrir({ fecha, estacion, turno }); await espera(60);
      const d = document.querySelector('dialog.cz-dlg[open]'); if (!d) return { ok: false, mensaje: 'no se abrió el cierre' };
      // el responsable: la lista trae los legajos activos de la estación y deja elegido al que figura en la carga del turno
      const sel = d.querySelector('[name=responsable_id]');
      for (let i = 0; i < 120 && !sel.closest('label').hidden && sel.options.length < 2; i++) await espera(50);
      if (sel.closest('label').hidden) pon(d.querySelector('[name=responsable]'), o.responsable);
      else if (!sel.value) { const op = [...sel.options].find((x) => x.value && o.responsable.split(' ').every((t) => x.textContent.includes(t))) || sel.options[1]; pon(sel, op.value); }
      const cu = Z.cuentas(fecha, estacion, turno); const c2 = (x) => Math.round(x * 100) / 100;
      const otros = o.otros ? o.otros[0] : 0;
      const aCobrar = c2(cu.vendido - cu.cuenta_corriente - (o.dif || 0) - otros);
      const efectivo = Math.round((aCobrar * 0.44) / 100) * 100, tarjetas = Math.round((aCobrar * 0.37) / 100) * 100, qr = c2(aCobrar - efectivo - tarjetas);
      pon(d.querySelector('[name=efectivo]'), efectivo); pon(d.querySelector('[name=tarjetas]'), tarjetas); pon(d.querySelector('[name=qr]'), qr);
      if (otros) { pon(d.querySelector('[name=otros]'), otros); pon(d.querySelector('[name=otros_detalle]'), o.otros[1]); }
      for (const [parte, destino, detalle] of o.salidas || []) {
        [...d.querySelectorAll('.cz-bloque > button')].find((x) => /Agregar una salida/.test(x.textContent)).click();
        const fila = [...d.querySelectorAll('.cz-salida')].pop();
        pon(fila.querySelector('input[type=number]'), Math.round((efectivo * parte) / 1000) * 1000); pon(fila.querySelector('select'), destino); pon(fila.querySelector('input:not([type=number])'), detalle || '');
      }
      if (o.motivo) { pon(d.querySelector('[name=motivo_tipo]'), o.motivo[0]); pon(d.querySelector('[name=motivo]'), o.motivo[1]); }
      if (o.observaciones) pon(d.querySelector('[name=observaciones]'), o.observaciones);
      await espera(30);
      d.querySelector('form').requestSubmit();
      for (let i = 0; i < 300 && d.isConnected; i++) { await espera(100); const e = d.querySelector('.ci-err'); if (e && !e.hidden && e.textContent.trim()) return { ok: false, mensaje: e.textContent }; }
      if (d.isConnected) return { ok: false, mensaje: 'el cierre no respondió' };
      for (let i = 0; i < 100; i++) { const c = Z.de(fecha, estacion, turno); if (Z.cerrado(c)) return { ok: true, estado: c.estado }; await espera(100); }
      return { ok: false, mensaje: 'el cierre no llegó a la pantalla' };
    }, { fecha, estacion, turno, o });
    if (!r.ok) throw new Error(`cierre ${fecha} ${estacion} ${turno} → ${r.mensaje}`);
    if (o.estado && r.estado !== o.estado) throw new Error(`cierre ${fecha} ${estacion} ${turno}: quedó «${r.estado}» y se esperaba «${o.estado}»`);
    nCierres += 1;
  };
  const revisarTurno = async (fecha, estacion, turno, nota) => {
    const r = await p.evaluate(async ({ fecha, estacion, turno, nota }) => {
      const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const Z = window.ERP.cierre;
      Z.abrir({ fecha, estacion, turno }); await espera(80);
      const d = document.querySelector('dialog.cz-dlg[open]'); if (!d) return 'no se abrió el cierre';
      const b = [...d.querySelectorAll('.ci-pie button')].find((x) => x.textContent === 'Marcar revisado' && !x.hidden); if (!b) return 'no está el botón «Marcar revisado»';
      const i = d.querySelector('.cz-nota'); i.value = nota; i.dispatchEvent(new Event('input', { bubbles: true }));
      b.click();
      for (let k = 0; k < 200; k++) { await espera(100); const c = Z.de(fecha, estacion, turno); if (c && c.estado === 'Revisado') return ''; }
      return 'no quedó «Revisado»';
    }, { fecha, estacion, turno, nota });
    if (r) throw new Error(`revisión ${fecha} ${estacion} ${turno} → ${r}`);
  };
  await abrir('caja-ventas');
  const CHICAS = [0, 0, 1200, 0, -850, 0, 0, 3500, 0, -2400, 0, 600]; // diferencias dentro de la tolerancia: cierran igual
  const ESPECIAL = {
    'Shell|-6|Tarde': { otros: [85000, 'Vales de consumo interno'] },
    'Shell|-1|Tarde': { dif: 38500, motivo: ['Faltante de caja', 'Faltaron billetes al contar la caja del turno: se revisa con el encargado'], estado: 'Con diferencia' },
    'YPF|-1|Mañana': { dif: -15200, motivo: ['Sobrante de caja', 'Un cliente pagó dos veces la misma carga: se le devuelve cuando vuelva'], estado: 'Con diferencia' },
  };
  for (const estacion of Object.keys(DIARIO)) {
    let k = 0;
    for (let d = -7; d <= -1; d++) for (const turno of ['Mañana', 'Tarde', 'Noche']) {
      if ((estacion === 'Tolosa' || estacion === 'Olmos') && d === -1 && turno !== 'Mañana') continue; // quedan sin cerrar
      const propio = ESPECIAL[`${estacion}|${d}|${turno}`] || {};
      const salidas = turno === 'Mañana' && (estacion === 'Shell' || estacion === 'YPF') ? [[0.8, 'Depósito en banco', 'Recaudación del turno']] : turno === 'Noche' && estacion === 'Tolosa' ? [[0.5, 'Retiro de la empresa', '']] : [];
      await cerrarTurno(dia(d), estacion, turno, { responsable: RESP[estacion], dif: CHICAS[k % CHICAS.length], salidas, estado: 'Cerrado', ...propio });
      k += 1;
    }
  }
  await revisarTurno(dia(-1), 'YPF', 'Mañana', 'Hablado con la encargada: se le devolvió al cliente');

  await p.waitForTimeout(1500);
  const estados = await p.evaluate(() => { const o = {}; (window.dash.data('turnos_cierre').data || []).forEach((c) => { o[c.estado] = (o[c.estado] || 0) + 1; }); return Object.entries(o).map(([k, v]) => `${v} «${k}»`).join(', '); });
  console.log(`${n} registros cargados por formulario, ${nLibro} por las ventanas de gastos, compras, pagos, facturación y cobros, ${nVE} ventas especiales (una anulada), ${nCierres} turnos cerrados (${estados}), ${nCaja} movimientos de caja histórica y ${nCtas} cuentas corrientes anteriores. Errores de página: ${errores.length ? [...new Set(errores)].slice(0, 4).join(' | ') : 'ninguno'}`);
  await b.close();
  process.exit(errores.length ? 1 : 0);
})().catch((e) => { console.error('FALLÓ:', e.message); process.exit(1); });
