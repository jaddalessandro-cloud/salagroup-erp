# Informe de modificaciones e inventario de funciones consolidadas

Qué se cambió en cada etapa de la unificación de **GSala Finanzas** con el **ERP Sala Group**, qué fórmulas se tocaron
y dónde quedó cada función. Este documento no contiene datos de la empresa.

El punto de partida está en [auditoria-inicial.md](auditoria-inicial.md); las pruebas, en [pruebas.md](pruebas.md).

## Modificaciones por etapa

| Etapa | Qué se hizo | Qué no se tocó |
|---|---|---|
| 1 · Identidad y navegación | Sistema de diseño de GSala (tipografía, colores, tarjetas) aplicado a todo el ERP; selector de empresa con logos; un solo menú lateral (se quitó la fila de pestañas repetida); las direcciones viejas siguen funcionando | Datos, cálculos y permisos |
| 1b · Simplificación | Resumen de inicio con lo básico; Cheques pasa a Tesorería y Clientes a Comercial; una sola subida de documentos con lectura por IA; cartera de clientes con seguimiento (CRM); carga de clientes y proveedores desde Excel | Circuito factura → pago → egreso |
| 2 · Repaso visual | Modo oscuro, contraste y pantallas de celular | Lógica |
| 3 · Deuda bancaria | Legajo de préstamos y líneas (cuadro de cuotas francés, alemán, americano y bullet; pagos, anulaciones, tasas variables); traspaso de los préstamos de GSala; un solo calendario financiero | La planilla de Drive queda como control cruzado, sin modificarla |
| 4 · Permisos | Nueve perfiles. Lo que cada uno lee y carga se aplica en la base y en el depósito de adjuntos, no solo en la pantalla ([permisos.md](permisos.md)) | Usuarios existentes |
| 5 · Rendimiento | Un solo archivo de código, carga anticipada, índice de Drive e historial a demanda ([rendimiento.md](rendimiento.md)) | Resultados: todos los cálculos se compararon antes y después y dieron igual |
| 6 · Pruebas integrales | Prueba automática de los 25 puntos; correcciones de los defectos que encontró (abajo) | Lo que no tenía defecto |
| 7 · Manual de usuario | Manual en PDF con capturas del sistema definitivo ([manual/](manual/)); corrección del signo del impuesto de 2025 y de tres defectos de pantalla que aparecieron al tomar las capturas (abajo) | El resto del sistema |
| Ventas por turno (después de la etapa 7) | Carga de cantidad y precio por litro de cada combustible, turno por turno, en Tesorería › Caja (y en Operativo); el importe se calcula solo; aviso obligatorio en todas las pantallas, en el menú y en la campana. Reemplaza el formulario «Cargar cantidades vendidas» de Operativo (detalle abajo) | Saldo de caja, circuito de cobros y pagos, datos ya cargados |

Cada etapa se publicó por separado, con sus pruebas, y se verificó en el sitio publicado en modo lectura.

## Cambios de fórmulas (etapa 6)

Hasta la etapa 5 no se cambió ninguna fórmula. La etapa 6 corrigió seis cálculos, todos por el mismo motivo: un mismo
movimiento se contaba dos veces o seguía contando después de anulado. Cada uno tiene su comprobación en la prueba integral.

| Cálculo | Antes | Ahora |
|---|---|---|
| Flujo de fondos · factura pagada con cheque | Sumaba el egreso del pago **y** el cheque emitido | Cuenta solo el cheque, en la fecha en que debita. El egreso sigue en el listado de egresos |
| Flujo, compromisos a 90 días, saldo de planes y alertas · cuota de un plan de la planilla | La cuota marcada como pagada en el sistema seguía proyectándose como pendiente | La cuota pagada deja de proyectarse y entra como egreso realizado en su fecha de pago |
| Flujo · saldo final con movimientos de caja | Los ingresos y egresos de caja del período estaban dentro del saldo de caja y además se sumaban como movimientos | Se muestran como realizados y se descuentan del saldo de partida: el saldo final los cuenta una vez |
| Saldo de caja y flujo · movimiento de caja anulado | Seguía sumando | No suma |
| Cuentas por cobrar y por pagar (indicadores de la pantalla) | Sumaban las cuentas anuladas y no respetaban la empresa elegida | Sin anuladas y solo de la empresa elegida, igual que la tabla de abajo |
| Consolidado de egresos | — | Cada fila lleva el vínculo con su factura (dato nuevo, no cambia importes) |

No se cambiaron: el cuadro de cuotas de los préstamos, la deuda por banco, la posición financiera (salvo los compromisos
a 90 días por la cuota pagada), los resultados ni el consolidado de egresos.

## Ventas por turno (después de la etapa 7)

Pedido: en Tesorería › Caja, cargar por turno el valor del litro de cada combustible y la cantidad; que el importe se
calcule solo, y que un aviso bien visible obligue a hacer la carga diaria.

**Dónde se guarda.** En la misma tabla de las cantidades vendidas que ya usaba Operativo (`ventas_fisicas`), no en una
nueva: así no hay dos registros de la misma venta ni dos cifras distintas. Cada renglón suma tres campos: `turno`,
`precio` (por litro, por m³ o por unidad) e `importe`. Los renglones viejos, sin turno, siguen valiendo igual y se
muestran como «Día completo (carga anterior)».

**Un solo formulario.** «Cargar ventas del turno» se abre desde el aviso, desde Tesorería › Caja y desde Operativo ›
Operación del período. Reemplaza al formulario «Cargar cantidades vendidas», que se quitó para no tener dos cargas de lo
mismo. Cada turno de cada estación tiene un código fijo (`VF-fecha-estación-turno-producto`): si se vuelve a cargar, se
corrige el mismo registro en vez de duplicarlo; lo que se corrige o se quita queda en el historial.

**Cálculo.** Importe = cantidad × precio, redondeado al centavo. El precio que propone el formulario es el último usado
en esa estación para ese producto (el del turno anterior o el de la lista de precios, el más reciente); se puede cambiar.
El importe del turno es la venta, no dinero que entró a caja: **no cambia el saldo de caja** ni los movimientos.

| Cálculo | Antes | Ahora |
|---|---|---|
| Comercial › Ventas (`ventas_calc`) · importe de cada renglón | Cantidad × precio vigente de la lista de precios a esa fecha | Si el renglón trae su propio precio (carga por turno), cantidad × ese precio; si no, igual que antes. Los renglones viejos dan lo mismo que antes |
| Ventas físicas (`vf_resumen`, `vf_dia`, `ventas_calc`) | — | No cuentan los renglones «sin ventas» (un turno cerrado sin despacho), que solo marcan el turno como cargado |

**Carga obligatoria.** Turnos Mañana, Tarde y Noche en Shell, YPF, Tolosa y Olmos. Un turno se exige cuando cierra
(Shell, Tolosa y Olmos a las 14:00, 22:00 y 06:00 del día siguiente; YPF a las 13:00, 21:00 y 05:00; el Administrador puede cambiar el horario de cada estación) y se exige desde la fecha que
fije el Administrador o, si no fijó ninguna, desde el primer día con un turno cargado; nunca más de 400 días atrás. Los
turnos atrasados se avisan en tres lugares a quien carga ventas (Tesorería, Operaciones y los perfiles generales):

- una franja roja fija arriba de todas las pantallas, que no se puede cerrar, con la cantidad de turnos y el botón
  «Cargar ahora», que abre el turno más atrasado;
- un número rojo en el menú (Tesorería y Caja; Operativo y Operación del período);
- un aviso por estación en la campana, de los que no se pueden descartar.

La configuración (activar, fecha de inicio, turnos y horario de cierre de cada estación) está en Caja › Ventas por turno (antes Tesorería › Caja), al pie del
bloque de turnos, y solo la cambia el Administrador; se guarda en `data/erp/config/turnos`.

**Permisos.** Nueva área «Ventas por turno y cantidades» con la tabla `ventas_fisicas`: la cargan Tesorería y
Operaciones, la ve Comercial ([permisos.md](permisos.md)). Antes la tabla era del área de Operaciones, que Tesorería no
veía. El resto de Operaciones (órdenes de trabajo, flota) sigue fuera del alcance de Tesorería.

## Tesorería como en GSala y menú Caja

Pedido: «tesoreria deberia ser TAL CUAL era Gsala / y debe haber otro menu que diga CAJA, exclusivamente para las cargas».

**Tesorería** quedó con las siete secciones de GSala Finanzas, en el mismo orden:

| Sección | Qué muestra | Antes estaba en |
|---|---|---|
| Dashboard (`teso-dash`) | Deuda bancaria total y su uso de la calificación, dinero propio, crédito no usado, vencimientos a 30 días, flujo neto a 12 semanas; préstamos, acuerdos y valores negociados; «Para completar»; endeudamiento por banco; alertas; vencimientos mensuales; proyección de saldo; deuda por estación; próximos vencimientos. Al pie, desplegable, la posición financiera y el flujo de fondos de antes | Tablero y Posición y flujo |
| Bancos y cuentas (`teso-bancos`) | Entidades financieras (buscador; al tocar una se abre su detalle), cuentas bancarias y cajas con su último saldo, detalle por banco, control cruzado, registro de bancos | Bancos y conciliación, Deudas |
| Préstamos (`teso-prest`) | La vista de préstamos de GSala y el legajo, sin cambios | Finanzas › Deudas y financiamiento |
| Acuerdos (`teso-acu`) | Acuerdos en cuenta corriente y calificación: indicadores, utilización y todas las líneas | Finanzas › Deudas y financiamiento |
| Valores negociados (`teso-vn`) | Líneas de descuento por banco | Finanzas › Deudas y financiamiento |
| Cheques (`fin-chcal`) | Indicadores, cheques por semana, listado con solapas Emitidos / Recibidos y el calendario de cheques | Igual; se quitó la barra de filtros repetida |
| Calendario (`teso-cal`) | Calendario del mes con préstamos, cheques, acuerdos y vencimientos, y el detalle del día | Calendario financiero |

**Caja** es un menú nuevo, solo para cargar:

| Sección | Carga | Antes estaba en |
|---|---|---|
| Ventas por turno (`caja-ventas`) | Cantidad y precio por litro de cada turno; el aviso rojo del menú lleva acá | Tesorería › Caja |
| Movimientos de caja (`teso-caja`) | Ingresos, egresos y depósitos de cada estación | Tesorería › Caja |
| Saldos bancarios (`caja-bancos`) | Saldo de cada cuenta | Tesorería › Bancos y conciliación |
| Extractos y conciliación (`caja-ext`) | Importación de extractos y conciliación | Tesorería › Bancos y conciliación |

Finanzas ya no tiene «Deudas y financiamiento»: se movió a Tesorería. Los enlaces viejos siguen funcionando con alias
(`fin-deudas` → Préstamos, `teso-pos`, `teso-flujo` y `teso-tablero` → Dashboard, `teso-extractos` y `teso-conc` → Extractos
y conciliación). Los botones «+ Nueva cuenta», «+ Nuevo banco», «+ Nuevo préstamo», «+ Nuevo acuerdo» y «+ Línea VN» abren
los formularios que ya existían; no hay formularios nuevos ni duplicados.

**Permisos.** Cada sección nueva tiene su entrada en `SECCION_AREAS` (`functions/lib/permisos.js`) con las mismas áreas que
la sección de la que salió: Préstamos, Acuerdos y Valores negociados piden el área deuda; Caja pide tesorería (y ventas
para las ventas por turno). Las reglas de la base no cambian: los permisos de escritura siguen siendo los mismos.

**Sin cambio de fórmulas.** El Dashboard reúne cifras que ya se calculaban: deuda bancaria = saldo de capital de los
préstamos + acuerdos usados + valores negociados usados; calificación = acuerdos + valores negociados + calificación de
préstamos de cada banco; dinero propio = caja + último saldo de cada cuenta; flujo y proyección salen del flujo de fondos.
Código nuevo: `src/erp/teso.js` (dibujos de Tesorería) y estilos `.tg-*` en `sistema.css` y `oscuro.css`.

**De GSala no se trajo**, porque el ERP no guarda esos datos y mostrarlos sería inventar cifras: la evolución histórica de
la deuda con «Guardar foto», la presentación ejecutiva, el detalle uno a uno de los valores negociados, la calculadora de
tasas y su importador.

## Logos de bancos y vista de préstamos como en GSala

Pedido: «agregar como estaba en GSala, todos los logos de los bancos y los préstamos en el diseño tal cual estaban ahí».

**Logos.** Los 14 logos que usaba GSala (Santa Fe, Nación, Provincia, Galicia, BBVA, Santander, Macro, ICBC, Ciudad,
Credicoop, Patagonia, HSBC, Supervielle y Mercado Pago) se copiaron, solo leyéndolos, a `src/shell/logos/bancos/` y se
sirven desde el mismo sitio (no se cargan de afuera). El nombre del banco se reconoce con las mismas reglas que GSala; un
banco sin logo muestra un cuadrado de color con sus iniciales. Aparecen en Finanzas › Deudas y financiamiento: los botones
de banco, el título del banco elegido, el consolidado por banco y las tablas de préstamos y de líneas de crédito.

**Préstamos.** Arriba de la tabla de préstamos se agregó la vista de GSala:

- totales: capital original, capital amortizado, saldo de capital, intereses pagados, intereses futuros y cantidad de operaciones;
- «Préstamos por banco»: cada banco con su logo, cantidad de préstamos, cuotas vencidas en rojo y una barra con el capital
  que se debe (azul) y los intereses futuros (naranja); al tocarlo se despliegan sus préstamos;
- «Todos los préstamos» en tarjetas, con buscador y filtros por banco y estado. Cada tarjeta muestra cuotas pagadas sobre
  el total, por qué cuota va y cuántas faltan, una barra por cuota (verde pagada, roja vencida), Original, Pagado, «Debe
  hoy», la próxima cuota y el botón «Pagar cuota» (el mismo pago de cuota que ya existía). Tocar la tarjeta abre el legajo.
- El botón «Tabla» muestra la tabla de préstamos de antes, sin cambios.

**Sin cambio de fórmulas.** Todas las cifras salen del mismo cálculo del cuadro de cuotas (`PMO.metricas`). Lo único
nuevo es una suma para mostrar: «Debe hoy» = saldo de capital + interés de las cuotas ya vencidas e impagas. «Pagado» es
el capital amortizado.

## Cambio de fórmula (etapa 7)

Apareció al preparar los ejemplos del manual, comparando el estado de resultados mensual con el balance.

| Cálculo | Antes | Ahora |
|---|---|---|
| Resultados de Shell · meses de 2025 · impuesto a las ganancias y resultado neto | Los meses de 2025 se arman prorrateando el balance. El impuesto, que en el balance figura como gasto (en negativo), se tomaba con el signo cambiado: se **sumaba** al resultado. El resultado neto de 2025 quedaba por encima del que informa el balance | El impuesto se toma con el signo del balance, igual que el resultado financiero: se resta. El resultado neto de 2025 sobre ventas da lo mismo que el margen neto del balance |

No cambia nada de 2026 (ahí el impuesto se calcula sobre el resultado del mes y ya se restaba), ni el EBITDA, ni el
resultado antes de impuestos. Cambian el renglón «Impuesto a las Ganancias» y los dos renglones de resultado neto cuando
el período elegido incluye meses de 2025. `tests/integridad.cjs` compara ahora los dos resultados y avisa si difieren.

## Otras correcciones de la etapa 7

Aparecieron al tomar las capturas del manual. Ninguna cambia datos ni cálculos.

- **Menú «Estado» fuera de lugar.** Al tocar el botón «Estado» de un renglón, la lista de estados se abría corrida hacia
  la derecha y, si la página estaba desplazada, podía quedar fuera de la pantalla. La causa era la animación de entrada
  de cada sección, que dejaba la sección marcada como «transformada» y hacía que las listas flotantes se ubicaran respecto
  de la sección y no de la pantalla. La animación ahora no deja rastro al terminar (`src/shell/rediseno.css`).
- **Hora de los registros tres horas adelantada.** La ficha de un registro («Cargado el…», «Historial de cambios») y las
  notas de la ficha del cliente mostraban la hora del servidor (UTC): un registro cargado a las 21:30 figuraba a las 00:30
  del día siguiente. Ahora muestran la hora local del equipo, con el formato dd/mm/aaaa hh:mm (`SP_FH` en
  `src/erp/calc.js`, usado en `erp.js`, `erp2.js` y `src/shell/cliente.js`). Lo guardado no cambia: solo cómo se muestra.
- **Ficha de un registro más legible.** Los rótulos internos (por ejemplo `forma_pago`, `creado_por`) se muestran con su
  nombre («Medio de pago», «Cargado por»), los importes con formato de moneda y las personas con su nombre.
- **Ficha de un préstamo.** Los indicadores de arriba se acomodan en una grilla y no se parten en dos renglones.
- **Texto desactualizado.** La nota de Cumpleaños indicaba una ruta de menú que ya no existe; ahora dice
  «Configuración › Usuarios y sistema, en Configuración de avisos».

## Otras correcciones de la etapa 6

- **Préstamos:** no se puede cargar un primer vencimiento anterior al desembolso. Un préstamo que ya estuviera cargado así
  se puede seguir editando.
- **Clientes y proveedores repetidos:** «S.A.», «S. A.» y «SA» (y S.R.L., S.A.S., S.H., S.C.) se reconocen como la misma
  sigla, igual que ya hacía la carga desde Excel. Aplica al control de repetidos y al vínculo de comprobantes con su cliente o proveedor.
- **Control de datos:** dos avisos nuevos —un egreso pagado con cheque que coincide con un cheque cargado aparte, y un egreso
  en efectivo que coincide con un movimiento de caja—, porque esas cargas a mano no tienen vínculo y el flujo las contaría
  dos veces. El aviso de «comprobantes sin vincular» ahora cuenta solo los que se pueden vincular.

## Inventario de funciones consolidadas

Diez módulos. La columna «Origen» dice de dónde vino cada función.

| Módulo | Funciones | Origen |
|---|---|---|
| Inicio | Resumen del día, alertas, accesos rápidos | ERP, simplificado |
| Finanzas | Tablero, resultados, egresos consolidados, deudas y financiamiento (préstamos, líneas, calificación), planes de pago, cuentas por cobrar y por pagar | ERP + legajo de préstamos de GSala |
| Tesorería | Tablero, posición y flujo de fondos, calendario financiero, cheques, caja (con la carga de ventas por turno), bancos y conciliación | ERP + proyección y calendario de GSala, unificados |
| Administración | Proveedores, facturas, contratos y seguros, societaria y trámites, vencimientos, órdenes de compra | ERP |
| Operaciones | Ventas físicas (la misma carga por turno de Caja), órdenes de trabajo, flota y mantenimiento | ERP |
| Comercial | Clientes (cartera y seguimiento), oportunidades, precios, tienda | ERP + CRM nuevo |
| Recursos Humanos | Legajos y cumpleaños | ERP |
| Proyectos | Tablero e inversiones | ERP |
| Documentación | Carpeta de Google Drive (solo lectura), fuentes, reportes | ERP |
| Configuración | Usuarios y permisos, control de datos, respaldos, importación, planillas vinculadas, lectura con IA, avisos, historial y auditoría | ERP |

Funciones transversales, una sola de cada una:

| Función | Dónde |
|---|---|
| Ingreso, contraseña provisoria, cierre por inactividad | Pantalla de acceso |
| Empresa elegida (Grupo, Shell, YPF, Alvemem, Tolosa, Olmos) | Selector de arriba; filtra tableros, tablas y exportaciones |
| Circuito orden de compra → factura → pago | Administración y Tesorería |
| Pago de cuota de préstamo o de plan | Tesorería › Préstamos y Finanzas › Planes; genera un solo egreso vinculado |
| Carga de ventas por turno | Un solo formulario, «Cargar ventas del turno», que abren el aviso, Caja › Ventas por turno y Operativo |
| Calendario | Tesorería › Calendario (cheques, préstamos, planes, vencimientos) |
| Exportación a Excel y PDF | Botones de cada tabla |
| Adjuntos | En cada formulario; se abren con la sesión de la persona |
| Auditoría | Historial (qué cambió) y auditoría del servidor (registro oficial) |
| Respaldo | Diario y manual; se restaura con «Importar datos» |

De GSala Finanzas no quedó ninguna función sin destino. Sus pantallas de pagos y cobranzas estaban vacías y se
reemplazaron por el circuito del ERP.

## Tesorería organizada por banco

Pedido: reemplazar las pestañas por instrumento (Valores negociados, Préstamos, Cheques, ACC, más leasing) por una sola
sección «Bancos» con una grilla de tarjetas por banco y una vista de detalle por banco, sin tocar datos ni cálculos.
Se aplicó en la Tesorería del ERP; GSala Finanzas no se modificó (no hay acceso de escritura y es solo de lectura).

**Menú.** Tesorería quedó con tres secciones: **Bancos** (`teso-bancos`, la primera), Dashboard (`teso-dash`) y
Calendario (`teso-cal`). Préstamos, Acuerdos, Valores negociados y Cheques dejaron de ser secciones sueltas y pasaron a la
vista de cada banco, con el mismo contenido y formato. Las direcciones viejas siguen funcionando con alias:
`teso-prest`, `teso-acu`, `teso-vn`, `fin-chcal` y `fin-deudas` → `teso-bancos`, abriendo la parte correspondiente con
todos los bancos juntos (`#parte-teso-prest`, `#parte-teso-acu`, `#parte-teso-vn`, `#parte-fin-chcal`).

**Grilla (`tb_grid`).** Primera tarjeta «Todos los bancos» (vista consolidada); después una tarjeta por banco con logo,
nombre, deuda, saldo en cuentas y cantidad de operaciones vigentes, ordenadas por deuda. El universo de bancos es: el
catálogo precargado (Nación/BNA, Provincia/BAPRO, Galicia, Santander, BBVA, Macro, Santa Fe, Mercado Pago) + el Registro de
bancos + los bancos que aparecen en préstamos, líneas, cuentas y cheques. Los logos son los SVG que ya estaban en
`src/shell/logos/bancos/`; los bancos sin logo muestran un avatar con siglas.

**Ocultar y mostrar (no destructivo).** «Gestionar bancos» cambia el estado del banco en el Registro de bancos
(`data/erp/bancos`) a «Oculto» o «Activa» con `ERP.cambiarEstado`, que guarda el historial de estados y la auditoría. Si el
banco no estaba en el registro (por ejemplo, uno del catálogo), se crea su fila con ese estado. No se borra ningún
registro: los préstamos, líneas, cuentas y cheques de un banco oculto siguen guardados y siguen sumando en el Dashboard,
en «Todos los bancos» y en los totales. No hace falta cambiar reglas: el registro de bancos ya admitía estados.

**Vista de un banco.** Dirección `#banco/<banco>` (`#banco/todos` para todos). El banco elegido es el parámetro
`tb_bk` (vacío = grilla, `*` = todos, o la clave normalizada del banco). Cabecera con «← Volver a Bancos», logo y los
indicadores del banco; índice fijo; cuentas y saldos; próximos vencimientos a 60 días; préstamos y leasing; acuerdos;
valores negociados; cheques; resumen de operaciones. Cada parte filtra por el banco; los altas («+ Nuevo préstamo»,
«+ Nuevo acuerdo», «+ Línea VN», «+ Nuevo cheque», «+ Nueva cuenta») completan el banco. El banco elegido no queda
guardado entre visitas.

**Leasing.** Se agregó «Leasing» como tipo de préstamo. Usa el mismo legajo, cuadro de cuotas y cálculos que cualquier
préstamo; no se agregó ningún campo.

**Normalización de nombres (`bancoNorm`, `src/erp/erp2.js`).** Ahora reconoce las formas largas: «Banco de la Nación
Argentina» y «BNA» → Nación; «Banco de la Provincia de Buenos Aires» y «BAPRO» → Provincia; «Nuevo Banco de Santa Fe» →
Santa Fe; «Galicia y Buenos Aires» → Galicia; «Santander Río/Argentina» → Santander; «BBVA Francés/Argentina» → BBVA;
«Macro SA» → Macro; «Mercado Pago» → Mercado Pago. Solo cambia cómo se **agrupan** los renglones por banco (si había
nombres largos y cortos del mismo banco, ahora suman en un solo renglón); los totales no cambian.

**Sin cambio de fórmulas.** La vista de un banco aplica un filtro por banco sobre los mismos cálculos. Las filas del
calendario financiero (`agenda_fin`) ahora llevan además el banco, para poder filtrarlas; no cambia ningún importe.

**Permisos.** `teso-bancos` pide las áreas teso, deuda, pagos y terceros (lo que reúne la vista). Ven Tesorería los
mismos seis perfiles que antes (Administrador, Gerencia, Consulta, Administración, Finanzas y Tesorería); RRHH,
Operaciones y Comercial no. Las reglas de la base no cambian. Cada parte de la vista se oculta si el perfil no puede leer
sus datos (`data-lee`).

**Archivos.** `src/erp/index.html`, `src/erp/teso.js` (grilla, gestión, cabecera, vencimientos, navegación),
`src/erp/erp.js` (alias, `#banco/…`, `ERP.alAbrir`), `src/erp/erp4.js` (filtro por banco de préstamos, banco en la agenda),
`src/erp/erp2.js` (`bancoNorm`), `src/erp/calc.js` (filtro de cheques), `functions/lib/permisos.js`, estilos `.tb-*` en
`src/shell/sistema.css` y `oscuro.css`, prueba «16 · Bancos» en `tests/integral-bloques2.cjs`, capítulo 5 del manual.
Respaldo: el estado anterior es el commit 35f12b0.

## Archivos del código por etapa

| Etapa | Cambios principales |
|---|---|
| 1 a 2 | `src/shell/rediseno.css`, `sistema.css`, `oscuro.css`, `interactivo.js`, `crm.js`, `cliente.js`, `lectura.js` |
| 3 | `src/erp/prestamos.js`, `src/erp/erp4.js`, `functions/lib/gsala.js` |
| 4 | `functions/lib/permisos.js`, `firestore.rules`, `storage.rules`, `src/shell/permisos.js`, `tools/permisos-reglas.mjs` |
| 5 | `tools/build.mjs`, `src/shell/datos.js`, `src/shell/main.js` |
| 6 | `src/erp/calc.js`, `src/erp/erp2.js`, `src/erp/erp4.js`, `src/shell/control.js`, `src/shell/vinculos.js`, `tests/integral*.cjs`, `tests/integridad.cjs` |
| 7 | `src/erp/calc.js` (signo del impuesto 2025, hora local), `src/erp/erp.js`, `src/erp/erp2.js`, `src/shell/cliente.js`, `src/shell/rediseno.css`, `src/erp/app.css`, `src/erp/index.html`, `tests/integridad.cjs`, `tools/manual/` (datos de ejemplo, capturas y armado del PDF), `docs/manual/` |
| Tesorería por banco | `src/erp/teso.js`, `src/erp/index.html`, `src/erp/erp.js`, `src/erp/erp2.js`, `src/erp/erp4.js`, `src/erp/calc.js`, `functions/lib/permisos.js`, `src/shell/sistema.css`, `src/shell/oscuro.css`, `tests/integral-bloques2.cjs`, `tools/manual/` |
| Ventas por turno | `src/erp/turnos.js` (reglas: turnos exigidos, importe, precio sugerido, códigos), `src/erp/erp5.js` (formulario, grilla del día, aviso, configuración), `src/erp/erp.js`, `src/erp/erp2.js`, `src/erp/calc.js` (aviso de la campana), `src/erp/index.html`, `src/shell/sistema.css`, `src/shell/oscuro.css`, `functions/lib/permisos.js`, `firestore.rules`, `functions/test/turnos.test.js`, `tests/integral-bloques.cjs`, `tests/perfiles.cjs`, `tests/e2e.cjs` |
