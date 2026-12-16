import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PERFILES, NOMBRES, GENERALES, AREAS, COLECCION_AREA, DE_SISTEMA, PLANILLA_AREAS, LEE, EDITA, SECCION_AREAS,
  puedeLeer, puedeEditar, puedeLeerPlanilla, planillasDe, leeArea, editaArea, edita, veSeccion, tabla, perfilNombre,
} from '../lib/permisos.js';

const POR_AREA = PERFILES.filter((p) => !GENERALES.includes(p));
const COLECCIONES = [...Object.keys(COLECCION_AREA), ...DE_SISTEMA];

test('hay nueve perfiles, cada uno con su nombre', () => {
  assert.equal(PERFILES.length, 9);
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
    GENERALES.forEach((p) => assert.equal(puedeLeer(p, c), true, `${p} lee ${c}`));
    assert.equal(puedeEditar('consulta', c), false, `consulta no edita ${c}`);
    assert.equal(puedeEditar('admin', c), true, `admin edita ${c}`);
    assert.equal(puedeEditar('gerencia', c), c !== 'config', `gerencia y ${c}`);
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
  POR_AREA.filter((p) => p !== 'rrhh').forEach((p) => assert.equal(puedeLeer(p, 'legajos'), false, `${p} no lee legajos`));
  // Tesorería ve la deuda pero no la modifica; Finanzas ve la caja pero no la modifica
  assert.equal(puedeLeer('tesoreria', 'prestamos'), true);
  assert.equal(puedeEditar('tesoreria', 'prestamos'), false);
  assert.equal(puedeEditar('tesoreria', 'caja'), true);
  assert.equal(puedeLeer('finanzas', 'caja'), true);
  assert.equal(puedeEditar('finanzas', 'caja'), false);
  assert.equal(puedeEditar('finanzas', 'prestamos'), true);
  // Comercial y Operaciones no ven pagos, deuda ni bancos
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
  assert.equal(puedeLeerPlanilla('tesoreria', 'deudas_bancarias'), true);
  assert.equal(puedeLeerPlanilla('tesoreria', 'inversion_rubros'), false);
  POR_AREA.forEach((p) => assert.equal(puedeLeerPlanilla(p, 'planilla_desconocida'), false));
  assert.deepEqual(planillasDe('rrhh').sort(), ['drive_archivos', 'drive_carpetas']);
});

test('secciones: hacen falta todas las áreas que mezcla', () => {
  assert.equal(veSeccion('rrhh', 'rrhh-leg'), true);
  assert.equal(veSeccion('rrhh', 'rrhh-costo'), false);   // usa los resultados
  assert.equal(veSeccion('rrhh', 'teso-bancos'), false);
  assert.equal(veSeccion('rrhh', 'adm-venc'), true);
  assert.equal(veSeccion('rrhh', 'adm-fac'), false);
  assert.equal(veSeccion('tesoreria', 'teso-dash'), true);
  assert.equal(veSeccion('tesoreria', 'caja-ventas'), true);
  assert.equal(veSeccion('finanzas', 'caja-ventas'), false); // las ventas por turno son de Tesorería y Operaciones
  assert.equal(veSeccion('tesoreria', 'pry-tablero'), false);
  assert.equal(veSeccion('comercial', 'adm-cli'), true);
  assert.equal(veSeccion('comercial', 'com-ventas'), true);
  assert.equal(veSeccion('comercial', 'fin-ctas'), false);
  assert.equal(veSeccion('operaciones', 'ope-res'), false); // usa los resultados
  assert.equal(veSeccion('finanzas', 'com-ventas'), false); // usa las ventas físicas de Operaciones
  POR_AREA.forEach((p) => {
    assert.equal(veSeccion(p, 'adm-notif'), true);
    assert.equal(veSeccion(p, 'adm-config'), false);
    assert.equal(veSeccion(p, 'adm-hist'), false);
    assert.ok(Object.keys(SECCION_AREAS).some((s) => s !== 'adm-notif' && veSeccion(p, s)), `${p} ve al menos una sección`);
  });
});

test('ventas por turno: las cargan Tesorería (en Caja) y Operaciones; Comercial las lee', () => {
  assert.equal(COLECCION_AREA.ventas_fisicas, 'ventas');
  const lee = PERFILES.filter((p) => puedeLeer(p, 'ventas_fisicas')), carga = PERFILES.filter((p) => puedeEditar(p, 'ventas_fisicas'));
  assert.deepEqual(lee, ['admin', 'gerencia', 'consulta', 'tesoreria', 'operaciones', 'comercial']);
  assert.deepEqual(carga, ['admin', 'gerencia', 'tesoreria', 'operaciones']);
  // Tesorería gana las cantidades por turno, no el resto de Operaciones ni los precios de Comercial
  assert.equal(puedeLeer('tesoreria', 'flota'), false);
  assert.equal(puedeLeer('tesoreria', 'ordenes_trabajo'), false);
  assert.equal(puedeLeer('tesoreria', 'precios'), false);
  assert.equal(veSeccion('tesoreria', 'ope-per'), false);
  assert.equal(veSeccion('tesoreria', 'teso-caja'), true);
  // Operaciones y Comercial siguen viendo lo que ya veían
  assert.equal(veSeccion('operaciones', 'ope-per'), true);
  assert.equal(veSeccion('comercial', 'ope-per'), true);
  assert.equal(veSeccion('operaciones', 'com-ventas'), true);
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
  assert.equal(t.finanzas.resultados, 'lee'); // las planillas no se editan desde la pantalla
  assert.ok(editaArea('gerencia', 'teso') && leeArea('consulta', 'teso'));
});
