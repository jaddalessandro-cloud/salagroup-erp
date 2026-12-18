/**
 * Maestros de clientes y de proveedores (reingeniería, fase 4): qué lleva cada ficha, cómo se valida y cómo se
 * cruza lo ya cargado contra el maestro.
 *
 * Lo usan el servidor (guardarTercero, que es quien escribe la ficha), la pantalla (src/shell/terceros.js, para avisar
 * antes de mandar) y las pruebas. Es cálculo puro: no lee ni escribe nada.
 *
 * Reglas (docs/modificaciones.md, «Fase 4 — Proveedores y Clientes»):
 *  - El CUIT lleva 11 números con dígito verificador y no se repite dentro de un maestro. Un cliente «Consumidor final»
 *    puede no tenerlo; un proveedor, nunca.
 *  - Un cliente o un proveedor no pertenece a una estación: opera en una a cuatro. La ficha vieja, con una sola estación
 *    escrita, se lee como esa estación; la que decía «Grupo» (o nada), como las cuatro. No se migra nada.
 *  - Los datos para transferir (CBU o alias, y titular) los carga y los cambia solo Administración, Gerencia o un
 *    Administrador, y cambiarlos pide una confirmación reforzada. El dato anterior queda en la ficha.
 *  - El cruce con órdenes de compra, egresos y pólizas agrega el código del proveedor (tercero_id): nunca toca el texto.
 */
import { IDS, NOMBRE, estacionesDe as estacionesDeTexto } from './estaciones.js';
import { patente as patenteOk } from './cierre.js';
import { FICHA_SERVIDOR } from './permisos.js';

export const MAESTROS = {
  clientes: { prefijo: 'CLI', uno: 'cliente', varios: 'clientes' },
  proveedores: { prefijo: 'PRV', uno: 'proveedor', varios: 'proveedores' },
};
export const esMaestro = (m) => Object.prototype.hasOwnProperty.call(MAESTROS, m);

export const IVA = {
  clientes: ['Responsable inscripto', 'Monotributo', 'Exento', 'Consumidor final'],
  proveedores: ['Responsable inscripto', 'Monotributo', 'Exento'],
};
/** Rubros que puede proveer un proveedor (los mismos que ya tenía la ficha, más Seguros). */
export const RUBROS = ['Combustibles', 'Lubricantes', 'Tienda', 'Mantenimiento', 'Servicios', 'Logística', 'Profesionales', 'Seguros', 'Otro'];
export const MEDIOS = ['Transferencia', 'Cheque', 'E-Cheq', 'Efectivo', 'Débito automático', 'Tarjeta'];
export const PLAZO_MAX = 365;
export const PATENTES_MAX = 60;

/** Campos de la ficha que escribe solo el servidor (identidad y datos de pago): la lista está en la tabla de permisos y las reglas de la base la repiten. */
export const CAMPOS_SERVIDOR = FICHA_SERVIDOR;
/** Perfiles que cargan y cambian los datos para transferir de un proveedor. */
export const PERFILES_BANCO = ['admin', 'gerencia', 'administracion'];
export const puedeBanco = (perfil) => PERFILES_BANCO.includes(perfil);

export const soloDig = (s) => String(s == null ? '' : s).replace(/\D/g, '');
const txt = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

/** CUIT o CUIL: 11 números, el último es el dígito verificador. */
export function cuitValido(s) {
  const d = soloDig(s);
  if (d.length !== 11) return false;
  const p = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = p.reduce((a, x, i) => a + x * Number(d[i]), 0);
  let v = 11 - (suma % 11); if (v === 11) v = 0; if (v === 10) v = 9;
  return v === Number(d[10]);
}
/** 30712345678 → 30-71234567-8 */
export const cuitFormato = (s) => { const d = soloDig(s); return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : String(s || '').trim(); };

const verificador = (digitos, pesos) => (10 - (digitos.split('').reduce((a, c, i) => a + Number(c) * pesos[i], 0) % 10)) % 10;
/** CBU (o CVU): 22 números en dos bloques, cada uno con su dígito verificador. */
export function cbuValido(s) {
  const d = soloDig(s);
  if (d.length !== 22 || /^0+$/.test(d)) return false;
  return verificador(d.slice(0, 7), [7, 1, 3, 9, 7, 1, 3]) === Number(d[7]) && verificador(d.slice(8, 21), [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]) === Number(d[21]);
}
/** Alias de CBU: 6 a 20 letras, números, puntos o guiones. */
export const aliasValido = (s) => /^[A-Za-z0-9.-]{6,20}$/.test(String(s || '').trim());
/** Cómo se muestra un CBU en un cuadro de confirmación: solo los últimos cuatro números. */
export const cbuCorto = (s) => { const d = soloDig(s); return d ? `… ${d.slice(-4)}` : ''; };

/* «S.A.», «S. R. L.», «S.A.S.», «S.H.» y «S.C.» valen lo mismo que escritos sin puntos */
export const sinPuntosSocietarios = (t) => t.replace(/\bS\.\s?(A\.\s?S|R\.\s?L|A|H|C)\.?(?=\s|$)/g, (m) => m.replace(/[.\s]/g, ''));
/** Razón social normalizada: sin tildes, mayúsculas, sin signos y con las palabras ordenadas. */
export const claveNombre = (s) => sinPuntosSocietarios(String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase())
  .replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');

/**
 * Estaciones en las que opera una ficha: la lista nueva o, en una ficha vieja, lo que decía su campo de estación.
 * «Grupo», vacío o un texto desconocido → las cuatro.
 */
export function estacionesDe(r) {
  if (r && Array.isArray(r.estaciones)) { const ids = IDS.filter((id) => r.estaciones.includes(id)); if (ids.length) return ids; }
  const x = estacionesDeTexto(r ? r.estacion : '');
  return x.ids.length ? IDS.filter((id) => x.ids.includes(id)) : [...IDS];
}
/** Texto de las estaciones de una ficha: «Shell», «Shell · YPF» o «Grupo» si son las cuatro. */
export const textoEstaciones = (ids) => (ids.length === IDS.length ? 'Grupo' : ids.map((id) => NOMBRE[id]).join(' · '));
/**
 * ¿La ficha se ve con las estaciones elegidas arriba? Sí cuando opera en alguna de ellas: un cliente de Shell e YPF
 * aparece con Shell elegida y también con YPF (no lleva importe, así que nada se cuenta dos veces).
 */
export function operaEn(r, seleccion) {
  const s = IDS.filter((id) => (Array.isArray(seleccion) ? seleccion : String(seleccion || '').split(',')).map((x) => String(x).trim().toLowerCase()).includes(id));
  if (!s.length || s.length === IDS.length) return true;
  return estacionesDe(r).some((id) => s.includes(id));
}
export const activo = (r) => !!r && (r.estado || 'Activo') !== 'Inactivo' && !/^anulad/i.test(String(r.estado || ''));
/** ¿La ficha tiene todo lo que hoy se pide? (las cargadas antes de la fase 4 pueden no tenerlo) */
export function completa(maestro, r) {
  if (!r) return false;
  if (!IVA[maestro].includes(r.condicion_iva)) return false;
  if (!cuitValido(r.cuit_n || r.cuit) && !(maestro === 'clientes' && r.condicion_iva === 'Consumidor final')) return false;
  if (!String(r.contacto || '').trim()) return false;
  if (!(Array.isArray(r.estaciones) && r.estaciones.length)) return false;
  if (maestro === 'proveedores' && !(Array.isArray(r.rubros) && r.rubros.length)) return false;
  if (maestro === 'clientes' && !['Sí', 'No'].includes(r.cta_cte)) return false;
  return true;
}

const lista = (v) => (Array.isArray(v) ? v : String(v == null ? '' : v).split(/[,;\n]+/)).map((x) => String(x).trim()).filter(Boolean);
const numero = (v) => { const n = typeof v === 'number' ? v : Number(String(v == null ? '' : v).trim().replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

/**
 * Revisa y ordena lo que llega del formulario. Devuelve { datos } con la ficha lista para guardar (sin los datos para
 * transferir, que van aparte) o { error } con el motivo, en palabras para la persona.
 */
export function normalizar(maestro, d) {
  if (!esMaestro(maestro)) return { error: 'Elegí si es un cliente o un proveedor.' };
  d = d || {};
  const cli = maestro === 'clientes';
  const mal = (error) => ({ error });
  const o = {};
  o.razon_social = txt(d.razon_social, 140);
  if (!o.razon_social) return mal('Falta la razón social.');
  o.condicion_iva = txt(d.condicion_iva, 40);
  if (!IVA[maestro].includes(o.condicion_iva)) return mal('Elegí la condición de IVA.');
  const c = soloDig(d.cuit);
  if (c || String(d.cuit || '').trim()) {
    if (!cuitValido(c)) return mal('El CUIT no es válido: son 11 números y el último es el dígito verificador. Revisalo contra la constancia.');
    o.cuit = cuitFormato(c); o.cuit_n = c;
  } else if (cli && o.condicion_iva === 'Consumidor final') { o.cuit = ''; o.cuit_n = ''; } else return mal(cli ? 'Falta el CUIT. Solo un consumidor final puede quedar sin CUIT.' : 'Falta el CUIT del proveedor.');
  const pedidas = lista(d.estaciones).map((x) => { const t = estacionesDeTexto(x); return t.tipo === 'estacion' ? t.ids[0] : String(x).toLowerCase(); });
  if (pedidas.some((x) => !IDS.includes(x))) return mal('Hay una estación que no existe.');
  o.estaciones = IDS.filter((id) => pedidas.includes(id));
  if (!o.estaciones.length) return mal(cli ? 'Marcá al menos una estación en la que opera.' : 'Marcá al menos una estación que abastece.');
  o.estacion = textoEstaciones(o.estaciones);
  o.contacto = txt(d.contacto, 120);
  if (!o.contacto) return mal('Falta el contacto (con quién se habla).');
  o.telefono = txt(d.telefono, 30); o.domicilio = txt(d.domicilio, 140); o.observaciones = txt(d.observaciones, 300); o.condiciones = txt(d.condiciones, 160);
  o.email = txt(d.email, 80);
  if (o.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email)) return mal('El correo no tiene forma de dirección de correo.');
  if (cli) {
    o.cta_cte = txt(d.cta_cte, 4);
    if (!['Sí', 'No'].includes(o.cta_cte)) return mal('Indicá si tiene cuenta corriente habilitada.');
    if (o.cta_cte === 'Sí') {
      const lim = numero(d.limite_credito), plazo = numero(d.plazo_pago);
      if (!(lim > 0)) return mal('Con cuenta corriente hace falta el límite de crédito (un importe mayor que cero).');
      if (!(Number.isInteger(plazo) && plazo >= 1 && plazo <= PLAZO_MAX)) return mal(`Con cuenta corriente hace falta el plazo de pago, en días (de 1 a ${PLAZO_MAX}).`);
      o.limite_credito = Math.round(lim * 100) / 100; o.plazo_pago = plazo;
    } else { o.limite_credito = 0; o.plazo_pago = 0; }
    const pat = lista(d.patentes);
    if (pat.length > PATENTES_MAX) return mal(`Son demasiadas patentes (hasta ${PATENTES_MAX}).`);
    const malas = pat.filter((p) => !patenteOk(p));
    if (malas.length) return mal(`Hay patentes que no tienen forma de dominio (AA 123 BB o AAA 123): ${malas.slice(0, 3).join(', ')}.`);
    o.patentes = [...new Set(pat.map((p) => patenteOk(p)))].sort();
  } else {
    const rub = lista(d.rubros);
    if (rub.some((x) => !RUBROS.includes(x))) return mal('Hay un rubro que no está en la lista.');
    o.rubros = RUBROS.filter((x) => rub.includes(x));
    if (!o.rubros.length) return mal('Marcá al menos un rubro que provee.');
    o.rubro = o.rubros.join(' · ');
    const vacio = d.plazo_pago == null || String(d.plazo_pago).trim() === '';
    const plazo = vacio ? 0 : numero(d.plazo_pago);
    if (!(Number.isInteger(plazo) && plazo >= 0 && plazo <= PLAZO_MAX)) return mal(`El plazo de pago va en días (de 0 a ${PLAZO_MAX}).`);
    o.plazo_pago = plazo;
    o.medio_pago = txt(d.medio_pago, 30);
    if (o.medio_pago && !MEDIOS.includes(o.medio_pago)) return mal('El medio de pago habitual no está en la lista.');
  }
  return { datos: o };
}

/** Datos para transferir que llegan del formulario: { cbu, alias, titular } ya revisados, o { error }. */
export function normalizarBanco(d) {
  d = d || {};
  const cbu = soloDig(d.cbu), alias = txt(d.alias, 20), titular = txt(d.titular, 140);
  if (String(d.cbu || '').trim() && !cbuValido(cbu)) return { error: 'El CBU no es válido: son 22 números con sus dígitos verificadores. Copialo de la constancia del banco.' };
  if (alias && !aliasValido(alias)) return { error: 'El alias no es válido: de 6 a 20 letras, números, puntos o guiones.' };
  if ((cbu || alias) && !titular) return { error: 'Falta el titular de la cuenta a la que se transfiere.' };
  if (titular && !cbu && !alias) return { error: 'Cargaste el titular pero falta el CBU o el alias.' };
  return { banco: { cbu, alias, titular } };
}
const B = (r) => ({ cbu: soloDig(r && r.cbu), alias: String((r && r.alias) || '').trim(), titular: String((r && r.titular) || '').trim() });
/** ¿Cambian los datos para transferir? (alias sin distinguir mayúsculas, como lo trata el banco) */
export function cambiaBanco(prev, nuevo) {
  const a = B(prev), b = B(nuevo);
  return a.cbu !== b.cbu || a.alias.toLowerCase() !== b.alias.toLowerCase() || a.titular !== b.titular;
}
export const tieneBanco = (r) => { const b = B(r); return !!(b.cbu || b.alias); };
/**
 * ¿Cambia a quién nombra la ficha (razón social o CUIT)? En una ficha de proveedor que ya tiene datos para transferir,
 * cambiarle el nombre o el CUIT es otra forma de apuntar ese CBU a otro proveedor: lo hacen los mismos perfiles que
 * cambian el CBU.
 */
export function cambiaIdentidad(prev, nueva) {
  if (!prev) return false;
  return claveNombre(prev.razon_social) !== claveNombre(nueva && nueva.razon_social) || soloDig(prev.cuit_n || prev.cuit) !== soloDig(nueva && (nueva.cuit_n || nueva.cuit));
}

/** Fichas con razón social parecida (misma razón social normalizada), para avisar antes de cargar una repetida. */
export function parecidos(fichas, razonSocial, salvo = '') {
  const k = claveNombre(razonSocial);
  return k ? (fichas || []).filter((r) => r.id !== salvo && claveNombre(r.razon_social) === k) : [];
}
/** Ficha que ya tiene ese CUIT (o null). */
export function conCuit(fichas, cuit, salvo = '') {
  const c = soloDig(cuit);
  return c.length === 11 ? ((fichas || []).find((r) => r.id !== salvo && soloDig(r.cuit_n || r.cuit) === c) || null) : null;
}

/* ---------- cruce de lo ya cargado contra el maestro de proveedores ---------- */
/** Colección → campo con el nombre escrito y campo con el CUIT escrito (si lo tiene). */
export const CRUCE = {
  ordenes_compra: { nombre: 'proveedor', cuit: 'cuit', que: 'Orden de compra' },
  egresos: { nombre: 'beneficiario', cuit: '', que: 'Egreso' },
  seguros: { nombre: 'compania', cuit: '', que: 'Póliza' },
};
/**
 * Cruza un registro contra el maestro.
 *  'vinculado'  ya tiene el código de un proveedor que existe
 *  'cuit'       el CUIT escrito coincide con el de un proveedor: se puede vincular sin mirar
 *  'nombre'     la razón social normalizada coincide: se propone, y una persona lo acepta
 *  'sin'        no cruza: queda con su texto y la marca «Proveedor sin vincular»
 *  'vacio'      no tiene nombre escrito: no hay nada que vincular
 */
export function cruzar(col, r, proveedores) {
  const c = CRUCE[col]; if (!c || !r) return { como: 'vacio', ficha: null };
  const lista2 = proveedores || [];
  if (r.tercero_id) { const f = lista2.find((p) => p.id === r.tercero_id); if (f) return { como: 'vinculado', ficha: f }; }
  const nombre = String(r[c.nombre] || '').trim();
  const cuit = c.cuit ? soloDig(r[c.cuit]) : '';
  if (cuit.length === 11) { const f = conCuit(lista2, cuit); if (f) return { como: 'cuit', ficha: f }; }
  if (!nombre) return { como: 'vacio', ficha: null };
  const k = claveNombre(nombre);
  const iguales = k ? lista2.filter((p) => claveNombre(p.razon_social) === k) : [];
  if (iguales.length === 1) return { como: 'nombre', ficha: iguales[0] };
  return { como: 'sin', ficha: null };
}
/** Lista de pendientes: lo que no está vinculado, con su propuesta. `datos` = { ordenes_compra: [...], egresos: [...], seguros: [...] } */
export function pendientes(datos, proveedores) {
  const out = [];
  Object.keys(CRUCE).forEach((col) => (datos[col] || []).forEach((r) => {
    if (/^anulad/i.test(String(r.estado || '')) || r.origen === 'Archivo') return;
    const x = cruzar(col, r, proveedores);
    if (x.como === 'vinculado' || x.como === 'vacio') return;
    out.push({ col, id: r.id, que: CRUCE[col].que, texto: String(r[CRUCE[col].nombre] || '').trim(), cuit: CRUCE[col].cuit ? String(r[CRUCE[col].cuit] || '').trim() : '', fecha: String(r.fecha || r.vigencia_desde || '').slice(0, 10), como: x.como, ficha: x.ficha });
  }));
  return out;
}

/* ---------- control de crédito y patentes de una venta a cuenta (avisan; no bloquean) ---------- */
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
/** Si lo que el cliente ya debe más esta venta supera su límite de crédito, devuelve los tres números; si no, null.
 *  Sin límite cargado (o en cero) no hay control: null. */
export function creditoSuperado(cliente, saldo, venta) {
  const limite = r2(cliente && cliente.limite_credito);
  if (!(limite > 0)) return null;
  const s = r2(saldo), v = r2(venta);
  return s + v > limite + 0.004 ? { saldo: s, venta: v, limite } : null;
}
/** ¿La patente está entre las autorizadas del cliente? Sin lista cargada, o sin patente en la venta, no hay nada que avisar: true. */
export function patenteAutorizada(cliente, pat) {
  const lista2 = cliente && Array.isArray(cliente.patentes) ? cliente.patentes : [];
  const p = patenteOk(pat) || String(pat || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!lista2.length || !p) return true;
  return lista2.includes(p);
}
