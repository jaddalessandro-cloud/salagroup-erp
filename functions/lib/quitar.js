/**
 * Quitar un registro tiene tres niveles (reingeniería, fase 1). Nada se borra salvo lo recién cargado por error:
 *
 *   Descartar     lo borra quien lo cargó, dentro de los 15 minutos y si nada depende de él. Queda en la auditoría.
 *   Anular        todo lo demás: queda en la base con estado «Anulado», el motivo, quién y cuándo. Lo reactiva
 *                 Gerencia o Administrador.
 *   Dar de baja   los maestros (cliente, proveedor, legajo, vehículo, banco) pasan a «Inactivo» o «Baja».
 *
 * Lo usan la pantalla (src/erp/erp.js, src/shell/datos.js) y las pruebas; las reglas de la base aplican lo mismo.
 */
export const MINUTOS_DESCARTE = 15;
export const MOTIVO_MIN = 10;

/** Maestros: colección → estado que toma al darse de baja. */
export const MAESTROS = { clientes: 'Inactivo', proveedores: 'Inactivo', legajos: 'Baja', flota: 'Baja', bancos: 'Baja' };
/** Colecciones cuyos anulados siguen a la vista en su lista (sus totales ya saben dejarlos afuera). */
export const ANULA_A_LA_VISTA = {
  facturas: 'Anulada', cheques: 'Anulado', pagos_prov: 'Anulado', egresos: 'Anulado', cuentas: 'Anulado', ordenes_compra: 'Anulada',
  cobros: 'Anulado', recepciones: 'Anulada', gastos_b: 'Anulado', // (fase 5) las escribe el servidor: se anulan con su función, no desde la lista genérica
  caja: 'Anulado', vencimientos: 'Anulado', ordenes_trabajo: 'Anulada', prestamos: 'Anulado', lineas_credito: 'Anulado',
};
/** Colecciones de funcionamiento o de detalle, que no pasan por los tres niveles. */
export const SIN_NIVELES = ['ventas_fisicas', 'plan_cuotas', 'historial', 'config', 'notif_estado', 'cheques_estado', 'extracto_mov', 'conciliacion', 'black_historial',
  'turnos_cierre', 'ventas_especiales']; // estas dos las escribe solo el servidor (cerrar, reabrir, anular con sus efectos)

export const palabraAnulado = (col) => ANULA_A_LA_VISTA[col] || 'Anulado';
/**
 * ¿Los anulados de esta colección se apartan de la lista? Son las colecciones donde antes se borraba: sus totales no
 * conocen el estado «Anulado», así que el registro anulado sale de la lista (igual que si se hubiera borrado) y pasa
 * a la lista de anulados, de donde se puede reactivar.
 */
export const seAparta = (col) => !MAESTROS[col] && !ANULA_A_LA_VISTA[col] && !SIN_NIVELES.includes(col);
export const estaAnulado = (r) => /^anulad/i.test(String((r && r.estado) || ''));
export const estaDeBaja = (col, r) => !!MAESTROS[col] && !!r && r.estado === MAESTROS[col];

const milis = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : t && typeof t.seconds === 'number' ? t.seconds * 1000 : null);
/** ¿El registro ya tuvo movimientos propios (cambios de estado o pagos)? Entonces no se descarta. */
export const tieneMovimientos = (r) => !!r && (
  (Array.isArray(r.estados_hist) && r.estados_hist.length > 0) || (Array.isArray(r.pagos) && r.pagos.length > 0));

/**
 * Nivel que corresponde al quitar un registro.
 * @param col       colección de la base (cheques, no cheques_reg)
 * @param r         el registro
 * @param o.uid     quién quiere quitarlo
 * @param o.ahora   hora actual en milisegundos
 * @param o.vinculado  ¿otro registro lo nombra?
 * @returns 'descartar' | 'baja' | 'anular'
 */
export function nivelQuitar(col, r, { uid = '', ahora = Date.now(), vinculado = false } = {}) {
  const t = milis(r && r.creado_ts);
  const reciente = t != null && ahora - t >= 0 && ahora - t < MINUTOS_DESCARTE * 60000;
  if (uid && r && r.creado_por === uid && reciente && !vinculado && !tieneMovimientos(r)) return 'descartar';
  return MAESTROS[col] ? 'baja' : 'anular';
}
