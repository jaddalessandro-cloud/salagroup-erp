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
| Tesorería | Tablero, posición y flujo de fondos, calendario financiero, cheques, caja, bancos y conciliación | ERP + proyección y calendario de GSala, unificados |
| Administración | Proveedores, facturas, contratos y seguros, societaria y trámites, vencimientos, órdenes de compra | ERP |
| Operaciones | Ventas físicas, órdenes de trabajo, flota y mantenimiento | ERP |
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
| Pago de cuota de préstamo o de plan | Finanzas; genera un solo egreso vinculado |
| Calendario | Tesorería › Calendario financiero (cheques, préstamos, planes, vencimientos) |
| Exportación a Excel y PDF | Botones de cada tabla |
| Adjuntos | En cada formulario; se abren con la sesión de la persona |
| Auditoría | Historial (qué cambió) y auditoría del servidor (registro oficial) |
| Respaldo | Diario y manual; se restaura con «Importar datos» |

De GSala Finanzas no quedó ninguna función sin destino. Sus pantallas de pagos y cobranzas estaban vacías y se
reemplazaron por el circuito del ERP.

## Archivos del código por etapa

| Etapa | Cambios principales |
|---|---|
| 1 a 2 | `src/shell/rediseno.css`, `sistema.css`, `oscuro.css`, `interactivo.js`, `crm.js`, `cliente.js`, `lectura.js` |
| 3 | `src/erp/prestamos.js`, `src/erp/erp4.js`, `functions/lib/gsala.js` |
| 4 | `functions/lib/permisos.js`, `firestore.rules`, `storage.rules`, `src/shell/permisos.js`, `tools/permisos-reglas.mjs` |
| 5 | `tools/build.mjs`, `src/shell/datos.js`, `src/shell/main.js` |
| 6 | `src/erp/calc.js`, `src/erp/erp2.js`, `src/erp/erp4.js`, `src/shell/control.js`, `src/shell/vinculos.js`, `tests/integral*.cjs`, `tests/integridad.cjs` |
| 7 | `src/erp/calc.js` (signo del impuesto 2025, hora local), `src/erp/erp.js`, `src/erp/erp2.js`, `src/shell/cliente.js`, `src/shell/rediseno.css`, `src/erp/app.css`, `src/erp/index.html`, `tests/integridad.cjs`, `tools/manual/` (datos de ejemplo, capturas y armado del PDF), `docs/manual/` |
