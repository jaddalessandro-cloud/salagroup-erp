/**
 * Segunda parte de los bloques de la prueba integral (los llama tests/integral.cjs después de integral-bloques.cjs):
 * edición, bajas y anulaciones, validación, duplicados, reportes y exportaciones, adjuntos, Google Drive,
 * permisos por perfil, respaldo y restauración, auditoría y rendimiento con volumen.
 */
const fs = require('node:fs');
const path = require('node:path');
const cuit = (base) => { const p = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; const s = p.reduce((a, x, i) => a + x * Number(base[i]), 0); let v = 11 - (s % 11); if (v === 11) v = 0; if (v === 10) v = 9; return `${base.slice(0, 2)}-${base.slice(2)}-${v}`; };
const PROV = 'Proveedor Integral SA', CLI = 'Cliente Integral SRL', BANCO = 'Banco Prueba Uno';
const aCampo = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: String(v) });
const aCampos = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, aCampo(v)]));

/** herramientas comunes de estos bloques */
const util = (h) => {
  const { S, FS, cargar, abrir, foto, delta, ver, cerca } = h; const p = S.p;
  /** escribe (alta o cambio) por la API de la base con la sesión de una persona: devuelve el código de respuesta */
  const escribir = async (ruta, campos, tk) => (await fetch(`${FS}/${ruta}`, { method: 'PATCH', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: aCampos(campos) }) })).status;
  const borrar = async (ruta, tk) => (await fetch(`${FS}/${ruta}`, { method: 'DELETE', headers: { Authorization: `Bearer ${tk}` } })).status;
  /** abre un registro en su formulario y guarda los cambios */
  const editar = async (pg, sec, formId, id, campos) => {
    await abrir(pg, sec);
    await pg.evaluate(({ formId, id }) => { const ds = document.getElementById(formId).dataset.ds; const fila = window.dash.data(ds).data.find((r) => r.id === id); window.ERP.editar(ds, fila); }, { formId, id });
    await pg.waitForTimeout(200);
    return cargar(pg, sec, formId, campos, { editar: true });
  };
  /** toca algo que descarga un archivo y devuelve su nombre y su contenido */
  const bajar = async (pg, tocar) => {
    const [d] = await Promise.all([pg.waitForEvent('download', { timeout: 20000 }), tocar()]);
    const ruta = await d.path();
    return { nombre: d.suggestedFilename(), datos: fs.readFileSync(ruta) };
  };
  const medidor = (punto) => {
    let f = null;
    const paso = async (texto, esperado, pt = punto) => { const g = await foto(p); if (!f) { f = g; return {}; } const d = delta(f, g); f = g; for (const [k, v] of Object.entries(esperado)) ver(pt, cerca(d[k], v), `${texto}: ${k} cambia ${v}`, d[k]); return d; };
    return paso;
  };
  const estado = (ds, id, nuevo, extra) => p.evaluate(async ({ ds, id, nuevo, extra }) => { const fila = window.dash.data(ds).data.find((r) => r.id === id); await window.ERP.cambiarEstado(ds, fila, nuevo, extra || {}); }, { ds, id, nuevo, extra }).then(() => p.waitForTimeout(400));
  return { escribir, borrar, editar, bajar, medidor, estado };
};

/* ============ 16 · Tesorería › Bancos: grilla, vista de cada banco, ocultar y volver a mostrar ============ */
async function bancos(h) {
  const { S, ver, abrir, filas } = h; const p = S.p;
  console.log('16 · Tesorería › Bancos');
  const visible = (id) => p.evaluate((id) => !document.getElementById(id).hidden, id);
  const tarjetas = () => p.$$eval('.tb-grid .tb-card', (x) => x.map((b) => b.getAttribute('aria-label')));
  await abrir(p, 'teso-bancos'); await p.waitForTimeout(700);
  ver(16, (await visible('tb-dir')) && !(await visible('tb-det')), 'Tesorería › Bancos abre la grilla de bancos');
  let t = await tarjetas();
  ver(16, t[0] === 'Ver todos los bancos juntos' && t.some((n) => /Prueba Uno/.test(n)), 'la grilla empieza por «Todos los bancos» y muestra el banco cargado', t);
  ver(16, ['Nación', 'Provincia', 'Galicia', 'Santander', 'BBVA', 'Macro', 'Santa Fe', 'Mercado Pago'].every((c) => t.some((n) => n.includes(c))), 'la grilla trae precargados los bancos del catálogo', t);
  // vista de un banco
  await p.locator('.tb-card[aria-label*="Prueba Uno"]').click(); await p.waitForTimeout(900);
  const k = await p.evaluate(() => window.dash.params().tb_bk);
  ver(16, (await visible('tb-det')) && (await p.evaluate(() => location.hash)).startsWith('#banco/'), 'tocar la tarjeta abre la vista del banco con dirección propia', k);
  const chq = await p.$$eval('#tabla-cheques tbody tr', (x) => x.map((r) => (r.children[4] || {}).textContent || '').filter(Boolean));
  ver(16, chq.length > 0 && chq.every((b) => /Prueba Uno/.test(b)), 'los cheques de la vista son solo de ese banco', chq.slice(0, 5));
  const lin = await p.$$eval('#parte-teso-acu tbody tr td:first-child', (x) => x.map((t) => t.textContent).filter((t) => t && t !== 'Total'));
  ver(16, lin.length > 0 && lin.every((b) => /Prueba Uno/.test(b)), 'los acuerdos de la vista son solo de ese banco', lin);
  await p.click('[data-tg-form="form-pmo"]'); await p.waitForTimeout(500);
  ver(16, /Prueba Uno/.test(await p.evaluate(() => document.querySelector('#form-pmo [name=banco]').value)), 'el alta de un préstamo desde la vista del banco trae el banco elegido');
  await p.evaluate(() => { const f = document.getElementById('form-pmo'); f.reset(); });
  // volver
  await p.click('.tb-volver'); await p.waitForTimeout(700);
  ver(16, (await visible('tb-dir')) && (await p.evaluate(() => location.hash)) === '#teso-bancos', '«← Volver a Bancos» vuelve a la grilla');
  // ocultar un banco con operaciones: no borra nada y se puede volver a mostrar
  const antes = { ch: (await filas(p, 'cheques_reg')).length, ln: (await filas(p, 'lineas_credito')).length, bc: (await filas(p, 'cuentas_banco')).length };
  await p.click('#tb-gestionar'); await p.waitForTimeout(400);
  await p.locator('#tb-gestion button[aria-label*="Ocultar"][aria-label*="Prueba Uno"]').click(); await p.waitForTimeout(1800);
  t = await tarjetas();
  ver(16, !t.some((n) => /Prueba Uno/.test(n)) && t.some((n) => /bancos ocultos/.test(n)), 'Ocultar saca el banco de la grilla y lo cuenta como oculto', t);
  const reg = (await filas(p, 'bancos')).filter((r) => /Prueba Uno/.test(r.nombre));
  ver(16, reg.some((r) => r.estado === 'Oculto'), 'el registro del banco queda con estado «Oculto»', reg.map((r) => r.estado));
  const desp = { ch: (await filas(p, 'cheques_reg')).length, ln: (await filas(p, 'lineas_credito')).length, bc: (await filas(p, 'cuentas_banco')).length };
  ver(16, JSON.stringify(antes) === JSON.stringify(desp), 'ocultar un banco no borra sus cheques, líneas ni cuentas', [antes, desp]);
  await p.locator('#tb-gestion button[aria-label*="Mostrar"][aria-label*="Prueba Uno"]').click(); await p.waitForTimeout(1800);
  t = await tarjetas();
  ver(16, t.some((n) => /Prueba Uno/.test(n)) && !t.some((n) => /bancos ocultos/.test(n)), 'Mostrar lo devuelve a la grilla', t);
  await p.click('#tb-gestion-cerrar');
  // una sección vieja (por ejemplo Acuerdos) abre la vista de todos los bancos
  await abrir(p, 'teso-dash'); await abrir(p, 'teso-acu'); await p.waitForTimeout(500);
  ver(16, (await p.evaluate(() => window.dash.params().tb_bk)) === '*' && (await visible('tb-det')), 'las direcciones viejas (Acuerdos, Préstamos, Cheques) abren la vista de todos los bancos');
  await abrir(p, 'teso-bancos');
}

/* ============ 7 · edición ============ */
async function edicion(h) {
  const { S, ver, enBase, espera } = h; const p = S.p; const { editar, medidor, estado } = util(h);
  console.log('7 · edición');
  const paso = medidor(7); await paso('', {});
  const id = S.ids.proveedores;
  const antes = await enBase(`data/erp/proveedores/${id}`);
  const nProv = (await enBase('data/erp/proveedores')).length;
  let r = await editar(p, 'adm-prov', 'form-prv', id, { telefono: '221 555 0202' });
  ver(7, r.ok && !r.id, 'editar un proveedor guarda sobre el mismo registro (no crea otro)', r.mensaje || r.invalido || r.id);
  const d = await enBase(`data/erp/proveedores/${id}`);
  ver(7, d.telefono === '221 555 0202' && d.razon_social === PROV && d.cuit === antes.cuit && d.estado === antes.estado, 'cambia el dato editado y conserva los demás', [d.telefono, d.razon_social]);
  ver(7, d.creado === antes.creado && d.creado_por === antes.creado_por && d.modificado > antes.modificado && d.modificado_por === S.uid, 'conserva quién lo cargó y anota quién y cuándo lo modificó');
  ver(7, (await enBase('data/erp/proveedores')).length === nProv, 'la cantidad de proveedores no cambia', nProv);
  await paso('editar un proveedor no mueve ningún importe', { egr: 0, ing: 0, consolidado: 0, neta: 0 });

  // un egreso pendiente: cambiar el importe mueve el flujo por la diferencia, no por el total otra vez
  r = await editar(p, 'fin-egresos', 'form-egr', S.ids.egr2, { neto: 60000 });
  ver(7, r.ok && !r.id, 'editar el importe de un egreso pendiente', r.mensaje || r.invalido);
  const e2 = await enBase(`data/erp/egresos/${S.ids.egr2}`);
  ver(7, Math.abs(e2.importe - 60000) < 0.01 && e2.concepto === 'Honorarios de prueba' && e2.estacion === 'YPF', 'el egreso queda con el importe nuevo y sus otros datos', [e2.importe, e2.concepto]);
  await paso('importe editado de 50.000 a 60.000 (se suma la diferencia, no el total)', { egr_proy: 10000, consolidado: 10000, consolidadoN: 0, pagar: 10000 });
  await estado('egresos', S.ids.egr2, 'Pagado');
  await paso('el egreso pasa a pagado (de proyectado a realizado)', { egr: 0, egr_proy: -60000, egr_real: 60000, pagar: -60000, consolidado: 0 });

  // saldo bancario: editar la cuenta no agrega una segunda
  r = await editar(p, 'caja-bancos', 'form-bco', S.ids.bco, { saldo_disponible: 1100000 });
  ver(7, r.ok && !r.id, 'editar el saldo de una cuenta bancaria', r.mensaje || r.invalido);
  await paso('saldo bancario editado (cuenta la diferencia)', { bancos: 100000, saldoFin: 100000 }, 16);

  // editar sin cambiar nada no altera importes
  r = await editar(p, 'fin-egresos', 'form-egr', S.ids.egr1, {});
  ver(7, r.ok, 'guardar un egreso sin cambios', r.mensaje || r.invalido);
  const e1 = await enBase(`data/erp/egresos/${S.ids.egr1}`);
  ver(7, Math.abs(e1.importe - 121000) < 0.01 && Math.abs(e1.impuestos - 21000) < 0.01, 'abrir y guardar un egreso no altera su total ni sus impuestos', [e1.importe, e1.impuestos]);
  await paso('guardar sin cambios', { egr: 0, consolidado: 0, egr_real: 0 });

  // cancelar una edición no guarda nada
  await p.evaluate((id) => { const fila = window.dash.data('proveedores').data.find((x) => x.id === id); window.ERP.editar('proveedores', fila); const f = document.getElementById('form-prv'); f.elements.telefono.value = '000'; f.querySelector('.gs-btn-cancel').click(); }, id);
  await p.waitForTimeout(300);
  ver(7, (await p.evaluate(() => { const f = document.getElementById('form-prv'); return f.querySelector('input[name="_rid"]').value + f.elements.razon_social.value; })) === '' && (await enBase(`data/erp/proveedores/${id}`)).telefono === '221 555 0202', 'cancelar la edición limpia el formulario y no guarda');

  await espera(1500);
  const hist = (await enBase('data/erp/historial')) || [];
  const aud = (await enBase('auditoria')) || [];
  ver(23, hist.some((x) => x.registro === id && x.accion === 'Modificación' && /telefono: .* → 221 555 0202/.test(x.detalle) && x.usuario === S.uid), 'historial: la modificación dice qué dato cambió, de qué valor a cuál, y quién');
  ver(23, aud.some((x) => x.registro === id && x.accion === 'Modificación' && (x.campos || []).includes('telefono')), 'auditoría del servidor: modificación con los campos cambiados', aud.filter((x) => x.registro === id).map((x) => x.accion));
  ver(23, hist.some((x) => x.registro === S.ids.egr2 && /importe: 50000 → 60000/.test(x.detalle)), 'historial: el cambio de importe queda con el valor anterior y el nuevo');
}

/* ============ 8 · eliminación autorizada: los comprobantes se anulan; lo demás se borra con confirmación y se puede recuperar ============ */
async function eliminacion(h) {
  const { S, ver, abrir, enBase, espera } = h; const p = S.p; const { medidor, estado } = util(h);
  console.log('8 · bajas y anulaciones');
  const paso = medidor(8); await paso('', {});
  // baja de un trámite (no es comprobante): pide confirmación
  await abrir(p, 'adm-soc'); await p.waitForTimeout(300);
  const fila = p.locator('[data-subpanel="adm-soc"] tr:has-text("Trámite de prueba")');
  const antes = await enBase(`data/erp/tramites/${S.ids.tramites}`);
  await fila.locator('button[title="Borrar"]').click(); await p.waitForTimeout(200);
  ver(8, (await enBase(`data/erp/tramites/${S.ids.tramites}`)) !== null && /¿Borrar\?/.test(await fila.locator('button[title="Borrar"]').textContent()), 'el primer clic en Borrar no borra: pide confirmación');
  await fila.locator('button[title="Borrar"]').click(); await p.waitForTimeout(900);
  ver(8, (await enBase(`data/erp/tramites/${S.ids.tramites}`)) === null, 'con la confirmación, el trámite se da de baja');
  await espera(1500);
  let hist = (await enBase('data/erp/historial')) || [];
  let aud = (await enBase('auditoria')) || [];
  ver(23, hist.some((x) => x.registro === S.ids.tramites && x.accion === 'Baja' && x.usuario === S.uid), 'historial: la baja queda con la persona');
  const baja = aud.find((x) => x.registro === S.ids.tramites && x.accion === 'Baja');
  ver(23, baja && /Trámite de prueba/.test(baja.anterior || ''), 'auditoría del servidor: la baja guarda el registro completo');
  // recuperar la baja desde Historial
  await abrir(p, 'adm-hist'); await p.waitForTimeout(1200);
  await p.locator(`#adm-hist tr:has-text("tramites/${S.ids.tramites}"):has-text("Baja") button:has-text("Recuperar")`).first().click(); await p.waitForTimeout(1200);
  const vuelto = await enBase(`data/erp/tramites/${S.ids.tramites}`);
  ver(8, vuelto && vuelto.titulo === antes.titulo && vuelto.vence === antes.vence && vuelto.creado === antes.creado, 'una baja se puede recuperar tal como estaba', vuelto && vuelto.titulo);

  // comprobantes: se anulan con motivo y quedan guardados
  await abrir(p, 'fin-egresos'); await p.waitForTimeout(400);
  const eg = p.locator('[data-subpanel="fin-egresos"] tbody[data-path="data/erp/egresos"] tr:has-text("Mantenimiento de prueba")').first();
  ver(8, (await eg.locator('button[title^="Anular"]').count()) === 1, 'un egreso ofrece Anular', await eg.count());
  await eg.locator('button[title^="Anular"]').click(); await p.waitForTimeout(900);
  const an = await enBase(`data/erp/egresos/${S.ids.egr3}`);
  ver(8, an && an.estado === 'Anulado' && an.motivo_anulacion === 'Motivo de la prueba integral' && an.anulado_por === S.uid && /^\d{4}-/.test(an.anulado_el || ''), 'el egreso anulado queda guardado con motivo, persona y fecha', an && [an.estado, an.motivo_anulacion]);
  ver(8, Math.abs(an.importe - 30000) < 0.01, 'y conserva su importe (no se borra ni se pone en cero)');
  await paso('egreso anulado: sale del flujo y del consolidado', { egr_real: -30000, consolidado: -30000, consolidadoN: -1 });
  await abrir(p, 'fin-egresos'); await p.waitForTimeout(300);
  ver(8, (await p.locator('[data-subpanel="fin-egresos"] tbody[data-path="data/erp/egresos"] tr:has-text("Mantenimiento de prueba") button[title^="Anular"]').count()) === 0, 'un egreso anulado no ofrece anularlo otra vez');
  await estado('cheques_reg', S.ids.chq1, 'Anulado', { motivo_anulacion: 'prueba' });
  await paso('cheque emitido anulado: deja de comprometer fondos', { emitidos: -70000, egr_proy: -70000, neta: 70000 }, 13);
  await estado('facturas', S.ids.fac5, 'Anulada', { motivo_anulacion: 'prueba' });
  await paso('factura emitida anulada: deja de contarse como cobro pendiente', { cobrar: -100000, ing_proy: -100000 });
  ver(8, (await enBase(`data/erp/facturas/${S.ids.fac5}`)).estado === 'Anulada' && (await enBase(`data/erp/cheques/${S.ids.chq1}`)).estado === 'Anulado', 'la factura y el cheque anulados siguen en la base');
  await espera(1200);
  aud = (await enBase('auditoria')) || [];
  ver(23, aud.some((x) => x.registro === S.ids.egr3 && x.accion === 'Modificación' && (x.campos || []).includes('estado') && (x.campos || []).includes('motivo_anulacion')), 'auditoría del servidor: la anulación queda como modificación del estado con su motivo');
}

/* ============ 9 · validación de campos (en la pantalla y en el servidor) ============ */
async function validacion(h) {
  const { S, ver, cargar, enBase, token } = h; const p = S.p; const { escribir, borrar } = util(h);
  console.log('9 · validación');
  const hoy = S.hoy, mas = S.mas;
  const cuenta = async () => Object.fromEntries(await Promise.all(['egresos', 'cheques', 'prestamos', 'proveedores', 'facturas', 'lineas_credito'].map(async (c) => [c, ((await enBase(`data/erp/${c}`)) || []).length])));
  const n0 = await cuenta();
  let r = await cargar(p, 'adm-prov', 'form-prv', { telefono: '221 000 0000' });
  ver(9, !r.ok && (r.invalido || []).includes('razon_social'), 'proveedor sin razón social: el formulario no lo deja guardar', r.invalido || r.mensaje);
  r = await cargar(p, 'fin-egresos', 'form-egr', { fecha: hoy, concepto: 'Sin importe', categoria: 'Servicios', medio: 'Efectivo', estacion: 'Shell', estado: 'Pendiente' });
  ver(9, !r.ok, 'egreso sin importe: no se guarda', r.mensaje || r.invalido);
  r = await cargar(p, 'fin-egresos', 'form-egr', { fecha: hoy, concepto: 'Importe negativo', categoria: 'Servicios', medio: 'Efectivo', estacion: 'Shell', estado: 'Pendiente', neto: -500 });
  ver(9, !r.ok, 'egreso con importe negativo: no se guarda', r.mensaje || r.invalido);
  r = await cargar(p, 'adm-fac', 'form-fac', { tipo: 'Recibida', comprobante: 'Factura A', numero: '0009-00000001', fecha: hoy, vence: mas(5), categoria: 'Servicios', estacion: 'Shell', neto: 1000 });
  ver(9, !r.ok, 'factura sin proveedor: no se guarda', r.mensaje || r.invalido);
  const chq = { direccion: 'Emitido', estado: 'Emitido', empresa: 'Shell (DSB)', banco: BANCO, cuenta: 'CC 100/1', tipo: 'E-Cheq', beneficiario: PROV, importe: 1000, fecha_emision: hoy, fecha_pago: mas(5) };
  r = await cargar(p, 'fin-chcal', 'form-cheque', chq);
  ver(9, !r.ok && (r.invalido || []).includes('numero'), 'cheque emitido sin número: no se guarda', r.invalido || r.mensaje);
  r = await cargar(p, 'fin-chcal', 'form-cheque', { ...chq, numero: '5999', fecha_pago: mas(-3) });
  ver(9, !r.ok && /anterior a la de emisión/.test(r.mensaje || ''), 'cheque con fecha de pago anterior a la emisión: avisa el motivo', r.mensaje || r.invalido);
  r = await cargar(p, 'fin-chcal', 'form-cheque', { ...chq, numero: '5999', fecha_pago: mas(400) });
  ver(9, !r.ok && /360 días/.test(r.mensaje || ''), 'cheque a más de 360 días: avisa el motivo', r.mensaje || r.invalido);
  r = await cargar(p, 'fin-chcal', 'form-cheque', { direccion: 'Recibido', estado: 'Pendiente de cobro', empresa: 'Shell (DSB)', banco: BANCO, tipo: 'Físico', numero: '9999', beneficiario: CLI, cuit: '30-1234567', importe: 1000, fecha_emision: hoy, fecha_pago: mas(5) });
  ver(9, !r.ok && /CUIT/.test(r.mensaje || ''), 'cheque recibido con CUIT incompleto: avisa el motivo', r.mensaje || r.invalido);
  r = await cargar(p, 'teso-prest', 'form-pmo', { banco: BANCO, estacion: 'Shell', descripcion: 'Préstamo mal cargado', tipo: 'Amortizable', capital: 100000, moneda: 'ARS', sistema: 'Francés', cuotas_n: 6, tna: 50, frecuencia: 'Mensual', base: '30/360', desembolso: mas(10), primer_vencimiento: mas(-10) });
  ver(9, !r.ok, 'préstamo con primer vencimiento anterior al desembolso: no se guarda', r.mensaje || r.invalido);
  r = await cargar(p, 'teso-acu', 'form-lin', { banco: BANCO, autorizado: -5, utilizado: 0, tipo: 'ACC', estacion: 'Shell' });
  ver(9, !r.ok, 'línea de crédito con importe negativo: no se guarda', r.mensaje || r.invalido);
  const n1 = await cuenta();
  ver(9, JSON.stringify(n0) === JSON.stringify(n1), 'ningún intento rechazado dejó un registro a medias', [n0, n1]);

  // el servidor valida por su cuenta, aunque alguien saltee la pantalla
  const tk = await token(p);
  ver(9, (await escribir('data/erp/egresos/EGR-MAL-1', { concepto: 'Directo', importe: 0, estado: 'Pendiente', fecha: hoy }, tk)) === 403, 'servidor: rechaza un egreso con importe cero');
  ver(9, (await escribir('data/erp/egresos/EGR-MAL-2', { concepto: 'Directo', importe: 'cien', estado: 'Pendiente', fecha: hoy }, tk)) === 403, 'servidor: rechaza un importe que no es número');
  ver(9, (await escribir('data/erp/egresos/EGR-MAL-3', { concepto: 'Directo', importe: 100, estado: 'Pendiente', fecha: '14/12/2026' }, tk)) === 403, 'servidor: rechaza una fecha mal formada');
  ver(9, (await escribir('data/erp/facturas/FAC-MAL-1', { fecha: hoy, total: 100, tipo: 'Recibida' }, tk)) === 403, 'servidor: rechaza una factura sin proveedor o cliente');
  ver(9, (await escribir('data/erp/cheques/CHQ-MAL-1', { beneficiario: 'Alguien', importe: 100 }, tk)) === 403, 'servidor: rechaza un cheque sin fecha de pago');
  ver(9, (await escribir('data/erp/prestamos/PMO-MAL-1', { banco: BANCO, capital: 0 }, tk)) === 403, 'servidor: rechaza un préstamo sin capital');
  ver(9, (await escribir(`data/erp/egresos/${S.ids.egr1}?updateMask.fieldPaths=importe`, { importe: 'mucho' }, tk)) === 403, 'servidor: rechaza cambiar un importe por un texto');
  ver(9, (await escribir('data/erp/egresos/EGR-BIEN-1', { concepto: 'Directo', importe: 100, estado: 'Pendiente', fecha: hoy, estacion: 'Shell' }, tk)) === 200, 'servidor: acepta un egreso bien formado');
  ver(9, (await borrar('data/erp/egresos/EGR-BIEN-1', tk)) === 200, 'y Administrador puede borrarlo');
  ver(9, JSON.stringify(n0) === JSON.stringify(await cuenta()), 'después de los intentos por el servidor la base quedó igual');
  await p.waitForFunction(() => !(window.dash.data('egresos').data || []).some((r) => r.id === 'EGR-BIEN-1'), null, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(300);
}

/* ============ 10 · prevención de duplicados ============ */
async function duplicados(h) {
  const { S, ver, cargar, abrir, enBase } = h; const p = S.p; const { medidor, estado } = util(h);
  console.log('10 · duplicados');
  const hoy = S.hoy, mas = S.mas;
  const paso = medidor(10); await paso('', {});
  const control = async () => { await abrir(p, 'adm-config'); await p.waitForTimeout(500); return p.evaluate(() => [...document.querySelectorAll('[data-draw="ct_control"] summary')].map((s) => s.textContent)); };
  const tiene = (lista, re) => lista.some((t) => re.test(t));
  let c = await control();
  ver(10, tiene(c, /Cuentas corrientes que repiten una factura/), 'Control de datos avisa la cuenta corriente que repite una factura', c);
  // cargas que el sistema no puede impedir pero sí avisar
  const malCuit = cuit('3079999999').replace(/\d$/, (d) => String((Number(d) + 1) % 10));
  let r = await cargar(p, 'adm-prov', 'form-prv', { razon_social: 'PROVEEDOR INTEGRAL S.A.', cuit: malCuit, estacion: 'Shell' });
  const prov2 = r.id;
  r = await cargar(p, 'adm-fac', 'form-fac', { tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000101', tercero: PROV, fecha: hoy, vence: mas(5), categoria: 'Servicios', estacion: 'Shell', neto: 200000, iva: 42000 });
  const fac2 = r.id;
  r = await cargar(p, 'fin-egresos', 'form-egr', { fecha: mas(30), concepto: 'Pago con cheque cargado aparte', categoria: 'Servicios', beneficiario: PROV, medio: 'Cheque', estacion: 'Shell', estado: 'Pendiente', neto: 10000 });
  const egC = r.id;
  r = await cargar(p, 'fin-egresos', 'form-egr', { fecha: hoy, concepto: 'Gasto en efectivo cargado también en caja', categoria: 'Servicios', medio: 'Efectivo', estacion: 'Shell', estado: 'Pagado', neto: 20000 });
  const egE = r.id;
  ver(10, prov2 && fac2 && egC && egE, 'cargas repetidas a propósito', [prov2, fac2, egC, egE]);
  c = await control();
  ver(10, tiene(c, /Proveedores repetidos \(1\)/), 'avisa el proveedor repetido aunque esté escrito distinto', c);
  ver(10, tiene(c, /CUIT inválido \(1\)/), 'avisa el CUIT con dígito verificador equivocado', c);
  ver(10, tiene(c, /Facturas repetidas \(1\)/), 'avisa la factura cargada dos veces', c);
  ver(10, tiene(c, /Egresos pagados con cheque que coinciden con un cheque emitido \(1\)/), 'avisa el egreso con cheque que coincide con un cheque cargado aparte', c);
  ver(10, tiene(c, /Egresos en efectivo que coinciden con un movimiento de caja \(1\)/), 'avisa el egreso en efectivo que coincide con un movimiento de caja', c);
  // al anular las cargas repetidas, los avisos se van y los importes vuelven
  await estado('facturas', fac2, 'Anulada', { motivo_anulacion: 'repetida' });
  await estado('egresos', egC, 'Anulado', { motivo_anulacion: 'repetido' });
  await estado('egresos', egE, 'Anulado', { motivo_anulacion: 'repetido' });
  await p.evaluate(async (id) => { const db = await window.claude.use('db'); await db.doc(`data/erp/proveedores/${id}`).delete(); }, prov2); await p.waitForTimeout(500);
  c = await control();
  ver(10, !tiene(c, /Proveedores repetidos|CUIT inválido|Facturas repetidas|Egresos pagados con cheque|Egresos en efectivo/), 'corregidas las cargas, los avisos desaparecen', c);
  await paso('cargas repetidas y luego anuladas: los totales vuelven a donde estaban', { egr: 0, consolidado: 0, pagar: 0, neta: 0 });

  // clientes desde Excel: no repite los que ya están ni los que vienen dos veces en la planilla
  const ExcelJS = require(path.join(__dirname, '..', 'functions', 'node_modules', 'exceljs'));
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('Clientes');
  ws.addRows([['Razón social', 'CUIT', 'Teléfono', 'Email'], ['Cliente Nuevo Uno', cuit('3070000011'), '221 555 1001', 'uno@prueba.example'], ['Cliente Nuevo Dos', '', '', ''], ['CLIENTE INTEGRAL S.R.L.', '', '221 555 0303', ''], ['Uno Cliente Nuevo', '', '', '']]);
  const xlsx = Buffer.from(await wb.xlsx.writeBuffer());
  const subir = async () => {
    await abrir(p, 'adm-config'); await p.waitForTimeout(300);
    await p.evaluate(() => { const m = document.querySelector('#ter-msg'); m.hidden = true; m.textContent = ''; });
    await p.selectOption('#ter-form select[name=coleccion]', 'clientes'); await p.selectOption('#ter-form select[name=estacion]', 'Shell');
    await p.setInputFiles('#ter-form input[type=file]', { name: 'clientes de prueba.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: xlsx });
    await p.click('#ter-form button[type=submit]');
    await p.waitForFunction(() => { const m = document.querySelector('#ter-msg'); return m && !m.hidden && /ok|err/.test(m.className); }, null, { timeout: 30000 });
    return p.textContent('#ter-msg');
  };
  const nCli = (await enBase('data/erp/clientes')).length;
  let m = await subir();
  let cli = await enBase('data/erp/clientes');
  ver(10, /2 clientes nuevos/.test(m) && cli.length === nCli + 2, 'Excel: carga los dos nombres nuevos (el que viene dos veces, al derecho y al revés, una sola vez)', m);
  const ya = cli.find((x) => x.id === S.ids.clientes);
  ver(10, /completaron datos de contacto en 1/.test(m) && ya.telefono === '221 555 0303' && ya.email === 'cliente@prueba.example' && ya.razon_social === CLI, 'Excel: al cliente que ya estaba le completa el teléfono vacío y no le pisa nada', [m, ya.telefono, ya.email]);
  m = await subir();
  cli = await enBase('data/erp/clientes');
  ver(10, /0 clientes nuevos/.test(m) && cli.length === nCli + 2, 'Excel: subir la misma planilla otra vez no agrega ni cambia nada', m);
}

/* ============ 19 y 20 · reportes y exportaciones ============ */
async function reportes(h) {
  const { S, ver, cerca, abrir, enBase } = h; const p = S.p; const { bajar, estado } = util(h);
  console.log('19-20 · reportes y exportaciones');
  await p.evaluate(({ a, b }) => window.dash.setParams({ emp: 'grupo', fecha_desde: a, fecha_hasta: b }), { a: S.mas(-400), b: S.mas(400) }); await p.waitForTimeout(300);
  const rep = (emp) => p.evaluate((emp) => {
    window.dash.setParams({ emp });
    const D = (id) => { const d = window.dash.data(id); return Array.isArray(d.data) ? d.data : []; };
    const s = (a, f) => a.reduce((t, r) => t + (Number(f(r)) || 0), 0);
    const eg = D('egresos_todos').filter((r) => window.ERP.enUnidad(r)), cat = D('egresos_resumen'), mes = D('egresos_mes'), prov = D('egresos_prov'), pos = D('posicion')[0] || {}, fl = D('flujo'), ct = D('ctas_resumen');
    return {
      total: s(eg, (r) => r.importe), pagado: s(eg.filter((r) => r.estado === 'Pagado'), (r) => r.importe),
      cat: s(cat, (r) => r.total), catPagado: s(cat, (r) => r.pagado), catPartes: cat.every((r) => Math.abs(r.pagado + r.pendiente - r.total) < 0.01), catPct: s(cat, (r) => r.participacion),
      mes: s(mes, (r) => r.total), prov: s(prov, (r) => r.total), provN: s(prov, (r) => r.n), conBenef: eg.filter((r) => r.beneficiario).length,
      neta: pos.disponibilidad_neta, netaCalc: pos.efectivo + pos.bancos + pos.cheques_cartera + pos.cobros_pendientes - pos.cheques_emitidos - pos.pagos_pendientes,
      cadena: fl.every((r, i) => Math.abs(r.saldo_final - (r.saldo_inicial + r.ing_proy + r.ing_real - r.egr_proy - r.egr_real)) < 0.02 && (!i || Math.abs(r.saldo_inicial - fl[i - 1].saldo_final) < 0.02)), meses: fl.length,
      cobrar: (ct.find((x) => x.tipo === 'Cobrar') || {}).pendiente, pagar: (ct.find((x) => x.tipo === 'Pagar') || {}).pendiente,
    };
  }, emp);
  const g = await rep('grupo');
  ver(19, cerca(g.cat, g.total) && cerca(g.catPagado, g.pagado) && g.catPartes, 'egresos por concepto: suma lo mismo que el detalle, y pagado + pendiente = total', [g.cat, g.total]);
  ver(19, Math.abs(g.catPct - 1) < 0.0001, 'las participaciones por concepto suman 100 %', g.catPct);
  ver(19, cerca(g.mes, g.total), 'egresos por mes: suma lo mismo que el detalle', [g.mes, g.total]);
  ver(19, g.provN === g.conBenef && g.prov <= g.total + 0.01, 'egresos por proveedor: cada egreso figura una sola vez', [g.provN, g.conBenef]);
  ver(19, cerca(g.neta, g.netaCalc), 'posición: disponibilidad neta = efectivo + bancos + cartera + por cobrar − cheques emitidos − por pagar', [g.neta, g.netaCalc]);
  ver(19, g.cadena && g.meses >= 12, 'flujo de fondos: cada mes cierra (saldo inicial + ingresos − egresos = saldo final) y abre con el cierre del anterior', g.meses);
  const u = {}; for (const e of ['shell', 'ypf', 'alvemem']) u[e] = await rep(e);
  ver(19, cerca(u.shell.total + u.ypf.total + u.alvemem.total, g.total), 'egresos por concepto: las tres empresas suman el grupo');
  ver(5, cerca(g.cobrar, 80000) && cerca(u.shell.cobrar, 80000) && cerca(u.ypf.cobrar, 0), 'cuentas por cobrar: el resumen respeta la empresa elegida', [g.cobrar, u.shell.cobrar, u.ypf.cobrar]);
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' }));
  ver(19, cerca(g.pagar, 242000), 'cuentas por pagar: el resumen suma las cuentas vigentes', g.pagar);
  await estado('cuentas', S.ids.ctaRepite, 'Anulado', { motivo_anulacion: 'repite la factura' });
  ver(19, cerca((await rep('grupo')).pagar, 0), 'una cuenta anulada deja de sumar en el resumen de cuentas por pagar', (await rep('grupo')).pagar);

  // exportación a Excel (CSV) de la tabla de egresos
  await abrir(p, 'fin-egresos'); await p.waitForTimeout(400);
  const exportar = async () => {
    const d = await bajar(p, () => p.locator('[data-subpanel="fin-egresos"] .gs-export').first().click());
    const texto = d.datos.toString('utf8');
    const lineas = texto.replace(/^﻿/, '').split('\r\n').filter(Boolean).map((l) => l.slice(1, -1).split('";"').map((c) => c.replace(/""/g, '"')));
    const ult = await p.evaluate(() => ({ n: window.ERP.ultimaExport.rows.length, ds: window.ERP.ultimaExport.ds, ths: window.ERP.ultimaExport.ths, total: window.ERP.ultimaExport.rows.reduce((t, r) => t + (Number(r.importe) || 0), 0) }));
    const iImp = lineas[0].findIndex((t) => /^(importe|total)/i.test(t));
    const suma = lineas.slice(1).reduce((t, l) => t + (Number(String(l[iImp]).replace(',', '.')) || 0), 0);
    return { d, texto, lineas, ult, suma };
  };
  let x = await exportar();
  ver(20, /\.csv$/.test(x.d.nombre) && x.texto.charCodeAt(0) === 0xFEFF, 'Excel: baja un .csv que Excel abre con acentos', x.d.nombre);
  ver(20, x.lineas.length - 1 === x.ult.n && x.ult.n > 0, 'Excel: una fila por cada registro de la tabla', [x.lineas.length - 1, x.ult.n]);
  ver(20, JSON.stringify(x.lineas[0]) === JSON.stringify(x.ult.ths), 'Excel: los títulos son los de la tabla', x.lineas[0]);
  ver(20, cerca(x.suma, x.ult.total) && x.suma > 0, 'Excel: los importes exportados suman lo mismo que la tabla', [x.suma, x.ult.total]);
  const dsExp = x.ult.ds;
  const enTabla = async (emp) => p.evaluate(({ emp, ds }) => { window.dash.setParams({ emp }); return (window.dash.data(ds).data || []).filter((r) => window.ERP.enUnidad(r)).length; }, { emp, ds: dsExp });
  const nYpf = await enTabla('ypf'); await p.waitForTimeout(300);
  x = await exportar();
  ver(20, x.lineas.length - 1 === x.ult.n && x.ult.n <= nYpf && x.lineas.slice(1).every((l) => l.join(' ').includes('YPF') || !x.lineas[0].some((t) => /estaci|unidad|empresa/i.test(t))), 'Excel: con una empresa elegida exporta solo sus registros', [x.lineas.length - 1, nYpf]);
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' })); await p.waitForTimeout(300);
  const pdf = await bajar(p, () => p.locator('[data-subpanel="fin-egresos"] .gs-export-pdf').first().click());
  ver(20, /\.pdf$/.test(pdf.nombre) && pdf.datos.slice(0, 5).toString() === '%PDF-' && pdf.datos.length > 800, 'PDF: baja un PDF válido de la misma tabla', [pdf.nombre, pdf.datos.length]);
  // estado de cuenta del proveedor
  await p.evaluate((id) => window.ERP.abrirTercero('proveedores', id), S.ids.proveedores); await p.waitForTimeout(700);
  const btn = p.locator('button:has-text("Estado de cuenta (PDF)")').first();
  if (await btn.count()) {
    const ec = await bajar(p, () => btn.click());
    ver(20, ec.datos.slice(0, 5).toString() === '%PDF-' && ec.datos.length > 800, 'estado de cuenta del proveedor en PDF', [ec.nombre, ec.datos.length]);
  } else ver(20, false, 'la ficha del proveedor ofrece el estado de cuenta en PDF');
  await p.keyboard.press('Escape');
  await p.evaluate(() => window.dash.setParams({ fecha_desde: null, fecha_hasta: null })); await p.waitForTimeout(200);
}

/* ============ 21 · documentación adjunta ============ */
async function documentacion(h) {
  const { S, ver, abrir, enBase, token } = h; const p = S.p; const { editar, medidor } = util(h);
  console.log('21 · adjuntos');
  const paso = medidor(21); await paso('', {});
  const cubo = await p.evaluate(() => window.__sg.st.app.options.storageBucket);
  const ST = (ruta) => `http://127.0.0.1:9199/v0/b/${cubo}/o/${encodeURIComponent(ruta)}?alt=media`;
  const contenido = Buffer.from('%PDF-1.4\n% comprobante de prueba, sin datos reales\n');
  await abrir(p, 'fin-egresos');
  await p.evaluate((id) => { const fila = window.dash.data('egresos').data.find((r) => r.id === id); window.ERP.editar('egresos', fila); }, S.ids.egr1); await p.waitForTimeout(200);
  await p.setInputFiles('#form-egr input[name="_adjunto"]', { name: 'Comprobante de prueba.pdf', mimeType: 'application/pdf', buffer: contenido });
  const r = await h.cargar(p, 'fin-egresos', 'form-egr', {}, { editar: true });
  ver(21, r.ok && /^Guardado\.$/.test((r.mensaje || '').trim()), 'adjuntar un comprobante a un egreso', r.mensaje || r.invalido);
  let e = await enBase(`data/erp/egresos/${S.ids.egr1}`);
  const adj = (e.adjuntos || [])[0] || {};
  ver(21, (e.adjuntos || []).length === 1 && adj.nombre === 'Comprobante de prueba.pdf' && /^\/adjunto\/adjuntos%2F/.test(adj.url || ''), 'el egreso guarda el nombre y la ubicación del adjunto', e.adjuntos);
  const ruta = decodeURIComponent(String(adj.url || '').slice('/adjunto/'.length));
  ver(21, ruta.startsWith(`adjuntos/${S.uid}/`), 'el archivo queda en la carpeta de quien lo subió', ruta);
  const sin = await fetch(ST(ruta));
  ver(21, [401, 403].includes(sin.status), 'sin sesión, el archivo no se puede abrir', sin.status);
  const con = await fetch(ST(ruta), { headers: { Authorization: `Firebase ${await token(p)}` } });
  const bytes = Buffer.from(await con.arrayBuffer());
  ver(21, con.status === 200 && bytes.equals(contenido), 'con sesión se abre y es el mismo archivo', [con.status, bytes.length]);
  await paso('adjuntar un comprobante no cambia importes', { egr: 0, consolidado: 0, egr_real: 0 });
  // se abre desde la tabla con la sesión de la persona
  await abrir(p, 'fin-egresos'); await p.waitForTimeout(400);
  const enlace = p.locator('[data-subpanel="fin-egresos"] a.gs-adj:has-text("Comprobante de prueba.pdf")').first();
  ver(21, (await enlace.count()) === 1, 'la tabla muestra el adjunto');
  const [emergente] = await Promise.all([p.waitForEvent('popup', { timeout: 8000 }).catch(() => null), enlace.click()]);
  ver(21, !!emergente, 'al tocarlo se abre en otra pestaña');
  if (emergente) await emergente.close().catch(() => {});
  // quitar el adjunto: pide confirmación y borra el archivo
  const quitar = p.locator('[data-subpanel="fin-egresos"] .gs-adj-w:has-text("Comprobante de prueba.pdf") .gs-adj-x').first();
  await quitar.click(); await p.waitForTimeout(200);
  ver(21, ((await enBase(`data/erp/egresos/${S.ids.egr1}`)).adjuntos || []).length === 1, 'quitar el adjunto pide confirmación');
  await quitar.click(); await p.waitForTimeout(1200);
  e = await enBase(`data/erp/egresos/${S.ids.egr1}`);
  ver(21, (e.adjuntos || []).length === 0, 'con la confirmación, el adjunto se quita del registro', e.adjuntos);
  const ya = await fetch(ST(ruta), { headers: { Authorization: `Firebase ${await token(p)}` } });
  ver(21, ya.status === 404, 'y el archivo se borra del depósito', ya.status);
  S.ST = ST;
}

/* ============ 22 · Google Drive: índice de solo lectura ============ */
async function drive(h) {
  const { S, ver, abrir, enBase, token } = h; const p = S.p; const { escribir } = util(h);
  console.log('22 · Google Drive');
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' }));
  await abrir(p, 'docs-drive');
  await p.waitForFunction(() => document.querySelectorAll('#docs-drive [data-draw="tb_drive"] tr[data-key]').length > 0, null, { timeout: 15000 }).catch(() => {});
  const filas = await p.evaluate(() => [...document.querySelectorAll('#docs-drive [data-draw="tb_drive"] tr[data-key]')].map((tr) => { const a = tr.querySelector('a'); return { nombre: a.textContent, href: a.href, target: a.target, rel: a.rel }; }));
  ver(22, filas.length === 3, 'muestra los tres archivos del índice (que viene partido en dos documentos)', filas.length);
  ver(22, filas.every((f) => /^https:\/\/drive\.google\.com\//.test(f.href) && f.target === '_blank' && /noopener/.test(f.rel)), 'cada archivo abre en Google Drive, en otra pestaña');
  const pedidos = await p.evaluate(() => window.__sg.aDemanda().pedidos);
  ver(22, pedidos.some((x) => /drive/.test(x)), 'el índice de Drive se pide recién al abrir Documentación', pedidos);
  await p.fill('#drive-q', 'extracto'); await p.waitForTimeout(300);
  const n = await p.evaluate(() => [...document.querySelectorAll('#docs-drive [data-draw="tb_drive"] tr[data-key]')].map((tr) => tr.querySelector('a').textContent));
  ver(22, n.length === 1 && /Extracto bancario/.test(n[0]), 'el buscador filtra por nombre', n);
  await p.fill('#drive-q', ''); await p.waitForTimeout(200);
  // nadie puede escribir el índice desde la página, ni siquiera Administrador
  const tk = await token(p);
  ver(22, (await escribir('datasets/drive_archivos', { rows: 'x' }, tk)) === 403 && (await escribir('datasets/drive_nuevo', { rows: 'x' }, tk)) === 403, 'la página no puede modificar el índice de Drive (ni con sesión de Administrador)');
  const idx = await enBase('datasets/drive_archivos');
  ver(22, idx && Array.isArray(idx.rows) && idx.rows.length === 2, 'el índice quedó intacto', idx && idx.rows && idx.rows.length);
  // el servidor solo pide permisos de lectura y solo usa operaciones de lectura
  const raiz = path.join(__dirname, '..', 'functions');
  const fuente = [path.join(raiz, 'index.js'), ...fs.readdirSync(path.join(raiz, 'lib')).map((f) => path.join(raiz, 'lib', f))].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const alcances = [...new Set((fuente.match(/googleapis\.com\/auth\/[a-z._]+/g) || []))];
  ver(22, alcances.some((a) => /drive\.readonly$/.test(a)) && alcances.filter((a) => /drive|spreadsheets/.test(a)).every((a) => /\.readonly$/.test(a)), 'el servidor pide a Google solo permisos de lectura', alcances);
  const usos = [...new Set((fuente.match(/\bdrive\.(files|permissions|drives|revisions|comments)\.[a-zA-Z]+/g) || []))];
  ver(22, usos.length > 0 && usos.every((u) => /^drive\.files\.(get|list|export)$/.test(u)), 'y solo usa operaciones de lectura de Drive (ver, listar, exportar)', usos);
  await abrir(p, 'adm-config'); await p.waitForTimeout(300);
  ver(22, (await p.locator('#drive-sync').count()) === 1 && (await p.textContent('#drive-estado')).length > 10, 'Configuración muestra el estado de la sincronización');
}

/* ============ 3 · permisos por perfil (usuarios creados desde la pantalla) ============ */
async function permisos(h) {
  const { S, ver, abrir, enBase, token, pedir, sesion, entrar, adentro, cargar } = h; const p = S.p; const { escribir, borrar } = util(h);
  console.log('3 · permisos por perfil');
  const hoy = S.hoy;
  const crear = async (usuario, nombre, perfil) => {
    await abrir(p, 'adm-config'); await p.waitForTimeout(200);
    await p.evaluate(() => { document.querySelector('#us-clave-box').hidden = true; const m = document.querySelector('#us-nuevo-msg'); m.hidden = true; m.textContent = ''; });
    await p.fill('#us-nuevo input[name=usuario]', usuario); await p.fill('#us-nuevo input[name=nombre]', nombre); await p.selectOption('#us-nuevo select[name=perfil]', perfil);
    await p.click('#us-nuevo button[type=submit]');
    await p.waitForFunction(() => { const m = document.querySelector('#us-nuevo-msg'); return m && !m.hidden && m.textContent; }, null, { timeout: 20000 });
    const msg = await p.textContent('#us-nuevo-msg');
    const clave = (await p.isVisible('#us-clave-box')) ? await p.textContent('#us-clave') : '';
    if (await p.isVisible('#us-clave-ok')) await p.click('#us-clave-ok');
    return { msg, clave };
  };
  const U = {};
  for (const [usuario, nombre, perfil] of [['integral.gerencia', 'Gerencia Integral', 'gerencia'], ['integral.consulta', 'Consulta Integral', 'consulta'], ['integral.tesoreria', 'Tesoreria Integral', 'tesoreria']]) {
    const r = await crear(usuario, nombre, perfil);
    ver(3, /creado/.test(r.msg) && r.clave.length >= 10, `Administrador crea a ${perfil} con una contraseña provisoria`, r.msg);
    U[perfil] = { usuario, provisoria: r.clave, clave: `Segura2026xyz${Object.keys(U).length + 1}` };
  }
  const rep = await crear('integral.consulta', 'Otra Persona', 'consulta');
  ver(10, !/creado/.test(rep.msg) && !rep.clave, 'no deja crear dos usuarios con el mismo nombre de usuario', rep.msg);
  ver(3, (await p.evaluate(() => document.querySelectorAll('#us-filas tr').length)) === 4, 'la lista muestra a las cuatro personas');
  // cada persona entra con la provisoria, la cambia y queda con su perfil
  const abrirComo = async (perfil) => {
    const q = await sesion(); const u = U[perfil];
    await entrar(q, u.usuario, u.provisoria); await q.waitForSelector('#ac-clave:not([hidden])', { timeout: 20000 });
    await q.waitForTimeout(500); // la pantalla de cambio termina de abrirse
    for (let i = 0; i < 3; i++) { await q.fill('#c-actual', u.provisoria); await q.fill('#c-nueva', u.clave); await q.fill('#c-otra', u.clave); if ((await q.inputValue('#c-actual')) === u.provisoria) break; await q.waitForTimeout(300); }
    await q.click('#c-btn');
    await q.waitForSelector('#erp:not([hidden]), #c-error:not([hidden])', { timeout: 30000 });
    if (await q.isVisible('#c-error')) throw new Error(`${perfil}: no pudo cambiar la contraseña provisoria: ${await q.textContent('#c-error')}`);
    await adentro(q);
    return q;
  };
  const mira = (q) => q.evaluate(() => ({
    formularios: [...document.querySelectorAll('form.gs-form[data-ds]')].filter((f) => !f.hidden && !f.closest('[data-sin-permiso]') && getComputedStyle(f).display !== 'none').length,
    menu: [...document.querySelectorAll('.gs-navgrp')].filter((g) => !g.closest('[data-sin-permiso]')).map((g) => g.querySelector('.sp-tab').dataset.tab),
    formulariosTotales: document.querySelectorAll('form.gs-form[data-ds]').length,
    usuarios: !!document.querySelector('#us-nuevo') && !document.querySelector('#us-nuevo').hidden, perfil: window.ERP.perfil,
  }));
  const llamar = (q, nombre, datos) => q.evaluate(async ({ nombre, datos }) => { try { await window.__sg.llamar(nombre)(datos); return 'ok'; } catch (e) { return e.code || e.message; } }, { nombre, datos });

  /* Consulta: ve todo, no carga nada */
  let q = await abrirComo('consulta'); let tk = await token(q); let m = await mira(q);
  ver(3, m.perfil === 'Consulta' && m.formularios === 0, 'Consulta: no ve ningún formulario de carga', [m.perfil, m.formularios]);
  ver(3, m.menu.length === 11 && !m.usuarios, 'Consulta: ve los once módulos y no administra usuarios', m.menu.length);
  ver(3, (await pedir('data/erp/egresos', tk)) === 200 && (await pedir('data/erp/legajos', tk)) === 200, 'Consulta: el servidor le deja leer todas las áreas');
  ver(3, (await escribir('data/erp/egresos/EGR-CONS-1', { concepto: 'x', importe: 100, estado: 'Pendiente', fecha: hoy }, tk)) === 403, 'Consulta: el servidor rechaza una carga');
  ver(3, (await escribir(`data/erp/egresos/${S.ids.egr1}?updateMask.fieldPaths=concepto`, { concepto: 'cambiado' }, tk)) === 403, 'Consulta: el servidor rechaza una modificación');
  ver(8, (await borrar(`data/erp/tramites/${S.ids.tramites}`, tk)) === 403, 'Consulta: el servidor rechaza una baja');
  ver(3, (await pedir('accesos', tk)) === 403 && (await pedir('usuarios', tk)) !== 200 || (await pedir('accesos', tk)) === 403, 'Consulta: no lee el registro de accesos');
  ver(3, /permission-denied/.test(await llamar(q, 'crearUsuario', { usuario: 'intruso.uno', nombre: 'Intruso', perfil: 'admin' })), 'Consulta: no puede crear usuarios');
  ver(24, /permission-denied/.test(await llamar(q, 'bajarRespaldo', {})), 'Consulta: no puede bajar el respaldo');
  await abrir(q, 'fin-egresos'); await q.waitForTimeout(400);
  ver(3, (await q.locator('[data-subpanel="fin-egresos"] button[title="Editar"], [data-subpanel="fin-egresos"] button[title="Borrar"], [data-subpanel="fin-egresos"] button[title^="Anular"]').count()) === 0, 'Consulta: las tablas no le ofrecen editar, anular ni borrar');
  const stSubida = await fetch(`http://127.0.0.1:9199/v0/b/${await q.evaluate(() => window.__sg.st.app.options.storageBucket)}/o?name=${encodeURIComponent(`adjuntos/${await q.evaluate(() => window.ERP.uid)}/intento.pdf`)}`, { method: 'POST', headers: { Authorization: `Firebase ${tk}`, 'Content-Type': 'application/pdf' }, body: 'x' });
  ver(21, stSubida.status === 403, 'Consulta: el depósito rechaza que suba un adjunto', stSubida.status);
  await q.context().close();

  /* Tesorería: carga caja, bancos y pagos; no ve recursos humanos ni toca préstamos */
  q = await abrirComo('tesoreria'); tk = await token(q); m = await mira(q);
  ver(3, m.perfil === 'Tesorería' && !m.menu.includes('rrhh') && m.menu.includes('teso') && !m.usuarios, 'Tesorería: su menú no tiene Recursos Humanos ni usuarios', m.menu);
  ver(3, (await pedir('data/erp/caja', tk)) === 200 && (await pedir('data/erp/legajos', tk)) === 403 && (await pedir('data/erp/historial', tk)) === 403, 'Tesorería: el servidor le entrega caja y le niega legajos e historial');
  const c = await cargar(q, 'teso-caja', 'form-caja', { fecha: hoy, estacion: 'YPF', tipo: 'Ingreso', sentido: 'Entrada', importe: 1000, concepto: 'Ingreso cargado por Tesorería' });
  ver(3, c.ok && c.id, 'Tesorería: carga un movimiento de caja por su formulario', c.mensaje || c.invalido);
  const mov = c.id ? await enBase(`data/erp/caja/${c.id}`) : null;
  ver(23, mov && mov.creado_por === (await q.evaluate(() => window.ERP.uid)) && mov.creado_por !== S.uid, 'el movimiento queda a nombre de quien lo cargó');
  ver(3, (await escribir('data/erp/prestamos/PMO-TES-1', { banco: BANCO, capital: 1000 }, tk)) === 403 && (await escribir('data/erp/legajos/LEG-TES-1', { nombre: 'x' }, tk)) === 403, 'Tesorería: el servidor rechaza que cargue un préstamo o un legajo');
  ver(8, (await borrar(`data/erp/egresos/${S.ids.egr1}`, tk)) === 403, 'Tesorería: no puede borrar un comprobante (solo anularlo)');
  ver(8, (await escribir(`data/erp/caja/${c.id}?updateMask.fieldPaths=estado&updateMask.fieldPaths=motivo_anulacion`, { estado: 'Anulado', motivo_anulacion: 'prueba de permisos' }, tk)) === 200, 'Tesorería: sí puede anular un movimiento de su área');
  await abrir(q, 'fin-egresos'); await q.waitForTimeout(400);
  ver(8, (await q.locator('[data-subpanel="fin-egresos"] button[title="Borrar"]').count()) === 0 && (await q.locator('[data-subpanel="fin-egresos"] button[title^="Anular"]').count()) > 0, 'Tesorería: en los comprobantes ve Anular y no ve Borrar');
  await q.context().close();

  /* Gerencia: carga y da de baja; no administra usuarios ni borra comprobantes */
  q = await abrirComo('gerencia'); tk = await token(q); m = await mira(q);
  ver(3, m.perfil === 'Gerencia' && m.formularios > 20 && m.menu.length === 11 && !m.usuarios, 'Gerencia: ve todo y tiene los formularios de carga, sin administración de usuarios', [m.formularios, m.menu.length]);
  ver(3, (await escribir('data/erp/tramites/TRA-GER-1', { titulo: 'Trámite de Gerencia', estado: 'Iniciado' }, tk)) === 200, 'Gerencia: el servidor acepta su carga');
  ver(8, (await borrar('data/erp/tramites/TRA-GER-1', tk)) === 200, 'Gerencia: puede dar de baja un registro que no es comprobante');
  ver(8, (await borrar(`data/erp/egresos/${S.ids.egr1}`, tk)) === 403 && (await borrar(`data/erp/facturas/${S.ids.fac1}`, tk)) === 403, 'Gerencia: no puede borrar comprobantes (egresos, facturas): se anulan');
  ver(3, (await pedir('accesos', tk)) === 403 && (await pedir('auditoria', tk)) === 200, 'Gerencia: lee la auditoría y no el registro de accesos');
  ver(3, /permission-denied/.test(await llamar(q, 'crearUsuario', { usuario: 'intruso.dos', nombre: 'Intruso', perfil: 'admin' })) && /permission-denied/.test(await llamar(q, 'cambiarPerfil', { uid: await q.evaluate(() => window.ERP.uid), perfil: 'admin' })), 'Gerencia: no puede crear usuarios ni cambiarse el perfil');
  ver(3, (await escribir('data/erp/config/avisos', { x: 1 }, tk)) === 403 && (await escribir('datasets/planes_pago', { rows: 'x' }, tk)) === 403, 'Gerencia: no modifica la configuración ni las planillas');
  ver(23, (await escribir('data/erp/historial/HIS-GER-1', { usuario: S.uid, accion: 'Alta', registro: 'x' }, tk)) === 403, 'nadie puede anotar en el historial a nombre de otra persona');
  await q.context().close();

  /* cambio de perfil y desactivación */
  await abrir(p, 'adm-config'); await p.waitForTimeout(300);
  await p.locator('#us-filas tr:has-text("integral.tesoreria") select').selectOption('consulta'); await p.waitForTimeout(1500);
  q = await sesion(); await entrar(q, U.tesoreria.usuario, U.tesoreria.clave); await adentro(q); tk = await token(q);
  ver(3, (await q.evaluate(() => window.ERP.perfil)) === 'Consulta' && (await escribir('data/erp/caja/CAJ-TES-2', { importe: 1, estado: 'Registrado', fecha: hoy }, tk)) === 403, 'al cambiarle el perfil a Consulta, en el próximo ingreso ya no puede cargar');
  await q.context().close();
  await p.locator('#us-filas tr:has-text("integral.gerencia") button:has-text("Desactivar")').click(); await p.waitForTimeout(1500);
  q = await sesion(); await entrar(q, U.gerencia.usuario, U.gerencia.clave);
  await q.waitForSelector('#l-error:not([hidden])', { timeout: 15000 }).catch(() => {});
  ver(3, (await q.isVisible('#l-error')) && !(await q.isVisible('#erp')) && /desactivado/.test(await q.textContent('#l-error')), 'una persona desactivada no puede ingresar', await q.textContent('#l-error'));
  await q.context().close();
  ver(3, /permission-denied|failed-precondition|invalid-argument/.test(await p.evaluate(async (uid) => { try { await window.__sg.llamar('cambiarPerfil')({ uid, perfil: 'consulta' }); return 'ok'; } catch (e) { return e.code || e.message; } }, S.uid)), 'Administrador no puede quitarse a sí mismo el perfil');
  S.usuarios = U;
}

/* ============ 24 · respaldo, pérdida de datos y restauración ============ */
async function respaldos(h) {
  const { S, ver, cerca, abrir, enBase, foto, token, FS, dueño } = h; const p = S.p; const { bajar } = util(h);
  console.log('24 · respaldo y restauración');
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' }));
  const COLS = ['egresos', 'facturas', 'cheques', 'pagos_prov', 'ordenes_compra', 'cuentas', 'caja', 'cuentas_banco', 'prestamos', 'lineas_credito', 'planes_fin', 'plan_cuotas', 'proveedores', 'clientes', 'vencimientos', 'contratos', 'tramites', 'legajos', 'extractos', 'extracto_mov', 'conciliacion'];
  const conteo = async () => Object.fromEntries(await Promise.all(COLS.map(async (c) => [c, ((await enBase(`data/erp/${c}`)) || []).length])));
  const antes = await conteo(); const fotoAntes = await foto(p);
  const total = Object.values(antes).reduce((a, b) => a + b, 0);
  await abrir(p, 'adm-config'); await p.waitForTimeout(300);
  const esperarMsg = () => p.waitForFunction(() => { const m = document.querySelector('#resp-msg'); return m && !m.hidden && /ok|err/.test(m.className); }, null, { timeout: 60000 });
  await p.evaluate(() => { const m = document.querySelector('#resp-msg'); m.className = 'us-msg'; });
  await p.click('#resp-ahora'); await esperarMsg();
  let msg = await p.textContent('#resp-msg');
  const dicho = Number((msg.match(/(\d+) registros/) || [])[1]);
  ver(24, /Respaldo guardado/.test(msg) && dicho >= total, 'Configuración: «Hacer un respaldo ahora» guarda el respaldo en el servidor', msg);
  await p.waitForTimeout(600);
  ver(24, /Último respaldo: .*manual/.test(await p.textContent('#resp-estado')), 'el estado muestra la fecha del último respaldo', await p.textContent('#resp-estado'));
  const estadoSrv = await enBase('sistema/respaldo');
  ver(24, estadoSrv && estadoSrv.origen === 'manual' && !estadoSrv.error && /^respaldos\/json\//.test(estadoSrv.destino || ''), 'el servidor anota el respaldo y dónde quedó', estadoSrv && estadoSrv.destino);
  const cubo = await p.evaluate(() => window.__sg.st.app.options.storageBucket);
  const directo = await fetch(`http://127.0.0.1:9199/v0/b/${cubo}/o/${encodeURIComponent(estadoSrv.destino)}?alt=media`, { headers: { Authorization: `Firebase ${await token(p)}` } });
  ver(24, directo.status === 403, 'el archivo del respaldo no se puede leer desde la página, ni con sesión de Administrador', directo.status);
  await p.evaluate(() => { const m = document.querySelector('#resp-msg'); m.className = 'us-msg'; });
  const dl = await bajar(p, () => p.click('#resp-bajar'));
  const paquete = JSON.parse(dl.datos.toString('utf8'));
  ver(24, paquete.formato === 'salagroup-erp/1' && /respaldo manual/.test(paquete.origen || ''), 'Administrador baja el último respaldo', dl.nombre);
  ver(24, COLS.every((c) => (paquete.registros[c] || []).length === antes[c]), 'el respaldo trae todos los registros de cada colección', COLS.filter((c) => (paquete.registros[c] || []).length !== antes[c]).map((c) => [c, (paquete.registros[c] || []).length, antes[c]]));
  ver(24, (paquete.registros.historial || []).length > 50 && paquete.datasets.planes_pago && !Object.keys(paquete.datasets).some((k) => k.startsWith('drive_')), 'incluye el historial y las planillas, y no el índice de Drive (que se vuelve a sincronizar)', Object.keys(paquete.datasets));
  const e1 = paquete.registros.egresos.find((x) => x.id === S.ids.egr1);
  ver(24, e1 && cerca(e1.importe, 121000) && e1.concepto === 'Servicio de prueba', 'los registros del respaldo son los de la base');

  // pérdida: se borran colecciones enteras por fuera del sistema
  const perdidas = ['egresos', 'cheques', 'prestamos', 'facturas', 'caja', 'cuentas_banco', 'proveedores'];
  for (const c of perdidas) for (const d of (await enBase(`data/erp/${c}`)) || []) await fetch(`${FS}/data/erp/${c}/${d.id}`, { method: 'DELETE', ...dueño });
  await p.waitForTimeout(1500);
  const roto = await conteo(); const fotoRota = await foto(p);
  ver(24, perdidas.every((c) => roto[c] === 0) && !cerca(fotoRota.bancos, fotoAntes.bancos) && !cerca(fotoRota.egr, fotoAntes.egr), 'simulación de pérdida: siete colecciones borradas y los tableros cambian', [fotoRota.bancos, fotoRota.egr]);
  // restauración con «Importar datos»
  const importar = async () => {
    await abrir(p, 'adm-config'); await p.waitForTimeout(300);
    await p.evaluate(() => { const m = document.querySelector('#imp-msg'); m.className = 'us-msg'; m.hidden = true; });
    await p.setInputFiles('#imp-form input[type=file]', { name: dl.nombre, mimeType: 'application/json', buffer: dl.datos });
    await p.click('#imp-form button[type=submit]');
    await p.waitForFunction(() => { const m = document.querySelector('#imp-msg'); return m && !m.hidden && /ok|err/.test(m.className); }, null, { timeout: 90000 });
    return p.textContent('#imp-msg');
  };
  msg = await importar();
  ver(24, /Importación terminada/.test(msg), 'restauración: «Importar datos» carga el respaldo', msg);
  await p.waitForTimeout(2500);
  const despues = await conteo(); const fotoDespues = await foto(p);
  ver(24, JSON.stringify(despues) === JSON.stringify(antes), 'después de restaurar, cada colección tiene la misma cantidad de registros', COLS.filter((c) => despues[c] !== antes[c]).map((c) => [c, antes[c], despues[c]]));
  const distintos = Object.keys(fotoAntes).filter((k) => !cerca(fotoAntes[k], fotoDespues[k]));
  ver(24, distintos.length === 0, 'y el flujo de fondos, la posición y los egresos dan exactamente lo mismo que antes de la pérdida', distintos.map((k) => [k, fotoAntes[k], fotoDespues[k]]));
  const e2 = await enBase(`data/erp/egresos/${S.ids.egr1}`);
  ver(24, e2 && cerca(e2.importe, 121000) && e2.creado_por === S.uid && e2.estado === 'Pagado', 'los registros vuelven con sus datos, su estado y quién los cargó');
  msg = await importar(); await p.waitForTimeout(2000);
  const otra = await conteo(); const fotoOtra = await foto(p);
  ver(10, JSON.stringify(otra) === JSON.stringify(antes) && Object.keys(fotoAntes).every((k) => cerca(fotoAntes[k], fotoOtra[k])), 'importar el mismo respaldo dos veces no duplica nada', COLS.filter((c) => otra[c] !== antes[c]));
  // copia completa desde la pantalla
  const copia = await bajar(p, () => p.click('#exp-todo'));
  const pc = JSON.parse(copia.datos.toString('utf8'));
  ver(20, pc.formato === 'salagroup-erp/1' && COLS.every((c) => (pc.registros[c] || []).length === antes[c]) && (pc.registros.historial || []).length > 50, '«Descargar copia completa» baja la copia completa, con el historial entero', copia.nombre);
}

/* ============ 23 · auditoría y registro de accesos ============ */
async function auditoria(h) {
  const { S, ver, abrir, enBase, token } = h; const p = S.p; const { escribir, borrar } = util(h);
  console.log('23 · auditoría');
  const acc = (await enBase('accesos')) || [];
  const hay = (ev) => acc.filter((x) => x.evento === ev).length;
  ver(23, hay('Ingreso al sistema') >= 5, 'accesos: cada ingreso queda registrado', hay('Ingreso al sistema'));
  ver(23, hay('Cambio de contraseña') >= 5 && hay('Alta de usuario') === 3 && hay('Cambio de perfil') === 1 && hay('Baja de usuario') === 1, 'accesos: cambios de contraseña, altas, cambio de perfil y baja de usuarios', [hay('Cambio de contraseña'), hay('Alta de usuario'), hay('Cambio de perfil'), hay('Baja de usuario')]);
  ver(23, hay('Respaldo manual') === 1 && hay('Descarga de respaldo') === 1, 'accesos: el respaldo manual y su descarga', [hay('Respaldo manual'), hay('Descarga de respaldo')]);
  ver(23, acc.every((x) => x.uid && x.fecha), 'cada acceso tiene persona y fecha');
  await abrir(p, 'adm-config'); await p.waitForTimeout(800);
  ver(23, (await p.evaluate(() => document.querySelectorAll('#acc-filas tr').length)) >= 10 && (await p.evaluate(() => document.querySelectorAll('#aud-filas tr').length)) >= 10, 'Configuración muestra los accesos y la auditoría a Administrador');
  const tk = await token(p);
  const unAud = ((await enBase('auditoria')) || [])[0];
  const unHist = ((await enBase('data/erp/historial')) || [])[0];
  ver(23, (await escribir('auditoria/INTENTO', { accion: 'Alta' }, tk)) === 403 && (await borrar(`auditoria/${unAud.id}`, tk)) === 403 && (await escribir(`auditoria/${unAud.id}?updateMask.fieldPaths=accion`, { accion: 'x' }, tk)) === 403, 'la auditoría del servidor no se puede escribir, cambiar ni borrar desde la página (ni Administrador)');
  ver(23, (await escribir('accesos/INTENTO', { evento: 'x' }, tk)) === 403 && (await borrar(`accesos/${acc[0].id}`, tk)) === 403, 'el registro de accesos tampoco');
  ver(23, (await borrar(`data/erp/historial/${unHist.id}`, tk)) === 403 && (await escribir(`data/erp/historial/${unHist.id}?updateMask.fieldPaths=detalle`, { detalle: 'x' }, tk)) === 403, 'el historial solo se agrega: no se edita ni se borra');
  const aud = (await enBase('auditoria')) || [];
  const cols = new Set(aud.map((x) => x.coleccion));
  ver(23, ['egresos', 'facturas', 'cheques', 'prestamos', 'caja', 'cuentas_banco', 'planes_fin', 'plan_cuotas', 'proveedores', 'clientes'].every((c) => cols.has(c)), 'la auditoría cubre las colecciones financieras y los maestros', [...cols].length);
  ver(23, aud.every((x) => ['Alta', 'Modificación', 'Baja'].includes(x.accion) && x.registro && x.fecha), 'cada asiento dice qué pasó, sobre qué registro y cuándo');
  await abrir(p, 'adm-hist'); await p.waitForTimeout(1200);
  ver(23, (await p.evaluate(() => document.querySelectorAll('#adm-hist tbody tr').length)) > 20, 'Historial muestra los movimientos y la auditoría oficial');
}

/* ============ 25 · rendimiento con volumen ============ */
async function rendimiento(h) {
  const { S, ver, cerca, abrir, foto, delta, FS, dueño, entrar, adentro, ADMIN, espera } = h; const p = S.p;
  console.log('25 · rendimiento con volumen');
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' }));
  const f0 = await foto(p);
  const hoy = S.hoy, mas = S.mas;
  const N = { egresos: 1500, cheques: 300, facturas: 200 };
  const base = FS.replace(/^https?:\/\/[^/]+\/v1\//, '');
  const docs = [];
  const EST = ['Shell', 'YPF', 'Tolosa', 'Olmos'], EMP = ['Shell (DSB)', 'Combustibles Magdalena (YPF)', 'Alvemem (Tolosa)', 'Alvemem (Olmos)'];
  for (let i = 0; i < N.egresos; i++) docs.push([`egresos/VOL-E${i}`, { fecha: mas(-(i % 300)), concepto: `Egreso de volumen ${i}`, categoria: ['Servicios', 'Compras', 'Honorarios', 'Impuestos'][i % 4], beneficiario: `Proveedor ${i % 40}`, medio: 'Transferencia', estacion: EST[i % 4], estado: 'Pagado', importe: 1000 + (i % 7) * 100, creado: `${hoy}T00:00:00.000Z` }]);
  for (let i = 0; i < N.cheques; i++) docs.push([`cheques/VOL-C${i}`, { direccion: 'Emitido', estado: 'Debitado / Pagado', empresa: EMP[i % 4], banco: BANCO, numero: String(80000 + i), beneficiario: `Proveedor ${i % 40}`, importe: 2000, fecha_emision: mas(-(i % 200) - 40), fecha_pago: mas(-(i % 200) - 35), creado: `${hoy}T00:00:00.000Z` }]);
  for (let i = 0; i < N.facturas; i++) docs.push([`facturas/VOL-F${i}`, { tipo: 'Emitida', comprobante: 'Factura B', numero: `0099-${String(i).padStart(8, '0')}`, tercero: `Cliente ${i % 30}`, fecha: mas(-(i % 200) - 40), vence: mas(-(i % 200) - 10), estacion: EST[i % 4], estado: 'Cobrada', total: 3000, creado: `${hoy}T00:00:00.000Z` }]);
  const sumaEgr = docs.filter(([r]) => r.startsWith('egresos/')).reduce((a, [, d]) => a + d.importe, 0);
  const auditados = async () => { const r = await fetch(`${FS}:runAggregationQuery`, { method: 'POST', headers: { ...dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredAggregationQuery: { structuredQuery: { from: [{ collectionId: 'auditoria' }] }, aggregations: [{ count: {}, alias: 'n' }] } }) }); return Number((await r.json())[0].result.aggregateFields.n.integerValue); };
  const a0 = await auditados();
  for (let i = 0; i < docs.length; i += 400) {
    const r = await fetch(`${FS}:batchWrite`, { method: 'POST', headers: { ...dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: docs.slice(i, i + 400).map(([ruta, d]) => ({ update: { name: `${base}/data/erp/${ruta}`, fields: aCampos(d) } })) }) });
    if (!r.ok) throw new Error(`no se pudo sembrar el volumen: ${r.status} ${await r.text()}`);
  }
  await p.waitForFunction((n) => (window.dash.data('egresos').data || []).length >= n, N.egresos, { timeout: 90000 });
  // el servidor audita cada alta: se espera a que termine para medir sin esa carga de fondo
  let au = 0; const t0a = Date.now();
  while (Date.now() - t0a < 240000) { au = (await auditados()) - a0; if (au >= docs.length) break; await espera(1000); }
  ver(23, au >= docs.length, `el servidor auditó las ${docs.length} altas del volumen`, au);
  await p.waitForTimeout(2000);
  const f1 = await foto(p); const d = delta(f0, f1);
  ver(25, cerca(d.consolidado, sumaEgr) && d.consolidadoN === N.egresos, `con ${docs.length} registros más, el consolidado suma exactamente lo sembrado (ninguno se cuenta dos veces)`, [d.consolidado, sumaEgr, d.consolidadoN]);
  ver(25, cerca(d.pagar, 0) && cerca(d.cobrar, 0) && cerca(d.emitidos, 0) && cerca(d.neta, 0), 'y lo ya pagado, cobrado o debitado no mueve los pendientes ni la disponibilidad', [d.pagar, d.cobrar, d.emitidos, d.neta]);
  const medir = async (emp) => p.evaluate((emp) => { const t = performance.now(); window.dash.setParams({ emp }); ['flujo', 'posicion', 'egresos_todos', 'egresos_resumen', 'alertas', 'agenda_fin', 'cheques_todos'].forEach((id) => window.dash.data(id)); return performance.now() - t; }, emp);
  const tiempos = []; for (const e of ['shell', 'ypf', 'grupo']) { tiempos.push(await medir(e)); await p.waitForTimeout(400); }
  const tCalc = Math.max(...tiempos);
  ver(25, tCalc < 1500, 'cambiar de empresa recalcula flujo, posición, egresos, alertas y calendario en menos de 1,5 s', Math.round(tCalc));
  const abrirMedido = async (s) => p.evaluate(async (s) => { const t = performance.now(); window.ERP.abrir(null, s, true); await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); return performance.now() - t; }, s);
  await abrir(p, 'teso-dash'); await p.waitForTimeout(300);
  const tEgr = await abrirMedido('fin-egresos'); await p.waitForTimeout(300);
  const tFlu = await abrirMedido('teso-dash'); await p.waitForTimeout(300);
  const tCal = await abrirMedido('teso-cal'); await p.waitForTimeout(300);
  ver(25, Math.max(tEgr, tFlu, tCal) < 2000, 'abrir Egresos, Posición y Calendario tarda menos de 2 s cada una', [tEgr, tFlu, tCal].map(Math.round));
  await abrir(p, 'fin-egresos'); await p.waitForTimeout(400);
  const tabla = await p.evaluate(() => { const tb = [...document.querySelectorAll('[data-subpanel="fin-egresos"] tbody')].sort((a, b) => b.children.length - a.children.length)[0]; return { filas: tb.children.length, mas: !!document.querySelector('[data-subpanel="fin-egresos"] .gs-mas-t') }; });
  ver(25, tabla.filas <= 260 && tabla.mas, 'las tablas largas se muestran de a tramos («Mostrando … de …»), no las 1.500 filas juntas', tabla);
  const t0 = Date.now();
  await p.reload(); await p.waitForSelector('#erp:not([hidden]), #ac-login:not([hidden])');
  if (await p.isVisible('#ac-login')) await entrar(p, ADMIN, S.clave);
  await adentro(p);
  await p.waitForFunction((n) => (window.dash.data('egresos').data || []).length >= n, N.egresos, { timeout: 60000 });
  const tCarga = Date.now() - t0;
  ver(25, tCarga < 15000, 'recargar la página con todo el volumen deja el sistema listo en menos de 15 s (en el emulador)', tCarga);
  const mem = await p.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));
  S.medidas = { registros_sembrados: docs.length, recalculo_ms: Math.round(tCalc), abrir_egresos_ms: Math.round(tEgr), abrir_posicion_ms: Math.round(tFlu), abrir_calendario_ms: Math.round(tCal), recarga_ms: tCarga, filas_dibujadas: tabla.filas, memoria_mb: mem };
  console.log('   medidas:', JSON.stringify(S.medidas));
}

module.exports = [bancos, edicion, eliminacion, validacion, duplicados, reportes, documentacion, drive, permisos, respaldos, auditoria, rendimiento];
