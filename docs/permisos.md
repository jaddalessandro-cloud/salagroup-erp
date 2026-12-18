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
| Consulta | Solo lectura de todo, salvo los recibos de haberes (y por eso tampoco ve Recursos Humanos › Costo laboral, que sale de ellos) |

**Por área** — «Carga» incluye ver; «Ve» es solo consulta; «—» es que el servidor no entrega esos datos:

| Área | Administración | Finanzas | Tesorería | Recursos Humanos | Operaciones | Comercial | Contador |
|---|---|---|---|---|---|---|---|
| Planes de pago | Ve | Carga | Ve | — | — | — | — |
| Gastos, compras, pagos y cobros | Carga | Carga | Carga | — | — | — | — |
| Comprobantes B | — | — | — | — | — | — | — |
| Caja histórica | Ve | Ve | Ve | — | — | — | — |
| Administración (trámites y societario, contratos, seguros, habilitaciones, vencimientos legales) | Carga | Ve | Ve | Ve | Ve | — | — |
| Clientes y proveedores | Carga | Carga | Carga | — | Ve | Carga | — |
| Tienda y planillas de ventas | Ve | Ve | — | — | Ve | Carga | — |
| Precios de cartel | Ve | Ve | Ve | — | Ve | Carga | — |
| Ventas por turno y ventas especiales | — | — | Carga | — | Carga | Ve | — |
| Cierres de turno | — | — | Carga | — | Carga | — | — |
| Órdenes de trabajo y flota | — | — | — | — | Carga | Ve | — |
| Recursos humanos | — | — | — | Carga | — | — | Ve |
| Recibos de haberes | — | — | — | Carga | — | — | Carga |
| Documentos de Drive | Ve | Ve | Ve | Ve | Ve | Ve | — |

La misma tabla se ve dentro del sistema, en Configuración → Usuarios y sistema → «Qué puede cada perfil».

Desde la fase 2 de la reingeniería ya no existen las áreas «Resultados y balance» ni «Proyectos», y tres cambiaron de
nombre porque perdieron una parte: «Deudas y planes de pago» es «Planes de pago», «Pagos, cobros y cheques» es «Pagos y
cobros» y «Caja y bancos» es «Movimientos de caja». Ningún perfil ganó acceso a nada con el cambio. La redefinición de
los perfiles Finanzas y Tesorería quedó decidida (17/12/2026): los dos se mantienen y pasan a cargar Gastos y Compras
cuando llegue ese módulo.

Desde la fase 3 (Ventas) hay un área nueva, **«Precios de cartel»**, separada de Comercial: la carga Comercial y la leen
también quienes cargan los turnos. Es el único acceso de lectura que se agregó (Tesorería, que antes no veía los
precios). «Movimientos de caja» pasa a llamarse «Caja histórica» y ya no la carga nadie (ver «Colecciones protegidas»).

Desde la fase 4 (Proveedores y Clientes) el área «Comercial» se llama **«Tienda y planillas de ventas»**: es lo que le
quedó (la tienda y las planillas históricas de ventas) cuando Clientes y Proveedores pasaron a tener menú propio y se
retiró la pantalla Oportunidades. Ningún perfil ganó ni perdió acceso con el cambio de nombre. Dentro de «Clientes y
proveedores» hay dos límites nuevos, que no dependen del área sino del dato (ver «Clientes y Proveedores: la ficha la
guarda el servidor»).

Desde la fase 5 (Gastos, Compras y Pagos, Facturación) el área «Pagos y cobros» se llama **«Gastos, compras, pagos y
cobros»**: la leen y la cargan los mismos perfiles que antes, así que Finanzas y Tesorería cargan Gastos y Compras, como
quedó decidido. Hay un área nueva, **«Comprobantes B»** (lo que no tiene comprobante fiscal): la ven y la cargan **solo
Administrador y Gerencia**. Ningún perfil por área la recibe, y Consulta tampoco, aunque vea el resto (decisión de la
dueña del 17/12/2026). Ningún perfil ganó acceso a datos que antes no veía. Lo que cambió es **cómo** se carga: todo lo
que es plata pasa por el servidor (ver «Colecciones protegidas»).

Desde la fase 7 (Administración, Órdenes de Trabajo y Flota y Vehículos) las áreas siguen siendo las mismas, con
secciones nuevas: Administración tiene cinco (Trámites y Societario, Contratos, Seguros, Habilitaciones y Normativa,
Vencimientos legales) y «Órdenes de trabajo y flota» se muestra en dos menús propios (Órdenes de Trabajo, y Flota y
Vehículos). Ningún perfil ganó ni perdió acceso. Hay una colección nueva, `habilitaciones`, en el área Administración.
Pólizas, permisos, órdenes, vehículos y vencimientos pasan a escribirse solo por el servidor (ver «Colecciones
protegidas»), y los mantenimientos cargados antes quedan congelados (ver «Colecciones guardadas sin pantalla»).

El **Contador** es un perfil externo: entra solo a Recursos Humanos, lee los legajos y carga los recibos de
haberes. Recursos Humanos también los carga (decisión del dueño, 17/12/2026). Desde la fase 8 (Recursos Humanos y
perfil Contador): el Contador entra directo a Recursos Humanos › Tablero y ve solo sus cuatro submenús (Tablero,
Legajos, Costo laboral, Cumpleaños), ningún otro menú, botón ni aviso salvo el de recibos faltantes (`SOLO_RRHH`); no
abre ningún adjunto de la carpeta general aunque tenga la dirección exacta (`SIN_ADJUNTOS`, en las reglas del depósito);
en el legajo ve la remuneración pero no los documentos personales. Los PDF de los recibos van a una carpeta propia
(`recibos/`) que solo leen Administrador, Gerencia, Recursos Humanos y Contador: ningún otro perfil abre un recibo, ni
con la dirección exacta. Ningún otro perfil ganó ni perdió acceso.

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

## Colecciones protegidas: las escribe solo el servidor

Desde la fase 3, hay colecciones que se leen por área pero **ningún perfil las escribe**, ni desde la pantalla ni directo
en la base: las escribe el servidor a pedido de quien tiene permiso de carga. Están en `PROTEGIDAS`, en
`functions/lib/permisos.js`. Las tres primeras son de la fase 3; el resto, de la fase 5.

| Colección | Quién la lee | Quién la escribe |
|---|---|---|
| `turnos_cierre` (cierre de cada turno) | Quien lee Ventas | El servidor: `cerrarTurno`, `reabrirTurno`, `revisarTurno` |
| `ventas_especiales` | Quien lee Ventas | El servidor: `guardarVentaEspecial`, `anularVentaEspecial` |
| `caja` (caja histórica) | Quien lee Caja histórica | Nadie: quedó de consulta |
| `egresos` (gastos) | Quien lee Gastos, compras, pagos y cobros | El servidor: `guardarGasto` (también el comprobante de una compra, que crea su gasto), `pagarGasto`, `anularGasto` |
| `facturas` (libro de comprobantes, recibidos y emitidos) | Ídem | El servidor: `guardarGasto` (cuando trae comprobante), `guardarEmitido`, `guardarNota`, `anularComprobante` |
| `ordenes_compra` | Ídem | El servidor: `ordenCompra` (guardar, emitir, cerrar y anular) |
| `recepciones` | Ídem | El servidor: `guardarRecepcion`, `anularRecepcion` |
| `pagos_prov` (pagos a proveedores) | Ídem | El servidor: `registrarPago`, `aplicarAnticipo`, `anularPago` |
| `cobros` (cobros a clientes) | Ídem | El servidor: las mismas tres funciones, del lado del cliente |
| `gastos_b` (comprobantes B) | Solo Administrador y Gerencia | El servidor: `guardarGastoB`, `anularGastoB` |
| `seguros` (pólizas) | Quien lee Administración | El servidor: `guardarPoliza` (alta, modificar, renovar, anular). Cada cuota es un gasto del rubro Seguros que crea el mismo servidor |
| `habilitaciones` (permisos de cada estación) | Quien lee Administración | El servidor: `guardarHabilitacion` |
| `vencimientos` (cargados a mano antes de la fase 7) | Quien lee Administración | El servidor: `revisarVencimiento` (vincular o explicar). Ya no se cargan nuevos |
| `ordenes_trabajo` | Quien lee Órdenes de trabajo y flota | El servidor: `guardarOrden` (alta, modificar, estados, finalizar con su gasto, cerrar, reabrir) |
| `flota` (vehículos, con su VTV, trámites y asignaciones) | Ídem | El servidor: `guardarVehiculo` |
| `recibos` (recibos de haberes) | Administrador, Gerencia, Recursos Humanos y Contador | El servidor: `guardarRecibo` (alta, modificar, reemplazar con versión, anular con motivo) |
| `haberes_periodos` (cierre de cada mes y día del aviso) | Los mismos | El servidor: `periodoHaberes` (cerrar sin faltantes; reabrir solo Gerencia o Administrador, con motivo; día del aviso) |
| `haberes_totales` (netos y cargas sociales por estación y mes, sin nombres) | Quien lee Gastos, compras, pagos y cobros | El servidor: lo recalcula `guardarRecibo` en la misma operación |

El Administrador conserva la escritura únicamente para restaurar un respaldo. El servidor hace las cuentas (vendido,
cobrado, diferencia), aplica la tolerancia y valida los litros de una venta especial contra el turno: por eso no se
acepta que la pantalla escriba el resultado.

| Acción | Quién |
|---|---|
| Cargar un turno, cerrarlo, cargar o anular una venta especial | Quien carga Ventas: Tesorería, Operaciones, Gerencia y Administrador |
| Reabrir un turno cerrado (con motivo) | Los mismos, hasta 7 días después de la fecha del turno; después, solo Gerencia y Administrador |
| Marcar «Revisado» un turno con diferencia | Solo Gerencia y Administrador |
| Cambiar la tolerancia y la fecha desde la que se exige cerrar | Solo Administrador (configuración) |

En la fase 5 el motivo es el mismo: el servidor es el único que puede garantizar que un comprobante no se repita (lo
guarda bajo su clave: emisor, tipo, letra, punto de venta y número), que cada compra cree un solo gasto y que pagar no
cree otro. Cada operación lleva un código que arma la pantalla; si la conexión se corta y se vuelve a enviar, el
servidor devuelve lo ya guardado en vez de guardar dos veces.

| Acción (fase 5) | Quién |
|---|---|
| Cargar, pagar o anular un gasto; cargar un comprobante A, una nota, una orden, una recepción, un pago o un cobro | Quien carga «Gastos, compras, pagos y cobros»: Administración, Finanzas, Tesorería, Gerencia y Administrador |
| Cargar, ver o anular un comprobante B | Solo Gerencia y Administrador |
| Dar de alta un plan de pago | Quien carga «Planes de pago»: Finanzas, Gerencia y Administrador. El servidor rechaza un banco como acreedor |
| Pagar o reprogramar la cuota de un plan | Los mismos, desde la pantalla. El acreedor de un plan no se cambia |
| Elegir la estación de un gasto, un comprobante o una orden anteriores que quedaron sin repartir; vincularlos con el maestro | Quien carga el área, por el servidor (`imputarRegistro`, `vincularTercero`), que cambia solo ese dato |

| Acción (fase 7) | Quién |
|---|---|
| Cargar, modificar, renovar o anular una póliza; cargar o anular un permiso; revisar un vencimiento cargado a mano | Quien carga Administración: Administración, Gerencia y Administrador |
| Cargar una orden de trabajo, pasarla de estado, finalizarla (con su gasto si tuvo costo), cerrarla o reabrirla; cargar un vehículo, su VTV, sus trámites, su asignación y su baja | Quien carga Órdenes de trabajo y flota: Operaciones, Gerencia y Administrador |
| Convertir los mantenimientos cargados antes en órdenes de trabajo | Solo Administrador (`convertirMantenimientos`) |

Los gastos que nacen de una póliza, de una orden o de un vehículo (VTV o trámite con costo) no se anulan desde Gastos:
se corrigen desde su origen. Un gasto del rubro Seguros no se carga a mano.

Las cuentas corrientes cargadas a mano antes de la fase 5 (`cuentas`) siguen escribiéndose por área, para registrar su
cobro o su pago; ya no se cargan cuentas nuevas desde ninguna pantalla (las cuentas corrientes se calculan).

**Un turno cerrado traba sus filas.** Mientras el cierre esté en «Cerrado», «Con diferencia» o «Revisado», las reglas
rechazan agregar, modificar o quitar las ventas de ese turno, y también mover una fila hacia o desde ese turno
cambiándole la fecha, la estación o el turno. Vale para todos los perfiles salvo el Administrador (restauración). Los
turnos sin cierre, o reabiertos («Borrador»), se cargan y corrigen como siempre.

**Una fila de ventas se guarda solo con su forma exacta.** Fecha (`AAAA-MM-DD`), una de las cuatro estaciones, uno de
los tres turnos, un producto de la lista y cantidad, precio e importe que no sean negativos; sin lista de estaciones ni
reparto. Así no hay otra manera de escribir «el mismo turno» que el candado no vea. Una carga anterior a los turnos (sin
turno) queda de consulta: se le corrige una cifra o se anula, pero no cambia de día, de estación ni de producto.

**El cargo de una venta especial «A cuenta» lo maneja el servidor.** En Cuentas corrientes se le registra el cobro
(estado, fecha de cobro, vencimiento, observaciones). Las reglas rechazan, a todos los perfiles salvo el Administrador,
anularlo, reactivarlo, descartarlo o cambiarle el importe, el cliente, la estación, la fecha o el origen; tampoco se
puede crear a mano un cargo «de venta especial» ni convertir uno común. Para sacarlo se anula la venta especial.

**Tope de 1.000 comprobaciones por operación.** La base rechaza una operación si sus reglas pasan de ese tope. Por eso
las ventas por turno tienen una comprobación propia y corta, y el bloque generado escribe cada lista (perfiles, áreas,
colecciones) como una expresión regular, que cuenta como una sola comprobación. `npm run test:reglas` prueba las
operaciones más pesadas con las reglas tal cual y con unas 200 comprobaciones de más.

## Clientes y Proveedores: la ficha la guarda el servidor

Desde la fase 4, la ficha de un cliente o de un proveedor se da de alta y se le cambian sus datos de identidad **solo
por el servidor** (función `guardarTercero`). Es la única forma de garantizar que no haya dos fichas con el mismo CUIT:
el servidor lo comprueba dentro de una operación única, con un candado por maestro, y dos altas simultáneas del mismo
CUIT no pueden entrar las dos.

| Qué | Quién | Cómo se aplica |
|---|---|---|
| Dar de alta una ficha | Quien carga «Clientes y proveedores» (Administración, Finanzas, Tesorería, Comercial, Gerencia, Administrador) | Por el servidor. Las reglas rechazan el alta directa a todos salvo al Administrador (restauración de un respaldo) |
| Cambiar razón social, CUIT o condición de IVA | Los mismos | Por el servidor. Las reglas rechazan que la pantalla toque esos campos (`FICHA_SERVIDOR`) |
| Cambiar la razón social o el CUIT de un proveedor **que ya tiene datos para transferir** | Solo Administrador, Gerencia y Administración | Por el servidor: cambiarle el nombre o el CUIT a esa ficha sería apuntar su CBU a otro proveedor. A los demás perfiles el formulario les muestra esos dos campos fijos |
| Cargar o cambiar los datos para transferir de un proveedor (CBU, alias, titular) | Solo Administrador, Gerencia y Administración | Por el servidor, que rechaza a los demás perfiles aunque carguen fichas. Cambiar un dato que ya existía exige además la confirmación expresa (`confirma_cbu`); el dato anterior queda en `cbu_historial` |
| Los demás datos (estaciones, rubros, contacto, cuenta corriente, límite, plazo, patentes, estado, observaciones, adjuntos) | Quien carga «Clientes y proveedores» | Por el servidor desde el formulario; las reglas también los aceptan directo (seguimiento de la cartera, adjuntos) |
| Vincular una orden de compra, un egreso o una póliza con su proveedor | Quien puede modificar ese registro | Escribe solo el código del proveedor (`tercero_id`); el texto original no se toca |

El servidor valida el dígito verificador del CUIT y del CBU, exige el CUIT (salvo en un cliente «Consumidor final»),
al menos una estación, el contacto y, si el cliente tiene cuenta corriente, el límite y el plazo. En el historial el
CBU se anota solo con sus últimos cuatro números.

`MAESTROS_SERVIDOR`, `FICHA_SERVIDOR` y `puedeCrear` están en `functions/lib/permisos.js`; los perfiles que cargan
datos bancarios (`PERFILES_BANCO`), en `functions/lib/terceros.js`.

## Colecciones guardadas sin pantalla (congeladas)

Diez colecciones dejaron de tener pantalla en la fase 2 y quedan guardadas tal cual estaban: las nueve bancarias
(`prestamos`, `lineas_credito`, `bancos`, `cuentas_banco`, `extractos`, `extracto_mov`, `conciliacion`, `cheques`,
`cheques_estado`) y `proyectos`. En la fase 4 se sumó `oportunidades` (la pantalla Oportunidades se retiró por decisión
de la dueña; lo cargado se conserva). En la fase 7 se sumó `mantenimientos`: los de antes se convierten en órdenes de
trabajo y quedan guardados tal cual, sin pantalla. Las doce están en `CONGELADAS`, en `functions/lib/permisos.js`.

| Quién | Qué puede |
|---|---|
| Perfiles por área (Administración, Finanzas, Tesorería, Recursos Humanos, Operaciones, Comercial, Contador) | Nada: el servidor no se las entrega |
| Gerencia y Consulta | Leerlas pidiéndolas al servidor. No las escriben |
| Administrador | Leerlas y escribirlas (mantenimiento, respaldo y restauración) |

El navegador no las pide para ningún perfil: no suman en ningún total, aviso ni indicador. Entran en el respaldo
diario, en la foto de datos y en «Exportar / Importar datos». Las nueve bancarias se borran del ERP recién cuando estén
cargadas y verificadas en GSala Finanzas, con un respaldo probado guardado fuera del sistema y la conformidad escrita
del dueño; `proyectos`, `oportunidades` y `mantenimientos` quedan congeladas.

## Habilitación reservada

Además del perfil, una cuenta puede tener la marca «reservado», que da acceso a **Black Edition** (la cartera de
cheques reservada; ver [modificaciones.md](modificaciones.md)). No depende del perfil: sin la marca, ni un
Administrador ve el botón ni lee las colecciones.

| | Sin la marca (cualquier perfil) | Con la marca | Con la marca y perfil Consulta |
|---|---|---|---|
| Botón «Black Edition» en la barra | No se dibuja | Sí | Sí |
| Leer la cartera y el historial reservado | No | Sí | Sí |
| Ver el adjunto de un cheque | No | Sí | Sí |
| Subir un adjunto (foto o PDF, hasta 5 MB) | No | Sí, a su propia carpeta | No |
| Agregar, modificar, anular o reactivar un cheque | No | Sí | No |
| Dar o quitar el acceso a otra persona | No | Sí | Sí |
| Bajar el respaldo reservado | No | Sí | Sí |
| Hacer un respaldo o reponer desde el respaldo | No | Sí | No |
| Generar la contraseña provisoria de una persona habilitada | No, aunque sea Administrador | Sí, si además es Administrador | No |

Cómo se aplica:

- **En el servidor.** Las seis funciones de Black Edition (`blackGuardar`, `blackAnular`, `blackReactivar`,
  `blackAdjunto`, `blackAccesos` y `blackRespaldo`) exigen la marca en la credencial **y** en la ficha de un usuario
  activo. Por eso una habilitación quitada (o una baja) deja de valer en el momento, aunque la credencial vieja siga
  viva hasta una hora.
- **En la base.** `black_cheques` y `black_historial` solo se leen con la marca (credencial y ficha de un usuario
  activo) y **nadie las escribe desde la pantalla**: ni con la marca, ni un Administrador. Todo cambio pasa por el
  servidor, que es el que calcula el importe aplicado y anota el historial en la misma operación.
- **En el depósito.** Los adjuntos van a la carpeta `reservado/<usuario>/`. Desde el navegador **nadie la lee ni la
  lista**, tampoco con la marca: un adjunto se abre pidiéndoselo al servidor (`blackAdjunto`). Subir: solo con la marca
  en la credencial, sin perfil Consulta, a la carpeta propia, una foto (JPG, PNG, WebP) o un PDF de hasta 5 MB. No se
  reemplaza ni se borra.
- **La contraseña provisoria.** `restablecerClave` sigue siendo del Administrador, pero si la persona tiene la marca
  la tiene que tener también quien la genera. Si no, cualquier Administrador entraría a Black Edition con la
  contraseña provisoria de otro.
- **Fuera de lo general.** Las dos colecciones no entran en el respaldo general, en la foto de datos, en la copia
  completa, en el historial general ni en la auditoría del servidor. Tienen su propio historial y su propio respaldo.

La otorga o la quita solo quien ya la tiene, desde Black Edition › Accesos (función `habilitarReservado` del
servidor); la primera vez, cuando todavía no la tenía nadie, la pudo otorgar un Administrador, y ese camino quedó
cerrado para siempre con esa primera habilitación. Siempre tiene que quedar al menos una persona habilitada y activa
(el control y el cambio se hacen en una sola operación). Cada cambio queda en el registro de accesos y en el historial reservado, y a la
persona se le cierra la sesión abierta, como hace el sistema cada vez que cambia una credencial.

El 16/12/2026, con autorización expresa de la dueña, se otorgó a las tres cuentas iniciales (hernan, javier y
christian) con la función del servidor. No se tocaron perfiles ni contraseñas. Desde la fase 6 esas tres cuentas ven el
botón «Black Edition».

## Qué significa en la pantalla

- **Una sección que combina áreas solo se muestra a quien ve todas.** Así nadie ve un total armado con la mitad de los
  datos. Ejemplos: Facturación, Pagos, Pendientes de pago y las Cuentas corrientes piden pagos y terceros; Proveedores › «Sin vincular» pide terceros, pagos y
  vencimientos (cruza órdenes de compra, egresos y pólizas). Las secciones que cruzan datos de todo el grupo («Costo laboral», «Volúmenes y día puntual») son solo de los
  perfiles que ven todas las áreas.
- Consecuencias de la tabla actual:
  - Recursos Humanos ve legajos, cumpleaños y vencimientos, pero no «Costo laboral».
  - Administración y Finanzas no ven la carga por turno, los cierres, las ventas especiales ni el Resumen de ventas; del
    menú Ventas ven Precios, Tienda y Caja histórica.
  - Comercial ve Operaciones (órdenes de trabajo, flota) y, de solo consulta, las ventas especiales y el Resumen de
    ventas. Carga Precios y Tienda. **No ve los cierres de turno** (responsable, cobros por medio, efectivo que salió,
    diferencia y motivo) ni la pantalla Ventas por turno, donde se cargan y se cierran: los cierres son un área aparte
    («Cierres de turno») que el servidor no le entrega. En el Resumen de ventas, la columna «Con diferencia» le sale
    con una raya. Decisión de la dueña del 17/12/2026.
  - Los cierres los escribe el servidor a pedido de quien carga las ventas por turno; por eso en la tabla figuran con
    «Carga» los mismos perfiles que cargan los turnos.
  - Las ventas por turno (cantidad y precio por litro de cada combustible) las cargan y cierran Tesorería y
    Operaciones, en Ventas › Ventas por turno, que es el único lugar de carga. Tesorería no ve el resto de Operaciones
    ni la flota, ni Tienda.
  - Comercial y Operaciones ven la ficha de clientes y proveedores **sin saldos, comprobantes ni antigüedad de deuda**
    (son del área de gastos, compras, pagos y cobros). La pantalla lo dice en la ficha en vez de mostrar ceros.
  - En Gastos › Comprobantes A y B, la pestaña B y su total aparecen solo a Administrador y Gerencia. Al resto la
    pantalla le muestra los A, sin mencionar un total B, y el servidor no le entrega esos datos.
  - Gastos, Compras y Pagos, Facturación y las Cuentas corrientes los ven Administrador, Gerencia, Consulta,
    Administración, Finanzas y Tesorería. Operaciones, Comercial, Recursos Humanos y Contador no.
  - Clientes y Proveedores los ven todos los perfiles que leen «Clientes y proveedores» (todos menos Recursos Humanos
    y Contador). Proveedores › «Sin vincular» la ven Administrador, Gerencia, Consulta, Administración, Finanzas y
    Tesorería; Comercial y Operaciones no, porque no leen pagos.
  - Los datos para transferir de un proveedor los ven todos los que ven la ficha, pero el formulario los muestra
    apagados a quien no es Administrador, Gerencia o Administración, y el servidor rechaza el cambio.
  - El aviso de límite de crédito en una venta especial a cuenta aparece solo a quien lee pagos y cobros (el saldo del
    cliente sale de ahí).
- El Inicio es el mismo para todos: ventas del día, turnos pendientes, gastos del mes y vencimientos, cada tarjeta
  solo si el perfil lee esos datos. No muestra resultados, deuda ni saldos bancarios a nadie.
- El índice de documentos de Drive lo ven todos los perfiles activos.
- Un adjunto se abre con la sesión de cualquier perfil activo que tenga su ubicación exacta (la ubicación solo figura
  en el registro al que pertenece, que sí está protegido por área). Listar carpetas de adjuntos es solo para
  Administrador, Gerencia y Consulta.
- Los adjuntos de los comprobantes B están en una carpeta aparte: los abren, los cargan y los borran solo Gerencia y
  Administrador, y nadie la lista. El servidor no guarda un comprobante B con el adjunto en la carpeta común.
- El cargo en cuenta corriente de una venta especial lo cobra y lo factura el servidor: desde la pantalla se le anotan
  observaciones y vencimiento, pero no se le cambia el estado, el importe, el cliente ni el comprobante.
- En un plan de pago, desde la pantalla se cargan los pagos de las cuotas; el acreedor, el tipo, el capital, los
  intereses y el proveedor no se cambian.
- Historial de operaciones, estado del servidor y «Usuarios y sistema»: solo los perfiles que ven todas las áreas.
- Leer documentos con IA («Completar desde una foto o PDF»): los perfiles que cargan gastos, compras, pagos y cobros.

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
- alta, modificación y baja en todas las colecciones (las que tienen pantalla, las protegidas y las 11 guardadas sin pantalla; en Clientes y Proveedores, que el alta directa es solo del Administrador), más configuración, planillas y su propio usuario; borrar un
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
Con el menú Ventas, el cierre de turno y las ventas especiales (fase 3): 3.407 comprobaciones, todas correctas; para
cada perfil se prueba además quién puede cerrar, revisar y cargar ventas especiales, pidiéndoselo al servidor.
Con los cierres de turno como área aparte, que Comercial no lee: 3.425 comprobaciones, todas correctas; se prueba además
que el Inicio no le ofrece a nadie un enlace a una pantalla que no ve.
Con Clientes y Proveedores en menú propio y la ficha guardada por el servidor (fase 4): 3.453 comprobaciones, todas
correctas; para cada perfil se le pide además al servidor el alta de una ficha, el alta con datos para transferir y el
cambio de razón social de un proveedor que ya tiene CBU.
Con Gastos, Compras y Pagos, Facturación y los comprobantes B (fase 5): 3.711 comprobaciones, todas correctas; las
colecciones de plata no las escribe ningún perfil desde el navegador, y los comprobantes B no llegan a nadie que no sea
Gerencia o Administrador. `tests/seguridad.mjs` (47 comprobaciones) le pide además al servidor, con la sesión de
Tesorería, lo que la pantalla no ofrece, y prueba la carpeta de adjuntos de comprobantes B con tres perfiles.
Con Black Edition (fase 6): 3.751 comprobaciones, todas correctas; a cada uno de los diez perfiles, sin la
habilitación, no se le dibuja el botón, el servidor no le entrega nada y la cartera no se lee directo contra la base.
`tests/black.mjs` (136 comprobaciones) y `tests/black.cjs` (78) prueban el espacio con y sin la habilitación.

## Asignar un perfil

Configuración → Usuarios y sistema: al crear la persona o desde el selector de su fila. Lo hace un Administrador.
