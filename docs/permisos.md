# Permisos por perfil

Qué puede ver y cargar cada perfil, dónde está definido y cómo se cambia.

## La regla

- El perfil de cada persona viaja en su credencial firmada. Solo lo cambian las funciones del servidor
  (`crearUsuario`, `cambiarPerfil`), y solo las puede llamar un Administrador.
- Lo que un perfil no puede leer **no sale del servidor**: lo rechazan las reglas de Firestore y de Storage.
  La pantalla, además, no lo pide y oculta los menús, secciones, indicadores, avisos y formularios que dependen de eso.
- Con contraseña provisoria no se lee ningún dato, sea cual sea el perfil.

## Los diez perfiles

**Ven todas las áreas** (igual que antes de esta etapa):

| Perfil | Puede |
|---|---|
| Administrador | Todo: registros, configuración, usuarios, importación, Drive, accesos y auditoría. Único que borra un registro ajeno o viejo (mantenimiento) y que restaura respaldos |
| Gerencia | Ve todo; da de alta y modifica registros; reactiva lo anulado. No administra usuarios ni configuración |
| Consulta | Solo lectura de todo, salvo los recibos de haberes |

**Por área** — «Carga» incluye ver; «Ve» es solo consulta; «—» es que el servidor no entrega esos datos:

| Área | Administración | Finanzas | Tesorería | Recursos Humanos | Operaciones | Comercial | Contador |
|---|---|---|---|---|---|---|---|
| Planes de pago | Ve | Carga | Ve | — | — | — | — |
| Pagos y cobros | Carga | Carga | Carga | — | — | — | — |
| Movimientos de caja | Ve | Ve | Carga | — | — | — | — |
| Vencimientos, contratos y trámites | Carga | Ve | Ve | Ve | Ve | — | — |
| Clientes y proveedores | Carga | Carga | Carga | — | Ve | Carga | — |
| Comercial | Ve | Ve | — | — | Ve | Carga | — |
| Ventas por turno y cantidades | — | — | Carga | — | Carga | Ve | — |
| Operaciones y flota | — | — | — | — | Carga | Ve | — |
| Recursos humanos | — | — | — | Carga | — | — | Ve |
| Recibos de haberes | — | — | — | Carga | — | — | Carga |
| Documentos de Drive | Ve | Ve | Ve | Ve | Ve | Ve | — |

La misma tabla se ve dentro del sistema, en Configuración → Usuarios y sistema → «Qué puede cada perfil».

Desde la fase 2 de la reingeniería ya no existen las áreas «Resultados y balance» ni «Proyectos», y tres cambiaron de
nombre porque perdieron una parte: «Deudas y planes de pago» es «Planes de pago», «Pagos, cobros y cheques» es «Pagos y
cobros» y «Caja y bancos» es «Movimientos de caja». Ningún perfil ganó acceso a nada con el cambio. La redefinición de
los perfiles Finanzas y Tesorería, ahora que bancos y deuda se llevan en GSala Finanzas, queda para decidir.

El **Contador** es un perfil externo: entra solo a Recursos Humanos, lee los legajos y carga los recibos de
haberes (la pantalla de recibos llega en una fase posterior; el permiso ya está definido y probado). Recursos Humanos
también los carga (decisión del dueño, 17/12/2026).

Esta distribución es la propuesta inicial, armada con el criterio de dar a cada área lo mínimo que necesita para
trabajar. La define quien dirige la empresa: se ajusta cambiando una línea (ver «Cómo se cambia»).

## Quitar un registro: tres niveles

Lo aplican las reglas de la base, no solo la pantalla:

| Nivel | Quién | Condición |
|---|---|---|
| Descartar (se borra) | Quien lo cargó, si su perfil carga esa área | Dentro de los 15 minutos. La hora de carga la pone el servidor: no se puede inventar ni cambiar después |
| Anular (queda guardado, no suma) | Quien carga esa área | Motivo obligatorio, de diez letras o más |
| Reactivar lo anulado | Gerencia y Administrador | Desde Configuración › Anulados y pendientes, con motivo |
| Dar de baja un maestro (cliente, proveedor, legajo, vehículo, banco) | Quien carga esa área | Pasa a «Inactivo» o «Baja» |
| Borrar un registro ajeno o viejo | Solo Administrador | Mantenimiento; queda en la auditoría del servidor con el registro completo |

Las ventas por turno y las cuotas pagadas de un plan se reemplazan como conjunto al volver a guardar la carga, por eso
quien las carga puede borrarlas. El historial y la auditoría no se editan ni se borran.

Un reparto entre estaciones que no suma 100 % y el importe del registro se rechaza a cualquier perfil, incluido
Administrador.

## Colecciones guardadas sin pantalla (congeladas)

Diez colecciones dejaron de tener pantalla en la fase 2 y quedan guardadas tal cual estaban: las nueve bancarias
(`prestamos`, `lineas_credito`, `bancos`, `cuentas_banco`, `extractos`, `extracto_mov`, `conciliacion`, `cheques`,
`cheques_estado`) y `proyectos`. Están en `CONGELADAS`, en `functions/lib/permisos.js`.

| Quién | Qué puede |
|---|---|
| Perfiles por área (Administración, Finanzas, Tesorería, Recursos Humanos, Operaciones, Comercial, Contador) | Nada: el servidor no se las entrega |
| Gerencia y Consulta | Leerlas pidiéndolas al servidor. No las escriben |
| Administrador | Leerlas y escribirlas (mantenimiento, respaldo y restauración) |

El navegador no las pide para ningún perfil: no suman en ningún total, aviso ni indicador. Entran en el respaldo
diario, en la foto de datos y en «Exportar / Importar datos». Las nueve bancarias se borran del ERP recién cuando estén
cargadas y verificadas en GSala Finanzas, con un respaldo probado guardado fuera del sistema y la conformidad escrita
del dueño; `proyectos` queda congelada.

## Habilitación reservada

Además del perfil, una cuenta puede tener la marca «reservado», que da acceso a las colecciones del espacio reservado
(fase siguiente). No depende del perfil: sin la marca, ni un Administrador las lee. La otorga o la quita solo quien
ya la tiene (función `habilitarReservado` del servidor); la primera vez, cuando todavía no la tiene nadie, la puede
otorgar un Administrador. Siempre tiene que quedar al menos una persona habilitada y cada cambio queda en el registro
de accesos. Todavía no hay pantalla para asignarla.

El 16/12/2026, con autorización expresa de la dueña, se otorgó a las tres cuentas iniciales (hernan, javier y
christian) con la función del servidor. No se tocaron perfiles ni contraseñas; a cada una se le cerró la sesión
abierta, como hace el sistema cada vez que cambia una credencial. El espacio reservado todavía no tiene pantalla: la
marca no cambia nada de lo que ven hoy.

## Qué significa en la pantalla

- **Una sección que combina áreas solo se muestra a quien ve todas.** Así nadie ve un total armado con la mitad de los
  datos. Ejemplos: «Facturación» pide pagos y terceros; Comercial › «Ventas» pide comercial, operaciones y ventas por
  turno. Las secciones que cruzan datos de todo el grupo («Costo laboral», «Volúmenes y día puntual») son solo de los
  perfiles que ven todas las áreas.
- Consecuencias de la tabla actual:
  - Recursos Humanos ve legajos, cumpleaños y vencimientos, pero no «Costo laboral».
  - Administración y Finanzas no ven Comercial › Ventas ni la carga por turno (usan las ventas por turno).
  - Comercial ve Operaciones (órdenes de trabajo, flota) y las ventas por turno porque Ventas se arma con ellas.
  - Las ventas por turno (cantidad y precio por litro de cada combustible) las cargan Tesorería, en Caja › Ventas por turno, y
    Operaciones, en Operación del período. Tesorería no ve el resto de Operaciones ni la flota.
  - Comercial y Operaciones ven la ficha de clientes y proveedores **sin saldos, comprobantes ni antigüedad de deuda**
    (son del área de pagos y cobros). La pantalla lo dice en la ficha en vez de mostrar ceros.
  - Tesorería ve la ficha del cliente sin sus oportunidades comerciales.
- El Inicio es el mismo para todos: ventas del día, turnos pendientes, gastos del mes y vencimientos, cada tarjeta
  solo si el perfil lee esos datos. No muestra resultados, deuda ni saldos bancarios a nadie.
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

`tests/perfiles.cjs` usa diez usuarios de prueba (uno por perfil) que existen **solo en el emulador local**, con
registros inventados. Para cada uno comprueba, contra la tabla:

- qué registros y planillas llegan al navegador;
- qué responde el servidor si se le pide el resto con la credencial de esa persona (lectura de cada colección y
  planilla, historial, auditoría, accesos, claves privadas);
- alta, modificación y baja en las 34 colecciones (las 24 con pantalla y las 10 guardadas sin pantalla), más configuración, planillas y su propio usuario; borrar un
  registro que no es recién cargado (solo Administrador) y descartar lo recién cargado por uno mismo;
- las colecciones reservadas (nadie las lee sin la habilitación individual) y las fotos de datos;
- las colecciones guardadas sin pantalla: el navegador no las pide, las leen solo los perfiles generales y las escribe
  solo el Administrador;
- menús, secciones, formularios, enlaces directos a secciones prohibidas y «Nueva operación»;
- que ningún gráfico o indicador visible se haya armado con datos que el perfil no recibe (`dash.parciales()`);
- funciones del servidor (alta de usuarios, cambio de perfil, copia completa, foto de datos, habilitación reservada,
  clave del resumen para GSala, lectura con IA) y adjuntos.

Resultado de la etapa 4 (nueve perfiles): 2.643 comprobaciones, todas correctas. Con el perfil Contador, los recibos de
haberes y la regla de tres niveles para quitar (fase 1 de la reingeniería): 3.474 comprobaciones, todas correctas.

## Asignar un perfil

Configuración → Usuarios y sistema: al crear la persona o desde el selector de su fila. Lo hace un Administrador.
