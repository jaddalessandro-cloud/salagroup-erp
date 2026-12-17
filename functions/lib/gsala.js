/**
 * Traspaso de GSala Finanzas al ERP: convierte los registros de GSala (préstamos, líneas, bancos, cuentas y cheques)
 * al formato del ERP. Es cálculo puro: no lee ni escribe nada (lo hace migrarGsala en index.js).
 *
 * Reglas del traspaso:
 *  - Se copia el dato tal cual está en GSala; lo que falta queda vacío (nunca se completa con ceros ni estimaciones).
 *  - Cada registro lleva su origen (`origen`, `origen_id`) y un código fijo, para poder repetir el traspaso sin duplicar
 *    y para poder deshacerlo.
 *  - Las cuentas se traen sin saldo: los ceros «para completar» de GSala no son saldos reales.
 */
export const ORIGEN = 'GSala Finanzas';
export const COLECCIONES_GSALA = ['unidades', 'bancos', 'cuentas', 'lineas', 'prestamos', 'cheques', 'pagos'];
/* colecciones del ERP donde escribe el traspaso */
export const DESTINOS = ['prestamos', 'lineas_credito', 'bancos', 'cuentas_banco', 'cheques'];

const vacio = (v) => v === '' || v == null;
const num = (v) => { if (vacio(v)) return ''; const n = Number(v); return Number.isFinite(n) ? n : ''; };
const txt = (v, max = 300) => (vacio(v) ? '' : String(v).trim().slice(0, max));
const fecha = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : '');
const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const codigo = (pref, id) => `${pref}-GS-${slug(String(id).replace(/^[a-z]-/, ''))}`;

/* unidad de GSala → estación del ERP y empresa (como la usan los cheques del ERP) */
const UNIDADES = { SHELL: ['Shell', 'Shell (DSB)'], YPF: ['YPF', 'YPF (Comb. Magdalena)'], ALVEMEM: ['Alvemem', 'Alvemem'] };
const estacionDe = (u) => (UNIDADES[u] ? UNIDADES[u][0] : 'Grupo');
const empresaDe = (u) => (UNIDADES[u] ? UNIDADES[u][1] : 'Sala');
const ESTADO_CHEQUE = { Debitado: 'Debitado / Pagado', Acreditado: 'Acreditado', Rechazado: 'Rechazado', Rescatado: 'Rechazado', Anulado: 'Anulado', Emitido: 'Emitido', Entregado: 'Entregado', Depositado: 'Depositado', 'En cartera': 'Pendiente de cobro', Negociado: 'Depositado' };

/** Valor de un campo de la API REST de Firestore → valor de JavaScript. */
export function valorRest(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(valorRest);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, valorRest(x)]));
  return null;
}
/** Respuesta de «listar documentos» de la API REST → lista de registros con su id. */
export const documentosRest = (resp) => ((resp && resp.documents) || []).map((d) => {
  const o = Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, valorRest(v)]));
  return { ...o, id: o.id || String(d.name || '').split('/').pop() };
});

/** Convierte todo GSala al formato del ERP. `g` = { bancos, cuentas, lineas, prestamos, cheques, pagos } (los que no están dados de baja). */
export function convertir(g, ahora, uid) {
  const vivos = (c) => (Array.isArray(g[c]) ? g[c] : []).filter((x) => x && !x.baja);
  const marca = (id) => ({ origen: ORIGEN, origen_id: String(id), migrado: ahora, creado: ahora, creado_por: uid || '', modificado: ahora, modificado_por: uid || '' });
  const cuentas = Object.fromEntries(vivos('cuentas').map((c) => [c.id, c]));
  const pagos = vivos('pagos');

  const prestamos = vivos('prestamos').map((p) => ({
    id: codigo('PMO', p.id),
    estacion: estacionDe(p.unidad), banco: txt(p.banco, 60), descripcion: txt(p.desc, 120), tipo: txt(p.tipo, 40) || 'Amortizable',
    moneda: txt(p.moneda, 3) || 'ARS', capital: num(p.capital), cuotas_n: num(p.cuotas), sistema: txt(p.sistema, 20) || 'Francés',
    tna: num(p.tna), tasa_tipo: txt(p.tasaTipo, 20) || 'Fija', frecuencia: txt(p.frec, 20) || 'Mensual', base: txt(p.base, 20) || '30/360',
    gracia: num(p.gracia) || 0, desembolso: fecha(p.desemb) || fecha(p.otorg), primer_vencimiento: fecha(p.primerVto),
    fecha_estimada: !!p.fechaEst, cuota_informada: num(p.cuotaInf),
    corte_fecha: fecha(p.corteFecha), corte_cuotas: num(p.corteCuotas), corte_saldo: num(p.corteSaldo),
    tasas: (Array.isArray(p.tasas) ? p.tasas : []).map((t) => ({ desde: num(t.desde), tna: num(t.tna), fecha: fecha(t.fecha) })),
    eventos: (Array.isArray(p.eventos) ? p.eventos : []).map((e) => ({ id: txt(e.id, 40), tipo: txt(e.tipo, 40), cuota: num(e.cuota), importe: num(e.importe), fecha: fecha(e.fecha), obs: txt(e.obs) })),
    pagos: pagos.filter((x) => x.prestamo === p.id).map((x) => ({
      id: txt(x.id, 40), n: num(x.cuota) || 0, fecha: fecha(x.efectiva) || fecha(x.prevista), importe: num(x.estado === 'Parcial' ? x.pagado : x.importe) || 0,
      estado: txt(x.estado, 20), cancela: !!x.cancelaCuota, medio: txt(x.medio, 40), operacion: txt(x.comprobante, 60), concepto: txt(x.concepto, 160), evento: txt(x.evento, 40),
    })),
    estado: txt(p.estado, 20) || 'Vigente', dato: txt(p.dato, 40) || 'Real', fuente: txt(p.fuente, 160), observaciones: txt(p.obs),
    ...(p.cancelFecha ? { cancel_fecha: fecha(p.cancelFecha), cancel_monto: num(p.cancelMonto) } : {}),
    ...marca(p.id),
  }));

  const lineas_credito = vivos('lineas').map((l) => ({
    id: codigo('LIN', l.id),
    estacion: estacionDe(l.unidad), banco: txt(l.banco, 60), tipo: ['ACC', 'VN', 'PMO'].includes(l.tipo) ? l.tipo : txt(l.tipo, 20),
    autorizado: num(l.autorizado), ...(l.tipo === 'PMO' ? {} : { utilizado: num(l.utilizado) }), moneda: txt(l.moneda, 3) || 'ARS',
    vencimiento: fecha(l.vencimiento), estado: txt(l.estado, 20) || 'Vigente', dato: txt(l.dato, 40) || 'Real',
    fuente: txt(l.fuente, 160), fecha_dato: fecha(l.fechaDato), observaciones: txt(l.obs),
    ...marca(l.id),
  }));

  const bancos = vivos('bancos').map((b) => ({ id: codigo('BAN', b.id), nombre: txt(b.nombre, 60), estado: txt(b.estado, 20) || 'Activa', observaciones: txt(b.obs), ...marca(b.id) }));

  const cuentas_banco = vivos('cuentas').map((c) => ({
    id: codigo('BCO', c.id),
    banco: txt(c.banco, 60), cuenta: txt(c.numero, 40) || '(sin número)', tipo_cuenta: txt(c.tipo, 40), estacion: estacionDe(c.unidad), moneda: txt(c.moneda, 3) || 'ARS',
    estado: 'Sin saldo cargado', observaciones: txt(c.obs), ...marca(c.id),
  }));

  const cheques = vivos('cheques').map((q) => {
    const emitido = q.sentido !== 'Recibido';
    return {
      id: codigo('CHQ', q.id),
      direccion: emitido ? 'Emitido' : 'Recibido', tipo: /echeq/i.test(q.formato || '') ? 'E-Cheq' : 'Físico', empresa: empresaDe(q.unidad),
      banco: q.banco ? `Banco ${txt(q.banco, 50)}` : '', cuenta: txt((cuentas[q.cuenta] || {}).numero, 40), numero: txt(q.numero, 30),
      beneficiario: txt(emitido ? q.beneficiario : q.librador, 120) || '(sin dato)', importe: num(q.importe), moneda: txt(q.moneda, 3) || 'ARS',
      fecha_emision: fecha(q.emision), fecha_pago: fecha(q.pago), ...(fecha(q.estado_fecha) ? { fecha_cobro: fecha(q.estado_fecha) } : {}),
      estado: ESTADO_CHEQUE[q.estado] || 'Emitido', estado_origen: txt(q.estado, 30),
      observaciones: [txt(q.obs, 200), q.fuente ? `Fuente: ${txt(q.fuente, 120)}` : '', q.dato && q.dato !== 'Real' ? `Dato: ${txt(q.dato, 40)}` : ''].filter(Boolean).join(' · ').slice(0, 300),
      ...marca(q.id),
    };
  });

  return { prestamos, lineas_credito, bancos, cuentas_banco, cheques };
}

/* ---------- comparación ERP contra GSala (reingeniería, fase 0) ---------- */
/** Campos de control del traspaso, que no son datos del negocio y no se comparan. */
const DE_CONTROL = ['id', 'origen', 'origen_id', 'migrado', 'creado', 'creado_por', 'creado_ts', 'modificado', 'modificado_por', 'estados_hist', 'deshecho', 'estado_previo', 'motivo_anulacion', 'anulado_por', 'anulado_el'];
const igual = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '') || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.005);
const corto = (v) => { const t = v == null || v === '' ? '—' : typeof v === 'object' ? `[${Array.isArray(v) ? `${v.length} ítem(s)` : 'detalle'}]` : String(v); return t.length > 60 ? `${t.slice(0, 57)}…` : t; };
const nombreDe = (r) => r.descripcion || r.nombre || [r.banco, r.cuenta || r.numero || r.tipo].filter(Boolean).join(' ') || r.beneficiario || '';

/**
 * Planilla de diferencias, registro por registro.
 * @param convertido  lo que hay hoy en GSala, ya convertido al formato del ERP (convertir)
 * @param erp         { coleccion: [registros del ERP] } de las colecciones de DESTINOS
 * @returns { filas: [{ coleccion, id, nombre, situacion, detalle }], resumen: { situacion: cantidad } }
 *   situaciones: 'Igual' · 'Distinto' · 'Falta en el ERP' · 'Solo en el ERP (cargado a mano)' · 'Ya no está en GSala'
 */
export function comparar(convertido, erp) {
  const filas = [];
  DESTINOS.forEach((c) => {
    const delErp = Object.fromEntries(((erp && erp[c]) || []).map((r) => [r.id, r]));
    const vistos = new Set();
    ((convertido && convertido[c]) || []).forEach((g) => {
      vistos.add(g.id);
      const e = delErp[g.id];
      if (!e) { filas.push({ coleccion: c, id: g.id, nombre: nombreDe(g), situacion: 'Falta en el ERP', detalle: 'Está en GSala y no en el ERP.' }); return; }
      const difs = Object.keys(g).filter((k) => !DE_CONTROL.includes(k) && !igual(g[k], e[k])).map((k) => `${k}: GSala ${corto(g[k])} · ERP ${corto(e[k])}`);
      filas.push({ coleccion: c, id: g.id, nombre: nombreDe(g), situacion: difs.length ? 'Distinto' : 'Igual', detalle: difs.join(' | ') });
    });
    Object.values(delErp).filter((e) => !vistos.has(e.id)).forEach((e) => {
      filas.push({ coleccion: c, id: e.id, nombre: nombreDe(e), situacion: e.origen === ORIGEN ? 'Ya no está en GSala' : 'Solo en el ERP (cargado a mano)', detalle: e.origen === ORIGEN ? 'Se trajo de GSala y allá ya no figura (o se dio de baja).' : `Estado en el ERP: ${e.estado || '—'}.` });
    });
  });
  const resumen = {};
  filas.forEach((f) => { resumen[f.situacion] = (resumen[f.situacion] || 0) + 1; });
  return { filas, resumen };
}
