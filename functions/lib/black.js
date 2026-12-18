/**
 * Black Edition: cartera de cheques del espacio reservado (reingeniería, fase 6).
 *
 * Reglas puras, sin base de datos: las usan el servidor (functions/black.js), que es el único que escribe, y la
 * pantalla (src/shell/black.js), para avisar antes de mandar con las mismas cuentas.
 *
 *  - La DIFERENCIA se escribe a mano; nunca se calcula.
 *  - El importe aplicado no se escribe: siempre es importe menos diferencia.
 *  - Una diferencia distinta de cero no se guarda sin motivo; si es negativa (el cheque rindió más), el motivo es «Ajuste a favor».
 *  - Número + banco + librador no se repite.
 *  - Nada se borra: un cheque se anula con motivo y se puede reactivar.
 */
import { IDS, NOMBRE, r2 } from './estaciones.js';
import { cuitValido, soloDig, sinPuntosSocietarios } from './terceros.js';

export const COLECCION = 'black_cheques';
export const HISTORIAL = 'black_historial';
export const FORMATO_RESPALDO = 'salagroup-erp-black/1';
export const CARPETA_ADJUNTOS = 'reservado';
/** Adjuntos de un cheque: foto o PDF. Nada que el navegador pueda ejecutar (ni SVG ni HTML). */
export const TIPOS_ADJUNTO = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const TOPE_ADJUNTO_MB = 5;
export const TOPE_ADJUNTO = TOPE_ADJUNTO_MB * 1024 * 1024;

export const ESTADOS = ['En cartera', 'Entregado', 'Depositado', 'Negociado', 'Cobrado', 'Rechazado', 'Anulado'];
/** Estados que se eligen en la ventana de carga («Anulado» se pone solo al anular, con motivo). */
export const ESTADOS_CARGA = ESTADOS.filter((e) => e !== 'Anulado');
/** En estos estados la diferencia es obligatoria (puede ser cero). */
export const DIFERENCIA_OBLIGATORIA = ['Entregado', 'Negociado', 'Cobrado'];
/** En estos estados el cheque no tiene diferencia ni importe aplicado: la lista muestra una raya, no un cero. */
export const SIN_DIFERENCIA = ['En cartera', 'Rechazado'];
export const TIPOS = ['Físico', 'E-Cheq'];
export const OTRO = 'Otro';
/** Catálogo de bancos de la cartera (propio de Black Edition: no se comparte con GSala Finanzas). */
export const BANCOS = ['Banco Nación', 'Banco Provincia', 'Banco Galicia', 'Banco Santander', 'BBVA', 'Banco Macro', 'Banco Credicoop', 'Banco Ciudad', 'Banco Patagonia', 'Banco Supervielle', 'ICBC', 'HSBC', 'Banco de Santa Fe', 'Banco Comafi', 'Banco Hipotecario', 'Banco Itaú', 'Brubank', OTRO];
export const MOTIVOS = ['Descuento por cambio', 'Gastos o impuestos', 'Saldo a favor pendiente', 'Redondeo', 'Ajuste a favor', OTRO];
export const MOTIVO_A_FAVOR = 'Ajuste a favor';
/** Por encima de esta parte del importe, la confirmación pide tildar «Revisé la diferencia». */
export const UMBRAL_REVISION = 0.15;
export const TOPE = 1e11;
export const MOTIVO_MIN = 10;
export const SIN_ESTACION = 'Sin estación';

const N = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const txt = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const esFecha = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const dosDecimales = (v) => Math.abs(N(v) * 100 - Math.round(N(v) * 100)) < 1e-6;
const vacio = (v) => v == null || v === '';
const nf = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const plata = (v) => `${N(v) < 0 ? '− ' : ''}$ ${nf.format(Math.abs(N(v)))}`;
const ff = (iso) => (esFecha(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

export const anulado = (c) => !!c && c.estado === 'Anulado';
export const enCartera = (c) => !!c && c.estado === 'En cartera';
/** Nombre del banco tal como se muestra: el del catálogo o el escrito en «Otro». */
export const bancoDe = (c) => (c && c.banco === OTRO ? (c.banco_otro || OTRO) : String((c && c.banco) || ''));
export const estacionDe = (c) => (c && c.estacion && NOMBRE[c.estacion] ? NOMBRE[c.estacion] : SIN_ESTACION);
export const motivoDe = (c) => (c && c.motivo_diferencia === OTRO ? `Otro: ${c.motivo_otro || ''}`.trim() : String((c && c.motivo_diferencia) || ''));
export const tieneDiferencia = (c) => !!c && typeof c.diferencia === 'number' && !SIN_DIFERENCIA.includes(c.estado) && !anulado(c);
/** Importe aplicado: importe menos diferencia. No se guarda nada escrito a mano: siempre sale de esta cuenta. */
export const aplicadoDe = (importe, diferencia) => r2(N(importe) - N(diferencia));
/** Parte del importe que representa la diferencia (en valor absoluto), de 0 a 1. */
export const parteDe = (importe, diferencia) => (N(importe) > 0 ? Math.abs(N(diferencia)) / N(importe) : 0);
export const pideRevision = (importe, diferencia) => parteDe(importe, diferencia) > UMBRAL_REVISION + 1e-9;
export const porcentaje = (importe, diferencia) => `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 }).format(parteDe(importe, diferencia) * 100)} %`;

/** Un texto en mayúsculas y sin acentos. */
const mayus = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
/** Letras y números de un texto, todo junto (lo que queda cuando la otra forma lo deja vacío). */
const crudo = (s) => mayus(s).replace(/[^A-Z0-9]+/g, '');
const SOCIETARIAS = ['SA', 'SRL', 'SAS', 'SH', 'SC', 'SCA', 'SACI', 'SACIF'];
/**
 * Un nombre reducido a lo que lo distingue: sin mayúsculas, acentos, puntos, espacios, formas societarias ni orden.
 * «Y.P.F. S.A.» y «YPF» dan lo mismo; «Juan Pérez», «PEREZ JUAN» y «PerezJuan» también.
 */
const compacto = (s, relleno = SOCIETARIAS) => {
  const juntas = [];
  // las letras sueltas seguidas («Y P F») son una sigla: se juntan antes de ordenar
  for (const p of sinPuntosSocietarios(mayus(s)).replace(/[^A-Z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean)) { const u = juntas[juntas.length - 1]; if (p.length === 1 && u && u.sigla) u.t += p; else juntas.push({ t: p, sigla: p.length === 1 }); }
  // Lo que queda se compara letra por letra sin importar el orden: así da igual cómo se separen o se ordenen las palabras.
  return [...(juntas.map((x) => x.t).filter((p) => !relleno.includes(p)).join('') || crudo(s))].sort().join('');
};
const RELLENO_BANCO = ['BANCO', 'BCO', 'DE', 'DEL', 'LA', 'EL', 'ARGENTINA', 'ARGENTINO', ...SOCIETARIAS];
/**
 * Clave que no se repite: número (sin ceros a la izquierda) + banco + librador. Del banco no cuentan «Banco», «de», «la»
 * ni «Argentina» (el banco escrito en «Otro» choca con el mismo banco del catálogo); del librador no cuentan mayúsculas,
 * acentos, puntos, espacios ni formas societarias. Es un freno a la carga repetida, no una identificación del librador.
 */
export function claveCheque(c) {
  const numero = soloDig(c && c.numero).replace(/^0+(?=\d)/, '');
  const banco = compacto(bancoDe(c), RELLENO_BANCO);
  const librador = compacto(c && c.librador);
  return numero && banco && librador ? `${numero}|${banco}|${librador}` : '';
}

/**
 * Revisa y ordena los datos de un cheque que viene de la ventana de carga.
 *   d      lo que escribió la persona
 *   previo el cheque como está guardado (modificación) o null (alta)
 *   hoy    fecha de hoy en la Argentina (aaaa-mm-dd)
 * Devuelve { error } o { cheque, revisar } con solo los campos del cheque (sin sellos ni claves del servidor).
 */
export function normalizarCheque(d, { previo = null, hoy = '' } = {}) {
  d = d || {};
  const numero = soloDig(d.numero);
  if (!numero || numero.length > 12 || String(d.numero == null ? '' : d.numero).trim() !== numero) return { error: 'El número del cheque lleva de 1 a 12 dígitos, sin letras ni espacios.' };
  const banco = txt(d.banco, 40);
  if (!BANCOS.includes(banco)) return { error: 'Elegí el banco de la lista (o «Otro»).' };
  const bancoOtro = banco === OTRO ? txt(d.banco_otro, 60) : '';
  if (banco === OTRO && (bancoOtro.length < 2 || !crudo(bancoOtro))) return { error: 'Escribí el nombre del banco.' };
  const librador = txt(d.librador, 120);
  if (librador.length < 2 || !crudo(librador)) return { error: 'Falta el librador o emisor del cheque.' };
  const cuit = soloDig(d.cuit);
  if (!vacio(d.cuit) && !cuitValido(cuit)) return { error: 'El CUIT del librador no es válido: son 11 dígitos y el último es verificador. Si no lo tenés, dejalo vacío.' };
  const tipo = txt(d.tipo, 20);
  if (!TIPOS.includes(tipo)) return { error: 'Indicá si el cheque es físico o E-Cheq.' };
  if (!esFecha(d.emision)) return { error: 'Falta la fecha de emisión.' };
  if (hoy && d.emision > hoy) return { error: 'La fecha de emisión no puede ser posterior a hoy.' };
  if (!esFecha(d.vencimiento)) return { error: 'Falta la fecha de vencimiento o cobro.' };
  if (d.vencimiento < d.emision) return { error: 'El vencimiento no puede ser anterior a la emisión.' };
  // el importe es un número (o un número escrito con punto): nada de listas, verdaderos ni notación rara
  const imp = typeof d.importe === 'number' ? d.importe : (typeof d.importe === 'string' && /^\d{1,12}(\.\d+)?$/.test(d.importe.trim()) ? Number(d.importe.trim()) : NaN);
  if (vacio(d.importe) || !Number.isFinite(imp) || !(imp > 0)) return { error: 'El importe tiene que ser mayor que cero.' };
  if (!dosDecimales(imp)) return { error: 'El importe va con dos decimales como máximo.' };
  if (imp > TOPE) return { error: 'El importe es demasiado grande: revisalo.' };
  const importe = r2(imp);
  if (!(importe >= 0.01)) return { error: 'El importe tiene que ser mayor que cero.' };
  const estado = previo ? txt(d.estado, 20) : 'En cartera';
  if (!ESTADOS_CARGA.includes(estado)) return { error: 'Ese estado no existe. Para anular un cheque usá «Anular».' };
  if (previo && anulado(previo)) return { error: 'El cheque está anulado: primero hay que reactivarlo.' };
  const estacion = vacio(d.estacion) || d.estacion === SIN_ESTACION ? '' : String(d.estacion);
  if (estacion && !IDS.includes(estacion)) return { error: 'Esa estación no existe.' };
  const destino = txt(d.destino, 200);
  if (String(d.destino == null ? '' : d.destino).replace(/\s+/g, ' ').trim().length > 200) return { error: 'El destino admite hasta 200 caracteres.' };
  if (estado !== 'En cartera' && !destino) return { error: `Falta el DESTINO: es obligatorio cuando el cheque pasa a «${estado}».` };
  const observaciones = txt(d.observaciones, 500);

  let diferencia = null, motivo = '', motivoOtro = '', revisar = false;
  if (SIN_DIFERENCIA.includes(estado)) {
    if (!vacio(d.diferencia) && N(d.diferencia) !== 0) return { error: `Un cheque «${estado}» no lleva diferencia: dejala vacía.` };
  } else {
    if (vacio(d.diferencia)) {
      if (DIFERENCIA_OBLIGATORIA.includes(estado)) return { error: `Falta la DIFERENCIA: en «${estado}» es obligatoria. Si no hubo, escribí 0.` };
    } else {
      if (typeof d.diferencia !== 'number' && !/^-?\d+([.,]\d+)?$/.test(String(d.diferencia).trim())) return { error: 'La DIFERENCIA es un importe en pesos.' };
      const dif = typeof d.diferencia === 'number' ? d.diferencia : Number(String(d.diferencia).trim().replace(',', '.'));
      if (!Number.isFinite(dif)) return { error: 'La DIFERENCIA es un importe en pesos.' };
      if (!dosDecimales(dif)) return { error: 'La DIFERENCIA va con dos decimales como máximo.' };
      diferencia = r2(dif);
      if (diferencia > importe) return { error: 'La DIFERENCIA no puede ser mayor que el importe del cheque.' };
      if (diferencia < -importe) return { error: 'Una diferencia a favor no puede superar el importe del cheque: revisala.' };
      if (diferencia !== 0) {
        motivo = txt(d.motivo_diferencia, 40);
        if (!MOTIVOS.includes(motivo)) return { error: 'Una diferencia distinta de cero no se guarda sin motivo: elegilo de la lista.' };
        if (diferencia < 0 && motivo !== MOTIVO_A_FAVOR) return { error: `Una diferencia negativa quiere decir que el cheque rindió más: el motivo tiene que ser «${MOTIVO_A_FAVOR}».` };
        if (diferencia > 0 && motivo === MOTIVO_A_FAVOR) return { error: `«${MOTIVO_A_FAVOR}» es para una diferencia negativa (el cheque rindió más). Elegí otro motivo o escribí la diferencia en negativo.` };
        if (motivo === OTRO) { motivoOtro = txt(d.motivo_otro, 120); if (motivoOtro.length < 3) return { error: 'Escribí el motivo de la diferencia.' }; }
        revisar = pideRevision(importe, diferencia);
        if (revisar && d.reviso !== true) return { error: `La diferencia es el ${porcentaje(importe, diferencia)} del importe: tildá «Revisé la diferencia» para guardarla.`, revisar: true };
      }
    }
  }
  const cheque = {
    numero, banco, banco_otro: bancoOtro, librador, cuit: cuit || '', tipo, emision: d.emision, vencimiento: d.vencimiento, importe, estado, estacion, destino,
    diferencia, aplicado: diferencia == null ? null : aplicadoDe(importe, diferencia), motivo_diferencia: motivo, motivo_otro: motivoOtro, observaciones,
  };
  cheque.clave = claveCheque(cheque);
  if (!cheque.clave) return { error: 'El número, el banco y el librador tienen que tener letras o números.' };
  return { cheque, revisar };
}

/** Campos del cheque que se comparan para saber qué cambió (y para el historial). */
export const CAMPOS = [
  ['numero', 'Número'], ['banco', 'Banco'], ['librador', 'Librador'], ['cuit', 'CUIT'], ['tipo', 'Tipo'], ['emision', 'Emisión'], ['vencimiento', 'Vencimiento'],
  ['importe', 'Importe'], ['estado', 'Estado'], ['estacion', 'Estación'], ['destino', 'Destino'], ['aplicado', 'Importe aplicado'], ['diferencia', 'DIFERENCIA'],
  ['motivo_diferencia', 'Motivo de la diferencia'], ['observaciones', 'Observaciones'], ['adjunto', 'Adjunto'],
];
const PLATAS = ['importe', 'aplicado', 'diferencia'];
const FECHAS = ['emision', 'vencimiento'];
/** Valor de un campo escrito para una persona («(vacío)» si no hay). */
export function verCampo(c, campo) {
  if (!c) return '(vacío)';
  if (campo === 'banco') return bancoDe(c) || '(vacío)';
  if (campo === 'estacion') return estacionDe(c);
  if (campo === 'motivo_diferencia') return motivoDe(c) || '(vacío)';
  if (campo === 'adjunto') return c.adjunto && c.adjunto.nombre ? c.adjunto.nombre : '(vacío)';
  if (campo === 'aplicado' || campo === 'diferencia') return tieneDiferencia(c) ? plata(c[campo]) : '(vacío)';
  const v = c[campo];
  if (vacio(v)) return '(vacío)';
  if (PLATAS.includes(campo)) return plata(v);
  if (FECHAS.includes(campo)) return ff(v);
  return String(v);
}
/** Lista de cambios entre dos versiones de un cheque: [{ campo, nombre, antes, despues }]. */
export function cambios(antes, despues) {
  return CAMPOS.map(([campo, nombre]) => ({ campo, nombre, antes: verCampo(antes, campo), despues: verCampo(despues, campo) })).filter((x) => x.antes !== x.despues);
}
export const titulo = (c) => `Cheque ${(c && c.numero) || ''} · ${bancoDe(c)}`.trim();
/** Renglón que identifica un cheque en las confirmaciones y en el historial. */
export const resumenCheque = (c) => `${titulo(c)} · Librador: ${(c && c.librador) || ''} · ${plata(c && c.importe)} · Vence ${ff(c && c.vencimiento)} · Estación: ${estacionDe(c)}`;

/** Mes (aaaa-mm) al que pertenece un cheque para los totales del período: el de su vencimiento o cobro. */
export const mesDe = (c) => String((c && c.vencimiento) || '').slice(0, 7);
/**
 * Totales de una lista de cheques: los anulados no suman. `cartera` es lo que sigue «En cartera».
 * `diferencia` y `aplicado` suman solo los cheques que tienen diferencia escrita.
 */
export function totales(lista) {
  const t = { cheques: 0, importe: 0, aplicado: 0, diferencia: 0, cartera: 0, en_cartera: 0, anulados: 0 };
  (lista || []).forEach((c) => {
    if (anulado(c)) { t.anulados += 1; return; }
    t.cheques += 1; t.importe += N(c.importe);
    if (enCartera(c)) { t.cartera += N(c.importe); t.en_cartera += 1; }
    if (tieneDiferencia(c)) { t.aplicado += aplicadoDe(c.importe, c.diferencia); t.diferencia += N(c.diferencia); }
  });
  ['importe', 'aplicado', 'diferencia', 'cartera'].forEach((k) => { t[k] = r2(t[k]); });
  return t;
}
/** Revisa que un cheque guardado cumpla la cuenta del importe aplicado (para el respaldo y las pruebas). */
export const cuentaOk = (c) => (tieneDiferencia(c) ? c.aplicado === aplicadoDe(c.importe, c.diferencia) : anulado(c) || c.aplicado == null);
