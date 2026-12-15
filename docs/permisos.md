# Permisos por perfil

Qué puede ver y cargar cada perfil, dónde está definido y cómo se cambia.

## La regla

- El perfil de cada persona viaja en su credencial firmada. Solo lo cambian las funciones del servidor
  (`crearUsuario`, `cambiarPerfil`), y solo las puede llamar un Administrador.
- Lo que un perfil no puede leer **no sale del servidor**: lo rechazan las reglas de Firestore y de Storage.
  La pantalla, además, no lo pide y oculta los menús, secciones, indicadores, avisos y formularios que dependen de eso.
- Con contraseña provisoria no se lee ningún dato, sea cual sea el perfil.

## Los nueve perfiles

**Ven todas las áreas** (igual que antes de esta etapa):

| Perfil | Puede |
|---|---|
| Administrador | Todo: registros, configuración, usuarios, importación, Drive, accesos y auditoría. Único que borra comprobantes |
| Gerencia | Ve todo; da de alta y modifica registros. No administra usuarios ni configuración |
| Consulta | Solo lectura de todo |

**Por área** — «Carga» incluye ver; «Ve» es solo consulta; «—» es que el servidor no entrega esos datos:

| Área | Administración | Finanzas | Tesorería | Recursos Humanos | Operaciones | Comercial |
|---|---|---|---|---|---|---|
| Resultados y balance | Ve | Ve | Ve | — | — | — |
| Deudas y planes de pago | Ve | Carga | Ve | — | — | — |
| Pagos, cobros y cheques | Carga | Carga | Carga | — | — | — |
| Caja y bancos | Ve | Ve | Carga | — | — | — |
| Vencimientos, contratos y trámites | Carga | Ve | Ve | Ve | Ve | — |
| Clientes y proveedores | Carga | Carga | Carga | — | Ve | Carga |
| Comercial | Ve | Ve | — | — | Ve | Carga |
| Operaciones y flota | — | — | — | — | Carga | Ve |
| Ventas por turno y cantidades | — | — | Carga | — | Carga | Ve |
| Recursos humanos | — | — | — | Carga | — | — |
| Proyectos | Ve | Ve | — | — | — | — |
| Documentos de Drive | Ve | Ve | Ve | Ve | Ve | Ve |

La misma tabla se ve dentro del sistema, en Configuración → Usuarios y sistema → «Qué puede cada perfil».

Esta distribución es la propuesta inicial, armada con el criterio de dar a cada área lo mínimo que necesita para
trabajar. La define quien dirige la empresa: se ajusta cambiando una línea (ver «Cómo se cambia»).

## Qué significa en la pantalla

- **Una sección que combina áreas solo se muestra a quien ve todas.** Así nadie ve un total armado con la mitad de los
  datos. Ejemplos: la posición financiera pide resultados, deudas, pagos y caja; «Costo laboral» pide resultados y
  recursos humanos; «Resultados por estación» pide resultados y operaciones.
- Consecuencias de la tabla actual:
  - Recursos Humanos ve legajos, cumpleaños y vencimientos, pero no «Costo laboral» (usa resultados).
  - Operaciones no ve «Resultados por estación» ni Proyectos.
  - Administración y Finanzas no ven Comercial › Ventas ni la carga por turno (usan las ventas por turno).
  - Comercial ve Operaciones (órdenes de trabajo, flota) y las ventas por turno porque Ventas se arma con ellas.
  - Las ventas por turno (cantidad y precio por litro de cada combustible) las cargan Tesorería, en Caja › Ventas por turno, y
    Operaciones, en Operación del período. Tesorería no ve el resto de Operaciones ni la flota.
  - Comercial y Operaciones ven la ficha de clientes y proveedores **sin saldos, comprobantes ni antigüedad de deuda**
    (son del área de pagos y cobros). La pantalla lo dice en la ficha en vez de mostrar ceros.
  - Tesorería ve la ficha del cliente sin sus oportunidades comerciales.
- El Dashboard de quien no ve resultados muestra «Mi día» con sus avisos y accesos, sin los indicadores del grupo.
- El índice de documentos de Drive lo ven todos los perfiles activos.
- Un adjunto se abre con la sesión de cualquier perfil activo que tenga su ubicación exacta (la ubicación solo figura
  en el registro al que pertenece, que sí está protegido por área). Listar carpetas de adjuntos es solo para
  Administrador, Gerencia y Consulta.
- Historial de operaciones, estado del servidor y «Usuarios y sistema»: solo los perfiles que ven todas las áreas.
- Leer documentos con IA («Subir un documento»): los perfiles que cargan pagos y cobros.

## Dónde está

| Archivo | Qué es |
|---|---|
| `functions/lib/permisos.js` | **La tabla.** Única fuente: perfiles, áreas, a qué área pertenece cada colección y planilla, qué lee y qué carga cada perfil, qué áreas pide cada sección |
| `tools/permisos-reglas.mjs` | Traduce la tabla a las reglas (`firestore.rules`, `storage.rules`), entre las marcas `>>> permisos` y `<<< permisos` |
| `src/shell/permisos.js` | La misma tabla en el navegador (`window.ERP_PERMISOS`): qué pedir y qué mostrar |
| `functions/test/permisos.test.js` | Pruebas de la tabla |
| `functions/test/permisos-reglas.test.js` | Falla si las reglas no coinciden con la tabla |
| `tests/reglas-firestore.test.mjs` | Cada perfil contra las reglas reales, en el emulador |
| `tests/perfiles.cjs` | Entra al sistema con un usuario de cada perfil y prueba leer y escribir dentro y fuera de su área |

## Cómo se cambia

1. Editar `functions/lib/permisos.js`:
   - que un perfil vea un área: agregarla a su lista en `LEE`;
   - que además la cargue: agregarla también en `EDITA`;
   - una colección nueva: declararla en `COLECCION_AREA` (si no se declara, solo la ven los perfiles generales);
   - una sección nueva: declarar en `SECCION_AREAS` las áreas de **todos** los datos que usa.
2. Regenerar las reglas: `npm run permisos`.
3. Probar: `npm test` y `npm run test:reglas`; con los emuladores levantados, `npm run perfiles:sembrar` y `npm run perfiles`.
4. Publicar (push a `main`). El cambio rige para cada persona desde su próximo ingreso; una sesión abierta lo toma,
   como máximo, una hora después.

Ejemplo — que Comercial vea los saldos de sus clientes: en `LEE`, `comercial: ['com', 'terceros', 'ope', 'docs', 'pagos']`.

## Cómo se probó

`tests/perfiles.cjs` usa nueve usuarios de prueba (uno por perfil) que existen **solo en el emulador local**, con
registros inventados. Para cada uno comprueba, contra la tabla:

- qué registros y planillas llegan al navegador;
- qué responde el servidor si se le pide el resto con la credencial de esa persona (lectura de cada colección y
  planilla, historial, auditoría, accesos, claves privadas);
- alta, modificación y baja en las 33 colecciones, más configuración, planillas y su propio usuario;
- menús, secciones, formularios, enlaces directos a secciones prohibidas y «Nueva operación»;
- que ningún gráfico o indicador visible se haya armado con datos que el perfil no recibe (`dash.parciales()`);
- funciones del servidor (alta de usuarios, cambio de perfil, copia completa, lectura con IA) y adjuntos.

Resultado de la etapa: 2.643 comprobaciones, todas correctas.

## Asignar un perfil

Configuración → Usuarios y sistema: al crear la persona o desde el selector de su fila. Lo hace un Administrador.
