import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PERFILES, NOMBRES, GENERALES, AREAS, COLECCION_AREA, DE_SISTEMA, PLANILLA_AREAS, LEE, EDITA, SECCION_AREAS,
  puedeLeer, puedeEditar, puedeLeerPlanilla, planillasDe, leeArea, editaArea, edita, veSeccion, tabla, perfilNombre,
  RESERVADAS, SIN_CONSULTA, esReservada, leenRecibos, CONGELADAS, esCongelada, PROTEGIDAS, esProtegida,
  MAESTROS_SERVIDOR, FICHA_SERVIDOR, esMaestroServidor, puedeCrear,
} from '../lib/permisos.js';

const POR_AREA = PERFILES.filter((p) => !GENERALES.includes(p));
const COLECCIONES = [...Object.keys(COLECCION_AREA), ...DE_SISTEMA];

test('hay diez perfiles, cada uno con su nombre', () => {
  assert.equal(PERFILES.length, 10);
  assert.equal(perfilNombre('contador'), 'Contador');
  assert.equal(Object.keys(AREAS).includes('haberes'), true);
  PERFILES.forEach((p) => assert.ok(NOMBRES[p], p));
  assert.equal(perfilNombre('rrhh'), 'Recursos Humanos');
  assert.equal(perfilNombre('otro'), 'otro');
});

test('la tabla es coherente: áreas conocidas y nadie edita lo que no lee', () => {
  assert.deepEqual(Object.keys(LEE).sort(), [...POR_AREA].sort());
  assert.deepEqual(Object.keys(EDITA).sort(), [...POR_AREA].sort());
  POR_AREA.forEach((p) => {
    LEE[p].forEach((a) => assert.ok(AREAS[a], `${p} lee un área desconocida: ${a}`));
    EDITA[p].forEach((a) => assert.ok(LEE[p].includes(a), `${p} edita ${a} sin leerla`));
  });
  Object.values(COLECCION_AREA).forEach((a) => assert.ok(AREAS[a], a));
  Object.values(PLANILLA_AREAS).flat().forEach((a) => assert.ok(AREAS[a], a));
  Object.values(SECCION_AREAS).flat().forEach((a) => assert.ok(AREAS[a], a));
});

test('los perfiles generales conservan lo que tenían', () => {
  COLECCIONES.forEach((c) => {
    // los generales leen todo, salvo Consulta en las áreas con datos personales (haberes)
    GENERALES.forEach((p) => assert.equal(puedeLeer(p, c), !(p === 'consulta' && SIN_CONSULTA.includes(COLECCION_AREA[c])), `${p} lee ${c}`));
    assert.equal(puedeEditar('consulta', c), false, `consulta no edita ${c}`);
    assert.equal(puedeEditar('admin', c), true, `admin edita ${c}`);
    assert.equal(puedeEditar('gerencia', c), c !== 'config' && !PROTEGIDAS.includes(c), `gerencia y ${c}`); // lo protegido lo escribe el servidor
  });
  GENERALES.forEach((p) => {
    assert.equal(puedeLeerPlanilla(p, 'cualquier_planilla_nueva'), true);
    Object.keys(SECCION_AREAS).concat('adm-config', 'adm-hist').forEach((s) => assert.equal(veSeccion(p, s), true));
  });
});

test('un perfil por área no lee ni edita fuera de su área', () => {
  // Recursos Humanos: legajos sí; finanzas, tesorería y comercial no
  assert.equal(puedeLeer('rrhh', 'legajos'), true);
  assert.equal(puedeEditar('rrhh', 'legajos'), true);
  ['prestamos', 'lineas_credito', 'egresos', 'facturas', 'cheques', 'caja', 'cuentas_banco', 'clientes', 'proveedores', 'oportunidades', 'flota', 'proyectos'].forEach((c) => {
    assert.equal(puedeLeer('rrhh', c), false, `rrhh no lee ${c}`);
    assert.equal(puedeEditar('rrhh', c), false, `rrhh no edita ${c}`);
  });
  assert.equal(puedeLeer('rrhh', 'vencimientos'), true);
  assert.equal(puedeEditar('rrhh', 'vencimientos'), false);
  // nadie fuera de RRHH y los generales lee legajos
  POR_AREA.filter((p) => !['rrhh', 'contador'].includes(p)).forEach((p) => assert.equal(puedeLeer(p, 'legajos'), false, `${p} no lee legajos`));
  // Tesorería ve la deuda pero no la modifica; la caja histórica la leen Tesorería y Finanzas y ya no la carga nadie
  assert.equal(puedeLeer('tesoreria', 'planes_fin'), true);
  assert.equal(puedeEditar('tesoreria', 'planes_fin'), false);
  assert.equal(puedeLeer('tesoreria', 'caja'), true);
  assert.equal(puedeEditar('tesoreria', 'caja'), false);
  assert.equal(puedeLeer('finanzas', 'caja'), true);
  assert.equal(puedeEditar('finanzas', 'caja'), false);
  assert.equal(puedeEditar('finanzas', 'planes_fin'), true);
  // Comercial y Operaciones no ven pagos, planes de pago, caja ni lo retirado
  ['comercial', 'operaciones'].forEach((p) => ['egresos', 'cheques', 'prestamos', 'caja', 'cuentas_banco', 'facturas'].forEach((c) => assert.equal(puedeLeer(p, c), false, `${p} no lee ${c}`)));
  assert.equal(puedeEditar('comercial', 'clientes'), true);
  assert.equal(puedeEditar('operaciones', 'clientes'), false);
  assert.equal(puedeEditar('operaciones', 'flota'), true);
});

test('configuración, historial y avisos', () => {
  PERFILES.forEach((p) => {
    assert.equal(puedeLeer(p, 'config'), true);
    assert.equal(puedeEditar(p, 'config'), p === 'admin');
    assert.equal(puedeLeer(p, 'historial'), GENERALES.includes(p));
    assert.equal(puedeEditar(p, 'historial'), p !== 'consulta');
    assert.equal(puedeEditar(p, 'notif_estado'), p !== 'consulta');
    assert.equal(edita(p), p !== 'consulta');
  });
  assert.equal(puedeLeer('desconocido', 'config'), false);
  assert.equal(puedeEditar(undefined, 'clientes'), false);
  // una colección que no está en la tabla queda cerrada para los perfiles por área
  POR_AREA.forEach((p) => { assert.equal(puedeLeer(p, 'coleccion_nueva'), false); assert.equal(puedeEditar(p, 'coleccion_nueva'), false); });
  assert.equal(puedeEditar('gerencia', 'coleccion_nueva'), true);
});

test('planillas: cada perfil lee solo las de sus áreas, también cuando vienen partidas', () => {
  assert.equal(puedeLeerPlanilla('rrhh', 'ventas_netas'), false);
  assert.equal(puedeLeerPlanilla('rrhh', 'deudas_bancarias'), false);
  assert.equal(puedeLeerPlanilla('rrhh', 'drive_archivos'), true);
  assert.equal(puedeLeerPlanilla('rrhh', 'drive_archivos__3'), true);
  assert.equal(puedeLeerPlanilla('comercial', 'ventas_netas'), true);
  assert.equal(puedeLeerPlanilla('comercial', 'ventas_netas__2'), true);
  assert.equal(puedeLeerPlanilla('comercial', 'gastos_fijos'), false);
  assert.equal(puedeLeerPlanilla('comercial', 'deudas_bancarias'), false);
  assert.equal(puedeLeerPlanilla('operaciones', 'ventas_diarias'), true);
  assert.equal(puedeLeerPlanilla('operaciones', 'balance_2025'), false);
  assert.equal(puedeLeerPlanilla('tesoreria', 'planes_pago'), true);
  assert.equal(puedeLeerPlanilla('tesoreria', 'gastos_fijos'), true, 'los pagos de las planillas de gastos fijos se ven en Finanzas › Egresos');
  // las planillas de lo retirado (bancos, cheques, balance, proyectos) y las del estado de resultados quedan para los perfiles generales
  ['deudas_bancarias', 'lineas_bancarias', 'cheques', 'balance_2025', 'inversion_rubros', 'supuestos_propuesta', 'supuestos', 'volumenes', 'cajas_alvemem'].forEach((id) => {
    POR_AREA.forEach((p) => assert.equal(puedeLeerPlanilla(p, id), false, `${p} no lee la planilla ${id}`));
    GENERALES.forEach((p) => assert.equal(puedeLeerPlanilla(p, id), true));
  });
  POR_AREA.forEach((p) => assert.equal(puedeLeerPlanilla(p, 'planilla_desconocida'), false));
  assert.deepEqual(planillasDe('rrhh').sort(), ['drive_archivos', 'drive_carpetas']);
});

test('secciones: hacen falta todas las áreas que mezcla', () => {
  assert.equal(veSeccion('rrhh', 'rrhh-leg'), true);
  assert.equal(veSeccion('rrhh', 'rrhh-costo'), false);   // usa planillas reservadas a los perfiles generales
  assert.equal(veSeccion('rrhh', 'teso-prest'), false);
  assert.equal(veSeccion('rrhh', 'adm-venc'), true);
  assert.equal(veSeccion('rrhh', 'adm-fac'), false);
  assert.equal(veSeccion('tesoreria', 'teso-caja'), true);
  assert.equal(veSeccion('tesoreria', 'fin-egresos'), true);
  assert.equal(veSeccion('tesoreria', 'caja-ventas'), true);
  assert.equal(veSeccion('finanzas', 'caja-ventas'), false); // las ventas por turno son de Tesorería y Operaciones
  assert.equal(veSeccion('tesoreria', 'pry-tablero'), false);
  assert.equal(veSeccion('comercial', 'adm-cli'), true);
  assert.equal(veSeccion('comercial', 'ven-res'), true);
  assert.equal(veSeccion('comercial', 'fin-ctas'), false);
  assert.equal(veSeccion('finanzas', 'ven-res'), false); // el resumen sale de las ventas por turno, que Finanzas no lee
  assert.equal(veSeccion('finanzas', 'teso-caja'), true); // la caja histórica sigue a la vista de quien la leía
  assert.equal(veSeccion('finanzas', 'com-precios'), true);
  assert.equal(veSeccion('rrhh', 'com-precios'), false);
  // ventas especiales: hace falta leer las ventas y los clientes
  ['tesoreria', 'operaciones', 'comercial'].forEach((p) => assert.equal(veSeccion(p, 'ven-esp'), true, p));
  ['finanzas', 'administracion', 'rrhh', 'contador'].forEach((p) => assert.equal(veSeccion(p, 'ven-esp'), false, p));
  // lo que se unió en Ventas ya no es una sección propia (las direcciones viejas llevan a la nueva: src/erp/erp.js)
  ['ope-per', 'ope-res', 'ope-tablero', 'com-ventas'].forEach((s) => assert.equal(s in SECCION_AREAS, false, s));
  POR_AREA.forEach((p) => {
    assert.equal(veSeccion(p, 'adm-notif'), true);
    assert.equal(veSeccion(p, 'adm-config'), false);
    assert.equal(veSeccion(p, 'adm-hist'), false);
    assert.ok(Object.keys(SECCION_AREAS).some((s) => s !== 'adm-notif' && veSeccion(p, s)), `${p} ve al menos una sección`);
  });
});

test('ventas por turno: las cargan Tesorería y Operaciones; Comercial las lee', () => {
  assert.equal(COLECCION_AREA.ventas_fisicas, 'ventas');
  const lee = PERFILES.filter((p) => puedeLeer(p, 'ventas_fisicas')), carga = PERFILES.filter((p) => puedeEditar(p, 'ventas_fisicas'));
  assert.deepEqual(lee, ['admin', 'gerencia', 'consulta', 'tesoreria', 'operaciones', 'comercial']);
  assert.deepEqual(carga, ['admin', 'gerencia', 'tesoreria', 'operaciones']);
  // Tesorería gana las cantidades por turno, no el resto de Operaciones ni lo demás de Comercial
  assert.equal(puedeLeer('tesoreria', 'flota'), false);
  assert.equal(puedeLeer('tesoreria', 'ordenes_trabajo'), false);
  assert.equal(puedeLeer('tesoreria', 'oportunidades'), false);
  assert.equal(puedeLeer('tesoreria', 'tienda'), false);
  assert.equal(veSeccion('tesoreria', 'teso-caja'), true);
  // Operaciones y Comercial siguen viendo las ventas (ahora en Ventas › Resumen de ventas)
  assert.equal(veSeccion('operaciones', 'ven-res'), true);
  assert.equal(veSeccion('comercial', 'ven-res'), true);
  assert.equal(veSeccion('comercial', 'ven-esp'), true);
  // …pero Comercial no ve los cierres de turno (efectivo, diferencias, responsable), ni la pantalla donde se cierran
  assert.equal(veSeccion('comercial', 'caja-ventas'), false);
  assert.equal(puedeLeer('comercial', 'turnos_cierre'), false);
  assert.equal(puedeLeer('comercial', 'ventas_fisicas'), true);
  assert.equal(puedeLeer('comercial', 'ventas_especiales'), true);
  ['tesoreria', 'operaciones', 'admin', 'gerencia', 'consulta'].forEach((p) => { assert.equal(puedeLeer(p, 'turnos_cierre'), true, p); assert.equal(veSeccion(p, 'caja-ventas'), true, p); });
  assert.equal(veSeccion('operaciones', 'teso-caja'), false);
  assert.equal(puedeEditar('comercial', 'ventas_fisicas'), false);
  // la configuración de la exigencia (config/turnos) es del Administrador
  assert.deepEqual(PERFILES.filter((p) => puedeEditar(p, 'config')), ['admin']);
});

test('la tabla para mostrar marca lectura y edición', () => {
  const t = Object.fromEntries(tabla().map((f) => [f.perfil, f.areas]));
  assert.equal(t.admin.rrhh, 'edita');
  assert.equal(t.consulta.rrhh, 'lee');
  assert.equal(t.rrhh.rrhh, 'edita');
  assert.equal(t.rrhh.deuda, '');
  assert.equal(t.tesoreria.deuda, 'lee');
  assert.equal(t.finanzas.docs, 'lee'); // Drive no se edita desde la pantalla
  assert.equal('resultados' in t.finanzas || 'pry' in t.finanzas, false, 'las áreas retiradas ya no figuran');
  assert.ok(editaArea('gerencia', 'teso') && leeArea('consulta', 'teso'));
  // la caja histórica la escribe solo el servidor: en la tabla nadie figura como que la «carga»
  assert.deepEqual([...new Set(PERFILES.map((p) => t[p].teso))].sort(), ['', 'lee']);
  assert.equal(t.tesoreria.ventas, 'edita');
  // los cierres los escribe el servidor a pedido de quien carga las ventas por turno: esos figuran como que los «cargan»
  assert.equal(t.tesoreria.cierres, 'edita');
  assert.equal(t.operaciones.cierres, 'edita');
  assert.equal(t.consulta.cierres, 'lee');
  assert.equal(t.comercial.cierres, '');
  assert.equal(t.comercial.ventas, 'lee');
});

test('Contador: entra solo a RRHH, lee los legajos y carga los recibos de haberes', () => {
  assert.deepEqual(LEE.contador, ['rrhh', 'haberes']);
  assert.deepEqual(EDITA.contador, ['haberes']);
  assert.equal(puedeLeer('contador', 'legajos'), true);
  assert.equal(puedeEditar('contador', 'legajos'), false, 'no modifica legajos');
  assert.equal(puedeLeer('contador', 'recibos'), true);
  assert.equal(puedeEditar('contador', 'recibos'), true);
  // fuera de RRHH no ve nada: ni pagos, ni deuda, ni caja, ni terceros, ni vencimientos, ni documentos
  Object.keys(COLECCION_AREA).filter((c) => !['rrhh', 'haberes'].includes(COLECCION_AREA[c])).forEach((c) => {
    assert.equal(puedeLeer('contador', c), false, `contador no lee ${c}`);
    assert.equal(puedeEditar('contador', c), false, `contador no edita ${c}`);
  });
  assert.equal(puedeLeer('contador', 'historial'), false);
  assert.equal(puedeEditar('contador', 'config'), false);
  assert.deepEqual(planillasDe('contador'), [], 'ninguna planilla, tampoco Drive');
  assert.deepEqual(Object.keys(SECCION_AREAS).filter((s) => veSeccion('contador', s)).sort(), ['adm-notif', 'rrhh-cumple', 'rrhh-leg', 'rrhh-tablero']);
});

test('haberes: los recibos los leen Contador, Recursos Humanos, Gerencia y Administrador; Consulta no', () => {
  assert.equal(COLECCION_AREA.recibos, 'haberes');
  assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, 'recibos')), ['admin', 'gerencia', 'rrhh', 'contador']);
  assert.deepEqual(leenRecibos(), ['admin', 'gerencia', 'rrhh', 'contador']);
  assert.deepEqual(PERFILES.filter((p) => puedeEditar(p, 'recibos')), ['admin', 'gerencia', 'rrhh', 'contador'], 'los cargan el Contador y Recursos Humanos (decisión del dueño, 17/12/2026)');
  assert.equal(leeArea('consulta', 'haberes'), false);
  assert.equal(leeArea('consulta', 'rrhh'), true, 'Consulta sigue leyendo los legajos');
});

test('espacio reservado: se entra con la habilitación individual, no por perfil', () => {
  assert.deepEqual(RESERVADAS, ['black_cheques', 'black_historial']);
  RESERVADAS.forEach((c) => {
    assert.equal(esReservada(c), true);
    PERFILES.forEach((p) => {
      assert.equal(puedeLeer(p, c), false, `${p} sin habilitación no lee ${c}`);
      assert.equal(puedeEditar(p, c), false, `${p} sin habilitación no edita ${c}`);
      assert.equal(puedeLeer(p, c, true), true, `${p} con habilitación lee ${c}`);
      assert.equal(puedeEditar(p, c, true), p !== 'consulta', `${p} con habilitación y ${c}`);
    });
    assert.equal(puedeLeer('desconocido', c, true), false);
  });
  // la habilitación no abre nada más
  assert.equal(puedeLeer('rrhh', 'prestamos', true), false);
});

test('lo retirado queda congelado: solo lo leen los perfiles generales y solo el Administrador lo escribe (para restaurar un respaldo)', () => {
  assert.deepEqual([...CONGELADAS].sort(), ['bancos', 'cheques', 'cheques_estado', 'conciliacion', 'cuentas_banco', 'extracto_mov', 'extractos', 'lineas_credito', 'oportunidades', 'prestamos', 'proyectos']);
  CONGELADAS.forEach((c) => {
    assert.equal(esCongelada(c), true);
    assert.equal(c in COLECCION_AREA, false, `${c} ya no pertenece a ningún área`);
    PERFILES.forEach((p) => {
      assert.equal(puedeLeer(p, c), GENERALES.includes(p), `${p} y la lectura de ${c}`);
      assert.equal(puedeEditar(p, c), p === 'admin', `${p} y la escritura de ${c}`);
    });
  });
  // ya no existen las áreas ni las secciones de lo retirado
  assert.equal('resultados' in AREAS || 'pry' in AREAS, false);
  ['teso-dash', 'teso-bancos', 'teso-prest', 'teso-acu', 'teso-vn', 'teso-cal', 'fin-chcal', 'caja-bancos', 'caja-ext', 'fin-tablero', 'fin-resultados', 'est-comp', 'pry-tablero', 'pry-roi', 'rep-met', 'dash-resultados', 'com-opor', 'com-tablero']
    .forEach((s) => { assert.equal(s in SECCION_AREAS, false, s); POR_AREA.forEach((p) => assert.equal(veSeccion(p, s), false, `${p} no ve ${s}`)); });
});

test('Clientes y Proveedores: la ficha se da de alta por el servidor; el resto de la colección se sigue editando', () => {
  assert.deepEqual(MAESTROS_SERVIDOR, ['clientes', 'proveedores']);
  ['razon_social', 'cuit', 'cuit_n', 'condicion_iva', 'cbu', 'alias', 'titular', 'cbu_historial', 'datos_bancarios'].forEach((c) => assert.equal(FICHA_SERVIDOR.includes(c), true, c));
  MAESTROS_SERVIDOR.forEach((c) => {
    assert.equal(esMaestroServidor(c), true);
    PERFILES.forEach((p) => {
      assert.equal(puedeCrear(p, c), p === 'admin', `${p} y el alta directa de ${c}`); // el Administrador, para restaurar un respaldo
      assert.equal(puedeEditar(p, c), editaArea(p, 'terceros'), `${p} y la edición de ${c}`);
    });
  });
  // en las demás colecciones crear y editar siguen siendo lo mismo
  ['egresos', 'ordenes_compra', 'seguros', 'legajos'].forEach((c) => PERFILES.forEach((p) => assert.equal(puedeCrear(p, c), puedeEditar(p, c), `${p} y ${c}`)));
  assert.equal(esMaestroServidor('egresos'), false);
  // menús propios: Clientes y Proveedores los ve quien lee el área; «Sin vincular» pide además pagos y administración
  assert.equal(veSeccion('comercial', 'adm-cli'), true);
  assert.equal(veSeccion('comercial', 'adm-prov'), true);
  assert.equal(veSeccion('comercial', 'prov-pend'), false);
  assert.equal(veSeccion('administracion', 'prov-pend'), true);
  assert.equal(veSeccion('tesoreria', 'prov-pend'), true);
  assert.equal(veSeccion('rrhh', 'adm-cli'), false);
});

test('precios de cartel: los carga Comercial; los lee quien carga los turnos', () => {
  assert.equal(COLECCION_AREA.precios, 'cartel');
  assert.deepEqual(PERFILES.filter((p) => puedeEditar(p, 'precios')), ['admin', 'gerencia', 'comercial']);
  assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, 'precios')), ['admin', 'gerencia', 'consulta', 'administracion', 'finanzas', 'tesoreria', 'operaciones', 'comercial']);
  // todo el que carga ventas por turno lee el precio de cartel (es el precio que propone el formulario)
  PERFILES.filter((p) => puedeEditar(p, 'ventas_fisicas')).forEach((p) => assert.equal(puedeLeer(p, 'precios'), true, p));
});

test('colecciones protegidas: se leen por área y desde la pantalla no se escriben', () => {
  assert.deepEqual(PROTEGIDAS, ['caja', 'turnos_cierre', 'ventas_especiales']);
  PROTEGIDAS.forEach((c) => {
    assert.equal(esProtegida(c), true);
    assert.ok(COLECCION_AREA[c], `${c} tiene área de lectura`);
    // solo el Administrador conserva la escritura (para restaurar un respaldo); cierres y ventas especiales los escribe el servidor
    assert.deepEqual(PERFILES.filter((p) => puedeEditar(p, c)), ['admin'], c);
    PERFILES.forEach((p) => assert.equal(puedeLeer(p, c), leeArea(p, COLECCION_AREA[c]), `${p} lee ${c}`));
  });
  // las ventas especiales las ve quien ve las ventas por turno; los cierres, los mismos menos Comercial
  assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, 'ventas_especiales')), PERFILES.filter((p) => puedeLeer(p, 'ventas_fisicas')));
  assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, 'turnos_cierre')), PERFILES.filter((p) => puedeLeer(p, 'ventas_fisicas') && p !== 'comercial'));
  // nadie lee los cierres sin leer las ventas por turno, y todo el que carga ventas por turno lee los cierres (los cierra por el servidor)
  PERFILES.forEach((p) => { if (leeArea(p, 'cierres')) assert.ok(leeArea(p, 'ventas'), p); if (editaArea(p, 'ventas')) assert.ok(leeArea(p, 'cierres'), p); });
  assert.equal(esProtegida('ventas_fisicas'), false);
  assert.equal(PROTEGIDAS.some(esCongelada), false);
});
