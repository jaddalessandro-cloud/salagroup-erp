import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ARCHIVOS, conBloque } from '../../tools/permisos-reglas.mjs';

// Las reglas de la base repiten la tabla de permisos en su propio lenguaje. Si alguien cambia la tabla
// y no vuelve a generar las reglas, esta prueba frena la publicación.
for (const [nombre, bloque] of ARCHIVOS) {
  test(`${nombre} está generado con la tabla de permisos vigente`, () => {
    const texto = readFileSync(new URL(`../../${nombre}`, import.meta.url), 'utf8');
    assert.equal(conBloque(texto, bloque()), texto, `Corré «node tools/permisos-reglas.mjs» para actualizar ${nombre}.`);
  });
}
