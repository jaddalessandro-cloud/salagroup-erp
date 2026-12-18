/**
 * Permisos del perfil que ingresó, para la pantalla.
 *
 * La tabla es la misma que usan el servidor y las reglas de la base (functions/lib/permisos.js).
 * Acá solo se decide qué mostrar: la barrera real está en el servidor, que no entrega ni guarda
 * lo que el perfil no tiene permitido.
 */
import * as P from '../../functions/lib/permisos.js';

/** @param role perfil de la credencial · @param colecciones mapa colección de la base → nombre del conjunto de datos en el ERP */
export function crearPermisos(role, colecciones) {
  const colDe = Object.fromEntries(Object.entries(colecciones).map(([col, ds]) => [ds, col]));
  const general = P.esGeneral(role);
  const col = (ds) => colDe[ds] || (ds in colecciones ? ds : null);
  const alias = (sub) => (window.ERP_ALIAS && window.ERP_ALIAS[sub]) || sub;
  const permisos = {
    rol: role,
    nombre: P.perfilNombre(role),
    general,
    admin: role === 'admin',
    /** ¿carga o modifica algún dato? */
    editaAlgo: P.edita(role),
    leeColeccion: (c) => P.puedeLeer(role, c),
    leePlanilla: (id) => P.puedeLeerPlanilla(role, id),
    /** planillas que el perfil pide de a una (los generales leen todas) */
    planillas: () => P.planillasDe(role),
    esPlanilla: (id) => id in P.PLANILLA_AREAS,
    /** ¿lee este conjunto de datos del ERP? (registros cargados o planilla) */
    lee: (ds) => (colDe[ds] ? P.puedeLeer(role, colDe[ds]) : P.puedeLeerPlanilla(role, ds)),
    /** ¿da de alta y modifica registros de este conjunto de datos? */
    // (un nombre que no es una colección: los perfiles generales siguen como estaban; los de área, no editan)
    edita: (ds) => { const c = col(ds) || (P.esCongelada(ds) ? ds : null); return c ? P.puedeEditar(role, c) : general && P.edita(role); },
    editaArea: (a) => P.editaArea(role, a),
    leeArea: (a) => P.leeArea(role, a),
    /** ¿ve esta sección de la pantalla? */
    ve: (sub) => P.veSeccion(role, alias(sub)),
    /** fase 8: el Contador entra directo a RRHH (sin Inicio ni otros menús) y no abre los adjuntos comunes */
    soloRrhh: P.SOLO_RRHH.includes(role),
    sinAdjuntos: P.SIN_ADJUNTOS.includes(role),
    areas: P.AREAS,
    tabla: P.tabla,
  };
  window.ERP_PERMISOS = permisos;
  return permisos;
}
