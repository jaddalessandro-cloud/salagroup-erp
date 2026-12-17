/**
 * Resumen de solo lectura para GSala Finanzas (fase 2 de la reingeniería).
 *
 * El ERP no calcula resultados: el estado de resultados se ve en GSala. Para armarlo, GSala le pide al ERP este
 * resumen de ventas, gastos, compras y planes de pago, en totales por estación, rubro y mes.
 *  - No trae el detalle: ni comprobantes, ni clientes, ni proveedores, ni conceptos. Solo sumas y cantidades.
 *  - Cada renglón dice de dónde sale (fuente), para que GSala elija qué sumar y nada se cuente dos veces.
 *  - Lo anulado no entra. Un importe repartido entre estaciones va a cada una con su parte.
 *
 * Función pura: recibe los registros y devuelve el resumen. La lectura de la base y la clave de acceso están en index.js.
 */
import { alcanceDe, tieneReparto, NOMBRE, r2 } from './estaciones.js';
import { cuentasTurno, importeEspecial, idCierre } from './cierre.js';
import { rubroDe, rubroPlanilla, RUBRO_OC, CONVERSION, RUBROS, esCredito, planBancario, RUBRO_PLANILLA as RUBROS_DE_PLANILLA } from './libro.js';

const N = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const anulado = (r) => /^anulad/i.test(String((r && r.estado) || ''));
const mesDe = (v) => { const s = String(v || ''); return /^\d{4}-\d{2}/.test(s) ? s.slice(0, 7) : ''; };

/** Partes de un importe por estación: [[nombre de estación, importe]]. Sin estación reconocible va a «Grupo». */
export function partes(r, total) {
  const t = N(total);
  if (tieneReparto(r)) {
    const e = Object.entries(r.imputacion).filter(([k]) => NOMBRE[k]);
    const base = r2(e.reduce((x, [, v]) => x + N(v && v.m), 0));
    // si el importe cambió sin pasar por la pantalla, el reparto guardado ya no suma el total: se recalcula por porcentaje
    return e.map(([k, v]) => [NOMBRE[k], Math.abs(base - t) < 0.005 ? r2(N(v && v.m)) : r2(t * N(v && v.p) / 100)]);
  }
  const a = alcanceDe(r);
  if (a.ids.length === 1) return [[NOMBRE[a.ids[0]], t]];
  if (a.ids.length > 1) return [[a.ids.map((id) => NOMBRE[id]).join(' + '), t]]; // una sociedad con varias estaciones, sin repartir
  return [['Grupo', t]];
}

/** Acumulador por estación · rubro · mes · fuente. */
const acumulador = () => {
  const m = new Map();
  return {
    sumar(estacion, rubro, mes, fuente, importe, extra) {
      if (!mes) return;
      const k = `${estacion}|${rubro}|${mes}|${fuente}`;
      const o = m.get(k) || { estacion, rubro, mes, fuente, total: 0, registros: 0 };
      o.total = r2(o.total + N(importe)); o.registros += 1;
      if (extra) Object.entries(extra).forEach(([c, v]) => { o[c] = r2(N(o[c]) + N(v)); });
      m.set(k, o);
    },
    filas: () => [...m.values()].sort((a, b) => a.mes.localeCompare(b.mes) || a.estacion.localeCompare(b.estacion) || a.rubro.localeCompare(b.rubro) || a.fuente.localeCompare(b.fuente)),
  };
};

/** Rubro de los gastos de las planillas de gastos fijos: la misma tabla que usa Gastos (lib/libro.js). */
export const RUBRO_PLANILLA = RUBROS_DE_PLANILLA;

/**
 * @param d { ventas_fisicas, ventas_especiales, tienda, egresos, gastos_b, ordenes_compra, facturas, planes_fin, planillas: { ventas_netas, gastos_fijos, gastos_empresas, planes_pago } }
 * @param desde, hasta  meses AAAA-MM (inclusive); vacío = sin límite
 */
export function resumir(d, desde = '', hasta = '') {
  const en = (mes) => !!mes && (!desde || mes >= desde) && (!hasta || mes <= hasta);
  const lista = (x) => (Array.isArray(x) ? x : []);
  const pl = d.planillas || {};
  const ventas = acumulador(), gastos = acumulador(), gastosB = acumulador(), compras = acumulador(), planes = acumulador();

  /* ventas: lo cargado por turno (importe y cantidad por producto), las ventas especiales, la tienda y la planilla mensual de ventas netas */
  lista(d.ventas_fisicas).filter((r) => !anulado(r) && !r.sin_ventas).forEach((r) => { const m = mesDe(r.fecha); if (en(m)) partes(r, r.importe).forEach(([e, v]) => ventas.sumar(e, r.producto || 'Sin producto', m, 'turnos', v, { cantidad: r.cantidad })); });
  /* ventas especiales (fase 3), con la misma cuenta que el Resumen de ventas: las de «Por cantidad» y «Con envío» suman aparte
   * (cantidad e importe, y el flete en su rubro); las de «Por surtidor» ya están en el turno, así que solo restan su descuento. */
  const esp = lista(d.ventas_especiales).filter((v) => !anulado(v) && en(mesDe(v.fecha)));
  const conSurtidor = new Map();
  esp.forEach((v) => {
    const m = mesDe(v.fecha);
    if (v.canal === 'Por surtidor') { conSurtidor.set(idCierre(v.fecha, v.estacion, v.turno), v); return; }
    partes(v, importeEspecial(v)).forEach(([e, x]) => ventas.sumar(e, v.producto || 'Sin producto', m, 'especiales', x, { cantidad: v.cantidad }));
    if (v.canal === 'Con envío' && N(v.flete) > 0) partes(v, r2(v.flete)).forEach(([e, x]) => ventas.sumar(e, 'Flete de envíos', m, 'especiales', x));
  });
  conSurtidor.forEach((v) => {
    const cu = cuentasTurno(lista(d.ventas_fisicas), esp, v.fecha, v.estacion, v.turno);
    Object.entries(cu.productos).forEach(([producto, p]) => { if (p.descuento) partes(v, -p.descuento).forEach(([e, x]) => ventas.sumar(e, producto, mesDe(v.fecha), 'especiales', x, { cantidad: 0 })); });
  });
  lista(d.tienda).filter((r) => !anulado(r)).forEach((r) => { const m = mesDe(r.fecha); if (en(m)) partes(r, r.importe).forEach(([e, v]) => ventas.sumar(e, `Tienda · ${r.categoria || 'Sin rubro'}`, m, 'tienda', v)); });
  lista(pl.ventas_netas).forEach((r) => { const m = mesDe(r.mes); if (en(m)) ventas.sumar(r.estacion || 'Grupo', 'Ventas netas (planilla mensual)', m, 'planilla', r.ventas_netas); });

  /* gastos A: los gastos cargados (por la fecha de su comprobante) y los pagos de las planillas de gastos fijos (por mes), con los trece
   * rubros. Lo cargado antes de la fase 5 se convierte con la tabla de lib/libro.js; «Financiero (histórico)» son los gastos bancarios y
   * las deudas de antes: GSala los tiene por su cuenta y no los suma. Pagar un gasto no agrega renglones: cada gasto figura una vez. */
  const ordenes = new Map(lista(d.ordenes_compra).map((o) => [o.id, o]));
  lista(d.egresos).filter((r) => !anulado(r)).forEach((r) => { const m = mesDe(r.fecha); if (en(m)) partes(r, r.importe).forEach(([e, v]) => gastos.sumar(e, rubroDe(r, ordenes.get(r.origen_id)), m, 'egresos', v)); });
  lista(pl.gastos_fijos).forEach((r) => { const m = mesDe(r.mes); if (en(m)) gastos.sumar('Shell', rubroPlanilla(r.categoria), m, 'planilla', r.monto); });
  lista(pl.gastos_empresas).forEach((r) => { const m = mesDe(r.mes); if (en(m)) gastos.sumar(r.unidad || 'Grupo', rubroPlanilla(r.categoria), m, 'planilla', r.monto); });
  /* gastos B (sin comprobante fiscal): van en un total aparte, nunca mezclados con los A */
  lista(d.gastos_b).filter((r) => !anulado(r)).forEach((r) => { const m = mesDe(r.fecha); if (en(m)) partes(r, r.total).forEach(([e, v]) => gastosB.sumar(e, RUBROS.includes(r.rubro) ? r.rubro : 'Otros gastos', m, 'b', v)); });

  /* compras: órdenes de compra (total estimado) y comprobantes recibidos (las notas de crédito restan). Desde la fase 5 cada comprobante
   * recibido tiene su gasto en «gastos»: GSala suma los gastos y usa las compras como detalle, no las dos cosas. */
  lista(d.ordenes_compra).filter((r) => !anulado(r)).forEach((r) => { const m = mesDe(r.fecha); if (en(m)) partes(r, r.monto).forEach(([e, v]) => compras.sumar(e, RUBRO_OC[r.categoria] || 'Otros gastos', m, 'ordenes', v)); });
  lista(d.facturas).filter((r) => !anulado(r) && r.tipo === 'Recibida').forEach((r) => {
    const m = mesDe(r.fecha); if (!en(m)) return;
    const s = esCredito(r) ? -1 : 1;
    partes(r, s * N(r.total)).forEach(([e, v]) => compras.sumar(e, RUBROS.includes(r.rubro) ? r.rubro : CONVERSION[r.categoria] || 'Otros gastos', m, 'facturas', v, { neto: s * N(r.neto), impuestos: s * N(r.impuestos) }));
  });

  /* planes de pago: cuotas de los planes cargados en el sistema (por vencimiento) y la cuota vigente de la planilla de planes.
   * Un plan viejo con un banco como acreedor va con fuente «planes_banco»: esa deuda se lleva en GSala y no se suma otra vez. */
  lista(d.planes_fin).filter((p) => !anulado(p)).forEach((p) => lista(p.cuotas).forEach((c) => { const m = mesDe(c.vence); if (en(m)) partes(p, c.importe).forEach(([e, v]) => planes.sumar(e, p.tipo || 'Plan de pago', m, planBancario(p) ? 'planes_banco' : 'planes', v, { pagado: Math.min(N(c.pagado), N(c.importe)) * (N(c.importe) ? v / N(c.importe) : 0) })); }));
  lista(pl.planes_pago).filter((r) => r.tipo === 'Plan' && N(r.importe_cuota) > 0).forEach((r) => { const m = mesDe(r.fecha_debito); if (en(m)) partes(r, r.importe_cuota).forEach(([e, v]) => planes.sumar(e, r.organismo || 'Plan de pago', m, 'planilla', v, { cuotas_pendientes: r.cuotas_pendientes })); });

  return { formato: 'resumen-gsala/2', desde: desde || null, hasta: hasta || null, ventas: ventas.filas(), gastos: gastos.filas(), gastos_b: gastosB.filas(), compras: compras.filas(), planes_pago: planes.filas() };
}
