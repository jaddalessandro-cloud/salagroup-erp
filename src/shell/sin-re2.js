/**
 * Reemplazo de la biblioteca «re2js» dentro del paquete (ver tools/build.mjs).
 *
 * El SDK de Firestore la incluye (147 KB) solo para evaluar expresiones regulares de «pipelines»,
 * una función de consulta que este sistema no usa. Quitarla achica una quinta parte de lo que el
 * navegador baja y procesa antes de mostrar la pantalla de ingreso. Si alguna vez se usaran
 * pipelines con expresiones regulares, este error lo dice con todas las letras.
 */
export const RE2JS = {
  compile() { throw new Error('Las expresiones regulares de «pipelines» de Firestore no están incluidas en este paquete (src/shell/sin-re2.js).'); },
};
