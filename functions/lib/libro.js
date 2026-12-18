/**
 * Libro de comprobantes, gastos, compras, pagos y cobros (reingeniería, fase 5).
 *
 * Es cálculo puro: no lee ni escribe nada. Lo usan el servidor (functions/libro.js), la pantalla (src/shell/gastos.js,
 * compras.js y facturacion.js) y las pruebas, así las tres partes hacen las mismas cuentas.
 *
 * Reglas (docs/modificaciones.md, «Fase 5»):
 *  - Un gasto se cuenta una sola vez, en la fecha de su comprobante. Pagar no crea otro gasto: cambia su estado.
 *  - Cada gasto lleva rubro (lista cerrada de trece), estación o reparto y origen. Las catorce categorías anteriores se
 *    convierten con CONVERSION; «Gastos bancarios» y «Deudas y préstamos» quedan como «Financiero (histórico)», fuera
 *    de los totales nuevos.
 *  - Los comprobantes A (en blanco) llevan clase, letra fiscal, punto de venta, número y desglose; la clave
 *    emisor + clase + letra + punto de venta + número no se repite. Lo B (en negro) va en una colección aparte.
 *  - El saldo de un comprobante es total − notas de crédito − pagos (o cobros). Lo que debe un proveedor o un cliente
 *    sale siempre de `cuentaCorriente`, que es la única cuenta que muestran la ficha, Pendientes de pago y Pendientes de cobro.
 */
import { r2, IDS, NOMBRE, SOCIEDAD, alcanceDe, tieneReparto, validarImputacion, repartirPorPesos, repartirPorPorcentaje, leyenda, estacionesDe } from './estaciones.js';
import { soloDig, claveNombre } from './terceros.js';

export const N = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
export { r2 };
export const esFecha = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
export const anulado = (r) => /^anulad/i.test(String((r && r.estado) || ''));
export const vale = (r) => !!r && !anulado(r);
const txt = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
export const TOPE = 1e11;
export const MOTIVO_MIN = 10;
const dias = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

/* ---------- rubros, orígenes y medios ---------- */
export const RUBROS = ['Combustibles líquidos', 'GNC', 'Tienda', 'Lubricantes e insumos', 'Seguros', 'Planes de pago', 'Haberes', 'Mantenimiento', 'Impuestos y tasas', 'Servicios', 'Honorarios', 'Alquileres', 'Otros gastos'];
export const FINANCIERO = 'Financiero (histórico)';
/** Rubros que nacen en otro lugar y no se cargan a mano en Gastos: las compras con orden obligatoria y las cuotas de planes. */
export const RUBROS_CON_ORDEN = ['Combustibles líquidos', 'GNC', 'Tienda'];
// Seguros (fase 7): las cuotas nacen de la póliza, en Administración › Seguros; no se tipean en Gastos.
export const RUBROS_SIN_CARGA = [...RUBROS_CON_ORDEN, 'Planes de pago', 'Seguros'];
export const RUBROS_MANUALES = RUBROS.filter((r) => !RUBROS_SIN_CARGA.includes(r));
/** Rubros que no piden proveedor del maestro. */
export const RUBROS_SIN_PROVEEDOR = ['Haberes', 'Impuestos y tasas'];
export const ORIGENES = ['Compra', 'Póliza', 'Plan de pago', 'Haberes', 'Orden de trabajo', 'Vehículo', 'Caja de la estación', 'Carga manual']; // «Vehículo» (fase 7): VTV y trámites con costo, desde la ficha
export const MEDIOS_GASTO = ['Transferencia', 'Cheque', 'Efectivo', 'Débito automático', 'Tarjeta'];
export const MEDIOS_PAGO = ['Transferencia', 'Cheque', 'E-Cheq', 'Efectivo', 'Débito automático', 'Tarjeta'];
export const MEDIOS_CON_REFERENCIA = ['Transferencia', 'Cheque', 'E-Cheq'];

/** Tabla de conversión de las catorce categorías anteriores de Egresos (y las nueve de Facturación) a los trece rubros. */
export const CONVERSION = {
  Compras: 'Otros gastos', 'Gastos operativos': 'Otros gastos', 'Gastos administrativos': 'Otros gastos', Servicios: 'Servicios', Impuestos: 'Impuestos y tasas',
  'Sueldos y cargas sociales': 'Haberes', Honorarios: 'Honorarios', Mantenimiento: 'Mantenimiento', Proveedores: 'Otros gastos', Seguros: 'Seguros', Alquileres: 'Alquileres',
  'Gastos bancarios': FINANCIERO, 'Deudas y préstamos': FINANCIERO, 'Otros conceptos': 'Otros gastos', Ventas: 'Otros gastos',
};
/** Categoría de la orden de compra → rubro del gasto (con las categorías anteriores a la fase 5). */
export const CATEGORIAS_OC = ['Combustibles líquidos', 'GNC', 'Tienda', 'Lubricantes e insumos', 'Mantenimiento', 'Servicios', 'Otro'];
export const RUBRO_OC = {
  'Combustibles líquidos': 'Combustibles líquidos', GNC: 'GNC', Tienda: 'Tienda', 'Lubricantes e insumos': 'Lubricantes e insumos', Mantenimiento: 'Mantenimiento', Servicios: 'Servicios', Otro: 'Otros gastos',
  Combustible: 'Combustibles líquidos', Lubricantes: 'Lubricantes e insumos', Insumos: 'Lubricantes e insumos',
};
/** Rubro de cada renglón de las planillas de gastos fijos. Lo que no figura va a «Otros gastos». */
export const RUBRO_PLANILLA = {
  energia: 'Servicios', servicios: 'Servicios', honorarios: 'Honorarios', cargas_sociales: 'Haberes', iibb_pagado: 'Impuestos y tasas', iva: 'Impuestos y tasas',
  ganancias_anticipo: 'Impuestos y tasas', tarjeta: FINANCIERO, prestamos: FINANCIERO, planes_fiscales: 'Planes de pago', costo_gnc: 'GNC', alquiler: 'Alquileres', seguros: 'Seguros',
};
export const rubroPlanilla = (categoria) => RUBRO_PLANILLA[categoria] || 'Otros gastos';
/**
 * Rubro de un gasto: el que tiene guardado o, en lo cargado antes de la fase 5, el que sale de la tabla de conversión.
 * Una categoría genérica («Compras», «Proveedores») toma el rubro de su orden de compra si el gasto está vinculado a una.
 */
export function rubroDe(r, orden) {
  if (r && RUBROS.includes(r.rubro)) return r.rubro;
  if (r && r.rubro === FINANCIERO) return FINANCIERO;
  const cat = String((r && r.categoria) || '');
  if (orden && ['Compras', 'Proveedores', ''].includes(cat) && RUBRO_OC[orden.categoria]) return RUBRO_OC[orden.categoria];
  return CONVERSION[cat] || 'Otros gastos';
}
export const origenDe = (r) => (r && ORIGENES.includes(r.origen) ? r.origen : 'Carga manual');
export const esFinanciero = (rubro) => rubro === FINANCIERO;

/* ---------- sociedades ---------- */
export const SOCIEDADES = [...new Set(IDS.map((id) => SOCIEDAD[id]))];
const COD_SOC = { 'DSB Asociados SRL': 'DSB', 'Combustibles Magdalena SRL': 'CMG', 'Alvemem SRL': 'ALV' };
export const SOCIEDAD_CORTA = { 'DSB Asociados SRL': 'DSB Asociados', 'Combustibles Magdalena SRL': 'Combustibles Magdalena', 'Alvemem SRL': 'Alvemem' };
/** Sociedad a la que pertenecen las estaciones de un registro ('' si no tiene estación o si alcanza a más de una sociedad). */
export function sociedadDe(r) {
  const s = [...new Set(alcanceDe(r).ids.map((id) => SOCIEDAD[id]))];
  return s.length === 1 ? s[0] : '';
}

/* ---------- comprobantes A: clase, letra, número y clave única ---------- */
export const CLASES = ['Factura', 'Nota de crédito', 'Nota de débito', 'Recibo', 'Tique'];
const COD_CLASE = { Factura: 'FC', 'Nota de crédito': 'NC', 'Nota de débito': 'ND', Recibo: 'RC', Tique: 'TQ' };
export const LETRAS_RECIBIDAS = ['A', 'B', 'C', 'M'];
export const LETRAS_EMITIDAS = ['A', 'B'];
export const CONCEPTOS_EMITIDOS = ['Combustibles', 'GNC', 'Tienda', 'Servicios', 'Otro'];
export const esNota = (c) => !!c && (c.clase === 'Nota de crédito' || c.clase === 'Nota de débito' || /^nota de (cr|d)[eé]/i.test(String(c.comprobante || '')));
export const esCredito = (c) => !!c && (c.clase === 'Nota de crédito' || /^nota de cr[eé]/i.test(String(c.comprobante || '')));
export const esDebito = (c) => !!c && (c.clase === 'Nota de débito' || /^nota de d[eé]/i.test(String(c.comprobante || '')));
/** Punto de venta (5 dígitos) y número (8 dígitos), completados con ceros. '' si no es un número válido. */
export const pv5 = (s) => { const d = soloDig(s); return d.length >= 1 && d.length <= 5 && Number(d) > 0 ? d.padStart(5, '0') : ''; };
export const nro8 = (s) => { const d = soloDig(s); return d.length >= 1 && d.length <= 8 && Number(d) > 0 ? d.padStart(8, '0') : ''; };
/** «0003-00001234» escrito de corrido → { pv, nro } (para lo que lee la IA o se pega entero). */
export function partirNumero(s) {
  const m = /^\D*(\d{1,5})\s*[-–]\s*(\d{1,8})\D*$/.exec(String(s || ''));
  return m ? { pv: pv5(m[1]), nro: nro8(m[2]) } : { pv: '', nro: '' };
}
export const numeroTexto = (c) => (c && c.pv && c.nro ? `${c.pv}-${c.nro}` : String((c && c.numero) || ''));
export const comprobanteTexto = (c) => (c && c.clase ? `${c.clase}${c.letra ? ` ${c.letra}` : ''}` : String((c && c.comprobante) || 'Comprobante'));
export const tituloComprobante = (c) => `${comprobanteTexto(c)} ${numeroTexto(c)}`.trim();
/**
 * Clave única de un comprobante A. Recibido: CUIT del emisor + clase + letra + punto de venta + número.
 * Emitido: sociedad emisora + clase + letra + punto de venta + número. '' si falta algún dato.
 */
export function claveComprobante(c) {
  const cod = COD_CLASE[c && c.clase], pv = pv5(c && c.pv), nro = nro8(c && c.nro), letra = String((c && c.letra) || '').toUpperCase();
  if (!cod || !pv || !nro || !/^[ABCM]$/.test(letra)) return '';
  if (c.tipo === 'Emitida') { const s = COD_SOC[c.sociedad]; return s ? `E-${s}-${cod}${letra}-${pv}-${nro}` : ''; }
  const cuit = soloDig(c.cuit);
  return cuit.length === 11 ? `R-${cuit}-${cod}${letra}-${pv}-${nro}` : '';
}

/* ---------- desglose de importes ---------- */
export const CAMPOS_DESGLOSE = ['neto', 'iva', 'neto_21', 'iva_21', 'neto_105', 'iva_105', 'neto_27', 'iva_27', 'perc_iibb', 'perc_iva', 'otros_imp', 'imp_internos', 'no_gravado', 'exento', 'impuestos', 'total'];
export const TOLERANCIA_DESGLOSE = 1;
/**
 * Revisa y ordena el desglose de un comprobante A: neto gravado + IVA + percepciones y otros tributos + no gravado + exento = total,
 * con tolerancia de un peso. Devuelve { datos } o { error }.
 * `soloTotal`: el comprobante admite cargarse solo con el total (letra B o C, que no discriminan IVA).
 */
export function normalizarDesglose(d, { soloTotal = false } = {}) {
  const o = {};
  for (const k of CAMPOS_DESGLOSE) {
    const v = d == null ? undefined : d[k];
    if (v === undefined || v === null || v === '') continue;
    if (typeof v !== 'number' && typeof v !== 'string') return { error: 'Los importes tienen que ser números.' };
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > TOPE) return { error: 'Los importes tienen que ser números, sin signo.' };
    if (n) o[k] = r2(n);
  }
  const total = N(o.total);
  if (!(total > 0)) return { error: 'El total del comprobante tiene que ser mayor que cero.' };
  const netoAli = r2(N(o.neto_21) + N(o.neto_105) + N(o.neto_27)), ivaAli = r2(N(o.iva_21) + N(o.iva_105) + N(o.iva_27));
  if (!('neto' in o) && netoAli) o.neto = netoAli;
  if (!('iva' in o) && ivaAli) o.iva = ivaAli;
  const impuestos = r2(N(o.iva) + N(o.perc_iibb) + N(o.perc_iva) + N(o.otros_imp) + N(o.imp_internos));
  const sinDetalle = !N(o.neto) && !impuestos && !N(o.no_gravado) && !N(o.exento);
  if (sinDetalle) {
    if (!soloTotal) return { error: 'Falta el desglose: neto gravado, IVA, percepciones y no gravado tienen que sumar el total.' };
    return { datos: { total } };
  }
  const suma = r2(N(o.neto) + impuestos + N(o.no_gravado) + N(o.exento));
  if (Math.abs(suma - total) > TOLERANCIA_DESGLOSE + 0.004) return { error: `El desglose suma ${plata(suma)} y el total es ${plata(total)}: tienen que coincidir (se admite hasta un peso de diferencia).` };
  if (impuestos) o.impuestos = impuestos; else delete o.impuestos;
  return { datos: o };
}
export const plata = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  const [e, dd] = Math.abs(n).toFixed(2).split('.');
  return `${n < 0 ? '−' : ''}$ ${e.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dd}`;
};

/* ---------- estación o reparto de lo que llega de un formulario ---------- */
const NOMBRES_EST = IDS.map((id) => NOMBRE[id]);
/**
 * Estación de un registro nuevo: una de las cuatro, o un reparto entre dos o más que suma el total.
 * Devuelve { estacion, imputacion?, imputacion_modo? } o { error }.
 */
export function normalizarEstacion(d, total) {
  const imp = d && d.imputacion;
  if (imp && typeof imp === 'object' && !Array.isArray(imp) && Object.keys(imp).length) {
    const limpio = {};
    for (const [k, v] of Object.entries(imp)) { if (!IDS.includes(k) || !v || typeof v !== 'object') return { error: 'El reparto nombra una estación que no existe.' }; limpio[k] = { p: r2(v.p), m: r2(v.m) }; }
    const mal = validarImputacion(limpio, total);
    if (mal) return { error: mal };
    const ordenado = Object.fromEntries(IDS.filter((id) => limpio[id]).map((id) => [id, limpio[id]]));
    return { estacion: leyenda(ordenado), imputacion: ordenado, imputacion_modo: ['iguales', 'litros', 'manual', 'recepciones'].includes(d.imputacion_modo) ? d.imputacion_modo : 'manual' };
  }
  const e = String((d && d.estacion) || '');
  if (!NOMBRES_EST.includes(e)) return { error: 'Elegí la estación (o «Varias estaciones…» para repartir el importe).' };
  return { estacion: e };
}
/** El mismo reparto para otro importe (lo usa el gasto que respalda parte de un comprobante, o una nota que lo ajusta). */
export function repartoPara(r, importe) {
  if (!tieneReparto(r)) return { estacion: (r && r.estacion) || '' };
  const pcts = Object.fromEntries(Object.entries(r.imputacion).filter(([id]) => IDS.includes(id)).map(([id, x]) => [id, x && x.p]));
  const imp = repartirPorPorcentaje(pcts, importe);
  return imp ? { estacion: leyenda(imp), imputacion: imp, imputacion_modo: r.imputacion_modo || 'manual' } : { estacion: r.estacion || '' };
}

/* ---------- saldos y estados de un comprobante ---------- */
/** Comprobante cargado antes de la fase 5 (sin clave): se respeta el estado que tenía. */
export const esAnterior = (c) => !!c && !c.clave;
export const pagadoDe = (c) => (c && 'pagado' in c ? N(c.pagado) : /^(pagad|cobrad)/i.test(String((c && c.estado) || '')) ? N(c && c.total) : 0);
export const acreditadoDe = (c) => N(c && c.acreditado);
/** Lo que falta pagar o cobrar de un comprobante. Una nota de crédito no tiene saldo propio: se aplica a su comprobante. */
export function saldoDe(c) {
  if (!vale(c) || esCredito(c)) return 0;
  return Math.max(0, r2(N(c.total) - acreditadoDe(c) - pagadoDe(c)));
}
/** Estado de un comprobante según sus pagos (recibido) o cobros (emitido) y sus notas de crédito. */
export function estadoComprobante(c) {
  if (anulado(c)) return c.estado;
  if (esCredito(c)) return 'Aplicada';
  const total = N(c.total), pagado = pagadoDe(c), acred = acreditadoDe(c);
  const emitida = c.tipo === 'Emitida';
  if (acred > 0 && acred + 0.005 >= total && pagado < 0.005) return 'Anulada';
  if (r2(total - acred - pagado) <= 0.005) return emitida ? 'Cobrada' : 'Pagada';
  if (pagado > 0.005) return emitida ? 'Cobrada en parte' : 'Pagada en parte';
  return 'Pendiente';
}
/** Estado del gasto que respalda un comprobante. */
export const estadoGastoDe = (estadoComp) => (/^anulad/i.test(estadoComp) ? 'Anulado' : /en parte$/.test(estadoComp) ? 'Pagado en parte' : /^(pagad|cobrad)/i.test(estadoComp) ? 'Pagado' : 'Pendiente');
/** Lo pagado de un gasto sin comprobante (se paga en el mismo gasto). */
export const pagadoGasto = (g) => (Array.isArray(g && g.pagos) ? r2(g.pagos.reduce((s, p) => s + N(p && p.importe), 0)) : /^pagad/i.test(String((g && g.estado) || '')) && !/parte/.test(g.estado) ? N(g.importe) : 0);
export function estadoGasto(g) {
  if (anulado(g)) return g.estado;
  const pag = pagadoGasto(g), imp = N(g.importe);
  return imp > 0 && pag + 0.005 >= imp ? 'Pagado' : pag > 0.005 ? 'Pagado en parte' : 'Pendiente';
}
export const ESTADOS_GASTO = ['Pendiente', 'Pagado en parte', 'Pagado', 'Anulado'];
/** Estado de un gasto como se muestra: lo anterior a la fase 5 conserva «Programado» y «Pendiente de gestión» como pendientes. */
export const estadoGastoVisto = (g) => (anulado(g) ? 'Anulado' : ESTADOS_GASTO.includes(g && g.estado) ? g.estado : /^pagad/i.test(String((g && g.estado) || '')) ? 'Pagado' : 'Pendiente');

/* ---------- gasto: lo que llega del formulario ---------- */
/**
 * Datos propios de un gasto cargado a mano (sin lo del comprobante ni la estación). Devuelve { datos } o { error }.
 * `origen` distinto de «Carga manual» lo pone solo el servidor (la compra con su recepción).
 */
export function normalizarGasto(d, { hoy = '', origen = 'Carga manual' } = {}) {
  const fecha = String((d && d.fecha) || '');
  if (!esFecha(fecha)) return { error: 'Falta la fecha del gasto (la del comprobante).' };
  if (hoy && fecha > hoy) return { error: 'La fecha del gasto no puede ser futura.' };
  if (fecha < '2015-01-01') return { error: 'La fecha del gasto es demasiado antigua.' };
  const rubro = String((d && d.rubro) || '');
  if (!RUBROS.includes(rubro)) return { error: 'Elegí el rubro del gasto.' };
  if (origen === 'Carga manual' && RUBROS_CON_ORDEN.includes(rubro)) return { error: `Las compras de ${rubro.toLowerCase()} se cargan en Compras y Pagos, con su orden y su recepción: así el gasto nace del comprobante y no se tipea dos veces.` };
  if (origen === 'Carga manual' && rubro === 'Seguros') return { error: 'Las cuotas de un seguro nacen de la póliza: se cargan en Administración › Seguros, y desde ahí aparecen solas en Gastos para pagarlas.' };
  if (origen === 'Carga manual' && rubro === 'Planes de pago') return { error: 'Las cuotas de un plan se pagan en Gastos › Planes de pago: cada cuota ya figura en el libro.' };
  const concepto = txt(d.concepto, 160);
  if (concepto.length < 3) return { error: 'Falta el concepto del gasto.' };
  const importe = r2(d.importe);
  if (typeof d.importe !== 'number' && typeof d.importe !== 'string') return { error: 'El importe tiene que ser un número.' };
  if (!(importe > 0) || importe > TOPE) return { error: 'El importe del gasto tiene que ser mayor que cero.' };
  const vence = String(d.vence || '');
  if (vence && !esFecha(vence)) return { error: 'El vencimiento no es una fecha válida.' };
  const observaciones = txt(d.observaciones, 300);
  if (rubro === 'Otros gastos' && observaciones.length < MOTIVO_MIN) return { error: '«Otros gastos» pide el detalle en Observaciones (al menos 10 letras): qué es y por qué no entra en otro rubro.' };
  return { datos: { fecha, rubro, concepto, importe, ...(vence ? { vence } : {}), ...(observaciones ? { observaciones } : {}) } };
}
/** Datos del pago que acompaña a un gasto o a un comprobante que ya está pago. Devuelve { datos } o { error }. */
export function normalizarPago(d, { hoy = '', medios = MEDIOS_PAGO } = {}) {
  const fecha = String((d && d.fecha) || '');
  if (!esFecha(fecha)) return { error: 'Falta la fecha del pago.' };
  if (hoy && fecha > hoy) return { error: 'La fecha del pago no puede ser futura.' };
  const medio = String(d.medio || '');
  if (!medios.includes(medio)) return { error: 'Elegí el medio de pago.' };
  const referencia = txt(d.referencia, 60);
  if (MEDIOS_CON_REFERENCIA.includes(medio) && !referencia) return { error: `Con ${medio.toLowerCase()} hace falta la referencia: el número de la transferencia o del cheque.` };
  return { datos: { fecha, medio, ...(referencia ? { referencia } : {}) } };
}

/* ---------- comprobante A: lo que llega del formulario ---------- */
/**
 * @param d     datos escritos
 * @param tipo  'Recibida' | 'Emitida'
 * Devuelve { datos, clave } o { error }. No mira la base: el CUIT del emisor y la razón social los completa quien llama.
 */
export function normalizarComprobante(d, tipo, { hoy = '' } = {}) {
  const clase = String((d && d.clase) || '');
  const clasesOk = tipo === 'Emitida' ? ['Factura', 'Nota de crédito', 'Nota de débito'] : CLASES;
  if (!clasesOk.includes(clase)) return { error: 'Elegí el tipo de comprobante.' };
  const letra = String(d.letra || '').toUpperCase();
  if (!(tipo === 'Emitida' ? LETRAS_EMITIDAS : LETRAS_RECIBIDAS).includes(letra)) return { error: 'Elegí la letra del comprobante.' };
  const pv = pv5(d.pv), nro = nro8(d.nro);
  if (!pv) return { error: 'Falta el punto de venta (hasta 5 números).' };
  if (!nro) return { error: 'Falta el número del comprobante (hasta 8 números).' };
  const fecha = String(d.fecha || '');
  if (!esFecha(fecha)) return { error: 'Falta la fecha del comprobante.' };
  if (hoy && fecha > hoy) return { error: 'La fecha del comprobante no puede ser posterior a hoy.' };
  if (fecha < '2015-01-01') return { error: 'La fecha del comprobante es demasiado antigua.' };
  const vence = String(d.vence || '');
  if (vence && !esFecha(vence)) return { error: 'El vencimiento no es una fecha válida.' };
  if (vence && vence < fecha) return { error: 'El vencimiento no puede ser anterior a la fecha del comprobante.' };
  const des = normalizarDesglose(d, { soloTotal: letra === 'B' || letra === 'C' });
  if (des.error) return { error: des.error };
  const sociedad = String(d.sociedad || '');
  if (sociedad && !SOCIEDADES.includes(sociedad)) return { error: 'La sociedad no es una de las tres del grupo.' };
  const observaciones = txt(d.observaciones, 300);
  return { datos: { tipo, clase, letra, pv, nro, numero: `${pv}-${nro}`, comprobante: `${clase} ${letra}`, fecha, ...(vence ? { vence } : {}), ...des.datos, ...(sociedad ? { sociedad } : {}), ...(observaciones ? { observaciones } : {}) } };
}
/** Letra que corresponde según la condición de IVA del cliente (para proponerla y para avisar si no coincide). */
export const letraPara = (condicionIva) => (/responsable inscripto/i.test(String(condicionIva || '')) ? 'A' : 'B');

/* ---------- lo B (en negro) ---------- */
export function normalizarGastoB(d, { hoy = '' } = {}) {
  const fecha = String((d && d.fecha) || '');
  if (!esFecha(fecha)) return { error: 'Falta la fecha.' };
  if (hoy && fecha > hoy) return { error: 'La fecha no puede ser futura.' };
  if (fecha < '2015-01-01') return { error: 'La fecha es demasiado antigua.' };
  const persona = txt(d.persona, 120);
  if (persona.length < 2) return { error: 'Falta a quién se le pagó.' };
  const concepto = txt(d.concepto, 160);
  if (concepto.length < 3) return { error: 'Falta el concepto.' };
  const rubro = String(d.rubro || '');
  if (!RUBROS.includes(rubro)) return { error: 'Elegí el rubro.' };
  if (typeof d.total !== 'number' && typeof d.total !== 'string') return { error: 'El total tiene que ser un número.' };
  const total = r2(d.total);
  if (!(total > 0) || total > TOPE) return { error: 'El total tiene que ser mayor que cero.' };
  const observaciones = txt(d.observaciones, 300);
  return { datos: { fecha, persona, concepto, rubro, total, ...(observaciones ? { observaciones } : {}) } };
}
/** Otro registro B con la misma fecha, persona e importe (para avisar antes de guardar: no bloquea). */
export const repetidoB = (lista, d, salvo = '') => (lista || []).find((x) => vale(x) && x.id !== salvo && x.fecha === d.fecha && claveNombre(x.persona) === claveNombre(d.persona) && Math.abs(N(x.total) - N(d.total)) < 0.005) || null;

/* ---------- planes de pago: quién puede ser acreedor ---------- */
export const FISCO = ['ARCA', 'ARBA', 'Municipio'];
export const MENSAJE_BANCO = 'Las deudas con bancos se cargan en GSala Finanzas';
// solo palabras que no se confunden con un comercio: «Galicia», «Patagonia», «Macro», «Columbia», «Piano» o «Bica» son bancos cuando dicen «Banco» adelante
const PALABRAS_BANCO = /\b(BANCO|BCO|BANK|BBVA|SANTANDER|ICBC|HSBC|SUPERVIELLE|CREDICOOP|COMAFI|ITAU|BRUBANK|BAPRO|BNA|HIPOTECARIO|FINANCIERA|LEASING|PRESTAMO|PRESTAMOS|MERCADO ?PAGO)\b/;
/** ¿El nombre es de un banco o de una financiera? */
export const esBanco = (nombre) => PALABRAS_BANCO.test(String(nombre || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase());
/** Plan cargado antes de la fase 5 con un banco como acreedor: queda en el histórico y se lista para revisar contra GSala. */
export const planBancario = (p) => !!p && (!!String(p.banco || '').trim() || esBanco(p.acreedor) || /pr[eé]stamo|cr[eé]dito bancario/i.test(String(p.tipo || '')));
/**
 * Acreedor de un plan nuevo: el fisco (ARCA, ARBA o un municipio) o un proveedor del maestro. Un banco se rechaza.
 * @param d { acreedor_tipo: 'Fisco' | 'Proveedor', organismo, municipio, tercero_id }
 * @param proveedor ficha del proveedor elegido (o null)
 */
export function normalizarAcreedor(d, proveedor) {
  const tipo = String((d && d.acreedor_tipo) || '');
  if (tipo === 'Fisco') {
    const org = String(d.organismo || '');
    if (!FISCO.includes(org)) return { error: 'Elegí el organismo: ARCA, ARBA o un municipio.' };
    const muni = txt(d.municipio, 60);
    if (org === 'Municipio' && muni.length < 3) return { error: 'Falta el nombre del municipio.' };
    if (esBanco(muni)) return { error: `${MENSAJE_BANCO}.` };
    return { datos: { acreedor_tipo: 'Fisco', acreedor: org === 'Municipio' ? `Municipio de ${muni.replace(/^municip(io|alidad)\s+de\s+/i, '')}` : org, tercero_id: '' } };
  }
  if (tipo === 'Proveedor') {
    if (!proveedor) return { error: 'Elegí el proveedor del maestro que es acreedor del plan.' };
    if (esBanco(proveedor.razon_social)) return { error: `${MENSAJE_BANCO}.` };
    return { datos: { acreedor_tipo: 'Proveedor', acreedor: txt(proveedor.razon_social, 140), tercero_id: proveedor.id } };
  }
  if (esBanco(d && (d.acreedor || d.banco))) return { error: `${MENSAJE_BANCO}.` };
  return { error: 'Elegí quién es el acreedor: el fisco o un proveedor del maestro.' };
}
/** Calendario de cuotas de un plan nuevo (capital más intereses en partes iguales, o el importe de cuota indicado). */
export function cuotasDePlan(p) {
  const n = Math.max(1, Math.min(240, Math.round(N(p.cuotas_n)) || 1));
  const cap = N(p.capital), int = N(p.interes_total);
  const imp = N(p.importe_cuota) || r2((cap + int) / n);
  const paso = p.frecuencia === 'Semanal' ? 7 : p.frecuencia === 'Quincenal' ? 15 : 0;
  const ini = p.primer_vencimiento;
  const masDias = (iso, k) => new Date(Date.parse(`${iso}T00:00:00Z`) + k * 864e5).toISOString().slice(0, 10);
  const masMeses = (iso, k) => { const [y, m, dd] = iso.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + k, 1)); const fin = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(dd, fin)).padStart(2, '0')}`; };
  return Array.from({ length: n }, (_, i) => ({ n: i + 1, vence: paso ? masDias(ini, paso * i) : masMeses(ini, i), capital: r2(cap / n), interes: r2(int / n), importe: imp, pagado: 0, fecha_pago: '' }));
}
export const TIPOS_PLAN = ['Plan ARCA', 'Plan ARBA', 'Plan municipal', 'Financiación de proveedor', 'Acuerdo de pago'];
export function normalizarPlan(d) {
  const nombre = txt(d && d.nombre, 120);
  if (nombre.length < 3) return { error: 'Falta el nombre del plan.' };
  const capital = r2(d.capital);
  if (!(capital > 0) || capital > TOPE) return { error: 'El capital tiene que ser mayor que cero.' };
  const interes_total = r2(d.interes_total), tasa = r2(d.tasa), importe_cuota = r2(d.importe_cuota);
  if (interes_total < 0 || tasa < 0 || importe_cuota < 0 || interes_total > TOPE || importe_cuota > TOPE) return { error: 'Los intereses, la tasa y la cuota no pueden ser negativos.' };
  const cuotas_n = Math.round(N(d.cuotas_n));
  if (!(cuotas_n >= 1 && cuotas_n <= 240)) return { error: 'La cantidad de cuotas va de 1 a 240.' };
  const primer_vencimiento = String(d.primer_vencimiento || '');
  if (!esFecha(primer_vencimiento)) return { error: 'Falta el primer vencimiento.' };
  const frecuencia = ['Mensual', 'Quincenal', 'Semanal'].includes(d.frecuencia) ? d.frecuencia : 'Mensual';
  const observaciones = txt(d.observaciones, 300);
  return { datos: { nombre, capital, cuotas_n, primer_vencimiento, frecuencia, ...(interes_total ? { interes_total } : {}), ...(tasa ? { tasa } : {}), ...(importe_cuota ? { importe_cuota } : {}), ...(observaciones ? { observaciones } : {}) } };
}

/* ---------- órdenes de compra y recepciones ---------- */
export const ESTADOS_OC = ['Borrador', 'Emitida', 'Recibida en parte', 'Recibida', 'Cerrada', 'Anulada'];
export const UNIDADES = ['Litros', 'm³', 'Unidades', 'Kilos', 'Cajas', 'Servicio'];
export const MAX_RENGLONES = 30;
export const TOLERANCIA_RECEPCION = 0.02;
/** Orden cargada antes de la fase 5 (sin renglones): queda de consulta con su estado anterior. */
export const ordenAnterior = (o) => !!o && !Array.isArray(o.renglones);
export function normalizarRenglones(lista, { conPrecio = true } = {}) {
  if (!Array.isArray(lista) || !lista.length) return { error: 'La orden lleva al menos un renglón: producto, cantidad, unidad y precio estimado.' };
  if (lista.length > MAX_RENGLONES) return { error: `Una orden lleva hasta ${MAX_RENGLONES} renglones.` };
  const out = [];
  for (const [i, x] of lista.entries()) {
    const producto = txt(x && x.producto, 80);
    if (producto.length < 2) return { error: `Renglón ${i + 1}: falta el producto.` };
    const cantidad = r2(x.cantidad);
    if (!(cantidad > 0) || cantidad > TOPE) return { error: `Renglón ${i + 1}: la cantidad tiene que ser mayor que cero.` };
    const unidad = UNIDADES.includes(x.unidad) ? x.unidad : '';
    if (!unidad) return { error: `Renglón ${i + 1}: elegí la unidad.` };
    const precio = r2(x.precio);
    if (conPrecio && (!(precio >= 0) || precio > TOPE)) return { error: `Renglón ${i + 1}: el precio estimado no puede ser negativo.` };
    out.push(conPrecio ? { producto, cantidad, unidad, precio } : { producto, cantidad, unidad });
  }
  return { renglones: out };
}
export const totalRenglones = (rs) => r2((rs || []).reduce((s, x) => s + r2(N(x.cantidad) * N(x.precio)), 0));
/** Lo recibido de cada renglón de una orden, sumando sus recepciones vigentes. */
export function recibidoDe(orden, recepciones) {
  const rs = Array.isArray(orden && orden.renglones) ? orden.renglones : [];
  const suma = rs.map(() => 0);
  (recepciones || []).filter((x) => vale(x) && x.oc_id === orden.id).forEach((x) => (x.renglones || []).forEach((y) => { if (Number.isInteger(y.i) && y.i >= 0 && y.i < suma.length) suma[y.i] = r2(suma[y.i] + N(y.cantidad)); }));
  return suma;
}
/** Estado de una orden emitida según lo recibido. No cambia las que están en borrador, cerradas o anuladas. */
export function estadoOrden(orden, recepciones) {
  if (!orden || ['Borrador', 'Cerrada', 'Anulada'].includes(orden.estado) || ordenAnterior(orden)) return orden ? orden.estado : '';
  const rec = recibidoDe(orden, recepciones);
  if (!rec.some((x) => x > 0)) return 'Emitida';
  return orden.renglones.every((x, i) => rec[i] + 0.005 >= N(x.cantidad) * (1 - TOLERANCIA_RECEPCION)) ? 'Recibida' : 'Recibida en parte';
}
/**
 * Diferencia de una recepción contra lo que faltaba recibir de la orden, por renglón.
 * Devuelve [{ i, producto, pedido, antes, recibido, dif, pct }] y si alguna supera el 2 % (pide motivo).
 */
export function diferenciaRecepcion(orden, recepciones, renglones, salvo = '') {
  const antes = recibidoDe(orden, (recepciones || []).filter((x) => x.id !== salvo));
  const filas = (renglones || []).map((y) => {
    const o = orden.renglones[y.i]; const pedido = N(o && o.cantidad); const falta = r2(pedido - antes[y.i]);
    const dif = r2(N(y.cantidad) - falta);
    return { i: y.i, producto: o ? o.producto : '', unidad: o ? o.unidad : '', pedido, antes: antes[y.i], recibido: N(y.cantidad), dif, pct: pedido ? Math.abs(dif) / pedido : 0 };
  });
  return { filas, pideMotivo: filas.some((f) => f.dif > 0.005 && f.pct > TOLERANCIA_RECEPCION + 1e-9) };
}
/**
 * Reparto de un comprobante entre estaciones según sus recepciones: cada estación pesa lo que recibió, valorizado al
 * precio estimado de la orden (por litros, cuando todos los renglones tienen el mismo precio). Una sola estación → sin reparto.
 */
export function repartoDeRecepciones(orden, recepciones, total) {
  const pesos = {};
  (recepciones || []).forEach((x) => {
    const e = estacionesDe(x.estacion);
    if (e.tipo !== 'estacion') return;
    const valor = (x.renglones || []).reduce((s, y) => { const o = orden.renglones[y.i]; return s + N(y.cantidad) * (N(o && o.precio) || 1); }, 0);
    pesos[e.ids[0]] = (pesos[e.ids[0]] || 0) + valor;
  });
  const ids = Object.keys(pesos).filter((k) => pesos[k] > 0);
  if (!ids.length) return { error: 'Las recepciones no tienen estación.' };
  if (ids.length === 1) return { estacion: NOMBRE[ids[0]] };
  const imp = repartirPorPesos(pesos, total);
  return { estacion: leyenda(imp), imputacion: imp, imputacion_modo: 'recepciones' };
}
/**
 * Control de tres vías de un comprobante de compra contra su orden y sus recepciones. No bloquea: devuelve la lista de
 * diferencias para mostrarlas en la confirmación y dejar el comprobante marcado «Con diferencia».
 *  - cantidad recibida contra cantidad pedida, por producto;
 *  - importe facturado sin impuestos contra lo recibido valorizado al precio estimado de la orden (precio);
 *  - total del comprobante contra la suma de renglones de la orden.
 */
export function tresVias(orden, recepciones, comprobante) {
  const difs = [];
  const rec = (orden.renglones || []).map(() => 0);
  (recepciones || []).forEach((x) => (x.renglones || []).forEach((y) => { if (rec[y.i] != null) rec[y.i] = r2(rec[y.i] + N(y.cantidad)); }));
  (orden.renglones || []).forEach((o, i) => {
    if (!rec[i]) return;
    const d = r2(rec[i] - N(o.cantidad));
    if (Math.abs(d) > 0.005 && Math.abs(d) / (N(o.cantidad) || 1) > TOLERANCIA_RECEPCION) difs.push({ via: 'cantidad', texto: `${o.producto}: se recibieron ${rec[i]} ${o.unidad} y se habían pedido ${N(o.cantidad)}`, importe: r2(d * N(o.precio)) });
  });
  const esperado = r2((orden.renglones || []).reduce((s, o, i) => s + r2(rec[i] * N(o.precio)), 0));
  const base = r2(N(comprobante.neto) + N(comprobante.no_gravado) + N(comprobante.exento)) || N(comprobante.total);
  const facturado = N(comprobante.neto) || N(comprobante.no_gravado) || N(comprobante.exento) ? base : N(comprobante.total);
  if (esperado > 0 && Math.abs(facturado - esperado) > Math.max(1, esperado * TOLERANCIA_RECEPCION)) difs.push({ via: 'precio', texto: `Lo recibido, al precio estimado de la orden, da ${plata(esperado)} y el comprobante trae ${plata(facturado)} sin impuestos`, importe: r2(facturado - esperado) });
  const totalOrden = totalRenglones(orden.renglones);
  if (totalOrden > 0 && N(comprobante.total) > totalOrden * 1.5 + 1) difs.push({ via: 'total', texto: `El total del comprobante (${plata(comprobante.total)}) supera en más de la mitad al total estimado de la orden (${plata(totalOrden)})`, importe: r2(N(comprobante.total) - totalOrden) });
  return difs;
}

/* ---------- pagos y cobros aplicados a comprobantes ---------- */
/**
 * Revisa las aplicaciones de un pago (o de un cobro) contra los comprobantes que cancela.
 * @param aplicaciones [{ comprobante_id, importe }]
 * @param comprobantes los comprobantes nombrados, ya leídos
 * @param tercero_id   el proveedor o el cliente del pago
 * @param tipo         'Recibida' (pago) | 'Emitida' (cobro)
 * Devuelve { aplicaciones, total } o { error }.
 */
export function validarAplicaciones(aplicaciones, comprobantes, tercero_id, tipo, nombre) {
  if (!Array.isArray(aplicaciones) || !aplicaciones.length) return { error: 'Marcá al menos un comprobante y el importe que se le aplica.' };
  if (aplicaciones.length > 60) return { error: 'Un pago cancela hasta 60 comprobantes.' };
  const vistos = new Set(); const out = []; let total = 0;
  const que = tipo === 'Emitida' ? 'cobro' : 'pago';
  for (const a of aplicaciones) {
    const id = String((a && a.comprobante_id) || '');
    if (!id || vistos.has(id)) return { error: 'Cada comprobante va una sola vez en el mismo pago.' };
    vistos.add(id);
    const c = (comprobantes || []).find((x) => x && x.id === id);
    if (!c || !vale(c)) return { error: `El comprobante ${id} no existe o está anulado.` };
    if (c.tipo !== tipo) return { error: `El comprobante ${id} no es un comprobante ${tipo === 'Emitida' ? 'emitido' : 'recibido'}.` };
    if (esCredito(c)) return { error: `${tituloComprobante(c)} es una nota de crédito: no se ${tipo === 'Emitida' ? 'cobra' : 'paga'}.` };
    if (tercero_id && c.tercero_id && c.tercero_id !== tercero_id) return { error: `${tituloComprobante(c)} es de otro ${tipo === 'Emitida' ? 'cliente' : 'proveedor'}.` };
    // un comprobante sin vincular con el maestro solo se cancela a nombre de quien figura en él
    if (tercero_id && !c.tercero_id && nombre != null && claveNombre(c.tercero) !== claveNombre(nombre)) return { error: `${tituloComprobante(c)} figura a nombre de «${c.tercero || 'sin nombre'}» y no está vinculado con el maestro: no se ${tipo === 'Emitida' ? 'cobra' : 'paga'} a nombre de ${nombre || 'otro'}.` };
    const importe = r2(a.importe);
    if (!(importe > 0)) return { error: `Falta el importe que se aplica a ${tituloComprobante(c)}.` };
    const saldo = saldoDe(c);
    if (importe > saldo + 0.005) return { error: `El ${que} de ${plata(importe)} supera el saldo de ${tituloComprobante(c)}, que es ${plata(saldo)}.` };
    out.push({ comprobante_id: id, importe }); total = r2(total + importe);
  }
  return { aplicaciones: out, total };
}
/** Lo aplicado de un pago o cobro, y lo que le queda sin aplicar (anticipo o saldo a favor). */
export const aplicadoDe = (p) => r2((Array.isArray(p && p.aplicaciones) ? p.aplicaciones : []).reduce((s, a) => s + N(a && a.importe), 0));
export const sinAplicar = (p) => (vale(p) ? Math.max(0, r2(N(p.importe) - aplicadoDe(p))) : 0);
/** Pago cargado antes de la fase 5 (contra una orden de compra, sin aplicaciones): no cuenta como anticipo. */
export const pagoAnterior = (p) => !!p && !Array.isArray(p.aplicaciones);

/* ---------- cuenta corriente calculada ---------- */
const clave = (r, campo) => (r && r.tercero_id ? `id:${r.tercero_id}` : `n:${claveNombre(r && r[campo])}`);
/** Cuenta de cuenta corriente que repite una factura cargada (misma numeración): no se suma dos veces. */
const soloNum = (s) => soloDig(s).replace(/^0+/, '');
/* punto de venta y número sin los ceros de relleno: «FC A 3-101» es la 00003-00000101 */
const puntoYNumero = (s) => { const g = String(s || '').match(/\d+/g) || []; return g.length >= 2 ? `${Number(g[g.length - 2])}-${Number(g[g.length - 1])}` : ''; };
export function repiteComprobante(cuenta, comprobantes) {
  const n = soloNum(cuenta && cuenta.comprobante);
  if (n.length < 4) return null;
  const tipo = cuenta.tipo === 'Cobrar' ? 'Emitida' : 'Recibida';
  const p = puntoYNumero(cuenta.comprobante);
  return (comprobantes || []).find((c) => vale(c) && c.tipo === tipo && (soloNum(numeroTexto(c)) === n || (p && p === puntoYNumero(numeroTexto(c)))) && clave(c, 'tercero') === clave(cuenta, 'tercero')) || null;
}
const tramoDe = (vence, hoy) => { if (!vence) return 'despues'; const d = dias(hoy, String(vence).slice(0, 10)); return d < 0 ? 'vencido' : d <= 7 ? 'siete' : 'despues'; };
/**
 * Renglones pendientes de pago (tipo 'Recibida') o de cobro (tipo 'Emitida'): los comprobantes con saldo, más lo que quedó
 * de las cuentas corrientes cargadas a mano antes de la fase 5 y, en clientes, las ventas especiales «a cuenta» sin facturar.
 * Cada renglón: { clave, tercero_id, tercero, id, origen, texto, fecha, vence, total, saldo, tramo, r }.
 */
export function pendientes(tipo, { comprobantes = [], cuentas = [] } = {}, hoy) {
  const out = [];
  (comprobantes || []).filter((c) => c.tipo === tipo && vale(c)).forEach((c) => {
    const saldo = saldoDe(c); if (saldo <= 0.005) return;
    const vence = c.vence || c.fecha || '';
    out.push({ clave: clave(c, 'tercero'), tercero_id: c.tercero_id || '', tercero: c.tercero || '', id: c.id, origen: 'comprobante', texto: tituloComprobante(c), fecha: c.fecha || '', vence, total: N(c.total), saldo, tramo: tramoDe(vence, hoy), r: c });
  });
  const tc = tipo === 'Emitida' ? 'Cobrar' : 'Pagar';
  (cuentas || []).filter((x) => x.tipo === tc && vale(x) && !/^(saldad|facturad)/i.test(String(x.estado || '')) && !repiteComprobante(x, comprobantes)).forEach((x) => {
    const vence = x.vencimiento || x.fecha || '';
    out.push({ clave: clave(x, 'tercero'), tercero_id: x.tercero_id || '', tercero: x.tercero || '', id: x.id, origen: x.origen === 'venta_especial' ? 'venta' : 'cuenta', texto: x.comprobante || 'Cuenta corriente', fecha: x.fecha || '', vence, total: N(x.monto), saldo: N(x.monto), tramo: tramoDe(vence, hoy), r: x });
  });
  return out.sort((a, b) => String(a.vence || '9').localeCompare(String(b.vence || '9')) || String(a.id).localeCompare(String(b.id)));
}
/** Los pendientes agrupados por proveedor o cliente, con los tres totales: vencido, vence en siete días y vence después. */
export function porTercero(filas, { anticipos = [], fichas = [] } = {}) {
  const m = new Map();
  // lo anterior, que no tiene el código de la ficha, va al renglón de la ficha que se llama igual (la misma regla que usa la
  // cuenta corriente de la ficha); si dos fichas comparten el nombre no se adivina: queda aparte
  const porNombre = new Map();
  (fichas || []).forEach((t) => { const kn = claveNombre(t.razon_social); if (!kn || !t.id) return; porNombre.set(kn, porNombre.has(kn) ? '' : `id:${t.id}`); });
  const junta = (k) => (String(k).startsWith('n:') && porNombre.get(String(k).slice(2))) || k;
  const de = (k0, r) => { const k = junta(k0); if (!m.has(k)) m.set(k, { clave: k, tercero_id: r.tercero_id || (k.startsWith('id:') ? k.slice(3) : ''), tercero: r.tercero || '', vencido: 0, siete: 0, despues: 0, saldo: 0, anticipos: 0, n: 0, proximo: '', filas: [] }); return m.get(k); };
  (filas || []).forEach((f) => { const o = de(f.clave, f); o[f.tramo] = r2(o[f.tramo] + f.saldo); o.saldo = r2(o.saldo + f.saldo); o.n += 1; o.filas.push(f); if (f.vence && (!o.proximo || f.vence < o.proximo)) o.proximo = f.vence; if (!o.tercero && f.tercero) o.tercero = f.tercero; });
  (anticipos || []).forEach((p) => { const libre = sinAplicar(p); if (libre <= 0.005 || pagoAnterior(p)) return; const o = de(clave(p, p.cliente != null ? 'cliente' : 'proveedor'), { tercero_id: p.tercero_id, tercero: p.proveedor || p.cliente || '' }); o.anticipos = r2(o.anticipos + libre); });
  return [...m.values()].map((o) => ({ ...o, neto: r2(o.saldo - o.anticipos) })).sort((a, b) => String(a.proximo || '9').localeCompare(String(b.proximo || '9')) || b.saldo - a.saldo);
}
/**
 * Cuenta corriente de un proveedor ('Recibida') o de un cliente ('Emitida'): lo que se le debe o nos debe, sus comprobantes
 * pendientes y sus movimientos. Es la misma cuenta que usan Pendientes de pago y Pendientes de cobro.
 * @param ficha  { id, razon_social }
 */
export function cuentaCorriente(tipo, ficha, { comprobantes = [], cuentas = [], pagos = [] } = {}, hoy) {
  const k = `id:${ficha.id}`, kn = `n:${claveNombre(ficha.razon_social)}`;
  const mio = (r, campo) => { const c = clave(r, campo); return c === k || (!r.tercero_id && c === kn && kn !== 'n:'); };
  const comps = (comprobantes || []).filter((c) => c.tipo === tipo && mio(c, 'tercero'));
  const ctas = (cuentas || []).filter((x) => x.tipo === (tipo === 'Emitida' ? 'Cobrar' : 'Pagar') && mio(x, 'tercero'));
  // lo vinculado por código y lo anterior que coincide por nombre son la misma ficha: un solo saldo
  const pend = pendientes(tipo, { comprobantes: comps, cuentas: ctas }, hoy).map((f) => ({ ...f, clave: k, tercero_id: ficha.id }));
  const pags = (pagos || []).filter((p) => mio(p, tipo === 'Emitida' ? 'cliente' : 'proveedor'));
  const grupo = porTercero(pend, { anticipos: pags.map((p) => ({ ...p, tercero_id: ficha.id })) })[0] || { vencido: 0, siete: 0, despues: 0, saldo: 0, anticipos: 0, neto: 0, n: 0, proximo: '', filas: [] };
  const vigentes = comps.filter((c) => vale(c) && !esCredito(c));
  const facturado = r2(vigentes.reduce((s, c) => s + N(c.total), 0));
  const acreditado = r2(vigentes.reduce((s, c) => s + acreditadoDe(c), 0));
  const pagado = r2(vigentes.reduce((s, c) => s + pagadoDe(c), 0));
  return { ...grupo, pendientes: pend, comprobantes: comps, cuentas: ctas, pagos: pags, facturado, acreditado, pagado };
}
/** Saldo de un cliente para el aviso de límite de crédito: lo pendiente de cobro menos lo cobrado a cuenta. */
export const saldoCliente = (cliente, datos, hoy) => cuentaCorriente('Emitida', cliente, datos, hoy).neto;

/* ---------- libro de gastos: una fila por gasto, de donde venga ---------- */
/**
 * Arma el libro de gastos A: los gastos cargados (colección egresos), lo que quedó de antes de la fase 5 sin gasto propio
 * (saldos de órdenes de compra, pagos de órdenes y facturas recibidas sueltas), las cuotas de los planes de pago propios
 * y los pagos de las planillas de gastos fijos. Cada operación figura una sola vez.
 * Cada fila: { id, fecha, concepto, rubro, categoria, beneficiario, importe, estacion, imputacion?, estado, medio, origen, origen_id?, comprobante_id?, fuente }.
 */
export function libroGastos({ egresos = [], ordenes = [], facturas = [], pagos = [], planes = [], gastos_fijos = [], gastos_empresas = [] } = {}) {
  const porId = new Map((ordenes || []).map((o) => [o.id, o]));
  const vinc = new Set((egresos || []).map((r) => r.origen_id).filter(Boolean));
  const conGasto = new Set((egresos || []).filter(vale).map((r) => r.comprobante_id).filter(Boolean));
  const out = [];
  (egresos || []).filter(vale).forEach((r) => out.push({
    id: r.id, fecha: r.fecha, concepto: r.concepto || '', rubro: rubroDe(r, porId.get(r.origen_id)), categoria: r.categoria || '', beneficiario: r.beneficiario || '', importe: N(r.importe), estacion: r.estacion || 'Grupo',
    ...(tieneReparto(r) ? { imputacion: r.imputacion } : {}), estado: estadoGastoVisto(r), medio: r.medio || '', origen: origenDe(r), ...(r.origen_id ? { origen_id: r.origen_id } : {}), ...(r.comprobante_id ? { comprobante_id: r.comprobante_id } : {}), fuente: 'egresos',
  }));
  // lo anterior a la fase 5: órdenes de compra sin renglones (su saldo impago), sus pagos y las facturas recibidas sin gasto ni orden
  const pagVig = (pagos || []).filter((p) => vale(p) && pagoAnterior(p));
  const porOC = new Map(); pagVig.forEach((p) => porOC.set(p.oc_id, r2((porOC.get(p.oc_id) || 0) + N(p.importe))));
  (ordenes || []).filter((o) => ordenAnterior(o) && vale(o) && !vinc.has(o.id)).forEach((o) => {
    const saldo = r2(N(o.monto) - (porOC.get(o.id) || 0));
    if (saldo > 0.005) out.push({ id: o.id, fecha: o.fecha_pago || o.fecha, concepto: o.concepto || o.proveedor || '', rubro: RUBRO_OC[o.categoria] || 'Otros gastos', categoria: o.categoria || '', beneficiario: o.proveedor || '', importe: saldo, estacion: o.estacion || 'Grupo', ...(tieneReparto(o) ? { imputacion: repartoPara(o, saldo).imputacion } : {}), estado: 'Pendiente', medio: '', origen: 'Compra', origen_id: o.id, fuente: 'orden anterior' });
  });
  pagVig.forEach((p) => {
    const o = porId.get(p.oc_id);
    out.push({ id: p.id, fecha: p.fecha, concepto: `Pago ${o ? o.numero || o.id : p.oc_id || ''}${o && o.concepto ? ` · ${o.concepto}` : ''}`.trim(), rubro: (o && RUBRO_OC[o.categoria]) || 'Otros gastos', categoria: (o && o.categoria) || '', beneficiario: o ? o.proveedor || '' : '', importe: N(p.importe), estacion: o ? o.estacion || 'Grupo' : 'Grupo', ...(o && tieneReparto(o) ? { imputacion: repartoPara(o, N(p.importe)).imputacion } : {}), estado: 'Pagado', medio: p.medio || '', origen: 'Compra', origen_id: p.oc_id || '', fuente: 'pago anterior' });
  });
  (facturas || []).filter((f) => f.tipo === 'Recibida' && vale(f) && esAnterior(f) && !vinc.has(f.id) && !conGasto.has(f.id) && !(f.oc_id && porId.has(f.oc_id))).forEach((f) => out.push({
    id: f.id, fecha: f.vence || f.fecha, concepto: tituloComprobante(f), rubro: CONVERSION[f.categoria] || 'Otros gastos', categoria: f.categoria || '', beneficiario: f.tercero || '', importe: N(f.total), estacion: f.estacion || 'Grupo',
    ...(tieneReparto(f) ? { imputacion: f.imputacion } : {}), estado: /^pagad/i.test(String(f.estado || '')) ? 'Pagado' : 'Pendiente', medio: '', origen: 'Carga manual', comprobante_id: f.id, fuente: 'factura anterior',
  }));
  // cuotas de los planes de pago propios: cada una figura en su vencimiento, y pagarla es marcarla en el plan
  (planes || []).filter((p) => vale(p) && !planBancario(p)).forEach((p) => (Array.isArray(p.cuotas) ? p.cuotas : []).forEach((c) => {
    if (!c || !c.vence || !(N(c.importe) > 0)) return;
    const pag = N(c.pagado), imp = N(c.importe);
    out.push({ id: `${p.id}-${c.n}`, fecha: c.vence, concepto: `${p.nombre || p.id} · cuota ${c.n} de ${p.cuotas.length}`, rubro: 'Planes de pago', categoria: '', beneficiario: p.acreedor || '', importe: imp, estacion: p.estacion || 'Grupo', ...(tieneReparto(p) ? { imputacion: repartoPara(p, imp).imputacion } : {}), estado: pag + 0.005 >= imp ? 'Pagado' : pag > 0.005 ? 'Pagado en parte' : 'Pendiente', medio: c.medio || '', origen: 'Plan de pago', origen_id: p.id, fuente: 'plan' });
  }));
  const ult = (m) => `${m}-28`;
  (gastos_fijos || []).forEach((r, i) => out.push({ id: `GF-DSB-${i}`, fecha: ult(r.mes), concepto: r.concepto, rubro: rubroPlanilla(r.categoria), categoria: r.categoria || '', beneficiario: '', importe: N(r.monto), estacion: 'Shell', estado: 'Pagado', medio: '', origen: 'Carga manual', fuente: 'planilla' }));
  (gastos_empresas || []).forEach((r, i) => out.push({ id: `GF-${r.unidad}-${i}`, fecha: ult(r.mes), concepto: r.concepto, rubro: rubroPlanilla(r.categoria), categoria: r.categoria || '', beneficiario: '', importe: N(r.monto), estacion: r.unidad === 'YPF' ? 'YPF' : r.unidad, estado: 'Pagado', medio: '', origen: 'Carga manual', fuente: 'planilla' }));
  return out.filter((r) => r.fecha && /^\d{4}-\d{2}/.test(String(r.fecha)));
}
/** Renglones B como filas del libro (solo para quien los lee). */
export const filasB = (lista) => (lista || []).filter(vale).map((r) => ({ id: r.id, fecha: r.fecha, concepto: r.concepto || '', rubro: RUBROS.includes(r.rubro) ? r.rubro : 'Otros gastos', categoria: '', beneficiario: r.persona || '', importe: N(r.total), estacion: r.estacion || 'Grupo', ...(tieneReparto(r) ? { imputacion: r.imputacion } : {}), estado: 'Pagado', medio: 'Efectivo', origen: 'Carga manual', fuente: 'b', marca: 'B' }));
