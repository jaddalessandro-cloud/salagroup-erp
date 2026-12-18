# ERP Sala Group — guía para trabajar en este repositorio

Sistema de gestión de Sala Group (grupo de estaciones de servicio): gastos y planes de pago, compras y pagos
(orden, recepción, comprobante y pago), comprobantes A y B, facturación de lo emitido y cuentas corrientes calculadas, ventas por
turno con su cierre y ventas especiales, administración (documentos, contratos, seguros, habilitaciones y vencimientos legales), órdenes de trabajo, flota y vehículos, clientes y proveedores (con el tablero comercial), recursos humanos, permisos por perfil,
tableros y Black Edition (cartera de cheques reservada, con habilitación individual, historial y respaldo propios). El ERP no calcula resultados ni lleva bancos, deuda bancaria o cheques: eso está en GSala
Finanzas, que le pide al ERP un resumen de solo lectura (`docs/resumen-gsala.md`).
Publicado en https://erp-sala-group.web.app (proyecto de Firebase `erp-sala-group`).

Este repositorio es **solo el ERP**. GSala Finanzas es otro sistema, con su propio repositorio
(`jaddalessandro-cloud/gsala-finanzas`, https://gsala-finanzas.web.app): no se modifica desde acá.
El ERP puede leer datos de GSala (solo lectura); nunca escribe ni borra nada allá.

## Con quién se trabaja

La persona dueña del sistema no es programadora. Responder siempre en español rioplatense, en
lenguaje llano. Explicar qué cambió en pantalla y qué tiene que hacer ella, no cómo está programado.

## Cómo está hecho

- **Firebase:** Hosting + Functions v2 + Firestore + Storage. Inicio de sesión con usuarios propios;
  el perfil viaja en el *custom claim* `role` (nueve perfiles).
- **Código:** `src/shell/` (marco, tablero, acceso, estilos), `src/erp/` (módulos del ERP),
  `functions/` (servidor; `functions/lib/permisos.js` es la fuente única de permisos; lo que es plata —gastos,
  comprobantes, órdenes, recepciones, pagos y cobros— lo escribe solo el servidor, `functions/libro.js`; pólizas, permisos,
  órdenes de trabajo y vehículos, también solo el servidor, `functions/operativo.js`; Black Edition,
  también solo el servidor, `functions/black.js`; recibos de haberes y sus totales, también solo el servidor,
  `functions/haberes.js`),
  `tools/build.mjs` arma `public/`. `firestore.rules` se genera desde los permisos
  (`node tools/permisos-reglas.mjs --revisar`); no se edita a mano.
- **Documentación:** `docs/` — `modificaciones.md` (registro de cada cambio), `pruebas.md`,
  `permisos.md`, `despliegue-y-recuperacion.md`, `auditoria-inicial.md`, `rendimiento.md`,
  `sistema-de-diseno.md`, `resumen-gsala.md`, `deuda-bancaria.md` (histórico) y el manual de usuario en
  `docs/manual/`.

## Reglas que no se negocian

1. No empezar de cero ni reescribir lo que ya funciona. No eliminar módulos sin verificar.
2. **No perder datos.** Nada destructivo sin respaldo y forma de volver atrás. Anular, no borrar.
3. No cambiar fórmulas financieras sin documentarlo en `docs/modificaciones.md`.
4. No duplicar funciones, formularios ni navegación. No romper integraciones.
5. **No debilitar la seguridad.** Los permisos se aplican en el servidor y en las reglas de la base,
   no solo ocultando botones.
6. Google Drive es de solo lectura: nunca modificar los originales.
7. No agregar dependencias innecesarias.
8. **Sin simulaciones ni datos ficticios en el sistema real.** Las pruebas van en el emulador local
   con datos inventados. En producción solo se verifica mirando (sin guardar nada), y no se crean
   ni modifican usuarios sin autorización explícita.
9. **Nunca subir datos reales al repositorio** (es público): ni cifras, ni clientes, ni capturas de
   producción, ni claves. Pruebas, documentación y manual usan datos inventados.
10. Nada está terminado hasta probarlo de verdad. Documentar cada cambio.

## Probar

```bash
npm test                 # pruebas unitarias (functions)
npm run test:reglas      # permisos contra las reglas de Firestore, en el emulador
npm run build            # arma public/
npm run emuladores       # levanta el sistema en la computadora, con datos de prueba
npm run integral         # prueba integral de pantalla (con el emulador levantado)
npm run perfiles         # cada perfil dentro y fuera de su área (con el emulador levantado)
npm run seguridad        # intentos de saltear las reglas del libro, llamando al servidor (después de perfiles:sembrar)
npm run black            # Black Edition: acceso reservado y reglas de la cartera, llamando al servidor (después de perfiles:sembrar)
npm run black:pantalla   # Black Edition en pantalla: botón, cartera, confirmaciones y celular (después de perfiles:sembrar)
npm run operativo        # Seguros, habilitaciones, órdenes de trabajo y flota, llamando al servidor (después de perfiles:sembrar)
npm run operativo:pantalla # lo mismo en pantalla: menús, ficha del vehículo, póliza, agendas y perfiles (después de operativo)
npm run haberes          # recibos de haberes, carpeta restringida y perfil Contador, llamando al servidor (después de perfiles:sembrar)
npm run haberes:pantalla # lo mismo en pantalla: Contador, grilla del mes, matriz, campana y Gastos (después de haberes)
```

El detalle de qué cubre cada prueba y los últimos resultados está en `docs/pruebas.md`.

## Publicar

Guardar en `main` publica solo: `.github/workflows/deploy.yml` corre las pruebas, arma y publica
Firestore, Functions, Hosting y las reglas de Storage (autenticación por Workload Identity
Federation, sin claves guardadas). Los cambios en `docs/`, `tools/manual/` y este archivo no
vuelven a publicar. Después de publicar, verificar la versión en el sitio y revisar en solo lectura.
Cómo volver atrás: `docs/despliegue-y-recuperacion.md`.

## Manual de usuario

`npm run manual:datos`, `npm run manual:capturas` y `npm run manual` regeneran las capturas y el PDF
(`docs/manual/`) con datos inventados. Si cambia una pantalla, se actualiza el manual.
