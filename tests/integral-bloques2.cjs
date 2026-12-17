/**
 * Segunda parte de los bloques de la prueba integral (los llama tests/integral.cjs después de integral-bloques.cjs):
 * edición, bajas y anulaciones, validación, duplicados, reportes y exportaciones, adjuntos, Google Drive,
 * permisos por perfil, respaldo y restauración, auditoría y rendimiento con volumen. Bancos, cheques, préstamos,
 * conciliación, resultados y proyectos se retiraron del ERP en la fase 2: acá solo se comprueba que lo guardado
 * siga guardado, respaldado y fuera del alcance de los perfiles por área.
 */
const fs = require('node:fs');
const CUADRO = require('./cuadro.cjs');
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
    await pg.evaluate(({ formId, id }) => { const ds = document.getElementById(formId).dataset.ds; const fila = window.dash.data(ds).data.find((r) => r.id === id); if (window.ERP.editores && window.ERP.editores[ds]) window.ERP.editores[ds](fila); else window.ERP.editar(ds, fila); }, { formId, id }); // igual que el lápiz de la tabla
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
  await paso('editar un proveedor no mueve ningún importe', { consolidado: 0, pagado: 0, pagar: 0, cobrar: 0, efectivo: 0 });

  // un egreso pendiente: cambiar el importe mueve el consolidado por la diferencia, no por el total otra vez
  r = await editar(p, 'fin-egresos', 'form-egr', S.ids.egr2, { neto: 60000 });
  ver(7, r.ok && !r.id, 'editar el importe de un egreso pendiente', r.mensaje || r.invalido);
  const e2 = await enBase(`data/erp/egresos/${S.ids.egr2}`);
  ver(7, Math.abs(e2.importe - 60000) < 0.01 && e2.concepto === 'Honorarios de prueba' && e2.estacion === 'YPF', 'el egreso queda con el importe nuevo y sus otros datos', [e2.importe, e2.concepto]);
  await paso('importe editado de 50.000 a 60.000 (se suma la diferencia, no el total)', { pendiente: 10000, consolidado: 10000, consolidadoN: 0, pagado: 0 });
  await estado('egresos', S.ids.egr2, 'Pagado');
  await paso('el egreso pasa a pagado (de pendiente a pagado)', { pendiente: -60000, pagado: 60000, consolidado: 0, consolidadoN: 0 });

  // editar sin cambiar nada no altera importes
  r = await editar(p, 'fin-egresos', 'form-egr', S.ids.egr1, {});
  ver(7, r.ok, 'guardar un egreso sin cambios', r.mensaje || r.invalido);
  const e1 = await enBase(`data/erp/egresos/${S.ids.egr1}`);
  ver(7, Math.abs(e1.importe - 121000) < 0.01 && Math.abs(e1.impuestos - 21000) < 0.01, 'abrir y guardar un egreso no altera su total ni sus impuestos', [e1.importe, e1.impuestos]);
  await paso('guardar sin cambios', { consolidado: 0, pagado: 0, consolidadoN: 0 });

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
  // el trámite lo cargó esta misma persona hace menos de 15 minutos y nada lo nombra: nivel «Descartar»
  ver(8, (await fila.locator('button[data-quitar]').getAttribute('data-quitar')) === 'descartar' && (await p.locator('button[title="Borrar"]').count()) === 0, 'un registro propio y recién cargado ofrece «Descartar»; ya no existe el botón «Borrar»');
  await CUADRO.modo(p, 'cancelar');
  await fila.locator('button[data-quitar]').click(); await p.waitForTimeout(400);
  let cf = await CUADRO.ultimo(p);
  ver(8, (await enBase(`data/erp/tramites/${S.ids.tramites}`)) !== null && cf && /^Descartar trámite$/.test(cf.titulo), 'cancelar el cuadro no quita nada', cf && cf.titulo);
  ver(8, cf && cf.quitar && cf.rojo && /cf-no/.test(cf.foco) && cf.cancelar === 'Cancelar' && /^Descartar trámite$/.test(cf.boton) && !/acept|^s[ií]$/i.test(cf.boton), 'al quitar: el foco arranca en «Cancelar», el botón de la acción es rojo y lleva el verbo', cf);
  ver(8, cf && /Trámite de prueba/.test(cf.texto) && /Estación/.test(cf.texto) && /Qué pasa al confirmar/i.test(cf.texto) && /recuperar/i.test(cf.texto), 'el cuadro identifica el registro, muestra la estación y dice las consecuencias', cf && cf.texto);
  await CUADRO.modo(p, 'aceptar');
  await fila.locator('button[data-quitar]').click(); await p.waitForTimeout(900);
  ver(8, (await enBase(`data/erp/tramites/${S.ids.tramites}`)) === null, 'confirmando el cuadro, el trámite recién cargado se descarta');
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
  ver(8, (await eg.locator('button[data-quitar="descartar"]').count()) === 1, 'un egreso propio y recién cargado ofrece Descartar', await eg.count());
  await h.envejecer(`data/erp/egresos/${S.ids.egr3}`); // pasaron más de 15 minutos
  await abrir(p, 'fin-egresos'); await p.waitForTimeout(400);
  ver(8, (await eg.locator('button[title^="Anular"]').count()) === 1 && (await eg.locator('button[data-quitar="descartar"]').count()) === 0, 'pasados los 15 minutos, el egreso ofrece Anular y ya no Descartar', await eg.count());
  await eg.locator('button[title^="Anular"]').click(); await p.waitForTimeout(900);
  const an = await enBase(`data/erp/egresos/${S.ids.egr3}`);
  ver(8, an && an.estado === 'Anulado' && an.motivo_anulacion === 'Motivo de la prueba integral' && an.anulado_por === S.uid && /^\d{4}-/.test(an.anulado_el || ''), 'el egreso anulado queda guardado con motivo, persona y fecha', an && [an.estado, an.motivo_anulacion]);
  ver(8, Math.abs(an.importe - 30000) < 0.01, 'y conserva su importe (no se borra ni se pone en cero)');
  await paso('egreso anulado: sale del consolidado', { pagado: -30000, consolidado: -30000, consolidadoN: -1 });
  await abrir(p, 'fin-egresos'); await p.waitForTimeout(300);
  ver(8, (await p.locator('[data-subpanel="fin-egresos"] tbody[data-path="data/erp/egresos"] tr:has-text("Mantenimiento de prueba") button[title^="Anular"]').count()) === 0, 'un egreso anulado no ofrece anularlo otra vez');
  await estado('facturas', S.ids.fac5, 'Anulada', { motivo_anulacion: 'prueba integral' });
  await paso('factura emitida anulada: deja de contarse como cobro pendiente', { cobrar: -100000, consolidado: 0 });
  ver(8, (await enBase(`data/erp/facturas/${S.ids.fac5}`)).estado === 'Anulada', 'la factura anulada sigue en la base');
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
  const n1 = await cuenta();
  ver(9, JSON.stringify(n0) === JSON.stringify(n1), 'ningún intento rechazado dejó un registro a medias', [n0, n1]);

  // el servidor valida por su cuenta, aunque alguien saltee la pantalla
  const tk = await token(p);
  ver(9, (await escribir('data/erp/egresos/EGR-MAL-1', { concepto: 'Directo', importe: 0, estado: 'Pendiente', fecha: hoy }, tk)) === 403, 'servidor: rechaza un egreso con importe cero');
  ver(9, (await escribir('data/erp/egresos/EGR-MAL-2', { concepto: 'Directo', importe: 'cien', estado: 'Pendiente', fecha: hoy }, tk)) === 403, 'servidor: rechaza un importe que no es número');
  ver(9, (await escribir('data/erp/egresos/EGR-MAL-3', { concepto: 'Directo', importe: 100, estado: 'Pendiente', fecha: '14/12/2026' }, tk)) === 403, 'servidor: rechaza una fecha mal formada');
  ver(9, (await escribir('data/erp/facturas/FAC-MAL-1', { fecha: hoy, total: 100, tipo: 'Recibida' }, tk)) === 403, 'servidor: rechaza una factura sin proveedor o cliente');
  ver(9, (await escribir('data/erp/cheques/CHQ-MAL-1', { beneficiario: 'Alguien', importe: 100 }, tk)) === 403, 'servidor: rechaza un cheque sin fecha de pago (colección guardada, sin pantalla)');
  ver(9, (await escribir('data/erp/prestamos/PMO-MAL-1', { banco: BANCO, capital: 0 }, tk)) === 403, 'servidor: rechaza un préstamo sin capital (colección guardada, sin pantalla)');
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
  // maestro de proveedores: el CUIT inválido y el CUIT repetido no entran; una razón social parecida con otro CUIT entra con advertencia
  const fichaP = { condicion_iva: 'Responsable inscripto', rubros: ['Servicios'], estaciones: ['shell'], contacto: 'Contacto de prueba' };
  const nProv0 = (await enBase('data/erp/proveedores')).length;
  const malCuit = cuit('3079999999').replace(/\d$/, (d) => String((Number(d) + 1) % 10));
  let r = await cargar(p, 'adm-prov', 'form-prv', { ...fichaP, razon_social: 'Proveedor Con Cuit Malo SA', cuit: malCuit });
  ver(10, !r.ok && /CUIT no es válido/.test(r.mensaje || ''), 'un CUIT con el dígito verificador equivocado no se guarda', r.mensaje);
  r = await cargar(p, 'adm-prov', 'form-prv', { ...fichaP, razon_social: 'Otro Nombre Para El Mismo Cuit SA', cuit: cuit('3071234567') });
  ver(10, !r.ok && /ya hay un proveedor con ese CUIT/.test(r.mensaje || '') && (await enBase('data/erp/proveedores')).length === nProv0, 'el mismo CUIT no se carga dos veces en el maestro de proveedores', r.mensaje);
  ver(10, await p.evaluate(() => { const f = document.querySelector('.cf-panel'); return !!f && !f.hidden; }), 'al repetir el CUIT se abre la ficha que ya existe');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  const directoCuit = await p.evaluate(async (c) => { try { await window.__sg.llamar('guardarTercero')({ maestro: 'proveedores', datos: { razon_social: 'Directo al servidor', condicion_iva: 'Monotributo', cuit: c, rubros: ['Otro'], estaciones: ['ypf'], contacto: 'X' } }); return 'guardó'; } catch (e) { return e.code || e.message; } }, cuit('3071234567'));
  ver(10, /already-exists/.test(directoCuit) && (await enBase('data/erp/proveedores')).length === nProv0, 'el servidor rechaza el CUIT repetido aunque no se pase por el formulario', directoCuit);
  r = await cargar(p, 'adm-prov', 'form-prv', { ...fichaP, razon_social: 'PROVEEDOR INTEGRAL S.A.', cuit: cuit('3079999999') });
  const prov2 = r.id;
  const cfRep = await h.CUADRO.ultimo(p);
  ver(10, !!prov2 && /razón social parecida/.test(cfRep.texto), 'una razón social parecida con otro CUIT se guarda, con la advertencia en el cuadro', cfRep.texto.slice(0, 300));
  r = await cargar(p, 'adm-fac', 'form-fac', { tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000101', tercero: PROV, fecha: hoy, vence: mas(5), categoria: 'Servicios', estacion: 'Shell', neto: 200000, iva: 42000 });
  const fac2 = r.id;
  r = await cargar(p, 'fin-egresos', 'form-egr', { fecha: hoy, concepto: 'Gasto en efectivo cargado también en caja', categoria: 'Servicios', medio: 'Efectivo', estacion: 'Shell', estado: 'Pagado', neto: 20000 });
  const egE = r.id;
  ver(10, prov2 && fac2 && egE, 'cargas repetidas a propósito', [prov2, fac2, egE]);
  c = await control();
  ver(10, tiene(c, /Proveedores repetidos \(1\)/), 'avisa el proveedor repetido aunque esté escrito distinto', c);
  ver(10, tiene(c, /Facturas repetidas \(1\)/), 'avisa la factura cargada dos veces', c);
  ver(10, !tiene(c, /cheque/i), 'el control ya no revisa cheques (se llevan en GSala Finanzas)', c);
  ver(10, tiene(c, /Egresos en efectivo que coinciden con un movimiento de caja \(1\)/), 'avisa el egreso en efectivo que coincide con un movimiento de caja', c);
  // al anular las cargas repetidas, los avisos se van y los importes vuelven
  await estado('facturas', fac2, 'Anulada', { motivo_anulacion: 'cargada dos veces' });
  await estado('egresos', egE, 'Anulado', { motivo_anulacion: 'cargado dos veces' });
  await p.evaluate(async (id) => { const db = await window.claude.use('db'); await db.doc(`data/erp/proveedores/${id}`).delete(); }, prov2); await p.waitForTimeout(500);
  c = await control();
  ver(10, !tiene(c, /Proveedores repetidos|CUIT inválido|Facturas repetidas|Egresos en efectivo/), 'corregidas las cargas, los avisos desaparecen', c);
  await paso('cargas repetidas y luego anuladas: los totales vuelven a donde estaban', { consolidado: 0, pagado: 0, pagar: 0, cobrar: 0 });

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
    const eg = D('egresos_todos').filter((r) => window.ERP.enUnidad(r)), cat = D('egresos_resumen'), mes = D('egresos_mes'), prov = D('egresos_prov'), ct = D('ctas_resumen');
    return {
      total: s(eg, (r) => r.importe), pagado: s(eg.filter((r) => r.estado === 'Pagado'), (r) => r.importe),
      cat: s(cat, (r) => r.total), catPagado: s(cat, (r) => r.pagado), catPartes: cat.every((r) => Math.abs(r.pagado + r.pendiente - r.total) < 0.01), catPct: s(cat, (r) => r.participacion),
      mes: s(mes, (r) => r.total), prov: s(prov, (r) => r.total), provN: s(prov, (r) => r.n), conBenef: eg.filter((r) => r.beneficiario).length,
      retirados: ['flujo', 'posicion', 'pl_rangos', 'pl_empresas', 'deuda_resumen', 'cheques_todos', 'roi', 'proyectos_res', 'balance_kpis', 'agenda_fin', 'conciliacion_res'].filter((id) => { try { const d = window.dash.data(id); return d && d.status === 'ok'; } catch { return false; } }),
      cobrar: (ct.find((x) => x.tipo === 'Cobrar') || {}).pendiente, pagar: (ct.find((x) => x.tipo === 'Pagar') || {}).pendiente,
    };
  }, emp);
  const g = await rep('grupo');
  ver(19, cerca(g.cat, g.total) && cerca(g.catPagado, g.pagado) && g.catPartes, 'egresos por concepto: suma lo mismo que el detalle, y pagado + pendiente = total', [g.cat, g.total]);
  ver(19, Math.abs(g.catPct - 1) < 0.0001, 'las participaciones por concepto suman 100 %', g.catPct);
  ver(19, cerca(g.mes, g.total), 'egresos por mes: suma lo mismo que el detalle', [g.mes, g.total]);
  ver(19, g.provN === g.conBenef && g.prov <= g.total + 0.01, 'egresos por proveedor: cada egreso figura una sola vez', [g.provN, g.conBenef]);
  ver(19, g.retirados.length === 0, 'los cálculos retirados (flujo, posición, resultados, deuda, cheques, ROI, proyectos) ya no existen en el ERP', g.retirados);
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
  ver(21, r.ok && /^Modificado: EGR-/.test((r.mensaje || '').trim()), 'adjuntar un comprobante a un egreso', r.mensaje || r.invalido);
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
  await paso('adjuntar un comprobante no cambia importes', { consolidado: 0, pagado: 0, pagar: 0 });
  // se abre desde la tabla con la sesión de la persona
  await abrir(p, 'fin-egresos'); await p.waitForTimeout(400);
  const enlace = p.locator('[data-subpanel="fin-egresos"] a.gs-adj:has-text("Comprobante de prueba.pdf")').first();
  ver(21, (await enlace.count()) === 1, 'la tabla muestra el adjunto');
  const [emergente] = await Promise.all([p.waitForEvent('popup', { timeout: 8000 }).catch(() => null), enlace.click()]);
  ver(21, !!emergente, 'al tocarlo se abre en otra pestaña');
  if (emergente) await emergente.close().catch(() => {});
  // quitar el adjunto: pasa por el cuadro de confirmación; el archivo no se destruye (queda en el depósito y en el historial)
  const quitar = p.locator('[data-subpanel="fin-egresos"] .gs-adj-w:has-text("Comprobante de prueba.pdf") .gs-adj-x').first();
  await CUADRO.modo(p, 'cancelar');
  await quitar.click(); await p.waitForTimeout(500);
  const cq = await CUADRO.ultimo(p);
  ver(21, cq && cq.titulo === 'Quitar adjunto' && cq.quitar && cq.boton === 'Quitar adjunto' && /Comprobante de prueba\.pdf/.test(cq.texto) && /EGR-/.test(cq.texto) && /No cambia ningún importe/.test(cq.texto),
    'quitar el adjunto abre el cuadro con el archivo, el registro y la consecuencia', cq && [cq.titulo, cq.boton]);
  ver(21, ((await enBase(`data/erp/egresos/${S.ids.egr1}`)).adjuntos || []).length === 1, 'si se cancela, el adjunto sigue en el registro');
  await CUADRO.modo(p, 'aceptar');
  await quitar.click(); await p.waitForTimeout(1200);
  e = await enBase(`data/erp/egresos/${S.ids.egr1}`);
  ver(21, (e.adjuntos || []).length === 0, 'con la confirmación, el adjunto se quita del registro', e.adjuntos);
  const ya = await fetch(ST(ruta), { headers: { Authorization: `Firebase ${await token(p)}` } });
  ver(21, ya.status === 200, 'el archivo no se destruye: sigue en el depósito para poder volver a vincularlo', ya.status);
  const hq = ((await enBase('data/erp/historial')) || []).find((x) => x.registro === S.ids.egr1 && x.accion === 'Adjunto quitado');
  ver(21, hq && /Comprobante de prueba\.pdf/.test(hq.detalle) && hq.detalle.includes(adj.url) && hq.usuario === S.uid, 'el historial guarda el nombre y la ubicación del adjunto quitado, y quién lo quitó', hq && hq.detalle);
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
  const { S, ver, abrir, enBase, token, pedir, sesion, entrar, adentro, cargar, cerca } = h; const p = S.p; const { escribir, borrar } = util(h);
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
  ver(3, m.menu.length === 10 && !m.usuarios, 'Consulta: ve los diez módulos y no administra usuarios', m.menu.length);
  ver(3, (await pedir('data/erp/egresos', tk)) === 200 && (await pedir('data/erp/legajos', tk)) === 200, 'Consulta: el servidor le deja leer todas las áreas');
  ver(3, (await pedir('data/erp/prestamos', tk)) === 200 && (await escribir('data/erp/prestamos/PMO-CONS-1', { banco: BANCO, capital: 1000 }, tk)) === 403, 'Consulta: lo retirado y guardado (préstamos) lo puede leer un perfil general, pero no escribir');
  ver(3, (await escribir('data/erp/egresos/EGR-CONS-1', { concepto: 'x', importe: 100, estado: 'Pendiente', fecha: hoy }, tk)) === 403, 'Consulta: el servidor rechaza una carga');
  ver(3, (await escribir(`data/erp/egresos/${S.ids.egr1}?updateMask.fieldPaths=concepto`, { concepto: 'cambiado' }, tk)) === 403, 'Consulta: el servidor rechaza una modificación');
  ver(8, (await borrar(`data/erp/tramites/${S.ids.tramites}`, tk)) === 403, 'Consulta: el servidor rechaza una baja');
  ver(3, (await pedir('accesos', tk)) === 403 && (await pedir('usuarios', tk)) !== 200 || (await pedir('accesos', tk)) === 403, 'Consulta: no lee el registro de accesos');
  ver(3, /permission-denied/.test(await llamar(q, 'crearUsuario', { usuario: 'intruso.uno', nombre: 'Intruso', perfil: 'admin' })), 'Consulta: no puede crear usuarios');
  ver(24, /permission-denied/.test(await llamar(q, 'bajarRespaldo', {})), 'Consulta: no puede bajar el respaldo');
  await abrir(q, 'fin-egresos'); await q.waitForTimeout(400);
  ver(3, (await q.locator('[data-subpanel="fin-egresos"] button[title="Editar"], [data-subpanel="fin-egresos"] button[data-quitar]').count()) === 0, 'Consulta: las tablas no le ofrecen editar, anular ni borrar');
  const stSubida = await fetch(`http://127.0.0.1:9199/v0/b/${await q.evaluate(() => window.__sg.st.app.options.storageBucket)}/o?name=${encodeURIComponent(`adjuntos/${await q.evaluate(() => window.ERP.uid)}/intento.pdf`)}`, { method: 'POST', headers: { Authorization: `Firebase ${tk}`, 'Content-Type': 'application/pdf' }, body: 'x' });
  ver(21, stSubida.status === 403, 'Consulta: el depósito rechaza que suba un adjunto', stSubida.status);
  await q.context().close();

  /* Tesorería: carga ventas por turno y pagos; no ve recursos humanos ni lo retirado (bancos, cheques, préstamos, proyectos) */
  q = await abrirComo('tesoreria'); tk = await token(q); m = await mira(q);
  ver(3, m.perfil === 'Tesorería' && !m.menu.includes('rrhh') && m.menu.includes('ventas') && !m.usuarios, 'Tesorería: su menú no tiene Recursos Humanos ni usuarios', m.menu);
  ver(3, (await pedir('data/erp/caja', tk)) === 200 && (await pedir('data/erp/legajos', tk)) === 403 && (await pedir('data/erp/historial', tk)) === 403, 'Tesorería: el servidor le entrega caja y le niega legajos e historial');
  // la caja histórica es de solo lectura; el cierre de turno y las ventas especiales los escribe solo el servidor
  const D2 = S.mas(-2), uidTes = await q.evaluate(() => window.ERP.uid);
  ver(3, (await escribir('data/erp/caja/CAJ-TES-1', { fecha: hoy, estacion: 'YPF', tipo: 'Ingreso', sentido: 'Entrada', importe: 1000, estado: 'Registrado' }, tk)) === 403
    && (await escribir(`data/erp/turnos_cierre/${D2}-ypf-M`, { fecha: D2, estacion: 'YPF', turno: 'Mañana', estado: 'Cerrado' }, tk)) === 403
    && (await escribir('data/erp/ventas_especiales/VE-TES1', { fecha: hoy, estacion: 'YPF', importe: 1 }, tk)) === 403, 'Tesorería: el servidor rechaza que escriba directo en caja, cierres de turno o ventas especiales');
  ver(3, (await escribir(`data/erp/ventas_fisicas/VF-${D2.replace(/-/g, '')}-SHE-M-01?updateMask.fieldPaths=cantidad`, { cantidad: 1 }, tk)) === 403 && (await borrar(`data/erp/ventas_fisicas/VF-${D2.replace(/-/g, '')}-SHE-M-01`, tk)) === 403, 'Tesorería: no puede tocar las ventas de un turno cerrado escribiendo directo en la base');
  await abrir(q, 'teso-caja'); await q.waitForTimeout(300);
  ver(3, (await q.locator('#teso-caja form').count()) === 0 && (await q.locator('#tabla-caja tbody button[title="Editar"], #tabla-caja tbody button[data-quitar]').count()) === 0, 'Tesorería: ve la caja histórica sin formulario ni botones de cambio');
  // carga un turno por la pantalla y queda a su nombre
  await abrir(q, 'caja-ventas');
  await q.evaluate((f) => { window.ERP.turnos.abrir.sinCierre = true; window.ERP.turnos.abrir({ fecha: f, estacion: 'YPF', turno: 'Mañana' }); }, D2); await q.waitForSelector('dialog.tu-dlg[open]');
  if (!await q.$('dialog.tu-dlg input[data-producto="Nafta Súper"][data-campo="cantidad"]')) await q.selectOption('dialog.tu-dlg select.tu-mas', 'Nafta Súper');
  await q.fill('dialog.tu-dlg input[data-producto="Nafta Súper"][data-campo="cantidad"]', '10'); await q.fill('dialog.tu-dlg input[data-producto="Nafta Súper"][data-campo="precio"]', '1500');
  await q.click('dialog.tu-dlg button[type=submit]'); await q.waitForSelector('dialog.tu-dlg', { state: 'detached', timeout: 20000 }).catch(() => {}); await q.waitForTimeout(900);
  const mov = await enBase(`data/erp/ventas_fisicas/VF-${D2.replace(/-/g, '')}-YPF-M-01`);
  ver(3, mov && mov.cantidad === 10 && cerca(mov.importe, 15000), 'Tesorería: carga un turno de ventas por su ventana', mov);
  ver(23, mov && mov.creado_por === uidTes && mov.creado_por !== S.uid, 'el turno queda a nombre de quien lo cargó');
  ver(3, !(await q.evaluate(() => window.ERP.cierre.puedeRevisar())), 'Tesorería: no puede marcar «Revisado» un turno con diferencia');
  ver(3, (await escribir('data/erp/cuentas/CTA-TES-1', { tipo: 'Pagar', tercero: 'Proveedor de la prueba', monto: 1000, estado: 'Pendiente', fecha: hoy, vencimiento: hoy, estacion: 'YPF' }, tk)) === 200, 'Tesorería: el servidor acepta su carga en pagos y cobros');
  ver(3, (await escribir('data/erp/prestamos/PMO-TES-1', { banco: BANCO, capital: 1000 }, tk)) === 403 && (await escribir('data/erp/legajos/LEG-TES-1', { nombre: 'x' }, tk)) === 403, 'Tesorería: el servidor rechaza que cargue un préstamo o un legajo');
  ver(3, (await Promise.all(['prestamos', 'lineas_credito', 'bancos', 'cuentas_banco', 'extractos', 'extracto_mov', 'conciliacion', 'cheques', 'cheques_estado', 'proyectos'].map((c) => pedir(`data/erp/${c}`, tk)))).every((x) => x === 403), 'Tesorería (perfil por área): el servidor no le entrega ninguna de las diez colecciones retiradas');
  ver(8, (await borrar(`data/erp/egresos/${S.ids.egr1}`, tk)) === 403, 'Tesorería: no puede borrar un comprobante (solo anularlo)');
  ver(8, (await escribir('data/erp/cuentas/CTA-TES-1?updateMask.fieldPaths=estado&updateMask.fieldPaths=motivo_anulacion', { estado: 'Anulado', motivo_anulacion: 'prueba de permisos' }, tk)) === 200, 'Tesorería: sí puede anular un movimiento de su área');
  await abrir(q, 'fin-egresos'); await q.waitForTimeout(400);
  ver(8, (await q.locator('[data-subpanel="fin-egresos"] button[data-quitar="descartar"]').count()) === 0 && (await q.locator('[data-subpanel="fin-egresos"] button[data-quitar="anular"]').count()) > 0, 'Tesorería: en los comprobantes que cargó otra persona ve Anular y no ve Descartar');
  await q.context().close();

  /* Gerencia: carga y da de baja; no administra usuarios ni borra comprobantes */
  q = await abrirComo('gerencia'); tk = await token(q); m = await mira(q);
  ver(3, m.perfil === 'Gerencia' && m.formularios >= 19 && m.menu.length === 10 && !m.usuarios, 'Gerencia: ve todo y tiene los formularios de carga, sin administración de usuarios', [m.formularios, m.menu.length]);
  ver(3, (await escribir('data/erp/tramites/TRA-GER-1', { titulo: 'Trámite de Gerencia', estado: 'Iniciado' }, tk)) === 200, 'Gerencia: el servidor acepta su carga');
  ver(3, (await pedir('data/erp/proyectos', tk)) === 200 && (await escribir('data/erp/proyectos/PRY-GER-1', { nombre: 'Proyecto nuevo' }, tk)) === 403 && (await escribir('data/erp/cheques/CHQ-GER-1', { beneficiario: 'X', importe: 500, fecha_pago: hoy, direccion: 'Emitido' }, tk)) === 403, 'Gerencia: lee lo retirado y guardado, pero el servidor ya no le acepta cargas ahí (proyectos, cheques)');
  ver(8, (await borrar('data/erp/tramites/TRA-GER-1', tk)) === 403, 'Gerencia: directo contra la base no puede borrar un registro (se descarta el propio y reciente, o se anula)');
  ver(8, (await escribir('data/erp/tramites/TRA-GER-1', { titulo: 'Trámite de Gerencia', estado: 'Anulado', motivo_anulacion: 'corto' }, tk)) === 403
    && (await escribir('data/erp/tramites/TRA-GER-1', { titulo: 'Trámite de Gerencia', estado: 'Anulado', motivo_anulacion: 'Cargado por error en la prueba' }, tk)) === 200, 'Gerencia: el servidor rechaza anular sin un motivo de diez letras y acepta anular con motivo');
  ver(8, (await escribir('data/erp/tramites/TRA-GER-1', { titulo: 'Trámite de Gerencia', estado: 'Iniciado' }, tk)) === 200, 'Gerencia: puede reactivar un registro anulado');
  ver(8, (await borrar(`data/erp/egresos/${S.ids.egr1}`, tk)) === 403 && (await borrar(`data/erp/facturas/${S.ids.fac1}`, tk)) === 403, 'Gerencia: no puede borrar comprobantes (egresos, facturas): se anulan');
  ver(3, (await pedir('accesos', tk)) === 403 && (await pedir('auditoria', tk)) === 200, 'Gerencia: lee la auditoría y no el registro de accesos');
  ver(3, /permission-denied/.test(await llamar(q, 'crearUsuario', { usuario: 'intruso.dos', nombre: 'Intruso', perfil: 'admin' })) && /permission-denied/.test(await llamar(q, 'cambiarPerfil', { uid: await q.evaluate(() => window.ERP.uid), perfil: 'admin' })), 'Gerencia: no puede crear usuarios ni cambiarse el perfil');
  ver(17, /permission-denied/.test(await llamar(q, 'claveResumenGsala', { accion: 'generar' })) && /permission-denied/.test(await llamar(q, 'claveResumenGsala', { accion: 'estado' })), 'Gerencia: no puede generar ni consultar la clave del resumen para GSala (solo Administrador)');
  ver(3, (await escribir('data/erp/config/avisos', { x: 1 }, tk)) === 403 && (await escribir('datasets/planes_pago', { rows: 'x' }, tk)) === 403, 'Gerencia: no modifica la configuración ni las planillas');
  ver(23, (await escribir('data/erp/historial/HIS-GER-1', { usuario: S.uid, accion: 'Alta', registro: 'x' }, tk)) === 403, 'nadie puede anotar en el historial a nombre de otra persona');
  await q.context().close();

  /* cambio de perfil y desactivación */
  await abrir(p, 'adm-config'); await p.waitForTimeout(300);
  await p.locator('#us-filas tr:has-text("integral.tesoreria") select').selectOption('consulta'); await p.waitForTimeout(1500);
  q = await sesion(); await entrar(q, U.tesoreria.usuario, U.tesoreria.clave); await adentro(q); tk = await token(q);
  ver(3, (await q.evaluate(() => window.ERP.perfil)) === 'Consulta' && (await escribir('data/erp/cuentas/CTA-TES-2', { tipo: 'Pagar', monto: 1, estado: 'Pendiente', fecha: hoy }, tk)) === 403, 'al cambiarle el perfil a Consulta, en el próximo ingreso ya no puede cargar');
  await q.context().close();
  await p.locator('#us-filas tr:has-text("integral.gerencia") button:has-text("Desactivar")').click(); await p.waitForTimeout(1500);
  q = await sesion(); await entrar(q, U.gerencia.usuario, U.gerencia.clave);
  await q.waitForSelector('#l-error:not([hidden])', { timeout: 15000 }).catch(() => {});
  ver(3, (await q.isVisible('#l-error')) && !(await q.isVisible('#erp')) && /desactivado/.test(await q.textContent('#l-error')), 'una persona desactivada no puede ingresar', await q.textContent('#l-error'));
  await q.context().close();
  ver(3, /permission-denied|failed-precondition|invalid-argument/.test(await p.evaluate(async (uid) => { try { await window.__sg.llamar('cambiarPerfil')({ uid, perfil: 'consulta' }); return 'ok'; } catch (e) { return e.code || e.message; } }, S.uid)), 'Administrador no puede quitarse a sí mismo el perfil');
  S.usuarios = U;
}


/* ============ fases 0 y 1 · estaciones, reparto, anulados, pendientes de repartir y foto de datos ============ */
async function cimientos(h) {
  const { S, ver, cerca, cargar, abrir, filas, enBase, token, FS, dueño, envejecer, CUADRO } = h; const p = S.p; const { escribir, bajar, editar } = util(h);
  console.log('5-9 · estaciones, reparto entre estaciones y anulados');
  const hoy = S.hoy, mas = S.mas;
  await CUADRO.modo(p, 'aceptar');
  const elegir = async (ids) => { await p.click('.gs-est[data-est="todas"]'); for (const id of ids) await p.click(`.gs-est[data-est="${id}"]`); await p.waitForTimeout(350); };
  const sel = () => p.evaluate(() => window.dash.params().est || '');
  const marcadas = () => p.evaluate(() => [...document.querySelectorAll('.gs-est.on')].map((b) => b.dataset.est).join(','));
  const egresosVistos = () => p.evaluate(() => { const d = window.dash.data('egresos_todos').data || []; const v = d.filter((r) => window.ERP.enUnidad(r)); return { n: v.length, suma: Math.round(v.reduce((t, r) => t + (Number(r.importe) || 0), 0) * 100) / 100, ids: v.map((r) => r.id) }; });
  const nota = () => p.evaluate(() => { const n = document.querySelector('#est-nota'); return n && !n.hidden ? n.textContent : ''; });

  /* selector de estaciones: varias a la vez, por persona, y se mantiene al cambiar de menú */
  await elegir(['alvemem']);
  const uid = await p.evaluate(() => window.__sg.auth.currentUser.uid);
  const guardada = await p.evaluate((u) => localStorage.getItem(`sg_est_${u}`), uid);
  ver(5, (await sel()) === 'tolosa,olmos' && guardada === 'tolosa,olmos' && (await marcadas()) === 'alvemem', 'Alvemem marca Tolosa y Olmos juntas y la barra recuerda la elección de cada persona', [await sel(), guardada, await marcadas()]);
  await abrir(p, 'adm-fac'); await abrir(p, 'fin-egresos');
  ver(5, (await sel()) === 'tolosa,olmos' && (await marcadas()) === 'alvemem', 'la elección se mantiene al cambiar de menú', await marcadas());

  /* «Grupo» ya no es una opción de carga; lo de varias estaciones se reparte */
  const opciones = await p.evaluate(() => [...document.getElementById('form-egr').elements.estacion.options].map((o) => o.value));
  ver(9, !opciones.some((o) => /^grupo/i.test(o)) && opciones.includes('__varias') && ['Shell', 'YPF', 'Tolosa', 'Olmos'].every((e) => opciones.includes(e)), 'el formulario ofrece las cuatro estaciones y «Varias estaciones…»; «Grupo» ya no se puede elegir', opciones);

  /* reparto que no suma 100 %: no se guarda por pantalla */
  const preparar = (modo, pcts) => p.evaluate(async ({ modo, pcts }) => {
    const f = document.getElementById('form-egr'); const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
    if (f.classList.contains('gs-plegado')) { const h3 = f.querySelector(':scope > h3'); if (h3) h3.click(); f.classList.remove('gs-plegado'); }
    f.reset(); f.querySelectorAll('input[name="_rid"]').forEach((i) => { i.value = ''; }); await pausa(80);
    const s = f.elements.estacion; s.value = '__varias'; s.dispatchEvent(new Event('change', { bubbles: true })); await pausa(40);
    const caja = f.querySelector('.imp-caja');
    const inicial = { visible: !caja.hidden, marcadas: [...caja.querySelectorAll('input[data-imp="est"]:checked')].map((c) => c.value) };
    if (modo) { caja.querySelector(`.imp-modo[data-modo="${modo}"]`).click(); await pausa(40); }
    for (const [id, v] of Object.entries(pcts || {})) { const i = caja.querySelector(`input[data-imp="p"][data-id="${id}"]`); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); await pausa(40); }
    return inicial;
  }, { modo, pcts });
  const cajaAhora = () => p.evaluate(() => { const c = document.querySelector('#form-egr .imp-caja'); return { pie: c.querySelector('.imp-pie').textContent, mal: c.querySelector('.imp-pie').classList.contains('mal'), filas: [...c.querySelectorAll('.imp-fila')].map((f) => [f.querySelector('input[data-imp="p"]').dataset.id, Number(f.querySelector('input[data-imp="p"]').value), Number(f.querySelector('input[data-imp="m"]').value)]) }; });
  const base = { fecha: hoy, concepto: 'Gasto repartido de prueba', categoria: 'Servicios', medio: 'Efectivo', estado: 'Pendiente', neto: 100000 };
  const antesN = (await filas(p, 'egresos')).length;
  let ini = await preparar('manual', { tolosa: 60, olmos: 30 });
  ver(9, ini.visible && ini.marcadas.join(',') === 'tolosa,olmos', 'al elegir «Varias estaciones…» se abre el reparto con las estaciones marcadas en la barra', ini);
  let r = await cargar(p, 'fin-egresos', 'form-egr', { ...base, concepto: 'Reparto que no suma' }, { editar: true });
  let c = await cajaAhora();
  ver(9, !r.ok && /No se guardó/.test(r.mensaje || '') && c.mal && (await filas(p, 'egresos')).length === antesN, 'un reparto manual de 60 % + 30 % no se guarda y avisa cuánto falta', [r.mensaje, c.pie]);

  /* reparto en partes iguales: se guarda con porcentaje e importe por estación */
  ini = await preparar('iguales');
  r = await cargar(p, 'fin-egresos', 'form-egr', base, { editar: true });
  ver(6, r.ok && r.id, 'egreso repartido en partes iguales entre Tolosa y Olmos', r.mensaje || r.invalido);
  S.ids.egrRep = r.id;
  let d = r.id ? await enBase(`data/erp/egresos/${r.id}`) : null;
  const imp = (d && d.imputacion) || {};
  ver(9, d && Object.keys(imp).sort().join(',') === 'olmos,tolosa' && cerca(imp.tolosa.p, 50) && cerca(imp.olmos.p, 50) && cerca(imp.tolosa.m, 50000) && cerca(imp.olmos.m, 50000) && d.imputacion_modo === 'iguales' && d.estacion === 'Tolosa 50 % · Olmos 50 %' && cerca(d.importe, 100000), 'queda guardado con 50 % y $ 50.000 por estación, y la leyenda del reparto como estación', d && [d.imputacion, d.estacion, d.importe]);
  const cf = await CUADRO.ultimo(p);
  ver(7, cf && /Tolosa 50 % · Olmos 50 %/.test(cf.texto), 'el cuadro de confirmación muestra el reparto antes de guardar', cf && cf.texto.slice(0, 300));

  /* un registro repartido entra una sola vez: con todas sus estaciones marcadas o con «Grupo» */
  await elegir([]);
  const todas = await egresosVistos();
  await elegir(['alvemem']);
  const alv = await egresosVistos(); const avisoAlv = await nota();
  await elegir(['shell']);
  const ajena = await egresosVistos(); const avisoAjena = await nota();
  ver(5, todas.ids.includes(r.id) && alv.ids.includes(r.id) && !ajena.ids.includes(r.id) && !/repartid/.test(avisoAlv) && !/repartid/.test(avisoAjena), 'el egreso repartido entre Tolosa y Olmos se ve con «Grupo» y con Alvemem, una sola vez; con otra estación no entra ni se avisa', [todas.ids.includes(r.id), alv.ids.includes(r.id), ajena.ids.includes(r.id), avisoAlv, avisoAjena]);
  // un segundo reparto, entre Shell e YPF: con una sola de las dos queda afuera y la barra lo avisa
  await elegir(['shell', 'ypf']);
  ini = await preparar('iguales');
  const r2 = await cargar(p, 'fin-egresos', 'form-egr', { ...base, concepto: 'Gasto repartido entre Shell e YPF' }, { editar: true });
  ver(6, r2.ok && r2.id && ini.marcadas.join(',') === 'shell,ypf', 'egreso repartido en partes iguales entre Shell e YPF (las marcadas en la barra)', r2.mensaje || r2.invalido || ini);
  S.ids.egrRep2 = r2.id;
  const dos = await egresosVistos();
  await elegir(['shell']);
  const una = await egresosVistos(); const aviso = await nota();
  await elegir(['ypf']);
  const otra = await egresosVistos();
  ver(5, dos.ids.includes(r2.id) && !una.ids.includes(r2.id) && !otra.ids.includes(r2.id), 'el egreso repartido entre Shell e YPF se ve con las dos marcadas; con una sola de las dos no entra (no se cuenta dos veces)', [dos.ids.includes(r2.id), una.ids.includes(r2.id), otra.ids.includes(r2.id)]);
  ver(11, cerca(dos.suma, una.suma + otra.suma + 100000), 'Shell + YPF suma lo de Shell, lo de YPF y el repartido una sola vez', [dos.suma, una.suma, otra.suma]);
  ver(5, /1 registro repartido/.test(aviso) && /50\.000,00/.test(aviso), 'con una sola estación la barra avisa que hay un registro repartido afuera y cuánto le toca', aviso);

  /* un registro viejo con una sola estación se ve igual que antes */
  await elegir(['shell']);
  const viejo = (await filas(p, 'egresos')).find((x) => x.id === S.ids.egr1);
  ver(5, !viejo || (await egresosVistos()).ids.includes(S.ids.egr1), 'un registro con estación única (Shell) se sigue viendo al filtrar por su estación');
  await elegir([]);

  /* directo contra la base: un reparto que no suma 100 % o no coincide con el importe se rechaza */
  const tk = await token(p);
  const sello = { fecha: hoy, concepto: 'Directo', categoria: 'Servicios', medio: 'Efectivo', estado: 'Pendiente', importe: 1000 };
  const malPct = await escribir('data/erp/egresos/DIR-REP-1', { ...sello, estacion: 'Tolosa 60 % · Olmos 30 %', imputacion: { tolosa: { p: 60, m: 600 }, olmos: { p: 30, m: 300 } } }, tk);
  const malImp = await escribir('data/erp/egresos/DIR-REP-2', { ...sello, estacion: 'Tolosa 50 % · Olmos 50 %', imputacion: { tolosa: { p: 50, m: 500 }, olmos: { p: 50, m: 400 } } }, tk);
  const malEst = await escribir('data/erp/egresos/DIR-REP-3', { ...sello, estacion: 'Tolosa 50 % · Otra 50 %', imputacion: { tolosa: { p: 50, m: 500 }, otra: { p: 50, m: 500 } } }, tk);
  ver(9, malPct === 403 && malImp === 403 && malEst === 403, 'la base rechaza un reparto que no suma 100 %, que no suma el importe o que nombra una estación que no existe', [malPct, malImp, malEst]);

  /* factura repartida entre las cuatro: el pago hereda el reparto y el cheque queda anotado en la factura */
  const prep = (formId) => p.evaluate(async (formId) => {
    const f = document.getElementById(formId); const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
    if (f.classList.contains('gs-plegado')) { const h3 = f.querySelector(':scope > h3'); if (h3) h3.click(); f.classList.remove('gs-plegado'); }
    f.reset(); f.querySelectorAll('input[name="_rid"]').forEach((i) => { i.value = ''; }); await pausa(80);
    const s = f.elements.estacion; s.value = '__varias'; s.dispatchEvent(new Event('change', { bubbles: true })); await pausa(40);
    return [...f.querySelectorAll('.imp-caja input[data-imp="est"]:checked')].map((x) => x.value);
  }, formId);
  await abrir(p, 'adm-fac');
  const cuatro = await prep('form-fac');
  r = await cargar(p, 'adm-fac', 'form-fac', { tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000777', tercero: PROV, fecha: hoy, vence: mas(9), categoria: 'Servicios', neto: 100000, iva: 21000 }, { editar: true });
  ver(6, r.ok && r.id && cuatro.join(',') === 'shell,ypf,tolosa,olmos', 'factura recibida repartida entre las cuatro estaciones (con «Grupo» en la barra se proponen las cuatro)', r.mensaje || r.invalido || cuatro);
  S.ids.facRep = r.id;
  d = r.id ? await enBase(`data/erp/facturas/${r.id}`) : null;
  const fi = (d && d.imputacion) || {};
  ver(9, d && Object.keys(fi).length === 4 && cerca(Object.values(fi).reduce((t, x) => t + x.m, 0), 121000) && cerca(Object.values(fi).reduce((t, x) => t + x.p, 0), 100) && cerca(fi.shell.m, 30250), 'los cuatro importes suman el total de la factura ($ 121.000) y los porcentajes 100', d && d.imputacion);
  await p.click('tr:has-text("0001-00000777") .ci-pagar');
  await p.waitForSelector('dialog.ci-dlg form.ci-form');
  const dlg = p.locator('dialog.ci-dlg form.ci-form');
  await dlg.locator('select').selectOption('Cheque');
  const t = dlg.locator('label.ci-chq input'); await t.nth(0).fill(BANCO); await t.nth(1).fill('00077701'); await t.nth(2).fill(mas(20));
  await dlg.locator('button[type=submit]').click();
  await p.waitForSelector('dialog.ci-dlg', { state: 'detached', timeout: 15000 });
  await p.waitForTimeout(600);
  const egrPago = ((await enBase('data/erp/egresos')) || []).find((x) => x.origen_id === S.ids.facRep);
  const facPagada = await enBase(`data/erp/facturas/${S.ids.facRep}`);
  ver(13, egrPago && egrPago.imputacion && Object.keys(egrPago.imputacion).length === 4 && cerca(Object.values(egrPago.imputacion).reduce((t2, x) => t2 + x.m, 0), egrPago.importe), 'el pago de la factura repartida hereda el mismo reparto', egrPago && [egrPago.imputacion, egrPago.importe]);
  ver(13, facPagada.estado === 'Pagada' && facPagada.cheque_numero === '00077701' && facPagada.cheque_fecha === mas(20) && Object.keys(facPagada.imputacion || {}).length === 4 && !((await enBase('data/erp/cheques')) || []).some((x) => String(x.numero) === '00077701'), 'el cheque del pago queda anotado en la factura repartida y no se crea un registro de cheque en el ERP', [facPagada.estado, facPagada.cheque_numero]);

  /* anular → queda a la vista en «Anulados y pendientes» con su motivo → Gerencia o Administrador lo reactiva */
  await envejecer(`data/erp/egresos/${S.ids.egrRep}`); await p.waitForTimeout(500);
  await abrir(p, 'fin-egresos'); await p.waitForTimeout(300);
  const filaRep = p.locator('[data-subpanel="fin-egresos"] tr:has-text("Gasto repartido de prueba")').first();
  ver(8, (await filaRep.locator('button[data-quitar]').getAttribute('data-quitar')) === 'anular', 'pasados los 15 minutos el registro ya no se descarta: se anula');
  await p.evaluate(() => { window.__cf.motivo = 'Se cargó dos veces el mismo gasto'; });
  await filaRep.locator('button[data-quitar]').click(); await p.waitForTimeout(700);
  d = await enBase(`data/erp/egresos/${S.ids.egrRep}`);
  ver(8, d && /^Anulad/.test(d.estado) && d.motivo_anulacion === 'Se cargó dos veces el mismo gasto' && d.estado_previo === 'Pendiente' && d.anulado_por === uid && d.imputacion, 'anular guarda el motivo, quién y el estado anterior; el registro y su reparto no se pierden', d && [d.estado, d.motivo_anulacion, d.estado_previo]);
  await abrir(p, 'adm-datos'); await p.waitForTimeout(400);
  const filaAn = p.locator('#adm-datos tbody[data-draw="anulados"] tr', { hasText: S.ids.egrRep });
  ver(8, (await filaAn.count()) === 1 && /Se cargó dos veces el mismo gasto/.test(await filaAn.textContent()) && /100\.000,00/.test(await filaAn.textContent()), 'Configuración › Anulados y pendientes lo lista con importe, estación y motivo', (await filaAn.count()) ? await filaAn.textContent() : 'no está');
  await p.evaluate(() => { window.__cf.motivo = 'Estaba bien cargado: no era duplicado'; });
  await filaAn.locator('button', { hasText: 'Reactivar' }).click(); await p.waitForTimeout(700);
  d = await enBase(`data/erp/egresos/${S.ids.egrRep}`);
  ver(8, d && d.estado === 'Pendiente' && d.motivo_reactivacion === 'Estaba bien cargado: no era duplicado' && (await filaAn.count()) === 0, 'reactivar lo devuelve a su estado anterior, con motivo, y sale de la lista de anulados', d && [d.estado, d.motivo_reactivacion]);
  await p.evaluate(() => { window.__cf.motivo = 'Motivo de la prueba integral'; });

  /* pendientes de repartir: lo cargado a «Grupo» antes del cambio queda listado, se exporta y se reparte */
  const alta = await fetch(`${FS}/data/erp/egresos/GRUPO-VIEJO-1`, { method: 'PATCH', headers: { ...dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: aCampos({ fecha: mas(-40), concepto: 'Seguro del grupo (carga vieja)', categoria: 'Seguros', medio: 'Transferencia', estacion: 'Grupo', estado: 'Pagado', importe: 80000, creado: `${mas(-40)}T10:00:00.000Z` }) }) });
  await p.waitForFunction(() => (window.dash.data('egresos').data || []).some((x) => x.id === 'GRUPO-VIEJO-1'), null, { timeout: 15000 });
  await abrir(p, 'adm-datos'); await p.waitForTimeout(400);
  const filaSr = p.locator('#adm-datos tbody[data-draw="sin_repartir"] tr', { hasText: 'GRUPO-VIEJO-1' });
  ver(5, alta.ok && (await filaSr.count()) === 1, 'un registro viejo cargado a «Grupo» aparece en la lista de pendientes de repartir', (await filaSr.count()));
  await elegir(['shell']);
  const conShell = (await egresosVistos()).ids.includes('GRUPO-VIEJO-1');
  await elegir([]);
  ver(5, !conShell && (await egresosVistos()).ids.includes('GRUPO-VIEJO-1'), 'mientras no se reparte, cuenta solo en «Grupo» (igual que antes del cambio)');
  await abrir(p, 'adm-datos');
  const csv = await bajar(p, () => p.click('#sr-exportar'));
  const texto = csv.datos.toString('utf8');
  ver(20, /^registros-para-repartir-.*\.csv$/.test(csv.nombre) && /GRUPO-VIEJO-1/.test(texto) && /Seguro del grupo/.test(texto), 'la lista de pendientes de repartir se baja en CSV para entregarla', csv.nombre);
  // repartirlo: se abre en su formulario, se elige «Varias estaciones…» y se guarda
  await filaSr.locator('button', { hasText: 'Repartir' }).click(); await p.waitForTimeout(600);
  const enEdicion = await p.evaluate(() => { const f = document.getElementById('form-egr'); return { rid: f.querySelector('input[name="_rid"]').value, est: f.elements.estacion.value, visible: !f.closest('[hidden]') }; });
  ver(5, enEdicion.rid === 'GRUPO-VIEJO-1' && enEdicion.est === 'Grupo' && enEdicion.visible, '«Repartir» abre el registro en su formulario, con «Grupo» todavía a la vista', enEdicion);
  r = await cargar(p, 'fin-egresos', 'form-egr', { estacion: '__varias' }, { editar: true });
  d = await enBase('data/erp/egresos/GRUPO-VIEJO-1');
  ver(5, r.ok && d && d.imputacion && Object.keys(d.imputacion).length === 4 && cerca(Object.values(d.imputacion).reduce((t3, x) => t3 + x.m, 0), 80000) && cerca(d.importe, 80000), 'al guardarlo repartido entre las cuatro, el importe no cambia y cada estación queda con su parte', r.mensaje || (d && d.imputacion));
  await abrir(p, 'adm-datos'); await p.waitForTimeout(400);
  ver(5, (await filaSr.count()) === 0, 'y sale de la lista de pendientes');

  /* foto de datos (fase 0): contar y sumar por colección, estación y mes, y comparar */
  console.log('24 · foto de datos');
  await abrir(p, 'adm-config'); await p.waitForTimeout(300);
  const msg = async (viejo) => { await p.waitForFunction((v) => { const m = document.querySelector('#vd-msg'); return m && !m.hidden && /ok|err/.test(m.className) && m.textContent !== v; }, viejo || '', { timeout: 60000 }); return p.textContent('#vd-msg'); };
  await p.click('#vd-tomar');
  const m1 = await msg();
  const huella1 = (m1.match(/huella (\w+)/) || [])[1];
  ver(24, /Foto guardada: \d+ registros/.test(m1) && huella1, 'Configuración: «Tomar una foto ahora» cuenta los registros, suma los importes y guarda la foto', m1);
  await p.click('#vd-tomar');
  const m2 = await msg(m1);
  ver(24, /Idéntica a la foto anterior/.test(m2) && (m2.match(/huella (\w+)/) || [])[1] === huella1, 'sin cambios en el medio, la segunda foto es idéntica a la primera (misma huella)', m2);
  // un cambio de importe se nota: colección, estación y mes
  r = await cargar(p, 'fin-egresos', 'form-egr', { fecha: hoy, concepto: 'Gasto posterior a la foto', categoria: 'Servicios', medio: 'Efectivo', estacion: 'Olmos', estado: 'Pendiente', neto: 1234 });
  S.ids.egrFoto = r.id;
  await abrir(p, 'adm-config'); await p.waitForTimeout(300);
  await p.locator('#vd-filas tr').first().locator('button', { hasText: 'Comparar con la base de ahora' }).click();
  await p.waitForFunction(() => { const c = document.querySelector('#vd-dif'); return c && !c.hidden && c.textContent.length > 10; }, null, { timeout: 60000 });
  const dif = await p.textContent('#vd-dif');
  ver(24, /Hay diferencias en 1 celdas/.test(dif) && /egresos/.test(dif) && /Olmos/.test(dif) && /1\.234,00/.test(dif), 'comparar la foto con la base de ahora muestra exactamente qué cambió (egresos · Olmos · el mes · $ 1.234)', dif.slice(0, 260));
  const fotos = (await enBase('fotos')) || [];
  ver(24, fotos.length >= 2 && fotos.every((f) => f.huella && f.celdas_json), 'las fotos quedan guardadas en la base (fuera del repositorio)', fotos.length);
  const tkAdm = await token(p);
  ver(3, (await escribir(`fotos/${fotos[0] ? fotos[0].id : 'x'}`, { huella: 'cambiada' }, tkAdm)) === 403, 'una foto guardada no se puede modificar desde la página (ni siendo Administrador)');
}

/* ============ 24 · respaldo, pérdida de datos y restauración ============ */
async function respaldos(h) {
  const { S, ver, cerca, abrir, enBase, foto, token, FS, dueño } = h; const p = S.p; const { bajar } = util(h);
  console.log('24 · respaldo y restauración');
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' }));
  const COLS = ['egresos', 'facturas', 'cheques', 'pagos_prov', 'ordenes_compra', 'cuentas', 'caja', 'cuentas_banco', 'prestamos', 'lineas_credito', 'planes_fin', 'plan_cuotas', 'proveedores', 'clientes', 'vencimientos', 'contratos', 'tramites', 'legajos', 'extractos', 'extracto_mov', 'conciliacion', 'bancos', 'cheques_estado', 'proyectos'];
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
  const resp = await enBase('sistema/respaldo');
  ver(24, resp && resp.verificado === true && resp.huella && !resp.verificacion, 'el respaldo se vuelve a leer del depósito y se compara con la base: queda marcado como verificado, con su huella', resp && [resp.verificado, resp.verificacion, resp.huella]);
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
  ver(24, perdidas.every((c) => roto[c] === 0) && !cerca(fotoRota.efectivo, fotoAntes.efectivo) && !cerca(fotoRota.consolidado, fotoAntes.consolidado), 'simulación de pérdida: siete colecciones borradas (tres de ellas, de las retiradas y guardadas) y los tableros cambian', [fotoRota.efectivo, fotoRota.consolidado]);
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
  ver(24, antes.prestamos >= 1 && antes.cheques >= 1 && antes.cuentas_banco >= 1 && despues.prestamos === antes.prestamos && despues.cheques === antes.cheques && despues.cuentas_banco === antes.cuentas_banco, 'lo retirado y guardado (préstamos, cheques, cuentas bancarias) también está en el respaldo y vuelve con la restauración', [antes.prestamos, antes.cheques, antes.cuentas_banco]);
  const pmoVuelto = await enBase('data/erp/prestamos/PMO-VIEJO-1');
  ver(24, pmoVuelto && cerca(pmoVuelto.capital, 1200000) && pmoVuelto.banco === 'Banco Viejo Uno', 'un préstamo guardado vuelve con sus datos');
  const distintos = Object.keys(fotoAntes).filter((k) => !cerca(fotoAntes[k], fotoDespues[k]));
  ver(24, distintos.length === 0, 'y los egresos, la caja y los pendientes dan exactamente lo mismo que antes de la pérdida', distintos.map((k) => [k, fotoAntes[k], fotoDespues[k]]));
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
  ver(23, ['egresos', 'facturas', 'caja', 'planes_fin', 'plan_cuotas', 'proveedores', 'clientes', 'cheques', 'prestamos', 'cuentas_banco', 'proyectos'].every((c) => cols.has(c)), 'la auditoría cubre las colecciones financieras, los maestros y también lo retirado y guardado', ['egresos', 'facturas', 'caja', 'planes_fin', 'plan_cuotas', 'proveedores', 'clientes', 'cheques', 'prestamos', 'cuentas_banco', 'proyectos'].filter((c) => !cols.has(c)));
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
  // Cada tanda entra de una sola vez (commit atómico), como una importación real: la página recibe un aviso por tanda.
  // Sembradas de a una (batchWrite), el emulador manda miles de avisos sueltos y se le llena la cola de mensajes.
  for (let i = 0; i < docs.length; i += 400) {
    const r = await fetch(`${FS}:commit`, { method: 'POST', headers: { ...dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: docs.slice(i, i + 400).map(([ruta, d]) => ({ update: { name: `${base}/data/erp/${ruta}`, fields: aCampos(d) } })) }) });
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
  ver(25, cerca(d.pagar, 0) && cerca(d.cobrar, 0) && cerca(d.pendiente, 0) && cerca(d.efectivo, 0), 'y lo ya pagado o cobrado, y los cheques guardados de antes, no mueven los pendientes ni la caja', [d.pagar, d.cobrar, d.pendiente, d.efectivo]);
  const medir = async (emp) => p.evaluate((emp) => { const t = performance.now(); window.dash.setParams({ emp }); ['egresos_todos', 'egresos_resumen', 'egresos_mes', 'egresos_prov', 'alertas', 'notificaciones', 'kpis', 'planes_cuotas', 'caja_saldos'].forEach((id) => window.dash.data(id)); return performance.now() - t; }, emp);
  const tiempos = []; for (const e of ['shell', 'ypf', 'grupo']) { tiempos.push(await medir(e)); await p.waitForTimeout(400); }
  const tCalc = Math.max(...tiempos);
  ver(25, tCalc < 1500, 'cambiar de empresa recalcula egresos, alertas, avisos, indicadores, planes y caja en menos de 1,5 s', Math.round(tCalc));
  const abrirMedido = async (s) => p.evaluate(async (s) => { const t = performance.now(); window.ERP.abrir(null, s, true); await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); return performance.now() - t; }, s);
  await abrir(p, 'adm-tablero'); await p.waitForTimeout(300);
  const tEgr = await abrirMedido('fin-egresos'); await p.waitForTimeout(300);
  const tIni = await p.evaluate(async () => { const t = performance.now(); window.ERP.abrir('dash', null, true); await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); return performance.now() - t; }); await p.waitForTimeout(300);
  const tPla = await abrirMedido('fin-planes'); await p.waitForTimeout(300);
  ver(25, Math.max(tEgr, tIni, tPla) < 2000, 'abrir Egresos, Inicio y Planes de pago tarda menos de 2 s cada una', [tEgr, tIni, tPla].map(Math.round));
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
  S.medidas = { registros_sembrados: docs.length, recalculo_ms: Math.round(tCalc), abrir_egresos_ms: Math.round(tEgr), abrir_inicio_ms: Math.round(tIni), abrir_planes_ms: Math.round(tPla), recarga_ms: tCarga, filas_dibujadas: tabla.filas, memoria_mb: mem };
  console.log('   medidas:', JSON.stringify(S.medidas));
}

module.exports = [edicion, eliminacion, validacion, duplicados, reportes, documentacion, drive, permisos, cimientos, respaldos, auditoria, rendimiento];
