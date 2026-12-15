/**
 * Datos de ejemplo para las capturas del manual de usuario. TODO es inventado: nombres, importes, bancos y personas.
 * Deja el emulador con usuarios de ejemplo, las planillas (ventas, volúmenes, gastos, balance, planes) y el índice
 * de Drive. Los registros de trabajo (facturas, cheques, préstamos…) los carga después tools/manual/cargar.cjs por
 * los formularios de la pantalla, como lo haría una persona.
 *
 *   FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node tools/manual/sembrar.mjs
 */
import { createRequire } from 'node:module';
import { PLANILLA_AREAS } from '../../functions/lib/permisos.js';
import { DOMINIO } from '../../functions/lib/reglas.js';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) { console.error('Solo para los emuladores: faltan FIRESTORE_EMULATOR_HOST y FIREBASE_AUTH_EMULATOR_HOST.'); process.exit(1); }
const PROYECTO = process.env.GCLOUD_PROJECT || 'demo-salagroup';
export const CLAVE = 'Ejemplo2026manual';
const require = createRequire(new URL('../../functions/package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');

for (const url of [`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROYECTO}/accounts`, `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROYECTO}/databases/(default)/documents`]) {
  const r = await fetch(url, { method: 'DELETE' }); if (!r.ok) throw new Error(`no se pudo vaciar ${url}: ${r.status}`);
}
initializeApp({ projectId: PROYECTO });
const auth = getAuth(), db = getFirestore();

/* ---------- personas de ejemplo ---------- */
const USUARIOS = [
  ['laura', 'Laura Giménez', 'admin', false], ['carla', 'Carla Vera', 'gerencia', false], ['martin', 'Martín Paz', 'tesoreria', false],
  ['sofia', 'Sofía Ruiz', 'rrhh', false], ['diego', 'Diego Luna', 'consulta', false], ['pablo', 'Pablo Sosa', 'administracion', true],
];
for (const [usuario, nombre, perfil, provisoria] of USUARIOS) {
  const u = await auth.createUser({ email: `${usuario}@${DOMINIO}`, password: CLAVE, displayName: nombre });
  await auth.setCustomUserClaims(u.uid, { role: perfil, temp: provisoria });
  await db.doc(`usuarios/${u.uid}`).set({ usuario, nombre, perfil, activo: true, clave_provisoria: provisoria, creado: '2026-11-02T13:00:00.000Z' });
}

/* ---------- números repetibles ---------- */
let semilla = 20261214;
const azar = () => { semilla |= 0; semilla = (semilla + 0x6D2B79F5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ruido = (x, pct = 0.04) => x * (1 + (azar() * 2 - 1) * pct);
const red = (x, a = 1000) => Math.round(x / a) * a;
const mes = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
const M25 = Array.from({ length: 12 }, (_, i) => mes(2025, i + 1)), M26 = Array.from({ length: 10 }, (_, i) => mes(2026, i + 1));
const hoy = new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);
const dia = (n) => { const d = new Date(`${hoy}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const planilla = async (id, rows, fuente) => db.doc(`datasets/${id}`).set({ rows, columns: Object.keys(rows[0] || {}), fuente, actualizado: new Date().toISOString() });

/* ---------- supuestos del modelo de resultados ---------- */
const SUP = { deflactor_mensual: [0.02, 'mensual', 'Ajuste de precios hacia atrás'], precio_gnc_m3: [640, '$/m3', 'Precio de GNC en surtidor'], margen_otros: [0.3, '% s/ventas', 'Margen de tienda, lubricantes y otros'],
  iibb_pct: [0.03, '% s/ventas', 'Ingresos Brutos sobre ventas'], bancarios_pct: [0.011, '% s/ventas', 'Comisiones y gastos bancarios'], factor_sueldos: [3.1, 'x aportes', 'Sueldos estimados a partir de los aportes'],
  honorarios_mes: [2400000, '$/mes', 'Honorarios contables'], comisiones_shell_mes: [3100000, '$/mes', 'Comisiones de la petrolera'], limpieza_mes: [1600000, '$/mes', 'Limpieza'], mantenimiento_mes: [2200000, '$/mes', 'Mantenimiento'],
  amortizacion_mes: [4000000, '$/mes', 'Amortizaciones'], tna_deuda: [0.42, 'anual', 'Tasa promedio de la deuda'], tasa_ganancias: [0.35, '% s/RAI', 'Impuesto a las Ganancias'],
  margen_bruto_ypf: [0.16, '% s/ventas', 'Margen bruto de la estación YPF'], margen_bruto_alvemem: [0.2, '% s/ventas', 'Margen bruto de Alvemem'] };
await planilla('supuestos', Object.entries(SUP).map(([clave, [valor, unidad, descripcion]]) => ({ clave, valor, unidad, descripcion, origen: 'Supuesto' })), 'Ejemplo');

/* ---------- Shell: volúmenes, hoja de costos y ventas ---------- */
const PROD = { 'Nafta Súper': [235000, 1689], 'V-Power Nafta': [62000, 2079], 'Evolux Diesel': [96000, 1749], 'V-Power Diesel': [71000, 2139] };
const estacional = (m) => 1 + 0.05 * Math.cos(((m - 1) / 12) * 2 * Math.PI);
const volumenes = []; const vol = {};
[...M25, ...M26].forEach((k) => {
  const m = Number(k.slice(5)); vol[k] = {};
  Object.entries(PROD).forEach(([producto, [base]]) => { const v = red(ruido(base * estacional(m)), 100); vol[k][producto] = v; volumenes.push({ mes: k, producto, unidad: 'litros', volumen: v }); });
  const g = red(ruido(148000 * (2 - estacional(m))), 100); vol[k].GNC = g; volumenes.push({ mes: k, producto: 'GNC', unidad: 'm3', volumen: g });
});
await planilla('volumenes', volumenes, 'Ejemplo');
const costos = []; const hoja = {};
['2026-08', '2026-09', '2026-10', '2026-11'].forEach((k, i) => {
  hoja[k] = {};
  Object.entries(PROD).forEach(([producto, [, precio]]) => {
    const precio_shell = Math.round(precio * Math.pow(1.022, i)); const ganancia_litro = Math.round(precio_shell * 0.145);
    const flete = 14, percepciones_municipal = 185, costo_total = precio_shell - ganancia_litro;
    const fila = { mes: k, actualizado: ['2026-07-28', '2026-08-26', '2026-09-29', '2026-10-27'][i], producto, precio_shell, sugerido_shell: precio_shell + 20, precio_ypf: precio_shell - 12, costo_base: costo_total - flete - percepciones_municipal, flete, percepciones_municipal, costo_total, ganancia_litro, margen_pct: Math.round((ganancia_litro / precio_shell) * 1000) / 1000 };
    hoja[k][producto] = fila; costos.push(fila);
  });
});
await planilla('costos_litro', costos, 'Ejemplo');
const playa = (k) => { // misma cuenta que hace el sistema para la venta en playa
  const m = Number(k.slice(5)); const f = m < 8 ? Math.pow(1 - SUP.deflactor_mensual[0], 8 - m) : 1; const h = m < 8 ? hoja['2026-08'] : hoja[k];
  let v = 0; Object.keys(PROD).forEach((p) => { v += vol[k][p] * h[p].precio_shell * f; });
  return (v + vol[k].GNC * SUP.precio_gnc_m3[0] * f) / 1.21;
};
const vShell = {}; M26.slice(0, 9).forEach((k) => { vShell[k] = red(ruido(playa(k) * 1.035, 0.01), 1000); });
M25.forEach((k, i) => { vShell[k] = red(ruido(vShell['2026-01'] * Math.pow(0.975, 12 - i), 0.02), 1000); });
const ventas = [];
Object.entries(vShell).sort().forEach(([k, v]) => { ventas.push({ estacion: 'Shell', mes: k, ventas_netas: v }, { estacion: 'YPF', mes: k, ventas_netas: red(ruido(v * 0.72), 1000) }, { estacion: 'Alvemem', mes: k, ventas_netas: red(ruido(v * 0.5), 1000) }); });
await planilla('ventas_netas', ventas, 'Ejemplo');
const PUNTOS = { 'Playa 8': 0.46, 'Playa 13': 0.31, 'Full 14 (tienda)': 0.15, 'Electrónicas': 0.08 };
await planilla('ventas_ypf_puntos', ventas.filter((r) => r.estacion === 'YPF').flatMap((r) => Object.entries(PUNTOS).map(([punto_venta, p]) => ({ mes: r.mes, punto_venta, ventas_netas: red(r.ventas_netas * p, 1000) }))), 'Ejemplo');

/* ---------- gastos pagados ---------- */
const GF = [['costo_gnc', 'Gas natural – suministro', 0], ['costo_gnc', 'Gas natural – transporte', 0], ['energia', 'Energía eléctrica', 9200000], ['servicios', 'Agua', 620000], ['servicios', 'Seguridad y monitoreo', 3100000], ['servicios', 'Sistema de gestión', 1400000],
  ['cargas_sociales', 'Aportes y contribuciones', 14500000], ['iva', 'IVA pagado', 38000000], ['iibb_pagado', 'Ingresos Brutos pagado', 18000000], ['honorarios', 'Honorarios contables', 2400000], ['ganancias_anticipo', 'Anticipo de Ganancias', 6000000],
  ['tarjeta', 'Tarjeta corporativa', 4000000], ['prestamos', 'Cuotas de préstamos', 21000000], ['planes_fiscales', 'Planes de pago fiscales', 7500000]];
const inflacion = (k) => Math.pow(0.98, 10 - Number(k.slice(5)));
const gastosFijos = [];
M26.forEach((k) => GF.forEach(([categoria, concepto, base]) => {
  const monto = categoria === 'costo_gnc' ? vol[k].GNC * 335 * inflacion(k) * (concepto.includes('suministro') ? 0.7 : 0.3) : ruido(base * inflacion(k));
  gastosFijos.push({ mes: k, categoria, concepto, monto: red(monto, 1000) });
}));
await planilla('gastos_fijos', gastosFijos, 'Ejemplo');
const GE = [['energia', 'Energía eléctrica', 5200000], ['servicios', 'Seguridad y monitoreo', 1900000], ['servicios', 'Agua', 380000], ['cargas_sociales', 'Aportes y contribuciones', 8200000], ['planes_fiscales', 'Planes de pago fiscales', 3800000],
  ['iva', 'IVA pagado', 21000000], ['iibb_pagado', 'Ingresos Brutos pagado', 9500000], ['tarjeta', 'Tarjeta corporativa', 1800000], ['prestamos', 'Cuotas de préstamos', 9800000], ['seguros', 'Seguro integral', 1250000], ['alquiler', 'Alquiler del predio', 4600000]];
const gastosEmp = [];
M26.forEach((k) => [['YPF', 1], ['Tolosa', 0.62], ['Olmos', 0.48]].forEach(([unidad, peso]) => GE.forEach(([categoria, concepto, base]) => {
  if (categoria === 'alquiler' && unidad !== 'Olmos') return;
  gastosEmp.push({ mes: k, unidad, categoria, concepto, monto: red(ruido(base * peso * inflacion(k)), 1000) });
  if (unidad !== 'YPF' && categoria === 'energia') gastosEmp.push({ mes: k, unidad, categoria: 'costo_gnc', concepto: 'Gas natural', monto: red(ruido(31000000 * peso * inflacion(k)), 1000) });
})));
await planilla('gastos_empresas', gastosEmp, 'Ejemplo');

/* ---------- balance 2025 (proporciones inventadas sobre la venta del año) ---------- */
const V = M25.reduce((a, k) => a + vShell[k], 0);
const BAL = [['resultados', 'Ventas del ejercicio', 1], ['resultados', 'Costo de ventas', -0.805], ['resultados', 'Margen bruto', 0.195], ['resultados', 'Gastos de administración', -0.042], ['resultados', 'Gastos de comercialización', -0.088],
  ['resultados', 'Otros gastos operativos', -0.008], ['resultados', 'Resultado de la explotación', 0.057], ['resultados', 'Resultados financieros y por tenencia (incl. RECPAM)', -0.019], ['resultados', 'Resultado antes de Ganancias', 0.038],
  ['resultados', 'Impuesto a las Ganancias', -0.0125], ['resultados', 'Resultado final', 0.0255], ['gastos', 'Impuesto a los IIBB', 0.03], ['gastos', 'Amortizaciones', 0.006], ['gastos', 'Intereses y recargos', 0.011],
  ['gastos', 'Sueldos y jornales', 0.052], ['gastos', 'Cargas sociales', 0.017], ['gastos', 'Comisiones y gastos bancarios', 0.009], ['gastos', 'Energía', 0.011], ['gastos', 'Honorarios', 0.003],
  ['patrimonio', 'Caja y bancos', 0.02], ['patrimonio', 'Bienes de cambio', 0.035], ['patrimonio', 'Activo corriente', 0.09], ['patrimonio', 'Bienes de uso', 0.12], ['patrimonio', 'Activo total', 0.23], ['patrimonio', 'Pasivo corriente', 0.055],
  ['patrimonio', 'Préstamos y deudas financieras corrientes', 0.03], ['patrimonio', 'Préstamos y deudas financieras no corrientes', 0.045], ['patrimonio', 'Pasivo total', 0.115], ['patrimonio', 'Patrimonio neto', 0.115]];
await planilla('balance_2025', BAL.map(([seccion, rubro, p]) => ({ seccion, rubro, ejercicio_2025: red(V * p, 1000), ejercicio_2024: red(V * p * 0.47, 1000) })), 'Ejemplo');

/* ---------- ventas diarias (Shell) y cajas diarias (Alvemem) ----------
   El sistema muestra el detalle diario de los meses que tienen planilla: septiembre 2026 en la Shell y octubre 2026 en Alvemem.
   Los datos de ejemplo van en esos mismos meses, para que la pantalla «Ventas de un día puntual» se vea como en el sistema real. */
const mesDiarioShell = '2026-09', mesDiarioAlv = '2026-10';
const diasMes = 30;
const precios = hoja[mesDiarioShell];
const diarias = Array.from({ length: diasMes }, (_, i) => {
  const l = (p) => Math.round(ruido(PROD[p][0] / 30, 0.12));
  const s = l('Nafta Súper'), vpn = l('V-Power Nafta'), ev = l('Evolux Diesel'), vpd = l('V-Power Diesel'), gnc = Math.round(ruido(4900, 0.1));
  const liquidos_pesos = s * precios['Nafta Súper'].precio_shell + vpn * precios['V-Power Nafta'].precio_shell + ev * precios['Evolux Diesel'].precio_shell + vpd * precios['V-Power Diesel'].precio_shell;
  const gnc_pesos = gnc * 640, tienda_pesos = red(ruido(1650000, 0.2)), lubricantes_pesos = red(ruido(480000, 0.3)), cigarrillos_pesos = red(ruido(620000, 0.2));
  return { fecha: `${mesDiarioShell}-${String(i + 1).padStart(2, '0')}`, super_litros: s, vpn_litros: vpn, evolux_litros: ev, vpd_litros: vpd, liquidos_litros: s + vpn + ev + vpd,
    precio_super: precios['Nafta Súper'].precio_shell, precio_vpn: precios['V-Power Nafta'].precio_shell, precio_evolux: precios['Evolux Diesel'].precio_shell, precio_vpd: precios['V-Power Diesel'].precio_shell,
    liquidos_pesos, gnc_m3: gnc, gnc_pesos, combustibles_pesos: liquidos_pesos + gnc_pesos, tienda_pesos, lubricantes_pesos, cigarrillos_pesos, total_pesos: liquidos_pesos + gnc_pesos + tienda_pesos + lubricantes_pesos + cigarrillos_pesos };
});
await planilla('ventas_diarias', diarias, 'Ejemplo');
const diarioAlv = [], cajasAlv = [];
for (let i = 0; i < 21; i++) [['Tolosa', 1], ['Olmos', 0.8]].forEach(([unidad, peso]) => {
  const fecha = `${mesDiarioAlv}-${String(i + 1).padStart(2, '0')}`;
  const nafta_litros = Math.round(ruido(3900 * peso, 0.12)), gasoil_litros = Math.round(ruido(1500 * peso, 0.15)), gnc_m3 = Math.round(ruido(2600 * peso, 0.1));
  const nafta_pesos = nafta_litros * 1620, gasoil_pesos = gasoil_litros * 1690, gnc_pesos = gnc_m3 * 630;
  const tienda = red(ruido(520000 * peso, 0.2)), lubricantes = red(ruido(140000 * peso, 0.3)), cigarrillos = red(ruido(210000 * peso, 0.2));
  const ventas_playa = nafta_pesos + gasoil_pesos, total = ventas_playa + gnc_pesos + tienda + lubricantes + cigarrillos;
  diarioAlv.push({ unidad, fecha, nafta_litros, nafta_pesos, gasoil_litros, gasoil_pesos, euro_litros: 0, euro_pesos: 0, gnc_m3, gnc_pesos, gnc: gnc_pesos, ventas_playa, tienda, lubricantes, cigarrillos, total, caja_cargada: true });
  cajasAlv.push({ unidad, fecha, ventas_playa, gnc: gnc_pesos, tienda, lubricantes, cigarrillos, total });
});
await planilla('diario_alvemem', diarioAlv, 'Ejemplo');
await planilla('cajas_alvemem', cajasAlv, 'Ejemplo');

/* ---------- deuda según la planilla (control cruzado) y planes de pago ---------- */
const BANCOS = ['Banco del Plata', 'Banco Federal', 'Banco Litoral'];
const deudaPlanilla = [['DSB Asociados (Shell)', 0, 310, 60, 45, 900], ['DSB Asociados (Shell)', 1, 150, 0, 30, 400], ['Combustibles Magdalena (YPF)', 0, 120, 25, 0, 350], ['Combustibles Magdalena (YPF)', 2, 90, 0, 20, 250], ['Alvemem GNC (Bandera blanca)', 1, 70, 15, 0, 200]]
  .map(([empresa, b, p, vn, acc, cal]) => ({ empresa, banco: BANCOS[b].replace('Banco ', ''), calificacion: cal * 1e6, deuda_prestamos: p * 1e6, deuda_vn: vn * 1e6, deuda_acc: acc * 1e6, deuda_total: (p + vn + acc) * 1e6 }));
await planilla('deudas_bancarias', deudaPlanilla, 'Ejemplo');
await planilla('lineas_bancarias', [
  { empresa: 'Shell (DSB)', banco: BANCOS[0], tipo: 'Línea', linea: 'Valores negociados', calificacion: 150e6, saldo: 60e6, plazo: '', monto: null, cuota: null, tasa: null, vencimiento: null, nota: '' },
  { empresa: 'Shell (DSB)', banco: BANCOS[0], tipo: 'Línea', linea: 'Acuerdo en cuenta', calificacion: 80e6, saldo: 45e6, plazo: '', monto: null, cuota: null, tasa: null, vencimiento: null, nota: '' },
  { empresa: 'Shell (DSB)', banco: BANCOS[0], tipo: 'Préstamo', linea: 'Préstamo amortizable', calificacion: null, saldo: 310e6, plazo: '9 de 36', monto: 400e6, cuota: 17.4e6, tasa: 0.44, vencimiento: null, nota: '' },
  { empresa: 'Shell (DSB)', banco: BANCOS[1], tipo: 'Préstamo', linea: 'Préstamo amortizable', calificacion: null, saldo: 150e6, plazo: '6 de 24', monto: 190e6, cuota: 11.9e6, tasa: 0.47, vencimiento: null, nota: '' },
  { empresa: 'YPF (Comb. Magdalena)', banco: BANCOS[0], tipo: 'Préstamo', linea: 'Préstamo amortizable', calificacion: null, saldo: 120e6, plazo: '12 de 36', monto: 170e6, cuota: 7.6e6, tasa: 0.45, vencimiento: null, nota: '' },
  { empresa: 'YPF (Comb. Magdalena)', banco: BANCOS[2], tipo: 'Préstamo', linea: 'Préstamo de corto plazo', calificacion: null, saldo: 90e6, plazo: `vence ${dia(38).slice(8)}/${dia(38).slice(5, 7)}/${dia(38).slice(0, 4)}`, monto: 90e6, cuota: null, tasa: 0.5, vencimiento: dia(38), nota: '' },
  { empresa: 'Alvemem', banco: BANCOS[1], tipo: 'Préstamo', linea: 'Préstamo amortizable', calificacion: null, saldo: 70e6, plazo: '4 de 18', monto: 85e6, cuota: 6.4e6, tasa: 0.46, vencimiento: null, nota: '' },
], 'Ejemplo');
const debito = (d) => `${dia(0).slice(0, 8)}${String(d).padStart(2, '0')}`;
const PLANES = [['Shell (DSB)', 'ARCA', 'A100234', 36, 14, 23, 2850000, 16, 'IVA 03 a 06/2025', 'Del Plata'], ['Shell (DSB)', 'ARCA', 'A100871', 24, 20, 5, 1420000, 16, 'Seguridad social 08 y 09/2025', 'Del Plata'],
  ['Shell (DSB)', 'ARBA', '48210', 12, 7, 6, 980000, 20, 'Ingresos Brutos 2024', 'Federal'], ['YPF (Comb. Magdalena)', 'ARCA', 'B200115', 48, 21, 28, 1930000, 16, 'IVA 2024 y anticipos de Ganancias', 'Del Plata'],
  ['YPF (Comb. Magdalena)', 'ARCA', 'B200490', 18, 16, 3, 760000, 26, 'Seguridad social 01 y 02/2026', 'Litoral'], ['Alvemem', 'ARCA', 'C300022', 60, 9, 52, 1150000, 16, 'IVA 2023', 'Federal'], ['Alvemem', 'ARBA', '51877', 6, 4, 3, 640000, 20, 'Inmobiliario 2025', 'Federal']];
await planilla('planes_pago', [
  ...PLANES.map(([empresa, organismo, plan, cuotas_total, cuota_actual, cuotas_pendientes, importe_cuota, d, obligaciones, banco_debito]) => ({ tipo: 'Plan', empresa, organismo, plan, cuotas_total, cuota_actual, cuotas_pendientes, importe_cuota, fecha_debito: debito(d), obligaciones, banco_debito, estado: 'Vigente', nota: '', ref: hoy })),
  { tipo: 'Pago SI O SI', empresa: 'Shell (DSB)', organismo: 'ARCA', plan: 'A100950', cuotas_total: null, cuota_actual: null, cuotas_pendientes: null, importe_cuota: 3200000, fecha_debito: dia(6), obligaciones: 'Pago marcado "SI O SI" en la planilla', banco_debito: '', estado: 'Vigente', nota: '', ref: hoy },
], 'Ejemplo');
await planilla('cheques', [], 'Ejemplo');

/* ---------- proyecto de inversión ---------- */
const RUBROS = [['Surtidores de última generación', '6 equipos', 240], ['Tanques y cañerías', 'Global', 180], ['Compresor de GNC', '1 equipo', 150], ['Cubierta e iluminación', '900 m²', 120], ['Pavimento', '2.400 m²', 95], ['Tienda y sanitarios', 'Global', 85], ['Ingeniería y dirección de obra', 'Global', 45], ['Imprevistos (8 %)', 'Global', 73]];
const totalInv = RUBROS.reduce((a, r) => a + r[2], 0);
await planilla('inversion_rubros', RUBROS.map(([rubro, cantidad, m], i) => ({ rubro, cantidad, monto: m * 1e6, pct_total: Math.round((m / totalInv) * 1000) / 1000, origen: ['Cotización', 'Cotización', 'Cotización', 'Estimado', 'Estimado', 'Ajustado', 'Estimado', 'Estimado'][i] })), 'Ejemplo');
const SP = { inversion_total: [totalInv * 1e6, '$', 'Inversión total de la remodelación'], ventas_base: [Object.values(vShell).slice(-12).reduce((a, b) => a + b, 0), '$/año', 'Ventas de los últimos 12 meses'], part_liquidos: [0.8, '% ventas', 'Participación de los combustibles líquidos'],
  margen_liquidos: [0.13, '% s/ventas', 'Margen bruto de líquidos'], margen_gnc: [0.34, '% s/ventas', 'Margen bruto de GNC'], margen_tienda: [0.3, '% s/ventas', 'Margen bruto de tienda y servicios'], reparto_gnc: [0.55, '% no líquidos', 'Parte de lo que no son líquidos que corresponde a GNC'],
  opex_pct: [0.115, '% s/ventas', 'Costos operativos actuales'], tasa_descuento: [0.12, 'real anual', 'Tasa de descuento'], tasa_ganancias: [0.35, '%', 'Impuesto a las Ganancias'], amort_anios: [10, 'años', 'Plazo de amortización'], horizonte_anios: [10, 'años', 'Horizonte de evaluación'],
  residual_base: [0.15, '% inversión', 'Valor residual, escenario base'], residual_alt: [0.5, '% inversión', 'Valor residual, escenario alternativo'], acumulado_base_y5: [380e6, '$', 'Flujo acumulado al año 5, escenario base'], van_optimista: [820e6, '$', 'Valor actual neto, escenario optimista'],
  ajuste_cac: [0.2, '% inversión', 'Ajuste por costo de la construcción'], meses_parada: [3, 'meses', 'Meses de obra con la estación parada'] };
await planilla('supuestos_propuesta', Object.entries(SP).map(([clave, [valor, unidad, descripcion]]) => ({ clave, valor, unidad, descripcion })), 'Ejemplo');
for (const id of Object.keys(PLANILLA_AREAS)) if (!/^drive_/.test(id) && !(await db.doc(`datasets/${id}`).get()).exists) throw new Error(`falta la planilla ${id}`);

/* ---------- índice de Google Drive ---------- */
const RAIZ = '1tS741373VbJ-Gl39qvAm5n2EdYrOZeFR';
const ARBOL = { 'DSB SHELL': { 'RESUMENES BANCARIOS': ['Resumen Banco del Plata 2026-10.pdf', 'Resumen Banco del Plata 2026-11.pdf', 'Resumen Banco Federal 2026-11.pdf'], PRESTAMOS: ['Contrato de préstamo Banco del Plata.pdf', 'Cuadro de cuotas Banco Federal.xlsx'],
  'PLANES DE PAGO': ['Plan A100234 - constancia.pdf', 'Plan 48210 - constancia.pdf'], BALANCES: ['Balance 2025.pdf', 'Balance 2024.pdf'], PROVEEDORES: ['Factura Distribuidora del Sur 0003-00001842.pdf', 'Factura Lubricantes Pampa 0001-00000731.pdf', 'Contrato de monitoreo.pdf'],
  'GASTOS FIJOS': ['Gastos fijos 2026.xlsx'], SUELDOS: ['Recibos 2026-11.pdf', 'Planilla de francos diciembre.xlsx'], 'VENTAS COMB': ['Ventas diarias septiembre 2026.xlsx'], TIENDA: ['Ventas de tienda noviembre 2026.xlsx'] },
'COMB MAGDALENA YPF': { 'RESUMENES BANCARIOS': ['Resumen Banco del Plata 2026-11.pdf', 'Resumen Banco Litoral 2026-11.pdf'], 'PLANES DE PAGO': ['Plan B200115 - constancia.pdf'], PROVEEDORES: ['Factura Servicios Eléctricos Norte 0002-00000418.pdf'], 'SECRETARIA DE ENERGIA': ['Habilitación 2026.pdf', 'Auditoría de tanques.pdf'], 'VENTAS COMB': ['Ventas por punto de venta 2026.xlsx'] },
ALVEMEM: { CAJAS: ['Caja Tolosa 2026-11.xlsx', 'Caja Olmos 2026-11.xlsx'], 'RESUMENES BANCARIOS': ['Resumen Banco Federal 2026-11.pdf'], 'SEGURIDAD Y AMBIENTE': ['Certificado de GNC Tolosa.pdf', 'Certificado de GNC Olmos.pdf'], ESTATUTO: ['Estatuto social.pdf'] } };
const carpetas = [{ id: RAIZ, nombre: 'ESTACIONES', carpeta_id: '', url: 'https://drive.google.com/drive/folders/ejemplo', modificado: `${dia(-2)}T14:00:00.000Z` }], archivos = [];
const tipoDe = (n) => (n.endsWith('.xlsx') ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf');
let nc = 0, na = 0;
Object.entries(ARBOL).forEach(([emp, sub]) => {
  const idE = `c${++nc}`; carpetas.push({ id: idE, nombre: emp, carpeta_id: RAIZ, url: 'https://drive.google.com/drive/folders/ejemplo', modificado: `${dia(-3)}T12:00:00.000Z` });
  Object.entries(sub).forEach(([nombre, lista]) => {
    const idC = `c${++nc}`; carpetas.push({ id: idC, nombre, carpeta_id: idE, url: 'https://drive.google.com/drive/folders/ejemplo', modificado: `${dia(-4)}T12:00:00.000Z` });
    lista.forEach((n) => { na += 1; archivos.push({ id: `a${na}`, nombre: n, tipo: tipoDe(n), carpeta_id: idC, creado: `${dia(-40 - na)}T13:00:00.000Z`, modificado: `${dia(-(na % 25) - 1)}T15:30:00.000Z`, url: 'https://drive.google.com/file/d/ejemplo/view', tamano: Math.round(ruido(380000, 0.8)) }); });
  });
});
await db.doc('datasets/drive_carpetas').set({ origen: 'drive', parte_de: 'drive_carpetas', parte: 1, partes: 1, rows: carpetas });
await db.doc('datasets/drive_archivos').set({ origen: 'drive', parte_de: 'drive_archivos', parte: 1, partes: 1, rows: archivos });

/* ---------- estado del servidor y avisos ---------- */
const hace = (h) => Timestamp.fromMillis(Date.now() - h * 36e5);
await db.doc('sistema/respaldo').set({ ultimo: hace(9), registros: 214, planillas: 17, origen: 'automático', destino: `respaldos/json/${dia(0)}_0300.json.gz`, tamano_kb: 96, error: null });
await db.doc('sistema/drive').set({ ultima: hace(3), archivos: archivos.length, carpetas: carpetas.length });
await db.doc('sistema/planillas').set({ ultima: hace(2) });
await db.doc('data/erp/config/avisos').set({ amarillo_dias: 15, alta_dias: 3, cumple_dias: 7, cheque_dias: 7 });

console.log(`Datos de ejemplo listos: ${USUARIOS.length} usuarios (contraseña ${CLAVE}), ${Object.keys(PLANILLA_AREAS).length} planillas, ${archivos.length} documentos en ${carpetas.length} carpetas.`);
process.exit(0);
