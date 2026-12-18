import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PERFILES, NOMBRES, GENERALES, AREAS, COLECCION_AREA, DE_SISTEMA, PLANILLA_AREAS, LEE, EDITA, SECCION_AREAS,
  puedeLeer, puedeEditar, puedeLeerPlanilla, planillasDe, leeArea, editaArea, edita, veSeccion, tabla, perfilNombre,
  RESERVADAS, SIN_CONSULTA, esReservada, leenRecibos, CONGELADAS, esCongelada, PROTEGIDAS, esProtegida,
  MAESTROS_SERVIDOR, FICHA_SERVIDOR, esMaestroServidor, puedeCrear, POR_SERVIDOR, SIN_ADJUNTOS, SOLO_RRHH,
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
    // los generales leen todo, salvo Consulta en las áreas con datos personales (haberes) y en lo B (compb)
    GENERALES.forEach((p) => assert.equal(puedeLeer(p, c), !(p === 'consulta' && SIN_CONSULTA.includes(COLECCION_AREA[c])), `${p} lee ${c}`));
    assert.equal(puedeEditar('consulta', c), false, `consulta no edita ${c}`);
    assert.equal(puedeEditar('admin', c), true, `admin edita ${c}`);
    assert.equal(puedeEditar('gerencia', c), c !== 'config' && !PROTEGIDAS.includes(c), `gerencia y ${c}`); // lo protegido lo escribe el servidor
  });
  GENERALES.forEach((p) => {
    assert.equal(puedeLeerPlanilla(p, 'cualquier_planilla_nueva'), true);
    // todas las secciones, salvo Costo laboral para Consulta (sale de los recibos, que Consulta no lee; fase 8)
    Object.keys(SECCION_AREAS).concat('adm-config', 'adm-hist').forEach((s) => assert.equal(veSeccion(p, s), !(p === 'consulta' && s === 'rrhh-costo'), `${p} ve ${s}`));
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
  assert.equal(editaArea('operaciones', 'ope'), true);
  assert.equal(puedeEditar('operaciones', 'flota'), false, 'la flota la escribe el servidor (fase 7)');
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
  assert.equal(puedeLeerPlanilla('tesoreria', 'gastos_fijos'), true, 'los pagos de las planillas de gastos fijos se ven en Gastos › Todos los gastos');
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
  assert.equal(veSeccion('rrhh', 'rrhh-costo'), true);    // fase 8: sale de los recibos (rrhh + haberes)
  assert.equal(veSeccion('consulta', 'rrhh-costo'), false); // Consulta no lee los recibos, de donde sale el costo laboral (fase 8)
  assert.equal(veSeccion('administracion', 'rrhh-costo'), false);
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
  assert.equal('fin-ctas' in SECCION_AREAS, false, 'las cuentas corrientes pasaron a Clientes y a Proveedores (cli-ctas y prov-ctas)');
  assert.equal(veSeccion('comercial', 'fin-ctas'), false);
  assert.equal(veSeccion('comercial', 'cli-ctas'), false, 'Comercial lee los clientes, pero no los comprobantes ni los cobros');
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
    assert.equal(veSeccion(p, 'adm-notif'), p !== 'contador'); // el Contador ve solo RRHH (fase 8)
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
  // gastos, compras, pagos y cobros: los cargan quienes editan el área (por el servidor); el resto de los que la leen, la ve
  ['admin', 'gerencia', 'administracion', 'finanzas', 'tesoreria'].forEach((p) => assert.equal(t[p].pagos, 'edita', p));
  assert.equal(t.consulta.pagos, 'lee');
  ['rrhh', 'operaciones', 'comercial', 'contador'].forEach((p) => assert.equal(t[p].pagos, '', p));
  // planes de pago: los edita Finanzas; Administración y Tesorería los ven
  assert.deepEqual(PERFILES.filter((p) => t[p].deuda === 'edita'), ['admin', 'gerencia', 'finanzas']);
  assert.deepEqual(PERFILES.filter((p) => t[p].deuda === 'lee'), ['consulta', 'administracion', 'tesoreria']);
  // todas las áreas figuran en la tabla de cada perfil
  tabla().forEach((f) => assert.deepEqual(Object.keys(f.areas), Object.keys(AREAS), f.perfil));
});

test('Contador: entra solo a RRHH, lee los legajos y carga los recibos de haberes', () => {
  assert.deepEqual(LEE.contador, ['rrhh', 'haberes']);
  assert.deepEqual(EDITA.contador, ['haberes']);
  assert.equal(puedeLeer('contador', 'legajos'), true);
  assert.equal(puedeEditar('contador', 'legajos'), false, 'no modifica legajos');
  assert.equal(puedeLeer('contador', 'recibos'), true);
  assert.equal(puedeEditar('contador', 'recibos'), false, 'los recibos los escribe el servidor (guardarRecibo)');
  assert.equal(editaArea('contador', 'haberes'), true, 'el servidor le deja cargar recibos');
  assert.deepEqual(SIN_ADJUNTOS, ['contador'], 'no abre los adjuntos comunes');
  assert.deepEqual(SOLO_RRHH, ['contador'], 'entra directo a RRHH');
  // fuera de RRHH no ve nada: ni pagos, ni deuda, ni caja, ni terceros, ni vencimientos, ni documentos
  Object.keys(COLECCION_AREA).filter((c) => !['rrhh', 'haberes'].includes(COLECCION_AREA[c])).forEach((c) => {
    assert.equal(puedeLeer('contador', c), false, `contador no lee ${c}`);
    assert.equal(puedeEditar('contador', c), false, `contador no edita ${c}`);
  });
  assert.equal(puedeLeer('contador', 'historial'), false);
  assert.equal(puedeEditar('contador', 'config'), false);
  assert.deepEqual(planillasDe('contador'), [], 'ninguna planilla, tampoco Drive');
  assert.deepEqual(Object.keys(SECCION_AREAS).filter((s) => veSeccion('contador', s)).sort(), ['rrhh-costo', 'rrhh-cumple', 'rrhh-leg', 'rrhh-tablero']);
});

test('haberes: los recibos los leen Contador, Recursos Humanos, Gerencia y Administrador; Consulta no', () => {
  assert.equal(COLECCION_AREA.recibos, 'haberes');
  assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, 'recibos')), ['admin', 'gerencia', 'rrhh', 'contador']);
  assert.deepEqual(leenRecibos(), ['admin', 'gerencia', 'rrhh', 'contador']);
  assert.deepEqual(PERFILES.filter((p) => editaArea(p, 'haberes')), ['admin', 'gerencia', 'rrhh', 'contador'], 'los cargan el Contador y Recursos Humanos (decisión del dueño, 17/12/2026), por el servidor');
  assert.deepEqual(PERFILES.filter((p) => puedeEditar(p, 'recibos')), ['admin'], 'desde la pantalla no se escriben (fase 8)');
  // los totales sin nombres los ve quien ve Gastos; el período (cerrado o abierto) quien ve los recibos
  assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, 'haberes_totales')), PERFILES.filter((p) => puedeLeer(p, 'egresos')));
  assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, 'haberes_periodos')), leenRecibos());
  assert.equal(tabla().find((f) => f.perfil === 'contador').areas.haberes, 'edita');
  assert.equal(tabla().find((f) => f.perfil === 'rrhh').areas.haberes, 'edita');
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
      // desde la pantalla no lo escribe nadie, ni con la habilitación: lo escribe solo el servidor (functions/black.js)
      assert.equal(puedeEditar(p, c, true), false, `${p} con habilitación no escribe ${c} directo`);
    });
    assert.equal(puedeLeer('desconocido', c, true), false);
  });
  // la habilitación no abre nada más
  assert.equal(puedeLeer('rrhh', 'prestamos', true), false);
});

test('lo retirado queda congelado: solo lo leen los perfiles generales y solo el Administrador lo escribe (para restaurar un respaldo)', () => {
  assert.deepEqual([...CONGELADAS].sort(), ['bancos', 'cheques', 'cheques_estado', 'conciliacion', 'cuentas_banco', 'extracto_mov', 'extractos', 'lineas_credito', 'mantenimientos', 'oportunidades', 'prestamos', 'proyectos']);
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
  assert.deepEqual(MAESTROS_SERVIDOR, ['clientes', 'proveedores', 'planes_fin']); // los planes de pago se sumaron en la fase 5 (tienen su prueba más abajo)
  ['razon_social', 'cuit', 'cuit_n', 'condicion_iva', 'cbu', 'alias', 'titular', 'cbu_historial', 'datos_bancarios'].forEach((c) => assert.equal(FICHA_SERVIDOR.includes(c), true, c));
  ['clientes', 'proveedores'].forEach((c) => {
    assert.equal(esMaestroServidor(c), true);
    PERFILES.forEach((p) => {
      assert.equal(puedeCrear(p, c), p === 'admin', `${p} y el alta directa de ${c}`); // el Administrador, para restaurar un respaldo
      assert.equal(puedeEditar(p, c), editaArea(p, 'terceros'), `${p} y la edición de ${c}`);
    });
  });
  // en las demás colecciones crear y editar siguen siendo lo mismo (también en las protegidas, que solo escribe el Administrador)
  Object.keys(COLECCION_AREA).filter((c) => !MAESTROS_SERVIDOR.includes(c)).forEach((c) => PERFILES.forEach((p) => assert.equal(puedeCrear(p, c), puedeEditar(p, c), `${p} y ${c}`)));
  ['egresos', 'ordenes_compra', 'cuentas', 'seguros', 'legajos', 'plan_cuotas'].forEach((c) => assert.equal(esMaestroServidor(c), false, c));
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
  assert.deepEqual(PROTEGIDAS, ['caja', 'turnos_cierre', 'ventas_especiales', 'facturas', 'egresos', 'pagos_prov', 'cobros', 'ordenes_compra', 'recepciones', 'gastos_b', 'seguros', 'habilitaciones', 'ordenes_trabajo', 'flota', 'vencimientos', 'recibos', 'haberes_periodos', 'haberes_totales']);
  assert.equal(new Set(PROTEGIDAS).size, PROTEGIDAS.length);
  PROTEGIDAS.forEach((c) => {
    assert.equal(esProtegida(c), true);
    assert.ok(COLECCION_AREA[c], `${c} tiene área de lectura`);
    // solo el Administrador conserva la escritura (para restaurar un respaldo); todo lo demás lo escribe el servidor
    assert.deepEqual(PERFILES.filter((p) => puedeEditar(p, c)), ['admin'], c);
    assert.deepEqual(PERFILES.filter((p) => puedeCrear(p, c)), ['admin'], c);
    PERFILES.forEach((p) => assert.equal(puedeLeer(p, c), leeArea(p, COLECCION_AREA[c]), `${p} lee ${c}`));
  });
  // las ventas especiales las ve quien ve las ventas por turno; los cierres, los mismos menos Comercial
  assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, 'ventas_especiales')), PERFILES.filter((p) => puedeLeer(p, 'ventas_fisicas')));
  assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, 'turnos_cierre')), PERFILES.filter((p) => puedeLeer(p, 'ventas_fisicas') && p !== 'comercial'));
  // nadie lee los cierres sin leer las ventas por turno, y todo el que carga ventas por turno lee los cierres (los cierra por el servidor)
  PERFILES.forEach((p) => { if (leeArea(p, 'cierres')) assert.ok(leeArea(p, 'ventas'), p); if (editaArea(p, 'ventas')) assert.ok(leeArea(p, 'cierres'), p); });
  assert.equal(esProtegida('ventas_fisicas'), false);
  assert.equal(PROTEGIDAS.some(esCongelada), false);
  assert.equal(PROTEGIDAS.some(esReservada), false);
  assert.equal(PROTEGIDAS.some(esMaestroServidor), false);
  // lo que se sigue cargando directo desde la pantalla, por área
  ['cuentas', 'contratos', 'societaria', 'tramites', 'planes_fin', 'plan_cuotas', 'clientes', 'proveedores', 'tienda', 'precios', 'legajos'].forEach((c) => assert.equal(esProtegida(c), false, c));
});

/* ---------- fase 7: Administración, Órdenes de Trabajo y Flota por el servidor ---------- */
const FASE7 = ['seguros', 'habilitaciones', 'ordenes_trabajo', 'flota', 'vencimientos'];
test('fase 7: seguros, habilitaciones, órdenes, flota y vencimientos los escribe el servidor; se leen por su área', () => {
  assert.equal(COLECCION_AREA.habilitaciones, 'adm');
  assert.equal('mantenimientos' in COLECCION_AREA, false, 'mantenimientos quedó congelada');
  FASE7.forEach((c) => {
    assert.equal(esProtegida(c), true, c);
    assert.deepEqual(PERFILES.filter((p) => puedeEditar(p, c)), ['admin'], `quién escribe ${c} directo`);
    PERFILES.forEach((p) => assert.equal(puedeLeer(p, c), leeArea(p, COLECCION_AREA[c]), `${p} lee ${c}`));
  });
  // quién carga por el servidor (functions/operativo.js lo exige con editaArea)
  assert.deepEqual(PERFILES.filter((p) => editaArea(p, 'adm')), ['admin', 'gerencia', 'administracion']);
  assert.deepEqual(PERFILES.filter((p) => editaArea(p, 'ope')), ['admin', 'gerencia', 'operaciones']);
  // en la tabla de permisos, Operaciones sigue figurando como quien carga órdenes y flota
  const t = Object.fromEntries(tabla().map((x) => [x.perfil, x.areas]));
  assert.equal(t.operaciones.ope, 'edita');
  assert.equal(t.comercial.ope, 'lee');
  assert.equal(t.administracion.adm, 'edita');
  // menús nuevos: Administración (cinco submenús), Órdenes de Trabajo y Flota y Vehículos
  ['adm-soc', 'adm-con', 'adm-seg', 'adm-hab', 'adm-venc', 'ot-tablero', 'ot-ordenes', 'flota-unid', 'flota-venc', 'flota-mant'].forEach((s) => assert.ok(SECCION_AREAS[s], s));
  ['adm-tablero', 'ope-ot'].forEach((s) => assert.equal(s in SECCION_AREAS, false, `${s} se retiró`));
  assert.equal(veSeccion('operaciones', 'ot-ordenes'), true);
  assert.equal(veSeccion('operaciones', 'adm-seg'), true, 'Operaciones lee Administración y proveedores: ve la póliza de sus vehículos');
  assert.equal(veSeccion('comercial', 'flota-unid'), true);
  assert.equal(veSeccion('comercial', 'adm-hab'), false);
  assert.equal(veSeccion('rrhh', 'adm-seg'), false, 'Seguros pide también el maestro de proveedores');
  assert.equal(veSeccion('rrhh', 'adm-venc'), true);
});

/* ---------- fase 5: gastos, compras, facturación, pagos y cobros por el servidor ---------- */
const FASE5 = ['facturas', 'egresos', 'pagos_prov', 'cobros', 'ordenes_compra', 'recepciones'];
const LEEN_PAGOS = ['admin', 'gerencia', 'consulta', 'administracion', 'finanzas', 'tesoreria'];

test('fase 5: comprobantes, gastos, pagos, cobros, órdenes y recepciones se leen por el área de pagos; desde la pantalla solo los escribe el Administrador', () => {
  assert.equal(PROTEGIDAS.filter((c) => !['caja', 'turnos_cierre', 'ventas_especiales', ...FASE7, 'recibos', 'haberes_periodos', 'haberes_totales'].includes(c)).length, 7, 'son siete colecciones protegidas nuevas de la fase 5');
  FASE5.forEach((c) => {
    assert.equal(COLECCION_AREA[c], 'pagos', c);
    assert.equal(esProtegida(c), true, c);
    assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, c)), LEEN_PAGOS, `quién lee ${c}`);
    assert.deepEqual(PERFILES.filter((p) => puedeEditar(p, c)), ['admin'], `quién escribe ${c} directo`);
    assert.deepEqual(PERFILES.filter((p) => puedeCrear(p, c)), ['admin'], `quién da de alta ${c} directo`);
    // con la habilitación del espacio reservado tampoco
    PERFILES.forEach((p) => assert.equal(puedeEditar(p, c, true), p === 'admin', `${p} con habilitación y ${c}`));
  });
  assert.deepEqual(PERFILES.filter((p) => leeArea(p, 'pagos')), LEEN_PAGOS);
  // quien edita el área carga por el servidor (functions/libro.js lo exige con editaArea), no escribiendo en la base
  assert.deepEqual(PERFILES.filter((p) => editaArea(p, 'pagos')), ['admin', 'gerencia', 'administracion', 'finanzas', 'tesoreria']);
  assert.equal(editaArea('consulta', 'pagos'), false);
  ['gerencia', 'administracion', 'finanzas', 'tesoreria'].forEach((p) => FASE5.forEach((c) => { assert.equal(editaArea(p, COLECCION_AREA[c]), true); assert.equal(puedeEditar(p, c), false, `${p} no escribe ${c} desde la pantalla`); }));
  // las cuentas corrientes anteriores quedan en el área y se siguen escribiendo directo (gestiones de cobro, anulación)
  assert.equal(COLECCION_AREA.cuentas, 'pagos');
  assert.equal(esProtegida('cuentas'), false);
  assert.deepEqual(PERFILES.filter((p) => puedeEditar(p, 'cuentas')), ['admin', 'gerencia', 'administracion', 'finanzas', 'tesoreria']);
  // quien no lee el área no ve nada de esto
  ['rrhh', 'operaciones', 'comercial', 'contador'].forEach((p) => [...FASE5, 'cuentas'].forEach((c) => { assert.equal(puedeLeer(p, c), false, `${p} no lee ${c}`); assert.equal(puedeEditar(p, c), false, `${p} no escribe ${c}`); }));
});

test('comprobantes B: los leen y los cargan solo Administrador y Gerencia; ni Consulta ni ningún perfil por área', () => {
  assert.equal(COLECCION_AREA.gastos_b, 'compb');
  assert.equal(AREAS.compb, 'Comprobantes B');
  assert.deepEqual(Object.keys(COLECCION_AREA).filter((c) => COLECCION_AREA[c] === 'compb'), ['gastos_b'], 'el área tiene una sola colección');
  assert.equal(esProtegida('gastos_b'), true);
  assert.equal(SIN_CONSULTA.includes('compb'), true);
  assert.deepEqual(SIN_CONSULTA, ['haberes', 'compb']);
  assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, 'gastos_b')), ['admin', 'gerencia']);
  assert.deepEqual(PERFILES.filter((p) => leeArea(p, 'compb')), ['admin', 'gerencia']);
  assert.equal(puedeLeer('consulta', 'gastos_b'), false, 'Consulta es general, pero lo B no lo lee');
  assert.equal(leeArea('consulta', 'pagos'), true, 'Consulta sigue leyendo los gastos A');
  // ningún perfil por área lo tiene en su lista, ni para leer ni para editar
  POR_AREA.forEach((p) => {
    assert.equal(LEE[p].includes('compb'), false, `${p} no lee compb`);
    assert.equal(EDITA[p].includes('compb'), false, `${p} no edita compb`);
    assert.equal(puedeLeer(p, 'gastos_b'), false, `${p} no lee gastos_b`);
    assert.equal(puedeEditar(p, 'gastos_b'), false, `${p} no escribe gastos_b`);
    assert.equal(editaArea(p, 'compb'), false, `${p} no carga lo B`);
  });
  // escritura directa: solo el Administrador, por ser protegida; Gerencia lo carga por el servidor
  assert.deepEqual(PERFILES.filter((p) => puedeEditar(p, 'gastos_b')), ['admin']);
  assert.deepEqual(PERFILES.filter((p) => puedeCrear(p, 'gastos_b')), ['admin']);
  assert.deepEqual(PERFILES.filter((p) => editaArea(p, 'compb')), ['admin', 'gerencia']);
  assert.equal(POR_SERVIDOR.compb, 'compb');
  // en la tabla para mostrar: «edita» para Administrador y Gerencia, vacío para el resto (también para Consulta)
  const t = Object.fromEntries(tabla().map((f) => [f.perfil, f.areas]));
  PERFILES.forEach((p) => assert.equal(t[p].compb, ['admin', 'gerencia'].includes(p) ? 'edita' : '', p));
  // la habilitación del espacio reservado no abre lo B, y lo B no es parte del espacio reservado
  assert.equal(esReservada('gastos_b'), false);
  assert.equal(puedeLeer('consulta', 'gastos_b', true), false);
  assert.equal(puedeLeer('tesoreria', 'gastos_b', true), false);
  // ninguna planilla ni sección se abre por leer lo B, y ninguna sección de un perfil por área lo pide
  assert.equal(Object.values(PLANILLA_AREAS).flat().includes('compb'), false);
  assert.equal(Object.values(SECCION_AREAS).flat().includes('compb'), false);
});

test('planes de pago: se editan por el área de deuda, pero el alta y el acreedor pasan por el servidor', () => {
  assert.equal(COLECCION_AREA.planes_fin, 'deuda');
  assert.equal(esMaestroServidor('planes_fin'), true);
  assert.equal(esProtegida('planes_fin'), false, 'las cuotas se pagan y se reprograman desde la pantalla');
  assert.deepEqual(PERFILES.filter((p) => puedeLeer(p, 'planes_fin')), ['admin', 'gerencia', 'consulta', 'administracion', 'finanzas', 'tesoreria']);
  assert.deepEqual(PERFILES.filter((p) => puedeEditar(p, 'planes_fin')), ['admin', 'gerencia', 'finanzas']);
  PERFILES.forEach((p) => assert.equal(puedeEditar(p, 'planes_fin'), editaArea(p, 'deuda'), p));
  assert.deepEqual(PERFILES.filter((p) => puedeCrear(p, 'planes_fin')), ['admin'], 'el alta directa, solo el Administrador (para restaurar un respaldo)');
  assert.equal(puedeCrear('finanzas', 'planes_fin'), false);
  assert.equal(puedeCrear('gerencia', 'planes_fin'), false);
  // el acreedor no se cambia desde la pantalla: un banco no puede entrar por la ventana
  ['acreedor', 'acreedor_tipo', 'banco'].forEach((c) => assert.equal(FICHA_SERVIDOR.includes(c), true, c));
  assert.equal(new Set(FICHA_SERVIDOR).size, FICHA_SERVIDOR.length);
  // el detalle de cuotas pagadas (plan_cuotas) no es un maestro: se reemplaza al guardar
  assert.equal(esMaestroServidor('plan_cuotas'), false);
  assert.deepEqual(PERFILES.filter((p) => puedeCrear(p, 'plan_cuotas')), ['admin', 'gerencia', 'finanzas']);
});

test('secciones nuevas de Gastos, Compras y Pagos, Facturación y cuentas corrientes: las ve quien lee pagos (y, donde hay terceros, también terceros)', () => {
  const NUEVAS = ['gas-res', 'gas-comp', 'compras-rec', 'compras-pagos', 'compras-pend', 'fac-notas', 'fac-pend', 'cli-ctas', 'prov-ctas'];
  NUEVAS.forEach((s) => {
    assert.ok(s in SECCION_AREAS, s);
    assert.equal(SECCION_AREAS[s].includes('pagos'), true, `${s} pide el área de pagos`);
    ['administracion', 'finanzas', 'tesoreria'].forEach((p) => assert.equal(veSeccion(p, s), true, `${p} ve ${s}`));
    ['rrhh', 'operaciones', 'comercial', 'contador'].forEach((p) => assert.equal(veSeccion(p, s), false, `${p} no ve ${s}`));
    GENERALES.forEach((p) => assert.equal(veSeccion(p, s), true, `${p} ve ${s}`));
  });
  // Comercial y Operaciones leen los clientes y los proveedores, pero no los comprobantes: no ven sus cuentas corrientes ni los pendientes
  ['comercial', 'operaciones'].forEach((p) => {
    assert.equal(leeArea(p, 'terceros'), true, p);
    assert.equal(leeArea(p, 'pagos'), false, p);
    ['cli-ctas', 'prov-ctas', 'compras-pagos', 'compras-pend', 'fac-notas', 'fac-pend', 'adm-fac'].forEach((s) => assert.equal(veSeccion(p, s), false, `${p} no ve ${s}`));
    assert.equal(veSeccion(p, 'adm-cli'), true, `${p} sigue viendo la lista de clientes`);
    assert.equal(veSeccion(p, 'adm-prov'), true, `${p} sigue viendo la lista de proveedores`);
  });
  // las que cruzan comprobantes con fichas piden las dos áreas; las de solo gastos y recepciones, solo pagos
  ['compras-pagos', 'compras-pend', 'adm-fac', 'fac-notas', 'fac-pend', 'cli-ctas', 'prov-ctas'].forEach((s) => assert.deepEqual([...SECCION_AREAS[s]].sort(), ['pagos', 'terceros'], s));
  ['gas-res', 'fin-egresos', 'gas-comp', 'compras-oc', 'compras-rec'].forEach((s) => assert.deepEqual(SECCION_AREAS[s], ['pagos'], s));
  assert.deepEqual(SECCION_AREAS['fin-planes'], ['deuda']);
  // las secciones que ya existían en el área siguen a la vista de los mismos perfiles
  ['fin-egresos', 'compras-oc', 'adm-fac', 'fin-planes'].forEach((s) => assert.deepEqual(PERFILES.filter((p) => veSeccion(p, s)), ['admin', 'gerencia', 'consulta', 'administracion', 'finanzas', 'tesoreria'], s));
  // la sección anterior de cuentas corrientes ya no existe
  assert.equal('fin-ctas' in SECCION_AREAS, false);
  POR_AREA.forEach((p) => assert.equal(veSeccion(p, 'fin-ctas'), false, p));
  // ninguna sección de lo B: Comprobantes A y B es una sola sección y lo B se resuelve adentro, con leeArea('compb')
  assert.equal(Object.keys(SECCION_AREAS).some((s) => SECCION_AREAS[s].includes('compb')), false);
});
