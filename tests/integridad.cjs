/**
 * Integridad de los datos cargados: busca movimientos que podrían computarse dos veces y vínculos rotos.
 * Solo lee (no escribe nada) y solo informa cantidades y códigos de registro, nunca importes ni nombres.
 * Desde la fase 2 no mira cheques, préstamos ni resultados: eso se lleva en GSala Finanzas.
 *
 *   SITIO=https://… USUARIO=… CL=… node tests/integridad.cjs        (DETALLE=1 lista los códigos)
 *
 * Sale con error si encuentra un punto de la lista «no debería pasar».
 */
const { chromium } = require('playwright');

const SITIO = process.env.SITIO || 'http://127.0.0.1:5000/';
const LOCAL = /127\.0\.0\.1|localhost/.test(SITIO);

(async () => {
  const b = await chromium.launch({ args: LOCAL ? ['--no-proxy-server'] : [] });
  const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const errores = []; p.on('pageerror', (e) => errores.push(e.message));
  await p.goto(SITIO); await p.waitForSelector('#ac-login:not([hidden])', { timeout: 40000 });
  await p.fill('#l-usuario', process.env.USUARIO || ''); await p.fill('#l-clave', process.env.CL || ''); await p.click('#l-btn');
  await p.waitForSelector('#erp:not([hidden])', { timeout: 60000 });
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' }));
  await p.waitForTimeout(LOCAL ? 2500 : 7000);

  const r = await p.evaluate(async () => {
    const D = (id) => { const d = window.dash.data(id); return Array.isArray(d.data) ? d.data : []; };
    const viva = (x) => !/anulad/i.test(x.estado || '');
    const n = (v) => Number(v) || 0;
    const igual = (a, c) => Math.abs(n(a) - n(c)) < 0.01;
    const repetidos = (filas, clave) => { const m = new Map(); filas.forEach((f) => { const k = clave(f); if (!k) return; m.set(k, [...(m.get(k) || []), f.id]); }); return [...m.values()].filter((v) => v.length > 1); };
    const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

    const egr = D('egresos').filter(viva), fac = D('facturas').filter(viva), pag = D('pagos_prov').filter(viva);
    const oc = D('ordenes_compra').filter(viva), caja = D('caja').filter(viva), cta = D('cuentas').filter(viva), planes = D('plan_cuotas');
    const idsFac = new Set(D('facturas').map((f) => f.id)), idsOC = new Set(D('ordenes_compra').map((o) => o.id));

    const cantidades = Object.fromEntries(['egresos', 'facturas', 'pagos_prov', 'ordenes_compra', 'caja', 'cuentas', 'planes_fin', 'plan_cuotas', 'clientes', 'proveedores', 'vencimientos'].map((c) => [c, D(c).length]));

    /* 1 · no debería pasar: el mismo movimiento registrado dos veces por el sistema */
    const egresosPorFactura = repetidos(egr.filter((e) => e.origen_id && idsFac.has(e.origen_id)), (e) => e.origen_id);
    const facturaConEgresoYPago = fac.filter((f) => egr.some((e) => e.origen_id === f.id) && pag.some((q) => q.factura_id === f.id)).map((f) => f.id);
    const pagosPorFactura = repetidos(pag.filter((q) => q.factura_id), (q) => q.factura_id);
    const egresosPorCuota = repetidos(egr.filter((e) => /#/.test(e.origen_id || '')), (e) => e.origen_id);
    const consolidado = D('egresos_todos'); const idsConsolidado = repetidos(consolidado, (x) => `${x.origen}|${x.id}`);
    const pagadaSinRegistro = fac.filter((f) => f.tipo === 'Recibida' && f.estado === 'Pagada' && n(f.total) > 0 && f.fecha_pago && !egr.some((e) => e.origen_id === f.id) && !pag.some((q) => q.factura_id === f.id)).map((f) => f.id);

    /* 2 · para revisar: cargas a mano que podrían ser el mismo movimiento */
    const facturasRepetidas = repetidos(fac, (f) => (f.numero ? `${f.tipo}|${f.comprobante}|${String(f.numero).replace(/\D+/g, '')}|${norm(f.tercero)}` : ''));
    const egresosRepetidos = repetidos(egr.filter((e) => !e.origen_id), (e) => `${e.fecha}|${n(e.importe)}|${norm(e.beneficiario)}|${norm(e.concepto)}`);
    const egresoYCaja = egr.filter((e) => /efectivo/i.test(e.medio || '') && e.estado === 'Pagado' && caja.some((c) => ['Egreso', 'Retiro'].includes(c.tipo) && c.fecha === e.fecha && igual(c.importe, e.importe))).map((e) => e.id);
    const repite = window.SP_CTA_REPITE(D('facturas'));
    const cuentaRepiteFactura = cta.filter((c) => repite(c)).map((c) => c.id);
    const cuotaDePlanillaPagada = planes.filter((q) => n(q.pagado) > 0).map((q) => q.id);

    /* 3 · vínculos rotos */
    const facturaSinOC = fac.filter((f) => f.oc_id && !idsOC.has(f.oc_id)).map((f) => f.id);
    const pagoSinOC = pag.filter((q) => q.oc_id && !idsOC.has(q.oc_id)).map((q) => q.id);


    /* 4 · estado del servidor */
    const token = await window.__sg.auth.currentUser.getIdToken();
    const proyecto = window.__sg.auth.app.options.projectId;
    const host = /127\.0\.0\.1|localhost/.test(location.hostname) ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com';
    const doc = async (ruta) => { try { const x = await fetch(`${host}/v1/projects/${proyecto}/databases/(default)/documents/${ruta}`, { headers: { Authorization: `Bearer ${token}` } }); if (!x.ok) return { http: x.status }; const f = (await x.json()).fields || {}; return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.timestampValue || v.stringValue || v.integerValue || v.booleanValue || (v.nullValue === null ? null : '…')])); } catch (e) { return { error: String(e.message || e) }; } };
    const respaldo = await doc('sistema/respaldo'), drive = await doc('sistema/drive'), planillas = await doc('sistema/planillas');
    const horas = (iso) => (iso ? Math.round((Date.now() - new Date(iso).getTime()) / 36e5) : null);

    return {
      cantidades,
      noDeberia: { egresosPorFactura, facturaConEgresoYPago, pagosPorFactura, egresosPorCuota, idsConsolidado },
      revisar: { facturasRepetidas, egresosRepetidos, egresoYCaja, cuentaRepiteFactura, cuotaDePlanillaPagada, pagadaSinRegistro },
      rotos: { facturaSinOC, pagoSinOC },
      servidor: {
        respaldo: { horas: horas(respaldo.ultimo), registros: respaldo.registros, planillas: respaldo.planillas, origen: respaldo.origen, error: respaldo.error || null, http: respaldo.http || 200 },
        drive: { horas: horas(drive.ultima), archivos: drive.archivos, carpetas: drive.carpetas, error: drive.error || null, http: drive.http || 200 },
        planillas: { horas: horas(planillas.ultima), http: planillas.http || 200 },
      },
      consolidado: consolidado.length,
    };
  });

  const DET = !!process.env.DETALLE;
  const linea = (t, v) => console.log(`   ${String(v.length).padStart(4)}  ${t}${DET && v.length ? `  → ${JSON.stringify(v).slice(0, 400)}` : ''}`);
  console.log('Registros:', Object.entries(r.cantidades).map(([k, v]) => `${k} ${v}`).join(' · '));
  console.log(`Egresos consolidados (cada operación una vez): ${r.consolidado}`);
  console.log('\nNo debería pasar (el sistema registró dos veces el mismo movimiento):');
  linea('facturas con más de un egreso vivo', r.noDeberia.egresosPorFactura);
  linea('facturas con egreso y además pago de orden de compra', r.noDeberia.facturaConEgresoYPago);
  linea('facturas con más de un pago de orden de compra', r.noDeberia.pagosPorFactura);
  linea('cuotas (de planes de pago o de préstamos viejos) con más de un egreso', r.noDeberia.egresosPorCuota);
  linea('códigos repetidos en el consolidado de egresos', r.noDeberia.idsConsolidado);
  console.log('\nPara revisar (cargas a mano que podrían ser el mismo movimiento):');
  linea('facturas con el mismo tipo, número y tercero', r.revisar.facturasRepetidas);
  linea('egresos con la misma fecha, importe, beneficiario y concepto', r.revisar.egresosRepetidos);
  linea('egresos en efectivo y un movimiento de caja del mismo día e importe', r.revisar.egresoYCaja);
  linea('cuentas corrientes que repiten una factura (el sistema no las suma)', r.revisar.cuentaRepiteFactura);
  linea('cuotas de planes de la planilla con pago registrado en el sistema', r.revisar.cuotaDePlanillaPagada);
  linea('facturas pagadas sin egreso ni pago vinculado', r.revisar.pagadaSinRegistro);
  console.log('\nVínculos rotos:');
  linea('facturas que apuntan a una orden de compra que no existe', r.rotos.facturaSinOC);
  linea('pagos que apuntan a una orden de compra que no existe', r.rotos.pagoSinOC);
  console.log('\nServidor:', JSON.stringify(r.servidor));
  console.log(errores.length ? `Errores en la página: ${[...new Set(errores)].slice(0, 5).join(' | ')}` : 'Sin errores en la página.');
  await b.close();
  const graves = [r.noDeberia, r.rotos].reduce((a, g) => a + Object.values(g).filter((v) => v.length).length, 0);
  console.log(graves ? `\nINTEGRIDAD: ${graves} punto(s) para corregir` : '\nINTEGRIDAD OK');
  process.exit(graves ? 1 : 0);
})().catch((e) => { console.error('FALLÓ:', e.message); process.exit(1); });
