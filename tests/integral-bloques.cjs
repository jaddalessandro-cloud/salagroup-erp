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
    ['adm-prov', 'form-prv', { razon_social: PROV, condicion_iva: 'Responsable inscripto', cuit: cuit('3071234567'), rubros: ['Servicios'], estaciones: ['shell'], contacto: 'Contacto de prueba', telefono: '221 555 0101' }, 'proveedores', 'Activo'],
    ['adm-cli', 'form-cli', { razon_social: CLI, condicion_iva: 'Responsable inscripto', cuit: cuit('3070000002'), estaciones: ['shell'], contacto: 'Contacto de prueba', cta_cte: 'Sí', limite_credito: 5000000, plazo_pago: 30, email: 'cliente@prueba.example' }, 'clientes', 'Activo'],
    ['adm-con', 'form-con', { objeto: 'Alquiler de prueba', contraparte: 'Inmobiliaria Prueba', fin: mas(200), monto: 1000 }, 'contratos', 'Vigente'],
    ['adm-con', 'form-seg', { compania: PROV, vigencia_hasta: mas(120) }, 'seguros', 'Vigente'], // la compañía de una póliza es un proveedor del maestro
    ['adm-soc', 'form-soc', { descripcion: 'Acta de prueba' }, 'societaria', 'Vigente'],
    ['adm-soc', 'form-tra', { titulo: 'Trámite de prueba', vence: mas(40) }, 'tramites', 'Iniciado'],
    ['adm-venc', 'form-venc', { titulo: 'Vencimiento de prueba', fecha: mas(9), monto: 15000, estacion: 'Shell', tipo: 'Impuesto' }, 'vencimientos', 'Pendiente'],
    ['ope-ot', 'form-ot', { titulo: 'Orden de prueba', fecha: hoy, vence: mas(6) }, 'ordenes_trabajo', 'Pendiente'],
    ['flota-unid', 'form-flota', { dominio: 'AB123CD', vto_vtv: mas(60) }, 'flota', 'Pendiente'],
    ['flota-unid', 'form-mant', { dominio: 'AB123CD', fecha: hoy, estado: 'Programado' }, 'mantenimientos', 'Programado'],
    ['com-precios', 'form-pre', { fecha_vigencia: hoy, precio: 1500 }, 'precios', 'Vigente'],
    ['com-tienda', 'form-tie', { fecha: hoy, importe: 70000 }, 'tienda', 'Registrado'],
    ['rrhh-leg', 'form-legajo', { nombre: 'Persona', apellido: 'De Prueba', fecha_nac: '1990-12-20' }, 'legajos', 'Activo'],
  ];
  S.ids = {};
  // lo retirado en la fase 2 no tiene formulario ni sección: bancos, líneas, extractos, cheques, préstamos y proyectos
  const retirados = await p.evaluate(() => ['form-ban', 'form-bco', 'form-lin', 'form-ext', 'form-cheque', 'form-pmo', 'form-pry', 'form-importar', 'form-opor'].filter((f) => document.getElementById(f)));
  ver(6, retirados.length === 0, 'los formularios de lo retirado ya no existen (bancos, líneas, extractos, cheques, préstamos, proyectos, oportunidades)', retirados);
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

/* ============ circuito financiero: cada operación se mide por lo que cambia en el consolidado de egresos, la caja y lo pendiente de cobro y de pago ============ */
/* ---------- ventas por turno: carga en Ventas, importe calculado, aviso obligatorio ---------- */
async function turnos(h) {
  const { S, ver, cerca, abrir, filas, enBase, espera, FS, dueño } = h; const p = S.p;
  console.log('6b · ventas por turno');
  const D2 = S.mas(-2), ID = (t, n) => `VF-${D2.replace(/-/g, '')}-SHE-${t}-${n}`;
  const dlg = 'dialog.tu-dlg', campo = (prod, c) => `${dlg} input[data-producto="${prod}"][data-campo="${c}"]`;
  const pend = () => p.evaluate(() => { const b = document.querySelector('.tu-aviso'); const m = b && b.classList.contains('on') ? /faltan? cargar (\d+) turno/.exec(b.textContent) : null; return m ? Number(m[1]) : 0; });
  const motor = () => p.evaluate(() => { const d = new Date(); const f = (x) => (window.dash.data(x).data || []); return window.TURNOS.pendientes(f('ventas_fisicas'), f('config').find((r) => r.id === 'turnos'), `${window.SP_HOY()}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`).length; });
  const guardar = async () => { await p.click(`${dlg} button[type=submit]`); await p.waitForSelector(dlg, { state: 'detached', timeout: 20000 }); await espera(900); };
  const celda = (est, n) => p.locator(`#caja-turnos table.tu-dia tbody tr:has(td.tu-est:text-is("${est}")) td.tu-celda`).nth(n);
  const saldoCaja = async () => JSON.stringify((await filas(p, 'caja_saldos')).map((x) => [x.estacion, x.saldo]).sort());

  await abrir(p, 'caja-ventas');
  // el cierre del turno (que se abre solo después de cargar) tiene su propio bloque: acá se prueba solo la carga
  await p.evaluate(() => { window.ERP.turnos.abrir.sinCierre = true; });
  ver(15, await p.isVisible('#caja-turnos') && (await p.evaluate(() => window.ERP.nav.mod)) === 'ventas', 'Ventas muestra el bloque de ventas por turno');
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
  ver(15, ins.length >= 2 && ins.every((x) => x.endsWith(`:${n0}`)) && ins.some((x) => x.startsWith('Ventas:')) && ins.some((x) => x.startsWith('Ventas por turno')), 'el menú marca Ventas y Ventas por turno con la cantidad pendiente', ins.join(' '));
  ver(4, await p.evaluate(() => document.querySelector('.gs-migas').textContent.includes('Ventas') && !/Ventas\d/.test(document.querySelector('.gs-migas').textContent)), 'la insignia no altera el nombre de la sección');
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
  await celda('Shell', 0).locator('button:has-text("Corregir")').click(); await p.waitForSelector(`${dlg}[open]`);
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
  await celda('Shell', 1).locator('button').first().click(); await p.waitForSelector(`${dlg}[open]`);
  ver(11, await p.inputValue(campo('Nafta Súper', 'precio')) === '1499.9', 'el precio se propone con el del último turno cargado', await p.inputValue(campo('Nafta Súper', 'precio')));
  await p.check(`${dlg} [name=sin_ventas]`); await guardar();
  const sv = await enBase(`data/erp/ventas_fisicas/${ID('T', '00')}`);
  ver(6, sv && sv.sin_ventas === true && sv.cantidad === 0 && sv.importe === 0, 'un turno sin ventas queda registrado como tal', sv);
  ver(15, await pend() === n0 - 2, 'el turno sin ventas también cuenta como cargado', await pend());

  // una sola fuente: el Resumen de ventas lee lo cargado por turno, con el precio del turno
  await p.evaluate(({ a, b }) => window.dash.setParams({ fecha_desde: a, fecha_hasta: b }), { a: S.mas(-40), b: S.hoy }); await espera(300);
  // una cantidad sin turno ni precio (carga anterior a esta función) toma el precio vigente de Precios
  await fetch(`${FS}/data/erp/ventas_fisicas?documentId=VF-PREVIA`, { method: 'POST', headers: { ...dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { fecha: { stringValue: S.hoy }, estacion: { stringValue: 'Shell' }, producto: { stringValue: 'Nafta Súper' }, cantidad: { integerValue: '1000' }, unidad: { stringValue: 'Litros' }, estado: { stringValue: 'Registrado' } } }) });
  await espera(1500);
  const vc = await filas(p, 'ventas_calc'), res = await filas(p, 'vf_resumen');
  const delT = vc.find((r) => r.id === ID('M', '01')), previa = vc.find((r) => r.id === 'VF-PREVIA');
  ver(11, delT && delT.precio === 1499.9 && cerca(delT.importe, 1349910), 'el resumen valoriza el turno con su propio precio', delT);
  ver(11, previa && previa.precio === 1500 && cerca(previa.importe, 1500000), 'una cantidad sin precio propio sigue tomando el precio vigente', previa);
  ver(10, !vc.some((r) => r.producto === 'Sin ventas') && !res.some((r) => r.producto === 'Sin ventas'), 'el turno sin ventas no aparece como producto');
  const shell = res.find((r) => r.estacion === 'Shell' && r.producto === 'Nafta Súper');
  ver(10, shell && cerca(shell.cantidad, 1900), 'el resumen suma cada cantidad una sola vez', shell && shell.cantidad);
  // «Editar» en el detalle del Resumen de ventas abre el turno entero (o el día completo, si la carga es anterior)
  await abrir(p, 'ope-per');
  ver(6, !(await p.$('#form-vf')) && !(await p.$('#ope-turnos')) && (await p.evaluate(() => window.ERP.nav.sub)) === 'ven-res', 'no queda una segunda puerta de carga: «Operación del período» lleva al Resumen de ventas');
  await p.evaluate(() => { document.querySelector('#tabla-vf').closest('details').open = true; }); await espera(200);
  await p.locator(`#tabla-vf tr[data-key="VF-PREVIA"] button[title="Editar"]`).click(); await p.waitForSelector(`${dlg}[open]`);
  ver(7, await p.inputValue(`${dlg} [name=turno]`) === '' && await p.inputValue(campo('Nafta Súper', 'cantidad')) === '1000', 'la carga anterior se corrige como «día completo»');
  await p.click(`${dlg} .cf-x`); await p.waitForSelector(dlg, { state: 'detached' });
  // la campana lleva el mismo aviso
  const notif = (await filas(p, 'notificaciones')).filter((n) => n.evento === 'turnos');
  ver(15, notif.length === 4 && notif.every((n) => n.ir === 'caja-ventas' && n.prioridad === 'Crítica' && n.obligatoria), 'la campana avisa los turnos sin cargar de cada estación', notif.map((n) => n.titulo));
}

/* ---------- cierre de turno, ventas especiales y resumen de ventas (fase 3) ---------- */
async function cierre(h) {
  const { S, ver, cerca, abrir, filas, enBase, espera, FS, dueño } = h; const p = S.p;
  console.log('6c · cierre de turno, ventas especiales y resumen de ventas');
  const D2 = S.mas(-2), D1 = S.mas(-1), cz = 'dialog.cz-dlg', tu = 'dialog.tu-dlg', ve = 'dialog.ve-dlg';
  const cierreDe = (f, t) => enBase(`data/erp/turnos_cierre/${f}-shell-${t[0]}`);
  const abrirCierre = async (f, turno) => { await p.evaluate(({ f, t }) => window.ERP.cierre.abrir({ fecha: f, estacion: 'Shell', turno: t }), { f, t: turno }); await p.waitForSelector(`${cz}[open]`); await espera(1300); };
  const resp = async () => { if (await p.evaluate((d) => document.querySelector(`${d} [name=responsable_id]`).closest('label').hidden, cz)) await p.fill(`${cz} [name=responsable]`, 'Carla Méndez'); else await p.selectOption(`${cz} [name=responsable_id]`, { index: 1 }); };
  const cobros = async (e, t, q) => { await p.fill(`${cz} [name=efectivo]`, String(e)); await p.fill(`${cz} [name=tarjetas]`, String(t)); await p.fill(`${cz} [name=qr]`, String(q)); await espera(200); };
  const cerrar = async () => { await p.click(`${cz} button[type=submit]`); await p.waitForSelector(cz, { state: 'detached', timeout: 20000 }); await espera(1200); };
  const dif = () => p.evaluate((d) => { const x = document.querySelector(`${d} .cz-dif`); return { clase: x.className, texto: x.textContent.replace(/\s+/g, ' ') }; }, cz);
  const errDe = async (d) => ((await p.textContent(`${d} .ci-err`)) || '').trim();
  const sinCerrar = () => p.evaluate(() => { const d = new Date(); return window.ERP.cierre.sinCerrar(`${window.SP_HOY()}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`).map((x) => `${x.fecha}|${x.estacion}|${x.turno}`); });
  const cargarTurno = async (f, turno, litros) => {
    await p.evaluate(({ f, t }) => window.ERP.turnos.abrir({ fecha: f, estacion: 'Shell', turno: t }), { f, t: turno }); await p.waitForSelector(`${tu}[open]`);
    await p.fill(`${tu} input[data-producto="Nafta Súper"][data-campo="cantidad"]`, String(litros));
    await p.click(`${tu} button[type=submit]`); await p.waitForSelector(tu, { state: 'detached', timeout: 20000 });
  };

  /* --- primer cierre: dentro de la tolerancia --- */
  await abrir(p, 'caja-ventas');
  ver(15, (await sinCerrar()).length === 0, 'antes del primer cierre de una estación no se exige cerrar los turnos anteriores', await sinCerrar());
  await abrirCierre(D2, 'Mañana');
  ver(11, (await p.textContent(`${cz} .cz-total td:last-child`)).replace(/\s/g, '') === '$1.349.910,00', 'el cierre muestra el total vendido del turno', await p.textContent(`${cz} .cz-total td:last-child`));
  await p.click(`${cz} button[type=submit]`); await espera(300);
  ver(9, (await errDe(cz)).length > 10 && await p.isVisible(cz), 'no cierra sin responsable ni cobros', await errDe(cz));
  await resp(); await cobros(1000000, 300000, 40000);
  let d = await dif();
  ver(11, /cz-bien/.test(d.clase) && /9\.910,00/.test(d.texto) && await p.evaluate((x) => document.querySelector(`${x} .cz-motivo`).hidden, cz), 'diferencia = vendido − cobrado; dentro de la tolerancia no pide motivo', d);
  await cerrar();
  let c = await cierreDe(D2, 'Mañana');
  ver(6, c && c.estado === 'Cerrado' && cerca(c.total_vendido, 1349910) && cerca(c.total_cobrado, 1340000) && cerca(c.diferencia, 9910) && c.tolerancia === 10000 && c.cerrado_por === S.uid && !!c.responsable, 'el cierre queda en la base: «Cerrado», con vendido, cobrado, diferencia y tolerancia', c);
  const cfg = await enBase('data/erp/config/turnos');
  ver(15, cfg && cfg.primer_cierre && cfg.primer_cierre.Shell && cfg.primer_cierre.Shell.fecha === D2 && cfg.primer_cierre.Shell.turno === 'Mañana' && cfg.desde === D2, 'el primer cierre de la estación queda anotado sin pisar la configuración', cfg && cfg.primer_cierre);
  // turno cerrado: la carga queda bloqueada en la pantalla
  await p.evaluate((f) => window.ERP.turnos.abrir({ fecha: f, estacion: 'Shell', turno: 'Mañana' }), D2); await p.waitForSelector(`${tu}[open]`); await espera(300);
  ver(7, await p.evaluate((x) => document.querySelector(`${x} .tu-ya`).classList.contains('tu-ya-cerrado') && document.querySelector(`${x} button[type=submit]`).hidden && !document.querySelector(`${x} .tu-reabrir`).hidden, tu), 'un turno cerrado no se corrige: la ventana lo avisa y ofrece reabrirlo');
  await p.evaluate((x) => document.querySelectorAll(x).forEach((q) => q.close()), tu);
  // turno sin ventas: cierra en cero
  await abrirCierre(D2, 'Tarde'); await resp(); await cobros(0, 0, 0); await cerrar();
  c = await cierreDe(D2, 'Tarde');
  ver(6, c && c.estado === 'Cerrado' && c.total_vendido === 0 && c.diferencia === 0, 'un turno sin ventas se cierra en cero', c);

  /* --- la carga abre sola el cierre; diferencia sobre la tolerancia pide motivo --- */
  await p.evaluate(() => { window.ERP.turnos.abrir.sinCierre = false; });
  await cargarTurno(D2, 'Noche', 100);
  await p.waitForSelector(`${cz}[open]`, { timeout: 15000 }).catch(() => {});
  ver(15, await p.isVisible(`${cz}[open]`), 'al guardar la carga de un turno se abre solo su cierre (un solo recorrido)');
  await espera(1300); await resp(); await cobros(100000, 0, 0);
  d = await dif();
  ver(11, /cz-fuera/.test(d.clase) && /49\.990,00 de faltante/.test(d.texto) && !(await p.evaluate((x) => document.querySelector(`${x} .cz-motivo`).hidden, cz)), 'sobre la tolerancia la diferencia se marca y pide motivo', d);
  await p.click(`${cz} button[type=submit]`); await espera(400);
  ver(9, /motivo/i.test(await errDe(cz)) && await p.isVisible(cz) && (await cierreDe(D2, 'Noche')) === null, 'no cierra con diferencia sobre la tolerancia sin motivo', await errDe(cz));
  await p.selectOption(`${cz} [name=motivo_tipo]`, 'Faltante de caja'); await p.fill(`${cz} [name=motivo]`, 'Faltaron billetes al contar la caja');
  await p.click(`${cz} .cz-bloque button`); await p.fill(`${cz} .cz-salida input[type=number]`, '30000');
  await cerrar();
  c = await cierreDe(D2, 'Noche');
  ver(6, c && c.estado === 'Con diferencia' && cerca(c.diferencia, 49990) && c.motivo_tipo === 'Faltante de caja' && cerca(c.efectivo_salio, 30000), 'queda «Con diferencia», con su motivo y el efectivo que salió', c);
  ver(15, (await p.evaluate(() => window.ERP.cierre.sinRevisar().length)) === 1, 'el turno con diferencia espera la revisión');
  await abrir(p, 'dash'); await espera(500);
  const tile = await p.evaluate(() => [...document.querySelectorAll('.md-tile')].map((t) => t.textContent.replace(/\s+/g, ' ')).find((t) => /Turnos pendientes/.test(t)) || '');
  ver(19, /1 con diferencia sin revisar/.test(tile), 'Inicio avisa el turno con diferencia sin revisar', tile);

  /* --- continuidad: no se cierra un turno si el anterior exigido sigue abierto --- */
  await p.evaluate(() => { window.ERP.turnos.abrir.sinCierre = true; });
  await cargarTurno(D1, 'Tarde', 50); await espera(900);
  await abrirCierre(D1, 'Tarde'); await resp(); await cobros(74995, 0, 0);
  await p.click(`${cz} button[type=submit]`); await espera(2500);
  ver(9, /antes falta cerrar el turno Mañana/.test(await errDe(cz)) && (await cierreDe(D1, 'Tarde')) === null, 'no deja cerrar un turno mientras el anterior siga sin cerrar', await errDe(cz));
  await p.evaluate((x) => document.querySelectorAll(x).forEach((q) => q.close()), cz);
  ver(15, (await sinCerrar()).includes(`${D1}|Shell|Tarde`) && /cerrar/.test(await p.textContent('.tu-aviso')), 'la franja avisa los turnos cargados que falta cerrar', await sinCerrar());

  /* --- ventas especiales --- */
  await abrir(p, 'ven-esp'); await p.evaluate(({ a, b }) => window.dash.setParams({ fecha_desde: a, fecha_hasta: b }), { a: S.mas(-40), b: S.hoy }); await espera(400);
  const nuevaVE = async (c) => {
    await p.click('[data-ve-nueva]'); await p.waitForSelector(`${ve}[open]`);
    await p.fill(`${ve} input[type=date]`, c.fecha);
    await p.evaluate(({ x, c }) => { const ss = document.querySelectorAll(`${x} select`); const set = (s, v) => { s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }; set(ss[0], 'Shell'); set(ss[1], c.turno); set(ss[2], c.canal); set(ss[3], 'Nafta Súper'); set(ss[4], c.cobro); if (c.cliente) { const o = [...ss[5].options].find((o) => o.textContent.includes(c.cliente)); set(ss[5], o ? o.value : ''); } }, { x: ve, c });
    await p.fill(`${ve} [name=cantidad]`, String(c.cantidad)); await p.fill(`${ve} [name=precio]`, String(c.precio));
    if (c.patente) await p.fill(`${ve} input[placeholder="AA 123 BB"]`, c.patente);
    if (c.canal === 'Con envío') { await p.fill(`${ve} label:has-text("Dirección de entrega") input`, c.direccion || ''); await p.fill(`${ve} label:has-text("Fecha de entrega") input`, c.entrega || ''); await p.fill(`${ve} [name=flete]`, String(c.flete || '')); }
    await espera(200);
  };
  const guardarVE = async () => { await p.click(`${ve} button[type=submit]`); await p.waitForSelector(ve, { state: 'detached', timeout: 20000 }); await espera(1500); };
  const especiales = async () => ((await enBase('data/erp/ventas_especiales')) || []);
  // por surtidor: no puede superar los litros del turno; a cuenta pide cliente
  await nuevaVE({ fecha: D2, turno: 'Mañana', canal: 'Por surtidor', cobro: 'Contado', cantidad: 1000, precio: 1400 });
  await p.click(`${ve} button[type=submit]`); await espera(300);
  ver(9, /superan los 900 cargados en el turno/.test(await errDe(ve)), 'una venta por surtidor no puede superar los litros del turno', await errDe(ve));
  await p.fill(`${ve} [name=cantidad]`, '100');
  await p.evaluate((x) => { const s = document.querySelectorAll(`${x} select`)[4]; s.value = 'A cuenta'; s.dispatchEvent(new Event('change', { bubbles: true })); }, ve);
  await p.click(`${ve} button[type=submit]`); await espera(300);
  ver(9, /necesita el cliente/.test(await errDe(ve)), 'una venta a cuenta pide el cliente', await errDe(ve));
  await p.fill(`${ve} input[placeholder="AA 123 BB"]`, 'patente mala');
  await p.evaluate(({ x, n }) => { const s = document.querySelectorAll(`${x} select`)[5]; const o = [...s.options].find((o) => o.textContent.includes(n)); s.value = o ? o.value : ''; s.dispatchEvent(new Event('change', { bubbles: true })); }, { x: ve, n: CLI });
  await p.click(`${ve} button[type=submit]`); await espera(300);
  ver(9, /patente/i.test(await errDe(ve)), 'la patente tiene que tener forma de dominio', await errDe(ve));
  await p.fill(`${ve} input[placeholder="AA 123 BB"]`, 'ae 412 kd');
  const litrosAntes = (await filas(p, 'ven_resumen')).filter((r) => r.estacion === 'Shell' && r.fecha === D2).reduce((t, r) => t + r.cantidad, 0);
  // control de crédito y patentes autorizadas: con un límite chico y otra patente en la ficha, el cuadro avisa las dos cosas y deja guardar igual
  const fichaCli = ((await enBase('data/erp/clientes')) || []).find((c) => c.razon_social === CLI);
  const parche = async (campos) => { await fetch(`${FS}/data/erp/clientes/${fichaCli.id}?${Object.keys(campos).map((k) => `updateMask.fieldPaths=${k}`).join('&')}`, { method: 'PATCH', headers: { ...dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: campos }) }); await espera(1200); };
  await parche({ limite_credito: { integerValue: '100000' }, patentes: { arrayValue: { values: [{ stringValue: 'AB123CD' }] } } });
  await guardarVE();
  const cfVE = await h.CUADRO.ultimo(p);
  ver(9, /supera su límite de crédito/.test(cfVE.texto) && /140\.000/.test(cfVE.texto) && /100\.000/.test(cfVE.texto) && /no está entre las autorizadas/.test(cfVE.texto), 'una venta a cuenta que supera el límite de crédito, o con una patente que no está autorizada, lo advierte en el cuadro con los números (y deja guardar)', cfVE.texto.slice(0, 900));
  await parche({ limite_credito: { integerValue: '5000000' }, patentes: { arrayValue: { values: [] } } });
  let ves = await especiales();
  const v1 = ves.find((v) => v.canal === 'Por surtidor');
  ver(6, v1 && /^VE-/.test(v1.id) && cerca(v1.importe, 140000) && cerca(v1.descuento, 9990) && cerca(v1.precio_cartel, 1499.9) && v1.patente === 'AE412KD' && v1.pendiente_facturar === true && v1.creado_por === S.uid, 'la venta especial por surtidor queda guardada con su descuento contra el precio del turno', v1);
  c = await cierreDe(D2, 'Mañana');
  ver(7, c && c.estado === 'Borrador' && (c.reaperturas || []).length === 1 && /Venta especial/.test(c.reaperturas[0].motivo), 'cargar una venta especial en un turno cerrado lo reabre, con el motivo anotado', c && [c.estado, c.reaperturas]);
  const cargo = await enBase(`data/erp/cuentas/CTA-${v1 ? v1.id : 'x'}`);
  ver(18, cargo && cargo.tipo === 'Cobrar' && cerca(cargo.monto, 140000) && cargo.estado === 'Pendiente' && cargo.origen === 'venta_especial' && cargo.tercero === CLI, 'la venta a cuenta genera sola su cargo en la cuenta corriente del cliente (una vez)', cargo);
  // el cargo lo maneja el servidor con la venta: desde Cuentas corrientes no se anula ni se quita (si no, el cierre quedaría con una cuenta corriente que no existe)
  const quitoCargo = await p.evaluate(async (r) => { return await window.ERP.quitar('cuentas', r); }, cargo);
  const cargoIgual = await enBase(`data/erp/cuentas/CTA-${v1 ? v1.id : 'x'}`);
  ver(18, quitoCargo === false && cargoIgual && cargoIgual.estado === 'Pendiente' && cerca(cargoIgual.monto, 140000), 'el cargo de una venta especial no se anula ni se quita desde Cuentas corrientes: se hace con la venta', [quitoCargo, cargoIgual && cargoIgual.estado]);
  const cu = await p.evaluate((f) => window.ERP.cierre.cuentas(f, 'Shell', 'Mañana'), D2);
  ver(11, cerca(cu.vendido, 1339920) && cerca(cu.cuenta_corriente, 140000) && cerca(cu.descuentos, 9990), 'total del turno = surtidor − descuento de la venta especial; la cuenta corriente se calcula sola', cu);
  const litrosDespues = (await filas(p, 'ven_resumen')).filter((r) => r.estacion === 'Shell' && r.fecha === D2).reduce((t, r) => t + r.cantidad, 0);
  ver(18, cerca(litrosAntes, litrosDespues) && cerca(litrosDespues, 1000), 'la venta por surtidor no cambia los litros del día', [litrosAntes, litrosDespues]);
  // se vuelve a cerrar, ahora con la cuenta corriente adentro
  await abrirCierre(D2, 'Mañana'); await resp(); await cobros(1000000, 199920, 0);
  d = await dif();
  ver(11, /cz-bien/.test(d.clase) && /Sin diferencia/i.test(d.texto), 'cobrado = efectivo + tarjetas + QR + cuenta corriente + otros', d);
  await cerrar();
  c = await cierreDe(D2, 'Mañana');
  ver(6, c && c.estado === 'Cerrado' && cerca(c.total_vendido, 1339920) && cerca(c.cuenta_corriente, 140000) && c.diferencia === 0, 'el turno reabierto se cierra de nuevo con las cuentas nuevas', c && [c.estado, c.total_vendido, c.cuenta_corriente, c.diferencia]);
  // por cantidad y con envío: suman aparte del surtidor (en un turno todavía abierto)
  await nuevaVE({ fecha: D1, turno: 'Tarde', canal: 'Por cantidad', cobro: 'Contado', cantidad: 500, precio: 1300, patente: 'AB123CD' }); await guardarVE();
  await nuevaVE({ fecha: D1, turno: 'Tarde', canal: 'Con envío', cobro: 'Contado', cantidad: 200, precio: 1350, direccion: 'Calle 44 N.º 1234, La Plata', entrega: S.hoy, flete: 15000 });
  await p.fill(`${ve} label:has-text("Dirección de entrega") input`, ''); await p.click(`${ve} button[type=submit]`); await espera(300);
  ver(9, /dirección de entrega/.test(await errDe(ve)), 'una venta con envío pide la dirección', await errDe(ve));
  await p.fill(`${ve} label:has-text("Dirección de entrega") input`, 'Calle 44 N.º 1234, La Plata'); await guardarVE();
  ves = await especiales();
  const v2 = ves.find((v) => v.canal === 'Por cantidad'), v3 = ves.find((v) => v.canal === 'Con envío');
  ver(6, v2 && cerca(v2.importe, 650000) && v2.descuento === 0 && v3 && cerca(v3.importe, 270000) && cerca(v3.total, 285000) && cerca(v3.flete, 15000) && v3.fecha_entrega === S.hoy, 'las ventas por cantidad y con envío quedan guardadas (el envío, con su flete)', [v2, v3]);
  const cu1 = await p.evaluate((f) => window.ERP.cierre.cuentas(f, 'Shell', 'Tarde'), D1);
  ver(11, cerca(cu1.surtidor, 74995) && cerca(cu1.aparte, 935000) && cerca(cu1.vendido, 1009995), 'total del turno = surtidor + ventas por cantidad y con envío (con flete)', cu1);
  ver(4, (await p.locator('#tabla-ve tbody tr').count()) === 3, 'la lista muestra las tres ventas especiales', await p.locator('#tabla-ve tbody tr').count());

  /* --- resumen de ventas: una sola cuenta, igual a la suma de los turnos al centavo --- */
  await abrir(p, 'ven-res'); await espera(600);
  const comp = await p.evaluate(() => {
    const r2 = (v) => Math.round(v * 100) / 100, D = (x) => window.dash.data(x).data || [];
    const res = D('ven_resumen'), vf = D('ventas_fisicas').filter((r) => !/^anulad/i.test(r.estado || '')), ve = D('ventas_especiales').filter((r) => !/^anulad/i.test(r.estado || ''));
    // por estación: suma de los turnos (lo que muestra cada cierre) más las filas cargadas sin turno
    const turnos = new Map(); vf.forEach((r) => { if (r.turno) turnos.set(`${r.fecha}|${r.estacion}|${r.turno}`, r); });
    const porEst = {}, suma = (o, k, v) => { o[k] = r2((o[k] || 0) + v); };
    turnos.forEach((r) => suma(porEst, r.estacion, window.ERP.cierre.cuentas(r.fecha, r.estacion, r.turno).vendido));
    D('ventas_calc').filter((r) => !r.turno && r.importe != null).forEach((r) => suma(porEst, r.estacion, r.importe));
    const resEst = {}; res.forEach((r) => suma(resEst, r.estacion, r.importe));
    // por estación y producto, con una cuenta hecha aparte: filas − descuentos por surtidor + ventas aparte
    const porProd = {}, resProd = {};
    D('ventas_calc').filter((r) => r.importe != null).forEach((r) => suma(porProd, `${r.estacion}|${r.producto}`, r.importe));
    ve.forEach((v) => { if (v.canal === 'Por surtidor') suma(porProd, `${v.estacion}|${v.producto}`, -v.descuento); else { suma(porProd, `${v.estacion}|${v.producto}`, v.importe); if (v.flete) suma(porProd, `${v.estacion}|Flete de envíos`, v.flete); } });
    res.forEach((r) => suma(resProd, `${r.estacion}|${r.producto}`, r.importe));
    const pantalla = [...document.querySelectorAll('#vr-estaciones tbody tr')].map((tr) => [tr.cells[0].textContent, tr.cells[4].textContent.replace(/\s/g, '')]);
    return { porEst, resEst, porProd, resProd, pantalla, sinCostos: !/costo|margen/i.test(document.querySelector('#ven-res').textContent.replace(/No muestra costos ni márgenes\./, '')) };
  });
  const iguales = (a, b) => Object.keys({ ...a, ...b }).every((k) => Math.abs((a[k] || 0) - (b[k] || 0)) < 0.005);
  ver(18, Object.keys(comp.resEst).length >= 1 && iguales(comp.porEst, comp.resEst), 'Resumen de ventas = suma de los turnos, al centavo, por estación', [comp.porEst, comp.resEst]);
  ver(18, iguales(comp.porProd, comp.resProd), 'Resumen de ventas = suma por estación y producto, al centavo', [comp.porProd, comp.resProd]);
  const shellPant = (comp.pantalla.find((x) => x[0] === 'Shell') || [])[1];
  ver(19, shellPant === `$${(comp.resEst.Shell || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.replace(/\s/g, ''), 'la tabla «Comparación entre estaciones» muestra ese mismo total', [shellPant, comp.resEst.Shell]);
  ver(19, comp.sinCostos, 'el Resumen de ventas no muestra costos ni márgenes');

  /* --- anular una venta especial: reabre el turno y anula su cargo --- */
  await abrir(p, 'ven-esp'); await espera(400);
  await p.click(`#tabla-ve tbody tr:has-text("${v1 ? v1.id : 'x'}") button[aria-label^="Anular"]`); await espera(2500);
  const v1b = await enBase(`data/erp/ventas_especiales/${v1 ? v1.id : 'x'}`), cargoB = await enBase(`data/erp/cuentas/CTA-${v1 ? v1.id : 'x'}`);
  c = await cierreDe(D2, 'Mañana');
  ver(8, v1b && v1b.estado === 'Anulada' && !!v1b.motivo_anulacion && cargoB && cargoB.estado === 'Anulado' && c && c.estado === 'Borrador' && c.reaperturas.length === 2, 'anular la venta especial la deja «Anulada», anula su cargo y reabre el turno', [v1b && v1b.estado, cargoB && cargoB.estado, c && c.estado]);
  ver(8, (await p.locator(`#tabla-ve tbody tr:has-text("${v1 ? v1.id : 'x'}")`).count()) === 1, 'la venta anulada sigue a la vista en la lista (no se borra)');
  await abrirCierre(D2, 'Mañana'); await resp(); await cobros(1000000, 349910, 0); await cerrar();
  c = await cierreDe(D2, 'Mañana');
  ver(6, c && c.estado === 'Cerrado' && cerca(c.total_vendido, 1349910) && c.cuenta_corriente === 0, 'sin la venta especial el turno vuelve a su total de surtidor', c && [c.estado, c.total_vendido]);

  /* --- revisión del turno con diferencia (Gerencia o Administrador) y reapertura con motivo --- */
  await abrirCierre(D2, 'Noche');
  await p.fill(`${cz} .cz-nota`, 'Hablado con la encargada');
  await p.click(`${cz} .ci-pie button:has-text("Marcar revisado")`); await p.waitForSelector(cz, { state: 'detached', timeout: 20000 }); await espera(1000);
  c = await cierreDe(D2, 'Noche');
  ver(7, c && c.estado === 'Revisado' && c.revisado_por === S.uid && c.revision_nota === 'Hablado con la encargada' && cerca(c.diferencia, 49990), 'marcar revisado cambia el estado y no toca los importes', c && [c.estado, c.revision_nota, c.diferencia]);
  ver(15, (await p.evaluate(() => window.ERP.cierre.sinRevisar().length)) === 0, 'el turno revisado deja de figurar entre los pendientes');
  await abrirCierre(D2, 'Tarde');
  await p.click(`${cz} .ci-pie button:has-text("Reabrir turno")`); await p.waitForSelector(cz, { state: 'detached', timeout: 20000 }); await espera(1200);
  c = await cierreDe(D2, 'Tarde');
  const cf = await h.CUADRO.ultimo(p);
  ver(7, c && c.estado === 'Borrador' && c.reaperturas.length === 1 && c.reaperturas[0].motivo === 'Motivo de la prueba integral' && cf && cf.motivo, 'reabrir un turno pide el motivo y lo deja anotado', [c && c.estado, cf && cf.titulo]);
  await abrirCierre(D2, 'Tarde'); await resp(); await cobros(0, 0, 0); await cerrar();

  const hist = ((await enBase('data/erp/historial')) || []).filter((x) => ['turnos_cierre', 'ventas_especiales'].includes(x.coleccion));
  const acc = (re, col) => hist.some((x) => re.test(x.accion) && (!col || x.coleccion === col));
  ver(23, acc(/^Cierre de turno$/) && acc(/después de reabrir/) && acc(/Reapertura/) && acc(/Revisión/) && acc(/^Alta$/, 'ventas_especiales') && acc(/^Anulación$/, 'ventas_especiales') && hist.every((x) => x.usuario === S.uid), 'historial: cierre, reapertura, revisión, y alta y anulación de ventas especiales, con la persona', [...new Set(hist.map((x) => x.accion))]);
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

  /* caja histórica: ya no se carga por pantalla (el efectivo se rinde en el cierre de cada turno). Lo que había queda de
     consulta y sus saldos se siguen calculando igual: los movimientos de prueba entran como los históricos, por fuera de la pantalla. */
  const cajaHist = async (id, campos) => { await fetch(`${h.FS}/data/erp/caja?documentId=${id}`, { method: 'POST', headers: { ...h.dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries({ fecha: hoy, estacion: 'Shell', estado: 'Registrado', ...campos }).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : { stringValue: v }])) }) }); };
  await abrir(p, 'teso-caja');
  ver(15, !(await p.$('#form-caja')) && (await p.locator('#teso-caja form').count()) === 0, 'Caja histórica no tiene formulario de carga');
  for (const [i, [tipo, sentido, importe]] of [['Saldo inicial', 'Entrada', 100000], ['Ingreso', 'Entrada', 50000], ['Egreso', 'Salida', 20000]].entries()) await cajaHist(`CAJ-HIST-${i + 1}`, { tipo, sentido, importe, concepto: `${tipo} de prueba` });
  await h.espera(1500);
  const cs = (await filas(p, 'caja_saldos')).find((x) => x.estacion === 'Shell') || {};
  ver(15, cerca(cs.saldo, 130000), 'saldo de caja = saldo inicial + ingresos − egresos', cs.saldo);
  ver(15, cerca(cs.ingresos, 50000) && cerca(cs.egresos, 20000), 'ingresos y egresos de caja por separado', [cs.ingresos, cs.egresos]);
  // los movimientos de caja son de la caja: no entran al consolidado de egresos ni a lo pendiente
  await paso('caja', { efectivo: 130000, consolidado: 0, consolidadoN: 0, pagar: 0, cobrar: 0 }, 15);
  await cajaHist('CAJ-HIST-4', { tipo: 'Depósito en banco', sentido: 'Salida', importe: 10000, concepto: 'Depósito de prueba' }); await h.espera(1200);
  await paso('depósito de caja en el banco (sale de caja y no es un gasto)', { efectivo: -10000, consolidado: 0 }, 15);
  await cajaHist('CAJ-HIST-5', { tipo: 'Retiro', sentido: 'Salida', importe: 5000, concepto: 'Retiro que se anula' }); await h.espera(1200);
  await paso('retiro', { efectivo: -5000, consolidado: 0 }, 15);
  // un movimiento histórico anulado no cuenta en el saldo
  await fetch(`${h.FS}/data/erp/caja/CAJ-HIST-5?updateMask.fieldPaths=estado&updateMask.fieldPaths=motivo_anulacion`, { method: 'PATCH', headers: { ...h.dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { estado: { stringValue: 'Anulado' }, motivo_anulacion: { stringValue: 'prueba integral' } } }) }); await h.espera(1200);
  await paso('retiro anulado: vuelve el saldo', { efectivo: 5000, consolidado: 0 }, 15);
  await abrir(p, 'teso-caja'); await p.waitForTimeout(300);
  ver(15, (await p.locator('#tabla-caja tbody tr').count()) >= 5 && (await p.locator('#tabla-caja tbody button[title="Editar"], #tabla-caja tbody button[data-quitar]').count()) === 0, 'Caja histórica muestra los movimientos y no ofrece editar ni anular', await p.locator('#tabla-caja tbody tr').count());

  /* egresos */
  r = await cargar(p, 'fin-egresos', 'form-egr', { fecha: hoy, concepto: 'Servicio de prueba', categoria: 'Servicios', beneficiario: PROV, medio: 'Transferencia', banco: BANCO, estacion: 'Shell', estado: 'Pagado', neto: 100000, iva: 21000 });
  ver(6, await p.evaluate(() => !document.getElementById('form-egr').elements.proyecto), 'el formulario de egresos ya no tiene el campo Proyecto');
  ver(6, r.ok && r.id, 'egreso pagado', r.mensaje || r.invalido); S.ids.egr1 = r.id;
  const e1 = await enBase(`data/erp/egresos/${r.id}`);
  ver(11, e1 && cerca(e1.importe, 121000) && cerca(e1.impuestos, 21000), 'total = subtotal + impuestos', e1 && [e1.importe, e1.impuestos]);
  await paso('egreso pagado', { pagado: 121000, pendiente: 0, consolidado: 121000, consolidadoN: 1, pagar: 0, efectivo: 0 });
  r = await cargar(p, 'fin-egresos', 'form-egr', { fecha: mas(10), concepto: 'Honorarios de prueba', categoria: 'Honorarios', medio: 'Transferencia', estacion: 'YPF', estado: 'Pendiente', neto: 50000 });
  S.ids.egr2 = r.id;
  await paso('egreso pendiente', { pendiente: 50000, pagado: 0, consolidado: 50000, consolidadoN: 1 });
  r = await cargar(p, 'fin-egresos', 'form-egr', { fecha: hoy, concepto: 'Mantenimiento de prueba', categoria: 'Mantenimiento', medio: 'Efectivo', estacion: 'Tolosa', estado: 'Pagado', neto: 30000 });
  S.ids.egr3 = r.id;
  await paso('egreso de Tolosa', { pagado: 30000, consolidado: 30000 });

  /* factura recibida → pago por transferencia → un solo egreso */
  r = await cargar(p, 'adm-fac', 'form-fac', { tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000101', tercero: PROV, fecha: hoy, vence: mas(5), categoria: 'Servicios', estacion: 'Shell', neto: 200000, iva: 42000 });
  ver(6, r.ok && r.id, 'factura recibida', r.mensaje || r.invalido); S.ids.fac1 = r.id;
  await paso('factura recibida pendiente', { pendiente: 242000, consolidado: 242000, consolidadoN: 1, pagar: 242000 });
  await pagarFactura('0001-00000101', 'Transferencia');
  let egresos = (await enBase('data/erp/egresos')).filter((x) => x.origen_id === S.ids.fac1);
  ver(18, egresos.length === 1 && cerca(egresos[0].importe, 242000) && egresos[0].estado === 'Pagado', 'pagar la factura deja un solo egreso por el total', egresos.length);
  ver(18, (await enBase(`data/erp/facturas/${S.ids.fac1}`)).estado === 'Pagada', 'la factura queda pagada');
  await paso('pago de la factura (pasa de pendiente a pagado, no se suma otra vez)', { pendiente: -242000, pagado: 242000, consolidado: 0, consolidadoN: 0, pagar: -242000 });
  await abrir(p, 'adm-fac'); await p.waitForTimeout(300);
  ver(10, (await p.locator('tr:has-text("0001-00000101") .ci-pagar').count()) === 0, 'una factura pagada no ofrece pagarla otra vez');

  /* cuenta corriente que repite la factura: no se suma */
  r = await cargar(p, 'fin-ctas', 'form-cuentas', { tipo: 'Pagar', tercero: PROV, comprobante: 'Factura A 0001-00000101', estacion: 'Shell', fecha: hoy, vencimiento: mas(5), neto: 242000 });
  ver(6, r.ok && r.id, 'cuenta a pagar', r.mensaje || r.invalido); S.ids.ctaRepite = r.id;
  await paso('cuenta a pagar que repite una factura ya cargada', { consolidado: 0, pagar: 0 }, 10);

  /* factura recibida → pago con cheque → un solo egreso; el cheque queda anotado en la factura y se carga en GSala Finanzas */
  r = await cargar(p, 'adm-fac', 'form-fac', { tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000102', tercero: PROV, fecha: hoy, vence: mas(6), categoria: 'Compras', estacion: 'Shell', neto: 50000, iva: 10500 });
  S.ids.fac2 = r.id;
  await paso('segunda factura recibida', { pendiente: 60500, consolidado: 60500, pagar: 60500 });
  await pagarFactura('0001-00000102', 'Cheque', { numero: '5001', fecha: mas(8) });
  egresos = (await enBase('data/erp/egresos')).filter((x) => x.origen_id === S.ids.fac2);
  const fq = await enBase(`data/erp/facturas/${S.ids.fac2}`);
  ver(13, egresos.length === 1 && egresos[0].estado === 'Pagado' && egresos[0].medio === 'Cheque', 'pagar con cheque deja un solo egreso pagado', egresos.map((x) => [x.estado, x.medio]));
  ver(13, fq.estado === 'Pagada' && fq.cheque_banco === BANCO && fq.cheque_numero === '5001' && fq.cheque_fecha === mas(8), 'el banco, el número y la fecha del cheque quedan anotados en la factura', [fq.estado, fq.cheque_banco, fq.cheque_numero, fq.cheque_fecha]);
  ver(13, ((await enBase('data/erp/cheques')) || []).length === 0, 'el ERP ya no crea registros de cheques (se cargan en GSala Finanzas)');
  await paso('pago con cheque: cuenta una sola vez', { pendiente: -60500, pagado: 60500, consolidado: 0, consolidadoN: 0, pagar: -60500 });

  /* orden de compra → factura → pago: una sola vez en el consolidado */
  r = await cargar(p, 'compras-oc', 'form-oc', { numero: 'OC-INT-1', fecha: hoy, proveedor: PROV, estacion: 'Shell', categoria: 'Insumos', concepto: 'Insumos de prueba', fecha_pago: mas(12), neto: 500000 });
  ver(6, r.ok && r.id, 'orden de compra', r.mensaje || r.invalido); S.ids.oc = r.id;
  await paso('orden de compra pendiente', { pendiente: 500000, consolidado: 500000, consolidadoN: 1, pagar: 0 });
  await abrir(p, 'compras-oc'); await p.waitForTimeout(300);
  await p.click('tr:has-text("OC-INT-1") .ci-fac'); await p.waitForTimeout(600);
  r = await cargar(p, 'adm-fac', 'form-fac', { numero: '0001-00000103', vence: mas(12) }, { editar: true });
  ver(6, r.ok && r.id, 'factura registrada desde la orden de compra', r.mensaje || r.invalido); S.ids.fac3 = r.id;
  const f3 = r.id ? await enBase(`data/erp/facturas/${r.id}`) : null;
  ver(18, f3 && f3.oc_id === S.ids.oc && cerca(f3.total, 500000), 'la factura queda vinculada a la orden y con su importe', f3 && [f3.oc_id, f3.total]);
  await paso('factura de la orden: no se suma a la orden en el consolidado', { consolidado: 0, consolidadoN: 0, pendiente: 0, pagar: 500000 });
  await pagarFactura('0001-00000103', 'Transferencia');
  const pagos = (await enBase('data/erp/pagos_prov')).filter((x) => x.factura_id === S.ids.fac3);
  ver(18, pagos.length === 1 && cerca(pagos[0].importe, 500000) && pagos[0].oc_id === S.ids.oc, 'pagar la factura de una orden deja un solo pago de la orden', pagos.length);
  ver(18, (await enBase('data/erp/egresos')).filter((x) => x.origen_id === S.ids.fac3).length === 0, 'y no genera además un egreso');
  const oc = (await filas(p, 'oc_saldos')).find((x) => x.id === S.ids.oc) || {};
  ver(18, oc.estado === 'Pagada' && cerca(oc.saldo, 0), 'la orden queda pagada y sin saldo', [oc.estado, oc.saldo]);
  await paso('pago de la orden (orden + factura + pago = un solo movimiento)', { pendiente: -500000, pagado: 500000, consolidado: 0, consolidadoN: 0, pagar: -500000 });

  /* cobros */
  r = await cargar(p, 'fin-ctas', 'form-cuentas', { tipo: 'Cobrar', tercero: CLI, comprobante: 'Saldo inicial', estacion: 'Shell', fecha: hoy, vencimiento: mas(15), neto: 80000 });
  S.ids.cta = r.id;
  await paso('cuenta a cobrar', { cobrar: 80000, consolidado: 0 });
  r = await cargar(p, 'adm-fac', 'form-fac', { tipo: 'Emitida', comprobante: 'Factura A', numero: '0002-00000201', tercero: CLI, fecha: hoy, vence: mas(7), categoria: 'Ventas', estacion: 'Shell', neto: 300000, iva: 63000 });
  ver(6, r.ok && r.id, 'factura emitida', r.mensaje || r.invalido); S.ids.fac4 = r.id;
  await paso('factura emitida pendiente', { cobrar: 363000, pagar: 0, consolidado: 0 });
  await pagarFactura('0002-00000201', 'Cheque', { numero: '7001', fecha: mas(9) });
  const fc = await enBase(`data/erp/facturas/${S.ids.fac4}`);
  ver(13, fc.estado === 'Cobrada' && fc.cheque_numero === '7001' && fc.cheque_fecha === mas(9), 'cobrar con cheque deja la factura cobrada, con el cheque anotado', [fc.estado, fc.cheque_numero, fc.cheque_fecha]);
  ver(13, ((await enBase('data/erp/cheques')) || []).length === 0 && (await enBase('data/erp/egresos')).filter((x) => x.origen_id === S.ids.fac4).length === 0, 'un cobro no genera cheques ni egresos en el ERP');
  await paso('cobro con cheque: la factura sale de lo pendiente (una sola vez)', { cobrar: -363000, consolidado: 0 });
  r = await cargar(p, 'adm-fac', 'form-fac', { tipo: 'Emitida', comprobante: 'Factura B', numero: '0002-00000202', tercero: CLI, fecha: hoy, vence: mas(20), categoria: 'Ventas', estacion: 'YPF', neto: 100000 });
  S.ids.fac5 = r.id;
  await paso('factura emitida de YPF', { cobrar: 100000 });

  S.f = f;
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
  await paso('plan propio: cada cuota figura una vez como pendiente', { planPend: 600000, planPag: 0, consolidado: 0 });
  const cuotas = await p.evaluate((id) => window.dash.data('planes_cuotas').data.filter((c) => c.plan_id === id).map((c) => ({ id: c.id, vence: c.vence })), r.id);
  await pagarCuota(cuotas[0].id, cuotas[0].vence);
  pl = await enBase(`data/erp/planes_fin/${S.ids.plan}`);
  ver(14, cerca(pl.cuotas[0].pagado, 100000) && pl.cuotas[0].fecha_pago === S.hoy, 'el pago de la cuota queda en el plan', pl.cuotas[0]);
  await paso('cuota del plan pagada: pasa de pendiente a pagada', { planPend: -100000, planPag: 100000 });

  // plan de la planilla: cinco cuotas de 10.000 pendientes
  ver(14, cerca(await resumen(), 50000), 'plan de la planilla: saldo = cuotas pendientes × cuota', await resumen());
  const pp = await p.evaluate(() => window.dash.data('planes_cuotas').data.filter((c) => c.origen === 'Planilla').map((c) => ({ id: c.id, vence: c.vence })));
  ver(14, pp.length === 5, 'las cinco cuotas en el calendario de planes', pp.length);
  await pagarCuota(pp[0].id, pp[0].vence);
  const reg = await enBase(`data/erp/plan_cuotas/${pp[0].id}`);
  ver(14, reg && cerca(reg.pagado, 10000), 'el pago de la cuota de la planilla queda registrado', reg && reg.pagado);
  ver(14, cerca(await resumen(), 40000), 'la cuota pagada ya no cuenta como pendiente en el saldo de planes', await resumen());
  await paso('cuota de la planilla pagada: deja de estar pendiente', { planPend: -10000, planPag: 10000 });
  const li = await cuotaEnCalendario(pp[0].id, pp[0].vence);
  await li.locator('button:has-text("Volver a pendiente")').click(); await p.waitForTimeout(900);
  const cfc = await h.CUADRO.ultimo(p);
  ver(14, (await enBase(`data/erp/plan_cuotas/${pp[0].id}`)) === null && cerca(await resumen(), 50000), 'volver a pendiente deshace el pago');
  ver(14, cfc && /^Anular pago de cuota$/.test(cfc.titulo) && cfc.motivo && /10\.000,00/.test(cfc.texto), 'volver a pendiente pasa por el cuadro y pide motivo', cfc && cfc.titulo);
  await paso('pago deshecho', { planPend: 10000, planPag: -10000 });
  await pagarCuota(pp[0].id, pp[0].vence);
  await paso('pago registrado otra vez', { planPend: -10000, planPag: 10000 });
}

/* ============ 12 · calendarios de vencimientos ============ */
async function calendario(h) {
  const { S, ver, abrir, filas } = h; const p = S.p;
  console.log('12 · calendarios');
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' })); await abrir(p, 'fin-planes'); await p.waitForTimeout(400);
  const cuotasPlan = await filas(p, 'planes_cuotas');
  ver(12, new Set(cuotasPlan.map((x) => x.id)).size === cuotasPlan.length && cuotasPlan.length === 11, 'cada cuota de plan aparece una sola vez en el calendario de planes (6 propias + 5 de la planilla)', cuotasPlan.length);
  ver(12, cuotasPlan.filter((x) => Number(x.pagado) > 0).length === 2, 'las dos cuotas pagadas figuran como pagadas, no como pendientes', cuotasPlan.filter((x) => Number(x.pagado) > 0).length);
  ver(12, cuotasPlan.every((x) => /^\d{4}-\d\d-\d\d$/.test(x.vence)), 'todas las cuotas tienen su fecha de vencimiento');
  const visibles = await p.evaluate(() => document.querySelectorAll('[data-draw="plcal"] .gs-cal-ev, [data-draw="plcal"] [data-dia], [data-draw="plcal"] [data-fecha]').length);
  ver(12, visibles > 0, 'el calendario de planes dibuja los vencimientos del mes', visibles);
  await p.click('#plcal-next'); await p.waitForTimeout(250); await p.click('#plcal-hoy'); await p.waitForTimeout(200);
  ver(12, (await p.locator('[data-draw="plcal"]').count()) === 1, 'navegación de meses y vuelta a hoy');
  // lo retirado no tiene calendario propio: su dirección abre Inicio con el aviso
  await abrir(p, 'teso-cal'); await p.waitForTimeout(250);
  ver(12, (await p.evaluate(() => window.ERP.nav.mod)) === 'dash' && /GSala Finanzas/.test(await p.textContent('#aviso-retiro')), 'el calendario financiero (cheques y préstamos) ya no está: su dirección abre Inicio con el aviso');
  await abrir(p, 'adm-venc'); await p.waitForTimeout(300);
  ver(12, (await p.locator('[data-subpanel="adm-venc"] tr:has-text("Vencimiento de prueba")').count()) >= 1, 'el vencimiento figura en la lista de Vencimientos');
  const al = await filas(p, 'alertas');
  ver(12, al.some((x) => /Vencimiento de prueba/.test(x.texto)), 'el vencimiento próximo genera su alerta', al.length);
}

/* ============ 5 · filtros por empresa ============ */
async function empresas(h) {
  const { S, ver, cerca, abrir, foto } = h; const p = S.p;
  console.log('5 · filtros por empresa');
  const F = {}; for (const e of ['grupo', 'shell', 'ypf', 'alvemem', 'tolosa', 'olmos']) F[e] = await foto(p, e);
  const campos = ['consolidado', 'pagado', 'pendiente', 'efectivo', 'pagar', 'cobrar'];
  ver(5, campos.every((k) => cerca(F.shell[k] + F.ypf[k] + F.alvemem[k], F.grupo[k])), 'Shell + YPF + Alvemem = Grupo en egresos, caja y pendientes (nada se cuenta en dos empresas)', campos.map((k) => [k, F.shell[k] + F.ypf[k] + F.alvemem[k], F.grupo[k]]).filter((x) => !cerca(x[1], x[2])));
  ver(5, campos.every((k) => cerca(F.tolosa[k] + F.olmos[k], F.alvemem[k])), 'Tolosa + Olmos = Alvemem');
  ver(5, cerca(F.tolosa.consolidado, 30000) && cerca(F.olmos.consolidado, 0), 'el egreso de Tolosa solo aparece en Tolosa y en Alvemem', [F.tolosa.consolidado, F.olmos.consolidado]);
  ver(5, cerca(F.ypf.cobrar, 100000) && cerca(F.shell.cobrar, 80000) && cerca(F.shell.efectivo, 120000) && cerca(F.ypf.efectivo, 0), 'cobros pendientes y caja de cada empresa', [F.ypf.cobrar, F.shell.cobrar, F.shell.efectivo, F.ypf.efectivo]);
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

/* ============ 16 y 17 · retiros de la fase 2 y resumen de solo lectura para GSala ============ */
const fs = require('node:fs');
const aCampo = (v) => (typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'boolean' ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(aCampo) } } : { stringValue: String(v) });
const aCampos = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, aCampo(v)]));
const RETIRADAS = { teso: ['teso', 'teso-dash', 'teso-bancos', 'teso-prest', 'teso-acu', 'teso-vn', 'fin-chcal', 'teso-cal', 'teso-flujo', 'teso-pos', 'teso-tablero', 'fin-deudas', 'fin-cheques', 'caja-bancos', 'caja-ext', 'teso-extractos', 'teso-conc'], res: ['fin-tablero', 'fin-resultados', 'fin-balance', 'est-comp', 'est-ind', 'est', 'empresa', 'pyl', 'rep-met'], pry: ['pry', 'pry-tablero', 'pry-roi', 'pry-lista', 'rep-roi', 'rep', 'roi'], opor: ['com-opor', 'oportunidades'] };
const AVISO = { teso: /^Tesorería ahora está en GSala Finanzas\./, res: /^El estado de resultados ahora está en GSala Finanzas\./, pry: /^Proyectos ya no forma parte del ERP\.$/, opor: /^La pantalla Oportunidades se retiró\./ };
const CONGELADAS = ['prestamos', 'lineas_credito', 'bancos', 'cuentas_banco', 'extractos', 'extracto_mov', 'conciliacion', 'cheques', 'cheques_estado', 'proyectos', 'oportunidades'];
async function retiros(h) {
  const { S, ver, cerca, cargar, abrir, filas, foto, delta, enBase, FS, dueño, espera, token, pedir } = h; const p = S.p;
  console.log('16-17 · retiros de la fase 2 y resumen para GSala');
  const hoy = S.hoy, mas = S.mas;
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' }));
  /* lo que el ERP tenía cargado antes del retiro: se siembra por fuera de la pantalla, como si viniera de antes */
  const viejo = {
    'prestamos/PMO-VIEJO-1': { banco: 'Banco Viejo Uno', estacion: 'Shell', descripcion: 'Préstamo guardado de antes', capital: 1200000, cuotas_n: 12, tna: 60, primer_vencimiento: mas(20), estado: 'Vigente' },
    'lineas_credito/LIN-VIEJA-1': { banco: 'Banco Viejo Uno', estacion: 'Shell', tipo: 'VN', autorizado: 1000000, utilizado: 250000, estado: 'Vigente' },
    'bancos/BAN-VIEJO-1': { nombre: 'Banco Viejo Uno', estado: 'Activa' },
    'cuentas_banco/BCO-VIEJA-1': { banco: 'Banco Viejo Uno', cuenta: 'CC 900/1', estacion: 'Shell', saldo_disponible: 7777777, fecha_actualizacion: hoy, estado: 'Vigente' },
    'extractos/EXT-VIEJO-1': { banco: 'Banco Viejo Uno', periodo: hoy.slice(0, 7), estacion: 'Shell', estado: 'Cargado' },
    'extracto_mov/MOV-VIEJO-1': { extracto_id: 'EXT-VIEJO-1', fecha: hoy, descripcion: 'Movimiento guardado de antes', importe: -5555, estado: 'Sin conciliar' },
    'conciliacion/CON-VIEJA-1': { extracto_id: 'EXT-VIEJO-1', estado: 'Abierta' },
    'cheques/CHQ-VIEJO-1': { direccion: 'Emitido', estado: 'Emitido', empresa: 'Shell (DSB)', banco: 'Banco Viejo Uno', numero: '90001', beneficiario: 'Beneficiario Viejo SA', importe: 3333333, fecha_emision: hoy, fecha_pago: mas(3) },
    'cheques_estado/CHE-VIEJO-1': { estado: 'Debitado / Pagado' },
    'proyectos/PRY-VIEJO-1': { nombre: 'Proyecto guardado de antes', estacion: 'Tolosa', presupuesto: 9000000, ejecutado: 1000000, estado: 'En curso', adjuntos: [] },
    'proyectos/PRY-VIEJO-2': { nombre: 'Otro proyecto guardado', estacion: 'YPF', presupuesto: 500000, estado: 'Planificado' },
    'oportunidades/OPO-VIEJA-1': { cliente: 'Cliente de una oportunidad guardada', servicio: 'Convenio de flota', etapa: 'Cotizada', monto: 2500000, estacion: 'Shell' },
    'egresos/EGR-DE-PROYECTO-1': { fecha: hoy, concepto: 'Obra del proyecto viejo', categoria: 'Mantenimiento', beneficiario: 'Constructora Vieja SA', medio: 'Transferencia', estacion: 'Tolosa', estado: 'Pagado', importe: 250000, proyecto: 'PRY-VIEJO-1', creado: `${hoy}T00:00:00.000Z` },
  };
  const f0 = await foto(p);
  const al0 = (await filas(p, 'alertas')).length, no0 = (await filas(p, 'notificaciones')).length, kp0 = JSON.stringify(await filas(p, 'kpis'));
  const base = FS.replace(/^https?:\/\/[^/]+\/v1\//, '');
  const r0 = await fetch(`${FS}:commit`, { method: 'POST', headers: { ...dueño.headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: Object.entries(viejo).map(([ruta, d]) => ({ update: { name: `${base}/data/erp/${ruta}`, fields: aCampos(d) } })) }) });
  ver(16, r0.ok, 'se siembran registros de lo retirado, como los que quedaron guardados', r0.status);
  await p.waitForFunction(() => (window.dash.data('egresos').data || []).some((r) => r.id === 'EGR-DE-PROYECTO-1'), null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(600);
  const cuenta = async () => Object.fromEntries(await Promise.all(CONGELADAS.map(async (c) => [c, ((await enBase(`data/erp/${c}`)) || []).length])));
  const n0 = await cuenta();
  ver(16, n0.proyectos === 2 && CONGELADAS.every((c) => n0[c] >= 1), 'las once colecciones retiradas (las diez de la fase 2 y Oportunidades) tienen registros guardados', n0);

  /* nada de lo guardado se cuela en los números ni en los avisos: solo se suma el egreso (que sigue siendo un egreso) */
  const d1 = delta(f0, await foto(p));
  ver(16, cerca(d1.consolidado, 250000) && d1.consolidadoN === 1 && cerca(d1.pagado, 250000), 'el egreso que estaba vinculado a un proyecto sigue contando como egreso', [d1.consolidado, d1.consolidadoN]);
  ver(16, cerca(d1.efectivo, 0) && cerca(d1.pagar, 0) && cerca(d1.cobrar, 0) && cerca(d1.pendiente, 0) && cerca(d1.planPend, 0), 'un saldo bancario, un cheque emitido y un préstamo guardados no mueven la caja ni lo pendiente', d1);
  ver(16, (await filas(p, 'alertas')).length === al0 && (await filas(p, 'notificaciones')).length === no0 && JSON.stringify(await filas(p, 'kpis')) === kp0, 'ni generan alertas, avisos o indicadores (cheque a 3 días, cuota de préstamo, proyecto en curso)', [al0, no0]);
  const enMemoria = await p.evaluate((cols) => cols.filter((c) => { try { const d = window.dash.data(c); return d && d.status === 'ok' && Array.isArray(d.data) && d.data.length > 0; } catch { return false; } }), [...CONGELADAS, 'cheques_reg', 'cheques_todos']);
  ver(16, enMemoria.length === 0, 'la pantalla ni siquiera pide esas colecciones a la base', enMemoria);

  /* cada dirección vieja abre Inicio con su aviso de una línea */
  const mal = [];
  for (const [cual, dirs] of Object.entries(RETIRADAS)) for (const dir of dirs) {
    await abrir(p, 'fin-egresos');
    await p.evaluate((d) => { location.hash = `#${d}`; }, dir); await p.waitForTimeout(200);
    const e = await p.evaluate(() => ({ mod: window.ERP.nav.mod, sub: window.ERP.nav.sub, aviso: document.querySelector('#aviso-retiro').hidden ? '' : document.querySelector('#aviso-retiro').innerText.trim(), dash: !document.querySelector('[data-panel="dash"]').hidden }));
    if (!(e.mod === 'dash' && e.dash && AVISO[cual].test(e.aviso))) mal.push([dir, e]);
  }
  const nDir = Object.values(RETIRADAS).flat().length;
  const enSistema = await p.evaluate(() => Object.keys(window.ERP_RETIRADAS).sort());
  ver(16, JSON.stringify(enSistema) === JSON.stringify(Object.values(RETIRADAS).flat().sort()), 'la prueba recorre todas las direcciones que el sistema da por retiradas', enSistema.length);
  ver(16, mal.length === 0, `las ${nDir} direcciones viejas (Tesorería, resultados y Proyectos) abren Inicio con su aviso`, mal.slice(0, 3));
  await p.evaluate(() => { location.hash = '#teso-prest'; }); await p.waitForTimeout(200);
  const enlace = await p.evaluate(() => { const a = document.querySelector('#aviso-retiro a'); return a ? [a.textContent, a.href, a.target, a.rel] : null; });
  ver(16, enlace && /Abrir GSala Finanzas/.test(enlace[0]) && /^https:\/\/gsala-finanzas\.web\.app\/?$/.test(enlace[1]) && enlace[2] === '_blank' && /noopener/.test(enlace[3]), 'el aviso de Tesorería ofrece abrir GSala Finanzas en otra pestaña', enlace);
  const lugar = await p.evaluate(() => { window.scrollTo(0, 0); const a = document.querySelector('#aviso-retiro').getBoundingClientRect(), m = document.querySelector('#dash .md').getBoundingClientRect(); return { aviso: [Math.round(a.top), Math.round(a.bottom)], inicio: Math.round(m.top), alto: window.innerHeight }; });
  ver(16, lugar.aviso[0] >= 0 && lugar.aviso[1] <= lugar.inicio && lugar.aviso[1] < lugar.alto, 'el aviso se ve arriba de todo, antes del contenido del Inicio, sin tener que bajar', lugar);
  const nombrados = await p.evaluate(() => { const re = /Deudas y financiamiento|Saldos bancarios|Extractos y conciliación|Metodología y supuestos|Calendario financiero|Flujo de fondos|Posición financiera|Estado de resultados por|Tablero de proyectos/i; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); const r = []; for (let n = w.nextNode(); n; n = w.nextNode()) { if (/^(SCRIPT|STYLE|TEMPLATE)$/.test(n.parentElement.tagName)) continue; if (re.test(n.nodeValue)) r.push(n.nodeValue.trim().slice(0, 90)); } return r; });
  ver(16, nombrados.length === 0, 'ningún texto de la página, tampoco dentro de los formularios cerrados, nombra una pantalla retirada', nombrados.slice(0, 4));
  await p.evaluate(() => { location.hash = '#pry-tablero'; }); await p.waitForTimeout(200);
  ver(16, (await p.locator('#aviso-retiro a').count()) === 0, 'el aviso de Proyectos no lleva a ningún lado (Proyectos no pasó a otro sistema)');
  await abrir(p, 'fin-egresos'); await p.waitForTimeout(200);
  ver(16, await p.evaluate(() => document.querySelector('#aviso-retiro').hidden), 'al ir a una sección vigente el aviso se va');
  await p.evaluate(() => window.ERP.ir('fin-cheques')); await p.waitForTimeout(200);
  ver(16, (await p.evaluate(() => window.ERP.nav.mod)) === 'dash' && AVISO.teso.test(await p.evaluate(() => document.querySelector('#aviso-retiro').innerText.trim())), 'un enlace interno viejo (por ejemplo, desde un aviso guardado) también termina en Inicio con el aviso');

  /* ni el menú, ni el buscador, ni «＋ Nuevo» ofrecen lo retirado */
  const menu = await p.evaluate(() => ({ subs: [...document.querySelectorAll('.gs-subnav-btn[data-go], .gs-subtab[data-sub]')].map((b) => b.dataset.go || b.dataset.sub), textos: [...document.querySelectorAll('.gs-navgrp .sp-tab span, .gs-subnav-btn, .gs-subtab')].map((b) => b.textContent.trim()) }));
  const todasViejas = Object.values(RETIRADAS).flat();
  ver(16, !menu.subs.some((x) => todasViejas.includes(x)) && !menu.textos.some((t) => /tesorer|cheque|pr[eé]stamo|extracto|concilia|proyecto|resultado|balance|ROI|rentab/i.test(t)), 'ningún menú ni solapa lleva a Tesorería, cheques, préstamos, extractos, resultados o Proyectos', menu.textos.filter((t) => /tesorer|cheque|pr[eé]stamo|extracto|concilia|proyecto|resultado|balance|ROI|rentab/i.test(t)));
  const busca = async (q) => { await p.keyboard.press('Control+k'); await p.waitForSelector('.r-paleta:not([hidden])'); await p.fill('.r-paleta-inp', q); await p.waitForTimeout(120); const r = await p.evaluate(() => [...document.querySelectorAll('.r-paleta-lista li')].map((l) => l.innerText.replace(/\n/g, ' '))); await p.keyboard.press('Escape'); return r; };
  const hallados = {}; for (const q of ['tesoreria', 'cheque', 'prestamo', 'extracto', 'conciliacion', 'proyecto', 'resultados', 'flujo', 'banco']) { const r = await busca(q); if (!(r.length === 1 && /No hay resultados/.test(r[0]))) hallados[q] = r; }
  ver(16, Object.keys(hallados).length === 0, 'el buscador no devuelve menús ni acciones retiradas', hallados);
  ver(16, (await busca('egresos')).some((t) => /Finanzas › Egresos/.test(t)), 'y sigue encontrando lo vigente');
  const textoInicio = await p.evaluate(() => { window.ERP.abrir('dash', null, true); return document.querySelector('[data-panel="dash"]').innerText; });
  ver(16, !/EBITDA|margen|resultado neto|saldo bancario|deuda (bancaria|financiera|total)|rentabilidad|cheques?/i.test(textoInicio) && /Ventas del día/.test(textoInicio) && /Turnos pendientes/.test(textoInicio) && /Gastos del mes/.test(textoInicio) && /Vencimientos/.test(textoInicio), 'Inicio muestra ventas del día, turnos pendientes, gastos del mes y vencimientos, sin resultados, deuda ni bancos', (textoInicio.match(/EBITDA|margen|resultado neto|saldo bancario|deuda (bancaria|financiera|total)|rentabilidad|cheques?/i) || [])[0]);
  ver(16, !/Diferencia|Neto/i.test(textoInicio), 'Inicio muestra lo que hay para cobrar y para pagar, cada uno con su total, sin la diferencia entre ambos');

  /* el egreso que tenía proyecto: se ve y se edita sin el campo, y el dato guardado se conserva */
  await abrir(p, 'fin-egresos'); await p.waitForTimeout(300);
  ver(16, (await p.locator('[data-subpanel="fin-egresos"] tr:has-text("Obra del proyecto viejo")').count()) >= 1 && !/PRY-VIEJO-1/.test(await p.evaluate(() => document.querySelector('[data-subpanel="fin-egresos"]').innerText)), 'el egreso sigue en la lista de egresos y la pantalla no muestra el código del proyecto');
  await p.evaluate(() => { const fila = window.dash.data('egresos').data.find((r) => r.id === 'EGR-DE-PROYECTO-1'); window.ERP.editar('egresos', fila); }); await p.waitForTimeout(200);
  const re = await cargar(p, 'fin-egresos', 'form-egr', { concepto: 'Obra del proyecto viejo (editado)' }, { editar: true });
  const eg = await enBase('data/erp/egresos/EGR-DE-PROYECTO-1');
  ver(16, re.ok && eg.concepto === 'Obra del proyecto viejo (editado)' && eg.proyecto === 'PRY-VIEJO-1' && cerca(eg.importe, 250000), 'se edita y guarda sin error, y el proyecto que tenía anotado se conserva sin mostrarse', [re.mensaje || re.invalido, eg.proyecto]);

  /* planilla de entrega de Proyectos */
  await abrir(p, 'adm-config'); await p.waitForTimeout(500);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.click('#vd-pry-csv')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  ver(16, /^entrega-proyectos-\d{4}-\d\d-\d\d\.csv$/.test(dl.suggestedFilename()) && /"PROYECTOS";"2 registros"/.test(csv) && /Proyecto guardado de antes/.test(csv) && /Otro proyecto guardado/.test(csv) && /"presupuesto"/.test(csv), 'Configuración entrega la planilla de Proyectos con todos los proyectos y todos sus campos', dl.suggestedFilename());
  ver(16, /"EGRESOS VINCULADOS";"1 registros"/.test(csv) && /"PRY-VIEJO-1";"Proyecto guardado de antes";"EGR-DE-PROYECTO-1"/.test(csv) && /"ADJUNTOS";"0 archivos"/.test(csv), 'con sus egresos vinculados y la lista de adjuntos', csv.split('\n').filter((l) => /EGRESOS|ADJUNTOS|EGR-DE/.test(l)));

  /* congelado: misma cantidad de registros; ni la pantalla ni un perfil general distinto de Administrador los escribe */
  const tk = await token(p);
  ver(16, (await pedir('data/erp/prestamos', tk)) === 200 && (await pedir('data/erp/proyectos', tk)) === 200, 'Administrador puede leer lo guardado (para el respaldo y la comparación con GSala)');
  ver(16, JSON.stringify(await cuenta()) === JSON.stringify(n0), 'después de recorrer el sistema, las colecciones retiradas tienen la misma cantidad de registros', [n0, await cuenta()]);
  const traspaso = await p.evaluate(async () => { const out = {}; for (const modo of ['vista', 'traer', 'deshacer']) { try { await window.__sg.llamar('migrarGsala')({ modo }); out[modo] = 'ok'; } catch (e) { out[modo] = e.code || e.message; } } return out; });
  ver(16, Object.values(traspaso).every((x) => /failed-precondition/.test(x)), 'el traspaso desde GSala ya no existe: el servidor rechaza traer o deshacer (solo queda la comparación de solo lectura)', traspaso);

  /* 17 · resumen de solo lectura para GSala Finanzas */
  const URL_RES = `http://127.0.0.1:5001/${process.env.GCLOUD_PROJECT || 'demo-salagroup'}/southamerica-east1/resumenGsala`;
  const res = async (clave, q = '', metodo = 'GET') => { const r = await fetch(URL_RES + q, { method: metodo, headers: clave ? { Authorization: `Bearer ${clave}` } : {} }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* */ } return { st: r.status, t, j }; };
  let r = await res('');
  ver(17, r.st === 503 && /apagado/.test(r.t), 'sin clave generada el resumen está apagado: no entrega nada', r.st);
  ver(17, /Apagado/.test(await p.textContent('#vd-res-estado')) && (await p.isHidden('#vd-res-revocar')), 'Configuración lo muestra apagado');
  await p.click('#vd-res-generar'); await p.waitForSelector('#vd-res-clave:not([hidden]) code', { timeout: 20000 });
  const cf = await h.CUADRO.ultimo(p);
  ver(17, cf && /Generar la clave del resumen/.test(cf.titulo) && /Totales/.test(cf.texto) && /una sola vez/.test(cf.texto), 'generar la clave pasa por el cuadro de confirmación, que dice qué entrega y qué no', cf && cf.titulo);
  const clave = await p.textContent('#vd-res-clave code');
  ver(17, /^sgr_[A-Za-z0-9_-]{43}$/.test(clave) && new RegExp(`${clave.slice(-4)}$`).test((await p.textContent('#vd-res-estado')).trim()), 'la clave se muestra una vez y el estado solo dice cómo termina', [clave.length, await p.textContent('#vd-res-estado')]);
  const guardada = await enBase('privado/resumen_gsala');
  ver(17, guardada && guardada.huella && guardada.huella !== clave && !JSON.stringify(guardada).includes(clave) && !(await enBase('sistema/resumen_gsala')), 'el servidor guarda solo la huella de la clave, nunca la clave, y no deja nada a la vista en la base');
  ver(17, (await pedir('privado/resumen_gsala', tk)) === 403, 'la huella no se puede leer desde la página, ni con sesión de Administrador');
  ver(17, (await res('')).st === 401 && (await res('sgr_clave-equivocada')).st === 401 && (await res(clave.slice(0, -1))).st === 401, 'sin clave o con una clave equivocada: rechazado');
  ver(17, (await res(clave, '', 'POST')).st === 405 && (await res(clave, '', 'DELETE')).st === 405, 'es de solo lectura: no acepta otra cosa que consultas');
  ver(17, (await res(clave, '?desde=2026-13')).st === 400, 'un mes mal escrito se rechaza con su explicación');
  r = await res(clave);
  const j = r.j || {};
  ver(17, r.st === 200 && j.formato === 'resumen-gsala/1' && ['ventas', 'gastos', 'compras', 'planes_pago'].every((k) => Array.isArray(j[k])), 'con la clave vigente entrega ventas, gastos, compras y planes de pago', r.st);
  const s = (a, f) => a.reduce((t, x) => t + (Number(f(x)) || 0), 0);
  const egB = (await enBase('data/erp/egresos')).filter((x) => !/^anulad/i.test(x.estado || '') && /^\d{4}-\d\d/.test(x.fecha || ''));
  const gE = j.gastos.filter((x) => x.fuente === 'egresos');
  ver(17, cerca(s(gE, (x) => x.total), s(egB, (x) => x.importe)) && s(gE, (x) => x.registros) >= egB.length, 'gastos: los egresos cargados suman lo mismo que en la base (sin los anulados)', [s(gE, (x) => x.total), s(egB, (x) => x.importe)]);
  const facB = (await enBase('data/erp/facturas')).filter((x) => x.tipo === 'Recibida' && !/^anulad/i.test(x.estado || ''));
  ver(17, cerca(s(j.compras.filter((x) => x.fuente === 'facturas'), (x) => x.total), s(facB, (x) => x.total)), 'compras: las facturas recibidas suman lo mismo que en la base', [s(j.compras.filter((x) => x.fuente === 'facturas'), (x) => x.total), s(facB, (x) => x.total)]);
  const vfB = (await enBase('data/erp/ventas_fisicas')).filter((x) => !/^anulad/i.test(x.estado || '') && !x.sin_ventas);
  ver(17, cerca(s(j.ventas.filter((x) => x.fuente === 'turnos'), (x) => x.total), s(vfB, (x) => x.importe)) && j.ventas.filter((x) => x.fuente === 'turnos').length > 0, 'ventas: lo cargado por turno suma lo mismo que en la base', [s(j.ventas.filter((x) => x.fuente === 'turnos'), (x) => x.total), s(vfB, (x) => x.importe)]);
  // ventas especiales en el resumen: lo de por cantidad y con envío suma aparte (con su flete) y lo de por surtidor solo resta su descuento
  const veB = (await enBase('data/erp/ventas_especiales')).filter((x) => !/^anulad/i.test(x.estado || ''));
  const c2 = (v) => Math.round(v * 100) / 100;
  const espB = s(veB, (v) => {
    if (v.canal !== 'Por surtidor') return c2(v.cantidad * v.precio) + (v.canal === 'Con envío' ? Number(v.flete) || 0 : 0);
    const fila = vfB.filter((x) => x.fecha === v.fecha && x.estacion === v.estacion && x.turno === v.turno && x.producto === v.producto && Number(x.precio) > 0).pop();
    return fila ? -c2((fila.precio - v.precio) * v.cantidad) : 0;
  });
  const espR = j.ventas.filter((x) => x.fuente === 'especiales');
  ver(17, veB.length > 0 && espR.length > 0 && cerca(s(espR, (x) => x.total), espB) && espR.some((x) => x.rubro === 'Flete de envíos') === veB.some((v) => v.canal === 'Con envío' && Number(v.flete) > 0),
    'ventas especiales: entran en su propia fuente y suman lo mismo que en la base (turnos + especiales = Resumen de ventas)', [s(espR, (x) => x.total), espB, veB.length]);
  ver(17, cerca(s(j.planes_pago.filter((x) => x.fuente === 'planes'), (x) => x.total), 600000) && cerca(s(j.planes_pago.filter((x) => x.fuente === 'planes'), (x) => x.pagado), 100000) && j.planes_pago.some((x) => x.fuente === 'planilla' && cerca(x.total, 10000)), 'planes de pago: las seis cuotas del plan cargado, lo pagado y la cuota de la planilla', j.planes_pago);
  const rep = j.gastos.filter((x) => x.fuente === 'egresos' && x.estacion === 'Tolosa' && x.rubro === 'Mantenimiento');
  ver(17, rep.length === 1 && cerca(rep[0].total, 280000), 'cada total va a su estación, rubro y mes (Tolosa · Mantenimiento: los dos egresos)', rep);
  ver(17, !/Proveedor Integral|Cliente Integral|Servicio de prueba|Constructora Vieja|Banco Viejo|Beneficiario Viejo|PRY-VIEJO|0001-00000101/.test(r.t) && [...j.ventas, ...j.gastos, ...j.compras, ...j.planes_pago].every((x) => Object.keys(x).every((k) => ['estacion', 'rubro', 'mes', 'fuente', 'total', 'registros', 'cantidad', 'neto', 'impuestos', 'pagado', 'cuotas_pendientes'].includes(k))), 'no trae detalle: ni proveedores, ni clientes, ni conceptos, ni comprobantes, ni nada de bancos, cheques, préstamos o proyectos');
  const mesHoy = hoy.slice(0, 7);
  const rm = (await res(clave, `?desde=${mesHoy}&hasta=${mesHoy}`)).j;
  ver(17, rm.desde === mesHoy && [...rm.ventas, ...rm.gastos, ...rm.compras, ...rm.planes_pago].every((x) => x.mes === mesHoy) && rm.gastos.length > 0 && rm.gastos.length <= j.gastos.length, 'se puede pedir un rango de meses', [rm.gastos.length, j.gastos.length]);
  const cuentaTodo = async () => Object.fromEntries(await Promise.all(['egresos', 'facturas', 'ventas_fisicas', 'planes_fin', 'ordenes_compra'].map(async (c) => [c, ((await enBase(`data/erp/${c}`)) || []).length])));
  const antesLeer = await cuentaTodo(); await res(clave); await res(clave, `?desde=${mesHoy}`);
  ver(17, JSON.stringify(antesLeer) === JSON.stringify(await cuentaTodo()), 'consultar el resumen no escribe nada en la base');
  // cambiar la clave deja sin efecto la anterior; apagar lo cierra
  await p.click('#vd-res-generar'); await p.waitForFunction((c) => { const x = document.querySelector('#vd-res-clave code'); return x && x.textContent !== c; }, clave, { timeout: 20000 });
  const clave2 = await p.textContent('#vd-res-clave code');
  ver(17, (await res(clave)).st === 401 && (await res(clave2)).st === 200, 'al cambiar la clave, la anterior deja de servir en el acto');
  await p.click('#vd-res-revocar'); await p.waitForFunction(() => /Apagado/.test(document.querySelector('#vd-res-estado').textContent), null, { timeout: 20000 });
  ver(17, (await res(clave2)).st === 503 && (await enBase('privado/resumen_gsala')) === null, 'al apagarlo, ninguna clave sirve y el servidor borra la huella');
  await espera(800);
  const acc = ((await enBase('accesos')) || []).filter((x) => /resumen/i.test(x.evento || ''));
  ver(17, acc.length >= 3 && acc.every((x) => x.uid === S.uid), 'generar, cambiar y apagar la clave quedan en el registro de accesos, con la persona', acc.map((x) => x.evento));
  // un perfil que no es Administrador no puede generar la clave: se comprueba en el bloque de permisos (S.resumenSoloAdmin)
  await p.evaluate(() => window.dash.setParams({ emp: 'grupo' }));
}

module.exports = [carga, turnos, cierre, circuito, planes, calendario, empresas, retiros];

