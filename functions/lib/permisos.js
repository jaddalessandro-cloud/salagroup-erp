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
 * Siete perfiles por área leen y editan solo lo que figura en LEE y EDITA (el décimo, Contador, entra solo a RRHH:
 * lee los legajos y carga los recibos de haberes, que también puede cargar Recursos Humanos).
 *
 * Aparte de los perfiles hay una habilitación reservada, por persona (marca «reservado» en la credencial):
 * las colecciones de RESERVADAS se leen solo con esa marca, sea cual sea el perfil, y no se escriben desde la pantalla:
 * las escribe solo el servidor (functions/black.js), que vuelve a exigir la marca.
 *
 * Lo que se retiró del ERP (bancos, préstamos, cheques, extractos, Proyectos y Oportunidades: ahora se llevan en GSala
 * Finanzas o dejaron de usarse) queda en CONGELADAS: sin pantalla, lo leen solo los perfiles generales y no se escribe
 * (el Administrador conserva la escritura únicamente para restaurar un respaldo).
 */
export const PERFILES = ['admin', 'gerencia', 'consulta', 'administracion', 'finanzas', 'tesoreria', 'rrhh', 'operaciones', 'comercial', 'contador'];
export const NOMBRES = {
  admin: 'Administrador', gerencia: 'Gerencia', consulta: 'Consulta', administracion: 'Administración', finanzas: 'Finanzas',
  tesoreria: 'Tesorería', rrhh: 'Recursos Humanos', operaciones: 'Operaciones', comercial: 'Comercial', contador: 'Contador',
};
export const GENERALES = ['admin', 'gerencia', 'consulta'];

/** Áreas de datos, en el orden en que se muestran. */
export const AREAS = {
  deuda: 'Planes de pago',
  pagos: 'Gastos, compras, pagos y cobros',
  compb: 'Comprobantes B',
  teso: 'Caja histórica',
  adm: 'Administración: seguros, contratos, trámites y habilitaciones',
  terceros: 'Clientes y proveedores',
  com: 'Tienda y planillas de ventas',
  cartel: 'Precios de cartel',
  ventas: 'Ventas por turno y ventas especiales',
  cierres: 'Cierres de turno',
  ope: 'Órdenes de trabajo y flota',
  rrhh: 'Recursos humanos',
  haberes: 'Recibos de haberes',
  docs: 'Documentos de Drive',
};

/** Colección de la base (data/erp/<colección>) → área. */
export const COLECCION_AREA = {
  vencimientos: 'adm', contratos: 'adm', societaria: 'adm', seguros: 'adm', tramites: 'adm',
  habilitaciones: 'adm', // habilitaciones y normativa, un permiso por estación (fase 7): las escribe el servidor
  egresos: 'pagos', pagos_prov: 'pagos', cuentas: 'pagos', facturas: 'pagos', ordenes_compra: 'pagos',
  recepciones: 'pagos', cobros: 'pagos', // recepciones de mercadería y cobros a clientes (fase 5): los escribe el servidor
  gastos_b: 'compb', // lo B (sin comprobante fiscal): solo Administrador y Gerencia, y lo escribe el servidor
  proveedores: 'terceros', clientes: 'terceros',
  planes_fin: 'deuda', plan_cuotas: 'deuda',
  caja: 'teso',
  tienda: 'com',
  precios: 'cartel', // precio de cartel por estación y producto: lo carga Comercial; lo leen también quienes cargan los turnos
  flota: 'ope', ordenes_trabajo: 'ope', // las escribe el servidor (fase 7: functions/operativo.js); mantenimientos quedó congelada (cada uno pasó a ser una orden)
  ventas_fisicas: 'ventas', // cantidades vendidas y carga por turno: la cargan Tesorería y Operaciones
  turnos_cierre: 'cierres', // cierre de cada turno (responsable, cobros por medio, efectivo, diferencia y estado): lo escribe el servidor. Área propia: Comercial ve las ventas pero no los cierres
  ventas_especiales: 'ventas', // ventas a precio distinto del de cartel: las escribe el servidor
  legajos: 'rrhh',
  recibos: 'haberes', // recibos de haberes (fase 8): los cargan el Contador y Recursos Humanos, y los escribe el servidor (functions/haberes.js)
  haberes_periodos: 'haberes', // período de haberes cerrado o reabierto, y el día del aviso de faltantes: lo escribe el servidor
  haberes_totales: 'pagos', // totales de haberes por estación y mes, sin nombres: los calcula el servidor; los ve quien ve Gastos
};
/**
 * Colecciones congeladas: las nueve bancarias, que pasan a GSala Finanzas, y Proyectos (fase 2 de la reingeniería), y
 * Oportunidades, cuya pantalla se retiró en la fase 4 (lo cargado se conserva), y Mantenimientos (fase 7): cada uno pasó a ser
 * una orden de trabajo con el mismo código; el original queda congelado, marcado con la orden que lo reemplaza.
 * No tienen área: las leen solo los perfiles generales y ninguna pantalla las escribe. Siguen en el respaldo diario.
 */
export const CONGELADAS = ['prestamos', 'lineas_credito', 'bancos', 'cuentas_banco', 'extractos', 'extracto_mov', 'conciliacion', 'cheques', 'cheques_estado', 'proyectos', 'oportunidades', 'mantenimientos'];
export const esCongelada = (col) => CONGELADAS.includes(col);
/**
 * Colecciones protegidas (fase 3 de la reingeniería): se leen por área, pero desde la pantalla no se escriben.
 *   caja               movimientos de caja ya cargados: quedan de consulta (Ventas › Caja histórica); el efectivo se rinde en el cierre del turno
 *   turnos_cierre      lo escribe el servidor (cerrarTurno, reabrirTurno, revisarTurno), que hace las cuentas y aplica la tolerancia
 *   ventas_especiales  las escribe el servidor (guardarVentaEspecial, anularVentaEspecial), que valida los litros contra el turno
 *   facturas, egresos, pagos_prov, cobros, ordenes_compra, recepciones y gastos_b (fase 5): el libro de comprobantes, los gastos, los pagos,
 *                      los cobros y las compras los escribe el servidor (functions/libro.js), que controla que un comprobante no se repita,
 *                      que cada compra cree un solo gasto y que pagar no cree otro
 *   seguros, habilitaciones, ordenes_trabajo, flota y vencimientos (fase 7): los escribe el servidor (functions/operativo.js), que crea las
 *                      cuotas de cada póliza y el gasto de una orden terminada, controla que un dominio o una póliza no se repitan y lleva el
 *                      historial de asignaciones; los vencimientos cargados a mano quedan de consulta y solo se revisan (vincular o explicar)
 * El Administrador conserva la escritura únicamente para restaurar un respaldo.
 */
export const PROTEGIDAS = ['caja', 'turnos_cierre', 'ventas_especiales', 'facturas', 'egresos', 'pagos_prov', 'cobros', 'ordenes_compra', 'recepciones', 'gastos_b', 'seguros', 'habilitaciones', 'ordenes_trabajo', 'flota', 'vencimientos', 'recibos', 'haberes_periodos', 'haberes_totales'];
export const esProtegida = (col) => PROTEGIDAS.includes(col);
/**
 * Maestros de clientes y de proveedores (fase 4 de la reingeniería): la ficha la guarda el servidor (guardarTercero), que revisa el
 * dígito verificador del CUIT, que no se repita y quién cambia los datos para transferir. Desde la pantalla no se da de alta una ficha
 * ni se le cambian los campos de FICHA_SERVIDOR; el resto (gestiones, notas, adjuntos, límite de crédito, dar de baja) se sigue
 * escribiendo por área. El Administrador conserva la escritura directa únicamente para restaurar un respaldo.
 */
export const MAESTROS_SERVIDOR = ['clientes', 'proveedores', 'planes_fin'];
/* planes_fin (fase 5): el alta de un plan de pago también pasa por el servidor (guardarPlan), que exige que el acreedor sea el fisco o un
   proveedor del maestro y rechaza un banco; después, desde la pantalla, se pagan y se reprograman sus cuotas, pero no se le cambia el acreedor. */
export const FICHA_SERVIDOR = ['razon_social', 'cuit', 'cuit_n', 'condicion_iva', 'cbu', 'alias', 'titular', 'cbu_historial', 'datos_bancarios', 'acreedor', 'acreedor_tipo', 'banco'];
export const esMaestroServidor = (col) => MAESTROS_SERVIDOR.includes(col);
/** Colecciones de funcionamiento del sistema, con reglas propias (ver puedeLeer y puedeEditar). */
export const DE_SISTEMA = ['config', 'notif_estado', 'historial'];
/** Áreas con datos personales que el perfil Consulta no lee, aunque sea general. */
/** Lo B tampoco lo lee Consulta: lo ven y lo cargan solo Administrador y Gerencia (decisión de la dirección). */
export const SIN_CONSULTA = ['haberes', 'compb'];
/** Colecciones del espacio reservado (Black Edition): se leen solo con la habilitación individual, no por perfil; las escribe solo el servidor. */
export const RESERVADAS = ['black_cheques', 'black_historial'];
export const esReservada = (col) => RESERVADAS.includes(col);
/**
 * Perfiles que no abren ni suben los adjuntos comunes (carpeta «adjuntos» de Storage), ni siquiera con la dirección exacta.
 * El Contador ve solo RRHH: los legajos (sin los adjuntos personales, como el DNI o los exámenes médicos) y los recibos,
 * que tienen su carpeta propia.
 */
export const SIN_ADJUNTOS = ['contador'];
/** Perfiles que entran directo a RRHH, sin Inicio (el tablero general) ni otros menús. */
export const SOLO_RRHH = ['contador'];
/** Perfiles que abren los archivos de recibos de haberes (carpeta propia en Storage). */
export const leenRecibos = () => PERFILES.filter((p) => leeArea(p, 'haberes'));

/** Planilla importada (datasets/<id>) → áreas que la usan. Alcanza con leer una de ellas. Lo que no figura acá lo ven solo los perfiles generales. */
export const PLANILLA_AREAS = {
  ventas_netas: ['com'], costos_litro: ['com'],
  gastos_fijos: ['pagos'], gastos_empresas: ['pagos'], // los pagos de las planillas de gastos fijos se muestran en Gastos › Todos los gastos
  ventas_diarias: ['ope'], diario_alvemem: ['ope'], ventas_ypf_puntos: ['com', 'ope'],
  planes_pago: ['deuda'],
  drive_carpetas: ['docs'], drive_archivos: ['docs'],
};

/** Qué áreas lee cada perfil por área. */
export const LEE = {
  administracion: ['deuda', 'pagos', 'teso', 'adm', 'terceros', 'com', 'cartel', 'docs'],
  finanzas: ['deuda', 'pagos', 'teso', 'adm', 'terceros', 'com', 'cartel', 'docs'],
  tesoreria: ['deuda', 'pagos', 'teso', 'ventas', 'cierres', 'cartel', 'adm', 'terceros', 'docs'], // lee el precio de cartel para cargar los turnos
  rrhh: ['rrhh', 'haberes', 'adm', 'docs'],
  operaciones: ['ope', 'ventas', 'cierres', 'adm', 'terceros', 'com', 'cartel', 'docs'],
  comercial: ['com', 'cartel', 'terceros', 'ope', 'ventas', 'docs'], // ve las ventas (Resumen y ventas especiales), no los cierres de turno
  contador: ['rrhh', 'haberes'],
};
/** Qué áreas edita cada perfil por área (siempre dentro de lo que lee). */
export const EDITA = {
  administracion: ['adm', 'pagos', 'terceros'],
  finanzas: ['deuda', 'pagos', 'terceros'],
  tesoreria: ['ventas', 'pagos', 'terceros'], // la caja histórica no se carga más: el efectivo se rinde en el cierre del turno
  rrhh: ['rrhh', 'haberes'],
  operaciones: ['ope', 'ventas'],
  comercial: ['com', 'cartel', 'terceros'],
  contador: ['haberes'],
};

export const perfilNombre = (p) => NOMBRES[p] || p || '—';
export const esGeneral = (p) => GENERALES.includes(p);

/** ¿El perfil lee esta área? */
export const leeArea = (perfil, area) => (esGeneral(perfil) && !(perfil === 'consulta' && SIN_CONSULTA.includes(area))) || (LEE[perfil] || []).includes(area);
/** ¿El perfil edita esta área? */
export const editaArea = (perfil, area) => perfil === 'admin' || perfil === 'gerencia' || (EDITA[perfil] || []).includes(area);
/** ¿El perfil carga o modifica algún dato? (Consulta no.) */
export const edita = (perfil) => PERFILES.includes(perfil) && perfil !== 'consulta';

/** ¿El perfil lee los registros de esta colección? */
export function puedeLeer(perfil, col, reservado = false) {
  if (!PERFILES.includes(perfil)) return false;
  if (esReservada(col)) return reservado === true;
  if (col === 'config' || col === 'notif_estado') return true;
  if (col === 'historial' || esCongelada(col)) return esGeneral(perfil);
  const area = COLECCION_AREA[col];
  return area ? leeArea(perfil, area) : esGeneral(perfil);
}
/** ¿El perfil da de alta y modifica registros de esta colección? */
export function puedeEditar(perfil, col, reservado = false) {
  if (!edita(perfil)) return false;
  if (esReservada(col)) return false; // el espacio reservado lo escribe solo el servidor (functions/black.js)
  if (col === 'config' || esCongelada(col) || esProtegida(col)) return perfil === 'admin'; // lo congelado y lo protegido solo se escriben para restaurar un respaldo
  if (col === 'historial' || col === 'notif_estado') return true; // historial: solo agregar, a nombre propio (lo exigen las reglas)
  const area = COLECCION_AREA[col];
  return area ? editaArea(perfil, area) : (perfil === 'admin' || perfil === 'gerencia');
}
/** ¿El perfil da de alta registros de esta colección escribiendo directo en la base? (las fichas de los maestros las da de alta el servidor) */
export const puedeCrear = (perfil, col, reservado = false) => puedeEditar(perfil, col, reservado) && (!esMaestroServidor(col) || perfil === 'admin');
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
 * Ventas reúne lo que antes estaba en Caja, Operativo › Operación del período, Comercial › Ventas, Precios y Tienda.
 * Clientes y Proveedores son menús propios desde la fase 4 (antes, Comercial › Clientes y Administración › Proveedores).
 */
export const SECCION_AREAS = {
  'gas-res': ['pagos'], 'fin-egresos': ['pagos'], 'fin-planes': ['deuda'], 'gas-comp': ['pagos'], // Gastos: Resumen · Todos los gastos · Planes de pago · Comprobantes A y B
  'compras-oc': ['pagos'], 'compras-rec': ['pagos'], 'compras-pagos': ['pagos', 'terceros'], 'compras-pend': ['pagos', 'terceros'], // Compras y Pagos
  'adm-fac': ['pagos', 'terceros'], 'fac-notas': ['pagos', 'terceros'], 'fac-pend': ['pagos', 'terceros'], // Facturación (comprobantes emitidos)
  'cli-ctas': ['pagos', 'terceros'], 'prov-ctas': ['pagos', 'terceros'], // cuentas corrientes de clientes y de proveedores
  'caja-ventas': ['ventas', 'cierres'], 'ven-esp': ['ventas', 'terceros'], 'ven-res': ['ventas'], 'com-precios': ['cartel'], 'com-tienda': ['com'], 'teso-caja': ['teso'],
  'adm-prov': ['terceros'],
  'adm-soc': ['adm'], 'adm-con': ['adm'], 'adm-seg': ['adm', 'terceros'], 'adm-hab': ['adm'], 'adm-venc': ['adm'], // Administración (fase 7): Seguros elige la compañía del maestro de proveedores
  'ot-tablero': ['ope'], 'ot-ordenes': ['ope'], // Órdenes de Trabajo
  'flota-unid': ['ope'], 'flota-venc': ['ope'], 'flota-mant': ['ope'], // Flota y Vehículos
  'adm-cli': ['terceros'], // Clientes, con el tablero comercial arriba de la lista (la cartera por segmentos)
  'prov-pend': ['terceros', 'pagos', 'adm'], // «Sin vincular»: cruza órdenes de compra y egresos (pagos) y pólizas (adm) contra los proveedores
  'rrhh-tablero': ['rrhh'], 'rrhh-leg': ['rrhh'], 'rrhh-cumple': ['rrhh'], 'rrhh-costo': ['rrhh', 'haberes'], // Costo laboral (fase 8): sale de los recibos
  'docs-drive': ['docs'],
  'adm-notif': [],
};
/** ¿El perfil ve esta sección? */
export function veSeccion(perfil, sub) {
  if (!PERFILES.includes(perfil)) return false;
  if (SOLO_RRHH.includes(perfil)) return String(sub).startsWith('rrhh-') && (SECCION_AREAS[sub] || ['x']).every((a) => leeArea(perfil, a)); // el Contador: solo RRHH (ni la Configuración de avisos)
  const areas = SECCION_AREAS[sub];
  // los perfiles generales ven todo salvo una sección armada con un área que no leen (Consulta no ve Costo laboral: sale de los recibos)
  if (esGeneral(perfil)) return !areas || areas.every((a) => leeArea(perfil, a));
  return !!areas && areas.every((a) => leeArea(perfil, a));
}

/** Un área cuyas colecciones escribe solo el servidor (la caja histórica) no la carga nadie: en la tabla figura como «Ve». */
const soloServidor = (a) => { const cols = Object.keys(COLECCION_AREA).filter((c) => COLECCION_AREA[c] === a); return cols.length > 0 && cols.every(esProtegida); };
/** Áreas que escribe el servidor a pedido de quien carga otra: los turnos los cierra quien carga las ventas por turno (cerrarTurno lo exige). */
export const POR_SERVIDOR = { cierres: 'ventas', compb: 'compb', ope: 'ope', haberes: 'haberes' }; // recibos (fase 8): los escribe el servidor a pedido de quien edita haberes // // órdenes y flota (fase 7): las escribe el servidor a pedido de quien edita el área // lo B lo carga el servidor a pedido de quien lo edita (Administrador y Gerencia)
const cargaArea = (p, a) => (POR_SERVIDOR[a] ? leeArea(p, a) && editaArea(p, POR_SERVIDOR[a]) : editaArea(p, a) && a !== 'docs' && !soloServidor(a));
/** Tabla perfil × área para mostrar y documentar: 'edita', 'lee' o ''. */
export const tabla = () => PERFILES.map((p) => ({
  perfil: p, nombre: NOMBRES[p],
  areas: Object.fromEntries(Object.keys(AREAS).map((a) => [a, cargaArea(p, a) ? 'edita' : leeArea(p, a) ? 'lee' : ''])),
}));
