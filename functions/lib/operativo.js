/**
 * Administración, Órdenes de Trabajo y Flota y Vehículos (reingeniería, fase 7): las reglas de cada dato.
 *
 * Es cálculo puro: no lee ni escribe nada. Lo usan el servidor (functions/operativo.js), que vuelve a revisar todo antes
 * de guardar, la pantalla (src/shell/administracion.js y src/shell/operativo.js), que avisa con las mismas cuentas, y las
 * pruebas (functions/test/operativo.test.js).
 *
 * Reglas (docs/modificaciones.md, «Fase 7»):
 *  - Seguros es la única fuente de una póliza: la ficha del vehículo, las dos agendas y Gastos la leen de acá.
 *    Sus cuotas nacen de la póliza (una por cuota, rubro Seguros, origen «Póliza») y se pagan en Gastos.
 *  - Un vehículo no puede tener dos pólizas vigentes del mismo ramo el mismo día.
 *  - Una orden de trabajo pasa de un estado a otro solo por los caminos de TRANSICIONES; terminarla pide fecha de fin,
 *    trabajo realizado y costo real; con costo crea un gasto (uno solo) en Mantenimiento.
 *  - Los vencimientos legales no se cargan: se calculan de documentos, trámites, contratos, pólizas y habilitaciones.
 */
import { IDS, NOMBRE, SOCIEDAD, estacionesDe, repartirIguales, leyenda } from './estaciones.js';

export const N = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const r2 = (v) => Math.round(Number((N(v) * 100).toPrecision(15))) / 100;
export const esFecha = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const txt = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
export const anulado = (r) => /^anulad/i.test(String((r && r.estado) || ''));
export const MOTIVO_MIN = 10;
export const TOPE = 1e11;
/** Días entre dos fechas (b − a). */
export const dias = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
/** La misma fecha n meses después (el 31 pasa al último día del mes que no lo tiene). */
export function sumarMeses(f, n) {
  const [y, m, d] = f.split('-').map(Number);
  const base = new Date(Date.UTC(y, m - 1 + n, 1));
  const ult = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
  base.setUTCDate(Math.min(d, ult));
  return base.toISOString().slice(0, 10);
}
export const sumarDias = (f, n) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/* ---------- semáforo de un vencimiento ---------- */
export const AVISO_DIAS = 30;
/** 'rojo' vencido · 'amarillo' vence dentro del aviso · 'verde' más adelante · '' sin fecha. */
export function semaforo(vence, hoy, aviso = AVISO_DIAS) {
  if (!esFecha(vence)) return '';
  if (vence < hoy) return 'rojo';
  return dias(hoy, vence) <= aviso ? 'amarillo' : 'verde';
}

/* ================= ADMINISTRACIÓN ================= */
/** Las tres sociedades del grupo, con las estaciones que alcanza cada una. */
export const SOCIEDADES = ['DSB Asociados', 'Combustibles Magdalena', 'Alvemem'];
const SOC_LARGA = { 'DSB Asociados': 'DSB Asociados SRL', 'Combustibles Magdalena': 'Combustibles Magdalena SRL', Alvemem: 'Alvemem SRL' };
export const estacionesDeSociedad = (s) => IDS.filter((id) => SOCIEDAD[id] === SOC_LARGA[s]);
/** Texto de estación que se propone para una sociedad (Alvemem alcanza a Tolosa y Olmos, sin repartir). */
export const estacionDeSociedad = (s) => ({ 'DSB Asociados': 'Shell', 'Combustibles Magdalena': 'YPF', Alvemem: 'Alvemem' }[s] || '');

export const TIPOS_DOC = ['Estatuto', 'Acta', 'Poder', 'Cesión de cuotas', 'Balance presentado', 'Declaración jurada', 'Constancia', 'Escritura', 'Otro'];
export const ESTADOS_DOC = ['Vigente', 'Vencido', 'Reemplazado'];
export const ESTADOS_TRAMITE = ['Iniciado', 'En curso', 'Observado', 'Terminado'];
export const TIPOS_CONTRATO = ['Alquiler', 'Bandera y suministro', 'Servicios', 'Comodato', 'Otro'];
export const AVISO_CONTRATO = 60;

/** Documento societario: lo que revisa la pantalla antes de guardar (Trámites y Societario › Documentos). */
export function revisarDocumento(d, { alta = false, conAdjunto = false } = {}) {
  if (!SOCIEDADES.includes(d.sociedad)) return 'Elegí la sociedad del documento.';
  if (!TIPOS_DOC.includes(d.tipo)) return 'Elegí el tipo de documento.';
  if (txt(d.descripcion, 160).length < 3) return 'Falta el título del documento.';
  if (d.fecha && !esFecha(d.fecha)) return 'La fecha no es válida.';
  if (d.vence && !esFecha(d.vence)) return 'El vencimiento no es una fecha válida.';
  if (d.tipo === 'Poder' && !d.vence) return 'Un poder lleva la fecha en que vence.';
  if (d.fecha && d.vence && d.vence < d.fecha) return 'El vencimiento no puede ser anterior a la fecha del documento.';
  if (alta && !conAdjunto) return 'Adjuntá el documento (PDF o foto): en Documentos el archivo es obligatorio.';
  return '';
}
/** Trámite: lo que revisa la pantalla antes de guardar (Trámites y Societario › Trámites). */
export function revisarTramite(d) {
  if (!SOCIEDADES.includes(d.sociedad)) return 'Elegí la sociedad del trámite.';
  if (txt(d.titulo, 160).length < 3) return 'Falta el nombre del trámite.';
  if (txt(d.organismo, 80).length < 2) return 'Falta el organismo ante el que se hace el trámite.';
  if (d.estado && !ESTADOS_TRAMITE.includes(d.estado)) return 'Elegí el estado del trámite.';
  if (d.fecha && d.vence && esFecha(d.fecha) && esFecha(d.vence) && d.vence < d.fecha) return 'El vencimiento no puede ser anterior al inicio.';
  return '';
}
/** Contrato: lo que revisa la pantalla antes de guardar. */
export function revisarContrato(d) {
  if (!TIPOS_CONTRATO.includes(d.tipo)) return 'Elegí el tipo de contrato.';
  if (txt(d.objeto, 160).length < 3) return 'Falta el objeto del contrato.';
  if (d.inicio && d.fin && esFecha(d.inicio) && esFecha(d.fin) && d.fin < d.inicio) return 'La finalización no puede ser anterior al inicio.';
  const av = d.aviso_dias === '' || d.aviso_dias == null ? AVISO_CONTRATO : Number(d.aviso_dias);
  if (!Number.isInteger(av) || av < 0 || av > 365) return 'El aviso de renovación va en días, de 0 a 365.';
  return '';
}

/* ---------- Seguros ---------- */
export const RAMOS = ['Integral de comercio', 'Incendio', 'Responsabilidad civil', 'Ambiental', 'Automotor', 'ART', 'Vida', 'Otro'];
export const BIENES = ['Estación', 'Vehículo', 'Personal'];
export const MAX_CUOTAS = 24;
export const TOLERANCIA_PRIMA = 1; // pesos: diferencia admitida entre la suma de las cuotas y la prima (redondeos de la compañía)
export const numeroPoliza = (s) => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
/** Clave única de una póliza: compañía (su ficha del maestro) y número. */
export const clavePoliza = (companiaId, numero) => `${companiaId}|${numeroPoliza(numero)}`;

/** Plan de cuotas mensuales. `importe` vacío → la prima en partes iguales; la última absorbe los centavos. */
export function planCuotas({ cantidad, primer, importe, prima }) {
  const n = Number(cantidad);
  if (!Number.isInteger(n) || n < 1 || n > MAX_CUOTAS) return { error: `La cantidad de cuotas va de 1 a ${MAX_CUOTAS}.` };
  if (!esFecha(primer)) return { error: 'Falta el vencimiento de la primera cuota.' };
  const total = r2(prima);
  if (!(total > 0) || total > TOPE) return { error: 'La prima total tiene que ser mayor que cero.' };
  const cada = importe === '' || importe == null ? r2(Math.floor((total / n) * 100) / 100) : r2(importe);
  if (!(cada > 0)) return { error: 'El importe de la cuota tiene que ser mayor que cero.' };
  const suma = r2(cada * n);
  if (Math.abs(suma - total) > (importe === '' || importe == null ? 0.01 * n : TOLERANCIA_PRIMA)) return { error: `Las ${n} cuotas de ${cada.toFixed(2)} suman ${suma.toFixed(2)} y la prima es de ${total.toFixed(2)}: tienen que coincidir.` };
  const cuotas = Array.from({ length: n }, (_, i) => ({ n: i + 1, vence: sumarMeses(primer, i), importe: cada }));
  cuotas[n - 1].importe = r2(total - cada * (n - 1)); // la última absorbe los centavos
  return { cuotas };
}

/**
 * Póliza escrita en el formulario → { datos } o { error }. No mira la base: la compañía (ficha del maestro), los vehículos
 * y que no choque con otra los revisa quien llama.
 */
export function normalizarPoliza(d) {
  const numero = txt(d.poliza, 40);
  if (!numeroPoliza(numero)) return { error: 'Falta el número de póliza.' };
  if (!RAMOS.includes(d.ramo)) return { error: 'Elegí el ramo de la póliza.' };
  if (!BIENES.includes(d.bien)) return { error: 'Elegí qué asegura: estación, vehículo o personal.' };
  if (!esFecha(d.desde) || !esFecha(d.hasta)) return { error: 'Faltan las fechas de vigencia (desde y hasta).' };
  if (d.hasta <= d.desde) return { error: 'La vigencia «hasta» tiene que ser posterior a «desde».' };
  if (dias(d.desde, d.hasta) > 3 * 366) return { error: 'La vigencia no puede pasar de tres años.' };
  const vehiculos = Array.isArray(d.vehiculos) ? [...new Set(d.vehiculos.map(String))].slice(0, 60) : [];
  const estaciones = Array.isArray(d.estaciones) ? IDS.filter((id) => d.estaciones.includes(id)) : [];
  if (d.bien === 'Vehículo' && !vehiculos.length) return { error: 'Elegí el vehículo (o los vehículos) que cubre la póliza.' };
  if (d.bien === 'Estación' && !estaciones.length) return { error: 'Marcá la estación (o las estaciones) que cubre la póliza.' };
  if (d.ramo === 'Automotor' && d.bien !== 'Vehículo') return { error: 'Una póliza del ramo Automotor asegura vehículos.' };
  const prima = r2(d.prima);
  if (!(prima > 0) || prima > TOPE) return { error: 'Falta la prima total de la póliza.' };
  const suma = d.suma === '' || d.suma == null ? 0 : r2(d.suma);
  if (suma < 0 || suma > TOPE) return { error: 'La suma asegurada no es válida.' };
  const plan = planCuotas({ cantidad: d.cuotas_cantidad, primer: d.primer_vence, importe: d.cuota_importe, prima });
  if (plan.error) return plan;
  return { datos: { poliza: numero, poliza_n: numeroPoliza(numero), ramo: d.ramo, bien: d.bien, vehiculos: d.bien === 'Vehículo' ? vehiculos : [], estaciones: d.bien === 'Estación' ? estaciones : [],
    desde: d.desde, hasta: d.hasta, prima, ...(suma ? { suma } : {}), cuotas: plan.cuotas, detalle: txt(d.detalle, 200), responsable: txt(d.responsable, 80) } };
}
/** ¿La póliza cubre esa fecha? (la anulada deja de cubrir desde su fecha de anulación) */
export function polizaVigenteEn(p, f) {
  if (!p || !esFecha(f) || !esFecha(p.desde) || !esFecha(p.hasta)) return false;
  if (anulado(p) && (!p.anulada_desde || f >= p.anulada_desde)) return false;
  return p.desde <= f && f <= p.hasta;
}
/** Hasta cuándo cubre de verdad (la anulación la corta). */
const finReal = (p) => (anulado(p) && p.anulada_desde ? (p.anulada_desde < p.hasta ? p.anulada_desde : p.hasta) : p.hasta);
/** Estado que se muestra: Anulada · Vencida · Renovada · Por vencer · Vigente · Futura. */
export function estadoPoliza(p, hoy) {
  if (anulado(p) && (!p.anulada_desde || p.anulada_desde <= p.desde)) return 'Anulada';
  if (finReal(p) < hoy) return anulado(p) ? 'Anulada' : 'Vencida';
  if (p.desde > hoy) return 'Futura';
  if (p.renovada_por) return 'Renovada';
  return dias(hoy, finReal(p)) <= AVISO_DIAS ? 'Por vencer' : 'Vigente';
}
/**
 * Pólizas que chocan con una nueva: el mismo vehículo, el mismo ramo y vigencias que se superponen (la renovación
 * consecutiva, que empieza el día que termina la anterior, no choca).
 */
export function choquesPoliza(nueva, otras) {
  if (nueva.bien !== 'Vehículo') return [];
  return (otras || []).filter((p) => p && p.id !== nueva.id && p.bien === 'Vehículo' && p.ramo === nueva.ramo && !(anulado(p) && (!p.anulada_desde || p.anulada_desde <= p.desde))
    && (p.vehiculos || []).some((v) => nueva.vehiculos.includes(v)) && nueva.desde < finReal(p) && p.desde < nueva.hasta);
}
/** Póliza que cubre al vehículo ese día (la del ramo Automotor primero). */
export function polizaDeVehiculo(vehiculoId, polizas, f) {
  const ls = (polizas || []).filter((p) => p.bien === 'Vehículo' && (p.vehiculos || []).includes(vehiculoId) && polizaVigenteEn(p, f));
  return ls.find((p) => p.ramo === 'Automotor') || ls[0] || null;
}
/** Estado de cada cuota de la póliza, leído de su gasto en Gastos. */
export function estadoCuota(c, gasto) {
  if (!gasto) return c.estado || 'Pendiente';
  if (anulado(gasto)) return 'Anulada';
  return /^pagad/i.test(String(gasto.estado || '')) ? (/parte/.test(gasto.estado) ? 'Pagada en parte' : 'Pagada') : 'Pendiente';
}

/* ---------- Habilitaciones y Normativa ---------- */
export const TIPOS_HAB = ['Habilitación municipal', 'Bomberos', 'Ambiental', 'Tanques y cañerías', 'GNC', 'Surtidores y metrología', 'Seguridad e higiene', 'Otro'];
export const AVISO_HAB = 60;
/** Habilitación escrita → { datos } o { error }. Una por permiso y por estación. */
export function normalizarHabilitacion(d) {
  if (!IDS.includes(d.estacion)) return { error: 'Elegí la estación (una sola: cada estación tiene su permiso).' };
  if (!TIPOS_HAB.includes(d.tipo)) return { error: 'Elegí el tipo de permiso.' };
  const organismo = txt(d.organismo, 80);
  if (organismo.length < 2) return { error: 'Falta el organismo que otorga el permiso.' };
  if (!esFecha(d.otorgada)) return { error: 'Falta la fecha en que se otorgó.' };
  const sinVto = d.sin_vencimiento === true;
  const motivoSin = txt(d.motivo_sin_vencimiento, 200);
  if (sinVto && motivoSin.length < MOTIVO_MIN) return { error: '«Sin vencimiento» pide el motivo (al menos 10 letras).' };
  if (!sinVto && !esFecha(d.vence)) return { error: 'Falta la fecha de vencimiento (o marcá «Sin vencimiento» con el motivo).' };
  if (!sinVto && d.vence <= d.otorgada) return { error: 'El vencimiento tiene que ser posterior a la fecha en que se otorgó.' };
  const responsable = txt(d.responsable, 80);
  if (responsable.length < 2) return { error: 'Falta el responsable del permiso.' };
  const enRenovacion = d.en_renovacion === true;
  const tramite = txt(d.tramite_id, 60);
  if (enRenovacion && !tramite) return { error: '«En renovación» pide el trámite de la renovación (cargalo en Trámites y Societario › Trámites y elegilo acá).' };
  return { datos: { estacion: d.estacion, tipo: d.tipo, organismo, numero: txt(d.numero, 60), otorgada: d.otorgada, ...(sinVto ? { sin_vencimiento: true, motivo_sin_vencimiento: motivoSin } : { vence: d.vence }),
    responsable, en_renovacion: enRenovacion, ...(enRenovacion ? { tramite_id: tramite } : {}), observaciones: txt(d.observaciones, 300) } };
}
/** Estado de un permiso: Vigente · Por vencer · Vencida · En renovación (a mano, con su trámite) · Sin vencimiento. */
export function estadoHabilitacion(h, hoy) {
  if (anulado(h)) return 'Anulada';
  if (h.en_renovacion) return 'En renovación';
  if (h.sin_vencimiento) return 'Sin vencimiento';
  const s = semaforo(h.vence, hoy, AVISO_HAB);
  return s === 'rojo' ? 'Vencida' : s === 'amarillo' ? 'Por vencer' : 'Vigente';
}
/** Matriz estaciones × tipos: el permiso vigente de cada celda (el más nuevo); la celda sin permiso queda vacía, a la vista. */
export function matrizHabilitaciones(habs) {
  const m = Object.fromEntries(IDS.map((id) => [id, Object.fromEntries(TIPOS_HAB.map((t) => [t, null]))]));
  (habs || []).filter((h) => !anulado(h) && m[h.estacion] && TIPOS_HAB.includes(h.tipo)).forEach((h) => {
    const ya = m[h.estacion][h.tipo];
    if (!ya || String(h.otorgada || '') > String(ya.otorgada || '')) m[h.estacion][h.tipo] = h;
  });
  return m;
}

/* ---------- Vencimientos legales (agenda calculada) ---------- */
/**
 * Todo lo que vence en documentos, trámites, contratos, pólizas y habilitaciones, ordenado por fecha.
 * Cada renglón: { fecha, que, tipo, estacion, responsable, col, id, nivel }. Lo cerrado (documento reemplazado, trámite
 * terminado, póliza renovada o anulada) no figura. Lo de la flota (VTV, patente) está en Flota y Vehículos › Vencimientos;
 * la póliza de un vehículo figura en las dos agendas.
 */
export function agendaLegal({ societaria = [], tramites = [], contratos = [], seguros = [], habilitaciones = [] }, hoy) {
  const out = [];
  const pon = (fecha, que, tipo, estacion, responsable, col, id, aviso = AVISO_DIAS) => { if (esFecha(fecha)) out.push({ fecha, que, tipo, estacion: estacion || '', responsable: responsable || '', col, id, nivel: semaforo(fecha, hoy, aviso) }); };
  societaria.filter((d) => !anulado(d) && d.vence && !['Reemplazado'].includes(d.estado)).forEach((d) => pon(d.vence, `${d.tipo || 'Documento'}: ${d.descripcion || ''}`, 'Documento societario', d.sociedad || d.estacion, d.responsable, 'societaria', d.id));
  tramites.filter((d) => !anulado(d) && d.vence && d.estado !== 'Terminado').forEach((d) => pon(d.vence, `${d.titulo || 'Trámite'}${d.organismo ? ` (${d.organismo})` : ''}`, 'Trámite', d.estacion || d.sociedad, d.responsable, 'tramites', d.id));
  contratos.filter((d) => !anulado(d) && d.fin && !/finalizad|rescindid/i.test(String(d.estado || ''))).forEach((d) => pon(d.fin, `Contrato ${d.tipo ? `de ${String(d.tipo).toLowerCase()}` : ''}: ${d.objeto || ''}${d.contraparte ? ` con ${d.contraparte}` : ''}`.replace(/\s+/g, ' '), 'Contrato', d.estacion, d.responsable, 'contratos', d.id, Number.isInteger(Number(d.aviso_dias)) && d.aviso_dias !== '' ? Number(d.aviso_dias) : AVISO_CONTRATO));
  seguros.filter((p) => ['Vigente', 'Por vencer', 'Vencida'].includes(estadoPoliza(p, hoy)) && !p.renovada_por && p.hasta >= sumarDias(hoy, -60)).forEach((p) => pon(p.hasta, `Póliza ${p.poliza} · ${p.ramo}${p.compania ? ` · ${p.compania}` : ''}${p.cubre ? ` · ${p.cubre}` : ''}`, 'Póliza', p.estacion, p.responsable, 'seguros', p.id));
  habilitaciones.filter((h) => !anulado(h) && !h.sin_vencimiento).forEach((h) => pon(h.vence, `${h.tipo}${h.organismo ? ` (${h.organismo})` : ''}${h.en_renovacion ? ' · en renovación' : ''}`, 'Habilitación', NOMBRE[h.estacion] || h.estacion, h.responsable, 'habilitaciones', h.id, AVISO_HAB));
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.que.localeCompare(b.que));
}
/** Vencimientos cargados a mano antes de la fase 7: los tipos que pasan a otro lado y adónde. */
export const DESTINO_MANUAL = {
  Pago: 'Gastos (cada gasto lleva su vencimiento)', Impuesto: 'Gastos, rubro Impuestos y tasas', Préstamo: 'GSala Finanzas (deuda bancaria)',
  Contrato: 'Administración › Contratos', Seguro: 'Administración › Seguros', Habilitación: 'Administración › Habilitaciones y Normativa', Trámite: 'Trámites y Societario › Trámites', Otro: 'según lo que sea',
};
export const COLECCIONES_ORIGEN = { Contrato: 'contratos', Seguro: 'seguros', Habilitación: 'habilitaciones', Trámite: 'tramites', Otro: '' };
/** ¿El vencimiento manual ya está revisado (vinculado a su origen o explicado)? */
export const manualRevisado = (v) => !!(v && ((v.vinculo && v.vinculo.col && v.vinculo.id) || String(v.explicacion || '').length >= MOTIVO_MIN));

/* ================= ÓRDENES DE TRABAJO ================= */
export const TIPOS_OT = ['Mantenimiento correctivo', 'Mantenimiento preventivo', 'Reclamo', 'Obra menor', 'Control o inspección', 'Otro'];
export const OBJETOS = ['Estación', 'Vehículo'];
export const SECTORES = ['Surtidor', 'Tanque', 'Compresor de GNC', 'Tienda', 'Playa', 'Instalación eléctrica', 'Edilicio', 'Otro'];
export const PRIORIDADES = ['Alta', 'Media', 'Baja'];
export const ESTADOS_OT = ['Pendiente', 'En proceso', 'En espera', 'Finalizada', 'Cerrada', 'Anulada'];
/** Caminos permitidos entre estados. «Reabrir» (de Finalizada o Cerrada a En proceso) va aparte: pide motivo. */
export const TRANSICIONES = { Pendiente: ['En proceso', 'Anulada'], 'En proceso': ['En espera', 'Finalizada'], 'En espera': ['En proceso', 'Anulada'], Finalizada: ['Cerrada'], Cerrada: [], Anulada: [] };
export const ABIERTAS = ['Pendiente', 'En proceso', 'En espera'];
export const terminada = (o) => ['Finalizada', 'Cerrada'].includes(o && o.estado);
export const abierta = (o) => ABIERTAS.includes(o && o.estado);
/** Estados que se toman de las órdenes cargadas antes de la fase 7. */
export const estadoOT = (o) => (ESTADOS_OT.includes(o && o.estado) ? o.estado : /gesti[oó]n/i.test(String((o && o.estado) || '')) ? 'En espera' : /realizad|finaliz/i.test(String((o && o.estado) || '')) ? 'Finalizada' : anulado(o) ? 'Anulada' : 'Pendiente');
/** ¿Se puede pasar de un estado a otro? Devuelve '' o el motivo por el que no. */
export function puedePasar(de, a) {
  if (!ESTADOS_OT.includes(a)) return 'Ese estado no existe.';
  if ((TRANSICIONES[de] || []).includes(a)) return '';
  return `Una orden «${de}» no pasa a «${a}».`;
}
export const pideMotivo = (a) => a === 'En espera' || a === 'Anulada';
export const numeroOT = (n) => `OT ${String(n).padStart(4, '0')}`;
/** Una orden vencida: abierta y con la fecha límite pasada. */
export const vencidaOT = (o, hoy) => abierta(o) && esFecha(o.limite) && o.limite < hoy;

/**
 * Orden escrita en el formulario → { datos } o { error }. `vehiculo` es la ficha elegida (si el objeto es un vehículo):
 * de ahí salen el dominio, la estación (la asignada) y el kilometraje mínimo.
 */
export function normalizarOrden(d, { vehiculo = null, hoy = '' } = {}) {
  const titulo = txt(d.titulo, 140);
  if (titulo.length < 3) return { error: 'Falta el título de la orden.' };
  if (!TIPOS_OT.includes(d.tipo)) return { error: 'Elegí el tipo de orden.' };
  if (!OBJETOS.includes(d.objeto)) return { error: 'Indicá si la orden es de una estación o de un vehículo.' };
  if (!PRIORIDADES.includes(d.prioridad)) return { error: 'Elegí la prioridad.' };
  const responsable = txt(d.responsable, 80);
  if (responsable.length < 2) return { error: 'Falta el responsable de la orden.' };
  if (!esFecha(d.fecha)) return { error: 'Falta la fecha del pedido.' };
  if (hoy && d.fecha > hoy) return { error: 'La fecha del pedido no puede ser futura.' };
  if (d.limite && (!esFecha(d.limite) || d.limite < d.fecha)) return { error: 'La fecha límite no puede ser anterior al pedido.' };
  const descripcion = txt(d.descripcion, 600);
  if (descripcion.length < 5) return { error: 'Falta la descripción de lo que hay que hacer.' };
  const estimado = d.costo_estimado === '' || d.costo_estimado == null ? null : r2(d.costo_estimado);
  if (estimado != null && (estimado < 0 || estimado > TOPE)) return { error: 'El costo estimado no es válido.' };
  const datos = { titulo, tipo: d.tipo, objeto: d.objeto, prioridad: d.prioridad, responsable, fecha: d.fecha, ...(d.limite ? { limite: d.limite } : {}), descripcion, ...(estimado != null ? { costo_estimado: estimado } : {}), afecta_ventas: d.afecta_ventas === true };
  if (d.objeto === 'Estación') {
    if (!IDS.includes(d.estacion_id)) return { error: 'Elegí la estación.' };
    if (!SECTORES.includes(d.sector)) return { error: 'Elegí el sector o equipo de la estación.' };
    const surtidor = d.sector === 'Surtidor' ? txt(d.surtidor, 10) : '';
    if (d.sector === 'Surtidor' && !surtidor) return { error: 'Indicá el número de surtidor.' };
    Object.assign(datos, { estacion_id: d.estacion_id, estacion: NOMBRE[d.estacion_id], sector: d.sector, ...(surtidor ? { surtidor } : {}) });
  } else {
    if (!vehiculo) return { error: 'Elegí el vehículo.' };
    if (vehiculo.estado === 'Vendido o dado de baja') return { error: `El vehículo ${vehiculo.dominio} está dado de baja.` };
    const km = Number(d.km);
    if (d.km === '' || d.km == null || !Number.isFinite(km) || km < 0 || km > 5e6) return { error: 'Falta el kilometraje del vehículo.' };
    if (km < N(vehiculo.km)) return { error: `El kilometraje (${km}) no puede ser menor que el último registrado (${N(vehiculo.km)}).` };
    const est = estacionDeVehiculo(vehiculo, d.fecha);
    Object.assign(datos, { vehiculo_id: vehiculo.id, dominio: vehiculo.dominio, km: Math.round(km), estacion_id: est, estacion: NOMBRE[est] || '' });
  }
  if (d.tipo === 'Mantenimiento preventivo') {
    if (d.proximo_fecha && !esFecha(d.proximo_fecha)) return { error: 'La fecha del próximo servicio no es válida.' };
    const pk = d.proximo_km === '' || d.proximo_km == null ? null : Number(d.proximo_km);
    if (pk != null && (!Number.isFinite(pk) || pk <= N(datos.km))) return { error: 'El próximo servicio por kilometraje tiene que ser mayor que el kilometraje actual.' };
    if (d.proximo_fecha) datos.proximo_fecha = d.proximo_fecha;
    if (pk != null) datos.proximo_km = Math.round(pk);
  }
  if (d.habilitacion_id) datos.habilitacion_id = txt(d.habilitacion_id, 60);
  if (d.oc_id) datos.oc_id = txt(d.oc_id, 60);
  return { datos };
}
/** Lo que pide terminar una orden: fecha de fin, trabajo realizado y costo real (puede ser cero). */
export function normalizarFin(d, orden, { hoy = '' } = {}) {
  if (!esFecha(d.fecha_fin)) return { error: 'Falta la fecha en que se terminó el trabajo.' };
  if (d.fecha_fin < orden.fecha) return { error: 'La fecha de fin no puede ser anterior al pedido.' };
  if (hoy && d.fecha_fin > hoy) return { error: 'La fecha de fin no puede ser futura.' };
  const trabajo = txt(d.trabajo, 600);
  if (trabajo.length < MOTIVO_MIN) return { error: 'Falta el trabajo realizado (al menos 10 letras).' };
  if (d.costo_real === '' || d.costo_real == null || !Number.isFinite(Number(d.costo_real))) return { error: 'Falta el costo real (si no costó nada, poné 0).' };
  const costo = r2(d.costo_real);
  if (costo < 0 || costo > TOPE) return { error: 'El costo real no es válido.' };
  const datos = { fecha_fin: d.fecha_fin, trabajo, costo_real: costo };
  if (orden.objeto === 'Vehículo' && d.km != null && d.km !== '') {
    const km = Number(d.km);
    if (!Number.isFinite(km) || km < N(orden.km)) return { error: `El kilometraje al terminar no puede ser menor que el de la orden (${N(orden.km)}).` };
    datos.km_fin = Math.round(km);
  }
  return { datos };
}

/* ================= FLOTA Y VEHÍCULOS ================= */
export const TIPOS_VEH = ['Camión cisterna', 'Utilitario', 'Auto', 'Autoelevador', 'Equipo', 'Otro'];
export const TITULARES = ['DSB Asociados', 'Combustibles Magdalena', 'Alvemem', 'Otro'];
export const ESTADOS_VEH = ['En servicio', 'En taller', 'Fuera de servicio', 'Vendido o dado de baja'];
export const RESULTADOS_VTV = ['Aprobada', 'Condicional', 'Rechazada'];
export const TIPOS_TRAMITE_VEH = ['Patente anual', 'Transferencia', 'Cédula', 'Habilitación de cisterna', 'Otro'];
export const ESTADOS_TRAMITE_VEH = ['Iniciado', 'En curso', 'Terminado'];
/** Dominio sin espacios ni guiones, en mayúsculas. */
export const dominioLimpio = (s) => String(s == null ? '' : s).toUpperCase().replace(/[\s.-]/g, '');
/** Formato argentino: el vigente (AB123CD) o el anterior (ABC123). */
export const dominioValido = (s) => /^[A-Z]{2}\d{3}[A-Z]{2}$/.test(s) || /^[A-Z]{3}\d{3}$/.test(s);

/** Ficha del vehículo (datos base) → { datos } o { error }. */
export function normalizarVehiculo(d) {
  const dominio = dominioLimpio(d.dominio);
  if (!dominioValido(dominio)) return { error: 'El dominio no tiene formato argentino (AB123CD o ABC123).' };
  if (!TIPOS_VEH.includes(d.tipo)) return { error: 'Elegí el tipo de vehículo.' };
  const marca = txt(d.marca, 40), modelo = txt(d.modelo, 60);
  if (!marca || !modelo) return { error: 'Faltan la marca y el modelo.' };
  const anio = Number(d.anio);
  if (!Number.isInteger(anio) || anio < 1960 || anio > 2100) return { error: 'Falta el año del vehículo.' };
  if (!TITULARES.includes(d.titular)) return { error: 'Elegí el titular del vehículo.' };
  const km = d.km === '' || d.km == null ? 0 : Number(d.km);
  if (!Number.isFinite(km) || km < 0 || km > 5e6) return { error: 'El kilometraje no es válido.' };
  return { datos: { dominio, tipo: d.tipo, marca, modelo, anio, titular: d.titular, motor: txt(d.motor, 40), chasis: txt(d.chasis, 40), responsable: txt(d.responsable, 80), responsable_legajo: txt(d.responsable_legajo, 60), km: Math.round(km) } };
}
/** Estación asignada en una fecha, según el historial de asignaciones (la de la ficha si no hay historial). */
export function estacionDeVehiculo(v, f) {
  const asig = Array.isArray(v && v.asignaciones) ? v.asignaciones : [];
  const a = asig.filter((x) => x && x.desde <= f && (!x.hasta || f < x.hasta)).sort((x, y) => y.desde.localeCompare(x.desde))[0];
  if (a) return a.estacion;
  const ult = asig.filter((x) => x && x.desde <= f).sort((x, y) => y.desde.localeCompare(x.desde))[0];
  return ult ? ult.estacion : (IDS.includes(v && v.estacion_id) ? v.estacion_id : (estacionesDe(v && v.estacion).ids || [])[0] || '');
}
/** Nueva asignación: cierra la anterior con la fecha de la nueva. Devuelve { asignaciones } o { error }. */
export function asignar(v, estacion, desde, motivo = '') {
  if (!IDS.includes(estacion)) return { error: 'Elegí la estación (una sola; el uso compartido se reparte a mano en cada gasto).' };
  if (!esFecha(desde)) return { error: 'Falta la fecha desde la que queda asignado.' };
  const asig = (Array.isArray(v && v.asignaciones) ? v.asignaciones : []).map((x) => ({ ...x }));
  const abierta = asig.find((x) => !x.hasta);
  if (abierta) {
    if (desde <= abierta.desde) return { error: `La nueva asignación tiene que empezar después del ${abierta.desde.split('-').reverse().join('/')}, cuando empezó la actual.` };
    if (abierta.estacion === estacion) return { error: `El vehículo ya está asignado a ${NOMBRE[estacion]}.` };
    abierta.hasta = desde;
  }
  asig.push({ estacion, desde, ...(motivo ? { motivo: txt(motivo, 200) } : {}) });
  return { asignaciones: asig };
}
/** VTV escrita → { datos } o { error }. Cada verificación es un registro nuevo. */
export function normalizarVTV(d, { hoy = '' } = {}) {
  if (!esFecha(d.fecha)) return { error: 'Falta la fecha de la verificación.' };
  if (hoy && d.fecha > hoy) return { error: 'La fecha de la verificación no puede ser futura.' };
  if (!RESULTADOS_VTV.includes(d.resultado)) return { error: 'Elegí el resultado de la verificación.' };
  const pideVto = d.resultado !== 'Rechazada';
  if (pideVto && !esFecha(d.vence)) return { error: 'Falta la fecha en que vence la verificación.' };
  if (d.vence && esFecha(d.vence) && d.vence <= d.fecha) return { error: 'El vencimiento tiene que ser posterior a la verificación.' };
  const costo = d.costo === '' || d.costo == null ? 0 : r2(d.costo);
  if (costo < 0 || costo > TOPE) return { error: 'El costo no es válido.' };
  return { datos: { fecha: d.fecha, resultado: d.resultado, ...(pideVto || esFecha(d.vence) ? { vence: d.vence } : {}), planta: txt(d.planta, 80), oblea: txt(d.oblea, 40), ...(costo ? { costo } : {}) } };
}
/** La VTV vigente: la última aprobada o condicional. */
export function vtvVigente(v) {
  const ls = (Array.isArray(v && v.vtv) ? v.vtv : []).filter((x) => x && !anulado(x) && x.resultado !== 'Rechazada' && esFecha(x.vence));
  return ls.sort((a, b) => b.fecha.localeCompare(a.fecha))[0] || null;
}
/** Trámite del vehículo (patente, transferencia, cédula, habilitación de cisterna) → { datos } o { error }. */
export function normalizarTramiteVeh(d) {
  if (!TIPOS_TRAMITE_VEH.includes(d.tipo)) return { error: 'Elegí el tipo de trámite.' };
  const organismo = txt(d.organismo, 80);
  if (organismo.length < 2) return { error: 'Falta el organismo.' };
  if (!esFecha(d.fecha)) return { error: 'Falta la fecha del trámite.' };
  if (d.vence && (!esFecha(d.vence) || d.vence < d.fecha)) return { error: 'El vencimiento no puede ser anterior a la fecha del trámite.' };
  if (!ESTADOS_TRAMITE_VEH.includes(d.estado)) return { error: 'Elegí el estado del trámite.' };
  const costo = d.costo === '' || d.costo == null ? 0 : r2(d.costo);
  if (costo < 0 || costo > TOPE) return { error: 'El costo no es válido.' };
  return { datos: { tipo: d.tipo, organismo, fecha: d.fecha, ...(d.vence ? { vence: d.vence } : {}), estado: d.estado, ...(costo ? { costo } : {}), detalle: txt(d.detalle, 200) } };
}
/** Estado que se muestra: «En taller» sale solo si hay una orden en proceso del vehículo. */
export function estadoVehiculo(v, ordenes) {
  if (!v) return '';
  if (v.estado === 'Vendido o dado de baja') return v.estado;
  if ((ordenes || []).some((o) => o.vehiculo_id === v.id && o.estado === 'En proceso')) return 'En taller';
  return v.estado === 'Fuera de servicio' ? v.estado : 'En servicio';
}
/** Totales de la solapa Mantenimiento: costo de los últimos 12 meses, intervenciones y días en taller. */
export function totalesMantenimiento(vehiculoId, ordenes, hoy) {
  const ls = (ordenes || []).filter((o) => o.vehiculo_id === vehiculoId && !anulado(o));
  const desde = sumarMeses(hoy, -12);
  const hechas = ls.filter(terminada);
  return {
    costo12: r2(hechas.filter((o) => (o.fecha_fin || o.fecha) >= desde).reduce((s, o) => s + N(o.costo_real), 0)),
    intervenciones: hechas.length,
    diasTaller: hechas.reduce((s, o) => s + (esFecha(o.inicio) && esFecha(o.fecha_fin) ? Math.max(0, dias(o.inicio, o.fecha_fin)) : 0), 0),
  };
}
/**
 * Vencimientos de la flota: VTV, póliza, trámites y próximo servicio. Un vehículo sin póliza vigente figura aparte
 * (lista de faltantes), con la fecha que tenía escrita antes en su ficha si la tenía.
 */
export function agendaFlota({ flota = [], seguros = [], ordenes = [] }, hoy) {
  const items = []; const sinPoliza = [];
  const pon = (fecha, que, tipo, v, extra = {}) => { if (esFecha(fecha)) items.push({ fecha, que, tipo, dominio: v.dominio, vehiculo_id: v.id, estacion: NOMBRE[estacionDeVehiculo(v, hoy)] || '', responsable: v.responsable || '', nivel: semaforo(fecha, hoy), ...extra }); };
  flota.filter((v) => v.estado !== 'Vendido o dado de baja' && !anulado(v)).forEach((v) => {
    const vt = vtvVigente(v);
    if (vt) pon(vt.vence, `VTV ${vt.resultado.toLowerCase()}`, 'VTV', v);
    else if (v.vto_vtv) pon(v.vto_vtv, 'VTV (fecha escrita antes en la ficha)', 'VTV', v);
    const p = polizaDeVehiculo(v.id, seguros, hoy);
    if (p) pon(p.hasta, `Póliza ${p.poliza} · ${p.compania || ''}`.trim(), 'Póliza', v, { col: 'seguros', id: p.id });
    else sinPoliza.push({ vehiculo_id: v.id, dominio: v.dominio, escrita: v.vto_seguro || '' });
    (Array.isArray(v.tramites) ? v.tramites : []).filter((t) => t && !anulado(t) && t.vence && t.estado !== 'Terminado').forEach((t) => pon(t.vence, `${t.tipo}${t.organismo ? ` (${t.organismo})` : ''}`, 'Trámite', v));
    (Array.isArray(v.tramites) ? v.tramites : []).filter((t) => t && !anulado(t) && t.tipo === 'Patente anual' && t.vence && t.estado === 'Terminado').sort((a, b) => b.vence.localeCompare(a.vence)).slice(0, 1).forEach((t) => pon(t.vence, 'Patente (próxima cuota)', 'Patente', v));
    const ultPrev = ordenes.filter((o) => o.vehiculo_id === v.id && o.tipo === 'Mantenimiento preventivo' && terminada(o) && (o.proximo_fecha || o.proximo_km)).sort((a, b) => String(b.fecha_fin || b.fecha).localeCompare(String(a.fecha_fin || a.fecha)))[0];
    if (ultPrev && ultPrev.proximo_fecha) pon(ultPrev.proximo_fecha, `Próximo servicio${ultPrev.proximo_km ? ` (o a los ${ultPrev.proximo_km} km)` : ''}`, 'Servicio', v);
    else if (ultPrev && ultPrev.proximo_km) items.push({ fecha: '', que: `Próximo servicio a los ${ultPrev.proximo_km} km (tiene ${N(v.km)} km)`, tipo: 'Servicio', dominio: v.dominio, vehiculo_id: v.id, estacion: NOMBRE[estacionDeVehiculo(v, hoy)] || '', responsable: v.responsable || '', nivel: N(v.km) >= ultPrev.proximo_km ? 'rojo' : N(v.km) >= ultPrev.proximo_km - 1000 ? 'amarillo' : 'verde' });
  });
  items.sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || a.dominio.localeCompare(b.dominio));
  return { items, sinPoliza };
}

/* ---------- imputación de los gastos de la flota y de los seguros ---------- */
/**
 * Estación (o reparto en partes iguales) de una cuota de póliza: la de los vehículos asignados ese día, o las
 * estaciones aseguradas. Devuelve { estacion, imputacion?, imputacion_modo? } o { error }.
 */
export function imputacionPoliza(p, vehiculos, fechaCuota, importe) {
  let ids = [];
  if (p.bien === 'Vehículo') ids = [...new Set((p.vehiculos || []).map((id) => { const v = (vehiculos || []).find((x) => x.id === id); return v ? estacionDeVehiculo(v, fechaCuota) : ''; }).filter((x) => IDS.includes(x)))];
  else if (p.bien === 'Estación') ids = (p.estaciones || []).filter((x) => IDS.includes(x));
  if (!ids.length) return p.estacion_elegida && IDS.includes(p.estacion_elegida) ? { estacion: NOMBRE[p.estacion_elegida] } : { error: 'No se sabe a qué estación imputar la póliza: asigná el vehículo a una estación o elegí la estación.' };
  if (ids.length === 1) return { estacion: NOMBRE[ids[0]] };
  const imp = repartirIguales(ids, importe);
  return { estacion: leyenda(imp), imputacion: imp, imputacion_modo: 'iguales' };
}

/* ---------- conversión de los mantenimientos cargados antes ---------- */
/** Un mantenimiento de la solapa vieja → la orden finalizada que lo reemplaza (conserva el código MAN-…). */
export function ordenDeMantenimiento(m, vehiculo) {
  const realizado = /realizad/i.test(String(m.estado || ''));
  const tipo = /prevent|service/i.test(String(m.tipo || '')) ? 'Mantenimiento preventivo' : 'Mantenimiento correctivo';
  return {
    numero: m.id, titulo: txt(`${m.tipo || 'Mantenimiento'} ${m.dominio || ''}`, 140), tipo, objeto: 'Vehículo', prioridad: 'Media', responsable: txt(m.responsable || m.taller || 'Sin dato', 80),
    fecha: esFecha(m.fecha) ? m.fecha : '2015-01-01', descripcion: txt(m.descripcion || m.tipo || 'Mantenimiento cargado antes de la fase 7', 600),
    vehiculo_id: vehiculo ? vehiculo.id : '', dominio: dominioLimpio(m.dominio), ...(N(m.km) ? { km: Math.round(N(m.km)) } : {}),
    estacion_id: vehiculo ? estacionDeVehiculo(vehiculo, m.fecha) : '', estacion: vehiculo ? NOMBRE[estacionDeVehiculo(vehiculo, m.fecha)] || '' : '',
    proveedor: txt(m.taller, 80), costo_real: r2(m.costo), ...(esFecha(m.proximo) ? { proximo_fecha: m.proximo } : {}),
    estado: realizado ? 'Finalizada' : 'Pendiente', ...(realizado ? { fecha_fin: esFecha(m.fecha) ? m.fecha : '2015-01-01', trabajo: txt(m.descripcion || m.tipo || 'Mantenimiento realizado', 600) } : {}),
    convertido_de: { coleccion: 'mantenimientos', id: m.id, estado: m.estado || '', costo: r2(m.costo) }, adjuntos: Array.isArray(m.adjuntos) ? m.adjuntos : [],
  };
}
