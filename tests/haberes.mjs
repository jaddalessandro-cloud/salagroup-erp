/**
 * Prueba de la fase 8 (recibos de haberes y perfil Contador), contra el emulador y con datos inventados.
 *
 * Llama a las funciones del servidor y a las reglas de la base y de los archivos como lo haría la pantalla (o alguien
 * que arma la llamada a mano) y comprueba los criterios de aceptación de la reingeniería:
 *  - no se puede cargar dos recibos para la misma persona, período y tipo;
 *  - bruto − descuentos = neto, archivo obligatorio y en la carpeta de recibos, período no posterior al mes en curso,
 *    solo personas activas algún día del período;
 *  - modificar conserva el archivo; reemplazar guarda el anterior como versión; quitar es anular con motivo;
 *  - el período se cierra solo sin faltantes; cerrado no admite cambios; lo reabren solo Gerencia y Administrador;
 *  - los totales por estación (sin nombres) los calcula el servidor y los ve quien ve Gastos, no el detalle;
 *  - el Contador no lee ninguna otra colección ni abre un adjunto ajeno, ni con la dirección exacta;
 *  - un perfil sin acceso a RRHH no abre un recibo con su dirección exacta; nadie lista la carpeta.
 *
 * Antes: `npm run emuladores` y `npm run perfiles:sembrar`. Después: `npm run haberes`.
 */
const PROY = 'demo-salagroup', REGION = 'southamerica-east1';
const CLAVE = process.env.CLAVE_PRUEBA || 'PerfilPrueba2026x';
const DOMINIO = 'usuarios.salagroup-erp.web.app';
const RAIZ = `http://127.0.0.1:8080/v1/projects/${PROY}/databases/(default)/documents`;
const FS = `${RAIZ}/data/erp`;
const HOY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
const R = Date.now().toString(36).toUpperCase().slice(-7);
const mesMas = (p, n) => { const [y, m] = p.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const ACTUAL = HOY.slice(0, 7), P = mesMas(ACTUAL, -1), P2 = mesMas(ACTUAL, -2);
const codigo = (l, p, t = 'MEN') => `REC-${l}-${p.replace('-', '')}-${t}`;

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

const entrar = async (usuario) => {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=prueba', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `prueba.${usuario}@${DOMINIO}`, password: CLAVE, returnSecureToken: true }) });
  const j = await r.json();
  if (!j.idToken) throw new Error(`no se pudo entrar como ${usuario}: corré antes «npm run perfiles:sembrar»`);
  return { token: j.idToken, uid: j.localId, perfil: usuario };
};
const llamar = async (s, nombre, datos) => {
  const r = await fetch(`http://127.0.0.1:5001/${PROY}/${REGION}/${nombre}`, { method: 'POST', headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ data: datos }) });
  const j = await r.json().catch(() => ({}));
  return j.error ? { ok: false, cod: j.error.status || '', msg: j.error.message || '' } : { ok: true, r: j.result || {} };
};
const rechaza = (x, patron) => !x.ok && (!patron || patron.test(x.msg));
const negado = (x) => !x.ok && x.cod === 'PERMISSION_DENIED';
const lee = async (s, col, id) => (await fetch(`${FS}/${col}/${id}`, { headers: { Authorization: `Bearer ${s.token}` } })).status;
const escribe = async (s, col, id, datos) => (await fetch(`${FS}/${col}/${id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: aValor(datos).mapValue.fields }) })).status;
const cubo = `${PROY}.appspot.com`;
const st = (s, metodo, ruta, cuerpo, tipo = 'application/pdf') => fetch(`http://127.0.0.1:9199/v0/b/${cubo}/o${metodo === 'POST' ? `?name=${encodeURIComponent(ruta)}` : metodo === 'LIST' ? `?prefix=${encodeURIComponent(ruta)}&delimiter=%2F` : `/${encodeURIComponent(ruta)}?alt=media`}`, { method: metodo === 'LIST' ? 'GET' : metodo, headers: { Authorization: `Firebase ${s.token}`, ...(cuerpo ? { 'Content-Type': tipo } : {}) }, body: cuerpo }).then((r) => r.status);
const PDF = '%PDF-1.4\n% recibo inventado\n%%EOF\n';
const adj = (s, nombre) => ({ url: `/adjunto/${encodeURIComponent(`recibos/${s.uid}/${Date.now()}_${nombre}`)}`, nombre });

const CT = await entrar('contador'), RH = await entrar('rrhh'), G = await entrar('gerencia'), ADM = await entrar('admin');
const CON = await entrar('consulta'), FI = await entrar('finanzas'), AD = await entrar('administracion');

/* ---------- legajos inventados ---------- */
const LA = `LEG-A${R}`, LB = `LEG-B${R}`, LC = `LEG-C${R}`;
await poner('legajos', LA, { apellido: 'Inventada', nombre: `Ana ${R}`, cuil: '27-11222333-4', estacion: 'Shell', fecha_ingreso: `${P2}-01`, estado: 'Activo', remuneracion: 900000 });
await poner('legajos', LB, { apellido: 'Inventado', nombre: `Beto ${R}`, cuil: '20-44555666-7', estacion: 'Alvemem', fecha_ingreso: `${P2}-01`, fecha_baja: `${P}-10`, estado: 'Baja' });
await poner('legajos', LC, { apellido: 'Supuesta', nombre: `Caro ${R}`, estacion: 'YPF', fecha_ingreso: `${ACTUAL}-01`, estado: 'Activo' });
// si una corrida anterior dejó el período cerrado, Gerencia lo reabre
if ((await leer('haberes_periodos', P) || {}).estado === 'Cerrado') await llamar(G, 'periodoHaberes', { accion: 'reabrir', periodo: P, motivo: 'Reapertura de la prueba anterior' });

console.log('\n1 · La carpeta de recibos: PDF de hasta 5 MB, en la carpeta propia; nadie la lista');
const rutaCT = `recibos/${CT.uid}/seg_${R}.pdf`;
let e = await st(CT, 'POST', rutaCT, PDF);
ver(e === 200, 'el Contador sube un PDF a su carpeta de recibos', e);
e = await st(CT, 'POST', `recibos/${CT.uid}/seg_${R}.txt`, 'texto', 'text/plain'); ver(e === 403, 'un archivo que no es PDF: rechazado', e);
e = await st(CT, 'POST', `recibos/${RH.uid}/seg_${R}.pdf`, PDF); ver(e === 403, 'en la carpeta de otra persona: rechazado', e);
e = await st(CT, 'POST', `recibos/${CT.uid}/grande_${R}.pdf`, `${PDF}${'x'.repeat(5 * 1024 * 1024)}`); ver(e === 403, 'un PDF de más de 5 MB: rechazado', e);
e = await st(FI, 'POST', `recibos/${FI.uid}/seg_${R}.pdf`, PDF); ver(e === 403, 'Finanzas no sube recibos', e);
for (const s of [CT, RH, G, ADM]) { e = await st(s, 'GET', rutaCT); ver(e === 200, `${s.perfil} abre el recibo`, e); }
for (const s of [CON, FI, AD]) { e = await st(s, 'GET', rutaCT); ver(e === 403, `${s.perfil} no abre el recibo, aunque conozca la dirección exacta`, e); }
for (const s of [CT, G, ADM]) { e = await st(s, 'LIST', `recibos/${CT.uid}/`); ver(e === 403, `${s.perfil} no lista la carpeta de recibos`, e); }

console.log('\n2 · El Contador no abre ni sube adjuntos comunes, ni con la dirección exacta');
const rutaComun = `adjuntos/${RH.uid}/dni_${R}.pdf`;
e = await st(RH, 'POST', rutaComun, PDF); ver(e === 200, 'RRHH sube un adjunto personal de un legajo', e);
e = await st(CT, 'GET', rutaComun); ver(e === 403, 'el Contador no lo abre', e);
e = await st(CT, 'POST', `adjuntos/${CT.uid}/x_${R}.pdf`, PDF); ver(e === 403, 'el Contador no sube a la carpeta común', e);
e = await st(RH, 'GET', rutaComun); ver(e === 200, 'RRHH sí lo abre', e);

console.log('\n3 · El Contador no lee ninguna otra colección');
for (const c of ['egresos', 'facturas', 'proveedores', 'clientes', 'caja', 'ventas_fisicas', 'seguros', 'flota', 'historial', 'haberes_totales', 'gastos_b', 'black_cheques']) {
  e = await lee(CT, c, 'base-1'); ver(e === 403, `no lee ${c}`, e);
}
e = await lee(CT, 'legajos', LA); ver(e === 200, 'lee los legajos', e);
e = await escribe(CT, 'legajos', LA, { apellido: 'Cambiada' }); ver(e === 403, 'no modifica legajos', e);
e = await lee(CT, 'recibos', 'base-1'); ver(e === 200, 'lee los recibos', e);
e = await escribe(CT, 'recibos', `REC-X${R}`, { neto: 1 }); ver(e === 403, 'no escribe recibos directo en la base (solo por el servidor)', e);
e = await escribe(RH, 'recibos', `REC-Y${R}`, { neto: 1 }); ver(e === 403, 'RRHH tampoco', e);
e = await escribe(RH, 'haberes_totales', `X${R}`, { netos: 1 }); ver(e === 403, 'nadie escribe los totales a mano', e);

console.log('\n4 · Quién carga recibos y qué se valida');
const base = { periodo: P, tipo: 'Mensual', legajo_id: LA, bruto: 1200000, descuentos: 204000, neto: 996000, aportes: 300000 };
ver(negado(await llamar(FI, 'guardarRecibo', { accion: 'alta', datos: base, adjunto: adj(FI, 'r.pdf') })), 'Finanzas no carga recibos');
ver(negado(await llamar(CON, 'guardarRecibo', { accion: 'alta', datos: base, adjunto: adj(CON, 'r.pdf') })), 'Consulta no carga recibos');
let x = await llamar(CT, 'guardarRecibo', { accion: 'alta', datos: base });
ver(rechaza(x, /PDF/), 'sin archivo: rechazado', x);
x = await llamar(CT, 'guardarRecibo', { accion: 'alta', datos: base, adjunto: { url: `/adjunto/${encodeURIComponent(`adjuntos/${CT.uid}/1_r.pdf`)}`, nombre: 'r.pdf' } });
ver(rechaza(x, /adjunto no es válido/), 'con el archivo en la carpeta común: rechazado', x);
x = await llamar(CT, 'guardarRecibo', { accion: 'alta', datos: { ...base, neto: 900000 }, adjunto: adj(CT, 'r.pdf') });
ver(rechaza(x, /No cierra/), 'bruto − descuentos ≠ neto: rechazado', x);
x = await llamar(CT, 'guardarRecibo', { accion: 'alta', datos: { ...base, periodo: mesMas(ACTUAL, 1) }, adjunto: adj(CT, 'r.pdf') });
ver(rechaza(x, /posterior/), 'un período futuro: rechazado', x);
x = await llamar(CT, 'guardarRecibo', { accion: 'alta', datos: { ...base, legajo_id: LC }, adjunto: adj(CT, 'r.pdf') });
ver(rechaza(x, /no estuvo activo/), 'una persona que ingresó después del período: rechazado', x);
x = await llamar(CT, 'guardarRecibo', { accion: 'alta', datos: { ...base, legajo_id: LB, periodo: ACTUAL }, adjunto: adj(CT, 'r.pdf') });
ver(rechaza(x, /no estuvo activo/), 'una persona dada de baja antes del período: rechazado', x);

console.log('\n5 · Alta, repetido, totales por estación y aviso de variación');
x = await llamar(CT, 'guardarRecibo', { accion: 'alta', datos: { ...base, periodo: P2, neto: 696000, descuentos: 504000 }, adjunto: adj(CT, 'ant.pdf') });
ver(x.ok && x.r.id === codigo(LA, P2), `el Contador carga el recibo de ${P2}`, x);
const A1 = adj(CT, 'ana.pdf');
x = await llamar(CT, 'guardarRecibo', { accion: 'alta', datos: base, adjunto: A1 });
ver(x.ok && x.r.id === codigo(LA, P), `y el de ${P}`, x);
ver(x.ok && x.r.aviso && x.r.aviso.pct === 43, 'avisa que el neto difiere más de un 30 % del mes anterior (sin bloquear)', x.r);
x = await llamar(CT, 'guardarRecibo', { accion: 'alta', datos: base, adjunto: A1 });
ver(x.ok && x.r.repetido, 'el mismo envío repetido (un reintento) no duplica', x);
x = await llamar(RH, 'guardarRecibo', { accion: 'alta', datos: base, adjunto: adj(RH, 'otra.pdf') });
ver(!x.ok && x.cod === 'ALREADY_EXISTS' && /Reemplazar/.test(x.msg), 'la misma persona, período y tipo otra vez: rechazado, ofrece reemplazar', x);
let rA = await leer('recibos', codigo(LA, P));
ver(rA && rA.estacion === 'Shell' && rA.estacion_id === 'shell' && rA.costo === 1500000 && rA.estado === 'Cargado', 'el recibo toma la estación del legajo y el costo = bruto + contribuciones', rA);
x = await llamar(RH, 'guardarRecibo', { accion: 'alta', datos: { ...base, legajo_id: LB, bruto: 1000000, descuentos: 200000, neto: 800000, aportes: 250000 }, adjunto: adj(RH, 'beto.pdf') });
ver(x.ok, 'RRHH carga el recibo de una persona dada de baja a mitad del período (cuenta para ese mes)', x);
const rB = await leer('recibos', codigo(LB, P));
ver(rB && rB.estacion === 'Alvemem' && rB.imputacion && rB.imputacion.tolosa.p === 50 && rB.imputacion.olmos.m === 400000, 'Alvemem se reparte entre Tolosa y Olmos', rB);
const tot = async (est) => leer('haberes_totales', `${P.replace('-', '')}_${est}`);
let tS = await tot('shell'), tT = await tot('tolosa');
ver(tS && tT && tS.netos >= 996000 && tT.netos >= 400000, 'los totales del período por estación los escribe el servidor', { tS, tT });
ver(tS && !JSON.stringify(tS).includes('Inventad'), 'los totales no llevan nombres', tS);
const netosShell = tS.netos;
for (const s of [FI, AD, CON, G]) { e = await lee(s, 'haberes_totales', `${P.replace('-', '')}_shell`); ver(e === 200, `${s.perfil} (ve Gastos) ve el total de haberes de Shell`, e); }
for (const s of [FI, AD, CON]) { e = await lee(s, 'recibos', codigo(LA, P)); ver(e === 403, `${s.perfil} no abre el detalle del recibo`, e); }

console.log('\n6 · Modificar conserva el archivo; reemplazar guarda el anterior');
x = await llamar(CT, 'guardarRecibo', { accion: 'modificar', id: codigo(LA, P), datos: { ...base, bruto: 1300000, descuentos: 204000, neto: 1096000, observaciones: 'Con horas extra' } });
rA = await leer('recibos', codigo(LA, P));
ver(x.ok && rA.neto === 1096000 && rA.adjunto.url === A1.url && rA.observaciones === 'Con horas extra' && (rA.versiones || []).length === 0, 'modificar cambia importes y observaciones y conserva el archivo', rA);
tS = await tot('shell');
ver(tS.netos === netosShell + 100000, 'el total de Shell se recalcula', { antes: netosShell, ahora: tS.netos });
x = await llamar(CT, 'guardarRecibo', { accion: 'modificar', id: codigo(LA, P), datos: { ...base, periodo: P2, legajo_id: LB, bruto: 1300000, descuentos: 204000, neto: 1096000 } });
rA = await leer('recibos', codigo(LA, P));
ver(x.ok && rA.periodo === P && rA.legajo_id === LA, 'modificar no cambia la persona ni el período', rA);
const A2 = adj(RH, 'ana-corregido.pdf');
x = await llamar(RH, 'guardarRecibo', { accion: 'reemplazar', id: codigo(LA, P), datos: { ...base, bruto: 1300000, descuentos: 204000, neto: 1096000 }, adjunto: A2 });
rA = await leer('recibos', codigo(LA, P));
ver(x.ok && rA.adjunto.url === A2.url && rA.versiones.length === 1 && rA.versiones[0].adjunto.url === A1.url && rA.versiones[0].fecha && rA.versiones[0].autor === RH.uid, 'reemplazar cambia el archivo y guarda el anterior con fecha y autor', rA);
x = await llamar(RH, 'guardarRecibo', { accion: 'reemplazar', id: codigo(LA, P), datos: base, adjunto: A2 });
ver(rechaza(x, /mismo archivo/), 'reemplazar por el mismo archivo: rechazado', x);

console.log('\n7 · Quitar = anular con motivo; vuelve a «Falta» y se recalcula');
x = await llamar(CT, 'guardarRecibo', { accion: 'anular', id: codigo(LB, P) });
ver(rechaza(x, /motivo/), 'sin motivo: rechazado', x);
const tTantes = (await tot('tolosa')).netos;
x = await llamar(CT, 'guardarRecibo', { accion: 'anular', id: codigo(LB, P), motivo: 'Se cargó con el neto equivocado' });
const rB2 = await leer('recibos', codigo(LB, P));
ver(x.ok && rB2.estado === 'Anulado' && rB2.motivo_anulacion, 'el recibo queda anulado (no se borra)', rB2);
ver((await tot('tolosa')).netos === tTantes - 400000, 'el total de Tolosa baja', { antes: tTantes, ahora: (await tot('tolosa')).netos });
x = await llamar(CT, 'guardarRecibo', { accion: 'alta', datos: { ...base, legajo_id: LB, bruto: 1000000, descuentos: 210000, neto: 790000, aportes: 250000 }, adjunto: adj(CT, 'beto2.pdf') });
const rB3 = await leer('recibos', codigo(LB, P));
ver(x.ok && rB3.estado === 'Cargado' && rB3.neto === 790000 && rB3.anulaciones.length === 1, 'se vuelve a cargar y lo anulado queda como antecedente', rB3);

console.log('\n8 · Cierre del período');
x = await llamar(CT, 'periodoHaberes', { accion: 'cerrar', periodo: ACTUAL });
// el mes en curso puede cerrarse solo si no falta nadie; acá falta Caro (ingresó este mes)
ver(rechaza(x, /No se puede cerrar|falta/), 'con faltantes no se cierra', x);
// completa los recibos que falten del período (de los legajos de otras pruebas también)
const legajos = await listar('legajos'), recibos = await listar('recibos');
const corresponde = (l) => { const ing = /^\d{4}-\d{2}-\d{2}$/.test(l.fecha_ingreso || '') ? l.fecha_ingreso : ''; const baja = /^\d{4}-\d{2}-\d{2}$/.test(l.fecha_baja || '') ? l.fecha_baja : (l.estado === 'Baja' ? String(l.modificado || l.creado || '').slice(0, 10) || '0000-01-01' : ''); return !(ing && ing > `${P}-31`) && !(baja && baja < `${P}-01`) && l.estado !== 'Anulado'; };
let completados = 0;
for (const l of legajos.filter(corresponde)) {
  const tiene = recibos.some((r) => r.legajo_id === l.id && r.periodo === P && r.estado !== 'Anulado' && ['Mensual', 'Liquidación final'].includes(r.tipo)) || l.id === LA || l.id === LB;
  if (tiene) continue;
  const y = await llamar(RH, 'guardarRecibo', { accion: 'alta', datos: { periodo: P, tipo: 'Mensual', legajo_id: l.id, bruto: 100, descuentos: 0, neto: 100, aportes: 0 }, adjunto: adj(RH, `${l.id}.pdf`) });
  if (y.ok || y.cod === 'ALREADY_EXISTS') completados += 1; else console.log('   (no se pudo completar', l.id, y.msg, ')');
}
x = await llamar(CT, 'periodoHaberes', { accion: 'cerrar', periodo: P });
ver(x.ok && x.r.estado === 'Cerrado', `sin faltantes, el Contador cierra ${P} (se completaron ${completados} recibos de otros legajos)`, x);
x = await llamar(CT, 'guardarRecibo', { accion: 'modificar', id: codigo(LA, P), datos: { ...base, observaciones: 'otra' } });
ver(rechaza(x, /cerrado/), 'un período cerrado no admite modificar', x);
x = await llamar(CT, 'guardarRecibo', { accion: 'anular', id: codigo(LA, P), motivo: 'Prueba sobre un período cerrado' });
ver(rechaza(x, /cerrado/), 'ni anular', x);
x = await llamar(CT, 'periodoHaberes', { accion: 'reabrir', periodo: P, motivo: 'Lo quiere reabrir el contador' });
ver(negado(x), 'el Contador no lo reabre', x);
x = await llamar(RH, 'periodoHaberes', { accion: 'reabrir', periodo: P, motivo: 'Lo quiere reabrir recursos humanos' });
ver(negado(x), 'Recursos Humanos tampoco', x);
x = await llamar(G, 'periodoHaberes', { accion: 'reabrir', periodo: P });
ver(rechaza(x, /motivo/), 'Gerencia sin motivo: rechazado', x);
x = await llamar(G, 'periodoHaberes', { accion: 'reabrir', periodo: P, motivo: 'Falta corregir un recibo del período' });
ver(x.ok && x.r.estado === 'Abierto', 'Gerencia lo reabre con motivo', x);
x = await llamar(CT, 'guardarRecibo', { accion: 'modificar', id: codigo(LA, P), datos: { ...base, observaciones: 'Corregido tras reabrir' } });
ver(x.ok, 'reabierto, vuelve a admitir cambios', x);
const per = await leer('haberes_periodos', P);
ver(per && per.historial.length >= 2 && per.historial.some((h) => h.accion === 'Reapertura' && h.motivo), 'el período guarda su historial de cierre y reapertura', per);

console.log('\n9 · Día del aviso de faltantes');
ver(negado(await llamar(CT, 'periodoHaberes', { accion: 'aviso', dia: 12 })), 'el Contador no cambia el día del aviso');
x = await llamar(RH, 'periodoHaberes', { accion: 'aviso', dia: 40 }); ver(rechaza(x, /1 al 28/), 'un día fuera de rango: rechazado', x);
x = await llamar(RH, 'periodoHaberes', { accion: 'aviso', dia: 10 }); ver(x.ok && (await leer('haberes_periodos', 'ajustes')).dia_aviso === 10, 'RRHH lo deja en el día 10', x);

console.log('\n10 · Historial');
const hist = (await listar('historial')).filter((h) => h.coleccion === 'recibos' && String(h.registro).includes(R));
ver(['Alta', 'Modificación', 'Reemplazo', 'Anulación'].every((a) => hist.some((h) => h.accion === a)), 'cada alta, modificación, reemplazo y anulación queda en el historial', hist.map((h) => h.accion));

console.log(`\n${bien} comprobaciones bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
