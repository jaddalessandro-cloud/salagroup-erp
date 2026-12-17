/**
 * Prueba de seguridad e integridad del libro (fase 5), contra el emulador y con datos inventados.
 *
 * No usa la pantalla: llama a las funciones del servidor como lo haría alguien que arma la llamada a mano, con la sesión
 * de un perfil que carga gastos (Tesorería), y comprueba que el servidor rechaza lo que no corresponde y que los registros
 * ajenos quedan como estaban. Cada caso sale de la revisión independiente de la fase 5 (docs/pruebas.md).
 *
 * Antes: `npm run emuladores` y `npm run perfiles:sembrar` (un usuario por perfil). Después: `npm run seguridad`.
 */
const PROY = 'demo-salagroup', REGION = 'southamerica-east1';
const CLAVE = process.env.CLAVE_PRUEBA || 'PerfilPrueba2026x';
const DOMINIO = 'usuarios.salagroup-erp.web.app';
const FS = `http://127.0.0.1:8080/v1/projects/${PROY}/databases/(default)/documents/data/erp`;
const HOY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
const R = Date.now().toString(36).toUpperCase().slice(-8);
const NRO = Date.now() % 90000000;

let mal = 0, bien = 0;
const ver = (ok, texto, detalle) => { console.log(`${ok ? ' ok ' : ' MAL'} ${texto}${!ok && detalle !== undefined ? ` → ${JSON.stringify(detalle).slice(0, 500)}` : ''}`); if (ok) bien += 1; else mal += 1; };

/* ---------- base del emulador, sin reglas (como el servidor) ---------- */
const aValor = (v) => (v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(aValor) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aValor(x)])) } });
const deValor = (v) => ('stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(deValor) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, deValor(x)])) : 'timestampValue' in v ? v.timestampValue : null);
const poner = async (col, id, datos) => { const r = await fetch(`${FS}/${col}/${id}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: aValor(datos).mapValue.fields }) }); if (!r.ok) throw new Error(`no se pudo sembrar ${col}/${id}: ${r.status}`); };
const leer = async (col, id) => { const r = await fetch(`${FS}/${col}/${id}`, { headers: { Authorization: 'Bearer owner' } }); if (r.status === 404) return null; const j = await r.json(); return Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, deValor(v)])); };

/* ---------- sesiones y llamadas ---------- */
const entrar = async (perfil) => {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=prueba', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `prueba.${perfil}@${DOMINIO}`, password: CLAVE, returnSecureToken: true }) });
  const j = await r.json();
  if (!j.idToken) throw new Error(`no se pudo entrar como ${perfil}: corré antes «npm run perfiles:sembrar» (${JSON.stringify(j).slice(0, 200)})`);
  return { token: j.idToken, uid: j.localId, perfil };
};
const llamar = async (s, nombre, datos) => {
  const r = await fetch(`http://127.0.0.1:5001/${PROY}/${REGION}/${nombre}`, { method: 'POST', headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ data: datos }) });
  const j = await r.json().catch(() => ({}));
  return j.error ? { ok: false, cod: j.error.status || '', msg: j.error.message || '' } : { ok: true, r: j.result || {} };
};
const rechaza = (x, patron) => !x.ok && (!patron || patron.test(x.msg));

/* ---------- CUIT inventado con dígito verificador válido ---------- */
const cuit = (semilla) => {
  for (let n = semilla; ; n += 1) {
    const base = `30${String(n % 100000000).padStart(8, '0')}`;
    const s = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2].reduce((a, p, i) => a + p * Number(base[i]), 0);
    const d = 11 - (s % 11);
    if (d === 10) continue;
    return base + (d === 11 ? 0 : d);
  }
};

const T = await entrar('tesoreria'), G = await entrar('gerencia'), C = await entrar('consulta');
const A = `SEGA${R}`, B = `SEGB${R}`, CLI = `SEGC${R}`;
const nA = `Proveedor Seguridad A ${R} SRL`, nB = `Proveedor Seguridad B ${R} SA`, nC = `Cliente Seguridad ${R} SA`;
await poner('proveedores', A, { razon_social: nA, cuit_n: cuit(NRO), estado: 'Activo' });
await poner('proveedores', B, { razon_social: nB, cuit_n: cuit(NRO + 7), estado: 'Activo' });
await poner('clientes', CLI, { razon_social: nC, cuit_n: cuit(NRO + 13), estado: 'Activo' });
const PAGO_AJENO = `PAG-REAL${R}`, GASTO_AJENO = `EGR-REAL${R}`;
await poner('pagos_prov', PAGO_AJENO, { tercero_id: B, proveedor: nB, fecha: HOY, importe: 5000, medio: 'Efectivo', aplicaciones: [], estado: 'Registrado', creado_por: 'otra-persona' });
await poner('egresos', GASTO_AJENO, { fecha: HOY, rubro: 'Servicios', concepto: 'Gasto ajeno que no se toca', importe: 7000, estacion: 'Shell', estado: 'Pagado', creado_por: 'otra-persona' });
await poner('cuentas', `CTA-NEG${R}`, { tipo: 'Pagar', tercero: nA, tercero_id: A, monto: -1000, estado: 'Pendiente', fecha: HOY, comprobante: 'Cargo con importe negativo' });
await poner('facturas', `FAC-SUELTO${R}`, { tipo: 'Recibida', comprobante: 'Factura A', numero: '0001-00000001', tercero: `Otro Emisor Inventado ${R} SA`, total: 1000, estado: 'Pendiente', fecha: HOY });
const VE = `VE-SEG${R.slice(-6)}`;
await poner('ventas_especiales', VE, { fecha: HOY, estacion: 'Shell', turno: 'Mañana', producto: 'Nafta Súper', cliente: CLI, total: 1000, estado: 'Registrada', cobro: 'A cuenta', comprobante_id: 'FAC-YAEMITIDA01', pendiente_facturar: false });
await poner('cuentas', `CTA-${VE}`, { tipo: 'Cobrar', tercero: nC, tercero_id: CLI, monto: 1000, estado: 'Pendiente', fecha: HOY, origen: 'venta_especial', origen_id: VE, comprobante: `Venta especial ${VE}`, pendiente_facturar: true });

const comp = (n, total = 1000) => ({ clase: 'Factura', letra: 'C', pv: '9', nro: String(NRO + n), fecha: HOY, total });
const gasto = (extra = {}) => ({ rubro: 'Servicios', concepto: 'Servicio de prueba de seguridad', estacion: 'Shell', ...extra });

console.log('\n1 · Un pago o un gasto de otra persona no se pisa con un código armado a mano');
const FA = `FAC-A${R}`, EA = `EGR-A${R}`;
let x = await llamar(T, 'guardarGasto', { modo: 'nuevo', gasto_id: EA, comprobante_id: FA, tercero_id: A, comprobante: comp(1), gasto: gasto({ importe: 600 }) });
ver(x.ok, 'se carga un gasto con su comprobante (base de la prueba)', x);
x = await llamar(T, 'guardarGasto', { modo: 'nuevo', gasto_id: `EGR-B${R}`, comprobante_id: `FAC-B${R}`, tercero_id: A, comprobante: comp(2, 1), gasto: gasto(), pago: { fecha: HOY, medio: 'Efectivo' }, pago_id: PAGO_AJENO });
ver(rechaza(x), 'guardarGasto con el código de un pago que ya existe: rechazado', x);
let d = await leer('pagos_prov', PAGO_AJENO);
ver(d && d.importe === 5000 && d.tercero_id === B && d.creado_por === 'otra-persona', 'el pago ajeno quedó como estaba', d);
ver((await leer('egresos', `EGR-B${R}`)) === null && (await leer('facturas', `FAC-B${R}`)) === null, 'y no quedó nada a medio guardar');
x = await llamar(T, 'guardarNota', { id: `FAC-REAL${R}`, aplica_a: FA, clase: 'Nota de débito', letra: 'C', pv: '9', nro: String(NRO + 3), fecha: HOY, total: 100 });
ver(rechaza(x), 'nota de débito cuyo gasto caería sobre un gasto que ya existe: rechazada', x);
d = await leer('egresos', GASTO_AJENO);
ver(d && d.importe === 7000 && d.concepto === 'Gasto ajeno que no se toca' && d.estado === 'Pagado', 'el gasto ajeno quedó como estaba', d);
ver((await leer('facturas', `FAC-REAL${R}`)) === null, 'y la nota no se guardó');

console.log('\n2 · El proveedor y la estación de un registro guardado no se cambian');
x = await llamar(T, 'vincularTercero', { col: 'egresos', id: EA, tercero_id: B });
ver(rechaza(x, /ya está vinculado/), 'cambiarle el proveedor a un gasto: rechazado', x);
x = await llamar(T, 'vincularTercero', { col: 'facturas', id: FA, tercero_id: B });
ver(rechaza(x), 'cambiarle el proveedor a un comprobante: rechazado', x);
d = await leer('facturas', FA);
ver(d && d.tercero_id === A, 'el comprobante sigue a nombre de su proveedor', d && d.tercero_id);
x = await llamar(T, 'imputarRegistro', { col: 'egresos', id: EA, estacion: 'YPF' });
ver(rechaza(x, /ya tiene su estación/), 'cambiarle la estación a un gasto que ya la tiene: rechazado', x);
d = await leer('egresos', EA);
ver(d && d.estacion === 'Shell', 'el gasto sigue en su estación', d && d.estacion);

console.log('\n3 · Pagos y cobros: ni comprobantes ajenos, ni importes negativos, ni una venta facturada dos veces');
x = await llamar(T, 'registrarPago', { tipo: 'pago', id: `PAG-C${R}`, tercero_id: A, fecha: HOY, medio: 'Efectivo', aplicaciones: [{ comprobante_id: `FAC-SUELTO${R}`, importe: 1000 }] });
ver(rechaza(x, /no está vinculado con el maestro/), 'pagar a nombre de un proveedor el comprobante suelto de otro emisor: rechazado', x);
d = await leer('facturas', `FAC-SUELTO${R}`);
ver(d && d.estado === 'Pendiente', 'el comprobante suelto sigue pendiente', d && d.estado);
x = await llamar(T, 'registrarPago', { tipo: 'pago', id: `PAG-D${R}`, tercero_id: A, fecha: HOY, medio: 'Efectivo', aplicaciones: [{ comprobante_id: FA, importe: 1000 }, { cuenta_id: `CTA-NEG${R}`, importe: -1000 }] });
ver(rechaza(x, /importe válido/), 'compensar un comprobante con un cargo de importe negativo: rechazado', x);
d = await leer('facturas', FA);
ver(d && d.estado === 'Pendiente' && !d.pagado, 'el comprobante sigue pendiente y sin pagos', d && [d.estado, d.pagado]);
x = await llamar(T, 'guardarEmitido', { id: `FAC-E${R}`, datos: { estacion: 'Shell', tercero_id: CLI, concepto: 'Combustibles', cobro: 'A cuenta', letra: 'B', pv: '3', nro: String(NRO + 4), fecha: HOY, vence: HOY, total: 1000, ventas: [`CTA-${VE}`] } });
ver(rechaza(x, /ya está facturada/), 'facturar otra vez una venta especial ya facturada (con el cargo vuelto a «Pendiente»): rechazado', x);
ver((await leer('facturas', `FAC-E${R}`)) === null, 'y el comprobante emitido no se guardó');

console.log('\n4 · Reintentos: pagar un gasto dos veces con la misma operación paga una sola vez');
const ES = `EGR-S${R}`;
x = await llamar(T, 'guardarGasto', { modo: 'sin', gasto_id: ES, motivo_sin: 'Tasa municipal sin comprobante', gasto: { rubro: 'Impuestos y tasas', concepto: 'Tasa de prueba', importe: 1000, fecha: HOY, estacion: 'Shell', beneficiario: 'Municipio Inventado' } });
ver(x.ok, 'se carga un gasto sin comprobante', x);
const op = `OP-${R}AAA`;
x = await llamar(T, 'pagarGasto', { id: ES, importe: 400, fecha: HOY, medio: 'Efectivo', op });
ver(x.ok && x.r.pagado === 400 && !x.r.repetido, 'primer pago parcial de 400', x);
x = await llamar(T, 'pagarGasto', { id: ES, importe: 400, fecha: HOY, medio: 'Efectivo', op });
ver(x.ok && x.r.repetido === true && x.r.pagado === 400, 'el mismo pago reintentado no se suma', x);
d = await leer('egresos', ES);
ver(d && Array.isArray(d.pagos) && d.pagos.length === 1 && d.estado === 'Pagado en parte', 'el gasto tiene un solo pago', d && [d.pagos && d.pagos.length, d.estado]);
x = await llamar(T, 'pagarGasto', { id: ES, importe: 600, fecha: HOY, medio: 'Efectivo', op: `OP-${R}BBB` });
ver(x.ok && x.r.pagado === 1000, 'otro pago (otra operación) sí se suma', x);

console.log('\n5 · Adjuntos: solo archivos subidos al sistema; anular un gasto no deja un pago en el aire');
x = await llamar(T, 'guardarGasto', { modo: 'sin', gasto_id: `EGR-X${R}`, motivo_sin: 'Tasa municipal sin comprobante', adjunto: { url: 'https://sitio-inventado.example/Factura.pdf', nombre: 'Factura.pdf' }, gasto: { rubro: 'Impuestos y tasas', concepto: 'Tasa con enlace externo', importe: 10, fecha: HOY, estacion: 'Shell', beneficiario: 'Municipio Inventado' } });
ver(rechaza(x, /adjunto no es válido/), 'un enlace de afuera como adjunto: rechazado', x);
x = await llamar(T, 'guardarGasto', { modo: 'sin', gasto_id: `EGR-Y${R}`, motivo_sin: 'Tasa municipal sin comprobante', adjunto: { url: `/adjunto/${encodeURIComponent(`adjuntos/${T.uid}/123_tasa.pdf`)}`, nombre: 'tasa.pdf' }, gasto: { rubro: 'Impuestos y tasas', concepto: 'Tasa con su adjunto', importe: 10, fecha: HOY, estacion: 'Shell', beneficiario: 'Municipio Inventado' } });
ver(x.ok, 'un archivo de la carpeta de adjuntos: aceptado', x);
x = await llamar(T, 'guardarGasto', { modo: 'existente', comprobante_id: FA, gasto_id: `EGR-A2${R}`, gasto: gasto({ concepto: 'Segunda parte del servicio', importe: 400 }) });
ver(x.ok, 'segundo gasto del mismo comprobante', x);
x = await llamar(T, 'registrarPago', { tipo: 'pago', id: `PAG-K${R}`, tercero_id: A, fecha: HOY, medio: 'Efectivo', aplicaciones: [{ comprobante_id: FA, importe: 1000 }] });
ver(x.ok, 'se paga el comprobante entero', x);
x = await llamar(T, 'anularGasto', { id: `EGR-A2${R}`, motivo: 'Prueba de anulación con el comprobante pagado' });
ver(rechaza(x, /pagos aplicados/), 'anular uno de los gastos de un comprobante pagado: rechazado', x);

console.log('\n6 · Una compra anulada con una nota de crédito por el total deja libre la recepción');
const OC = `OC-L${R}`, REC = `REC-L${R}`, FL = `FAC-L${R}`;
x = await llamar(T, 'ordenCompra', { accion: 'emitir', nueva: true, id: OC, datos: { fecha: HOY, tercero_id: A, categoria: 'Mantenimiento', estaciones: ['shell'], renglones: [{ producto: 'Repuesto de prueba', cantidad: 10, unidad: 'Unidades', precio: 100 }] } });
ver(x.ok && x.r.estado === 'Emitida', 'orden de compra emitida', x);
const per = await llamar(T, 'personalRecepcion', {});
const quien = per.ok && per.r.personal && per.r.personal.Shell && per.r.personal.Shell[0];
x = await llamar(T, 'guardarRecepcion', { id: REC, oc_id: OC, fecha: HOY, hora: '10:00', estacion: 'Shell', remito: `R-${R}`, renglones: [{ i: 0, cantidad: 10 }], ...(quien ? { recibio_id: quien.id } : { recibio: 'Encargado de prueba' }) });
ver(x.ok, 'recepción cargada', x);
x = await llamar(T, 'guardarRecepcion', { id: `REC-M${R}`, oc_id: OC, fecha: HOY, hora: '10:00', estacion: 'Shell', remito: `R2-${R}`, renglones: [null], ...(quien ? { recibio_id: quien.id } : { recibio: 'Encargado de prueba' }) });
ver(rechaza(x) && x.cod !== 'INTERNAL', 'un renglón vacío en la recepción se rechaza con su mensaje (no con un error interno)', x);
x = await llamar(T, 'guardarGasto', { modo: 'nuevo', recepciones: [REC], gasto_id: `EGR-L${R}`, comprobante_id: FL, comprobante: comp(5), gasto: {} });
ver(x.ok, 'comprobante de la compra: crea su gasto', x);
d = await leer('recepciones', REC);
ver(d && d.comprobante_id === FL, 'la recepción quedó con su comprobante', d && d.comprobante_id);
x = await llamar(T, 'guardarNota', { id: `FAC-N${R}`, aplica_a: FL, clase: 'Nota de crédito', letra: 'C', pv: '9', nro: String(NRO + 6), fecha: HOY, total: 1000 });
ver(x.ok && x.r.comprobante_estado === 'Anulada', 'nota de crédito por el total: el comprobante queda anulado', x);
d = await leer('recepciones', REC);
ver(d && !d.comprobante_id, 'la recepción quedó libre', d && d.comprobante_id);
x = await llamar(T, 'guardarGasto', { modo: 'nuevo', recepciones: [REC], gasto_id: `EGR-L2${R}`, comprobante_id: `FAC-L2${R}`, comprobante: comp(7), gasto: {} });
ver(x.ok, 'y admite el comprobante que la reemplaza', x);

console.log('\n7 · Comprobantes B: sus adjuntos van a una carpeta que abren solo Gerencia y Administrador');
const B_DATOS = { fecha: HOY, persona: 'Persona Inventada', concepto: 'Pago de prueba', rubro: 'Otros gastos', total: 500, estacion: 'Shell' };
x = await llamar(T, 'guardarGastoB', { id: `GB-T${R}`, datos: B_DATOS });
ver(rechaza(x) && /PERMISSION_DENIED/.test(x.cod), 'Tesorería no carga comprobantes B', x);
x = await llamar(G, 'guardarGastoB', { id: `GB-A${R}`, datos: B_DATOS, confirma_repetido: true, adjunto: { url: `/adjunto/${encodeURIComponent(`adjuntos/${G.uid}/1_recibo.pdf`)}`, nombre: 'recibo.pdf' } });
ver(rechaza(x, /adjunto no es válido/), 'un comprobante B con el adjunto en la carpeta común: rechazado', x);
x = await llamar(G, 'guardarGastoB', { id: `GB-B${R}`, datos: B_DATOS, confirma_repetido: true, adjunto: { url: `/adjunto/${encodeURIComponent(`adjuntos_b/${G.uid}/1_recibo.pdf`)}`, nombre: 'recibo.pdf' } });
ver(x.ok, 'con el adjunto en la carpeta de comprobantes B: aceptado', x);
// las reglas de los archivos, con la sesión de cada perfil
const cubo = `${PROY}.appspot.com`;
const st = (s, metodo, ruta, cuerpo) => fetch(`http://127.0.0.1:9199/v0/b/${cubo}/o${metodo === 'POST' ? `?name=${encodeURIComponent(ruta)}` : metodo === 'LIST' ? `?prefix=${encodeURIComponent(ruta)}&delimiter=%2F` : `/${encodeURIComponent(ruta)}?alt=media`}`, { method: metodo === 'LIST' ? 'GET' : metodo, headers: { Authorization: `Firebase ${s.token}`, ...(cuerpo ? { 'Content-Type': 'text/plain' } : {}) }, body: cuerpo }).then((r) => r.status);
const rutaB = `adjuntos_b/${G.uid}/seg_${R}.txt`;
let e = await st(G, 'POST', rutaB, 'recibo inventado');
ver(e === 200, 'Gerencia sube un adjunto B a su carpeta', e);
e = await st(G, 'GET', rutaB); ver(e === 200, 'Gerencia lo abre', e);
for (const s of [T, C]) { e = await st(s, 'GET', rutaB); ver(e === 403, `${s.perfil} no lo abre, aunque conozca la ruta`, e); }
e = await st(C, 'LIST', `adjuntos_b/${G.uid}/`); ver(e === 403, 'Consulta no lista la carpeta de adjuntos B', e);
e = await st(G, 'LIST', `adjuntos_b/${G.uid}/`); ver(e === 403, 'nadie la lista (tampoco Gerencia)', e);
e = await st(T, 'POST', `adjuntos_b/${T.uid}/seg_${R}.txt`, 'x'); ver(e === 403, 'Tesorería no sube a la carpeta de adjuntos B', e);
e = await st(T, 'POST', `adjuntos/${T.uid}/seg_${R}.txt`, 'x'); ver(e === 200, 'la carpeta común de adjuntos sigue funcionando', e);

console.log(`\n${bien} comprobaciones bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
