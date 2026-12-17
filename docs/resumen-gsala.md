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
  "formato": "resumen-gsala/2",
  "desde": "2026-10", "hasta": "2026-12",
  "leido": "2026-12-17T12:00:00.000Z",
  "ventas":      [{ "estacion": "Olmos", "rubro": "GNC", "mes": "2026-12", "fuente": "turnos", "total": 1000000, "registros": 20, "cantidad": 1500 }],
  "gastos":      [{ "estacion": "Shell", "rubro": "Servicios", "mes": "2026-10", "fuente": "egresos", "total": 250000, "registros": 2 }],
  "gastos_b":    [{ "estacion": "Shell", "rubro": "Mantenimiento", "mes": "2026-10", "fuente": "b", "total": 40000, "registros": 1 }],
  "compras":     [{ "estacion": "Shell", "rubro": "Lubricantes e insumos", "mes": "2026-11", "fuente": "facturas", "total": 121000, "registros": 1, "neto": 100000, "impuestos": 21000 }],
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
| `gastos` | `egresos` | Gastos cargados (los A y los que no llevan comprobante); el rubro es uno de los trece, o «Financiero (histórico)» | Fecha del comprobante | — |
| `gastos` | `planilla` | Planillas de gastos fijos, con el mismo criterio de rubros | Mes de la planilla | — |
| `gastos_b` | `b` | Comprobantes B (sin comprobante fiscal), **en una lista aparte**; mismos rubros | Fecha | — |
| `compras` | `ordenes` | Órdenes de compra (total estimado); el rubro sale de la categoría de la orden | Fecha de la orden | — |
| `compras` | `facturas` | Comprobantes recibidos de proveedores; las notas de crédito restan | Fecha del comprobante | `neto`, `impuestos` |
| `planes_pago` | `planes` | Cuotas de los planes cargados en el sistema; el rubro es el tipo de plan | Vencimiento de la cuota | `pagado` |
| `planes_pago` | `planes_banco` | Cuotas de planes anteriores que tienen un banco como acreedor. **No se suman:** esa deuda se lleva en GSala | Vencimiento de la cuota | `pagado` |
| `planes_pago` | `planilla` | Cuota vigente de la planilla de planes; el rubro es el organismo | Fecha de débito | `cuotas_pendientes` |

### Para no contar dos veces

El ERP entrega cada fuente por separado y **no las suma entre sí**: elegir qué sumar es parte del cálculo del estado de
resultados, que es de GSala. Cinco cruces a tener en cuenta:

1. **Ventas.** La planilla mensual de ventas netas y las ventas por turno pueden cubrir el mismo mes. Para un mes dado se
   usa una u otra. Las fuentes `turnos` y `especiales` no se pisan: **se suman**, y juntas dan lo mismo que la pantalla
   Ventas › Resumen de ventas del ERP, al centavo, por estación y producto. Usar `turnos` sola deja afuera los
   descuentos de las ventas por surtidor y las ventas por cantidad y con envío.
2. **Compras.** El comprobante de una orden de compra figura en `ordenes` (lo estimado) y también en `facturas` (lo
   facturado). Se usa una de las dos.
3. **Gastos y compras.** Desde la fase 5, **cada comprobante recibido tiene su gasto** en `gastos · egresos`, en la
   fecha del comprobante. Para el estado de resultados se suman los `gastos`; las `compras` sirven de detalle (neto e
   impuestos) y no se suman además. **Pagar no agrega nada:** un gasto figura una sola vez, esté pago o no.
4. **«Financiero (histórico)».** Son los gastos bancarios y las deudas que se cargaron en el ERP antes de la fase 5.
   GSala lleva bancos y deuda bancaria por su cuenta: ese rubro no se suma. Lo mismo la fuente `planes_banco`.
5. **Lo B.** `gastos_b` nunca viene mezclado con `gastos`. GSala decide si lo muestra y dónde; si lo suma, que sea en
   un total aparte, como en el ERP. Las cuotas de `planes_pago` tampoco están dentro de `gastos`.

### Rubros de gastos

Lista cerrada: Combustibles líquidos · GNC · Tienda · Lubricantes e insumos · Seguros · Planes de pago · Haberes ·
Mantenimiento · Impuestos y tasas · Servicios · Honorarios · Alquileres · Otros gastos. Además puede venir «Financiero
(histórico)» (ver el punto 4). Lo cargado antes de la fase 5 llega ya convertido con la tabla de
[modificaciones.md](modificaciones.md#tabla-de-conversión-de-las-catorce-categorías-anteriores).

### Qué cambió del formato 1 al 2

| | Formato 1 | Formato 2 |
|---|---|---|
| Rubros de `gastos` | Las catorce categorías con que se cargaba | Los trece rubros, más «Financiero (histórico)» |
| Rubros de `compras` | La categoría de la orden o «Compras» | El rubro del gasto que le corresponde |
| Lo B | No existía | Lista aparte, `gastos_b` |
| Planes con un banco como acreedor | Mezclados en `planes` | Fuente `planes_banco`, para no sumarlos |
| Pago de un comprobante | Creaba un egreso (el pago figuraba como gasto) | No crea nada: el gasto es el del comprobante |

Los totales de `gastos` por estación y mes son los mismos con un formato y con el otro: cambia el rubro con que se
agrupan, no los importes. GSala Finanzas tiene que adaptarse al formato 2 desde su propio repositorio.

## Límites conocidos

Revisados en la revisión de seguridad de la fase 2 (17/12/2026); ninguno entrega detalle, pero conviene saberlos:

- **Estación y unidad son las que se eligieron al cargar.** El rubro de los gastos y de las compras sí sale de una
  lista cerrada (lo que no se reconoce va a «Otros gastos»); el de las ventas es el producto tal como se cargó.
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
- `functions/lib/libro.js`: los rubros, la tabla de conversión y la regla que reconoce un banco como acreedor.
- `functions/test/resumen.test.js`: catorce pruebas del cálculo.
- Prueba integral, punto 17: apagado, sin clave, clave equivocada, método que no es GET, mes mal escrito, totales
  iguales a los de la base, que no viaje ningún detalle, cambio de clave y revocación.
