# Resumen de solo lectura para GSala Finanzas

Desde la fase 2 de la reingeniería el ERP **no calcula resultados**: el estado de resultados se ve en el tablero de
GSala Finanzas. Para armarlo, GSala le pide al ERP un resumen de ventas, gastos, compras y planes de pago.

Este documento es el contrato de ese servicio. No contiene datos de la empresa: los ejemplos son inventados.

## Qué es y qué no es

- **Solo lectura.** Se consulta con `GET`. No hay forma de cargar, cambiar ni borrar nada por acá: cualquier otro
  método se rechaza.
- **Solo totales.** Sumas y cantidades por estación, rubro y mes. No viajan comprobantes, clientes, proveedores,
  conceptos ni nombres de personas.
- **Sin copia.** GSala lo pide cuando lo necesita y lo muestra; no guarda los datos del ERP.
- **Apagado por defecto.** No responde hasta que un Administrador del ERP genera una clave.
- El ERP nunca escribe en GSala. GSala nunca escribe en el ERP.

## Encenderlo, cambiar la clave y apagarlo

En el ERP: **Configuración › Usuarios y sistema › Respaldos y registro de seguridad › «Resumen para GSala Finanzas»** (solo Administrador).

| Botón | Qué hace |
|---|---|
| Generar una clave nueva | Enciende el servicio. La clave se muestra **una sola vez**: hay que copiarla en ese momento. El ERP guarda solo su huella, no la clave |
| Cambiar la clave | Genera otra y la anterior deja de servir en el acto |
| Apagar el resumen (revocar la clave) | El servicio vuelve a quedar apagado |

Cada uno de los tres movimientos queda anotado en el registro de accesos, con usuario y hora.

**Dónde va la clave en GSala.** GSala Finanzas hoy no tiene inicio de sesión y su código es público para quien abre
la página. Por eso **la clave no se pega dentro del código de la página de GSala**: quien la lea podría consultar el
resumen. Tiene que quedar del lado del servidor de GSala (una función que hace el pedido y le entrega el resultado a
la pantalla) o cargarse a mano por quien mira el tablero. Esa parte se resuelve en el repositorio de GSala.

## Pedido

```
GET https://southamerica-east1-erp-sala-group.cloudfunctions.net/resumenGsala?desde=2026-01&hasta=2026-12
Authorization: Bearer sgr_…
```

- `desde` y `hasta` son meses `AAAA-MM`, los dos incluidos y los dos opcionales (sin ellos devuelve todo).
- Desde un navegador solo lo aceptan las páginas de GSala Finanzas (`gsala-finanzas.web.app` y
  `gsala-finanzas.firebaseapp.com`). La barrera real es la clave.
- El ERP relee la base como mucho una vez cada cinco minutos; el campo `leido` dice de cuándo son los datos.

| Respuesta | Cuándo |
|---|---|
| 200 | Clave vigente |
| 400 | Un mes mal escrito |
| 401 | Falta la clave o no es la vigente |
| 405 | Método distinto de GET |
| 503 | El servicio está apagado (no hay clave generada) |

## Respuesta

```json
{
  "formato": "resumen-gsala/1",
  "desde": "2026-10", "hasta": "2026-12",
  "leido": "2026-12-17T12:00:00.000Z",
  "ventas":      [{ "estacion": "Olmos", "rubro": "GNC", "mes": "2026-12", "fuente": "turnos", "total": 1000000, "registros": 20, "cantidad": 1500 }],
  "gastos":      [{ "estacion": "Shell", "rubro": "Servicios", "mes": "2026-10", "fuente": "egresos", "total": 250000, "registros": 2 }],
  "compras":     [{ "estacion": "Shell", "rubro": "Compras", "mes": "2026-11", "fuente": "facturas", "total": 121000, "registros": 1, "neto": 100000, "impuestos": 21000 }],
  "planes_pago": [{ "estacion": "Shell", "rubro": "Plan de pago", "mes": "2026-12", "fuente": "planes", "total": 100000, "registros": 1, "pagado": 0 }]
}
```

Cada renglón es una combinación de **estación · rubro · mes · fuente**, con `total` (suma de importes) y `registros`
(cuántos registros la componen). Lo anulado no entra. Un importe repartido entre estaciones va a cada una con su parte.
Un registro sin estación reconocible va a «Grupo».

| Bloque | Fuente | De dónde sale | Mes | Datos extra |
|---|---|---|---|---|
| `ventas` | `turnos` | Ventas cargadas por turno; el rubro es el producto | Fecha del turno | `cantidad` (litros, m³ o unidades) |
| `ventas` | `especiales` | Ventas especiales (desde la fase 3). «Por cantidad» y «Con envío»: importe y cantidad, con el producto como rubro; el flete va en el rubro «Flete de envíos». «Por surtidor»: solo el descuento, en negativo y con cantidad 0, porque esos litros ya están en `turnos` | Fecha de la venta | `cantidad` |
| `ventas` | `tienda` | Ventas de tienda; el rubro es «Tienda · categoría» | Fecha | — |
| `ventas` | `planilla` | Planilla mensual de ventas netas | Mes de la planilla | — |
| `gastos` | `egresos` | Egresos cargados; el rubro es el del egreso | Fecha del egreso | — |
| `gastos` | `planilla` | Planillas de gastos fijos | Mes de la planilla | — |
| `compras` | `ordenes` | Órdenes de compra | Fecha de la orden | — |
| `compras` | `facturas` | Facturas recibidas | Fecha de la factura | `neto`, `impuestos` |
| `planes_pago` | `planes` | Cuotas de los planes cargados en el sistema; el rubro es el tipo de plan | Vencimiento de la cuota | `pagado` |
| `planes_pago` | `planilla` | Cuota vigente de la planilla de planes; el rubro es el organismo | Fecha de débito | `cuotas_pendientes` |

### Para no contar dos veces

El ERP entrega cada fuente por separado y **no las suma entre sí**: elegir qué sumar es parte del cálculo del estado de
resultados, que es de GSala. Tres cruces a tener en cuenta:

1. **Ventas.** La planilla mensual de ventas netas y las ventas por turno pueden cubrir el mismo mes. Para un mes dado se
   usa una u otra. Las fuentes `turnos` y `especiales` no se pisan: **se suman**, y juntas dan lo mismo que la pantalla
   Ventas › Resumen de ventas del ERP, al centavo, por estación y producto. Usar `turnos` sola deja afuera los
   descuentos de las ventas por surtidor y las ventas por cantidad y con envío.
2. **Compras.** La factura de una orden de compra figura en `ordenes` y también en `facturas`. Se usa una de las dos.
3. **Gastos y compras.** Pagar una factura genera un egreso: ese pago aparece en `gastos · egresos`. Lo mismo el pago de
   una cuota de un plan. Los egresos son lo pagado; facturas y órdenes, lo comprado.

## Límites conocidos

Revisados en la revisión de seguridad de la fase 2 (17/12/2026); ninguno entrega detalle, pero conviene saberlos:

- **Rubro, estación y unidad son los que se eligieron al cargar.** El servidor no los compara contra una lista cerrada:
  si alguna vez se carga un rubro escrito a mano (por una importación, por ejemplo), viaja tal cual.
- **Una fila con un solo registro vale lo mismo que ese comprobante.** El resumen no entrega proveedores, clientes ni
  números de comprobante, pero el importe de un rubro con un único movimiento en el mes es el importe de ese movimiento.
- **Las ventas por turno guardadas sin importe suman cantidad y no dinero.** Un turno cargado con litros y sin precio
  aporta sus litros y cero pesos.
- **La clave no vence sola** y sigue sirviendo aunque cambie el Administrador que la generó. Si deja de usarse, se revoca.
- **Sin clave no se sabe nada, salvo si el servicio está encendido:** apagado contesta 503 y encendido sin clave, 401.
- **Costo.** Cada pedido con lo leído vencido (más de cinco minutos) vuelve a leer las colecciones completas; varios
  pedidos a la vez comparten una sola lectura. Crece con las ventas por turno: si algún día tarda, se pasa a totales
  guardados por mes (ver `docs/rendimiento.md`).
- **La clave no va en una página.** El servicio acepta pedidos desde el sitio de GSala, pero la clave tiene que vivir en
  el servidor de GSala: en una página pública la vería cualquiera.

## Código y pruebas

- `functions/lib/resumen.js`: el cálculo (función pura, sin acceso a la base).
- `functions/index.js`: `resumenGsala` (el servicio) y `claveResumenGsala` (generar, cambiar y revocar la clave).
- `functions/test/resumen.test.js`: siete pruebas del cálculo.
- Prueba integral, punto 17: apagado, sin clave, clave equivocada, método que no es GET, mes mal escrito, totales
  iguales a los de la base, que no viaje ningún detalle, cambio de clave y revocación.
