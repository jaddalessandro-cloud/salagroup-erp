/**
 * Datos de ejemplo de Black Edition para las capturas del manual. TODO es inventado: libradores, bancos e importes.
 * Carga los cheques por las funciones del servidor, igual que la pantalla, con una persona de ejemplo habilitada.
 * Antes: `node tools/manual/sembrar.mjs` (crea los usuarios y les da la habilitación a dos de ellos).
 *
 *   node tools/manual/black.mjs        (con los emuladores levantados)
 */
const PROY = 'demo-salagroup', REGION = 'southamerica-east1';
const CLAVE = 'Ejemplo2026manual', DOMINIO = 'usuarios.salagroup-erp.web.app';
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
const dia = (n) => { const d = new Date(`${hoy}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const entrar = async (usuario) => {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=ejemplo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${usuario}@${DOMINIO}`, password: CLAVE, returnSecureToken: true }) });
  const j = await r.json();
  if (!j.idToken) throw new Error(`no se pudo entrar como ${usuario}: corré antes tools/manual/sembrar.mjs`);
  return j.idToken;
};
const token = await entrar('carla');
const llamar = async (nombre, datos) => {
  const r = await fetch(`http://127.0.0.1:5001/${PROY}/${REGION}/${nombre}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ data: datos }) });
  const j = await r.json().catch(() => ({}));
  if (j.error) throw new Error(`${nombre}: ${j.error.message}`);
  return j.result || {};
};

/* número, banco, librador, tipo, importe, emisión (días), vencimiento (días), estación, y el paso siguiente si lo tiene */
const CHEQUES = [
  ['00451207', 'Banco Nación', 'Agro Los Tilos SA', 'Físico', 2400000, -20, 28, 'olmos', { estado: 'Negociado', destino: 'Cambiado en financiera', diferencia: 144000, motivo_diferencia: 'Descuento por cambio' }],
  ['00038215', 'Banco Galicia', 'Transporte El Ceibo SRL', 'E-Cheq', 1850000, -6, 12, 'shell', null],
  ['7730129', 'Banco Provincia', 'Distribuidora Rivadavia SA', 'Físico', 980000, -9, 5, 'ypf', null],
  ['00912044', 'Banco Santander', 'Lácteos Don Anselmo SRL', 'Físico', 1250000, -32, -3, 'tolosa', { estado: 'Depositado', destino: 'Depositado en la cuenta del Banco Provincia' }],
  ['5521087', 'BBVA', 'Constructora Paso del Rey SA', 'E-Cheq', 3100000, -40, -10, '', { estado: 'Cobrado', destino: 'Acreditado en cuenta', diferencia: 0 }],
  ['00127733', 'Banco Macro', 'Agro Los Tilos SA', 'Físico', 640000, -25, -6, 'olmos', { estado: 'Entregado', destino: 'Pago a proveedor de lubricantes', diferencia: 12500, motivo_diferencia: 'Gastos o impuestos' }],
  ['00660412', 'Banco Credicoop', 'Frigorífico La Unión SA', 'Físico', 720000, -45, -15, 'shell', { estado: 'Rechazado', destino: 'Devuelto por el banco, sin fondos' }],
  ['00233109', 'Banco Nación', 'Transporte El Ceibo SRL', 'Físico', 500000, -4, 40, 'tolosa', 'anular'],
];
let n = 0;
for (const [numero, banco, librador, tipo, importe, em, ve, estacion, paso] of CHEQUES) {
  n += 1;
  const id = `BK-EJEMPLO${String(n).padStart(2, '0')}`;
  const base = { numero, banco, librador, cuit: '', tipo, emision: dia(em), vencimiento: dia(ve), importe, estacion };
  const alta = await llamar('blackGuardar', { nuevo: true, id, cheque: base });
  if (paso === 'anular') await llamar('blackAnular', { id, motivo: 'Cargado dos veces por error' });
  // una modificación siempre dice qué versión del cheque tenía a la vista
  else if (paso) await llamar('blackGuardar', { id, visto: alta.modificado, cheque: { ...base, ...paso } });
}
const r = await llamar('blackRespaldo', { modo: 'ahora' });
console.log(`Black Edition de ejemplo: ${n} cheques (uno anulado) y un respaldo reservado ${r.respaldo.verificado ? 'comprobado' : 'SIN comprobar'}.`);
process.exit(r.respaldo.verificado ? 0 : 1);
