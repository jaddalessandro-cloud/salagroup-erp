/**
 * Prueba de seguridad e integridad de Black Edition (fase 6), contra el emulador y con datos inventados.
 *
 * No usa la pantalla: llama a las funciones del servidor y a la base como lo haría alguien que arma la llamada a mano.
 * Comprueba lo que pide la reingeniería: un Administrador sin la habilitación no lee la colección ni llama a nada; la
 * diferencia se escribe a mano; el importe aplicado no se puede escribir y siempre es importe menos diferencia; una
 * diferencia distinta de cero no se guarda sin motivo; el cheque no se repite; el respaldo general no contiene los cheques.
 *
 * Antes: `npm run emuladores` y `npm run perfiles:sembrar`. Después: `npm run black`.
 */
import { gunzipSync } from 'node:zlib';

const PROY = 'demo-salagroup', REGION = 'southamerica-east1';
const CLAVE = process.env.CLAVE_PRUEBA || 'PerfilPrueba2026x';
const DOMINIO = 'usuarios.salagroup-erp.web.app';
const RAIZ = `http://127.0.0.1:8080/v1/projects/${PROY}/databases/(default)/documents`;
const FS = `${RAIZ}/data/erp`;
const HOY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
const R = Date.now().toString(36).toUpperCase().slice(-7);
const NRO = String(Date.now() % 100000000).padStart(8, '0');

let mal = 0, bien = 0;
const ver = (ok, texto, detalle) => { console.log(`${ok ? ' ok ' : ' MAL'} ${texto}${!ok && detalle !== undefined ? ` → ${JSON.stringify(detalle).slice(0, 500)}` : ''}`); if (ok) bien += 1; else mal += 1; };

const deValor = (v) => ('stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(deValor) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, deValor(x)])) : 'timestampValue' in v ? v.timestampValue : null);
const abrir = (j) => Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, deValor(v)]));
/** Lee como el servidor (sin reglas). */
const leer = async (col, id) => { const r = await fetch(`${FS}/${col}/${id}`, { headers: { Authorization: 'Bearer owner' } }); return r.status === 404 ? null : abrir(await r.json()); };
const listar = async (ruta) => { const r = await fetch(`${RAIZ}/${ruta}?pageSize=300`, { headers: { Authorization: 'Bearer owner' } }); const j = await r.json(); return (j.documents || []).map((d) => ({ id: d.name.split('/').pop(), ...abrir(d) })); };
/** Pide a la base con la sesión de una persona (pasan las reglas). Devuelve el código HTTP. */
const pedir = async (s, ruta, opciones = {}) => (await fetch(`${RAIZ}/${ruta}`, { ...opciones, headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' } })).status;

const entrar = async (usuario) => {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=prueba', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `prueba.${usuario}@${DOMINIO}`, password: CLAVE, returnSecureToken: true }) });
  const j = await r.json();
  if (!j.idToken) throw new Error(`no se pudo entrar como ${usuario}: corré antes «npm run perfiles:sembrar» (${JSON.stringify(j).slice(0, 200)})`);
  return { token: j.idToken, uid: j.localId, usuario };
};
const llamar = async (s, nombre, datos) => {
  const r = await fetch(`http://127.0.0.1:5001/${PROY}/${REGION}/${nombre}`, { method: 'POST', headers: { Authorization: `Bearer ${s.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ data: datos }) });
  const j = await r.json().catch(() => ({}));
  return j.error ? { ok: false, cod: j.error.status || '', msg: j.error.message || '' } : { ok: true, r: j.result || {} };
};
const rechaza = (x, patron) => !x.ok && (!patron || patron.test(x.msg));
const negado = (x) => !x.ok && x.cod === 'PERMISSION_DENIED';

/* Depósito de archivos (emulador), con la sesión de una persona: pasan las reglas. Devuelven el código HTTP. */
const DEPOSITO = `http://127.0.0.1:9199/v0/b/${PROY}.firebasestorage.app/o`;
const PDF = Buffer.from('%PDF-1.4\n% cheque de prueba, inventado\n%%EOF\n');
const subir = async (s, ruta, tipo, cuerpo = PDF) => {
  const b = 'limite-de-prueba';
  const partes = Buffer.concat([Buffer.from(`--${b}\r\nContent-Type: application/json; charset=utf-8\r\n\r\n${JSON.stringify({ name: ruta, contentType: tipo })}\r\n--${b}\r\nContent-Type: ${tipo}\r\n\r\n`), cuerpo, Buffer.from(`\r\n--${b}--`)]);
  return (await fetch(`${DEPOSITO}?name=${encodeURIComponent(ruta)}`, { method: 'POST', headers: { Authorization: `Firebase ${s.token}`, 'X-Goog-Upload-Protocol': 'multipart', 'Content-Type': `multipart/related; boundary=${b}` }, body: partes })).status;
};
const bajar = async (s, ruta, media = true) => (await fetch(`${DEPOSITO}/${encodeURIComponent(ruta)}${media ? '?alt=media' : ''}`, { headers: s ? { Authorization: `Firebase ${s.token}` } : {} })).status;
const duenio = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
/** Cambia un dato de la ficha de un usuario como lo haría el servidor (sin reglas): solo para armar un caso de prueba. */
const ficha = (uid, campo, valor) => fetch(`${RAIZ}/usuarios/${uid}?updateMask.fieldPaths=${campo}`, { method: 'PATCH', headers: duenio, body: JSON.stringify({ fields: { [campo]: { booleanValue: valor } } }) });

const ADMIN = await entrar('admin'), GER = await entrar('gerencia');
const H = await entrar('reservado'), H2 = await entrar('reservado.dos'), HC = await entrar('reservado.consulta');
const LIBRADOR = `Agro Los Tilos ${R} SA`;
const cheque = (extra = {}) => ({ numero: NRO, banco: 'Banco Nación', librador: LIBRADOR, cuit: '', tipo: 'Físico', emision: HOY, vencimiento: '2027-01-15', importe: 2400000, estacion: 'olmos', ...extra });
const id1 = `BK-PRU${R}A`, id2 = `BK-PRU${R}B`, id3 = `BK-PRU${R}C`;
const histAntes = (await listar('data/erp/black_historial')).length;
const generalAntes = (await listar('data/erp/historial')).length;

let x;
console.log('\n— Un Administrador sin la habilitación —');
ver(await pedir(ADMIN, 'data/erp/black_cheques') === 403, 'Administrador sin habilitación: no lista la colección de cheques directo contra la base');
ver(await pedir(ADMIN, 'data/erp/black_historial') === 403, 'Administrador sin habilitación: no lista el historial reservado');
ver(await pedir(GER, 'data/erp/black_cheques') === 403, 'Gerencia sin habilitación: tampoco');
for (const [fn, datos] of [['blackGuardar', { nuevo: true, id: id1, cheque: cheque() }], ['blackAnular', { id: id1, motivo: 'Prueba de seguridad' }], ['blackReactivar', { id: id1 }], ['blackAccesos', {}], ['blackRespaldo', { modo: 'estado' }], ['blackRespaldo', { modo: 'bajar' }], ['blackRespaldo', { modo: 'ahora' }]]) {
  ver(negado(await llamar(ADMIN, fn, datos)), `Administrador sin habilitación: ${fn}${datos.modo ? ` (${datos.modo})` : ''} rechazado`);
}
ver(negado(await llamar(ADMIN, 'habilitarReservado', { uid: ADMIN.uid, activo: true })), 'Administrador sin habilitación: no se la puede dar a sí mismo (ya hay quien la tiene)');
ver(negado(await llamar(ADMIN, 'blackAdjunto', { id: id1 })) && negado(await llamar(GER, 'blackAdjunto', { id: id1 })), 'Administrador y Gerencia sin habilitación: no abren un adjunto');
x = await llamar(ADMIN, 'restablecerClave', { uid: H2.uid });
ver(negado(x) && /Black Edition/.test(x.msg) && !(x.r && x.r.clave), 'Administrador sin habilitación: no puede generarle una contraseña provisoria a una persona habilitada (sería entrar como ella)', x);
ver((await entrar('reservado.dos')).uid === H2.uid && (await listar('usuarios')).find((u) => u.id === H2.uid).clave_provisoria !== true, 'la contraseña de esa persona sigue siendo la suya');
ver(negado(await llamar({ token: 'x' }, 'blackAccesos', {})) || !(await llamar({ token: 'x' }, 'blackAccesos', {})).ok, 'sin sesión: rechazado');

console.log('\n— Alta —');
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id1, op: `OP-ALTA-${R}`, cheque: cheque({ estado: 'Cobrado', diferencia: 5000, motivo_diferencia: 'Redondeo' }) });
ver(rechaza(x, /no lleva diferencia/) && (await leer('black_cheques', id1)) === null, 'alta con una diferencia: rechazada (un cheque entra «En cartera», sin diferencia)', x);
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id1, op: `OP-ALTA-${R}`, cheque: cheque({ estado: 'Cobrado', aplicado: 1 }) });
ver(x.ok && !x.r.repetido, 'con la habilitación: alta de un cheque', x);
let c = await leer('black_cheques', id1);
ver(c && c.estado === 'En cartera' && c.diferencia === null && c.aplicado === null, 'el alta entra «En cartera», sin diferencia ni importe aplicado, mande lo que mande la pantalla', c);
ver(c && c.importe === 2400000 && c.creado_por === H.uid && c.clave, 'guarda importe, autor y la clave que no se repite');
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id1, op: `OP-ALTA-${R}`, cheque: cheque() });
ver(x.ok && x.r.repetido === true, 'reintento de la misma alta (mismo código y operación): no se carga dos veces', x);
x = await llamar(H2, 'blackGuardar', { nuevo: true, id: id1, op: `OP-OTRA-${R}`, cheque: cheque({ numero: '77' }) });
ver(rechaza(x, /código ya está usado/), 'otra persona no pisa un cheque usando su mismo código', x);
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id2, cheque: cheque({ numero: String(Number(NRO)), librador: LIBRADOR.toUpperCase().replace(' SA', ' S.A.'), importe: 10 }) });
ver(rechaza(x, /Ya hay un cheque con ese número, banco y librador/), 'cheque duplicado (mismo número, banco y librador, escritos distinto): rechazado', x);
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id2, cheque: cheque({ numero: String(Number(NRO)), banco: 'Otro', banco_otro: 'Banco de la Nación Argentina', librador: LIBRADOR.replace(/ SA$/, '').split(' ').reverse().join(''), importe: 10 }) });
ver(rechaza(x, /Ya hay un cheque con ese número, banco y librador/), 'el mismo cheque con el banco escrito en «Otro» y el librador todo junto y en otro orden: rechazado', x);
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id2, cheque: cheque({ librador: LIBRADOR.split('').join('.'), importe: 10 }) });
ver(rechaza(x, /Ya hay un cheque con ese número, banco y librador/), 'el mismo cheque con el librador escrito con puntos entre las letras: rechazado', x);
ver((await leer('black_cheques', id2)) === null, 'el duplicado no quedó guardado');
const idsCarrera = [`BK-PRU${R}X`, `BK-PRU${R}Y`];
const carrera = await Promise.all(idsCarrera.map((id, i) => llamar(i ? H2 : H, 'blackGuardar', { nuevo: true, id, cheque: cheque({ numero: '990077' }) })));
ver(carrera.filter((r) => r.ok).length === 1 && carrera.filter((r) => rechaza(r, /Ya hay un cheque/)).length === 1, 'dos personas cargan el mismo cheque al mismo tiempo: entra uno solo', carrera);
for (const [nombre, importe] of [['una lista', [5]], ['un «verdadero»', true], ['notación científica', '1e3'], ['coma decimal sin convertir', '12,50'], ['una fracción de centavo que redondea a cero', 1e-9]]) {
  x = await llamar(H, 'blackGuardar', { nuevo: true, id: id2, cheque: cheque({ numero: '555', importe }) });
  ver(rechaza(x, /importe/i), `alta con el importe escrito como ${nombre}: rechazada`, x);
}
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id2, cheque: cheque({ numero: '555', librador: '?? --' }) });
ver(rechaza(x, /librador/), 'librador sin letras ni números: rechazado', x);
for (const [nombre, extra, patron] of [['número con letras', { numero: 'AB12' }, /número/], ['importe cero', { importe: 0 }, /mayor que cero/], ['emisión futura', { emision: '2099-01-01', vencimiento: '2099-02-01' }, /posterior a hoy/], ['vencimiento anterior a la emisión', { vencimiento: '2020-01-01' }, /anterior a la emisión/], ['banco fuera del catálogo', { banco: 'Banco Inventado' }, /banco/], ['CUIT inválido', { cuit: '30111111111' }, /CUIT/], ['estación inexistente', { estacion: 'marte' }, /estación/]]) {
  x = await llamar(H, 'blackGuardar', { nuevo: true, id: id2, cheque: cheque({ numero: '555', ...extra }) });
  ver(rechaza(x, patron), `alta con ${nombre}: rechazada`, x);
}
ver(rechaza(await llamar(H, 'blackGuardar', { nuevo: true, id: 'cheque-1', cheque: cheque({ numero: '556' }) }), /código del cheque/), 'código de cheque con otra forma: rechazado');
const adj = (ruta, nombre = 'cheque.pdf') => ({ url: `/adjunto/${encodeURIComponent(ruta)}`, nombre });
const RUTA = `reservado/${H.uid}/${Date.now()}_cheque.pdf`, RUTA_H2 = `reservado/${H2.uid}/${Date.now()}_cheque.pdf`;
const otro556 = () => cheque({ numero: '556', banco: 'Otro', banco_otro: 'Banco del Sur', estacion: '' });
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id2, cheque: otro556(), adjunto: { url: 'https://sitio-de-afuera.example/cheque.pdf', nombre: 'Cheque.pdf' } });
ver(rechaza(x, /adjunto no es válido/), 'adjunto que es un enlace de afuera: rechazado', x);
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id2, cheque: otro556(), adjunto: adj('adjuntos/otro/archivo.pdf') });
ver(rechaza(x, /adjunto no es válido/), 'adjunto fuera de la carpeta reservada: rechazado', x);
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id2, cheque: otro556(), adjunto: adj(`reservado/${H.uid}/no_existe.pdf`) });
ver(rechaza(x, /adjunto no es válido/), 'adjunto que dice estar en la carpeta reservada pero no existe: rechazado', x);
ver(await subir(ADMIN, `reservado/${ADMIN.uid}/x.pdf`, 'application/pdf') === 403 && await subir(GER, `reservado/${GER.uid}/x.pdf`, 'application/pdf') === 403, 'sin la habilitación no se sube nada a la carpeta reservada');
ver(await subir(HC, `reservado/${HC.uid}/x.pdf`, 'application/pdf') === 403, 'habilitación con perfil Consulta: tampoco sube');
ver(await subir(H, `reservado/${H2.uid}/x.pdf`, 'application/pdf') === 403, 'con la habilitación: no se sube a la carpeta de otra persona');
ver(await subir(H, `reservado/${H.uid}/pagina.html`, 'text/html', Buffer.from('<script>alert(1)</script>')) === 403 && await subir(H, `reservado/${H.uid}/dibujo.svg`, 'image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')) === 403, 'con la habilitación: solo fotos o PDF (una página web o un SVG no entran)');
ver(await subir(H, `reservado/${H.uid}/grande.pdf`, 'application/pdf', Buffer.alloc(5 * 1024 * 1024 + 10, 1)) === 403, 'un adjunto de más de 5 MB no entra');
ver(await subir(H, RUTA, 'application/pdf') === 200 && await subir(H2, RUTA_H2, 'application/pdf') === 200, 'con la habilitación: sube un PDF a su propia carpeta');
ver(await bajar(H, RUTA) === 403 && await bajar(H, RUTA, false) === 403 && await bajar(ADMIN, RUTA) === 403 && await bajar(null, RUTA) === 403, 'la carpeta reservada no se lee desde el navegador: ni quien subió el archivo, ni un Administrador, ni sin sesión');
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id2, cheque: otro556(), adjunto: adj(RUTA_H2) });
ver(rechaza(x, /adjunto no es válido/), 'adjuntar un archivo que subió otra persona: rechazado', x);
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id2, cheque: otro556(), adjunto: adj(RUTA) });
ver(x.ok, 'segundo cheque, con banco «Otro», sin estación y con adjunto en la carpeta reservada', x);
x = await llamar(HC, 'blackAdjunto', { id: id2 });
ver(x.ok && x.r.tipo === 'application/pdf' && x.r.nombre === 'cheque.pdf' && Buffer.from(x.r.datos, 'base64').equals(PDF), 'con la habilitación, el adjunto se le pide al servidor y llega entero', x.ok ? { tipo: x.r.tipo, nombre: x.r.nombre } : x);
ver(await bajar(H, RUTA) === 403 && await bajar(null, RUTA) === 403, 'después de adjuntarlo sigue sin poder leerse directo del depósito');
ver(rechaza(await llamar(H, 'blackAdjunto', { id: id1 }), /no tiene adjunto/), 'pedir el adjunto de un cheque que no tiene: avisa');
// Un adjunto no se reemplaza: las reglas del depósito no dejan pisar un archivo (el emulador no distingue subir de pisar,
// así que acá se acepta cualquiera de las dos defensas) y, si aun así cambiara, el servidor no lo entrega.
const pisado = await subir(H, RUTA, 'application/pdf', Buffer.from('%PDF-1.4 otro contenido'));
x = await llamar(H, 'blackAdjunto', { id: id2 });
ver(pisado === 403 ? x.ok : rechaza(x, /cambió después de cargarlo/), 'un adjunto no se puede cambiar por otro a escondidas: o el depósito no deja pisarlo, o el servidor no lo entrega', { pisado, x: x.ok || x.msg });

console.log('\n— La base no se escribe desde la pantalla —');
const campos = { fields: { importe: { integerValue: '1' }, estado: { stringValue: 'En cartera' } } };
ver(await pedir(H, `data/erp/black_cheques/${id1}`) === 200, 'con la habilitación: lee el cheque');
ver(await pedir(HC, 'data/erp/black_cheques') === 200 && await pedir(HC, 'data/erp/black_historial') === 200, 'con la habilitación y perfil Consulta: lee cheques e historial');
ver(await pedir(H, `data/erp/black_cheques/${id1}?updateMask.fieldPaths=importe`, { method: 'PATCH', body: JSON.stringify(campos) }) === 403, 'con la habilitación: no modifica un cheque escribiendo directo en la base');
ver(await pedir(H, `data/erp/black_cheques?documentId=BK-DIRECTO${R}`, { method: 'POST', body: JSON.stringify(campos) }) === 403, 'con la habilitación: no da de alta un cheque escribiendo directo en la base');
ver(await pedir(H, `data/erp/black_cheques/${id1}`, { method: 'DELETE' }) === 403, 'con la habilitación: no borra un cheque');
ver(await pedir(H, 'data/erp/black_historial', { method: 'POST', body: JSON.stringify({ fields: { usuario: { stringValue: H.uid }, accion: { stringValue: 'Alta' } } }) }) === 403, 'con la habilitación: no escribe el historial reservado a mano');
const unHist = (await listar('data/erp/black_historial'))[0];
ver(!!unHist && await pedir(H, `data/erp/black_historial/${unHist.id}`, { method: 'DELETE' }) === 403, 'con la habilitación: no borra un renglón del historial reservado');
ver(negado(await llamar(HC, 'blackGuardar', { nuevo: true, id: id3, cheque: cheque({ numero: '557' }) })), 'habilitación con perfil Consulta: mira, pero no carga');
ver(negado(await llamar(HC, 'blackAnular', { id: id1, motivo: 'Prueba de seguridad' })), 'habilitación con perfil Consulta: no anula');

console.log('\n— Modificación: destino, diferencia e importe aplicado —');
const visto = async (id) => ((await leer('black_cheques', id)) || {}).modificado || '';
const mod = async (extra, mas = {}) => llamar(H, 'blackGuardar', { id: id1, visto: await visto(id1), cheque: cheque(extra), ...mas });
x = await llamar(H, 'blackGuardar', { id: id1, cheque: cheque({ estado: 'En cartera', observaciones: 'sin decir qué versión vio' }) });
ver(!x.ok && /Otra persona modificó/.test(x.msg) && (await leer('black_cheques', id1)).observaciones === '', 'modificar sin decir qué versión del cheque se tenía a la vista: rechazado', x);
ver(rechaza(await mod({ estado: 'Negociado', diferencia: 144000, motivo_diferencia: 'Descuento por cambio' }), /DESTINO/), 'pasar a «Negociado» sin destino: rechazado');
ver(rechaza(await mod({ estado: 'Negociado', destino: 'Cambiado en financiera' }), /Falta la DIFERENCIA/), 'pasar a «Negociado» sin diferencia: rechazado (es obligatoria, puede ser cero)');
ver(rechaza(await mod({ estado: 'Negociado', destino: 'Cambiado en financiera', diferencia: 144000 }), /sin motivo/), 'diferencia distinta de cero sin motivo: rechazada');
ver(rechaza(await mod({ estado: 'Negociado', destino: 'Cambiado en financiera', diferencia: 144000, motivo_diferencia: 'Porque sí' }), /sin motivo/), 'diferencia con un motivo que no está en la lista: rechazada');
ver(rechaza(await mod({ estado: 'Negociado', destino: 'Cambiado en financiera', diferencia: 144000, motivo_diferencia: 'Otro' }), /Escribí el motivo/), 'motivo «Otro» sin texto: rechazado');
ver(rechaza(await mod({ estado: 'Cobrado', destino: 'Caja', diferencia: -1500, motivo_diferencia: 'Redondeo' }), /Ajuste a favor/), 'diferencia negativa con otro motivo: rechazada (exige «Ajuste a favor»)');
ver(rechaza(await mod({ estado: 'Cobrado', destino: 'Caja', diferencia: 2400000.01, motivo_diferencia: 'Gastos o impuestos' }, { reviso: true }), /mayor que el importe/), 'diferencia mayor que el importe: no se guarda');
ver(rechaza(await mod({ estado: 'Negociado', destino: 'Cambiado en financiera', diferencia: 500000, motivo_diferencia: 'Descuento por cambio' }), /Revisé la diferencia/), 'diferencia de más del 15 % sin «Revisé la diferencia»: rechazada');
ver(rechaza(await mod({ estado: 'En cartera', diferencia: 100, motivo_diferencia: 'Redondeo' }), /no lleva diferencia/), 'diferencia en un cheque «En cartera»: rechazada');
ver(rechaza(await mod({ estado: 'Anulado', destino: 'x' }), /Anular/), 'poner «Anulado» desde la ventana de carga: rechazado');
c = await leer('black_cheques', id1);
ver(c.estado === 'En cartera' && c.diferencia === null && c.destino === '', 'después de todos los rechazos el cheque sigue igual', c);
x = await mod({ estado: 'Negociado', destino: 'Cambiado en financiera', diferencia: 144000, motivo_diferencia: 'Descuento por cambio', aplicado: 9999999 });
ver(x.ok, 'modificación válida: Negociado, con destino, diferencia y motivo', x);
c = await leer('black_cheques', id1);
ver(c.diferencia === 144000 && c.aplicado === 2256000, 'el importe aplicado no se puede escribir: quedó importe menos diferencia (2.256.000), no lo que mandó la pantalla', c);
ver(c.estado === 'Negociado' && c.destino === 'Cambiado en financiera' && c.motivo_diferencia === 'Descuento por cambio' && c.modificado_por === H.uid, 'guardó estado, destino, motivo y quién lo modificó');
x = await mod({ estado: 'Negociado', destino: 'Cambiado en financiera', diferencia: 144000, motivo_diferencia: 'Descuento por cambio' });
ver(x.ok && x.r.sin_cambios === true, 'guardar sin cambiar nada: no hace nada ni ensucia el historial', x);
x = await mod({ estado: 'Negociado', destino: 'Cambiado en financiera', diferencia: 500000, motivo_diferencia: 'Descuento por cambio' }, { reviso: true });
c = await leer('black_cheques', id1);
ver(x.ok && c.aplicado === 1900000, 'diferencia de más del 15 % con «Revisé la diferencia»: se guarda y el aplicado se recalcula', c);
x = await llamar(H2, 'blackGuardar', { id: id1, visto: '2020-01-01T00:00:00.000Z', cheque: cheque({ estado: 'Cobrado', destino: 'Caja', diferencia: 0 }) });
ver(!x.ok && /Otra persona modificó/.test(x.msg), 'modificar con una ventana vieja (otra persona lo cambió antes): rechazado', x);
x = await llamar(H2, 'blackGuardar', { id: id1, visto: c.modificado, cheque: cheque({ estado: 'Cobrado', destino: 'Caja de la estación', diferencia: -1500, motivo_diferencia: 'Ajuste a favor' }) });
c = await leer('black_cheques', id1);
ver(x.ok && c.diferencia === -1500 && c.aplicado === 2401500, 'diferencia negativa con «Ajuste a favor»: se guarda y el aplicado es mayor que el importe', c);
x = await llamar(H, 'blackGuardar', { id: id2, visto: await visto(id2), cheque: cheque({ estado: 'En cartera', numero: NRO, banco: 'Banco Nación', estacion: '' }) });
ver(rechaza(x, /Ya hay un cheque/), 'modificar un cheque para que quede igual a otro: rechazado', x);
ver(rechaza(await llamar(H, 'blackGuardar', { id: 'BK-NOEXISTE1', cheque: cheque({ estado: 'En cartera' }) }), /no existe/), 'modificar un cheque que no existe: rechazado');
x = await llamar(H, 'blackGuardar', { id: id2, visto: await visto(id2), cheque: cheque({ numero: '556', banco: 'Otro', banco_otro: 'Banco del Sur', estacion: '', estado: 'Rechazado', destino: 'Volvió del banco' }) });
c = await leer('black_cheques', id2);
ver(x.ok && c.estado === 'Rechazado' && c.aplicado === null && c.adjunto && c.adjunto.nombre === 'cheque.pdf', 'un cheque «Rechazado» queda sin diferencia ni aplicado, y conserva su adjunto', c);

console.log('\n— Anular y reactivar —');
ver(rechaza(await llamar(H, 'blackAnular', { id: id1, motivo: 'corto' }), /motivo/), 'anular sin motivo suficiente: rechazado');
x = await llamar(H, 'blackAnular', { id: id1, motivo: 'Cargado por error en la prueba' });
c = await leer('black_cheques', id1);
ver(x.ok && c.estado === 'Anulado' && c.estado_previo === 'Cobrado' && c.anulado_motivo === 'Cargado por error en la prueba' && c.importe === 2400000, 'anular: queda «Anulado» con su motivo; no se borra', c);
ver(rechaza(await mod({ estado: 'En cartera' }), /reactivarlo/), 'un cheque anulado no se modifica');
ver((await llamar(H, 'blackAnular', { id: id1, motivo: 'Cargado por error en la prueba' })).r.repetido === true, 'anular dos veces: la segunda no hace nada');
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id3, cheque: cheque() });
ver(rechaza(x, /está anulado: reactivalo/), 'cargar de nuevo un cheque anulado: rechazado, con el aviso de reactivarlo', x);
x = await llamar(H2, 'blackReactivar', { id: id1 });
c = await leer('black_cheques', id1);
ver(x.ok && c.estado === 'Cobrado' && c.estado_previo === undefined && c.anulado_motivo === undefined && c.aplicado === 2401500, 'reactivar: vuelve al estado que tenía, con su diferencia', c);

console.log('\n— Historial reservado, aparte del general —');
const hist = (await listar('data/erp/black_historial')).filter((h) => h.cheque === id1 || h.cheque === id2);
const acciones = hist.map((h) => h.accion).sort();
ver(JSON.stringify(acciones) === JSON.stringify(['Alta', 'Alta', 'Anulación', 'Modificación', 'Modificación', 'Modificación', 'Modificación', 'Reactivación']), 'cada acción dejó su renglón en el historial reservado (y los rechazos, ninguno)', acciones);
const m1 = hist.find((h) => h.accion === 'Modificación' && /En cartera → Negociado/.test(h.detalle));
ver(!!m1 && m1.usuario === H.uid && m1.usuario_nombre === 'Prueba Con Acceso' && m1.antes && m1.antes.estado === 'En cartera' && /DIFERENCIA: \(vacío\) → \$ 144\.000,00/.test(m1.detalle), 'la modificación dice quién, qué cambió y cómo estaba antes', m1);
ver((await listar('data/erp/black_historial')).length === histAntes + 9, 'no hay renglones de más en el historial reservado');
await new Promise((r) => setTimeout(r, 2500)); // la auditoría general corre después de cada escritura
const general = await listar('data/erp/historial');
ver(general.length === generalAntes && !general.some((h) => JSON.stringify(h).includes(NRO)), 'el historial general no tiene nada de Black Edition');
const auditoria = await listar('auditoria');
ver(!auditoria.some((a) => /^black_/.test(a.coleccion || '')), 'la auditoría general tampoco registra las colecciones reservadas');

console.log('\n— Respaldo: el general no lleva los cheques; el reservado va aparte —');
x = await llamar(ADMIN, 'respaldarAhora', {});
ver(x.ok, 'respaldo general hecho por el Administrador', x);
x = await llamar(ADMIN, 'bajarRespaldo', {});
let texto = x.ok ? gunzipSync(Buffer.from(x.r.datos, 'base64')).toString('utf8') : '';
let paquete = texto ? JSON.parse(texto) : { registros: {} };
ver(x.ok && Object.keys(paquete.registros).length > 10 && !Object.keys(paquete.registros).some((k) => /^black_/.test(k)), 'el respaldo general no contiene las colecciones de Black Edition', Object.keys(paquete.registros).filter((k) => /black/.test(k)));
ver(!!texto && !texto.includes(LIBRADOR) && !texto.includes(NRO) && !texto.includes('Cambiado en financiera'), 'en el respaldo general no aparece ningún dato de los cheques (librador, número, destino)');
x = await llamar(ADMIN, 'fotoDatos', { modo: 'tomar', nota: 'prueba black' });
ver(x.ok && !Object.keys(x.r.colecciones || {}).some((k) => /^black_/.test(k)), 'la foto de datos tampoco incluye el espacio reservado', x.ok ? Object.keys(x.r.colecciones).filter((k) => /black/.test(k)) : x);
x = await llamar(H, 'blackRespaldo', { modo: 'ahora' });
ver(x.ok && x.r.respaldo.verificado === true && x.r.respaldo.cheques >= 2, 'respaldo reservado: hecho y comprobado (se volvió a abrir y coincide con la base)', x);
x = await llamar(H, 'blackRespaldo', { modo: 'estado' });
ver(x.ok && x.r.respaldo && x.r.respaldo.verificado === true && x.r.respaldo.origen === 'manual', 'el estado del respaldo reservado se consulta con la habilitación');
x = await llamar(HC, 'blackRespaldo', { modo: 'bajar' });
texto = x.ok ? gunzipSync(Buffer.from(x.r.datos, 'base64')).toString('utf8') : '';
paquete = texto ? JSON.parse(texto) : { registros: {} };
const enRespaldo = (paquete.registros.black_cheques || []).find((k) => k.id === id1);
ver(x.ok && paquete.formato === 'salagroup-erp-black/1' && !!enRespaldo && enRespaldo.aplicado === 2401500 && (paquete.registros.black_historial || []).length >= 8, 'el respaldo reservado se baja con la habilitación y trae los cheques y su historial', Object.keys(paquete.registros));
ver(negado(await llamar(HC, 'blackRespaldo', { modo: 'ahora' })), 'habilitación con perfil Consulta: baja el respaldo, pero no hace uno nuevo');
ver(await pedir(ADMIN, 'privado/black_respaldo') === 403 && await pedir(H, 'privado/black_respaldo') === 403, 'el estado del respaldo reservado no se lee directo de la base');

console.log('\n— Reponer desde el respaldo reservado —');
x = await llamar(H, 'blackRespaldo', { modo: 'reponer', probar: true });
ver(x.ok && x.r.reposicion.cheques === 0 && x.r.reposicion.movimientos <= 2, 'con todo en su lugar, no hay cheques para reponer', x);
ver(negado(await llamar(ADMIN, 'blackRespaldo', { modo: 'reponer' })) && negado(await llamar(HC, 'blackRespaldo', { modo: 'reponer' })), 'reponer: rechazado sin la habilitación y con perfil Consulta');
const antesDeFaltar = await leer('black_cheques', id1);
await fetch(`${FS}/black_cheques/${id1}`, { method: 'DELETE', headers: duenio });                       // se simula una pérdida: el registro desaparece de la base
await fetch(`${FS}/black_cheques/${id2}?updateMask.fieldPaths=observaciones`, { method: 'PATCH', headers: duenio, body: JSON.stringify({ fields: { observaciones: { stringValue: 'Cambiado después del respaldo' } } }) });
ver(await leer('black_cheques', id1) === null, '(se simula la pérdida de un cheque en la base)');
x = await llamar(H, 'blackRespaldo', { modo: 'reponer', probar: true });
ver(x.ok && x.r.reposicion.cheques === 1 && x.r.reposicion.probar === true && await leer('black_cheques', id1) === null, 'la comparación dice que falta un cheque y no escribe nada', x);
x = await llamar(H, 'blackRespaldo', { modo: 'reponer' });
const repuesto = await leer('black_cheques', id1);
ver(x.ok && x.r.reposicion.cheques === 1 && !!repuesto && ['numero', 'banco', 'librador', 'importe', 'aplicado', 'diferencia', 'estado', 'destino', 'clave', 'vencimiento'].every((k) => repuesto[k] === antesDeFaltar[k]), 'reponer trae el cheque que faltaba, igual que estaba', { x, repuesto });
ver((await leer('black_cheques', id2)).observaciones === 'Cambiado después del respaldo', 'y no pisa un cheque que existe, aunque el respaldo lo tenga distinto');
ver(!!(await listar('data/erp/black_historial')).find((h) => h.accion === 'Reposición' && /1 cheque/.test(h.detalle) && h.usuario === H.uid), 'la reposición queda en el historial reservado');
x = await llamar(H, 'blackRespaldo', { modo: 'reponer' });
ver(x.ok && x.r.reposicion.cheques === 0 && x.r.reposicion.movimientos === 0, 'reponer dos veces no duplica nada', x);
await fetch(`${FS}/black_cheques/${id1}`, { method: 'DELETE', headers: duenio });
const id4 = `BK-PRU${R}D`;
x = await llamar(H, 'blackGuardar', { nuevo: true, id: id4, cheque: cheque() });
const rep = await llamar(H, 'blackRespaldo', { modo: 'reponer' });
ver(x.ok && rep.ok && rep.r.reposicion.cheques === 0 && rep.r.reposicion.repetidos.length === 1 && await leer('black_cheques', id1) === null, 'si el cheque que falta ya se volvió a cargar a mano, no lo repone: no queda duplicado', { x, rep });

x = await llamar(H, 'blackRespaldo', { modo: 'reponer', probar: true, nombre: '2001-01-01_0000.json.gz' });
ver(!x.ok && /ya no está guardado/.test(x.msg), 'pedir un respaldo por nombre que no existe: avisa, no usa otro en su lugar', x);
x = await llamar(H, 'blackRespaldo', { modo: 'bajar', nombre: '../json/2001-01-01_0000.json.gz' });
ver(!x.ok, 'pedir por nombre un archivo de otra carpeta: rechazado', x);

console.log('\n— Dar y quitar el acceso —');
x = await llamar(H, 'blackAccesos', {});
const con = x.ok ? x.r.usuarios.filter((u) => u.reservado).map((u) => u.usuario).sort() : [];
ver(x.ok && JSON.stringify(con) === JSON.stringify(['prueba.reservado', 'prueba.reservado.consulta', 'prueba.reservado.dos']) && x.r.usuarios.length >= 13, 'la lista de accesos muestra quién tiene la habilitación', con);
x = await llamar(H, 'habilitarReservado', { uid: H2.uid, activo: false });
ver(x.ok, 'quien tiene la habilitación se la quita a otra persona', x);
ver(negado(await llamar(H2, 'blackAccesos', {})) && negado(await llamar(H2, 'blackGuardar', { id: id1, cheque: cheque() })), 'habilitación quitada: el servidor la rechaza en el momento, aunque la credencial vieja siga viva');
ver(await pedir(H2, 'data/erp/black_cheques') === 403 && await pedir(H2, `data/erp/black_cheques/${id1}`) === 403, 'habilitación quitada: la base tampoco entrega los cheques con la credencial vieja');
x = await llamar(H2, 'habilitarReservado', { uid: H2.uid, activo: true });
ver(negado(x) && (await listar('usuarios')).find((u) => u.id === H2.uid).reservado !== true, 'habilitación quitada: no se la puede devolver a sí misma con la credencial vieja', x);
x = await llamar(H2, 'habilitarReservado', { uid: ADMIN.uid, activo: true });
ver(negado(x), 'ni otorgársela a otra persona', x);
const hAcc = (await listar('data/erp/black_historial')).find((h) => h.accion === 'Acceso quitado');
ver(!!hAcc && /prueba\.reservado\.dos/.test(hAcc.detalle) && hAcc.usuario === H.uid, 'quitar el acceso queda en el historial reservado', hAcc);
x = await llamar(H, 'habilitarReservado', { uid: H2.uid, activo: true });
ver(x.ok && !!(await listar('data/erp/black_historial')).find((h) => h.accion === 'Acceso otorgado'), 'y se vuelve a otorgar (también queda en el historial reservado)', x);
const H2b = await entrar('reservado.dos');
ver((await llamar(H2b, 'blackAccesos', {})).ok && await pedir(H2b, 'data/erp/black_cheques') === 200, 'con el acceso otorgado de nuevo, al volver a ingresar entra');


console.log('\n— El acceso no se puede conseguir por otro lado —');
// Dos pedidos a la vez no pueden dejar el espacio sin nadie: quedan H y H2, y cada una le quita el acceso a la otra.
await llamar(H, 'habilitarReservado', { uid: HC.uid, activo: false });
const cruce = await Promise.all([llamar(H, 'habilitarReservado', { uid: H2b.uid, activo: false }), llamar(H2b, 'habilitarReservado', { uid: H.uid, activo: false })]);
let fichas = (await listar('usuarios')).filter((u) => u.reservado === true).map((u) => u.usuario);
ver(cruce.filter((r) => r.ok).length === 1 && fichas.length === 1, 'dos personas se quitan el acceso entre sí al mismo tiempo: una sola lo logra, siempre queda alguien', { cruce, fichas });
const queda = fichas[0] === 'prueba.reservado' ? H : H2b;
x = await llamar(queda, 'habilitarReservado', { uid: queda.uid, activo: false });
ver(rechaza(x, /al menos una persona/), 'la última persona habilitada no puede quitarse el acceso', x);
// Una persona dada de baja no cuenta como «la que queda»
await llamar(queda, 'habilitarReservado', { uid: HC.uid, activo: true });
await ficha(HC.uid, 'activo', false);
x = await llamar(queda, 'habilitarReservado', { uid: queda.uid, activo: false });
ver(rechaza(x, /al menos una persona/), 'una persona habilitada pero dada de baja no cuenta: la última activa no se puede quitar el acceso', x);
ver(await pedir(HC, 'data/erp/black_cheques') === 403 && negado(await llamar(HC, 'blackAccesos', {})), 'una persona habilitada y dada de baja deja de leer en el momento, aunque su credencial siga viva');
await ficha(HC.uid, 'activo', true);
// Si alguna vez nadie tuviera la marca en su ficha, un Administrador tampoco se la puede dar: ese camino quedó cerrado
// con la primera habilitación.
const conMarca = (await listar('usuarios')).filter((u) => u.reservado === true);
for (const u of conMarca) await ficha(u.id, 'reservado', false);
x = await llamar(ADMIN, 'habilitarReservado', { uid: ADMIN.uid, activo: true });
ver(negado(x) && (await listar('usuarios')).find((u) => u.id === ADMIN.uid).reservado !== true, 'aunque no quedara nadie con la marca, un Administrador no se la puede dar: la primera habilitación fue por única vez', x);
for (const u of conMarca) await ficha(u.id, 'reservado', true);
for (const u of [H, H2b, HC]) await llamar(queda, 'habilitarReservado', { uid: u.uid, activo: true });
fichas = (await listar('usuarios')).filter((u) => u.reservado === true).map((u) => u.usuario).sort();
ver(JSON.stringify(fichas) === JSON.stringify(['prueba.reservado', 'prueba.reservado.consulta', 'prueba.reservado.dos']), '(las tres personas de prueba vuelven a quedar habilitadas)', fichas);
// Con la habilitación, un Administrador sí genera la contraseña provisoria de otra persona habilitada.
const nuevoU = await llamar(ADMIN, 'crearUsuario', { usuario: `bk${R.toLowerCase()}`, nombre: 'Prueba De Paso', perfil: 'operaciones' });
x = await llamar(H, 'habilitarReservado', { uid: nuevoU.r.uid, activo: true });
ver(nuevoU.ok && x.ok && negado(await llamar(ADMIN, 'restablecerClave', { uid: nuevoU.r.uid })), 'a una persona recién habilitada tampoco le genera la contraseña un Administrador sin habilitación', { nuevoU: nuevoU.ok, x });
await llamar(H, 'habilitarReservado', { uid: ADMIN.uid, activo: true });
const ADMINb = await entrar('admin');
x = await llamar(ADMINb, 'restablecerClave', { uid: nuevoU.r.uid });
ver(x.ok && !!x.r.clave, 'un Administrador que sí tiene la habilitación la genera', x.ok ? { usuario: x.r.usuario } : x);
await llamar(H, 'habilitarReservado', { uid: nuevoU.r.uid, activo: false });
x = await llamar(H, 'habilitarReservado', { uid: ADMIN.uid, activo: false });
ver(x.ok && negado(await llamar(ADMINb, 'blackAccesos', {})) && negado(await llamar(ADMINb, 'restablecerClave', { uid: H2.uid })), 'y al quitársela vuelve a quedar afuera en el momento', x);
await llamar(ADMIN, 'activarUsuario', { uid: nuevoU.r.uid, activo: false });

console.log(`\n${mal ? 'HAY PROBLEMAS' : 'BLACK EDITION OK'}: ${bien} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
