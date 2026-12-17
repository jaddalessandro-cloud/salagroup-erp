/**
 * Bloques de la prueba integral (los llama tests/integral.cjs en este orden).
 * Cada bloque recibe las mismas herramientas: S (estado compartido), ver(punto, ok, texto, detalle), cargar, foto, delta…
 */
const cuit = (base) => { const p = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; const s = p.reduce((a, x, i) => a + x * Number(base[i]), 0); let v = 11 - (s % 11); if (v === 11) v = 0; if (v === 10) v = 9; return `${base.slice(0, 2)}-${base.slice(2)}-${v}`; };
const PROV = 'Proveedor Integral SA', CLI = 'Cliente Integral SRL', BANCO = 'Banco Prueba Uno';

/* ============ 6 · carga de registros por formulario (maestros y registros sin efecto financiero) ============ */
async function carga(h) {
  const { S, ver, cargar, enBase, espera } = h; const p = S.p;
  console.log('6 · carga por formulario');
  const hoy = S.hoy, mas = S.mas;
  const FORMAS = [
    ['teso-bancos', 'form-ban', { nombre: BANCO }, 'bancos', 'Activa'],
    ['adm-prov', 'form-prv', { razon_social: PROV, cuit: cuit('3071234567'), estacion: 'Shell', telefono: '221 555 0101' }, 'proveedores', 'Activo'],
    ['adm-cli', 'form-cli', { razon_social: CLI, cuit: cuit('3070000002'), estacion: 'Shell', email: 'cliente@prueba.example' }, 'clientes', 'Activo'],
    ['adm-con', 'form-con', { objeto: 'Alquiler de prueba', contraparte: 'Inmobiliaria Prueba', fin: mas(200), monto: 1000 }, 'contratos', 'Vigente'],
    ['adm-con', 'form-seg', { compania: 'Seguros Prueba', vigencia_hasta: mas(120) }, 'seguros', 'Vigente'],
    ['adm-soc', 'form-soc', { descripcion: 'Acta de prueba' }, 'societaria', 'Vigente'],
    ['adm-soc', 'form-tra', { titulo: 'Trámite de prueba', vence: mas(40) }, 'tramites', 'Iniciado'],
    ['adm-venc', 'form-venc', { titulo: 'Vencimiento de prueba', fecha: mas(9), monto: 15000, estacion: 'Shell', tipo: 'Impuesto' }, 'vencimientos', 'Pendiente'],
    ['ope-ot', 'form-ot', { titulo: 'Orden de prueba', fecha: hoy, vence: mas(6) }, 'ordenes_trabajo', 'Pendiente'],
    ['flota-unid', 'form-flota', { dominio: 'AB123CD', vto_vtv: mas(60) }, 'flota', 'Pendiente'],
    ['flota-unid', 'form-mant', { dominio: 'AB123CD', fecha: hoy, estado: 'Programado' }, 'mantenimientos', 'Programado'],
    ['com-opor', 'form-opor', { cliente: CLI, monto: 500000 }, 'oportunidades', 'Pendiente'],
    ['com-precios', 'form-pre', { fecha_vigencia: hoy, precio: 1500 }, 'precios', 'Vigente'],
    ['com-tienda', 'form-tie', { fecha: hoy, importe: 70000 }, 'tienda', 'Registrado'],
    ['rrhh-leg', 'form-legajo', { nombre: 'Persona', apellido: 'De Prueba', fecha_nac: '1990-12-20' }, 'legajos', 'Activo'],
    ['pry-tablero', 'form-pry', { nombre: 'Proyecto de prueba', presupuesto: 100000 }, 'proyectos', 'Planificado'],
    ['teso-acu', 'form-lin', { banco: BANCO, autorizado: 1000000, utilizado: 250000, tipo: 'ACC', estacion: 'Shell' }, 'lineas_credito', 'Vigente'],
    ['caja-ext', 'form-ext', { banco: BANCO, periodo: hoy.slice(0, 7), estacion: 'Shell' }, 'extractos', 'Cargado'],
  ];
  S.ids = {};
  for (const [sec, form, campos, col, estado] of FORMAS) {
    const r = await cargar(p, sec, form, campos);
    ver(6, r.ok && r.id, `${col}: el formulario guarda`, r.mensaje || r.invalido);
    if (!r.id) continue;
    S.ids[col] = r.id;
    const d = await enBase(`data/erp/${col}/${r.id}`);
    const clave = Object.keys(campos)[0];
    ver(6, d && String(d[clave]) === String(campos[clave]), `${col}: quedó en la base con el dato cargado`, d && d[clave]);
    ver(6, d && d.estado === estado, `${col}: estado inicial «${estado}»`, d && d.estado);
    ver(6, d && d.creado_por === S.uid && /^\d{4}-\d\d-\d\dT/.test(d.creado || ''), `${col}: guarda quién y cuándo lo cargó`);
  }
  // la auditoría la escribe el servidor después de cada cambio: se espera a que termine (el primer disparo tarda en arrancar)
  let aud = [];
  for (let i = 0; i < 40; i++) {
    await espera(1500);
    aud = (await enBase('auditoria')) || [];
    if (Object.values(S.ids).every((id) => aud.some((x) => x.registro === id))) break;
  }
  const hist = (await enBase('data/erp/historial')) || [];
  for (const [col, id] of Object.entries(S.ids)) {
    ver(23, hist.some((x) => x.registro === id && x.accion === 'Alta' && x.usuario === S.uid), `historial: alta de ${col} con la persona`);
    // en el emulador el disparador no recibe la identidad de la persona; el autor se comprueba en el sitio publicado
    ver(23, aud.some((x) => x.registro === id && x.coleccion === col && x.accion === 'Alta'), `auditoría del servidor: alta de ${col}`, aud.filter((x) => x.registro === id).length);
  }
}

/* ============ circuito financiero: cada operación se mide por lo que cambia en flujo, posición y consolidado ============ */
/* ---------- ventas por turno: carga en Caja, importe calculado, aviso obligatorio ---------- */
async function turnos(h) {
  const { S, ver, cerca, abrir, filas, enBase, espera, FS, dueño } = h; const p = S.p;
  console.log('6b · ventas por turno');
  const D2 = S.mas(-2), ID = (t, n) => `VF-${D2.replace(/-/g, '')}-SHE-${t}-${n}`;
  const dlg = 'dialog.tu-dlg', campo = (prod, c) => `${dlg} input[data-producto="${prod}"][data-campo="${c}"]`;
  const pend = () => p.evaluate(() => { const b = document.querySelector('.tu-aviso'); const m = b && b.classList.contains('on') ? /faltan? (\d+) turno/.exec(b.textContent) : null; return m ? Number(m[1]) : 0; });
  const motor = () => p.evaluate(() => { const d = new Date(); const f = (x) => (window.dash.data(x).data || []); return window.TURNOS.pendientes(f('ventas_fisicas'), f('config').find((r) => r.id === 'turnos'), `${window.SP_HOY()}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`).length; });
  const guardar = async () => { await p.click(`${dlg} button[type=submit]`); await p.waitForSelector(dlg, { state: 'detached', timeout: 20000 }); await espera(900); };
  const celda = (est, n) => p.locator(`#caja-turnos table.tu-dia tbody tr:has(td.tu-est:text-is("${est}")) td.tu-celda`).nth(n);
  const saldoCaja = async () => JSON.stringify((await filas(p, 'caja_saldos')).map((x) => [x.estacion, x.saldo]).sort());

  await abrir(p, 'caja-ventas');
  ver(15, await p.isVisible('#caja-turnos'), 'Caja muestra el bloque de ventas por turno');
  const caja0 = await saldoCaja();

  // configuración (Administrador): exigir desde anteayer
  await p.click('#caja-turnos details.tu-det-cfg > summary');
  await p.fill('#caja-turnos .tu-cfg-form [name=desde]', D2);
  await p.click('#caja-turnos .tu-cfg-form button[type=submit]'); await espera(1200);
  const cfg = await enBase('data/erp/config/turnos');
  ver(15, cfg && cfg.desde === D2 && cfg.activa === true, 'la configuración de la carga obligatoria se guarda', cfg && cfg.desde);
  const n0 = await pend();
  // anteayer cerraron los tres turnos y ayer al menos dos, en las cuatro estaciones
  ver(15, n0 >= 20 && n0 === await motor(), 'la franja avisa todos los turnos cerrados sin cargar', n0);
  const ins = await p.evaluate(() => [...document.querySelectorAll('[data-tu-pend]')].map((x) => `${x.textContent.trim()}:${x.dataset.tuPend}`));
  ver(15, ins.length >= 2 && ins.every((x) => x.endsWith(`:${n0}`)) && ins.some((x) => x.startsWith('Caja:')) && ins.some((x) => x.startsWith('Ventas por turno')), 'el menú marca Caja y Ventas por turno con la cantidad pendiente', ins.join(' '));
  ver(4, await p.evaluate(() => document.querySelector('.gs-migas').textContent.includes('Caja') && !/Caja\d/.test(document.querySelector('.gs-migas').textContent)), 'la insignia no altera el nombre de la sección');
  await abrir(p, 'fin-egresos');
  ver(15, await p.isVisible('.tu-aviso.on'), 'la franja sigue a la vista en otras secciones');

  // «Cargar ahora» abre el turno pendiente más viejo
  await p.click('.tu-aviso-b'); await p.waitForSelector(`${dlg}[open]`);
  const abierto = await p.evaluate((d) => { const q = (n) => document.querySelector(`${d} [name=${n}]`).value; return [q('fecha'), q('estacion'), q('turno')].join('|'); }, dlg);
  ver(15, abierto === `${D2}|Shell|Mañana`, '«Cargar ahora» abre el turno más atrasado', abierto);
  // validaciones
  await p.click(`${dlg} button[type=submit]`); await espera(200);
  ver(9, /al menos un producto/.test(await p.textContent(`${dlg} .ci-err`)) && await p.isVisible(dlg), 'no guarda un turno vacío');
  await p.fill(campo('Nafta Súper', 'cantidad'), '1000.5'); await p.fill(campo('Nafta Súper', 'precio'), '');
  await p.click(`${dlg} button[type=submit]`); await espera(200);
  ver(9, /Nafta Súper: falta el precio por litro/.test(await p.textContent(`${dlg} .ci-err`)), 'no guarda una cantidad sin precio');
  await p.fill(campo('Nafta Súper', 'precio'), '1499.9');
  // si la estación no vendió GNC antes, se agrega desde «+ Agregar otro producto»
  if (!await p.$(campo('GNC', 'cantidad'))) {
    await p.selectOption(`${dlg} select.tu-mas`, 'GNC');
    ver(9, !!await p.$(campo('GNC', 'cantidad')), 'un producto que la estación no tenía se agrega desde la lista');
  }
  await p.fill(campo('GNC', 'cantidad'), '200'); await p.fill(campo('GNC', 'precio'), '700.25');
  await p.fill(`${dlg} [name=responsable]`, 'Carla Méndez');
  const pant = await p.evaluate((d) => ({ sup: document.querySelector(`${d} input[data-producto="Nafta Súper"]`).closest('tr').querySelector('.tu-imp').textContent, tot: document.querySelector(`${d} .tu-total`).textContent, pie: document.querySelector(`${d} tfoot`).textContent }), dlg);
  ver(11, pant.sup.replace(/\s/g, '') === '$1.500.649,95' && pant.tot.replace(/\s/g, '') === '$1.640.699,95', 'el importe y el total se calculan solos al escribir', pant);
  ver(11, /1\.000,5 litros/.test(pant.pie) && /200 m³/.test(pant.pie), 'el total separa litros de m³', pant.pie);
  await guardar();
  const sup = await enBase(`data/erp/ventas_fisicas/${ID('M', '01')}`), gnc = await enBase(`data/erp/ventas_fisicas/${ID('M', '09')}`);
  ver(6, sup && sup.fecha === D2 && sup.estacion === 'Shell' && sup.turno === 'Mañana' && sup.producto === 'Nafta Súper' && sup.cantidad === 1000.5 && sup.precio === 1499.9 && sup.unidad === 'Litros' && sup.estado === 'Registrado' && sup.responsable === 'Carla Méndez', 'el turno queda en la base, una fila por producto', sup);
  ver(11, sup && cerca(sup.importe, 1500649.95) && gnc && cerca(gnc.importe, 140050) && gnc.unidad === 'm³', 'importe guardado = cantidad × precio');
  ver(6, sup && sup.creado_por === S.uid && /^\d{4}-\d\d-\d\dT/.test(sup.creado || ''), 'guarda quién y cuándo cargó el turno');
  S.ids.ventas_fisicas = ID('M', '01');
  ver(15, await pend() === n0 - 1, 'al cargar el turno baja el aviso', await pend());
  ver(15, await saldoCaja() === caja0, 'la venta del turno no mueve el saldo de caja');

  // corregir: mismo registro, nada duplicado
  await abrir(p, 'caja-ventas');
  await p.fill('#caja-turnos .tu-nav input[type=date]', D2); await p.dispatchEvent('#caja-turnos .tu-nav input[type=date]', 'change'); await espera(500);
  ver(15, /Cargado/.test(await celda('Shell', 0).textContent()) && /Falta cargar/.test(await celda('Shell', 1).textContent()) && /Falta cargar/.test(await celda('YPF', 0).textContent()), 'el cuadro del día marca lo cargado y lo que falta');
  ver(15, /1\.000,5 l/.test(await celda('Shell', 0).textContent()) && /1\.640\.700/.test(await celda('Shell', 0).textContent()), 'el cuadro muestra litros e importe del turno', await celda('Shell', 0).textContent());
  await celda('Shell', 0).locator('button').click(); await p.waitForSelector(`${dlg}[open]`);
  ver(7, /Corregir/.test(await p.textContent(`${dlg} h3`)) && await p.inputValue(campo('Nafta Súper', 'cantidad')) === '1000.5' && await p.inputValue(campo('GNC', 'precio')) === '700.25' && await p.inputValue(`${dlg} [name=responsable]`) === 'Carla Méndez', 'al corregir, la ventana trae lo cargado');
  await p.fill(campo('Nafta Súper', 'cantidad'), '900'); await p.fill(campo('GNC', 'cantidad'), '');
  await guardar();
  const sup2 = await enBase(`data/erp/ventas_fisicas/${ID('M', '01')}`);
  ver(7, sup2 && sup2.cantidad === 900 && cerca(sup2.importe, 1349910) && sup2.creado === sup.creado && sup2.modificado > sup.modificado, 'la corrección actualiza el mismo registro y recalcula el importe', sup2 && [sup2.cantidad, sup2.importe]);
  ver(7, (await enBase(`data/erp/ventas_fisicas/${ID('M', '09')}`)) === null, 'el producto que se vació se da de baja');
  const delTurno = ((await enBase('data/erp/ventas_fisicas')) || []).filter((r) => r.fecha === D2 && r.estacion === 'Shell' && r.turno === 'Mañana');
  ver(10, delTurno.length === 1, 'el mismo turno no queda cargado dos veces', delTurno.map((r) => r.id));
  const hist = (await enBase('data/erp/historial')) || [];
  ver(23, hist.some((x) => x.registro === ID('M', '01') && x.accion === 'Alta' && x.usuario === S.uid) && hist.some((x) => x.registro === ID('M', '01') && x.accion === 'Modificación' && /cantidad: 1000.5 → 900/.test(x.detalle)) && hist.some((x) => x.registro === ID('M', '09') && x.accion === 'Baja'), 'historial: alta, corrección y baja del turno');

  // turno sin ventas
  await celda('Shell', 1).locator('button').click(); await p.waitForSelector(`${dlg}[open]`);
  ver(11, await p.inputValue(campo('Nafta Súper', 'precio')) === '1499.9', 'el precio se propone con el del último turno cargado', await p.inputValue(campo('Nafta Súper', 'precio')));
  await p.check(`${dlg} [name=sin_ventas]`); await guardar();
  const sv = await enBase(`data/erp/ventas_fisicas/${ID('T', '00')}`);
  ver(6, sv && sv.sin_ventas === true && sv.cantidad === 0 && sv.importe === 0, 'un turno sin ventas queda registrado como tal', sv);
  ver(15, await pend() === n0 - 2, 'el turno sin ventas también cuenta como cargado', await pend());

  // una sola fuente: Operativo y Comercial leen lo mismo, con el precio del turno
  await p.evaluate(({ a, b }) => window.dash.setParams({ fecha_desde: a, fecha_hasta: b }), { a: S.mas(-40), b: S.hoy }); await espera(300);
  // una cantidad sin turno ni precio (carga anterior a esta función) toma el precio vigente de Precios
  await fetch(`${FS}/data/erp/ventas_fisicas?documentId=VF-PREVIA`, { method: 'POST', headers: { ...dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { fecha: { stringValue: S.hoy }, estacion: { stringValue: 'Shell' }, producto: { stringValue: 'Nafta Súper' }, cantidad: { integerValue: '1000' }, unidad: { stringValue: 'Litros' }, estado: { stringValue: 'Registrado' } } }) });
  await espera(1500);
  const vc = await filas(p, 'ventas_calc'), res = await filas(p, 'vf_resumen');
  const delT = vc.find((r) => r.id === ID('M', '01')), previa = vc.find((r) => r.id === 'VF-PREVIA');
  ver(11, delT && delT.precio === 1499.9 && cerca(delT.importe, 1349910), 'Comercial valoriza el turno con su propio precio', delT);
  ver(11, previa && previa.precio === 1500 && cerca(previa.importe, 1500000), 'una cantidad sin precio propio sigue tomando el precio vigente', previa);
  ver(10, !vc.some((r) => r.producto === 'Sin ventas') && !res.some((r) => r.producto === 'Sin ventas'), 'el turno sin ventas no aparece como producto');
  const shell = res.find((r) => r.estacion === 'Shell' && r.producto === 'Nafta Súper');
  ver(10, shell && cerca(shell.cantidad, 1900), 'Operativo suma cada cantidad una sola vez', shell && shell.cantidad);
  // «Editar» en la tabla de Operativo abre el turno entero (o el día completo, si la carga es anterior)
  await abrir(p, 'ope-per');
  ver(6, !(await p.$('#form-vf')) && await p.isVisible('#ope-turnos'), 'Operativo ya no tiene un segundo formulario de cantidades');
  await p.locator(`#tabla-vf tr[data-key="VF-PREVIA"] button[title="Editar"]`).click(); await p.waitForSelector(`${dlg}[open]`);
  ver(7, await p.inputValue(`${dlg} [name=turno]`) === '' && await p.inputValue(campo('Nafta Súper', 'cantidad')) === '1000', 'la carga anterior se corrige como «día completo»');
  await p.click(`${dlg} .cf-x`); await p.waitForSelector(dlg, { state: 'detached' });
  // la campana lleva el mismo aviso
  const notif = (await filas(p, 'notificaciones')).filter((n) => n.evento === 'turnos');
  ver(15, notif.length === 4 && notif.every((n) => n.ir === 'caja-ventas' && n.prioridad === 'Crítica' && n.obligatoria), 'la campana avisa los turnos sin cargar de cada estación', notif.map((n) => n.titulo));
}

async function circuito(h) {
  const { S, ver, cerca, cargar, abrir, filas, foto, delta, enBase } = h; const p = S.p;
  console.log('11-18 · circuito financiero, sin contar dos veces');
  const hoy = S.hoy, mas = S.mas;
  let f = await foto(p);
  const paso = async (texto, esperado, punto = 18) => {
    const g = await foto(p); const d = delta(f, g); f = g;
    for (const [k, v] of Object.entries(esperado)) ver(punto, cerca(d[k], v), `${texto}: ${k} cambia ${v}`, d[k]);
    return d;
  };
  const estado = (ds, id, nuevo, extra) => p.evaluate(async ({ ds, id, nuevo, extra }) => { const fila = window.dash.data(ds).data.find((r) => r.id === id); await window.ERP.cambiarEstado(ds, fila, nuevo, extra || {}); }, { ds, id, nuevo, extra }).then(() => p.waitForTimeout(400));
  const pagarFactura = async (numero, medio, cheque) => {
    await abrir(p, 'adm-fac'); await p.waitForTimeout(300);
    await p.click(`tr:has-text("${numero}") .ci-pagar`);
    await p.waitForSelector('dialog.ci-dlg form.ci-form');
    const d = p.locator('dialog.ci-dlg form.ci-form');
    await d.locator('select').selectOption(medio);
    if (cheque) { const t = d.locator('label.ci-chq input'); await t.nth(0).fill(BANCO); await t.nth(1).fill(cheque.numero); await t.nth(2).fill(cheque.fecha); }
    await d.locator('button[type=submit]').click();
    await p.waitForSelector('dialog.ci-dlg', { state: 'detached', timeout: 15000 }).catch(async () => { throw new Error(`el pago de ${numero} no cerró: ${await p.locator('dialog.ci-dlg .ci-err').textContent()} · ${await p.evaluate(() => { const f = document.querySelector('dialog.ci-dlg form.ci-form'); return f ? `válido=${f.checkValidity()} botón=${f.querySelector('button[type=submit]').disabled ? 'ocupado' : 'libre'} campos=${[...f.querySelectorAll('input,select')].map((i) => `${i.value}${i.validationMessage ? `(${i.validationMessage})` : ''}`).join('|')}` : 'sin formulario'; })} · ${(h.errores || []).slice(-3).join(' / ')}`); });
    await p.waitForTimeout(500);
  };

  /* bancos y caja */
  let r = await cargar(p, 'caja-bancos', 'form-bco', { banco: BANCO, cuenta: 'CC 100/1', estacion: 'Shell', saldo_disponible: 1000000, fecha_actualizacion: hoy });
  ver(16, r.ok, 'cuenta bancaria de Shell', r.mensaje || r.invalido); S.ids.bco = r.id;
  await paso('saldo bancario', { bancos: 1000000, saldo0: 1000000, saldoFin: 1000000, neta: 1000000, egr: 0, ing: 0 }, 16);
  r = await cargar(p, 'caja-bancos', 'form-bco', { banco: BANCO, cuenta: 'CC 200/2', estacion: 'YPF', saldo_disponible: 400000, fecha_actualizacion: hoy });
  await paso('segunda cuenta', { bancos: 400000 }, 16);
  // el mismo banco y cuenta con un saldo más nuevo reemplaza al anterior: no se suman los dos
  r = await cargar(p, 'caja-bancos', 'form-bco', { banco: BANCO, cuenta: 'CC 200/2', estacion: 'YPF', saldo_disponible: 450000, fecha_actualizacion: mas(1) });
  await paso('actualización de saldo de la misma cuenta (cuenta el último, no los dos)', { bancos: 50000 }, 16);

  for (const [tipo, sentido, importe] of [['Saldo inicial', 'Entrada', 100000], ['Ingreso', 'Entrada', 50000], ['Egreso', 'Salida', 20000]]) {
    r = await cargar(p, 'teso-caja', 'form-caja', { fecha: hoy, estacion: 'Shell', tipo, sentido, importe, concepto: `${tipo} de prueba` });
    ver(15, r.ok, `caja: ${tipo}`, r.mensaje || r.invalido); S.ids[`caja_${tipo}`] = r.id;
  }
  const cs = (await filas(p, 'caja_saldos')).find((x) => x.estacion === 'Shell') || {};
  ver(15, cerca(cs.saldo, 130000), 'saldo de caja = saldo inicial + ingresos − egresos', cs.saldo);
  ver(15, cerca(cs.ingresos, 50000) && cerca(cs.egresos, 20000), 'ingresos y egresos de caja por separado', [cs.ingresos, cs.egresos]);
  // los movimientos de caja ya están en el saldo de caja: se ven como realizados pero no mueven otra vez el saldo final
  await paso('caja', { efectivo: 130000, ing_real: 50000, egr_real: 20000, saldoFin: 130000, neta: 130000 }, 15);
  r = await cargar(p, 'teso-caja', 'form-caja', { fecha: hoy, estacion: 'Shell', tipo: 'Depósito en banco', sentido: 'Salida', importe: 10000, concepto: 'Depósito de prueba' });
  await paso('depósito de caja en el banco (sale de caja y no es un gasto)', { efectivo: -10000, egr: 0, ing: 0 }, 15);
  r = await cargar(p, 'teso-caja', 'form-caja', { fecha: hoy, estacion: 'Shell', tipo: 'Retiro', sentido: 'Salida', importe: 5000, concepto: 'Retiro que se anula' });
  await paso('retiro', { efectivo: -5000, egr_real: 5000, saldoFin: -5000 }, 15);
  await estado('caja', r.id, 'Anulado', { motivo_anulacion: 'prueba integral' });
  await paso('retiro anulado: vuelve el saldo y sale del flujo', { efectivo: 5000, egr_real: -5000, saldoFin: 5000 }, 15);

  /* egresos */
  r = await cargar(p, 'fin-egresos', 'form-egr', { fecha: hoy, concepto: 'Servicio de prueba', categoria: 'Servicios', beneficiario: PROV, medio: 'Transferencia', banco: BANCO, estacion: 'Shell', estado: 'Pagado', neto: 100000, iva: 21000 });
  ver(6, r.ok && r.id, 'egreso pagado', r.mensaje || r.invalido); S.ids.egr1 = r.id;
  const e1 = await enBase(`data/erp/egresos/${r.id}`);
  ver(11, e1 && cerca(e1.importe, 121000) && cerca(e1.impuestos, 21000), 'total = subtotal + impuestos', e1 && [e1.importe, e1.impuestos]);
  await paso('egreso pagado', { egr_real: 121000, egr_proy: 0, consolidado: 121000, consolidadoN: 1, pagar: 0, saldoFin: -121000 });
  r = await cargar(p, 'fin-egresos', 'form-egr', { fecha: mas(10), concepto: 'Honorarios de prueba', categoria: 'Honorarios', medio: 'Transferencia', estacion: 'YPF', estado: 'Pendiente', neto: 50000 });
  S.ids.egr2 = r.id;
  await paso('egreso pendiente', { egr_proy: 50000, egr_real: 0, consolidado: 50000, pagar: 50000, neta: -50000 });
  r = await cargar(p, 'fin-egresos', 'form-egr', { fecha: hoy, concepto: 'Mantenimiento de prueba', categoria: 'Mantenimiento', medio: 'Efectivo', estacion: 'Tolosa', estado: 'Pagado', neto: 30000 });
  S.ids.egr3 = r.id;
  await paso('egreso de Tolosa', { egr_real: 30000, consolidado: 30000 });

  /* factura recibida → pago por transferencia → un solo egreso */
  r = await cargar(p, 'adm-fac', 'form-fac', { tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000101', tercero: PROV, fecha: hoy, vence: mas(5), categoria: 'Servicios', estacion: 'Shell', neto: 200000, iva: 42000 });
  ver(6, r.ok && r.id, 'factura recibida', r.mensaje || r.invalido); S.ids.fac1 = r.id;
  await paso('factura recibida pendiente', { egr_proy: 242000, consolidado: 242000, consolidadoN: 1, pagar: 242000 });
  await pagarFactura('0001-00000101', 'Transferencia');
  let egresos = (await enBase('data/erp/egresos')).filter((x) => x.origen_id === S.ids.fac1);
  ver(18, egresos.length === 1 && cerca(egresos[0].importe, 242000) && egresos[0].estado === 'Pagado', 'pagar la factura deja un solo egreso por el total', egresos.length);
  ver(18, (await enBase(`data/erp/facturas/${S.ids.fac1}`)).estado === 'Pagada', 'la factura queda pagada');
  await paso('pago de la factura (pasa de proyectado a realizado, no se suma otra vez)', { egr: 0, egr_proy: -242000, egr_real: 242000, consolidado: 0, consolidadoN: 0, pagar: -242000 });
  await abrir(p, 'adm-fac'); await p.waitForTimeout(300);
  ver(10, (await p.locator('tr:has-text("0001-00000101") .ci-pagar').count()) === 0, 'una factura pagada no ofrece pagarla otra vez');

  /* cuenta corriente que repite la factura: no se suma */
  r = await cargar(p, 'fin-ctas', 'form-cuentas', { tipo: 'Pagar', tercero: PROV, comprobante: 'Factura A 0001-00000101', estacion: 'Shell', fecha: hoy, vencimiento: mas(5), neto: 242000 });
  ver(6, r.ok && r.id, 'cuenta a pagar', r.mensaje || r.invalido); S.ids.ctaRepite = r.id;
  await paso('cuenta a pagar que repite una factura ya cargada', { egr: 0, pagar: 0, neta: 0 }, 10);

  /* factura recibida → pago con cheque → egreso + cheque = un solo movimiento */
  r = await cargar(p, 'adm-fac', 'form-fac', { tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000102', tercero: PROV, fecha: hoy, vence: mas(6), categoria: 'Compras', estacion: 'Shell', neto: 50000, iva: 10500 });
  S.ids.fac2 = r.id;
  await paso('segunda factura recibida', { egr_proy: 60500, consolidado: 60500, pagar: 60500 });
  await pagarFactura('0001-00000102', 'Cheque', { numero: '5001', fecha: mas(8) });
  egresos = (await enBase('data/erp/egresos')).filter((x) => x.origen_id === S.ids.fac2);
  let cheques = (await enBase('data/erp/cheques')).filter((x) => x.factura_id === S.ids.fac2);
  ver(13, egresos.length === 1 && cheques.length === 1 && cheques[0].estado === 'Emitido' && cheques[0].fecha_pago === mas(8), 'pagar con cheque deja el egreso y el cheque emitido, vinculados a la factura', [egresos.length, cheques.length]);
  S.ids.chqFac = cheques[0] && cheques[0].id;
  await paso('pago con cheque: el flujo lo cuenta una sola vez (el cheque, en su fecha)', { egr: 0, consolidado: 0, consolidadoN: 0, pagar: -60500, emitidos: 60500 });
  await estado('cheques_reg', S.ids.chqFac, 'Debitado / Pagado');
  await paso('el cheque debita: sigue contado una vez', { egr: 0, egr_real: 60500, egr_proy: -60500, emitidos: -60500, consolidado: 0 });

  /* orden de compra → factura → pago: una sola vez en el consolidado */
  r = await cargar(p, 'compras-oc', 'form-oc', { numero: 'OC-INT-1', fecha: hoy, proveedor: PROV, estacion: 'Shell', categoria: 'Insumos', concepto: 'Insumos de prueba', fecha_pago: mas(12), neto: 500000 });
  ver(6, r.ok && r.id, 'orden de compra', r.mensaje || r.invalido); S.ids.oc = r.id;
  await paso('orden de compra pendiente', { egr_proy: 500000, consolidado: 500000, consolidadoN: 1, pagar: 500000 });
  await abrir(p, 'compras-oc'); await p.waitForTimeout(300);
  await p.click('tr:has-text("OC-INT-1") .ci-fac'); await p.waitForTimeout(600);
  r = await cargar(p, 'adm-fac', 'form-fac', { numero: '0001-00000103', vence: mas(12) }, { editar: true });
  ver(6, r.ok && r.id, 'factura registrada desde la orden de compra', r.mensaje || r.invalido); S.ids.fac3 = r.id;
  const f3 = r.id ? await enBase(`data/erp/facturas/${r.id}`) : null;
  ver(18, f3 && f3.oc_id === S.ids.oc && cerca(f3.total, 500000), 'la factura queda vinculada a la orden y con su importe', f3 && [f3.oc_id, f3.total]);
  await paso('factura de la orden: no se suma a la orden', { egr: 0, consolidado: 0, consolidadoN: 0, pagar: 0 });
  await pagarFactura('0001-00000103', 'Transferencia');
  const pagos = (await enBase('data/erp/pagos_prov')).filter((x) => x.factura_id === S.ids.fac3);
  ver(18, pagos.length === 1 && cerca(pagos[0].importe, 500000) && pagos[0].oc_id === S.ids.oc, 'pagar la factura de una orden deja un solo pago de la orden', pagos.length);
  ver(18, (await enBase('data/erp/egresos')).filter((x) => x.origen_id === S.ids.fac3).length === 0, 'y no genera además un egreso');
  const oc = (await filas(p, 'oc_saldos')).find((x) => x.id === S.ids.oc) || {};
  ver(18, oc.estado === 'Pagada' && cerca(oc.saldo, 0), 'la orden queda pagada y sin saldo', [oc.estado, oc.saldo]);
  await paso('pago de la orden (orden + factura + pago = un solo movimiento)', { egr: 0, egr_proy: -500000, egr_real: 500000, consolidado: 0, consolidadoN: 0, pagar: -500000 });

  /* cobros */
  r = await cargar(p, 'fin-ctas', 'form-cuentas', { tipo: 'Cobrar', tercero: CLI, comprobante: 'Saldo inicial', estacion: 'Shell', fecha: hoy, vencimiento: mas(15), neto: 80000 });
  S.ids.cta = r.id;
  await paso('cuenta a cobrar', { ing_proy: 80000, cobrar: 80000, neta: 80000 });
  r = await cargar(p, 'adm-fac', 'form-fac', { tipo: 'Emitida', comprobante: 'Factura A', numero: '0002-00000201', tercero: CLI, fecha: hoy, vence: mas(7), categoria: 'Ventas', estacion: 'Shell', neto: 300000, iva: 63000 });
  ver(6, r.ok && r.id, 'factura emitida', r.mensaje || r.invalido); S.ids.fac4 = r.id;
  await paso('factura emitida pendiente', { ing_proy: 363000, cobrar: 363000, egr: 0, consolidado: 0 });
  await pagarFactura('0002-00000201', 'Cheque', { numero: '7001', fecha: mas(9) });
  cheques = (await enBase('data/erp/cheques')).filter((x) => x.factura_id === S.ids.fac4);
  ver(13, cheques.length === 1 && cheques[0].direccion === 'Recibido' && cheques[0].estado === 'Pendiente de cobro', 'cobrar con cheque deja el cheque recibido en cartera', cheques.length);
  S.ids.chqCobro = cheques[0] && cheques[0].id;
  await paso('cobro con cheque: la factura sale y entra el cheque (una sola vez)', { ing: 0, cobrar: -363000, cartera: 363000, neta: 0 });
  await estado('cheques_reg', S.ids.chqCobro, 'Acreditado');
  await paso('el cheque se acredita: sigue contado una vez', { ing: 0, ing_real: 363000, ing_proy: -363000, cartera: -363000 });
  r = await cargar(p, 'adm-fac', 'form-fac', { tipo: 'Emitida', comprobante: 'Factura B', numero: '0002-00000202', tercero: CLI, fecha: hoy, vence: mas(20), categoria: 'Ventas', estacion: 'YPF', neto: 100000 });
  S.ids.fac5 = r.id;
  await paso('factura emitida de YPF', { ing_proy: 100000, cobrar: 100000 });

  /* cheques cargados a mano */
  r = await cargar(p, 'fin-chcal', 'form-cheque', { direccion: 'Emitido', estado: 'Emitido', empresa: 'Shell (DSB)', banco: BANCO, cuenta: 'CC 100/1', tipo: 'E-Cheq', numero: '5002', beneficiario: PROV, importe: 70000, fecha_emision: hoy, fecha_pago: mas(20) });
  ver(13, r.ok && r.id, 'cheque emitido', r.mensaje || r.invalido); S.ids.chq1 = r.id;
  await paso('cheque emitido', { egr_proy: 70000, emitidos: 70000, neta: -70000, consolidado: 0 }, 13);
  r = await cargar(p, 'fin-chcal', 'form-cheque', { direccion: 'Emitido', estado: 'Planificado', empresa: 'Shell (DSB)', banco: BANCO, beneficiario: PROV, importe: 10000, fecha_pago: mas(30), _repetir: 3, _cada: 30 });
  ver(13, r.ok && r.ids.length === 3, 'serie de tres cheques planificados en una sola carga', r.ids.length || r.mensaje);
  const serie = (await enBase('data/erp/cheques')).filter((x) => r.ids.includes(x.id)).map((x) => x.fecha_pago).sort();
  ver(13, JSON.stringify(serie) === JSON.stringify([mas(30), mas(60), mas(90)]), 'la serie vence cada 30 días', serie);
  await paso('serie de cheques planificados', { egr_proy: 30000, comp90: 30000, emitidos: 0 }, 13);
  r = await cargar(p, 'fin-chcal', 'form-cheque', { direccion: 'Recibido', estado: 'Pendiente de cobro', empresa: 'Shell (DSB)', banco: BANCO, tipo: 'Físico', numero: '9001', beneficiario: CLI, cuit: cuit('3070000002'), importe: 90000, fecha_emision: hoy, fecha_pago: mas(12) });
  ver(13, r.ok && r.id, 'cheque recibido', r.mensaje || r.invalido); S.ids.chq2 = r.id;
  await paso('cheque recibido en cartera', { ing_proy: 90000, cartera: 90000 }, 13);
  await estado('cheques_reg', S.ids.chq2, 'Rechazado');
  await paso('cheque rechazado: deja de contarse', { ing_proy: -90000, cartera: -90000 }, 13);
  S.f = f;
}


/* ============ 14 · préstamos: cuadro, pago de cuota con su egreso, anulación ============ */
async function deuda(h) {
  const { S, ver, cerca, cargar, foto, delta, enBase } = h; const p = S.p;
  console.log('14 · préstamos');
  const hoy = S.hoy, mas = S.mas;
  let f = await foto(p);
  const paso = async (texto, esperado, punto = 14) => { const g = await foto(p); const d = delta(f, g); f = g; for (const [k, v] of Object.entries(esperado)) ver(punto, cerca(d[k], v), `${texto}: ${k} cambia ${v}`, d[k]); return d; };
  const boton = async (texto) => { await p.locator(`[data-draw="pmo_ficha"] button:has-text("${texto}")`).first().click(); };
  const confirmar = async () => { await p.waitForSelector('dialog.ci-dlg'); await p.locator('dialog.ci-dlg button[type=submit]').click(); await p.waitForSelector('dialog.ci-dlg', { state: 'detached', timeout: 15000 }); await p.waitForTimeout(500); };

  // el motor, contra las fórmulas de manual (capital 1.200.000, 12 cuotas mensuales, TNA 60 %, base 30/360)
  const motor = await p.evaluate((primer) => {
    const base = { capital: 1200000, cuotas_n: 12, tna: 60, frecuencia: 'Mensual', base: '30/360', primer_vencimiento: primer, moneda: 'ARS' };
    const c = (sistema) => window.PMO.cuadro({ ...base, sistema }, 'original');
    const campos = Object.keys(c('Francés')[0]);
    return { campos, fr: c('Francés'), al: c('Alemán'), am: c('Americano') };
  }, mas(2));
  const cuotaDe = (x) => x.cuota != null ? x.cuota : x.total != null ? x.total : (x.capital || x.amortizacion || 0) + (x.interes || 0);
  const amortDe = (x) => x.amortizacion != null ? x.amortizacion : x.capital;
  const francesa = 1200000 * 0.05 / (1 - 1.05 ** -12);
  ver(11, motor.fr.length === 12 && motor.fr.every((x) => Math.abs(cuotaDe(x) - francesa) < 0.02), 'sistema francés: cuota fija = C·i / (1 − (1+i)^−n)', [motor.campos, cuotaDe(motor.fr[0]), francesa]);
  ver(11, Math.abs(motor.fr.reduce((a, x) => a + amortDe(x), 0) - 1200000) < 0.05, 'sistema francés: las amortizaciones suman el capital');
  ver(11, motor.al.every((x) => Math.abs(amortDe(x) - 100000) < 0.01) && Math.abs(cuotaDe(motor.al[0]) - 160000) < 0.01 && Math.abs(cuotaDe(motor.al[11]) - 105000) < 0.01, 'sistema alemán: amortización constante e interés sobre saldo', [cuotaDe(motor.al[0]), cuotaDe(motor.al[11])]);
  ver(11, Math.abs(cuotaDe(motor.am[0]) - 60000) < 0.01 && Math.abs(cuotaDe(motor.am[11]) - 1260000) < 0.01, 'sistema americano: solo interés y el capital al final', [cuotaDe(motor.am[0]), cuotaDe(motor.am[11])]);

  let r = await cargar(p, 'teso-prest', 'form-pmo', { banco: BANCO, estacion: 'Shell', descripcion: 'Préstamo de prueba', tipo: 'Amortizable', capital: 1200000, moneda: 'ARS', sistema: 'Francés', cuotas_n: 12, tna: 60, frecuencia: 'Mensual', base: '30/360', desembolso: mas(-28), primer_vencimiento: mas(2) });
  ver(14, r.ok && r.id, 'préstamo cargado', r.mensaje || r.invalido); S.ids.pmo = r.id;
  const ultimoMes = await p.evaluate(() => { const fl = window.dash.data('flujo').data; return fl[fl.length - 1].periodo; });
  const pend = await p.evaluate((id) => { const x = window.dash.data('prestamos').data.find((q) => q.id === id); return window.PMO.cuotasPendientes([x], window.SP_HOY()).map((q) => ({ fecha: q.fecha, importe: q.importe })); }, r.id);
  const enHorizonte = pend.filter((q) => q.fecha.slice(0, 7) <= ultimoMes).reduce((a, q) => a + q.importe, 0);
  ver(14, pend.length === 12 && Math.abs(pend[0].importe - francesa) < 0.02, 'doce cuotas pendientes con la cuota del cuadro', [pend.length, pend[0] && pend[0].importe]);
  await paso('préstamo nuevo: sus cuotas se proyectan una vez', { egr_proy: Math.round(enHorizonte * 100) / 100, egr_real: 0, deuda: 1200000, consolidado: 0 });

  await p.evaluate((id) => window.ERP.verPrestamo(id), S.ids.pmo); await p.waitForTimeout(500);
  await boton('Pagar cuota 1'); await confirmar();
  let pm = await enBase(`data/erp/prestamos/${S.ids.pmo}`);
  let eg = (await enBase('data/erp/egresos')).filter((x) => String(x.origen_id || '').startsWith(`${S.ids.pmo}#`));
  ver(14, pm.pagos.length === 1 && eg.length === 1 && eg[0].id === pm.pagos[0].egreso_id && Math.abs(eg[0].importe - francesa) < 0.02 && eg[0].estado === 'Pagado', 'pagar la cuota deja un pago en el préstamo y un solo egreso vinculado', [pm.pagos.length, eg.length]);
  const c1 = Math.round(francesa * 100) / 100;
  const d1 = await paso('pago de la cuota (deja de proyectarse y pasa a egreso: una sola vez)', { egr: 0, egr_proy: -c1, egr_real: c1, consolidado: c1, consolidadoN: 1 });
  ver(14, Math.abs(d1.deuda + (c1 - 60000)) < 0.05, 'la deuda baja por la amortización de la cuota, no por la cuota entera', d1.deuda);
  await p.evaluate((id) => window.ERP.verPrestamo(id), S.ids.pmo); await p.waitForTimeout(400);
  ver(10, (await p.locator('[data-draw="pmo_ficha"] button:has-text("Pagar cuota 1")').count()) === 0, 'la cuota pagada no se ofrece para pagar otra vez');
  await boton('Anular el último pago'); await p.waitForTimeout(900);
  pm = await enBase(`data/erp/prestamos/${S.ids.pmo}`);
  eg = (await enBase('data/erp/egresos')).filter((x) => String(x.origen_id || '').startsWith(`${S.ids.pmo}#`));
  ver(14, pm.pagos[0].estado === 'Anulado' && eg.length === 1 && eg[0].estado === 'Anulado', 'anular el pago anula también su egreso (no se borra)', [pm.pagos[0].estado, eg[0] && eg[0].estado]);
  await paso('pago anulado: la cuota vuelve a proyectarse', { egr: 0, egr_proy: c1, egr_real: -c1, consolidado: -c1, deuda: c1 - 60000 });
  await p.evaluate((id) => window.ERP.verPrestamo(id), S.ids.pmo); await p.waitForTimeout(400);
  await boton('Pagar cuota 1'); await confirmar();
  eg = (await enBase('data/erp/egresos')).filter((x) => String(x.origen_id || '').startsWith(`${S.ids.pmo}#`) && x.estado !== 'Anulado');
  ver(14, eg.length === 1, 'al pagar de nuevo queda un solo egreso vivo', eg.length);
  await paso('segundo pago de la misma cuota', { egr: 0, consolidado: c1 });

  // un préstamo anulado deja de contar en la deuda y en el flujo
  r = await cargar(p, 'teso-prest', 'form-pmo', { banco: BANCO, estacion: 'YPF', descripcion: 'Préstamo que se anula', tipo: 'Amortizable', capital: 300000, sistema: 'Alemán', cuotas_n: 3, tna: 48, frecuencia: 'Mensual', base: '30/360', desembolso: mas(-20), primer_vencimiento: mas(10) });
  S.ids.pmo2 = r.id;
  const alta = await paso('segundo préstamo', { deuda: 300000 });
  await p.evaluate((id) => window.ERP.verPrestamo(id), S.ids.pmo2); await p.waitForTimeout(400);
  // pasados los 15 minutos ya no se descarta: se anula, con motivo
  await h.envejecer(`data/erp/prestamos/${S.ids.pmo2}`);
  await p.evaluate((id) => window.ERP.verPrestamo(id), S.ids.pmo2); await p.waitForTimeout(400);
  await boton('Anular préstamo'); await p.waitForTimeout(900);
  const cfp = await h.CUADRO.ultimo(p); const pm2 = await enBase(`data/erp/prestamos/${S.ids.pmo2}`);
  ver(8, pm2 && pm2.estado === 'Anulado' && pm2.motivo_anulacion === 'Motivo de la prueba integral' && pm2.anulado_por === S.uid, 'el préstamo anulado queda guardado, con estado Anulado, el motivo y quién lo anuló', pm2 && [pm2.estado, pm2.motivo_anulacion]);
  ver(8, cfp && /^Anular préstamo$/.test(cfp.titulo) && cfp.motivo && cfp.quitar && /300\.000,00/.test(cfp.texto) && /YPF/.test(cfp.texto), 'anular pide motivo y muestra el importe con dos decimales y la estación', cfp && cfp.texto);
  await paso('préstamo anulado: sale de la deuda y del flujo', { deuda: -300000, egr_proy: -alta.egr_proy });
  const lin = (await p.evaluate(() => window.dash.data('deuda_bancos').data)).find((x) => x.banco === 'Total') || {};
  ver(11, cerca(lin.saldo_lineas, 250000) && lin.fuente === 'legajo', 'deuda por banco: una sola fuente (el legajo) con préstamos y líneas', [lin.saldo_lineas, lin.fuente]);
}

/* ============ 14 · planes de pago: propios y de la planilla ============ */
async function planes(h) {
  const { S, ver, cerca, cargar, abrir, foto, delta, enBase } = h; const p = S.p;
  console.log('14 · planes de pago');
  const mas = S.mas;
  let f = await foto(p);
  const paso = async (texto, esperado, punto = 14) => { const g = await foto(p); const d = delta(f, g); f = g; for (const [k, v] of Object.entries(esperado)) ver(punto, cerca(d[k], v), `${texto}: ${k} cambia ${v}`, d[k]); return d; };
  const resumen = () => p.evaluate(() => (window.dash.data('planes_resumen').data.find((x) => x.empresa === 'Total') || {}).saldo_nominal);
  /** abre en el calendario de planes el día de una cuota y devuelve su fila */
  const cuotaEnCalendario = async (id, vence) => {
    await abrir(p, 'fin-planes'); await p.evaluate(() => window.dash.setParams({ emp: 'grupo' })); await p.click('#plcal-hoy'); await p.waitForTimeout(250);
    for (let i = 0; i < 14; i++) {
      const dia = p.locator(`[data-draw="plcal"] [data-dia="${vence}"], [data-draw="plcal"] [data-fecha="${vence}"]`).first();
      if (await dia.count()) { await dia.click(); break; }
      const ev = p.locator('[data-draw="plcal"] .gs-cal-ev'); const n = await ev.count(); let hecho = false;
      for (let k = 0; k < n && !hecho; k++) { await ev.nth(k).click(); await p.waitForTimeout(150); if (await p.locator(`li[data-cuota="${id}"]`).count()) hecho = true; }
      if (hecho) break;
      await p.click('#plcal-next'); await p.waitForTimeout(250);
    }
    return p.locator(`li[data-cuota="${id}"]`);
  };
  const pagarCuota = async (id, vence) => {
    const li = await cuotaEnCalendario(id, vence);
    if (!(await li.locator('form.gs-plc-form').count())) await li.locator('button:has-text("Registrar pago")').click(); // tocar la cuota en el calendario ya abre el pago
    await li.locator('form.gs-plc-form .gs-plc-si button:has-text("No")').click();
    await li.locator('form.gs-plc-form button[type=submit]').click();
    await p.waitForTimeout(900);
  };

  let r = await cargar(p, 'fin-planes', 'form-plan', { nombre: 'Plan propio de prueba', tipo: 'Acuerdo de pago', acreedor: PROV, estacion: 'Shell', capital: 600000, cuotas_n: 6, primer_vencimiento: mas(3), frecuencia: 'Mensual' });
  ver(14, r.ok && r.id, 'plan propio cargado', r.mensaje || r.invalido); S.ids.plan = r.id;
  let pl = await enBase(`data/erp/planes_fin/${r.id}`);
  ver(14, pl.cuotas.length === 6 && cerca(pl.cuotas.reduce((a, c) => a + c.importe, 0), 600000) && pl.cuotas[0].vence === mas(3), 'genera las seis cuotas y suman el total', pl.cuotas.map((c) => c.importe));
  await paso('plan propio: cada cuota se proyecta una vez', { egr_proy: 600000, egr_real: 0 });
  const cuotas = await p.evaluate((id) => window.dash.data('planes_cuotas').data.filter((c) => c.plan_id === id).map((c) => ({ id: c.id, vence: c.vence })), r.id);
  await pagarCuota(cuotas[0].id, cuotas[0].vence);
  pl = await enBase(`data/erp/planes_fin/${S.ids.plan}`);
  ver(14, cerca(pl.cuotas[0].pagado, 100000) && pl.cuotas[0].fecha_pago === S.hoy, 'el pago de la cuota queda en el plan', pl.cuotas[0]);
  await paso('cuota del plan pagada: pasa de proyectada a realizada', { egr: 0, egr_proy: -100000, egr_real: 100000 });

  // plan de la planilla: cinco cuotas de 10.000 pendientes
  ver(14, cerca(await resumen(), 50000), 'plan de la planilla: saldo = cuotas pendientes × cuota', await resumen());
  const pp = await p.evaluate(() => window.dash.data('planes_cuotas').data.filter((c) => c.origen === 'Planilla').map((c) => ({ id: c.id, vence: c.vence })));
  ver(14, pp.length === 5, 'las cinco cuotas en el calendario de planes', pp.length);
  const antes90 = f.comp90;
  await pagarCuota(pp[0].id, pp[0].vence);
  const reg = await enBase(`data/erp/plan_cuotas/${pp[0].id}`);
  ver(14, reg && cerca(reg.pagado, 10000), 'el pago de la cuota de la planilla queda registrado', reg && reg.pagado);
  ver(14, cerca(await resumen(), 40000), 'la cuota pagada ya no cuenta como pendiente en el saldo de planes', await resumen());
  const d = await paso('cuota de la planilla pagada: deja de proyectarse y queda como realizada', { egr: 0, egr_proy: -10000, egr_real: 10000 });
  ver(14, cerca(d.comp90, -10000), 'y sale de los compromisos de 90 días', [antes90, d.comp90]);
  const li = await cuotaEnCalendario(pp[0].id, pp[0].vence);
  await li.locator('button:has-text("Volver a pendiente")').click(); await p.waitForTimeout(900);
  const cfc = await h.CUADRO.ultimo(p);
  ver(14, (await enBase(`data/erp/plan_cuotas/${pp[0].id}`)) === null && cerca(await resumen(), 50000), 'volver a pendiente deshace el pago');
  ver(14, cfc && /^Anular pago de cuota$/.test(cfc.titulo) && cfc.motivo && /10\.000,00/.test(cfc.texto), 'volver a pendiente pasa por el cuadro y pide motivo', cfc && cfc.titulo);
  await paso('pago deshecho', { egr: 0, egr_proy: 10000, egr_real: -10000 });
  await pagarCuota(pp[0].id, pp[0].vence);
  await paso('pago registrado otra vez', { egr: 0, egr_proy: -10000 });
}

/* ============ 12 · calendarios de vencimientos ============ */
async function calendario(h) {
  const { S, ver, abrir, filas } = h; const p = S.p;
  console.log('12 · calendarios');
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' })); await abrir(p, 'teso-cal'); await p.waitForTimeout(400);
  const ag = await filas(p, 'agenda_fin');
  ver(12, new Set(ag.map((x) => x.id)).size === ag.length, 'cada vencimiento aparece una sola vez en el calendario financiero', ag.length);
  const por = (t) => ag.filter((x) => x.tipo === t);
  const cheques = (await filas(p, 'cheques_todos')).filter((c) => c.estado !== 'Anulado');
  ver(12, por('cheque').length === cheques.length, 'todos los cheques, una vez cada uno', [por('cheque').length, cheques.length]);
  const cuotasPlan = await filas(p, 'planes_cuotas');
  ver(12, por('plan').length === cuotasPlan.length, 'todas las cuotas de planes, una vez cada una', [por('plan').length, cuotasPlan.length]);
  ver(12, por('plan').filter((x) => x.hecho).length === 2, 'las dos cuotas pagadas figuran como pagadas, no como pendientes', por('plan').filter((x) => x.hecho).length);
  const tipos = [...new Set(ag.map((x) => x.tipo))];
  const pr = ag.filter((x) => /pr[eé]stamo|cuota/i.test(x.tipo) && x.tipo !== 'plan' || x.tipo === 'prestamo');
  ver(12, pr.length >= 11, 'las cuotas del préstamo vigente están en el calendario', [tipos, pr.length]);
  ver(12, !ag.some((x) => /Préstamo que se anula/.test(`${x.titulo} ${x.detalle}`)), 'el préstamo anulado no deja cuotas en el calendario');
  ver(12, ag.some((x) => /Vencimiento de prueba/.test(x.titulo) && x.fecha === S.mas(9)), 'el vencimiento administrativo cargado aparece en su fecha');
  ver(12, ag.every((x) => /^\d{4}-\d\d-\d\d$/.test(x.fecha)) && ag.every((x, i) => !i || ag[i - 1].fecha <= x.fecha), 'ordenado por fecha');
  const visibles = await p.evaluate(() => document.querySelectorAll('[data-draw="tg_cal"] .tg-chip, [data-source="agenda_fin"] tbody tr').length);
  ver(12, visibles > 0, 'el calendario dibuja los vencimientos del mes', visibles);
  // filtro por tipo: solo cheques
  const tiposUI = await p.evaluate(() => [...document.querySelectorAll('[data-draw="ag_tipos"] button, [data-draw="ag_tipos"] input')].length);
  ver(12, tiposUI >= 4, 'filtros por tipo (cheques, préstamos, planes, vencimientos)', tiposUI);
  await p.click('#ag-next'); await p.waitForTimeout(250); await p.click('#ag-hoy'); await p.waitForTimeout(200);
  ver(12, (await p.evaluate(() => (window.dash.params().ag_mes || window.SP_HOY().slice(0, 7)))) === S.hoy.slice(0, 7), 'navegación de meses y vuelta a hoy');
  await abrir(p, 'adm-venc'); await p.waitForTimeout(300);
  ver(12, (await p.locator('[data-subpanel="adm-venc"] tr:has-text("Vencimiento de prueba")').count()) >= 1, 'el vencimiento figura en la lista de Vencimientos');
  const al = await filas(p, 'alertas');
  ver(12, al.some((x) => /Vencimiento de prueba/.test(x.texto)), 'el vencimiento próximo genera su alerta', al.length);
}

/* ============ 17 · conciliación bancaria ============ */
async function conciliacion(h) {
  const { S, ver, abrir, filas, enBase } = h; const p = S.p;
  console.log('17 · conciliación');
  const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  const csv = `Fecha;Concepto;Importe\n${dm(S.hoy)};Transferencia a proveedor;-121.000,00\n${dm(S.mas(-1))};Comisión bancaria;-999,00\n${dm(S.hoy)};Movimiento sin registro;-77.777,00\n`;
  const subir = async () => {
    await abrir(p, 'caja-ext'); await p.waitForTimeout(300);
    await p.selectOption('#form-importar select[name=extracto]', S.ids.extractos);
    await p.setInputFiles('#form-importar input[type=file]', { name: 'extracto.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await p.click('#form-importar button[type=submit]'); await p.waitForTimeout(1200);
  };
  await subir();
  let mov = (await enBase('data/erp/extracto_mov')) || [];
  ver(17, mov.length === 3, 'el extracto importa sus tres movimientos', mov.length);
  ver(17, mov.some((m) => Math.abs(m.importe + 121000) < 0.01 && m.fecha === S.hoy), 'lee fechas dd/mm/aaaa e importes con coma decimal', mov.map((m) => [m.fecha, m.importe]));
  await subir();
  mov = (await enBase('data/erp/extracto_mov')) || [];
  ver(10, mov.length === 3, 'importar dos veces el mismo extracto no duplica los movimientos', mov.length);
  await p.evaluate((id) => window.dash.setParams({ conc_ext: id }), S.ids.extractos); await p.waitForTimeout(400);
  let con = await filas(p, 'conciliacion_res');
  const de = (imp) => con.find((x) => Math.abs(x.importe - imp) < 0.01) || {};
  ver(17, con.length === 3, 'la conciliación lista los tres movimientos', con.length);
  ver(17, /^Conciliado/.test(de(-121000).estado || '') && de(-121000).registro === `Egreso ${S.ids.egr1}`, 'empareja el movimiento con el egreso del mismo importe y fecha', [de(-121000).estado, de(-121000).registro]);
  ver(17, !/^Conciliado/.test(de(-77777).estado || ''), 'un movimiento sin registro queda sin conciliar', de(-77777).estado);
  const usados = con.filter((x) => /^Conciliado/.test(x.estado)).map((x) => x.registro);
  ver(17, new Set(usados).size === usados.length, 'un mismo registro no concilia dos movimientos', usados);
  await abrir(p, 'caja-ext'); await p.waitForTimeout(400);
  const fila = p.locator('[data-draw="tb_conc"] tr:has-text("Movimiento sin registro")');
  await fila.locator('button:has-text("Conciliar")').click(); await p.waitForTimeout(900);
  const manual = (await enBase('data/erp/conciliacion')) || [];
  ver(17, manual.length === 1 && manual[0].estado === 'Conciliado manual' && manual[0].usuario === S.uid, 'la conciliación a mano queda guardada con la persona', manual.map((m) => m.estado));
  con = await filas(p, 'conciliacion_res');
  ver(17, /^Conciliado/.test((con.find((x) => Math.abs(x.importe + 77777) < 0.01) || {}).estado || ''), 'y el movimiento pasa a conciliado');
  const res = await p.evaluate(() => [...document.querySelectorAll('[data-draw="conc_res"]')].map((e) => e.textContent.trim()));
  ver(17, res.join('|') === '2|0|1', 'resumen: conciliados, con diferencia y pendientes', res);
}

/* ============ 5 · filtros por empresa ============ */
async function empresas(h) {
  const { S, ver, cerca, abrir, foto } = h; const p = S.p;
  console.log('5 · filtros por empresa');
  const F = {}; for (const e of ['grupo', 'shell', 'ypf', 'alvemem', 'tolosa', 'olmos']) F[e] = await foto(p, e);
  const campos = ['egr', 'ing', 'consolidado', 'efectivo', 'bancos', 'cartera', 'emitidos', 'pagar', 'cobrar'];
  ver(5, campos.every((k) => cerca(F.shell[k] + F.ypf[k] + F.alvemem[k], F.grupo[k])), 'Shell + YPF + Alvemem = Grupo en flujo, posición y egresos (nada se cuenta en dos empresas)', campos.map((k) => [k, F.shell[k] + F.ypf[k] + F.alvemem[k], F.grupo[k]]).filter((x) => !cerca(x[1], x[2])));
  ver(5, campos.every((k) => cerca(F.tolosa[k] + F.olmos[k], F.alvemem[k])), 'Tolosa + Olmos = Alvemem');
  ver(5, cerca(F.tolosa.consolidado, 30000) && cerca(F.olmos.consolidado, 0), 'el egreso de Tolosa solo aparece en Tolosa y en Alvemem', [F.tolosa.consolidado, F.olmos.consolidado]);
  ver(5, cerca(F.ypf.cobrar, 100000) && cerca(F.ypf.bancos, 450000) && cerca(F.shell.bancos, 1000000), 'cobros y bancos de cada empresa', [F.ypf.cobrar, F.ypf.bancos, F.shell.bancos]);
  const n = async (emp) => { await p.evaluate((emp) => window.dash.setParams({ emp }), emp); await abrir(p, 'fin-egresos'); await p.waitForTimeout(350); return p.evaluate(() => [...document.querySelectorAll('[data-subpanel="fin-egresos"] tbody[data-ds="egresos"] tr, [data-subpanel="fin-egresos"] tbody[data-draw="tb_store"] tr')].filter((tr) => tr.querySelector('td') && !tr.querySelector('.gs-vacio')).map((tr) => tr.textContent)); };
  const y = await n('ypf'), t = await n('tolosa'), g = await n('grupo');
  ver(5, y.length === 1 && /Honorarios de prueba/.test(y[0]), 'la tabla de egresos con YPF elegida muestra solo los de YPF', y.length);
  ver(5, t.length === 1 && /Mantenimiento de prueba/.test(t[0]), 'con Tolosa, solo los de Tolosa', t.length);
  ver(5, g.length > y.length + t.length, 'con Grupo, todos', g.length);
  // selector de estaciones de la barra: Grupo · Shell · YPF · Alvemem (Tolosa y Olmos siempre juntas), de selección múltiple y por usuario
  const sel = () => p.evaluate(() => ({ est: window.dash.params().est, emp: window.dash.params().emp, on: [...document.querySelectorAll('.gs-est[aria-pressed="true"]')].map((b) => b.dataset.est), nota: !document.querySelector('#est-nota').hidden }));
  ver(5, (await p.evaluate(() => [...document.querySelectorAll('.gs-est')].map((b) => b.dataset.est).join(','))) === 'todas,shell,ypf,alvemem' && (await p.locator('.gs-emp').count()) === 0 && /GRUPO/.test(await p.textContent('.gs-est[data-est="todas"]')) && (await p.locator('.gs-est[data-est="todas"] img, .gs-est[data-est="shell"] img, .gs-est[data-est="ypf"] img').count()) === 3 && (await p.locator('.gs-est[data-est="alvemem"] b').count()) === 1, 'la barra ofrece Grupo, Shell e YPF con su logo y Alvemem en negrita (Tolosa y Olmos ya no van sueltas)');
  await p.click('.gs-est[data-est="shell"]'); await p.waitForTimeout(250);
  let e5 = await sel();
  ver(5, e5.est === 'shell' && e5.emp === 'shell' && e5.on.join() === 'shell' && !e5.nota, 'el selector de arriba elige la estación y queda marcado', e5);
  await p.click('.gs-est[data-est="ypf"]'); await p.waitForTimeout(250);
  e5 = await sel();
  ver(5, e5.est === 'shell,ypf' && e5.on.join() === 'shell,ypf' && e5.nota, 'se pueden elegir dos estaciones a la vez, y avisa qué tableros todavía no las combinan', e5);
  const dos = await p.evaluate(() => { const d = window.dash.data('egresos_todos'); const r = Array.isArray(d.data) ? d.data : []; return { ven: r.filter((x) => window.ERP.enUnidad(x)).map((x) => x.estacion), todos: r.length }; });
  ver(5, dos.ven.length > 0 && dos.ven.length < dos.todos && dos.ven.every((x) => /shell|ypf|dsb|spc/i.test(x || '')), 'con dos estaciones elegidas, las listas muestran solo lo de esas dos', [...new Set(dos.ven)]);
  await abrir(p, 'teso-caja'); await p.waitForTimeout(200); await abrir(p, 'adm-fac'); await p.waitForTimeout(200);
  ver(5, (await sel()).est === 'shell,ypf', 'la selección se mantiene al cambiar de menú');
  await p.reload(); await p.waitForSelector('#erp:not([hidden]), #ac-login:not([hidden])'); await p.waitForTimeout(600);
  if (await p.isVisible('#ac-login')) await h.entrar(p, h.ADMIN, S.clave);
  await h.adentro(p);
  e5 = await sel();
  ver(5, e5.est === 'shell,ypf' && e5.on.join() === 'shell,ypf', 'la selección se conserva al recargar (queda guardada por usuario)', e5);
  ver(5, (await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('sg_est_')).length)) === 1 && (await p.evaluate(() => localStorage.getItem(`sg_est_${window.ERP.uid}`))) === 'shell,ypf', 'la selección se guarda con el código del usuario');
  await p.click('.gs-est[data-est="ypf"]'); await p.click('.gs-est[data-est="shell"]'); await p.waitForTimeout(250);
  e5 = await sel();
  ver(5, e5.est === '' && e5.on.join() === 'todas' && e5.emp === 'grupo', 'al desmarcar todas las estaciones vuelve a «Grupo»', e5);
  await p.click('.gs-est[data-est="alvemem"]'); await p.waitForTimeout(250);
  e5 = await sel();
  ver(5, e5.est === 'tolosa,olmos' && e5.emp === 'alvemem' && e5.on.join() === 'alvemem' && !e5.nota, 'Alvemem marca Tolosa y Olmos juntas (los tableros de planilla muestran Alvemem)', e5);
  await p.click('.gs-est[data-est="shell"]'); await p.waitForTimeout(250);
  e5 = await sel();
  ver(5, e5.est === 'shell,tolosa,olmos' && e5.on.join() === 'shell,alvemem', 'Alvemem se puede sumar a otra estación', e5);
  await p.click('.gs-est[data-est="alvemem"]'); await p.waitForTimeout(250);
  ver(5, (await sel()).est === 'shell', 'al volver a tocar Alvemem salen las dos juntas');
  await p.evaluate(() => localStorage.setItem(`sg_est_${window.ERP.uid}`, 'tolosa')); await p.reload(); await p.waitForSelector('#erp:not([hidden]), #ac-login:not([hidden])'); await p.waitForTimeout(600);
  if (await p.isVisible('#ac-login')) await h.entrar(p, h.ADMIN, S.clave);
  await h.adentro(p);
  e5 = await sel();
  ver(5, e5.est === 'tolosa,olmos' && e5.on.join() === 'alvemem', 'una elección guardada de antes con Tolosa sola se abre como Alvemem', e5);
  await p.click('.gs-est[data-est="todas"]'); await p.waitForTimeout(250);
  ver(5, (await sel()).est === '', '«Grupo» limpia la selección');
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' })); await p.waitForTimeout(200);
}

module.exports = [carga, turnos, circuito, deuda, planes, calendario, conciliacion, empresas];

