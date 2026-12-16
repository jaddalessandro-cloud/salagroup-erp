/**
 * Permisos por perfil: la única definición de qué lee y qué edita cada uno.
 *
 * La usan las funciones del servidor, la pantalla (src/shell) y las pruebas. Las reglas de la base
 * (firestore.rules) repiten esta misma tabla en su propio lenguaje; tests/reglas-firestore.test.mjs
 * recorre todas las combinaciones de perfil y colección para comprobar que digan lo mismo.
 *
 * Tres perfiles generales ven todas las áreas:
 *   admin (Administrador)  lee y edita todo; además administra usuarios, configuración y planillas
 *   gerencia (Gerencia)    lee y edita todo
 *   consulta (Consulta)    lee todo, no edita nada
 * Seis perfiles por área leen y editan solo lo que figura en LEE y EDITA.
 */
export const PERFILES = ['admin', 'gerencia', 'consulta', 'administracion', 'finanzas', 'tesoreria', 'rrhh', 'operaciones', 'comercial'];
export const NOMBRES = {
  admin: 'Administrador', gerencia: 'Gerencia', consulta: 'Consulta', administracion: 'Administración', finanzas: 'Finanzas',
  tesoreria: 'Tesorería', rrhh: 'Recursos Humanos', operaciones: 'Operaciones', comercial: 'Comercial',
};
export const GENERALES = ['admin', 'gerencia', 'consulta'];

/** Áreas de datos, en el orden en que se muestran. */
export const AREAS = {
  resultados: 'Resultados y balance',
  deuda: 'Deudas y planes de pago',
  pagos: 'Pagos, cobros y cheques',
  teso: 'Caja y bancos',
  adm: 'Vencimientos, contratos y trámites',
  terceros: 'Clientes y proveedores',
  com: 'Comercial',
  ventas: 'Ventas por turno y cantidades',
  ope: 'Operaciones y flota',
  rrhh: 'Recursos humanos',
  pry: 'Proyectos',
  docs: 'Documentos de Drive',
};

/** Colección de la base (data/erp/<colección>) → área. */
export const COLECCION_AREA = {
  vencimientos: 'adm', contratos: 'adm', societaria: 'adm', seguros: 'adm', tramites: 'adm',
  egresos: 'pagos', pagos_prov: 'pagos', cheques: 'pagos', cheques_estado: 'pagos', cuentas: 'pagos', facturas: 'pagos', ordenes_compra: 'pagos',
  proveedores: 'terceros', clientes: 'terceros',
  prestamos: 'deuda', lineas_credito: 'deuda', planes_fin: 'deuda', plan_cuotas: 'deuda',
  caja: 'teso', cuentas_banco: 'teso', extractos: 'teso', extracto_mov: 'teso', conciliacion: 'teso', bancos: 'teso',
  oportunidades: 'com', precios: 'com', tienda: 'com',
  flota: 'ope', ordenes_trabajo: 'ope', mantenimientos: 'ope',
  ventas_fisicas: 'ventas', // cantidades vendidas y carga por turno: la cargan Tesorería (en Caja) y Operaciones
  legajos: 'rrhh',
  proyectos: 'pry',
};
/** Colecciones de funcionamiento del sistema, con reglas propias (ver puedeLeer y puedeEditar). */
export const DE_SISTEMA = ['config', 'notif_estado', 'historial'];

/** Planilla importada (datasets/<id>) → áreas que la usan. Alcanza con leer una de ellas. Lo que no figura acá lo ven solo los perfiles generales. */
export const PLANILLA_AREAS = {
  ventas_netas: ['resultados', 'com'], volumenes: ['resultados'], costos_litro: ['resultados', 'com'], gastos_fijos: ['resultados'],
  gastos_empresas: ['resultados'], supuestos: ['resultados'], balance_2025: ['resultados'], cajas_alvemem: ['resultados'],
  ventas_diarias: ['resultados', 'ope'], diario_alvemem: ['resultados', 'ope'], ventas_ypf_puntos: ['com', 'ope'],
  deudas_bancarias: ['deuda'], lineas_bancarias: ['deuda'], planes_pago: ['deuda'],
  cheques: ['pagos'],
  inversion_rubros: ['pry'], supuestos_propuesta: ['pry'],
  drive_carpetas: ['docs'], drive_archivos: ['docs'],
};

/** Qué áreas lee cada perfil por área. */
export const LEE = {
  administracion: ['resultados', 'deuda', 'pagos', 'teso', 'adm', 'terceros', 'com', 'pry', 'docs'],
  finanzas: ['resultados', 'deuda', 'pagos', 'teso', 'adm', 'terceros', 'com', 'pry', 'docs'],
  tesoreria: ['resultados', 'deuda', 'pagos', 'teso', 'ventas', 'adm', 'terceros', 'docs'],
  rrhh: ['rrhh', 'adm', 'docs'],
  operaciones: ['ope', 'ventas', 'adm', 'terceros', 'com', 'docs'],
  comercial: ['com', 'terceros', 'ope', 'ventas', 'docs'],
};
/** Qué áreas edita cada perfil por área (siempre dentro de lo que lee). */
export const EDITA = {
  administracion: ['adm', 'pagos', 'terceros'],
  finanzas: ['deuda', 'pagos', 'terceros'],
  tesoreria: ['teso', 'ventas', 'pagos', 'terceros'],
  rrhh: ['rrhh'],
  operaciones: ['ope', 'ventas'],
  comercial: ['com', 'terceros'],
};

export const perfilNombre = (p) => NOMBRES[p] || p || '—';
export const esGeneral = (p) => GENERALES.includes(p);

/** ¿El perfil lee esta área? */
export const leeArea = (perfil, area) => esGeneral(perfil) || (LEE[perfil] || []).includes(area);
/** ¿El perfil edita esta área? */
export const editaArea = (perfil, area) => perfil === 'admin' || perfil === 'gerencia' || (EDITA[perfil] || []).includes(area);
/** ¿El perfil carga o modifica algún dato? (Consulta no.) */
export const edita = (perfil) => PERFILES.includes(perfil) && perfil !== 'consulta';

/** ¿El perfil lee los registros de esta colección? */
export function puedeLeer(perfil, col) {
  if (!PERFILES.includes(perfil)) return false;
  if (col === 'config' || col === 'notif_estado') return true;
  if (col === 'historial') return esGeneral(perfil);
  const area = COLECCION_AREA[col];
  return area ? leeArea(perfil, area) : esGeneral(perfil);
}
/** ¿El perfil da de alta y modifica registros de esta colección? */
export function puedeEditar(perfil, col) {
  if (!edita(perfil)) return false;
  if (col === 'config') return perfil === 'admin';
  if (col === 'historial' || col === 'notif_estado') return true; // historial: solo agregar, a nombre propio (lo exigen las reglas)
  const area = COLECCION_AREA[col];
  return area ? editaArea(perfil, area) : (perfil === 'admin' || perfil === 'gerencia');
}
/** ¿El perfil lee esta planilla? Acepta el nombre con o sin sufijo de parte (ventas_netas__2). */
export function puedeLeerPlanilla(perfil, id) {
  if (!PERFILES.includes(perfil)) return false;
  if (esGeneral(perfil)) return true;
  const areas = PLANILLA_AREAS[String(id).replace(/__\d+$/, '')];
  return !!areas && areas.some((a) => leeArea(perfil, a));
}
/** Planillas que un perfil por área puede pedir (los generales leen la colección entera). */
export const planillasDe = (perfil) => Object.keys(PLANILLA_AREAS).filter((id) => puedeLeerPlanilla(perfil, id));

/**
 * Qué áreas hay que leer para ver cada sección de la pantalla (hacen falta todas: una sección que mezcla
 * datos de varias áreas mostraría totales incompletos si faltara alguna). Las secciones que no figuran
 * acá las ven solo los perfiles generales.
 */
export const SECCION_AREAS = {
  'dash-resultados': ['resultados', 'deuda', 'teso'],
  'fin-tablero': ['resultados', 'deuda', 'pagos', 'teso'], 'fin-resultados': ['resultados', 'deuda', 'teso'], 'fin-egresos': ['resultados', 'pagos'],
  'fin-planes': ['deuda'], 'fin-ctas': ['pagos'],
  // Bancos reúne cuentas, préstamos y leasing, acuerdos, valores negociados y cheques de cada banco
  'teso-bancos': ['teso', 'deuda', 'pagos', 'terceros'], 'teso-dash': ['resultados', 'deuda', 'pagos', 'teso'],
  'teso-cal': ['deuda', 'pagos', 'adm'],
  'caja-ventas': ['ventas'], 'teso-caja': ['teso'], 'caja-bancos': ['teso'], 'caja-ext': ['teso', 'pagos'],
  'adm-tablero': ['adm'], 'adm-prov': ['terceros'], 'adm-fac': ['pagos', 'terceros'], 'adm-con': ['adm'], 'adm-soc': ['adm'], 'adm-venc': ['adm'],
  'compras-oc': ['pagos'],
  'ope-tablero': ['ope'], 'ope-per': ['ope', 'ventas'], 'ope-res': ['resultados', 'deuda', 'teso', 'ope'], 'ope-ot': ['ope'], 'flota-unid': ['ope'],
  'com-tablero': ['com'], 'adm-cli': ['terceros'], 'com-opor': ['com'], 'com-precios': ['com'], 'com-tienda': ['com'], 'com-ventas': ['com', 'ope', 'ventas'],
  'est-comp': ['resultados', 'deuda', 'teso'],
  'rrhh-tablero': ['rrhh'], 'rrhh-costo': ['resultados', 'deuda', 'teso', 'rrhh'], 'rrhh-leg': ['rrhh'], 'rrhh-cumple': ['rrhh'],
  'pry-tablero': ['pry', 'pagos'], 'pry-roi': ['pry'],
  'docs-drive': ['docs'], 'rep-met': ['resultados'],
  'adm-notif': [],
};
/** ¿El perfil ve esta sección? */
export function veSeccion(perfil, sub) {
  if (!PERFILES.includes(perfil)) return false;
  if (esGeneral(perfil)) return true;
  const areas = SECCION_AREAS[sub];
  return !!areas && areas.every((a) => leeArea(perfil, a));
}

/** Tabla perfil × área para mostrar y documentar: 'edita', 'lee' o ''. */
export const tabla = () => PERFILES.map((p) => ({
  perfil: p, nombre: NOMBRES[p],
  areas: Object.fromEntries(Object.keys(AREAS).map((a) => [a, editaArea(p, a) && a !== 'resultados' && a !== 'docs' ? 'edita' : leeArea(p, a) ? 'lee' : ''])),
}));
