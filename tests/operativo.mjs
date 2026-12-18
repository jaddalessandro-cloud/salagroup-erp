/**
 * Prueba de la fase 7 (Administración, Órdenes de Trabajo y Flota y Vehículos), contra el emulador y con datos inventados.
 *
 * Llama a las funciones del servidor como lo haría la pantalla (o alguien que arma la llamada a mano) y comprueba los
 * criterios de aceptación de la reingeniería:
 *  - un seguro se carga en un solo formulario y sus cuotas aparecen en Gastos (rubro Seguros, origen «Póliza»);
 *  - un vehículo no tiene dos pólizas del mismo ramo el mismo día; la póliza no se carga dos veces;
 *  - Gastos no acepta cuotas de seguro a mano ni anula lo que nace de otro lado;
 *  - finalizar una orden con costo crea un gasto y solo uno (aunque se reintente o se reabra);
 *  - la cantidad y el costo total de mantenimientos es igual antes y después de la conversión;
 *  - cada vencimiento manual queda vinculado a su origen o explicado;
 *  - las colecciones nuevas las escribe solo el servidor.
 *
 * Antes: `npm run emuladores` y `npm run perfiles:sembrar`. Después: `npm run operativo`.
 */
const PROY = 'demo-salagroup', REGION = 'southamerica-east1';
const CLAVE = process.env.CLAVE_PRUEBA || 'PerfilPrueba2026x';
const DOMINIO = 'usuarios.salagroup-erp.web.app';
const RAIZ = `http://127.0.0.1:8080/v1/projects/${PROY}/databases/(default)/documents`;
const FS = `${RAIZ}/data/erp`;
const HOY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
const R = Date.now().toString(36).toUpperCase().slice(-7);
const NRO = Date.now() % 90000000;
const dia = (n) => new Date(Date.parse(`${HOY}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const mes = (f, n) => { const d = new Date(`${f}T00:00:00Z`); const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)); const ult = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate(); x.setUTCDate(Math.min(d.getUTCDate(), ult)); return x.toISOString().slice(0, 10); };

let mal = 0, bien = 0;
const ver = (ok, texto, detalle) => { console.log(`${ok ? ' ok ' : ' MAL'} ${texto}${!ok && detalle !== undefined ? ` → ${JSON.stringify(detalle).slice(0, 500)}` : ''}`); if (ok) bien += 1; else mal += 1; };

const aValor = (v) => (v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
  : typeof v === 'string' ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(aValor) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aValor(x)])) } });
const deValor = (v) => ('stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(deValor) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, deValor(x)])) : 'timestampValue' in v ? v.timestampValue : null);
const abrir = (j) => Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, deValor(v)]));
const poner = async (col, id, datos) => { const r = await fetch(`${FS}/${col}/${id}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: aValor(datos).mapValue.fields }) }); if (!r.ok) throw new Error(`no se pudo sembrar ${col}/${id}: ${r.status}`); };
const leer = async (col, id) => { const r = await fetch(`${FS}/${col}/${id}`, { headers: { Authorization: 'Bearer owner' } }); return r.status === 404 ? null : abrir(await r.json()); };
const listar = async (col) => { const out = []; let tok = ''; do { const r = await fetch(`${FS}/${col}?pageSize=300${tok ? `&pageToken=${tok}` : ''}`, { headers: { Authorization: 'Bearer owner' } }); const j = await r.json(); (j.documents || []).forEach((d) => out.push({ id: d.name.split('/').pop(), ...abrir(d) })); tok = j.nextPageToken || ''; } while (tok); return out; };
const cuit = (semilla) => { for (let n = semilla; ; n += 1) { const base = `30${String(n % 100000000).padStart(8, '0')}`; const s = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2].reduce((a, p, i) => a + p * Number(base[i]), 0); const d = 11 - (s % 11); if (d === 10) continue; return base + (d === 11 ? 0 : d); } };

const entrar = async (usuario) => {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=prueba', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `prueba.${usuario}@${DOMINIO}`, password: CLAVE, returnSecureToken: true }) });
  const j = await r.json();
  if (!j.idToken) throw new Error(`no se pudo entrar como ${usuario}: corré antes «npm run perfiles:sembrar»`);
  return { token: j.idToken, uid: j.localId, usuario };
};
const llamar = async (s, nombre, datos) => {
  const r = await fetch(`http://127.0.0.1:5001/${PROY}/${REGION}/${nombre}`, { method: 'POST', headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ data: datos }) });
  const j = await r.json().catch(() => ({}));
  return j.error ? { ok: false, cod: j.error.status || '', msg: j.error.message || '' } : { ok: true, r: j.result || {} };
};
const rechaza = (x, patron) => !x.ok && (!patron || patron.test(x.msg));
const negado = (x) => !x.ok && x.cod === 'PERMISSION_DENIED';
const escribe = async (s, col, id, datos) => (await fetch(`${FS}/${col}/${id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: aValor(datos).mapValue.fields }) })).status;
const adj = (s, nombre) => ({ url: `/adjunto/${encodeURIComponent(`adjuntos/${s.uid}/${Date.now()}_${nombre}`)}`, nombre });
const gastosDe = async (origenId) => (await listar('egresos')).filter((g) => g.origen_id === origenId);
const vivos = (gs) => gs.filter((g) => !/^anulad/i.test(String(g.estado || '')));

const A = await entrar('administracion'), OP = await entrar('operaciones'), ADM = await entrar('admin'), CON = await entrar('consulta');

/* ---------- maestro inventado ---------- */
const COMP = `PRV-SEG${R}`, TALLER = `PRV-TAL${R}`, PLANTA = `PRV-VTV${R}`;
await poner('proveedores', COMP, { razon_social: `Aseguradora Inventada ${R}`, cuit_n: cuit(NRO), estado: 'Activo' });
await poner('proveedores', TALLER, { razon_social: `Taller Inventado ${R}`, cuit_n: cuit(NRO + 11), estado: 'Activo' });
await poner('proveedores', PLANTA, { razon_social: `Planta VTV Inventada ${R}`, cuit_n: cuit(NRO + 23), estado: 'Activo' });
const dom = (i) => `A${String.fromCharCode(65 + ((NRO + i) % 26))}${String(100 + ((NRO + i * 7) % 900)).padStart(3, '0')}${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(66 + (i % 24))}`;

console.log('\n1 · Flota: el vehículo lo escribe el servidor; dominio único y kilometraje que no baja');
let x = await llamar(OP, 'guardarVehiculo', { accion: 'alta', id: `UNI-1${R}`, datos: { dominio: 'XX12', tipo: 'Utilitario', marca: 'Marca', modelo: 'Modelo', anio: 2020, titular: 'DSB Asociados', km: 1000, estacion_id: 'shell', desde: dia(-400) } });
ver(rechaza(x, /formato argentino/), 'un dominio mal escrito: rechazado', x);
const V1 = `UNI-1${R}`, V2 = `UNI-2${R}`, D1 = dom(1), D2 = dom(2);
x = await llamar(OP, 'guardarVehiculo', { accion: 'alta', id: V1, datos: { dominio: D1, tipo: 'Utilitario', marca: 'Marca', modelo: 'Modelo', anio: 2020, titular: 'DSB Asociados', km: 1000, estacion_id: 'shell', desde: dia(-400) } });
ver(x.ok, `alta del vehículo ${D1} asignado a Shell`, x);
x = await llamar(OP, 'guardarVehiculo', { accion: 'alta', id: V2, datos: { dominio: D2, tipo: 'Camión cisterna', marca: 'Marca', modelo: 'Cisterna', anio: 2018, titular: 'Combustibles Magdalena', km: 50000, estacion_id: 'ypf', desde: dia(-400) } });
ver(x.ok, `alta del vehículo ${D2} asignado a YPF`, x);
x = await llamar(OP, 'guardarVehiculo', { accion: 'alta', id: `UNI-3${R}`, datos: { dominio: D1.toLowerCase(), tipo: 'Auto', marca: 'M', modelo: 'M', anio: 2021, titular: 'Alvemem', estacion_id: 'tolosa', desde: HOY } });
ver(rechaza(x), 'el mismo dominio otra vez (en minúsculas): rechazado', x);
x = await llamar(OP, 'guardarVehiculo', { accion: 'modificar', id: V1, datos: { dominio: D1, tipo: 'Utilitario', marca: 'Marca', modelo: 'Modelo', anio: 2020, titular: 'DSB Asociados', km: 900 } });
ver(rechaza(x, /no baja/), 'el kilometraje no baja', x);
ver(negado(await llamar(A, 'guardarVehiculo', { accion: 'alta', id: `UNI-4${R}`, datos: {} })), 'Administración no carga vehículos');
ver(negado(await llamar(CON, 'guardarVehiculo', { accion: 'alta', id: `UNI-5${R}`, datos: {} })), 'Consulta no carga vehículos');
ver((await escribe(OP, 'flota', `UNI-6${R}`, { dominio: 'ZZ999ZZ' })) === 403, 'ni Operaciones escribe la flota directo en la base (solo el servidor)');

console.log('\n2 · Seguros: un solo formulario, cuotas en Gastos');
const P1 = `SEG-1${R}`, NP = `POL-${R}`;
const poliza = (o = {}) => ({ compania_id: COMP, poliza: NP, ramo: 'Automotor', bien: 'Vehículo', vehiculos: [V1], desde: dia(-30), hasta: mes(dia(-30), 12), prima: 3000, cuotas_cantidad: 3, primer_vence: dia(-20), cuota_importe: '', detalle: 'Todo riesgo', responsable: 'Prueba', ...o });
x = await llamar(A, 'guardarPoliza', { accion: 'alta', id: P1, datos: poliza() });
ver(rechaza(x, /PDF/), 'sin el PDF: rechazada', x);
ver(negado(await llamar(OP, 'guardarPoliza', { accion: 'alta', id: `SEG-9${R}`, datos: poliza(), adjunto: adj(OP, 'p.pdf') })), 'Operaciones no carga pólizas');
x = await llamar(A, 'guardarPoliza', { accion: 'alta', id: P1, datos: poliza({ prima: 3000, cuota_importe: 900 }), adjunto: adj(A, 'poliza.pdf') });
ver(rechaza(x, /coincidir/), 'cuotas que no suman la prima: rechazada', x);
x = await llamar(A, 'guardarPoliza', { accion: 'alta', id: P1, datos: poliza(), adjunto: adj(A, 'poliza.pdf') });
ver(x.ok && x.r.cuotas === 3, 'póliza cargada con 3 cuotas', x);
let gs = vivos(await gastosDe(P1));
ver(gs.length === 3 && gs.every((g) => g.rubro === 'Seguros' && g.origen === 'Póliza' && g.estacion === 'Shell') && Math.abs(gs.reduce((s, g) => s + g.importe, 0) - 3000) < 0.005, 'en Gastos: 3 cuotas, rubro Seguros, origen «Póliza», imputadas a Shell, suman la prima', gs.map((g) => [g.rubro, g.origen, g.estacion, g.importe]));
const p1 = await leer('seguros', P1);
ver(p1 && p1.cubre && p1.cubre.includes(D1) && p1.compania && p1.clave, 'la póliza guarda compañía, clave y qué cubre (la ficha del vehículo la lee de acá)', p1);
x = await llamar(A, 'guardarPoliza', { accion: 'alta', id: `SEG-2${R}`, datos: poliza(), adjunto: adj(A, 'poliza.pdf') });
ver(rechaza(x, /ya está cargada/), 'la misma póliza (compañía y número) otra vez: rechazada', x);
x = await llamar(A, 'guardarPoliza', { accion: 'alta', id: `SEG-3${R}`, datos: poliza({ poliza: `OTRA-${R}`, desde: dia(10), hasta: mes(dia(10), 6) }), adjunto: adj(A, 'poliza.pdf') });
ver(rechaza(x, /no puede tener dos/), 'otra póliza Automotor del mismo vehículo superpuesta: rechazada', x);
x = await llamar(A, 'guardarGasto', { modo: 'sin', gasto_id: `EGR-S${R}`, motivo_sin: 'Cuota de seguro cargada a mano', gasto: { rubro: 'Seguros', concepto: 'Cuota', importe: 10, fecha: HOY, estacion: 'Shell', beneficiario: 'Aseguradora' } });
ver(rechaza(x, /nacen de la póliza/), 'Gastos no acepta una cuota de seguro a mano', x);
x = await llamar(A, 'anularGasto', { id: gs[0].id, motivo: 'Probar anular una cuota desde Gastos' });
ver(rechaza(x, /desde all/), 'una cuota no se anula desde Gastos (se anula la póliza)', x);
const cuotas = gs.sort((a, b) => String(a.vence).localeCompare(String(b.vence)));
x = await llamar(A, 'pagarGasto', { id: cuotas[0].id, fecha: HOY, medio: 'Efectivo', importe: cuotas[0].importe, op: `OP${R}PAGO` });
ver(x.ok, 'la primera cuota se paga en Gastos', x);
x = await llamar(A, 'guardarPoliza', { accion: 'modificar', id: P1, datos: poliza({ prima: 3600 }) });
ver(rechaza(x, /cuota pagada/), 'con una cuota pagada no cambia la prima', x);
x = await llamar(A, 'guardarPoliza', { accion: 'modificar', id: P1, datos: poliza({ detalle: 'Todo riesgo con franquicia' }) });
ver(x.ok && x.r.cambio === 'datos', 'sí cambia el detalle (sin tocar las cuotas)', x);
x = await llamar(A, 'guardarPoliza', { accion: 'anular', id: P1, desde: dia(-30), motivo: 'Probar anular antes de la cuota pagada' });
ver(rechaza(x, /ya tiene pagos/), 'no se anula desde antes de una cuota pagada', x);
x = await llamar(A, 'guardarPoliza', { accion: 'anular', id: P1, desde: cuotas[1].vence, motivo: 'Se vendió el vehículo inventado' });
gs = await gastosDe(P1);
ver(x.ok && x.r.cuotas_anuladas === 2 && vivos(gs).length === 1, 'anulada desde la segunda cuota: 2 cuotas anuladas, queda la pagada', [x, gs.map((g) => g.estado)]);

console.log('\n3 · Renovación consecutiva y póliza de estación');
const P4 = `SEG-4${R}`, P5 = `SEG-5${R}`;
x = await llamar(A, 'guardarPoliza', { accion: 'alta', id: P4, datos: poliza({ poliza: `R1-${R}`, vehiculos: [V2], desde: dia(-200), hasta: dia(-5), cuotas_cantidad: 1, primer_vence: dia(-190) }), adjunto: adj(A, 'p.pdf') });
ver(x.ok, `póliza de ${D2} que ya venció`, x);
x = await llamar(A, 'guardarPoliza', { accion: 'renovar', id: P5, renueva_a: P4, datos: poliza({ poliza: `R2-${R}`, vehiculos: [V2], desde: dia(-4), hasta: mes(dia(-4), 12), cuotas_cantidad: 2, primer_vence: dia(5) }), adjunto: adj(A, 'p.pdf') });
ver(rechaza(x, /día que termina/), 'una renovación que no empieza el día que termina la anterior: rechazada', x);
x = await llamar(A, 'guardarPoliza', { accion: 'renovar', id: P5, renueva_a: P4, datos: poliza({ poliza: `R2-${R}`, vehiculos: [V2], desde: dia(-5), hasta: mes(dia(-5), 12), cuotas_cantidad: 2, primer_vence: dia(5) }), adjunto: adj(A, 'p.pdf') });
ver(x.ok && (await leer('seguros', P4)).renovada_por === P5, 'renovación consecutiva: no choca y la anterior queda «Renovada»', x);
ver(vivos(await gastosDe(P5)).every((g) => g.estacion === 'YPF'), 'las cuotas del vehículo asignado a YPF van a YPF');
x = await llamar(A, 'guardarPoliza', { accion: 'alta', id: `SEG-6${R}`, datos: poliza({ poliza: `EST-${R}`, ramo: 'Integral de comercio', bien: 'Estación', vehiculos: [], estaciones: ['tolosa', 'olmos'], prima: 1000, cuotas_cantidad: 1, primer_vence: dia(3) }), adjunto: adj(A, 'p.pdf') });
const ge = vivos(await gastosDe(`SEG-6${R}`));
ver(x.ok && ge.length === 1 && ge[0].imputacion && ge[0].imputacion.tolosa && ge[0].imputacion.olmos, 'póliza de dos estaciones: la cuota se reparte entre las dos', [x, ge]);

console.log('\n4 · Órdenes de trabajo: estados, gasto único');
const OT1 = `OT-1${R}`;
const orden = (o = {}) => ({ titulo: 'Cambio de frenos', tipo: 'Mantenimiento correctivo', objeto: 'Vehículo', vehiculo_id: V2, km: 49000, prioridad: 'Alta', responsable: 'Prueba', fecha: HOY, descripcion: 'Frenos gastados', ...o });
x = await llamar(OP, 'guardarOrden', { accion: 'alta', id: OT1, datos: orden() });
ver(rechaza(x, /no puede ser menor/), 'kilometraje menor que el último: rechazada', x);
x = await llamar(OP, 'guardarOrden', { accion: 'alta', id: OT1, datos: orden({ km: 50500 }) });
ver(x.ok && /^OT \d{4}$/.test(x.r.numero), `orden abierta con número correlativo (${x.r && x.r.numero})`, x);
let o1 = await leer('ordenes_trabajo', OT1);
ver(o1 && o1.estado === 'Pendiente' && o1.estacion === 'YPF' && o1.dominio === D2, 'queda «Pendiente», con el dominio y la estación asignada del vehículo', o1);
ver((await leer('flota', V2)).km === 50500, 'el kilometraje del vehículo se actualiza');
x = await llamar(OP, 'guardarOrden', { accion: 'finalizar', id: OT1, fin: { fecha_fin: HOY, trabajo: 'Se cambiaron las pastillas', costo_real: 0 } });
ver(rechaza(x), 'no se finaliza una orden «Pendiente»', x);
x = await llamar(OP, 'guardarOrden', { accion: 'estado', id: OT1, estado: 'En espera' });
ver(rechaza(x, /motivo/), '«En espera» pide el motivo', x);
ver((await llamar(OP, 'guardarOrden', { accion: 'estado', id: OT1, estado: 'En proceso' })).ok, 'pasa a «En proceso»');
const fin = { fecha_fin: HOY, trabajo: 'Se cambiaron pastillas y discos', costo_real: 12100 };
x = await llamar(OP, 'guardarOrden', { accion: 'finalizar', id: OT1, fin });
ver(rechaza(x, /comprobante/), 'con costo y sin comprobante: rechazada', x);
const fac = { modo: 'nuevo', proveedor_id: TALLER, comprobante_id: `FAC-O${R}`, gasto_id: `EGR-O${R}`, comprobante: { clase: 'Factura', letra: 'C', pv: '00004', nro: String(NRO).padStart(8, '0'), fecha: HOY, total: 12100 } };
x = await llamar(OP, 'guardarOrden', { accion: 'finalizar', id: OT1, fin, ...fac });
ver(x.ok, 'finalizada con su comprobante', x);
const x2 = await llamar(OP, 'guardarOrden', { accion: 'finalizar', id: OT1, fin, ...fac });
let go = vivos(await gastosDe(OT1));
ver(x2.ok && go.length === 1 && go[0].rubro === 'Mantenimiento' && go[0].origen === 'Orden de trabajo' && go[0].importe === 12100 && go[0].estacion === 'YPF', 'un gasto y solo uno (aunque se reintente): Mantenimiento, origen la orden, imputado a YPF', [x2, go]);
x = await llamar(A, 'anularGasto', { id: go[0].id, motivo: 'Probar anular el gasto de una orden' });
ver(rechaza(x, /desde all/), 'el gasto de la orden no se anula desde Gastos', x);
ver((await llamar(OP, 'guardarOrden', { accion: 'cerrar', id: OT1 })).ok, 'se cierra');
x = await llamar(OP, 'guardarOrden', { accion: 'modificar', id: OT1, datos: orden({ km: 50500 }) });
ver(rechaza(x), 'cerrada no se modifica', x);
x = await llamar(OP, 'guardarOrden', { accion: 'reabrir', id: OT1 });
ver(rechaza(x, /motivo/), 'reabrir pide el motivo', x);
ver((await llamar(OP, 'guardarOrden', { accion: 'reabrir', id: OT1, motivo: 'Faltó revisar el freno de mano' })).ok, 'se reabre con el motivo');
x = await llamar(OP, 'guardarOrden', { accion: 'finalizar', id: OT1, fin: { ...fin, costo_real: 15000 } });
ver(rechaza(x), 'reabierta, el costo ya no cambia (corrección con nota de crédito o débito)', x);
x = await llamar(OP, 'guardarOrden', { accion: 'finalizar', id: OT1, fin: { ...fin, trabajo: 'Se cambiaron pastillas, discos y se ajustó el freno de mano' } });
go = vivos(await gastosDe(OT1));
ver(x.ok && go.length === 1, 'se vuelve a finalizar sin crear otro gasto', [x, go.length]);
const OT2 = `OT-2${R}`;
x = await llamar(OP, 'guardarOrden', { accion: 'alta', id: OT2, datos: { titulo: 'Pérdida en surtidor', tipo: 'Reclamo', objeto: 'Estación', estacion_id: 'shell', sector: 'Surtidor', prioridad: 'Alta', responsable: 'Prueba', fecha: HOY, descripcion: 'Gotea la manguera', afecta_ventas: true } });
ver(rechaza(x, /surtidor/), 'sector Surtidor sin número: rechazada', x);
x = await llamar(OP, 'guardarOrden', { accion: 'alta', id: OT2, datos: { titulo: 'Pérdida en surtidor', tipo: 'Reclamo', objeto: 'Estación', estacion_id: 'shell', sector: 'Surtidor', surtidor: '3', prioridad: 'Alta', responsable: 'Prueba', fecha: HOY, descripcion: 'Gotea la manguera', afecta_ventas: true } });
ver(x.ok, 'orden de estación con su surtidor, marcada «afecta ventas»', x);
x = await llamar(OP, 'guardarOrden', { accion: 'estado', id: OT2, estado: 'En proceso' });
x = await llamar(OP, 'guardarOrden', { accion: 'finalizar', id: OT2, fin: { fecha_fin: HOY, trabajo: 'Se ajustó la manguera sin costo', costo_real: 0 } });
ver(x.ok && vivos(await gastosDe(OT2)).length === 0, 'finalizada sin costo: no crea gasto', x);
ver(negado(await llamar(A, 'guardarOrden', { accion: 'alta', id: `OT-3${R}`, datos: {} })), 'Administración no carga órdenes de trabajo');
ver((await escribe(OP, 'ordenes_trabajo', `OT-4${R}`, { titulo: 'directo' })) === 403, 'ni Operaciones escribe órdenes directo en la base');

console.log('\n5 · VTV, trámites y baja del vehículo');
x = await llamar(OP, 'guardarVehiculo', { accion: 'vtv', id: V1, datos: { fecha: HOY, resultado: 'Aprobada', vence: mes(HOY, 12), costo: 8000 }, adjunto: adj(OP, 'vtv.pdf') });
ver(rechaza(x, /planta/), 'VTV con costo sin la planta del maestro: rechazada', x);
x = await llamar(OP, 'guardarVehiculo', { accion: 'vtv', id: V1, datos: { fecha: HOY, resultado: 'Aprobada', vence: mes(HOY, 12) } });
ver(rechaza(x, /obligatorio/), 'VTV sin el certificado: rechazada', x);
x = await llamar(OP, 'guardarVehiculo', { accion: 'vtv', id: V1, datos: { fecha: HOY, resultado: 'Aprobada', vence: mes(HOY, 12), costo: 8000 }, proveedor_id: PLANTA, gasto_id: `EGR-V${R}`, adjunto: adj(OP, 'vtv.pdf') });
const gv = vivos(await gastosDe(V1));
ver(x.ok && gv.length === 1 && gv[0].rubro === 'Mantenimiento' && gv[0].origen === 'Vehículo', 'VTV con costo: un gasto en Mantenimiento, origen el vehículo', [x, gv]);
x = await llamar(OP, 'guardarVehiculo', { accion: 'tramite', id: V1, datos: { tipo: 'Patente anual', organismo: 'ARBA', fecha: HOY, vence: mes(HOY, 2), estado: 'Terminado', costo: 4500 }, gasto_id: `EGR-T${R}` });
ver(x.ok && vivos(await gastosDe(V1)).some((g) => g.rubro === 'Impuestos y tasas'), 'patente con costo: gasto en Impuestos y tasas', x);
x = await llamar(OP, 'guardarVehiculo', { accion: 'asignar', id: V1, estacion_id: 'ypf', desde: dia(-10), motivo: 'Pasa a YPF' });
const v1 = await leer('flota', V1);
ver(x.ok && v1.asignaciones.length === 2 && v1.asignaciones[0].hasta === dia(-10), 'nueva asignación: la anterior se cierra ese día y queda el historial', v1.asignaciones);
x = await llamar(OP, 'guardarVehiculo', { accion: 'baja', id: V1, fecha: HOY, motivo: 'Vendido a un tercero inventado' });
ver(x.ok && (await leer('flota', V1)).estado === 'Vendido o dado de baja', 'baja con fecha y motivo (no se borra)', x);
x = await llamar(OP, 'guardarVehiculo', { accion: 'vtv', id: V1, datos: { fecha: HOY, resultado: 'Aprobada', vence: mes(HOY, 12) }, adjunto: adj(OP, 'vtv.pdf') });
ver(rechaza(x, /dado de baja/), 'dado de baja no recibe datos nuevos', x);

console.log('\n6 · Habilitaciones');
const H1 = `HAB-1${R}`;
const hab = (o = {}) => ({ estacion: 'shell', tipo: 'Bomberos', organismo: 'Bomberos Inventados', otorgada: dia(-100), vence: mes(HOY, 6), responsable: 'Prueba', ...o });
x = await llamar(A, 'guardarHabilitacion', { accion: 'alta', id: H1, datos: hab() });
ver(rechaza(x, /obligatorio/), 'sin el archivo: rechazada', x);
x = await llamar(A, 'guardarHabilitacion', { accion: 'alta', id: H1, datos: hab({ en_renovacion: true }), adjunto: adj(A, 'hab.pdf') });
ver(rechaza(x, /trámite/), '«En renovación» sin trámite: rechazada', x);
x = await llamar(A, 'guardarHabilitacion', { accion: 'alta', id: H1, datos: hab({ vence: '', sin_vencimiento: true, motivo_sin_vencimiento: 'corto' }), adjunto: adj(A, 'hab.pdf') });
ver(rechaza(x, /motivo/), '«Sin vencimiento» sin motivo suficiente: rechazada', x);
x = await llamar(A, 'guardarHabilitacion', { accion: 'alta', id: H1, datos: hab(), adjunto: adj(A, 'hab.pdf') });
ver(x.ok, 'permiso cargado', x);
ver(negado(await llamar(OP, 'guardarHabilitacion', { accion: 'alta', id: `HAB-2${R}`, datos: hab(), adjunto: adj(OP, 'h.pdf') })), 'Operaciones no carga permisos');

console.log('\n7 · Vencimientos manuales: vinculados o explicados');
const VM1 = `VEN-1${R}`, VM2 = `VEN-2${R}`;
await poner('vencimientos', VM1, { titulo: 'Seguro camioneta', tipo: 'Seguro', fecha: dia(20), estado: 'Pendiente' });
await poner('vencimientos', VM2, { titulo: 'Recordatorio viejo', tipo: 'Otro', fecha: dia(-50), estado: 'Pendiente' });
ver((await escribe(A, 'vencimientos', `VEN-3${R}`, { titulo: 'a mano' })) === 403, 'ya no se cargan vencimientos a mano en la base');
x = await llamar(A, 'revisarVencimiento', { id: VM2, explicacion: 'corto' });
ver(rechaza(x), 'una explicación demasiado corta: rechazada', x);
x = await llamar(A, 'revisarVencimiento', { id: VM1, vinculo: { col: 'seguros', id: P5 } });
ver(x.ok && (await leer('vencimientos', VM1)).vinculo.id === P5, 'vinculado con la póliza', x);
x = await llamar(A, 'revisarVencimiento', { id: VM2, explicacion: 'Era un recordatorio de un pago que ya se cargó en Gastos' });
ver(x.ok && (await leer('vencimientos', VM2)).explicacion, 'explicado', x);

console.log('\n8 · Conversión de mantenimientos: misma cantidad y mismo costo');
await poner('mantenimientos', `MAN-1${R}`, { dominio: D2, tipo: 'Service', fecha: dia(-60), costo: 25000.5, estado: 'Realizado', taller: 'Taller viejo' });
await poner('mantenimientos', `MAN-2${R}`, { dominio: 'ZZ000ZZ', tipo: 'Cubiertas', fecha: dia(-10), costo: 80000, estado: 'Pendiente' });
ver(negado(await llamar(OP, 'convertirMantenimientos', {})), 'la conversión la hace solo un Administrador');
x = await llamar(ADM, 'convertirMantenimientos', {});
ver(x.ok && x.r.iguales && x.r.antes.cantidad === x.r.despues.cantidad && Math.abs(x.r.antes.costo - x.r.despues.costo) < 0.005, `antes ${x.r && x.r.antes && x.r.antes.cantidad} por ${x.r && x.r.antes && x.r.antes.costo}; después igual`, x);
const conv = await leer('ordenes_trabajo', `MAN-1${R}`);
ver(conv && conv.estado === 'Finalizada' && conv.costo_real === 25000.5 && (await leer('mantenimientos', `MAN-1${R}`)).convertido_a === `MAN-1${R}`, 'el realizado pasa a orden finalizada con el mismo código; el mantenimiento queda marcado, no se borra', conv);
ver(vivos(await gastosDe(`MAN-1${R}`)).length === 0, 'la conversión no crea gastos');
x = await llamar(ADM, 'convertirMantenimientos', {});
ver(x.ok && x.r.convertidas === 0 && x.r.iguales, 'correrla otra vez no duplica nada', x);

console.log(`\n${bien} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
