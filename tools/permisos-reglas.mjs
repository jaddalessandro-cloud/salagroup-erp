/**
 * Pasa la tabla de permisos (functions/lib/permisos.js) al lenguaje de las reglas de Firestore y de Storage,
 * dentro del bloque marcado «>>> permisos … <<< permisos» de firestore.rules y storage.rules.
 *
 *   node tools/permisos-reglas.mjs            escribe los dos archivos
 *   node tools/permisos-reglas.mjs --revisar  no escribe: termina con error si algún archivo quedó desactualizado
 *
 * Así la tabla se cambia en un solo lugar; functions/test/permisos-reglas.test.js corre la revisión en cada publicación.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { IDS as ESTACIONES, CAMPO_IMPORTE } from '../functions/lib/estaciones.js';
import { PERFILES, GENERALES, AREAS, COLECCION_AREA, PLANILLA_AREAS, LEE, EDITA, SIN_CONSULTA, RESERVADAS, CONGELADAS, PROTEGIDAS, MAESTROS_SERVIDOR, FICHA_SERVIDOR, leenRecibos, editaArea, SIN_ADJUNTOS } from '../functions/lib/permisos.js';

const lista = (a) => `[${a.map((x) => `'${x}'`).join(', ')}]`;
/* «v está en la lista», en la forma más corta para el motor de reglas: cada evaluación tiene un tope de 1000 expresiones y una lista
   cuenta una por cada elemento. Con un solo valor se compara; con varios se usa una expresión regular (los nombres de perfiles,
   áreas y colecciones solo tienen letras minúsculas y guion bajo: se comprueba acá para que no se cuele un carácter especial). */
const en = (v, a) => {
  if (a.some((x) => !/^[a-z_]+$/.test(x))) throw new Error(`nombre con caracteres no previstos: ${a.join(', ')}`);
  return a.length === 1 ? `${v} == '${a[0]}'` : `${v}.matches('^(${a.join('|')})$')`;
};
const porArea = (mapa) => Object.keys(AREAS).map((a) => [a, Object.keys(mapa).filter((k) => [].concat(mapa[k]).includes(a))]).filter(([, ks]) => ks.length);
const INI = '// >>> permisos', FIN = '// <<< permisos';

export function bloqueFirestore(sangria = '    ') {
  const l = [
    `${INI} (bloque generado por tools/permisos-reglas.mjs desde functions/lib/permisos.js: no editar a mano)`,
    `function perfilOk() { return ${en('role()', PERFILES)}; }`,
    `function general()  { return ${en('role()', GENERALES)}; }`,
    '// espacio reservado: colecciones que se leen solo con la habilitación individual y que escribe solo el servidor',
    `function reservada(col) { return ${en('col', RESERVADAS)}; }`,
    '// colecciones congeladas (retiradas del ERP): las leen solo los perfiles generales y las escribe solo el Administrador, para restaurar un respaldo',
    `function congelada(col) { return ${en('col', CONGELADAS)}; }`,
    '// colecciones protegidas: se leen por área; desde la pantalla solo las escribe el Administrador (para restaurar un respaldo). Las cargas pasan por el servidor',
    `function protegida(col) { return ${en('col', PROTEGIDAS)}; }`,
    '// maestros de clientes y de proveedores: el alta y estos campos de la ficha los escribe el servidor (guardarTercero), que revisa el CUIT y que no se repita',
    `function maestro(col) { return ${en('col', MAESTROS_SERVIDOR)}; }`,
    `function camposFicha() { return ${lista(FICHA_SERVIDOR)}; }`,
    '// reparto de un importe entre estaciones: estaciones válidas, colecciones que lo admiten y su campo de importe (functions/lib/estaciones.js)',
    `function estaciones() { return ${lista(ESTACIONES)}; }`,
    `function repartible(col) { return ${en('col', Object.keys(CAMPO_IMPORTE))}; }`,
    `function campoImporte(col) { return ${[...new Set(Object.values(CAMPO_IMPORTE))].map((c) => `${en('col', Object.keys(CAMPO_IMPORTE).filter((k) => CAMPO_IMPORTE[k] === c))} ? '${c}'`).join(' : ')} : ''; }`,
    '// área de cada colección de data/erp',
    'function areaDe(col) {',
    `  return ${porArea(COLECCION_AREA).map(([a, cs]) => `${en('col', cs)} ? '${a}'`).join('\n    : ')}\n    : '';`,
    '}',
    '// áreas que lee y que edita cada perfil por área (los generales leen todo; Administrador y Gerencia editan todo)',
    'function leeArea(a) {',
    `  return (general() && !(role() == 'consulta' && ${en('a', SIN_CONSULTA)}))\n    || ${Object.entries(LEE).map(([p, as]) => `(role() == '${p}' && ${en('a', as)})`).join('\n    || ')};`,
    '}',
    'function editaArea(a) {',
    // el perfil se lee una sola vez y solo se arma la lista de su renglón: cada evaluación de reglas tiene un tope de 1000 expresiones
    '  let r = role();',
    `  return r == 'admin' || r == 'gerencia'\n    || a in (${Object.entries(EDITA).map(([p, as]) => `r == '${p}' ? ${lista(as)}`).join('\n      : ')}\n      : []);`,
    '}',
    '// planillas importadas: alcanza con leer una de las áreas que las usan; las que no figuran, solo los perfiles generales',
    'function leePlanilla(base) {',
    `  return general()\n    || ${porArea(PLANILLA_AREAS).map(([a, ps]) => `(base in ${lista(ps)} && leeArea('${a}'))`).join('\n    || ')};`,
    '}',
    FIN,
  ];
  return l.join('\n').split('\n').map((x) => sangria + x).join('\n');
}

export function bloqueStorage(sangria = '    ') {
  return [
    `${INI} (bloque generado por tools/permisos-reglas.mjs desde functions/lib/permisos.js: no editar a mano)`,
    `function perfilOk() { return request.auth.token.get('role', '') in ${lista(PERFILES)}; }`,
    `function general()  { return request.auth.token.get('role', '') in ${lista(GENERALES)}; }`,
    '// recibos de haberes: quién abre los archivos y quién los sube',
    `function leeRecibos() { return request.auth.token.get('role', '') in ${lista(leenRecibos())}; }`,
    `function subeRecibos() { return request.auth.token.get('role', '') in ${lista(PERFILES.filter((p) => editaArea(p, 'haberes')))}; }`,
    '// perfiles que no abren ni suben los adjuntos comunes (el Contador: solo sus recibos)',
    `function sinAdjuntos() { return request.auth.token.get('role', '') in ${lista(SIN_ADJUNTOS)}; }`,
    '// adjuntos de los comprobantes B: los abren y los suben solo quienes cargan comprobantes B',
    `function veB() { return request.auth.token.get('role', '') in ${lista(PERFILES.filter((p) => editaArea(p, 'compb')))}; }`,
    FIN,
  ].map((x) => sangria + x).join('\n');
}

/** Devuelve el archivo con el bloque reemplazado. */
export function conBloque(texto, bloque) {
  const i = texto.indexOf(INI), j = texto.indexOf(FIN);
  if (i < 0 || j < 0) throw new Error('no se encontró el bloque de permisos');
  const ini = texto.lastIndexOf('\n', i) + 1;
  return texto.slice(0, ini) + bloque + texto.slice(j + FIN.length);
}

export const ARCHIVOS = [['firestore.rules', bloqueFirestore], ['storage.rules', bloqueStorage]];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const revisar = process.argv.includes('--revisar');
  let mal = 0;
  for (const [nombre, bloque] of ARCHIVOS) {
    const ruta = new URL(`../${nombre}`, import.meta.url);
    const antes = readFileSync(ruta, 'utf8'), despues = conBloque(antes, bloque());
    if (antes === despues) { console.log(`${nombre}: al día`); continue; }
    if (revisar) { console.error(`${nombre}: desactualizado. Corré «node tools/permisos-reglas.mjs».`); mal += 1; } else { writeFileSync(ruta, despues); console.log(`${nombre}: actualizado`); }
  }
  process.exit(mal ? 1 : 0);
}
