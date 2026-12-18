/**
 * Tercera parte de los bloques de la prueba integral: los maestros de Clientes y Proveedores (fase 4 de la
 * reingeniería). Comprueba, con el sistema entero y datos inventados:
 *   - las fichas anteriores conservan lo que tenían y se marcan «incompletas» hasta que alguien las completa;
 *   - las validaciones de la ficha (cuenta corriente con límite y plazo, CBU con verificador);
 *   - el cambio de CBU: confirmación reforzada con casilla, dato anterior guardado, historial sin el número completo,
 *     y el servidor que lo rechaza si no llega la confirmación;
 *   - una orden de compra pide un proveedor del maestro (se elige de las fichas; no hay texto libre);
 *   - la lista «Sin vincular»: lo que cruza por CUIT, lo que cruza por razón social y lo que no cruza; vincular
 *     agrega el código y no toca el texto de ningún registro;
 *   - el filtro de estación muestra la ficha en cada estación en la que opera.
 */
const cuit = (base) => { const p = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; const s = p.reduce((a, x, i) => a + x * Number(base[i]), 0); let v = 11 - (s % 11); if (v === 11) v = 0; if (v === 10) v = 9; return `${base.slice(0, 2)}-${base.slice(2)}-${v}`; };
// dos CBU inventados con los dígitos verificadores bien calculados
const CBU1 = '0170099220000067797370', CBU2 = '2850590940090418135201';
const aValor = (v) => (v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(aValor) } } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aValor(x)])) } } : { stringValue: String(v) });

async function maestros(h) {
  const { S, ver, cargar, abrir, filas, enBase, espera, FS, dueño, CUADRO, V } = h; const p = S.p;
  console.log('10b · maestros de Clientes y Proveedores');
  const hoy = S.hoy;
  const sembrar = (ruta, datos) => fetch(`${FS}/data/erp/${ruta}`, { method: 'PATCH', headers: { ...dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, aValor(v)])) }) });
  const enviar = (formId) => p.evaluate(async (formId) => {
    const form = document.getElementById(formId);
    const visibles = (sel) => [...form.querySelectorAll(sel)].filter((m) => !m.hidden && getComputedStyle(m).display !== 'none' && m.textContent.trim());
    form.querySelectorAll('.gs-saved, .gs-unsaved').forEach((m) => { m.hidden = true; });
    form.requestSubmit();
    for (let i = 0; i < 100; i++) {
      await new Promise((ok) => setTimeout(ok, 100));
      if (visibles('.gs-saved').length) return { ok: true, mensaje: visibles('.gs-saved')[0].textContent };
      const mal = visibles('.gs-unsaved'); if (mal.length) return { ok: false, mensaje: mal[0].textContent };
      if (window.__cf.modo === 'manual' && document.querySelector('dialog.cf-dlg[open]')) return { ok: null, mensaje: 'cuadro abierto' };
    }
    return { ok: false, mensaje: 'el formulario no respondió' };
  }, formId);
  const poner = (formId, campos) => p.evaluate(({ formId, campos }) => { const f = document.getElementById(formId); for (const [k, v] of Object.entries(campos)) { const x = f.elements[k]; x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); } }, { formId, campos });

  /* lo que el sistema tenía de antes: fichas con el formato anterior y registros con el proveedor escrito a mano */
  const CUIT_V = cuit('3070555111');
  await sembrar('proveedores/PRV-VIEJO', { razon_social: 'Ferretería Anterior SRL', cuit: CUIT_V, rubro: 'Mantenimiento', estacion: 'Grupo', telefono: '221 555 0144', datos_bancarios: 'Banco de Prueba · cuenta corriente 123/4', condiciones: '30 días fecha de factura', estado: 'Activo' });
  await sembrar('clientes/CLI-VIEJO', { razon_social: 'Cliente Anterior SA', cuit: cuit('3070555222'), estacion: 'YPF', telefono: '221 555 0155', condiciones: 'Cuenta corriente a 15 días', notas: [{ fecha: hoy, texto: 'Llamado de seguimiento' }], estado: 'Activo' });
  await sembrar('ordenes_compra/OC-VIEJA-1', { numero: 'OC-9001', fecha: hoy, proveedor: 'FERRETERIA ANTERIOR S.R.L.', estacion: 'Shell', monto: 150000, estado: 'Emitida' });
  await sembrar('ordenes_compra/OC-VIEJA-2', { numero: 'OC-9002', fecha: hoy, proveedor: 'Ferretería (nombre mal escrito)', cuit: CUIT_V, estacion: 'Shell', monto: 90000, estado: 'Emitida' });
  await sembrar('egresos/EG-VIEJO-1', { fecha: hoy, concepto: 'Compra de herramientas', beneficiario: 'Ferretería Anterior SRL', estacion: 'Shell', importe: 40000, neto: 40000, estado: 'Pagado', medio: 'Efectivo' });
  await sembrar('egresos/EG-VIEJO-2', { fecha: hoy, concepto: 'Compra de tornillos', beneficiario: 'ferretería anterior srl', estacion: 'Shell', importe: 12000, neto: 12000, estado: 'Pagado', medio: 'Efectivo' });
  await sembrar('egresos/EG-VIEJO-3', { fecha: hoy, concepto: 'Comisión de mantenimiento de cuenta', beneficiario: 'Banco de Prueba', estacion: 'Shell', importe: 5000, neto: 5000, estado: 'Pagado', medio: 'Débito automático' });
  await sembrar('seguros/SEG-VIEJO-1', { compania: 'Aseguradora Sin Ficha SA', poliza: 'P-9001', ramo: 'Incendio', vigencia_desde: hoy, vigencia_hasta: S.mas(200), prima: 300000, estacion: 'Shell', estado: 'Vigente' });
  await espera(1500);
  const totales0 = { oc: (await enBase('data/erp/ordenes_compra')).reduce((t, r) => t + (Number(r.monto) || 0), 0), eg: (await enBase('data/erp/egresos')).reduce((t, r) => t + (Number(r.importe) || 0), 0) };

  /* fichas anteriores: se ven, se avisan como incompletas y se completan sin perder nada */
  await abrir(p, 'adm-prov'); await espera(600);
  const aviso = await p.evaluate(() => (document.querySelector('#adm-prov .te-incompletas') || {}).textContent || '');
  ver(6, /ficha/.test(aviso) && /incompleta/.test(aviso), 'la lista de proveedores avisa cuántas fichas anteriores están incompletas', aviso);
  await p.evaluate(() => window.ERP.editores.proveedores({ id: 'PRV-VIEJO' })); await espera(400);
  const pre = await p.evaluate(() => { const f = document.getElementById('form-prv'); return { rs: f.elements.razon_social.value, cuit: f.elements.cuit.value, rubros: [...f.querySelectorAll('input[name=rubros]:checked')].map((c) => c.value), condiciones: f.elements.condiciones.value }; });
  ver(7, pre.rs === 'Ferretería Anterior SRL' && pre.rubros.join() === 'Mantenimiento' && pre.condiciones === '30 días fecha de factura', 'editar una ficha anterior la abre con sus datos, con el rubro de antes marcado', pre);
  let r = await cargar(p, 'adm-prov', 'form-prv', { condicion_iva: 'Responsable inscripto', estaciones: ['shell', 'tolosa'], contacto: 'Encargado de ventas' }, { editar: true });
  await espera(600);
  const viejo = await enBase('data/erp/proveedores/PRV-VIEJO');
  ver(7, r.ok && viejo.condicion_iva === 'Responsable inscripto' && viejo.estacion === 'Shell · Tolosa' && viejo.datos_bancarios === 'Banco de Prueba · cuenta corriente 123/4' && viejo.telefono === '221 555 0144' && viejo.condiciones === '30 días fecha de factura' && viejo.cuit === CUIT_V,
    'al completar la ficha no se pierde ningún dato anterior (ni el texto de datos bancarios)', viejo);
  const cliViejo = await enBase('data/erp/clientes/CLI-VIEJO');
  ver(7, cliViejo && Array.isArray(cliViejo.notas) && cliViejo.notas.length === 1 && cliViejo.condiciones === 'Cuenta corriente a 15 días', 'la ficha de un cliente anterior sigue con sus notas y sus condiciones', cliViejo && Object.keys(cliViejo));

  /* validaciones de la ficha del cliente */
  r = await cargar(p, 'adm-cli', 'form-cli', { razon_social: 'Cliente Con Cuenta SA', condicion_iva: 'Responsable inscripto', cuit: cuit('3070555333'), estaciones: ['shell', 'tolosa'], contacto: 'Compras', cta_cte: 'Sí' });
  ver(9, !r.ok && (r.invalido || []).includes('limite_credito') && (r.invalido || []).includes('plazo_pago'), 'un cliente con cuenta corriente no se guarda sin límite de crédito y plazo: el formulario los pide', r.mensaje || r.invalido);
  const sinLimite = await p.evaluate(async (c) => { try { await window.__sg.llamar('guardarTercero')({ maestro: 'clientes', datos: { razon_social: 'Cliente Con Cuenta SA', condicion_iva: 'Responsable inscripto', cuit: c, estaciones: ['shell'], contacto: 'Compras', cta_cte: 'Sí' } }); return 'guardó'; } catch (e) { return `${e.code} · ${e.message}`; } }, cuit('3070555333'));
  ver(9, /failed-precondition/.test(sinLimite) && /límite de crédito/.test(sinLimite), 'y el servidor tampoco lo acepta si se lo llama directo', sinLimite);
  r = await cargar(p, 'adm-cli', 'form-cli', { razon_social: 'Cliente Con Cuenta SA', condicion_iva: 'Responsable inscripto', cuit: cuit('3070555333'), estaciones: ['shell', 'tolosa'], contacto: 'Compras', cta_cte: 'Sí', limite_credito: 900000, plazo_pago: 15, patentes: 'ab 123 cd, AAA111' });
  await espera(500);
  const cliN = r.id ? await enBase(`data/erp/clientes/${r.id}`) : null;
  ver(6, r.ok && cliN && cliN.estacion === 'Shell · Tolosa' && cliN.limite_credito === 900000 && cliN.plazo_pago === 15 && JSON.stringify(cliN.patentes) === JSON.stringify(['AAA111', 'AB123CD']), 'el cliente queda con sus estaciones, su límite, su plazo y sus patentes ordenadas', cliN);
  r = await cargar(p, 'adm-cli', 'form-cli', { razon_social: 'Otro Nombre Mismo Cuit SA', condicion_iva: 'Monotributo', cuit: cuit('3070555333'), estaciones: ['ypf'], contacto: 'X', cta_cte: 'No' });
  ver(10, !r.ok && /ya hay un cliente con ese CUIT/.test(r.mensaje || ''), 'el mismo CUIT no se carga dos veces en el maestro de clientes', r.mensaje);
  await p.keyboard.press('Escape'); await espera(200);
  r = await cargar(p, 'adm-cli', 'form-cli', { razon_social: 'Consumidor Final De Prueba', condicion_iva: 'Consumidor final', estaciones: ['olmos'], contacto: 'El mismo', cta_cte: 'No' });
  ver(6, r.ok, 'un consumidor final se guarda sin CUIT', r.mensaje);
  // el filtro de estación: la ficha aparece en cada estación en la que opera
  const enLista = async (est) => { await abrir(p, 'adm-cli'); await p.evaluate((e) => window.dash.setParams({ est: e }), est); await espera(700); return p.evaluate(() => [...document.querySelectorAll('#tabla-cli tbody tr')].map((tr) => tr.textContent)); };
  const enTolosa = await enLista('Tolosa'), enYpf = await enLista('YPF');
  ver(5, enTolosa.some((t) => /Cliente Con Cuenta SA/.test(t)) && !enYpf.some((t) => /Cliente Con Cuenta SA/.test(t)) && enYpf.some((t) => /Cliente Anterior SA/.test(t)), 'con una estación elegida, la lista muestra los clientes que operan en ella (los de antes, por su estación de siempre)', [enTolosa.length, enYpf.length]);
  await p.evaluate(() => window.dash.setParams({ est: '' })); await espera(400);

  /* proveedor con datos para transferir y cambio de CBU */
  const CUIT_S = cuit('3070555444');
  r = await cargar(p, 'adm-prov', 'form-prv', { razon_social: 'Seguros De Prueba SA', condicion_iva: 'Responsable inscripto', cuit: CUIT_S, rubros: ['Seguros'], estaciones: ['shell', 'ypf', 'tolosa', 'olmos'], contacto: 'Productor', plazo_pago: 15, medio_pago: 'Transferencia', cbu: `${CBU1.slice(0, 21)}9`, titular: 'Seguros De Prueba SA' });
  ver(9, !r.ok && /CBU/.test(r.mensaje || ''), 'un CBU con el dígito verificador equivocado no se guarda', r.mensaje);
  r = await cargar(p, 'adm-prov', 'form-prv', { razon_social: 'Seguros De Prueba SA', condicion_iva: 'Responsable inscripto', cuit: CUIT_S, rubros: ['Seguros'], estaciones: ['shell', 'ypf', 'tolosa', 'olmos'], contacto: 'Productor', plazo_pago: 15, medio_pago: 'Transferencia', cbu: CBU1, titular: 'Seguros De Prueba SA' });
  const prvId = r.id; await espera(500);
  let cf = await CUADRO.ultimo(p);
  ver(6, r.ok && !!prvId && !cf.tilde && /… 7370/.test(cf.texto) && !cf.texto.includes(CBU1), 'el alta con CBU no pide la casilla, y el cuadro muestra solo los últimos cuatro números', cf.texto.slice(0, 400));
  let prv = await enBase(`data/erp/proveedores/${prvId}`);
  ver(6, prv && prv.cbu === CBU1 && prv.estacion === 'Grupo' && JSON.stringify(prv.rubros) === JSON.stringify(['Seguros']) && prv.plazo_pago === 15, 'el proveedor queda con CBU, rubros, estaciones («Grupo» si son las cuatro) y plazo', prv);
  const dupPrv = await p.evaluate(async (c) => { try { await window.__sg.llamar('guardarTercero')({ maestro: 'proveedores', datos: { razon_social: 'Otro Proveedor Mismo Cuit SRL', condicion_iva: 'Responsable inscripto', cuit: c, rubros: ['Seguros'], estaciones: ['shell'], contacto: 'Ventas', plazo_pago: 15, medio_pago: 'Transferencia' } }); return 'guardó'; } catch (e) { return `${e.code} · ${e.message}`; } }, CUIT_S);
  await espera(400); const nPrvCuit = (await filas(p, 'proveedores')).filter((x) => x.cuit === CUIT_S).length;
  ver(10, /already-exists/.test(dupPrv) && /Ya hay un proveedor con ese CUIT/.test(dupPrv) && nPrvCuit === 1, 'el mismo CUIT tampoco se carga dos veces en el maestro de proveedores, ni llamando directo al servidor', [dupPrv, nPrvCuit]);
  await p.evaluate((id) => window.ERP.editores.proveedores({ id }), prvId); await espera(400);
  await poner('form-prv', { cbu: CBU2 });
  await CUADRO.modo(p, 'manual');
  await enviar('form-prv'); await espera(300);
  cf = await p.evaluate(() => { const d = document.querySelector('dialog.cf-dlg[open]'); return d ? { texto: d.innerText, tilde: (d.querySelector('.cf-tilde') || {}).textContent || '' } : null; });
  ver(7, cf && /Lo confirmé con el proveedor/.test(cf.tilde) && /forma más común de desviar un pago/.test(cf.texto) && /… 7370/.test(cf.texto) && /… 5201/.test(cf.texto), 'cambiar el CBU abre la confirmación reforzada: advertencia, dato anterior, dato nuevo y casilla', cf && cf.texto.slice(0, 500));
  await p.click('dialog.cf-dlg .cf-si'); await espera(300);
  ver(7, await p.evaluate(() => !!document.querySelector('dialog.cf-dlg[open]')) && (await enBase(`data/erp/proveedores/${prvId}`)).cbu === CBU1, 'sin marcar la casilla la confirmación no avanza y el CBU no cambia');
  await p.check('dialog.cf-dlg .cf-tilde input'); await p.click('dialog.cf-dlg .cf-si');
  await p.waitForSelector('dialog.cf-dlg', { state: 'detached', timeout: 15000 }).catch(() => {}); await CUADRO.modo(p, 'aceptar'); await espera(1200);
  prv = await enBase(`data/erp/proveedores/${prvId}`);
  ver(7, prv.cbu === CBU2 && Array.isArray(prv.cbu_historial) && prv.cbu_historial.length === 1 && prv.cbu_historial[0].cbu === CBU1, 'con la casilla marcada se guarda, y el CBU anterior queda en la ficha', prv.cbu_historial);
  const sinConf = await p.evaluate(async ({ id, c, cbu }) => { try { await window.__sg.llamar('guardarTercero')({ maestro: 'proveedores', id, datos: { razon_social: 'Seguros De Prueba SA', condicion_iva: 'Responsable inscripto', cuit: c, rubros: ['Seguros'], estaciones: ['shell'], contacto: 'Productor', cbu, titular: 'Otro titular' } }); return 'guardó'; } catch (e) { return e.code || e.message; } }, { id: prvId, c: CUIT_S, cbu: CBU1 });
  ver(3, /failed-precondition/.test(sinConf) && (await enBase(`data/erp/proveedores/${prvId}`)).cbu === CBU2, 'el servidor no cambia un CBU si no llega la confirmación reforzada', sinConf);
  const hist = ((await enBase('data/erp/historial')) || []).filter((x) => x.registro === prvId).map((x) => `${x.accion} · ${x.detalle}`);
  ver(23, hist.some((x) => /… 7370 → … 5201/.test(x)) && !hist.join(' ').includes(CBU1) && !hist.join(' ').includes(CBU2), 'el historial anota el cambio de CBU con los últimos cuatro números, nunca el número completo', hist);
  await p.evaluate((id) => window.ERP.abrirTercero('proveedores', id), prvId); await espera(700);
  const ficha = await p.evaluate(() => (document.querySelector('.cf-panel') || {}).innerText || '');
  ver(6, /Dato anterior para transferir/.test(ficha) && /Rubros/.test(ficha) && /Condición de IVA/.test(ficha), 'la ficha del proveedor muestra los datos nuevos y el dato anterior para transferir', ficha.slice(0, 300));
  await p.keyboard.press('Escape'); await espera(300);

  /* una orden de compra pide un proveedor del maestro */
  // (fase 5) la orden se carga por su ventana y el proveedor se elige entre las fichas activas: no hay texto libre.
  // El atajo «Agregar proveedor», que abría el alta y volvía al formulario de la orden, se retiró con ese formulario: el proveedor se carga antes, en Proveedores.
  await V.boton(p, 'compras-oc', 'Nueva orden de compra');
  const ctl = await p.evaluate(() => { const l = document.querySelector('dialog.lb-dlg[open] .lb-tercero'); return { libre: !!l.querySelector('input:not([type=search])'), opciones: [...l.querySelector('select').options].map((o) => o.text) }; });
  await V.cerrar(p);
  const datosOc = (tercero_id) => ({ fecha: hoy, tercero_id, categoria: 'Servicios', renglones: [{ producto: 'Servicio de prueba para la orden', cantidad: 1, unidad: 'Servicio', precio: 120000 }], estaciones: ['shell'] });
  const sinFicha = await V.servidor(p, 'ordenCompra', { accion: 'guardar', nueva: true, id: 'OC-SINFICHA01', datos: datosOc('PRV-QUE-NO-EXISTE') });
  ver(9, !ctl.libre && ctl.opciones.length > 1 && !ctl.opciones.some((o) => /Proveedor Que No Existe/.test(o)) && !sinFicha.ok && /maestro de proveedores/.test(sinFicha.msg) && !(await enBase('data/erp/ordenes_compra/OC-SINFICHA01')), 'una orden de compra solo acepta un proveedor del maestro: la ventana no deja escribirlo a mano y el servidor rechaza uno que no existe', [ctl.libre, sinFicha]);
  r = await cargar(p, 'adm-prov', 'form-prv', { razon_social: 'Proveedor Que No Existe SRL', condicion_iva: 'Monotributo', cuit: cuit('3070555666'), rubros: ['Servicios'], estaciones: ['shell'], contacto: 'Titular' });
  await espera(1000);
  const nuevoPrv = ((await enBase('data/erp/proveedores')) || []).find((x) => x.razon_social === 'Proveedor Que No Existe SRL') || {};
  ver(4, r.ok && /^PRV-/.test(nuevoPrv.id || ''), 'el proveedor se da de alta en Proveedores', r.mensaje || r.invalido);
  r = await V.orden(p, { tercero: nuevoPrv.id, categoria: 'Servicios', destinos: ['Shell'], renglones: [['Servicio de prueba para la orden', 1, 120000]] });
  const oc = r.doc;
  ver(6, !r.e && oc && oc.tercero_id === nuevoPrv.id && !!oc.cuit && oc.proveedor === 'Proveedor Que No Existe SRL' && oc.monto === 120000 && /^\d{6}$/.test(oc.numero || ''), 'la orden nueva queda con el código, la razón social y el CUIT del proveedor, y con su número', r.e || (oc && { tercero_id: oc.tercero_id, cuit: oc.cuit, numero: oc.numero }));

  /* sin vincular: lo que cruza por CUIT, por razón social y lo que no cruza */
  await abrir(p, 'prov-pend'); await espera(900);
  const pend = await p.evaluate(() => { const T = window.ERP_TERCEROS; const D = (id) => window.dash.data(id).data; return T.pendientes({ ordenes_compra: D('ordenes_compra'), egresos: D('egresos'), seguros: D('seguros') }, D('proveedores')).map((x) => ({ col: x.col, id: x.id, como: x.como, ficha: x.ficha && x.ficha.id })); });
  const de = (id) => pend.find((x) => x.id === id) || {};
  ver(18, de('OC-VIEJA-2').como === 'cuit' && de('OC-VIEJA-2').ficha === 'PRV-VIEJO' && de('OC-VIEJA-1').como === 'nombre' && de('EG-VIEJO-1').como === 'nombre' && de('EG-VIEJO-2').ficha === 'PRV-VIEJO' && de('EG-VIEJO-3').como === 'sin' && de('SEG-VIEJO-1').como === 'sin' && !pend.some((x) => x.id === (oc || {}).id),
    'la lista separa lo que coincide por CUIT, lo que coincide por razón social y lo que no coincide; lo ya vinculado no figura', pend.filter((x) => /VIEJ/.test(x.id)));
  const tabla = await p.evaluate(() => ({ cab: (document.querySelector('#te-pend .te-pend-cab p') || {}).textContent || '', filas: [...document.querySelectorAll('#te-pend tbody tr')].map((tr) => tr.innerText.replace(/\s+/g, ' ')), botones: [...document.querySelectorAll('#te-pend .te-pend-cab button')].map((b) => b.textContent) }));
  ver(19, /sin vincular/.test(tabla.cab) && tabla.filas.some((t) => /2 egresos/.test(t) && /Razón social igual/.test(t)) && tabla.filas.some((t) => /Banco de Prueba/.test(t) && /Proveedor sin vincular/.test(t)) && tabla.botones.some((b) => /coinciden por CUIT/.test(b)) && tabla.botones.some((b) => /Descargar la lista/.test(b)),
    'la pantalla Sin vincular agrupa por nombre, propone el proveedor y ofrece vincular por CUIT y descargar la lista', tabla);
  await p.evaluate(() => [...document.querySelectorAll('#te-pend .te-pend-cab button')].find((b) => /coinciden por CUIT/.test(b.textContent)).click()); await espera(1800);
  // el servidor vincula de a uno: se espera a que el cambio llegue a la base (con el emulador cargado puede tardar)
  const hasta = async (fn) => { for (let i = 0; i < 30; i++) { if (await fn()) return; await espera(500); } };
  await hasta(async () => ((await enBase('data/erp/ordenes_compra/OC-VIEJA-2')) || {}).tercero_id);
  const oc2 = await enBase('data/erp/ordenes_compra/OC-VIEJA-2');
  ver(18, oc2.tercero_id === 'PRV-VIEJO' && oc2.proveedor === 'Ferretería (nombre mal escrito)' && oc2.monto === 90000, 'vincular por CUIT agrega el código del proveedor y no toca el texto ni el importe', oc2);
  await p.evaluate(() => { const tr = [...document.querySelectorAll('#te-pend tbody tr')].find((t) => /2 egresos/.test(t.innerText)); [...tr.querySelectorAll('button')].find((b) => /Vincular los 2/.test(b.textContent)).click(); }); await espera(2200);
  await hasta(async () => ((await enBase('data/erp/egresos/EG-VIEJO-1')) || {}).tercero_id && ((await enBase('data/erp/egresos/EG-VIEJO-2')) || {}).tercero_id);
  const e1 = await enBase('data/erp/egresos/EG-VIEJO-1'), e2 = await enBase('data/erp/egresos/EG-VIEJO-2'), e3 = await enBase('data/erp/egresos/EG-VIEJO-3');
  ver(18, e1.tercero_id === 'PRV-VIEJO' && e2.tercero_id === 'PRV-VIEJO' && e1.beneficiario === 'Ferretería Anterior SRL' && e2.beneficiario === 'ferretería anterior srl' && !e3.tercero_id && e3.beneficiario === 'Banco de Prueba',
    'vincular un grupo une todos sus registros; cada uno conserva el texto tal cual estaba, y lo que no es proveedor queda como estaba', [e1.tercero_id, e2.beneficiario, e3.tercero_id || null]);
  cf = await CUADRO.ultimo(p);
  ver(7, /Vincular con el proveedor/.test(cf.titulo) && /no el CUIT/.test(cf.texto), 'vincular por razón social pasa por el cuadro, con la advertencia de revisar que sea el mismo proveedor', cf.texto.slice(0, 300));
  const totales1 = { oc: (await enBase('data/erp/ordenes_compra')).reduce((t, x) => t + (Number(x.monto) || 0), 0), eg: (await enBase('data/erp/egresos')).reduce((t, x) => t + (Number(x.importe) || 0), 0) };
  ver(11, totales1.eg === totales0.eg && totales1.oc === totales0.oc + (oc ? Number(oc.monto) || 0 : 0), 'vincular no cambia ningún importe: los egresos suman lo mismo y las órdenes solo suman la orden nueva', [totales0, totales1]);
  const hv = ((await enBase('data/erp/historial')) || []).filter((x) => ['OC-VIEJA-2', 'EG-VIEJO-1', 'EG-VIEJO-2'].includes(x.registro) && /Vínculo/.test(x.accion || ''));
  ver(23, hv.length === 3, 'cada vínculo queda en el historial, registro por registro', hv.map((x) => `${x.registro} · ${x.detalle}`));
  await abrir(p, 'adm-prov'); await p.evaluate(() => window.ERP.abrirTercero('proveedores', 'PRV-VIEJO')); await espera(800);
  const fichaV = await p.evaluate(() => (document.querySelector('.cf-panel') || {}).innerText || '');
  ver(18, /OC-VIEJA-2/.test(fichaV) && /EG-VIEJO-1/.test(fichaV), 'los registros vinculados aparecen en la ficha del proveedor aunque el nombre esté escrito distinto', fichaV.slice(-400));
  await p.keyboard.press('Escape'); await espera(300);
  // (fase 5) una orden cargada antes ya no se edita (solo se modifica un borrador nuevo): el servidor la rechaza y la orden vinculada queda como estaba
  const edita = await V.servidor(p, 'ordenCompra', { accion: 'guardar', id: 'OC-VIEJA-2', datos: { ...datosOc('PRV-VIEJO'), observaciones: 'Se retira el lunes' } });
  const oc3 = await enBase('data/erp/ordenes_compra/OC-VIEJA-2');
  ver(18, !edita.ok && /borrador/.test(edita.msg) && oc3.proveedor === 'Ferretería (nombre mal escrito)' && oc3.tercero_id === 'PRV-VIEJO' && oc3.monto === 90000 && oc3.cuit === CUIT_V && !oc3.observaciones,
    'una orden anterior ya vinculada no se modifica: conserva el texto del proveedor, el CUIT, el vínculo y el importe', edita.ok ? oc3 : edita.msg);
  // el historial de un cambio con textos largos no pierde la línea de los datos para transferir
  const largo = 'Observación larga de prueba. '.repeat(10).trim();
  await p.evaluate(async ({ id, largo, cbu, c }) => { await window.__sg.llamar('guardarTercero')({ maestro: 'proveedores', id, confirma_cbu: true, datos: { razon_social: 'Seguros De Prueba SA', condicion_iva: 'Responsable inscripto', cuit: c, rubros: ['Seguros', 'Servicios'], estaciones: ['shell'], contacto: 'Otro productor', plazo_pago: 30, medio_pago: 'Cheque', observaciones: largo, domicilio: largo.slice(0, 120), email: 'seguros@prueba.example', telefono: '221 555 0199', cbu, titular: 'Seguros De Prueba SA' } }); }, { id: prvId, largo, cbu: CBU1, c: CUIT_S });
  await espera(600);
  const hl = ((await enBase('data/erp/historial')) || []).filter((x) => x.registro === prvId).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0] || {};
  ver(23, /^datos para transferir: … \d{4} → … 7370/.test(hl.detalle || '') && !String(hl.detalle).includes(CBU1) && !String(hl.detalle).includes(CBU2), 'en el historial, el cambio de los datos para transferir va primero: un cambio con textos largos no lo deja afuera', (hl.detalle || '').slice(0, 200));
  // descartar una ficha recién cargada: la copia que queda en el historial no lleva el CBU completo
  const descId = await p.evaluate(async ({ c, cbu }) => (await window.__sg.llamar('guardarTercero')({ maestro: 'proveedores', datos: { razon_social: 'Proveedor Para Descartar SRL', condicion_iva: 'Monotributo', cuit: c, rubros: ['Otro'], estaciones: ['shell'], contacto: 'Prueba', cbu, titular: 'Proveedor Para Descartar SRL' } })).id, { c: cuit('3070555777'), cbu: CBU2 });
  await abrir(p, 'adm-prov'); await espera(1200);
  const filaD = p.locator('[data-subpanel="adm-prov"] tr:has-text("Proveedor Para Descartar SRL")');
  const nivelD = await filaD.locator('button[data-quitar]').getAttribute('data-quitar');
  await CUADRO.modo(p, 'aceptar'); await filaD.locator('button[data-quitar]').click(); await espera(1500);
  const bajaD = ((await enBase('data/erp/historial')) || []).filter((x) => x.registro === descId && x.accion === 'Baja').map((x) => x.detalle).join(' ');
  ver(23, nivelD === 'descartar' && (await enBase(`data/erp/proveedores/${descId}`)) === null && bajaD.length > 20 && (/… 5201/.test(bajaD) || !/"cbu"/.test(bajaD)) && !bajaD.includes(CBU2), 'al descartar un proveedor recién cargado, el historial guarda del CBU solo los últimos cuatro números', [nivelD, bajaD.slice(0, 200)]);
}

module.exports = [maestros];
