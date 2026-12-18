# Informe de pruebas integrales (etapa 6)

Los 25 puntos del plan de pruebas, con foco en que ningún movimiento se compute dos veces.
Este documento no contiene datos de la empresa: todas las cifras de las pruebas son inventadas.

## Resumen

- **25 puntos, 562 comprobaciones automáticas, todas bien**, sin errores en la página.
  (Fue el resultado de la etapa 6. La cifra de cada publicación posterior está en «Regresión»; la última, de la fase 7
  de la reingeniería, es de 734 comprobaciones, todas bien, más las 214 propias de Black Edition y las 107 de
  Administración, Órdenes de Trabajo y Flota.)
- La prueba encontró **ocho defectos**; los ocho se corrigieron y la prueba ahora los vigila
  ([modificaciones.md](modificaciones.md)). Cinco eran de doble cómputo o de importes que seguían contando después de anulados.
- Quedan **cinco observaciones** que no son errores de programa sino decisiones de criterio; se dejan anotadas sin cambiar nada.
- Las pruebas que cargan, modifican o borran se hicieron en una copia local del sistema con datos inventados.
  En el sitio publicado solo se leyó.

## Cómo se probó

**Con el sistema de verdad, no con una maqueta.** `tests/integral.cjs` levanta el sistema completo en la computadora
(página, base de datos, funciones del servidor, depósito de archivos y sus reglas de acceso, los mismos que se publican)
y lo maneja con un navegador real, como lo haría una persona: completa cada formulario, toca cada botón, confirma cada aviso.

**No alcanza con que se vea bien.** Cada operación se comprueba en tres lugares:

1. *en la pantalla*: el mensaje, la fila en la tabla, el estado;
2. *en la base*: el registro quedó guardado con el dato cargado, quién lo cargó y cuándo;
3. *en los resultados*: cuánto cambió cada total.

**La «foto» de resultados.** Antes y después de cada operación la prueba guarda todos los cálculos del sistema
(flujo de fondos, posición, saldos de caja y bancos, deuda, consolidado de egresos, cuentas por cobrar y por pagar)
y compara la diferencia con la que corresponde. Si una factura de 100 se paga, el flujo tiene que moverse 100: ni 0 ni 200.
Así se detecta un doble cómputo aunque la pantalla se vea correcta.

**Los permisos se prueban contra el servidor.** Además de mirar qué botones ve cada perfil, la prueba intenta leer y
escribir directo en la base con la credencial de esa persona, salteando la pantalla. Lo que no le corresponde tiene que
ser rechazado por el servidor.

## Resultado por punto

| # | Punto | Qué se comprobó | Comprobaciones | Resultado |
|---|---|---|---|---|
| 1 | Inicio y cierre de sesión | Usuario o contraseña incorrectos se rechazan sin decir cuál falló; ingreso; cierre; después de cerrar no se puede leer nada | 9 | Bien |
| 2 | Cambio de contraseña | La contraseña provisoria obliga a cambiarla antes de ver datos; se rechazan las cortas, las que no mezclan letras y números y las que contienen el nombre; la vieja deja de servir | 11 | Bien |
| 3 | Permisos por perfil | Gerencia, Tesorería y Consulta: qué menú ven, qué pueden cargar y qué rechaza el servidor cuando se intenta por fuera de la pantalla; cambio de perfil y baja de un usuario con efecto inmediato | 24 | Bien |
| 4 | Navegación entre módulos | Los diez módulos y sus secciones abren con su título, sin errores y sin pantallas vacías; las direcciones viejas llevan al lugar nuevo | 20 | Bien |
| 5 | Filtros por empresa | Al elegir una empresa, tablas, indicadores y totales muestran solo lo de esa empresa, y la suma de las empresas da el total del grupo | 10 | Bien |
| 6 | Carga de registros | Alta por formulario en 19 tipos de registro: queda en la base con el dato, el estado inicial, quién y cuándo | 82 | Bien |
| 7 | Edición de registros | Editar cambia solo lo que se tocó; guardar sin cambios no modifica nada; cancelar no guarda; los totales se mueven por la diferencia | 26 | Bien |
| 8 | Eliminación autorizada | Borrar pide confirmación y se puede recuperar desde el historial; los comprobantes no se borran, se anulan con motivo; lo anulado deja de sumar | 20 | Bien |
| 9 | Validación de campos | Faltantes, importes en cero o negativos, fechas imposibles: los rechaza el formulario y también el servidor; no queda nada guardado a medias | 21 | Bien |
| 10 | Prevención de duplicados | Cliente o proveedor repetido (con otra escritura), factura repetida, cheque repetido: el sistema avisa; cargar dos veces el mismo Excel no duplica | 23 | Bien |
| 11 | Cálculos financieros | Total de la factura, cuota de los sistemas francés, alemán y americano contra la fórmula | 6 | Bien |
| 12 | Calendarios de vencimientos | Cheques, cuotas de préstamos, cuotas de planes y vencimientos aparecen una vez, en su fecha, y salen al pagarse | 13 | Bien |
| 13 | Cheques | Emitidos y recibidos, serie de cheques, depósito, débito, rechazo y anulación; cada estado mueve la cartera y el banco una sola vez | 20 | Bien |
| 14 | Planes de pago | Préstamos (cuadro de cuotas, pago, anulación del pago, tasa variable), líneas de crédito y planes de la planilla: saldo, cuotas pagadas y pendientes | 47 | Bien |
| 15 | Caja | Ingresos y egresos, saldo = inicial + ingresos − egresos, anulación | 19 | Bien |
| 16 | Bancos | Saldos, movimientos y su efecto en la posición | 11 | Bien |
| 17 | Conciliaciones | Importar un extracto, emparejar cada línea con su registro del mismo banco, sin emparejar dos veces el mismo | 9 | Bien |
| 18 | Flujo de fondos | Cada operación del circuito medida por lo que cambia en el flujo (ver «Doble cómputo») | 73 | Bien |
| 19 | Reportes | Los totales de cada reporte coinciden con la suma de sus filas y entre sí | 9 | Bien |
| 20 | Exportaciones | Excel y PDF: mismas filas y mismos totales que la pantalla, respetando la empresa elegida | 8 | Bien |
| 21 | Documentación | Adjuntar, abrir y quitar un archivo; sin sesión el archivo no se puede bajar | 14 | Bien |
| 22 | Google Drive | La carpeta se lee y se busca; desde el sistema no se puede escribir el índice, y el servidor solo pide permiso de lectura a Drive | 9 | Bien |
| 23 | Auditoría | Cada alta, cambio, baja y anulación queda en el historial y en la auditoría del servidor; nadie puede modificar ni borrar esos registros | 58 | Bien |
| 24 | Respaldos | Respaldo manual, descarga, borrado de siete tipos de registro y restauración: vuelven todos y los resultados quedan iguales; restaurar dos veces no duplica | 14 | Bien |
| 25 | Rendimiento | Con 2.000 registros más: totales exactos, recálculo y cambio de sección en menos de un segundo ([rendimiento.md](rendimiento.md)) | 6 | Bien |

Las comprobaciones se cuentan en el punto al que más aportan; muchas operaciones sirven a varios puntos a la vez
(pagar una factura con cheque prueba carga, cheques, flujo y auditoría).

## Doble cómputo

Lo que la prueba mide, operación por operación. «Una vez» quiere decir que el total se mueve exactamente por el importe.

| Operación | Qué tiene que pasar | Resultado |
|---|---|---|
| Cargar una factura de proveedor | Suma en cuentas por pagar y en el flujo proyectado, una vez | Bien |
| Pagarla por transferencia | Sale de lo proyectado y entra en lo realizado: un solo egreso por el total | Bien |
| Pagarla con cheque | Queda el egreso y el cheque, vinculados; el flujo cuenta **solo el cheque**, en la fecha en que debita | Corregido |
| Pagar la factura de una orden de compra | Un solo pago de la orden; la orden queda sin saldo | Bien |
| Cobrar una cuenta con cheque | El cheque queda en cartera y no genera además un ingreso | Bien |
| Depositar, debitar o rechazar un cheque | Se mueve del proyectado al banco una vez; el rechazado vuelve a la deuda | Bien |
| Pagar una cuota de préstamo | Un solo egreso vinculado a la cuota; baja la deuda por el capital y la cuota sale del calendario | Bien |
| Anular ese pago | Todo vuelve exactamente al estado anterior | Bien |
| Pagar una cuota de un plan de la planilla | Deja de proyectarse y entra como egreso realizado | Corregido |
| Movimiento de caja | El saldo final del flujo lo cuenta una vez | Corregido |
| Anular un egreso, un cheque, una factura o un movimiento de caja | Deja de sumar en todos los totales | Corregido (caja y cuentas) |
| Conciliar un movimiento del banco | Se empareja con un solo registro; no crea otro | Bien |
| Restaurar un respaldo dos veces | No agrega nada la segunda vez | Bien |
| Cargar dos veces el mismo Excel de clientes | No duplica | Bien |

## Defectos encontrados y corregidos

La misma prueba se corrió contra la versión anterior del sistema (la publicada al terminar la etapa 5) y contra la
versión corregida, las dos en una copia local recién levantada:

| | Versión anterior | Versión corregida |
|---|---|---|
| Comprobaciones bien | 541 | 562 |
| Comprobaciones mal | 21 | 0 |

Las 21 que fallaban corresponden a estos ocho defectos (cheque: 1; cuota de plan: 7; caja: 5; cuentas: 2; fechas del
préstamo: 3; repetidos y avisos: 3). No falló ninguna otra: lo demás ya funcionaba bien y sigue igual.

| # | Defecto | Efecto | Corrección |
|---|---|---|---|
| 1 | Una factura pagada con cheque entraba dos veces en el flujo: como egreso del pago y como cheque emitido | El flujo mostraba el doble de salida | El flujo cuenta el cheque y no su egreso |
| 2 | La cuota de un plan de la planilla, marcada como pagada en el sistema, seguía proyectándose | Flujo, compromisos a 90 días, saldo de planes y alertas la mostraban como pendiente | Deja de proyectarse y entra como egreso realizado |
| 3 | Los movimientos de caja del período estaban en el saldo de caja y además se sumaban como movimientos | El saldo final del flujo quedaba corrido por ese importe | Se descuentan del saldo de partida |
| 4 | Un movimiento de caja anulado seguía contando | Saldo de caja y flujo equivocados | No suma |
| 5 | Los indicadores de cuentas por cobrar y por pagar sumaban las anuladas e ignoraban la empresa elegida | El número de arriba no coincidía con la tabla de abajo | Sin anuladas y solo de la empresa elegida |
| 6 | Se aceptaba un préstamo con el primer vencimiento anterior al desembolso | Cuadro de cuotas con fechas imposibles | Se rechaza al cargar |
| 7 | «S.A.» y «SA» se tomaban como nombres distintos | No avisaba de un cliente o proveedor repetido, y un comprobante podía no encontrar a su tercero | Se reconocen como la misma sigla |
| 8 | El control de datos avisaba «comprobantes sin vincular» por pagos de cuotas, cuyo beneficiario es el banco | Un aviso que no se podía resolver | Cuenta solo los que se pueden vincular |

En los datos reales ninguno de estos defectos estaba produciendo un número equivocado (`tests/integridad.cjs`): no hay
facturas pagadas con cheque, movimientos de caja ni cuentas anuladas cargados todavía. Hay una cuota de un plan de la
planilla registrada como pagada en el sistema, pero la planilla ya la da por pagada (el plan va por una cuota posterior),
así que no se contaba dos veces. Los defectos se corrigieron antes de que llegaran a afectar un resultado.

## Observaciones para decidir

No se cambió nada de esto: son criterios, no errores de programa.

1. **Saldo de bancos y pagos del período.** El flujo parte del saldo de bancos de hoy y además resta los pagos ya
   hechos en el período en curso. Si el saldo cargado ya incluye esos pagos, se restan dos veces.
   *Recomendación:* tomar como regla que lo realizado hasta la fecha del saldo ya está adentro del saldo, y que el
   flujo reste solo lo posterior. Necesita que cada saldo de banco tenga su fecha al día.
2. **Intereses de los planes de la planilla.** El flujo proyecta el capital de cada cuota, no el interés.
3. **Cobranza por transferencia.** Marcar una cuenta como cobrada por transferencia no deja un ingreso realizado en el
   flujo (sí lo deja el cobro con cheque, por el cheque).
4. **Cargas a mano sin vínculo.** Un egreso pagado con cheque y, aparte, el mismo cheque cargado a mano; o un egreso en
   efectivo y, aparte, el mismo movimiento en caja. El sistema no puede saber que son lo mismo: ahora lo avisa en
   Control de datos, pero no lo corrige solo. Usando «Pagar» desde la factura esto no ocurre.
5. **Ingresos anotados dos veces.** Cada ingreso al sistema queda en el registro de accesos y en el historial de operaciones.
   No afecta importes; hace más largo el historial.

## Regresión

Lo que ya funcionaba se volvió a probar con las correcciones puestas.

| Prueba | Qué cubre | Resultado |
|---|---|---|
| `npm test` | Funciones del servidor: permisos, importación de planillas, traspaso de GSala, validaciones | 53 de 53 |
| `npm run test:reglas` | Reglas de acceso de la base, perfil por perfil | 39 de 39 |
| `node tools/permisos-reglas.mjs --revisar` | Las reglas publicadas salen de la tabla de permisos y están al día | Al día |
| `npm run perfiles` | Los nueve perfiles en la pantalla y contra el servidor | 2.670 comprobaciones, 0 con problemas |
| `npm run e2e` | Recorrido de punta a punta de la etapa 1 a la 5 | Bien, sin errores en la página |
| Foto de resultados, sitio publicado | Los cálculos con los datos reales, antes y después de publicar | 192 cálculos iguales; cambian solo dos textos esperados (abajo) |

**Etapa 7.** Antes de publicar la corrección del impuesto de 2025 y los arreglos de pantalla que aparecieron al armar el
manual se repitió todo: `npm test` 53 de 53, reglas 39 de 39, perfiles 2.670 comprobaciones sin problemas, punta a punta
bien y la prueba integral con sus 562 comprobaciones bien. En una de tres corridas de la integral, un cobro con cheque no
cerró su ventana dentro del tiempo de espera; repetida dos veces (el tramo solo y la prueba completa) pasó sin diferencias,
así que quedó anotado como falla intermitente de la prueba y el paso informa ahora el estado del formulario si vuelve a
ocurrir.

**Ventas por turno (después de la etapa 7).** Antes de publicar la carga por turno se repitió todo en emuladores
limpios: `npm test` 68 de 68 (14 pruebas nuevas del cálculo de turnos e importes y una de permisos), reglas 39 de 39,
reglas al día, perfiles 2.723 comprobaciones sin problemas (incluye quién ve el bloque, quién puede cargar, la franja y la
configuración), punta a punta bien y la integral con 590 comprobaciones bien. La integral suma el tramo «6b · ventas por
turno»: configuración, aviso en todas las pantallas y en el menú, validaciones, importe y total calculados, registro
guardado, corrección sobre el mismo registro, turno sin ventas, una sola fuente para Comercial › Ventas, campana y saldo
de caja sin cambios. En la primera corrida fallaron dos pasos de prueba, no del sistema: la integral buscaba la fila de
GNC en una estación que nunca lo vendió (ahora lo agrega desde «+ Agregar otro producto», que es lo que haría una
persona) y la prueba de punta a punta no vio la pantalla del ERP a tiempo después de un cambio de contraseña; repetida
sola pasó sin errores, y ahora, si vuelve a fallar, muestra los errores de la página.

**Tesorería como en GSala y menú Caja.** Antes de publicar la nueva Tesorería y el menú Caja se repitió todo en
emuladores limpios: `npm test` 68 de 68, reglas 39 de 39, reglas al día (no cambian), punta a punta bien, perfiles 2.745
comprobaciones sin problemas y la integral con 593 comprobaciones bien. Se actualizaron las pruebas que nombraban las
secciones viejas: ahora esperan once módulos (con Caja), abren las cargas en Caja (saldos, extractos, conciliación,
ventas por turno) y los préstamos y acuerdos en Tesorería, y comprueban que todos los alias viejos lleven a su sección
nueva. La insignia de turnos sin cargar queda en Caja y en Ventas por turno. En la primera corrida la prueba de perfiles no
vio la pantalla del ERP a tiempo en el primer ingreso después de levantar los emuladores; repetida pasó sin problemas.

**Fases 0 y 1 de la reingeniería (16/12/2026).** Antes de publicar el selector de estaciones, el reparto entre
estaciones, el cuadro único de confirmación, la regla de tres niveles para quitar, el perfil Contador, la foto de datos
y la comparación con GSala se repitió todo en emuladores limpios: `npm test` 93 de 93 (maestro de estaciones y reparto,
regla para quitar, foto de datos, comparación con GSala y permisos nuevos), reglas 52 de 52 (incluye que un reparto que
no suma 100 % no se guarda ni escribiendo directo en la base, el motivo obligatorio al anular, el espacio reservado, los
recibos de haberes y dos pruebas que vigilan que las reglas no pasen el tope de Firestore), reglas al día, perfiles
3.474 comprobaciones sin problemas con los diez perfiles, punta a punta bien y la integral con 650 comprobaciones bien.

La integral suma el tramo «5-9 · estaciones, reparto entre estaciones y anulados» y «24 · foto de datos»: la barra
Grupo · Shell · YPF · Alvemem (logos, Alvemem siempre con Tolosa y Olmos juntas, la elección se mantiene al cambiar de
menú y al volver a entrar), los cuatro atajos de reparto y su validación, que un registro repartido entra una sola vez
en listas y totales, descartar, anular con motivo, reactivar, la lista de pendientes de repartir y su CSV, la foto de
datos (dos fotos seguidas idénticas; un cambio de importe aparece en la celda exacta) y el respaldo verificado. Al final
comprueba que ninguna escritura de toda la corrida haya salido sin pasar por el cuadro de confirmación y que no haya
aparecido ningún cuadro del navegador.

Las pruebas encontraron cinco defectos antes de publicar, todos corregidos ([modificaciones.md](modificaciones.md)):
el tope de las reglas con un registro repartido entre cuatro estaciones, el doble cómputo de un registro repartido, la
restauración bloqueada por las reglas nuevas, el aviso de la foto que se borraba y el bloque de Drive a la vista del
Contador. La prueba de perfiles y la de punta a punta se adaptaron a lo nuevo (diez perfiles, regla para quitar, cuadro
de confirmación).

**Fase 2 de la reingeniería: retiros (17/12/2026).** Antes de publicar el retiro de Tesorería, del estado de resultados
y de Proyectos se repitió todo en emuladores limpios: `npm test` 81 de 81 (salen las pruebas del cuadro de cuotas de
préstamos, entran siete del resumen para GSala y las de las colecciones guardadas sin pantalla), reglas 52 de 52, reglas
al día, perfiles 3.226 comprobaciones sin problemas con los diez perfiles, punta a punta bien y la integral con
566 comprobaciones bien. La regresión completa se corrió cuatro veces: la tercera después de aplicar las dos mejoras
que dejó la revisión de seguridad independiente del resumen para GSala, y la cuarta con los dos arreglos que salieron
de revisar el manual (más abajo), que sumaron dos comprobaciones a la integral.

La prueba integral se reescribió donde nombraba lo retirado y conserva los 25 puntos. Cambian cuatro:

| # | Antes | Ahora | Qué comprueba |
|---|---|---|---|
| 13 | Cheques | Pagos y cobros con cheque | Pagar una factura con cheque deja un solo egreso «Pagado» con medio «Cheque», anota banco, número y fecha en la factura y no crea ningún registro de cheque |
| 16 | Bancos | Retiros de la fase 2 | Las diez colecciones retiradas, cargadas con registros de prueba, no mueven ningún total, aviso ni indicador y el navegador no las pide; las 33 direcciones viejas abren Inicio con su aviso; el menú, el buscador y el Inicio no nombran nada retirado; modificar un egreso que tenía proyecto conserva el dato; la planilla de entrega de Proyectos trae proyectos, egresos vinculados y adjuntos; la cantidad de registros queda igual; el traspaso desde GSala responde que está retirado |
| 17 | Conciliaciones | Resumen para GSala | Apagado responde 503; sin clave o con clave equivocada, 401; otro método que no sea GET, 405; mes mal escrito, 400; con la clave, los totales por estación, rubro y mes coinciden con las sumas de la base; no viaja ningún nombre ni detalle; cambiar la clave invalida la anterior; revocarla lo apaga y borra la huella; cada movimiento queda en el registro de accesos |
| 18 | Flujo de fondos | Sin doble cómputo | Cada operación del circuito medida por lo que cambia en los egresos consolidados, lo pagado, lo pendiente, el saldo de caja y lo que hay para cobrar y para pagar |

El resto de los puntos se adaptó sin cambiar lo que prueban: nueve módulos en vez de once, formularios retirados que ya
no existen, permisos sobre las colecciones guardadas (las leen solo los perfiles generales, las escribe solo el
Administrador), y respaldo y restauración que incluyen bancos, préstamos, cheques y proyectos.

**Foto antes y después, con los mismos datos de ejemplo.** Se tomó la foto de resultados con el programa anterior y con
el nuevo sobre la misma base (los datos de ejemplo del manual): 192 cálculos y 48 secciones antes, 124 y 33 después, sin
errores en la página. Cada diferencia está explicada en [modificaciones.md](modificaciones.md) («Reingeniería · fase 2:
retiros»): 22 cálculos retirados, 5 nuevos, 4 que cambian por lo que dejan de mirar y el resto igual cifra por cifra;
15 secciones retiradas y 9 que cambian de texto. La cuenta de registros por colección (31 colecciones), la suma de
egresos por estación y rubro y las filas de cada planilla dan igual; la única diferencia es el renglón del historial que
anota el ingreso de la segunda medición.

Las pruebas encontraron dos defectos antes de publicar, los dos corregidos:

- El costo laboral de 2026 sumaba meses sin ventas cargadas, que el cuadro anterior no incluía: las cifras de tres
  unidades cambiaban. Ahora usa el mismo criterio de antes y da las mismas cifras.
- La lista de proveedores que completa el formulario de órdenes de compra quedó fuera de su sección y se armaba para
  todos los perfiles, también para los que no leen proveedores (no recibían ningún dato: la lista les quedaba vacía, pero
  la prueba de perfiles lo marca). Volvió a su sección.

Al revisar las capturas del manual, ya con la fase publicada (`70fb37a`), aparecieron dos más, corregidos en la
publicación siguiente:

- El aviso de una dirección retirada («Tesorería ahora está en GSala Finanzas…») se dibujaba al pie del Inicio y en una
  pantalla común había que bajar para verlo. Ahora va arriba de todo. La integral comprueba que se vea sin bajar.
- La nota del formulario de planes de pago todavía mandaba a cargar los préstamos bancarios en «Deudas y
  financiamiento». Ahora dice que se llevan en GSala Finanzas. La integral revisa todos los textos de la página,
  también los de los formularios cerrados, para que ninguno nombre una pantalla retirada.

**Restauración con el respaldo real (fase 0).** El último respaldo del sitio publicado se bajó con la función del
Administrador, se restauró con «Importar datos» en un emulador limpio y se compararon los cálculos del sistema restaurado
(con el programa nuevo) contra los del sitio publicado (con el programa anterior): los 188 cálculos que no dependen de
Google Drive dieron iguales en las cuatro vistas (Grupo, Shell, YPF y Alvemem). Las únicas diferencias fueron las
esperadas: el índice de Drive (no forma parte del respaldo), la lista de usuarios, el historial de la sesión de prueba, la
fecha de importación de una planilla y las pantallas nuevas. Los archivos de esa prueba tienen datos reales: quedaron
fuera del repositorio.

**Fase 3 de la reingeniería: Ventas (17/12/2026).** Antes de publicar el menú Ventas, el cierre de turno, las ventas
especiales y el Resumen de ventas se repitió todo en emuladores limpios: `npm test` 103 de 103 (entran las pruebas de
las reglas del cierre y de las ventas especiales, las del precio de cartel con vigencia y una del resumen para GSala
con ventas especiales), reglas 57 de 57 (cinco nuevas: un turno cerrado traba sus filas; una fila de ventas se guarda
solo con su forma exacta; el cargo de una venta especial no se anula ni se cambia desde la pantalla; las colecciones
protegidas no las escribe ningún perfil; y los precios de cartel los carga Comercial), reglas al día, perfiles 3.407
comprobaciones sin problemas con los diez perfiles, punta a punta bien y la integral con 617 comprobaciones bien, sin
errores en la página.

**Después de publicar la fase 3: Comercial sin cierres de turno.** Los cierres pasaron a un área propia que Comercial
no lee. Se repitió todo en emuladores limpios: `npm test` 103 de 103 (la tabla de permisos comprueba que Comercial ve
las ventas y las ventas especiales pero no los cierres ni la pantalla Ventas por turno, y que todo el que carga
turnos lee los cierres), reglas 57 de 57 (la base le niega a Comercial un cierre suelto y la lista de cierres, y le
sigue entregando ventas por turno y ventas especiales), reglas al día, perfiles 3.425 comprobaciones sin problemas
(suma que «Turnos pendientes» del Inicio aparece solo a quien ve Ventas por turno, y que «Ventas del día» lleva a una
pantalla que la persona ve), punta a punta bien y la integral con 617 comprobaciones bien, sin errores en la página.
Al mirar la pantalla con un usuario Comercial apareció un defecto que las pruebas no cubrían: el Inicio le seguía
mostrando «Turnos pendientes» y lo contaba como tema atrasado, con un enlace a una pantalla que ya no ve. Se corrigió
y se agregó la comprobación.

La integral suma el tramo «6c · cierre de turno, ventas especiales y resumen de ventas», que comprueba con el sistema
entero, en la pantalla y en la base:

| Criterio de aceptación | Cómo se comprueba |
|---|---|
| Un solo formulario para cargar un turno | El formulario de Operativo ya no existe; su dirección vieja abre Resumen de ventas; después de guardar la carga se abre el cierre de ese mismo turno |
| No se cierra con diferencia sobre la tolerancia sin motivo | Con $ 9.910 de diferencia cierra «Cerrado»; con $ 49.990 el servidor lo rechaza hasta que se elige el tipo de motivo y se escribe la explicación, y queda «Con diferencia» |
| Los litros de una venta especial por surtidor no superan los del turno, y los litros del día no cambian | Una cantidad mayor se rechaza; guardada la venta, los litros del día son los mismos y el total baja exactamente el descuento |
| La suma de los turnos es igual al Resumen de ventas, al centavo | Por estación y por estación y producto, con ventas por surtidor, por cantidad y con envío (con flete) cargadas; la tabla de la pantalla muestra el mismo total; no aparece ninguna columna de costos ni de márgenes |
| Los turnos anteriores se ven igual y suman lo mismo | Foto de antes y después (abajo); además, los turnos anteriores al primer cierre no reciben ningún reclamo |

Además: un turno cerrado no se puede corregir desde la pantalla ni escribiendo directo en la base; un turno sin ventas
se cierra en cero; no se cierra un turno si el anterior de la estación sigue abierto; una venta «A cuenta» sin cliente
o con una patente mal escrita se rechaza; la venta «A cuenta» crea su cargo en la cuenta corriente y la anulación lo
deja «Anulado»; ese cargo no se puede anular ni quitar desde Cuentas corrientes; el resumen para GSala da el mismo
total de ventas especiales que la base; cargar o anular una venta especial reabre el turno cerrado; «Revisado» y la reapertura con motivo
quedan en el historial del turno; la caja histórica muestra sus movimientos y su saldo sin ningún botón de carga.

Queda una aceptación que ninguna prueba automática puede dar: **que un encargado real cargue y cierre un turno en menos
de tres minutos.** Se mide en la estación, con una persona.

**Foto antes y después de la fase 3, con los mismos datos de ejemplo.** 124 cálculos antes y después; 33 secciones
antes y 31 después, sin errores en la página. Las ventas dan igual al centavo en las cuatro vistas (Grupo, Shell, YPF y
Alvemem), tanto en el cálculo de siempre (ventas por turno) como en el nuevo Resumen de ventas contra el cuadro que
reemplaza. Las diferencias son las esperadas: el cuadro viejo de ventas por producto pasa a ser el Resumen de ventas;
los avisos y los documentos de Drive nombran «Ventas» donde decían «Caja», «Comercial» u «Operativo»; salen cuatro
secciones (tablero, operación del período y volúmenes de Operativo, y Ventas de Comercial) y entran dos (Ventas
especiales y Resumen de ventas); y la campana tiene dos avisos más porque la segunda foto se tomó más tarde el mismo
día, con más turnos vencidos.

**Tope de la base (1.000 comprobaciones de reglas por operación).** La prueba de reglas vigila las operaciones más
pesadas con las reglas tal cual y con unas 200 comprobaciones de más. En esta fase detectó que la primera versión de
la regla de ventas por turno superaba el tope al corregir una fila; se acortó antes de publicar. Medido aparte, cada
operación aguanta estas comparaciones de más antes del tope (versión publicada → fase 3): alta de una factura repartida
60 → 60; anulación de una factura 65 → 65; alta de un egreso repartido 70 → 70; cobro de una cuenta corriente repartida
65 → 60 (ahora también mira si es el cargo de una venta especial); alta de una fila de ventas por turno 80 → 100 o más;
cambio de una fila 80 → 90.

**Revisión independiente.** Una revisión de solo lectura, hecha por separado antes de publicar, buscó cómo saltearse el
cierre de turno. Sus hallazgos y lo que se hizo con cada uno están en [modificaciones.md](modificaciones.md); todos
quedaron con prueba (unitaria, de reglas o integral).

Las pruebas encontraron dos defectos antes de publicar, corregidos: la insignia de turnos pendientes no aparecía en el
botón «Ventas» del menú, y la regla de ventas por turno superaba el tope de la base ([modificaciones.md](modificaciones.md)). En las primeras corridas fallaron además pasos de la
prueba, no del sistema, que se adaptaron a las pantallas nuevas (el texto de la franja de aviso, celdas que ahora
tienen dos botones, la caja que ya no se carga desde la pantalla).

**Reingeniería, fase 4: Proveedores y Clientes.** Clientes y Proveedores tienen menú propio, la ficha la guarda el
servidor (CUIT único, datos para transferir con confirmación reforzada), las órdenes de compra, los egresos y las
pólizas se cruzan contra el maestro, y la pantalla Oportunidades se retiró con sus datos guardados. Se repitió todo en
emuladores limpios: `npm test` 115 de 115 (suma once pruebas de la ficha: CUIT y CBU con dígito verificador,
ficha completa o incompleta, estaciones, cruce por CUIT y por razón social, límite de crédito, patentes autorizadas y
cambio de razón social o de CUIT),
reglas 59 de 59 (el alta directa de una ficha es solo del Administrador; nadie más cambia desde el
navegador la razón social, el CUIT, la condición de IVA ni los datos para transferir; Oportunidades quedó como las
colecciones guardadas sin pantalla), reglas al día, perfiles 3.453 comprobaciones sin problemas con los diez perfiles
(suma, para cada uno, pedirle al servidor el alta de una ficha, el alta con datos para transferir y el cambio de razón
social de un proveedor que ya tiene CBU, y mirar si el formulario le deja escribir CBU, alias y titular), punta a punta bien y la integral con 652 comprobaciones bien, sin
errores en la página.

La integral suma el tramo «10b · maestros de Clientes y Proveedores», que comprueba con el sistema entero, en la
pantalla y en la base, los cuatro criterios de aceptación de la fase:

| Criterio de aceptación | Cómo se comprueba |
|---|---|
| No se puede cargar dos veces el mismo CUIT en un maestro | Al cargar un cliente con un CUIT que ya existe el servidor lo rechaza y la pantalla ofrece abrir la ficha existente; lo mismo en Proveedores y en la importación desde Excel, que completa la ficha existente en vez de crear otra. El alta directa en la base, salteando al servidor, se le niega a todos menos al Administrador (prueba de reglas y de perfiles) |
| Ningún registro perdió el texto de proveedor o cliente que tenía | Se cargan órdenes de compra, egresos y una póliza «viejos», con el proveedor escrito a mano; después de vincularlos uno por uno, de a varios y por CUIT, el texto original y los importes de cada registro son los mismos, y lo único que se agregó es el vínculo. Una ficha vieja, sin los campos nuevos, se abre, se completa y conserva lo que tenía |
| La lista de registros sin vincular está entregada | Proveedores › Sin vincular muestra los registros agrupados por nombre, separa «Coincide el CUIT», «Razón social igual» y «Proveedor sin vincular», deja vincular de a uno o por grupo, y ofrece descargar la lista como planilla |
| El cambio de CBU pide la confirmación reforzada | Al cambiar el CBU o el alias de un proveedor que ya los tenía aparece el cuadro con el dato anterior y el nuevo y la casilla «Lo confirmé con el proveedor por un teléfono que ya conocía»; sin tildarla no guarda. Llamado directo, el servidor tampoco lo acepta sin esa confirmación. El cambio queda en el historial de la ficha con el CBU enmascarado, y solo lo pueden hacer Administrador, Gerencia y Administración |

Además: un cliente con cuenta corriente no se guarda sin límite de crédito y plazo (ni desde el formulario ni llamando
al servidor); el consumidor final se guarda sin CUIT; un CBU con el dígito verificador mal se rechaza; las patentes se
guardan ordenadas y sin repetir; el filtro de estación muestra las fichas que operan en esa estación; la orden de compra
y la póliza exigen un proveedor del maestro y ofrecen «Agregar proveedor» sin perder lo escrito; una venta especial a
cuenta que supera el límite de crédito, o con una patente que no está entre las autorizadas, lo advierte antes de
guardar sin impedirlo (tramo 6c); y la colección Oportunidades, cargada con un registro de prueba, no llega al navegador
ni mueve ningún total, y sus dos direcciones viejas llevan al Inicio con el aviso de retiro (35 direcciones retiradas en
total).

**Revisión independiente.** Una revisión de solo lectura, hecha por separado antes de publicar, buscó cómo saltearse
las reglas de la fase con un usuario que no es Administrador. Encontró cuatro cosas, corregidas antes de publicar
([modificaciones.md](modificaciones.md)), y cada una quedó con prueba: la razón social de un proveedor con CBU la
cambia solo quien carga los datos para transferir (unitaria y perfiles); en el historial el cambio de CBU va primero y
no se pierde con textos largos (integral); el historial de una ficha descartada no lleva el CBU completo; y editar una
orden ya vinculada sin tocarle el proveedor no le cambia el texto, el CUIT, el vínculo ni el importe (integral).

**Foto antes y después de la fase 4, con los mismos datos de ejemplo.** 124 cálculos antes y después. Cambian solo los
esperados: los documentos de Drive y la lista de fuentes nombran «Clientes», «Proveedores» y «Ventas» donde decían
«Comercial» y «Administración»; sale el indicador «Clientes registrados» del tablero comercial, que ahora está arriba
de la lista de Clientes; cambian las pantallas de Clientes y Proveedores, aparece «Sin vincular» y se va Oportunidades.
Ningún importe cambia. La foto se repitió después de las correcciones de la revisión independiente, con el mismo
resultado.

En las primeras corridas fallaron pasos de la prueba, no del sistema, que se adaptaron a las pantallas nuevas: diez
módulos en vez de nueve, un menú con una sola sección (Clientes), el alta directa de fichas que ahora es solo del
Administrador, y un paso que esperaba el rechazo del servidor cuando el formulario ya lo frena antes.

**Reingeniería, fase 5: Gastos, Compras y Pagos, Facturación.** Los gastos, los comprobantes, las órdenes, las
recepciones, los pagos y los cobros los escribe solo el servidor; hay un libro único de comprobantes A, con clave que
no se repite, y los comprobantes B aparte; las compras van encadenadas (orden, recepción, comprobante y pago); las
cuentas corrientes se calculan. Se repitió todo en emuladores limpios: `npm test` 191 de 191, reglas 63 de 63, reglas
al día, perfiles 3.711 comprobaciones sin problemas con los diez perfiles, punta a punta bien, la integral con 762
comprobaciones bien y sin errores en la página, y la prueba nueva de seguridad (`npm run seguridad`) con 47
comprobaciones bien.

La integral comprueba, con el sistema entero, en la pantalla y en la base, los criterios de aceptación de la fase:

| Criterio de aceptación | Cómo se comprueba |
|---|---|
| La suma de egresos por estación y mes es igual antes y después de la conversión de rubros | Con una copia de los datos reales cargada en el emulador (no queda en el repositorio): 45 combinaciones de estación y mes, ninguna distinta, y el mismo total. La prueba unitaria repite la cuenta con datos inventados para las catorce categorías anteriores |
| Cargar el comprobante de una compra crea un gasto y solo uno, aun con un corte de conexión | Orden, recepción y comprobante: queda un gasto. Repetir la misma carga con los mismos códigos (lo que hace la pantalla cuando reintenta) devuelve lo ya guardado y no crea otro. Se probó repitiendo la llamada, no cortando la red |
| Un comprobante repetido no se puede guardar | El mismo emisor, letra, punto de venta y número, aunque se escriba con los ceros de relleno, se rechaza con el aviso del comprobante que ya está |
| Pagar no crea un segundo gasto | Después de pagar por transferencia y con cheque sigue habiendo un solo gasto, ahora «Pagado», y la suma por estación y mes no cambia |
| El saldo de un proveedor es el mismo en su ficha y en Pendientes de pago | Se compara proveedor por proveedor, en la base y en lo que muestra la pantalla, antes y después de pagar |
| Un plan con un banco como acreedor se rechaza con el mensaje que deriva a GSala | En la pantalla y llamando directo al servidor, con varios nombres de banco |

Las pruebas de pantalla se adaptaron a las ventanas nuevas. Lo que ya no existe se reemplazó por lo que corresponde
ahora: un gasto no se edita ni se descarta (se paga en parte, se paga el resto y se anula); el pago ya no «hereda el
reparto» en un segundo gasto (se comprueba que el gasto del comprobante queda pagado con su reparto); y el número de
cheque queda como referencia del pago, sin crear un cheque en el ERP.

Al adaptar las pruebas aparecieron ocho defectos de pantalla, corregidos y vigilados por la prueba
([modificaciones.md](modificaciones.md)): «Nueva operación» y el botón «Repartir» le aparecían solo al Administrador;
a Consulta, Recursos Humanos y Contador les salía un aviso de totales incompletos por listas que no leen; la fecha de
anulación salía vacía en Anulados; Excel y PDF de Todos los gastos no bajaban nada; el filtro «Estado» de esa tabla
la vaciaba; y la ventana «Elegir la estación» guardaba pero no se cerraba.

**Revisión independiente.** Una revisión de solo lectura, hecha por separado antes de publicar, buscó cómo saltearse
las reglas de la fase con un usuario que no es Administrador. Encontró dieciséis cosas, corregidas antes de publicar
([modificaciones.md](modificaciones.md)). La prueba `tests/seguridad.mjs` las intenta llamando al servidor a mano con
la sesión de Tesorería, y comprueba el rechazo y que los registros ajenos quedan como estaban: pisar un pago o un gasto
con un código repetido, cambiarle el proveedor o la estación a un registro guardado, pagar el comprobante de otro,
compensar con un importe negativo, facturar dos veces una venta especial, pagar dos veces con la misma operación, usar
un enlace de afuera como adjunto, anular un gasto de un comprobante pagado, y abrir o subir adjuntos de comprobantes B
con un perfil que no es Gerencia ni Administrador. Las pruebas de reglas de la base suman el cargo de una venta
especial y los datos fijos de un plan, y las unitarias tres casos. Una de las correcciones dejó la ventana «Pagar» de un
gasto sin abrir; lo detectó la integral y se corrigió antes de seguir.

**Ajustes de presentación después de armar el manual de la fase 5.** Con las capturas a la vista se corrigieron las
tarjetas de Gastos › Resumen (los importes largos se partían) y un título de Planes de pago. No cambian datos ni
cálculos. Se repitió la regresión completa con esos cambios: pruebas unitarias 191 de 191, reglas 63 de 63, integral
762 bien y 0 mal, perfiles 3.711 correctas y 0 con problemas, `npm run seguridad` 47 bien y 0 mal, y la prueba de punta
a punta sin errores.

**Foto antes y después de la fase 5, con los mismos datos de ejemplo.** Cambian solo los cálculos esperados (49): los
que nombran los rubros nuevos, las secciones nuevas del menú y las cuentas corrientes, que ahora salen del libro. La
suma de egresos por estación y mes es la misma.

### Fase 6 — Black Edition

La fase suma la cartera de cheques reservada, con su botón, su historial y su respaldo, y no toca ningún cálculo del
resto del sistema. Se repitió todo en emuladores limpios: `npm test` 207 de 207 (16 son de Black Edition), reglas 63
de 63, reglas al día, perfiles 3.751 comprobaciones sin problemas con los diez perfiles (40 más que antes: las de Black Edition), `npm run seguridad` 47
bien, punta a punta bien y la integral con 762 comprobaciones bien y sin errores en la página: las mismas 762 de la
fase 5, porque la fase no cambia nada de lo que la integral mira.

Black Edition tiene dos pruebas propias, que corren con los usuarios de `npm run perfiles:sembrar` (los diez perfiles
sin habilitación y tres usuarios habilitados, uno de ellos con perfil Consulta):

- **`npm run black`** (`tests/black.mjs`): 136 comprobaciones, todas bien. Llama al servidor y a la base a mano, sin
  pasar por la pantalla, con la sesión de cada usuario.
- **`npm run black:pantalla`** (`tests/black.cjs`): 78 comprobaciones, todas bien. Recorre la pantalla en computadora
  y en celular: el botón y sus estados, la cartera, el formulario, los cuadros de confirmación, el adjunto, el
  historial, los accesos y el respaldo.

Los criterios de aceptación de la fase, y cómo se comprueba cada uno:

| Criterio de aceptación | Cómo se comprueba |
|---|---|
| Un Administrador sin habilitación no ve el botón ni puede leer la colección directo contra la base | Con el Administrador de prueba, que no tiene la habilitación: el botón y la pantalla no existen en la página; pedir la cartera, el historial o el estado del respaldo directo a la base contesta «sin permiso»; las seis funciones de Black Edition lo rechazan; y la carpeta de adjuntos no se lee ni se lista. La prueba de perfiles repite lo mismo con cada uno de los diez perfiles |
| La diferencia se escribe a mano | El formulario no la propone ni la calcula: en «Entregado», «Negociado» y «Cobrado» no deja guardar con el campo vacío, y acepta el cero escrito |
| El importe aplicado no se puede escribir y siempre es importe menos diferencia | En la pantalla el campo es de solo lectura y cambia al escribir la diferencia. Al servidor se le manda a mano un importe aplicado distinto: lo ignora y guarda importe menos diferencia |
| Una diferencia distinta de cero no se guarda sin motivo | Rechazado en la pantalla y llamando directo al servidor. También: la negativa exige «Ajuste a favor», la mayor al 15 % exige tildar «Revisé la diferencia», y una mayor que el importe no se guarda |
| El respaldo general no contiene los cheques de Black Edition | Se hace un respaldo general y una foto de datos con cheques cargados y se revisa el archivo: no están la cartera ni su historial. El respaldo reservado va en un archivo aparte que solo baja quien tiene la habilitación |
| Cheque duplicado | El mismo número, banco y librador no se guarda dos veces, aunque se escriba con otras mayúsculas, acentos, puntos o «S.A.», ni cuando dos personas lo cargan a la vez |
| Hernán aprobó el botón visto en su pantalla y en su celular | **Pendiente: lo tiene que mirar él.** La prueba comprueba las medidas y los cinco estados contra la especificación (36 px de alto, isotipo de 22 px, versión angosta de 36 × 36, nombre accesible), en computadora y en un celular simulado |

**Revisión independiente.** Antes de publicar, una revisión hecha por separado buscó cómo llegar a la cartera sin la
habilitación. Encontró doce cosas, corregidas antes de publicar y vigiladas por las pruebas
([modificaciones.md](modificaciones.md)). Las principales: un Administrador sin habilitación podía generarle una
contraseña provisoria a una persona habilitada y entrar con su usuario (ahora solo lo hace otra persona habilitada);
la primera habilitación se podía volver a pedir si alguna vez no quedaba nadie habilitado (ahora se da una sola vez
en la vida del sistema); los adjuntos se abrían con un enlace que servía fuera del sistema (ahora los entrega el
servidor, solo a quien tiene la habilitación); y a quien se le quitaba la habilitación le quedaba la pantalla abierta
hasta recargar (ahora se cierra en el momento).

**Ajustes en las pruebas, no en el sistema.** Tres fallas que aparecieron al repetir la regresión eran de las pruebas:

- La integral, la de punta a punta y la de perfiles usaban la fecha del navegador de prueba, que está en hora
  universal. Entre las 21 y las 24 de Argentina ese navegador ya está en «mañana» y el servidor, con razón, rechaza la
  fecha. Ahora el navegador de prueba usa la hora de Argentina.
- Al cerrar la sesión el sistema recarga la página. La integral y la de punta a punta escribían el usuario siguiente
  antes de que terminara la recarga y lo escrito se perdía. Ahora esperan la recarga.
- La pantalla de cambio de contraseña lleva el cursor al primer campo apenas aparece. La de punta a punta escribía en
  ese mismo instante y a veces un campo quedaba vacío. Ahora espera un momento, como una persona.

La prueba de punta a punta se repitió cuatro veces seguidas después de los ajustes, todas bien.

### Fase 7 — Administración, Órdenes de Trabajo, Flota y Vehículos

La fase ordena Administración en cinco partes (Societario, Contratos, Seguros, Habilitaciones y Vencimientos legales),
separa Órdenes de Trabajo y Flota y Vehículos en dos módulos propios y pasa al servidor todo lo que crea gastos o
cambia una fecha que avisa (pólizas, órdenes, vehículos, permisos y la revisión de vencimientos). Se repitió todo en
emuladores limpios: `npm test` 222 de 222 (15 son de la fase), reglas 63 de 63, reglas al día, perfiles 3.843
comprobaciones sin problemas con los diez perfiles, `npm run seguridad` 47 bien, Black Edition 136 y 78 bien, punta a
punta bien y la integral con 734 comprobaciones bien y sin errores en la página (28 menos que en la fase 5:
son sobre todo las de alta y auditoría de los cinco formularios generales que la fase reemplazó; lo que hacían lo cubren
ahora las dos pruebas propias de la fase).

La fase tiene dos pruebas propias, que corren con los usuarios de `npm run perfiles:sembrar`:

- **`npm run operativo`** (`tests/operativo.mjs`): 71 comprobaciones, todas bien. Llama al servidor con la sesión de
  cada perfil: pólizas con cuotas y su reparto entre estaciones, órdenes de trabajo de punta a punta, vehículos con
  VTV, patente y asignaciones, permisos, revisión de vencimientos cargados a mano y la conversión de mantenimientos.
- **`npm run operativo:pantalla`** (`tests/operativo.cjs`): 36 comprobaciones, todas bien. Recorre los menús, la
  ficha del vehículo, la ventana de la póliza, las agendas y lo que ve cada perfil.

| Criterio de aceptación | Cómo se comprueba |
|---|---|
| Un seguro se carga en un solo formulario y aparece en la ficha del vehículo, en las dos agendas y en Gastos | Se carga una póliza de tres cuotas por su ventana. La ficha del vehículo la lee de la póliza (no tiene fecha propia), las dos agendas (Vencimientos legales y la de Flota) la muestran y en Gastos aparecen las tres cuotas, con origen «Póliza», imputadas a la estación del vehículo (o repartidas si la póliza cubre dos) |
| Ningún vehículo queda sin su fecha de seguro | Un vehículo sin póliza vigente figura en la lista «Sin póliza» de Flota › Vencimientos y en el tablero de Seguros, con la fecha que tenía escrita antes, si tenía |
| La cantidad y el costo total de mantenimientos es igual antes y después de la conversión | La conversión pasa cada mantenimiento a una orden de trabajo finalizada: la prueba compara cantidad y suma de costos antes y después, comprueba que no crea gastos y que correrla otra vez no duplica nada. Si ya existe una orden con el mismo código, usa otro libre y no se saltea el mantenimiento |
| Finalizar una orden con costo crea un gasto y solo uno | Se finaliza una orden con su comprobante y se reintenta la misma llamada: un solo gasto, en Mantenimiento, con origen la orden. Reabierta y vuelta a finalizar, no crea otro; finalizada sin costo, no crea ninguno |
| Cada vencimiento manual queda vinculado a su origen o explicado | Los vencimientos cargados a mano aparecen como «sin revisar» hasta que se los vincula con su registro de origen o se escribe por qué no lo tienen (una explicación corta se rechaza). La revisión no borra nada: queda en el historial |

**Lo que se corrigió durante las pruebas.** La prueba de perfiles encontró que tres pantallas armaban totales con
datos de un área que el perfil no lee: el tablero de Seguros usaba la flota y los gastos (que no ven Finanzas,
Tesorería, RRHH ni el perfil de Administración, según el caso) y la lista de vehículos y la agenda de Flota usaban las
pólizas (que no ve Comercial). Ahora esas pantallas no piden lo que el perfil no lee y muestran «—» con una nota que
dice dónde se ve. La prueba operativa encontró que la conversión de mantenimientos se salteaba uno si ya existía una
orden con el mismo código; ahora lo convierte con otro código libre.

**Ajustes en las pruebas, no en el sistema.** La integral, la de punta a punta y la de reglas se actualizaron a los
trece módulos del menú y a que seguros, vencimientos, órdenes, vehículos y mantenimientos ya no se cargan con el
formulario general sino con sus propias ventanas (y solo el servidor los escribe). Los formularios que quedan piden
datos nuevos (tipo de contrato, sociedad, organismo, contraparte elegida del maestro y el archivo obligatorio en
Documentos). Dos comprobaciones de la integral miraban la base antes de que el servidor terminara de vincular y una
esperaba la auditoría del volumen solo cuatro minutos: ahora esperan a que el cambio llegue (hasta quince segundos y
seis minutos).

### Fase 8 — Recursos Humanos y perfil Contador

La fase suma los recibos de haberes (carga, reemplazo con versiones, anulación con motivo y cierre del período), la
matriz anual, el aviso de faltantes, el costo laboral calculado desde los recibos, los totales de haberes por estación
para Gastos y el perfil Contador con su entrada directa a Recursos Humanos. Se repitió todo en emuladores limpios:
`npm test` 232 de 232 (10 son de la fase), reglas 63 de 63, reglas al día, perfiles 3.983 comprobaciones sin problemas
con los diez perfiles, `npm run seguridad` 47 bien, Black Edition 136 y 78 bien, órdenes y flota 71 y 36 bien, punta a
punta bien y la integral con 734 comprobaciones bien y sin errores en la página.

La fase tiene dos pruebas propias, que corren con los usuarios de `npm run perfiles:sembrar`:

- **`npm run haberes`** (`tests/haberes.mjs`): 85 comprobaciones, todas bien. Llama al servidor y al depósito de
  archivos con la sesión de cada perfil: la carpeta de recibos (quién lee, quién sube, solo PDF de hasta 5 MB, sin
  pisar ni borrar), el Contador contra la carpeta general y contra las demás colecciones, las validaciones del recibo,
  el alta repetida, los totales por estación, el aviso de variación, modificar, reemplazar, anular, cerrar y reabrir el
  período, el día del aviso y el historial.
- **`npm run haberes:pantalla`** (`tests/haberes.cjs`): 32 comprobaciones, todas bien. Entra como Contador, Recursos
  Humanos y Finanzas: menús, entrada directa, direcciones bloqueadas, carga desde la grilla, recibo repetido, matriz,
  costo laboral, campana, celular, baja sin fecha y la tarjeta de Gastos.

| Criterio de aceptación | Cómo se comprueba |
|---|---|
| El Contador ve los cuatro submenús de RRHH y ningún otro menú, botón ni aviso | Al entrar cae en Recursos Humanos › Tablero (no en Inicio); el menú tiene solo Recursos Humanos con Tablero, Legajos, Costo laboral y Cumpleaños; las direcciones de otras secciones no abren; la campana muestra solo el aviso de recibos |
| El Contador no lee otra colección ni abre un adjunto ajeno, ni con la dirección exacta | Contra el servidor y las reglas: facturas, gastos y demás colecciones le dan «permiso denegado»; un archivo de la carpeta general con su dirección exacta, también. No puede subir a la carpeta general |
| Un perfil sin acceso a RRHH no abre un recibo con su dirección exacta | Finanzas, Administración y Consulta piden el PDF de un recibo con su dirección exacta y el depósito lo niega (la regla es la misma para todo perfil que no lee los recibos); nadie, tampoco quien los lee, puede listar la carpeta |
| No se cargan dos recibos para la misma persona, período y tipo | El servidor rechaza el segundo alta (salvo el reintento idéntico de la misma persona); la pantalla ofrece «Reemplazar el archivo» |
| La matriz anual marca faltantes y «no corresponde» | Prueba unitaria: una persona dada de baja en junio figura con «Falta» hasta junio y «No corresponde» desde julio; una que ingresó en marzo, «No corresponde» en enero y febrero; los meses que todavía no pasaron, «Futuro». En pantalla, la prueba comprueba ✓, «Falta» y «—» en la fila de una persona |
| Gastos muestra el total de haberes por estación sin nombres | Finanzas ve la tarjeta «Haberes por estación» con netos y cargas sociales por mes y estación; los totales no tienen nombres y Finanzas no puede leer los recibos |
| RRHH tiene exactamente cuatro submenús | La prueba cuenta los submenús en el menú lateral |

**Lo que se corrigió durante las pruebas.** La prueba de perfiles encontró que Consulta veía Recursos Humanos › Costo
laboral, que ahora sale de los recibos y Consulta no los lee: la pantalla quedaba vacía. Ahora Consulta no ve esa
sección (los otros tres submenús, sí). La prueba de pantalla encontró que el Contador alcanzaba a ver Inicio un
instante antes de que llegaran sus permisos: ahora va directo a Recursos Humanos.

**Ajustes en las pruebas, no en el sistema.** La de perfiles esperaba que el navegador todavía no pidiera los recibos y
que todos los perfiles menos Consulta subieran a la carpeta general; la de reglas esperaba que Recursos Humanos y el
Contador escribieran los recibos directo en la base. Ahora los recibos los escribe solo el servidor y el Contador sube
únicamente a la carpeta de recibos: las pruebas comprueban eso.

## Verificación en el sitio publicado

Solo lectura, con el perfil Administrador.

Versión publicada: `2396d07`. La publicación corrió sola al subir los cambios (pruebas rápidas, reglas, armado y despliegue).

| Control | Resultado |
|---|---|
| Foto de resultados antes y después de publicar (`tests/resultados.cjs`) | Los 192 cálculos (por empresa) dan igual. De las 43 secciones cambian dos textos: Control de datos pasa de 9 a 8 puntos (desaparece el aviso de «comprobantes sin vincular» que no se podía resolver) y el historial muestra los ingresos de esta verificación |
| Integridad de los datos (`tests/integridad.cjs`) | Bien: ningún movimiento registrado dos veces, ningún vínculo roto, nada para revisar salvo la cuota de plan ya explicada |
| Errores en la página | Ninguno |
| Respaldo automático | El último tiene menos de un día, sin errores |
| Índice de Google Drive y planillas | Actualizados hace pocas horas, sin errores |
| Auditoría del servidor | Los cambios hechos por personas figuran con el nombre de quien los hizo; los traspasos automáticos, con la cuenta del servidor |

No se cargó, modificó ni borró ningún dato en el sitio publicado. Lo único que queda escrito son los tres ingresos al
sistema de esta verificación, que el propio sistema anota.

**Ventas por turno.** Versión publicada `a775403`, revisada en modo lectura con el perfil Administrador: el bloque de
turnos aparece en Tesorería › Caja y en Operativo, el formulario viejo de cantidades ya no está, Comercial › Ventas,
el resumen de ventas físicas, la campana y los saldos de caja calculan sin errores, y no hay errores en la página. La
tabla de ventas estaba vacía, así que la carga se exige desde el día de la publicación: a la mañana los turnos figuraban
«Abierto» y el primer aviso aparece cuando cierra el turno Mañana. No se cargó ningún dato.

**Fases 0 y 1 de la reingeniería (16/12/2026).** Versión publicada: `7b88616`. Solo lectura, con el perfil Administrador.

| Control | Resultado |
|---|---|
| Foto de resultados antes y después de publicar (`tests/resultados.cjs`) | Los 192 cálculos (por empresa) dan igual. De las secciones cambian cuatro textos, los esperados: aparece el perfil Contador en la lista de perfiles, aparece la sección «Anulados y pendientes», la factura anulada muestra el botón «Reactivar» y el historial suma los ingresos de esta verificación |
| Integridad de los datos (`tests/integridad.cjs`) | Bien: ningún movimiento registrado dos veces, ningún vínculo roto |
| Barra de estaciones | Grupo · Shell · YPF · Alvemem, con sus logos; Alvemem muestra Tolosa y Olmos juntas |
| Registros para repartir | Ninguno: no hay registros con importe cargados a «Grupo» pendientes de repartir |
| Errores en la página y cuadros del navegador | Ninguno |
| Respaldo automático | El último tiene menos de un día, sin errores. El primero con verificación automática y foto de datos es el de la madrugada siguiente a la publicación |

No se cargó, modificó ni borró ningún dato en el sitio publicado. Lo que queda escrito son los ingresos al sistema de
esta verificación y la descarga del respaldo usada para la prueba de restauración, que el propio sistema anota en el
registro de accesos.

**Primer respaldo verificado (fase 0, 17/12/2026).** El respaldo automático de la madrugada siguiente a la publicación
quedó «verificado» (releído y comparado con la base, sin diferencias) y dejó su foto de datos, la primera del sitio
publicado. Contra la foto del respaldo anterior restaurado en la copia local hay dos registros más: dos bancos cargados
a mano desde la pantalla de Bancos durante el 16/12, antes de su retiro. Se comprobó, mirando solo fechas de alta y de
modificación, que ningún otro registro se creó ni cambió entre un respaldo y el otro.

**Fase 2 de la reingeniería: retiros (17/12/2026).** Versión publicada: `70fb37a`. Solo lectura, con el perfil
Administrador, antes y después de publicar.

| Control | Resultado |
|---|---|
| Cantidad de registros por colección (35 colecciones, contadas en la base) | Igual antes y después, incluidas las diez colecciones guardadas sin pantalla. La única diferencia es el renglón del historial que anota un ingreso de esta verificación |
| Huella del contenido de cada colección con registros | Igual en todas: ningún registro cambió |
| Foto de resultados antes y después de publicar (`tests/resultados.cjs`) | 192 cálculos y 48 secciones antes, 124 y 33 después. Las diferencias son las mismas que en la copia local: 22 cálculos retirados, 5 nuevos y 4 que cambian por lo que dejan de mirar (avisos, campana e indicadores pierden solo los de préstamos, cheques, deuda y rentabilidad; el índice de Drive manda a GSala Finanzas los documentos bancarios). Todo lo demás da igual cifra por cifra en las cuatro vistas. De las secciones, 15 retiradas y 9 que cambian de texto: sin márgenes ni EBITDA en Operativo y Comercial, sin el porcentaje sobre ventas en Costo laboral, sin las fuentes bancarias, la tabla de permisos nueva, los avisos de cheques y préstamos que ya no están y los ingresos de esta verificación en el historial |
| Menú | Nueve módulos: Inicio, Finanzas, Caja, Administración, Operativo, Comercial, Recursos humanos, Documentación y Configuración |
| Direcciones viejas | Las 33 abren Inicio con su aviso de una línea |
| Inicio | Ventas del día, Turnos pendientes, Gastos del mes y Vencimientos · 7 días; ninguna palabra de resultados, deuda, bancos ni proyectos |
| Buscador | «tesorería», «proyecto», «cheque», «resultado», «préstamo», «banco», «extracto» y «deuda» no devuelven nada; «egresos» y «planes» llevan a Finanzas |
| Las 33 secciones | Abren todas; ninguna nombra algo retirado |
| Colecciones guardadas sin pantalla | El navegador no pide ninguna de las diez |
| Resumen para GSala | Apagado: el servicio contesta 503 y no hay clave generada |
| Integridad de los datos (`tests/integridad.cjs`) | Bien: ningún movimiento registrado dos veces, ningún vínculo roto, nada para revisar salvo la cuota de plan ya explicada |
| Errores en la página | Ninguno |
| Respaldo automático | El último tiene menos de un día, sin errores |

La publicación siguiente (`eebe011`, los dos arreglos que salieron de revisar el manual) se revisó igual: mismos
registros y mismas huellas, las 33 direcciones viejas con su aviso, ahora arriba del Inicio y a la vista sin bajar, la
nota del formulario de planes de pago corregida y ningún error en la página.

No se cargó, modificó ni borró ningún dato en el sitio publicado, y no se generó la clave del resumen: eso lo hace el
Administrador cuando GSala Finanzas esté listo para pedirlo. Lo único que queda escrito son los ingresos al sistema de
esta verificación.

Un hallazgo de la revisión, sin efecto en pantalla: en la base quedan seis planillas importadas en etapas anteriores que
ya no usa ninguna pantalla (cheques emitidos, deudas bancarias, líneas bancarias, balance 2025, inversión por rubro y
supuestos de la propuesta). Las reglas las dejan leer solo a los perfiles generales, igual que las colecciones guardadas,
pero el navegador de esos perfiles todavía las descarga junto con las demás planillas. Quedan anotadas para resolver
junto con el borrado de las colecciones bancarias ([modificaciones.md](modificaciones.md)).

### Fase 3 — Ventas

Versión publicada: `5c9f9e7`. Se revisó el sitio antes y después de publicar, con el perfil Administrador y solo mirando.

| Control | Resultado |
|---|---|
| Registros por colección y huella del contenido, antes y después | Iguales en las 36 colecciones. Lo único que crece es el historial, por los ingresos al sistema de esta verificación |
| Menú | Nueve módulos; **Ventas** ocupa el lugar de Caja, con sus seis secciones: Ventas por turno, Ventas especiales, Resumen de ventas, Precios, Tienda y Caja histórica |
| Direcciones de las pantallas de ventas retiradas | Las seis (Operación del período, sus tres vistas, el tablero operativo y las dos de Comercial) llevan a Ventas › Resumen de ventas |
| Las 33 direcciones retiradas en la fase 2 | Siguen llevando al Inicio con su aviso |
| Ventas por turno | Abre con el cierre disponible. No se configuró la fecha de inicio ni la tolerancia: eso lo hace el Administrador |
| Ventas especiales, Resumen de ventas, Precios, Tienda y Caja histórica | Abren con sus títulos y botones; sin datos cargados todavía, muestran «Sin datos» |
| Foto de resultados antes y después (`tests/resultados.cjs`) | 124 cálculos comparados. Cambian solo los esperados: el Resumen de ventas reemplaza al cálculo anterior, los indicadores de ventas salen de la lista general, y los avisos y documentos que decían «Caja» ahora dicen «Ventas». Ningún importe cambia |
| Las 31 secciones | Abren todas; ninguna nombra algo retirado |
| Integridad de los datos (`tests/integridad.cjs`) | Bien: ningún movimiento registrado dos veces, ningún vínculo roto, nada para revisar salvo la cuota de plan ya explicada |
| Resumen para GSala | Sigue apagado: el servicio contesta 503 y no hay clave generada |
| Errores en la página | Ninguno |
| Respaldo automático | El último tiene menos de un día, sin errores |

No se cargó, modificó ni borró ningún dato en el sitio publicado. Queda sin verificar en el sitio real lo que exige
guardar: cargar y cerrar un turno, y cargar una venta especial. Eso se probó en el emulador con datos inventados; el
criterio «un encargado real cargó y cerró un turno en menos de tres minutos» lo tiene que medir la empresa.

La publicación siguiente (`f5ae9ce`, Comercial sin cierres de turno y el logo de Black Edition guardado) se revisó
igual, con el perfil Administrador: mismos registros y mismas huellas en las 36 colecciones, las 31 secciones abren,
las 33 direcciones retiradas siguen con su aviso, ningún error en la página, y la tabla «Qué puede cada perfil»
muestra la columna nueva «Cierres de turno» con Comercial en «—». El logo se sirve desde el sitio y todavía no aparece
en ninguna pantalla. No se entró con un usuario Comercial real: lo que ve ese perfil se probó en el emulador.

### Fase 4 — Proveedores y Clientes

Versión publicada: `2e9659e`. Se revisó el sitio antes y después de publicar, con el perfil Administrador y solo mirando.

| Control | Resultado |
|---|---|
| Registros por colección y huella del contenido, antes y después | Iguales en las 36 colecciones, incluidas Clientes, Proveedores y Oportunidades. Lo único que crece es el historial, por los ingresos al sistema de esta verificación |
| Menú | Diez módulos: **Clientes** y **Proveedores** ocupan el lugar de Comercial. Proveedores tiene dos secciones: Proveedores y Sin vincular |
| Direcciones de Oportunidades | Las dos llevan al Inicio con el aviso «La pantalla Oportunidades se retiró…». El formulario ya no existe y el navegador no pide esa colección |
| Direcciones que cambiaron de lugar | El tablero comercial abre Clientes; Precios y Tienda siguen en Ventas |
| Las 33 direcciones retiradas en la fase 2 | Siguen llevando al Inicio con su aviso (35 direcciones retiradas en total) |
| Clientes | Abre con el tablero comercial arriba de la lista y el formulario con los campos nuevos. Todas las fichas existentes figuran como «incompletas» (les faltan los datos nuevos); ninguna perdió nada de lo que tenía |
| Proveedores | Abre con el formulario nuevo; con el perfil Administrador los datos para transferir se pueden escribir. Las fichas existentes figuran como «incompletas» |
| Sin vincular | Abre y no lista nada: no hay órdenes de compra, egresos ni pólizas cargados todavía |
| Funciones nuevas del servidor | Publicadas. No se llamó a ninguna: guardar una ficha es escribir |
| Foto de resultados antes y después (`tests/resultados.cjs`) | 124 cálculos comparados. Cambian solo los esperados, los mismos que en la copia local: el indicador «Clientes registrados» sale de la lista general y los documentos y fuentes nombran «Clientes», «Proveedores» y «Ventas». Ningún importe cambia |
| Las 30 secciones | Abren todas; ninguna nombra algo retirado |
| Integridad de los datos (`tests/integridad.cjs`) | Bien: ningún movimiento registrado dos veces, ningún vínculo roto, nada para revisar salvo la cuota de plan ya explicada |
| Resumen para GSala | Sigue apagado: el servicio contesta 503 y no hay clave generada |
| Errores en la página | Ninguno |
| Respaldo automático | El último tiene menos de un día, sin errores |

No se cargó, modificó ni borró ningún dato en el sitio publicado. Queda sin verificar en el sitio real lo que exige
guardar: completar una ficha, cargar un proveedor con CBU, cambiarlo con la confirmación reforzada y vincular un
registro. Eso se probó en el emulador con datos inventados. Completar las fichas existentes es tarea de la empresa:
el sistema las marca como incompletas y no las toca.

### Fase 5 — Gastos, Compras y Pagos, Facturación

Versión publicada: `bb225e5`, y después `5d04b4b` con los dos ajustes de presentación (tarjetas de Gastos › Resumen y título de Planes de pago), que se volvieron a mirar en el sitio: los importes entran en un renglón y los datos siguen iguales. Se revisó el sitio antes y después de publicar, con el perfil Administrador y solo mirando.

| Control | Resultado |
|---|---|
| Registros por colección y huella del contenido, antes y después | Iguales en todas las colecciones. Lo único que crece es el historial, por los ingresos al sistema de esta verificación |
| Menú | Doce módulos: Inicio, Ventas, **Gastos**, **Compras y Pagos**, **Facturación**, Operativo, Clientes, Proveedores, Administración, Recursos humanos, Documentación y Configuración |
| Las 18 secciones nuevas o cambiadas | Abren todas con su título: Resumen de gastos, Todos los gastos, Planes de pago, Comprobantes A y B, Órdenes de compra, Recepciones, Pagos, Pendientes de pago, Comprobantes emitidos, Notas de crédito y débito, Pendientes de cobro, Cuentas corrientes de clientes y de proveedores, Sin vincular, y las cuatro de Administración |
| Dirección vieja de Cuentas corrientes | Abre Proveedores › Cuentas corrientes. Las de Gastos, Planes de pago y Facturación siguen abriendo su sección |
| Ventanas de carga | «Cargar un gasto», «Nueva orden de compra» y «Cargar un comprobante emitido» abren con sus campos. Se cerraron sin escribir nada |
| Suma de gastos por estación y mes, antes y después de la conversión de rubros | Igual en las 45 combinaciones de estación y mes, con la misma cantidad de gastos. Cambia solo el nombre del rubro |
| Foto de resultados antes y después (`tests/resultados.cjs`) | 120 cálculos comparados. Cambian solo los esperados: el resumen y la lista de gastos (nombran los rubros nuevos; los importes son los mismos) y el indicador «Comprobantes por cobrar», que reemplaza a «Facturas pendientes» |
| Secciones | Las de antes siguen abriendo; las que cambian de texto son las rehechas en esta fase y las dos que muestran la hora del último ingreso |
| Las 19 funciones nuevas del servidor | Publicadas. No se llamó a ninguna: todas escriben |
| Integridad de los datos (`tests/integridad.cjs`) | Bien: ningún movimiento registrado dos veces, ningún vínculo roto, nada para revisar salvo la cuota de plan ya explicada |
| Resumen para GSala | Sigue apagado: el servicio contesta 503 y no hay clave generada |
| Errores en la página | Ninguno |
| Respaldo automático | El último tiene menos de un día, sin errores |

No se cargó, modificó ni borró ningún dato en el sitio publicado. Queda sin verificar en el sitio real todo lo que
exige guardar: cargar un gasto, una orden, una recepción, un comprobante, un pago, un cobro o un plan. Eso se probó
en el emulador con datos inventados (prueba integral, perfiles y `npm run seguridad`). En el sitio real todavía no
hay gastos, órdenes ni pagos cargados por pantalla: los gastos que se ven vienen de la planilla histórica.

### Fase 6 — Black Edition

Versión publicada: `411bb27`. Se revisó el sitio antes y después de publicar, con un Administrador que tiene la
habilitación de Black Edition, y solo mirando.

| Control | Resultado |
|---|---|
| Registros por colección y huella del contenido, antes y después | Iguales en todas las colecciones. Lo único que crece es el historial general, por los ingresos al sistema de esta verificación |
| Foto de resultados antes y después (`tests/resultados.cjs`) | 120 cálculos comparados, los 120 iguales. De las 38 secciones cambian dos, y solo por la hora del último ingreso |
| Menú | Los mismos doce módulos. Black Edition no agrega nada al menú: entra por su botón |
| El botón | Está en la barra de arriba, después de la campana: 36 px de alto, con el isotipo y el texto «Black Edition», y su nombre accesible. En celular queda el isotipo solo, de 36 × 36, y entra en la pantalla |
| La pantalla | Abre con el logo, el tema oscuro y las cuatro pestañas (Cartera, Historial, Accesos, Respaldo). Al salir vuelve el tema que tenía la persona. En celular no se desborda |
| Cartera e historial | Vacíos, como se esperaba: todavía no se cargó ningún cheque |
| Ventana «Agregar cheque» | Abre con todos sus campos. Se cerró sin escribir nada |
| Accesos | Tres personas con acceso, las tres habilitadas el 16/12/2026. No se dio ni se quitó ninguno |
| Respaldo | «Todavía no hay»: el primero se hace solo en la madrugada. No se hizo ni se bajó ninguno a mano |
| El resto del sistema no pide los cheques | Las dos colecciones reservadas no están entre los datos que carga el sistema general |
| Las seis funciones de Black Edition | Publicadas. A quien no inició sesión le contestan «no autorizado». No se llamó a ninguna de las que escriben |
| Integridad de los datos (`tests/integridad.cjs`) | Bien: ningún movimiento registrado dos veces, ningún vínculo roto |
| Resumen para GSala | Sigue apagado: el servicio contesta 503 y no hay clave generada |
| Errores en la página | Ninguno |

No se cargó, modificó ni anuló ningún cheque en el sitio publicado, ni se tocó ningún acceso. Queda sin verificar en
el sitio real lo que exige guardar (cargar, modificar, anular, adjuntar, respaldar y reponer) y lo que exige un usuario
sin la habilitación (que no vea el botón y que la base le niegue la cartera): eso se probó en el emulador con datos y
usuarios inventados (`npm run black`, `npm run black:pantalla` y la prueba de perfiles), porque en el sitio real no se
crean usuarios de prueba. Queda pendiente el único criterio que no depende de una prueba: que Hernán mire el botón en
su pantalla y en su celular y lo apruebe.

### Fase 7 — Administración, Órdenes de Trabajo y Flota

Versión publicada: `e81e544`. Se revisó el sitio antes y después de publicar, con un Administrador, y solo mirando.

| Control | Resultado |
|---|---|
| Registros por colección y huella del contenido, antes y después | Iguales en todas las colecciones. Lo único que crece es el historial general, por los ingresos de esta verificación |
| Menú | Trece módulos: se suman Órdenes de Trabajo y Flota y Vehículos, y sale Operativo |
| Foto de resultados antes y después (`tests/resultados.cjs`) | 120 cálculos comparados. Todos los de plata, ventas, caja, cuentas y deuda, iguales. Cambian dos, como se esperaba: los indicadores de Administración y Flota (pasan de 14 a 9: los cinco que salen —vencimientos y documentación, unidades, VTV, seguros y mantenimientos— estaban en cero y ahora los muestran los tableros propios de Seguros, Vencimientos legales, Órdenes de Trabajo y Flota) y la lista de archivos de Drive (552 en las dos fotos; solo cambia el nombre del módulo al que lleva cada archivo: «Operativo» pasa a «Órdenes de Trabajo» y «Flota» a «Flota y Vehículos»). Las secciones nuevas abren y las de Administración cambian su texto por la pantalla nueva |
| Datos de Administración, órdenes, flota y mantenimientos | Vacíos antes y después (0 vencimientos, contratos, documentos, pólizas, trámites, vehículos, órdenes y mantenimientos): no había nada que convertir ni revisar, y no se corrió ninguna conversión ni revisión |
| Las seis funciones nuevas | Publicadas. A quien no inició sesión le contestan «Tenés que ingresar al sistema». No se llamó a ninguna con sesión |
| Integridad de los datos (`tests/integridad.cjs`) | Bien: ningún movimiento registrado dos veces, ningún vínculo roto; respaldo automático y Drive al día |
| Errores en la página | Ninguno |

No se cargó, modificó ni anuló nada en el sitio publicado. Lo que exige guardar (pólizas con cuotas, permisos, órdenes,
vehículos, la revisión de vencimientos y la conversión) se probó en el emulador con datos inventados
(`npm run operativo`, `npm run operativo:pantalla` y la integral).

### Fase 8 — Recursos Humanos y perfil Contador

Versión publicada: `6695472`. Se revisó el sitio después de publicar, con un Administrador, y solo mirando.

| Control | Resultado |
|---|---|
| Registros por colección y huella del contenido, contra la foto de la fase 7 | Iguales en todas las colecciones. Lo único que crece es el historial general, por los ingresos de esta verificación |
| Menú | Los mismos trece módulos; Recursos Humanos con sus cuatro submenús |
| Foto de resultados (`tests/resultados.cjs`) | 120 cálculos comparados, todos iguales. Cambian seis pantallas, como se esperaba: el Tablero y Costo laboral de RRHH (la pantalla nueva; el cuadro estimado anterior ya no se muestra), la columna «Baja» y la tarjeta de recibos en Legajos, la tarjeta «Haberes por estación» en Gastos › Resumen (vacía), el aviso nuevo en la configuración de avisos y el historial |
| Datos de RRHH | 0 legajos y 0 recibos antes y después: no había nada que convertir |
| Las dos funciones nuevas (`guardarRecibo`, `periodoHaberes`) | Publicadas. A quien no inició sesión le contestan 401. No se llamó a ninguna con sesión |
| Integridad de los datos (`tests/integridad.cjs`) | Bien: ningún vínculo roto; respaldo automático y Drive al día |
| Errores en la página | Ninguno |

No se cargó, modificó ni anuló nada en el sitio publicado, y no se creó el usuario del Contador (espera la autorización
expresa del dueño). Lo que exige guardar se probó en el emulador con datos inventados.

## Límites de la prueba

Lo que la prueba local no puede cubrir, y cómo se cubrió:

- **Autor en la auditoría del servidor.** En la copia local el servidor no recibe la identidad de quien hizo el cambio;
  se comprobó en el sitio publicado con registros ya existentes.
- **Sincronización con Google Drive.** Local se prueba con un índice de muestra. Que el servidor lea la carpeta real
  se verificó en la etapa 1 y no se tocó; la prueba revisa en el código que solo pida permiso de lectura.
- **Lectura de documentos con IA.** Necesita la clave del servicio, que todavía no está cargada. La pantalla se prueba
  hasta el aviso de que falta la clave.
- **Respaldo diario programado.** Local se prueba el respaldo manual, que usa el mismo código. El programado se
  verifica en el sitio publicado mirando la fecha del último respaldo.
- **Perfiles en el sitio publicado.** Crear usuarios de prueba en el sistema real es una decisión del dueño; los nueve
  perfiles se probaron en la copia local, que usa las mismas reglas.

## Cómo repetir

```bash
npx firebase-tools emulators:exec --project demo-salagroup "npm run integral"   # los 25 puntos, unos 15 minutos
BLOQUES=circuito,planes npm run integral                                        # solo algunos bloques
INFORME=resultado.json npm run integral                                         # guarda el resultado por punto
SITIO=https://… USUARIO=… CL=… npm run integridad                               # control de solo lectura sobre los datos reales
npm run perfiles:sembrar && npm run perfiles && npm run seguridad               # perfiles y seguridad del libro (con el emulador levantado)
npm run black && npm run black:pantalla                                         # Black Edition, contra el servidor y en pantalla (después de perfiles:sembrar)
```

La prueba integral no corre en cada publicación porque tarda; corre a pedido y antes de cambios que toquen cálculos.
Las pruebas rápidas (`npm test`, `npm run test:reglas`) sí corren en cada publicación.
