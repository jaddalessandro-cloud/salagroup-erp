/**
 * Lectura de comprobantes desde una imagen o PDF con Claude (visión + salida estructurada).
 * Devuelve solo lo que se ve en el documento; lo que no se lee con seguridad queda en null.
 * El sistema nunca guarda nada solo: completa el formulario y la persona revisa y confirma.
 */
import Anthropic from '@anthropic-ai/sdk';
import { AnthropicVertex } from '@anthropic-ai/vertex-sdk';

export const MODELO = 'claude-opus-5-5';
const n = { anyOf: [{ type: 'number' }, { type: 'null' }] };
const s = { anyOf: [{ type: 'string' }, { type: 'null' }] };
const opcion = (valores) => ({ anyOf: [{ type: 'string', enum: valores }, { type: 'null' }] });
export const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    tipo_documento: { type: 'string', enum: ['factura', 'nota_credito', 'nota_debito', 'recibo', 'remito', 'orden_compra', 'comprobante_pago', 'cheque', 'extracto', 'otro'] },
    comprobante: opcion(['Factura A', 'Factura B', 'Factura C', 'Nota de crédito', 'Nota de débito', 'Recibo', 'Otro']),
    numero: s, fecha: s, vencimiento: s,
    emisor: s, emisor_cuit: s, receptor: s, receptor_cuit: s,
    concepto: s, moneda: opcion(['ARS', 'USD']),
    neto_gravado: n, iva: n, iva_detalle: s, percepcion_iibb: n, percepcion_iva: n, impuestos_internos: n, otros_impuestos: n, no_gravado: n, exento: n, total: n,
    banco: s, numero_cheque: s, fecha_pago: s, medio_pago: s, numero_operacion: s,
    dudas: s,
  },
  required: ['tipo_documento', 'comprobante', 'numero', 'fecha', 'vencimiento', 'emisor', 'emisor_cuit', 'receptor', 'receptor_cuit', 'concepto', 'moneda',
    'neto_gravado', 'iva', 'iva_detalle', 'percepcion_iibb', 'percepcion_iva', 'impuestos_internos', 'otros_impuestos', 'no_gravado', 'exento', 'total',
    'banco', 'numero_cheque', 'fecha_pago', 'medio_pago', 'numero_operacion', 'dudas'],
};

const SISTEMA = `Leés comprobantes comerciales de Argentina (facturas A/B/C, notas de crédito y débito, recibos, órdenes de compra, comprobantes de transferencia, cheques y extractos) de estaciones de servicio.
Reglas:
- Extraé solo lo que se ve en el documento. Si un dato no aparece o no se lee con seguridad, devolvé null. Nunca inventes ni completes por deducción.
- Fechas en formato AAAA-MM-DD. Los documentos usan día/mes/año.
- Importes como número sin separador de miles y con punto decimal: "$ 1.234.567,89" es 1234567.89.
- CUIT con guiones (30-12345678-9).
- emisor es quien emite el documento (en una factura, el proveedor); receptor es a quien va dirigido.
- iva es la suma de todas las alícuotas; en iva_detalle anotá cada alícuota y su importe (por ejemplo "21%: 21000; 10,5%: 1050").
- percepcion_iibb incluye percepciones o retenciones de Ingresos Brutos; otros_impuestos incluye impuesto a los combustibles, tasas y otros conceptos impositivos que no entren en los demás campos.
- En dudas anotá brevemente qué datos se leyeron con dificultad o faltan. Si todo se leyó bien, null.`;

const PROMPT_DESTINO = {
  facturas: 'El documento debería ser una factura, nota de crédito o débito.',
  ordenes_compra: 'El documento debería ser una orden de compra, presupuesto o factura de un proveedor.',
  egresos: 'El documento debería ser un comprobante de un gasto o pago (factura, ticket, recibo o transferencia).',
  cheques_reg: 'El documento debería ser un cheque o e-cheq; el emisor es quien libra el cheque y el receptor el beneficiario.',
  pagos_prov: 'El documento debería ser un comprobante de pago a un proveedor (transferencia, recibo o cheque).',
  auto: 'No se sabe de antemano qué documento es: identificá el tipo con cuidado en tipo_documento (un comprobante de transferencia o de pago es comprobante_pago; un ticket o recibo de un gasto es recibo).',
};

export const TIPOS_ADMITIDOS = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];

/** En Google Cloud el cupo es por modelo y por región: si una combinación no tiene cupo (o no ofrece el modelo) se prueba la siguiente. */
export const REGIONES_VERTEX = ['global', 'us-east5', 'europe-west1', 'asia-southeast1'];
// Primero el modelo principal; los otros dos solo se usan si Google Cloud no le dio cupo al principal.
export const MODELOS_VERTEX = [MODELO, 'claude-sonnet-5-5', 'claude-haiku-5-5'];
const sinCupo = (e) => e && (e.status === 429 || e.status === 404 || e.status === 403 || /quota|not found|not servable|not enabled|permission/i.test(String(e.message)));
const pedirEnVertex = async (pedido, { cliente, proyecto, crear = (o) => new AnthropicVertex(o) }) => {
  if (cliente) return cliente.messages.create(pedido);
  let primero;
  for (const model of MODELOS_VERTEX) {
    for (const region of REGIONES_VERTEX) {
      try {
        return await crear({ projectId: proyecto, region, timeout: 120000, maxRetries: 1 }).messages.create({ ...pedido, model });
      } catch (e) {
        if (!sinCupo(e)) throw e;
        primero = primero || e; // el aviso a la persona habla del modelo principal
      }
    }
  }
  throw primero;
};

/** Lee un comprobante. `datos` es el contenido en base64 (sin encabezado data:). */
// Dos caminos: con una clave propia de la API de Claude (via 'api'), o a través de Google Cloud
// Vertex AI con la cuenta del proyecto (via 'vertex'), que se factura en el mismo proyecto de Firebase.
export const leerComprobante = async ({ clave, datos, tipo, destino, cliente, via = clave ? 'api' : 'vertex', proyecto, crear }) => {
  const client = cliente || (via === 'api' ? new Anthropic({ apiKey: clave, timeout: 120000, maxRetries: 2 }) : null);
  const bloque = tipo === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: datos } }
    : { type: 'image', source: { type: 'base64', media_type: tipo, data: datos } };
  const pedido = {
    model: MODELO,
    max_tokens: 8000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: ESQUEMA } },
    system: SISTEMA,
    messages: [{ role: 'user', content: [bloque, { type: 'text', text: `${PROMPT_DESTINO[destino] || ''} Extraé los datos del documento.` }] }],
  };
  // en la API de Claude, si el modelo declina se reintenta solo con otro modelo (no disponible en Vertex)
  const resp = via === 'api'
    ? await client.beta.messages.create({ ...pedido, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
    : await pedirEnVertex(pedido, { cliente, proyecto, crear });
  if (resp.stop_reason === 'refusal') throw Object.assign(new Error('El servicio de lectura no procesó este documento.'), { code: 'rechazo' });
  if (resp.stop_reason === 'max_tokens') throw Object.assign(new Error('La lectura quedó incompleta.'), { code: 'incompleto' });
  const texto = resp.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let datosLeidos;
  try { datosLeidos = JSON.parse(texto); } catch { throw Object.assign(new Error('No se pudo interpretar la respuesta de la lectura.'), { code: 'formato' }); }
  return { datos: datosLeidos, uso: { entrada: resp.usage.input_tokens, salida: resp.usage.output_tokens, modelo: resp.model } };
};
