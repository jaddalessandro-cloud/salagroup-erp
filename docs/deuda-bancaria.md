# Deuda bancaria: legajo de préstamos y líneas (etapa 3)

> **Documento histórico.** Desde la fase 2 de la reingeniería (diciembre de 2026) la deuda bancaria, los bancos, los
> cheques y la conciliación se llevan en **GSala Finanzas**, no en el ERP. Las pantallas y los cálculos que describe este
> documento se retiraron ([modificaciones.md](modificaciones.md), «Reingeniería · fase 2: retiros»). Los registros
> quedaron guardados sin pantalla hasta completar la migración. Se conserva como referencia de cómo estaba hecho.

La deuda bancaria se administra en **Finanzas › Deudas y financiamiento**. Hasta esta etapa había dos lugares: la
planilla Situación que lee el ERP y el sitio aparte GSala Finanzas. Desde ahora hay un solo legajo, dentro del ERP,
con los mismos cálculos que tenía GSala. Este documento explica qué se guarda, cómo se calcula y cómo se trajo.

Los ejemplos usan cifras inventadas.

## Qué se guarda

| Colección (`data/erp/…`) | Qué es | Código |
|---|---|---|
| `prestamos` | Un préstamo con sus condiciones, sus pagos, sus cambios de tasa y sus adelantos de capital | `PMO-…` |
| `lineas_credito` | Acuerdo en cuenta corriente (`ACC`), valores negociados (`VN`) o calificación para préstamos (`PMO`) | `LIN-…` |
| `bancos` | Registro único de bancos; alimenta la lista de bancos de todos los formularios | `BAN-…` |
| `cuentas_banco` | Cuentas bancarias con su saldo (ya existía) | `BCO-…` |

Campos de un préstamo: `banco`, `estacion`, `descripcion`, `capital`, `cuotas_n`, `sistema` (Francés, Alemán,
Americano o Bullet), `tna`, `frecuencia`, `base` (30/360 o Real/365), `gracia`, `desembolso`, `primer_vencimiento`,
`cuota_informada`, `corte_fecha`, `corte_cuotas`, `corte_saldo`, `moneda`, `cotizacion`, `estado`, `dato`
(Real o a confirmar) y tres listas: `tasas` (cambios de tasa), `eventos` (adelantos de capital) y `pagos`.

Un préstamo o una línea **no se borra: se anula con motivo**. Las reglas de Firestore solo le permiten borrar al
Administrador, exigen banco y capital positivo para dar de alta un préstamo, y rechazan importes guardados como
texto. Todo cambio queda en la auditoría, como el resto del sistema.

## Cómo se calcula

El cálculo está en un solo archivo, `src/erp/prestamos.js` (`window.PMO`), sin pantalla ni base de datos. Lo usan la
pantalla, el flujo de fondos, los avisos y el calendario, así todos dan el mismo número. Las fórmulas son las de
GSala Finanzas, traídas sin cambios y comparadas contra el original (ver «Cómo se comprobó»).

- **Tasa del período.** Base 30/360: `TNA × meses del período / 12`. Base Real/365: `TNA × días reales / 365`.
- **Francés.** `cuota = saldo × i / (1 − (1 + i)^−n)` sobre las cuotas que faltan. Se recalcula cuando cambia la
  tasa, cuando hay un adelanto de capital o cuando se informa un saldo al corte.
  Ejemplo: 1.200.000 en 12 cuotas mensuales al 60 % anual → `i` = 5 % → cuota de 135.390,49.
- **Alemán.** Amortización = saldo / cuotas que faltan; el interés baja cuota a cuota.
- **Americano.** Solo interés en cada cuota y el capital entero en la última.
- **Bullet.** Una sola cuota: capital + `capital × TNA × días / 365`.
- **Gracia.** Las primeras cuotas pagan solo interés.
- **Saldo al corte.** Si el banco informó «van N cuotas pagas y el saldo es X», las N primeras quedan pagas y el
  cuadro sigue desde X. Sirve para cargar un préstamo que ya venía corriendo sin reconstruir todos sus pagos.
- **Saldo de capital.** Es el saldo inicial de la primera cuota sin pagar. Si esa cuota tiene un pago parcial, se
  descuenta lo que el pago supera al interés.
- **Cuota a pagar.** En un préstamo Francés sin cambios de tasa ni adelantos se paga la cuota que informó el
  banco (`cuota_informada`), que puede incluir IVA y seguros; si no, la del cuadro.
- **Préstamo sin datos suficientes.** Si falta la tasa, la cantidad de cuotas o el primer vencimiento, **no se
  arma un cuadro estimado**: el saldo es el capital (o el saldo al corte) menos los pagos registrados, y la
  pantalla dice qué dato falta.
- **Otra moneda.** Se suma en pesos con la cotización cargada en el registro.

**Deuda por banco** = acuerdos usados + valores negociados usados + saldo de capital de los préstamos vigentes.
La calificación para préstamos no suma deuda: su uso son esos mismos préstamos. Cancelados, refinanciados y
anulados no suman.

**Semáforo de una línea:** vencida o usada al 90 % o más, rojo; del 80 % al 90 % o por vencer en 30 días,
amarillo; el resto, verde.

## Una sola fuente para la deuda

Para no contar dos veces, la deuda sale de **una sola fuente por vez**:

- si el legajo tiene al menos un préstamo o una línea sin anular, todo sale del legajo;
- si está vacío, sale de la planilla Situación, como antes.

El aviso que está arriba de la pantalla dice cuál se está usando. Esto alcanza a los indicadores de deuda, la
posición financiera, el flujo de fondos (cada cuota en su fecha), los avisos de cuotas vencidas o por vencer y el
calendario financiero. La sección «Control cruzado con la planilla Situación» muestra, banco por banco, el legajo
contra la planilla y la diferencia, para decidir cuál está al día.

No cambiaron: la estimación de intereses de Resultados y los avisos de calificación, que siguen leyendo la
planilla de deudas anterior.

## Qué se puede hacer con un préstamo

Desde su legajo: pagar una cuota (total o parcial), adelantar capital, actualizar el saldo informado por el banco,
cambiar la tasa desde una cuota, cancelarlo, marcarlo refinanciado, anular el último pago y anularlo con motivo.

Cada pago genera un egreso en **Egresos** (categoría «Deudas y préstamos», ya pagado) y guarda su código. Si se
anula el pago, el egreso queda anulado. Así el pago de una cuota se ve una sola vez y en el mismo circuito que el
resto de los pagos.

## Traspaso desde GSala Finanzas

Lo hace la función `migrarGsala` (solo Administrador), desde el botón «Traer los datos de GSala Finanzas».
La conversión de formato está en `functions/lib/gsala.js`.

1. **Vista previa.** Lee GSala y muestra qué traería y la deuda por banco contra la planilla. No guarda nada.
2. **Traer.** Crea lo que falta. Cada registro lleva un código fijo derivado del de GSala (`PMO-GS-…`,
   `LIN-GS-…`, `BAN-GS-…`, `BCO-GS-…`, `CHQ-GS-…`), así que repetir el traspaso no duplica ni pisa lo que ya
   se modificó en el ERP.
3. **Deshacer.** Anula (no borra) lo que vino de GSala y nadie tocó después. Lo que ya se modificó en el ERP se
   conserva y se informa. Volver a traer recupera lo anulado.

Reglas del traspaso:

- El dato se copia como está. Lo que GSala no tiene queda vacío; nunca se completa con ceros ni estimaciones.
- Las cuentas bancarias llegan «Sin saldo cargado»: los ceros que GSala tenía «para completar» no son saldos y
  no entran en la posición hasta que se cargue uno real.
- Los estados de cheques que el ERP no tiene se traducen al más cercano y el original queda a la vista
  (`estado_origen` y observaciones).
- Todo registro guarda de dónde vino (`origen`, `origen_id`, `migrado`).
- GSala solo se lee. El traspaso no escribe nada allá.

## Calendario financiero

**Tesorería › Calendario financiero** junta en un mes los cheques, las cuotas de préstamos del legajo, las cuotas
de planes de pago y los vencimientos administrativos, con filtro por tipo y por unidad. No guarda nada: cada
renglón lleva al módulo que lo administra, que es donde se registra el pago.

## Cómo se comprobó

- `functions/test/prestamos.test.js`: cada sistema de amortización, gracia, cambio de tasa, adelanto, saldo al
  corte, pagos, estados, otra moneda, deuda por banco y semáforo, con cifras que se pueden rehacer a mano.
- `functions/test/gsala.test.js`: la conversión de formato, con registros de ejemplo.
- `tests/reglas-firestore.test.mjs`: permisos de `prestamos` y `lineas_credito`.
- Fuera del repositorio (usa datos reales): el motor nuevo contra el original de GSala, préstamo por préstamo y
  con miles de casos generados, sin diferencias; y el traspaso completo en un entorno local, comparando el total
  por banco contra GSala y contra la planilla.
