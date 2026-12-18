# Sistema de diseño Sala Group

Lenguaje visual único del ERP. Sale de Sala Group Finanzas y se aplica a todos los módulos.
Los valores se definen una sola vez (`src/shell/sistema.css`, tokens de `shell.css` y `app.css`);
ningún módulo declara colores ni tipografías propias.

## Valores

| Uso | Valor |
|---|---|
| Títulos y cifras | Plus Jakarta Sans 700–800 |
| Texto | Inter 400–600, 15 px de base |
| Menú y cifras principales | Marino `#0B1F3A` |
| Botón principal y enlaces | Azul `#1F5FBF` |
| Selección y foco | Celeste `#4FB3E8` |
| Al día / pagado | Verde `#148A55` |
| Atención / a confirmar | Ámbar `#B37D00` |
| Vencido / crítico | Rojo `#CC3232` |
| Fondo de página | `#EEF2F7` |
| Tarjetas | Blanco, borde `#DDE4EE`, radio 14 px |

Las tipografías y los logos se sirven desde el mismo sitio (`/fuentes`, `/logos`): la política de
seguridad del sitio no admite recursos externos. Inter y Plus Jakarta Sans tienen licencia SIL Open Font.

## Navegación

- **Empresa**: un único selector en la barra superior (Grupo, Shell, YPF, Alvemem, Tolosa, Olmos).
  Vale para todos los módulos y se mantiene al cambiar de pantalla.
- **Módulos**: menú lateral con submenús. Las pestañas que repetían el submenú solo se muestran
  cuando el submenú lateral no está (menú achicado o pantalla angosta).
- **Alta de datos**: botón «Nueva operación» de la barra superior.

## Etapa 1 (diciembre 2026)

- Tipografías Inter y Plus Jakarta Sans en lugar de Lato.
- Paleta unificada: se reemplazaron los colores anteriores en los tres archivos de estilos.
- Menú lateral y barra superior con el aspecto de Sala Group Finanzas.
- Selector de empresa con logos en la barra superior; se quitaron las siete franjas
  «Unidad de negocio» repetidas en cada módulo.
- Pestañas duplicadas ocultas con el menú desplegado.
- Sin cambios en datos, cálculos, permisos ni funciones del servidor.

## Simplificación (diciembre 2026)

> Desde la fase 2 de la reingeniería el Inicio, Tesorería, los cheques, la deuda bancaria y el estado de resultados que
> nombra este documento ya no están en el ERP (ver [modificaciones.md](modificaciones.md), «Reingeniería · fase 2:
> retiros»). Las secciones que siguen quedan como registro de cómo se llegó al diseño actual.

Objetivo: que cada cosa esté en un solo lugar y que el inicio sea un resumen corto.

**Resumen (antes «Centro de control»).** Queda en cuatro bloques: la frase del día, cuatro tarjetas de acción
(cheques a cubrir, cobros atrasados, pagos de la semana, vencimientos), el flujo de 14 días con «Para resolver primero»
y cuatro indicadores del período (ventas netas, EBITDA, resultado neto, deuda bancaria). La barra de fechas no se muestra
en el Resumen: el período se cambia desde Finanzas → Resultados y balance.

Lo que salió del inicio no se eliminó del sistema; ya estaba (o pasó) a su módulo:

| Salió del inicio | Dónde está |
|---|---|
| Botones «Tableros de gestión» | Menú lateral (eran un duplicado) |
| «Accesos rápidos» | Menú lateral y buscador (Ctrl+K) |
| Botones Factura / Desde foto / Cheque / Pago / Cliente | «Nueva operación» (barra superior) |
| «Alertas y vencimientos» y «Avisos pendientes» | Campana y Configuración → Notificaciones (eran la misma lista tres veces) |
| Cumpleaños | Recursos humanos → Cumpleaños y la campana |
| Margen bruto | Finanzas → Resultados y balance |
| Calificación bancaria disponible | Finanzas → Deudas y financiamiento |
| Cheques pendientes de débito | Tesorería → Tablero y Cheques |
| Planes ARCA y ARBA | Finanzas → Planes de pago |
| EBITDA por empresa (dos gráficos) | Finanzas → Tablero |
| Ventas netas por mes y empresa | Operativo → Operación del período |

**Secciones que cambiaron de módulo** (mismas pantallas y datos, otra ubicación en el menú):

- Cheques: de Finanzas a **Tesorería**.
- Clientes: de Administración a **Comercial**, junto a Oportunidades (el CRM queda en un solo módulo).
- Qué ve cada perfil lo define la tabla de permisos, que se aplica en el servidor: ver [permisos.md](permisos.md).

**Subir un documento.** Una sola entrada para cargar desde una foto o PDF: «Nueva operación → Subir un documento»,
arrastrar el archivo a cualquier parte de la pantalla o pegar una captura (Ctrl+V). El sistema lee el archivo con IA,
reconoce el tipo (factura, cheque, orden de compra, comprobante de pago, recibo) y abre el formulario que corresponde
ya completado, con el archivo adjunto. Nunca guarda solo: la persona revisa y toca Guardar. Si no reconoce el tipo,
pregunta dónde cargarlo. El botón «Completar desde una foto o PDF» de cada formulario sigue igual.

**Lectura con IA.** En Google Cloud (Vertex AI) se prueba primero `claude-opus-5-5` y, solo si Google no le asignó cupo,
`claude-sonnet-5-5` y `claude-haiku-5-5`. Con clave propia de la API de Claude se usa siempre `claude-opus-5-5`.

## Cartera de clientes (CRM) · diciembre 2026

> Desde la fase 4 de la reingeniería **Clientes** y **Proveedores** tienen cada uno su lugar en el menú: el módulo
> Comercial y la pantalla Oportunidades ya no existen, y el tablero comercial quedó arriba de la lista de Clientes
> (ver [modificaciones.md](modificaciones.md), «Reingeniería · fase 4: Proveedores y Clientes»). Lo que sigue describe
> la cartera, que es la misma pantalla en su ubicación nueva.

Comercial → Clientes pasa de ser un padrón a una cartera para trabajar todos los días.

- **Segmentos** (un toque filtra la lista): Todos · A contactar (contacto agendado para hoy o atrasado) ·
  Con deuda vencida · Con saldo a cobrar · Sin movimientos en 90 días · Sin teléfono ni correo.
- **Lista**: suma Saldo a cobrar, Vencido, Último contacto y Próximo contacto. Contacto, Condiciones y Documentos
  siguen en la ficha. Los importes salen de la misma cuenta que usa la ficha (`reunir` en `src/shell/cliente.js`):
  facturas emitidas y cuentas a cobrar no anuladas del cliente; no se cambió ninguna fórmula.
- **Ficha**: bloque de seguimiento (próximo y último contacto) y «Registrar gestión» en lugar de «Agregar nota»:
  tipo (Llamada, WhatsApp, Visita, Correo, Reunión, Nota), detalle y, opcional, fecha y motivo del próximo contacto.
  Una gestión que no es «Nota» actualiza el último contacto y da por hecho el contacto agendado si ya había vencido.
  El recordatorio de deuda por WhatsApp también queda como gestión.
- **Avisos**: el próximo contacto aparece en la campana y en «Para resolver primero» (módulo Clientes). En clientes ya
  no se crea un registro aparte en Vencimientos; en proveedores el recordatorio sigue como antes.
- **Oportunidades** del cliente se ven entre los movimientos de su ficha.
- Campos nuevos en `data/erp/clientes`: `ultimo_contacto`, `ultimo_contacto_tipo`, `proximo_contacto`, `proximo_motivo`
  y `tipo` dentro de cada nota. No hay migración: los clientes existentes aparecen sin seguimiento hasta la primera gestión.
- `ERP.abrir` toma el módulo de la sección pedida, así un acceso viejo no abre el módulo equivocado.

## Carga de clientes y proveedores desde Excel · completar datos (diciembre 2026)

- **Qué cambió.** La carga desde Excel (Comercial → Clientes, Administración → Proveedores y Configuración) ya no
  saltea por completo los nombres que existen: a esos registros les completa **CUIT, teléfono, correo, contacto
  y domicilio** cuando la planilla los trae y en el sistema están vacíos.
- **Qué no hace.** Nunca reemplaza un dato ya cargado. Si la planilla trae un dato distinto del que está en el
  sistema, queda el del sistema y el resultado lo informa («En N la planilla trae un dato distinto…»). No toca
  observaciones, notas, gestiones, seguimiento ni condiciones comerciales.
- **A quién alcanza.** La misma regla de siempre: cargando para una estación, los registros de esa estación (o sin
  estación); cargando como Grupo, los de todas.
- **Nombres iguales.** Además del orden de las palabras y las tildes, ahora «S.A.», «S. R. L.», «S.A.S.», «S.H.» y
  «S.C.» valen igual que escritos sin puntos, para que «ACME S.A.» no se cargue como otro cliente distinto de «Acme SA».
- **Rastro.** Cada registro completado queda con la fecha y el Administrador que hizo la carga, y la auditoría
  guarda qué campos cambiaron. Sigue siendo una función solo para Administrador, aplicada en el servidor.
- **Código.** `repartirTerceros` y `claveNombre` en `functions/lib/planillas.js`; `importarTerceros` en
  `functions/index.js`; mensajes en `src/shell/paneles.js`. Pruebas en `functions/test/reglas.test.js`.

## Etapa 2 · repaso visual y modo oscuro (diciembre 2026)

Se midieron las 43 pantallas (títulos, botones, campos, tablas, tarjetas, tipografías, desbordes) con datos reales
y se corrigió lo que no era uniforme. No cambian datos, cálculos, permisos ni funciones del servidor.

**Barra de fechas solo donde sirve.** Antes aparecía en las 42 secciones; ahora solo en las 11 que usan el rango
(marcadas con `data-fechas` en `src/erp/index.html`): Finanzas → Tablero, Resultados y balance, Egresos;
Operativo → Tablero, Operación del período, Volúmenes y día puntual; Comercial → Tablero, Ventas, Tienda, Estaciones;
Recursos humanos → Costo laboral. Se determinó con una prueba (cambiar el rango y ver si cambia la pantalla) y con la
lectura del código (cálculos que usan el rango aunque hoy no tengan datos). Una sección nueva que use fechas debe
llevar `data-fechas`.

**Un título por pantalla.** Antes había tres (ruta, módulo y sección). Ahora el título grande es el de la sección y
el módulo queda en la ruta y en el menú. Lo arma el dibujo `migas` de `src/erp/erp.js`: toma el primer `h2` de la
sección (y lo oculta), o el atributo `data-titulo`, o el nombre del menú.

**Tablas largas por tramos.** `ERP.tabla` y la tabla de Google Drive muestran 50 filas y un pie «Mostrando N de M»
con «Mostrar 50 más» y «Mostrar todos». La búsqueda, los filtros y la exportación siguen tomando todos los registros.
Egresos ya no corta en 500 registros sin avisar (hoy hay 671) ni Drive (552).

**Otros ajustes.**
- Indicadores a todo el ancho; el texto largo baja de renglón en vez de cortarse.
- Tablas anchas: sombra en el borde cuando hay más columnas hacia el costado.
- Campos de formulario a 36 px y barras de búsqueda a 34 px (había tres medidas mezcladas).
- Piso de tamaño de letra de 11,5 px (calendarios y notificaciones usaban 9 a 10,5 px).
- Estados «requiere gestión» (naranja) y «sin datos» (gris) con contraste suficiente para el texto blanco.
- Celular: sin desborde horizontal en Configuración, Historial y Google Drive; la ruta muestra el módulo.
- Gráficos sin datos: dicen «Sin datos para mostrar en este período»; se corrigieron cuatro errores de consola que
  aparecían con la base vacía (dos gráficos y dos cálculos).

**Modo oscuro.** Botón «Modo oscuro / Modo claro» en el pie del menú. La elección queda en el navegador de cada
persona (`localStorage`, clave `sg_tema`) y `src/shell/tema.js` la aplica antes de pintar. `src/shell/oscuro.css`
redefine los valores del sistema de diseño bajo `html[data-tema="oscuro"]`:

| Uso | Claro | Oscuro |
|---|---|---|
| Fondo de página | `#EEF2F7` | `#0A1422` |
| Tarjetas | `#FFFFFF` | `#111E31` |
| Borde | `#DDE4EE` | `#26374F` |
| Texto | `#0C1A2C` | `#E7EEF7` |
| Texto secundario | `#5A6A80` | `#9DAEC4` |
| Botón principal | `#1F5FBF` | `#3D7FE0` |
| Enlaces | `#1F5FBF` | `#7FB2F5` |
| Al día / atención / vencido | `#148A55` / `#B37D00` / `#CC3232` | `#3CC98A` / `#E2B03A` / `#F27A7A` |

Los logos de las empresas quedan sobre una plaquita blanca. Un componente nuevo debe usar los valores `--su-*`
para funcionar en los dos modos sin reglas propias.

### Logo de Black Edition

Lo entregó la dueña el 17/12/2026 y es el único elemento con identidad propia. Está en `src/shell/logos/black-edition/`
(se sirve en `/logos/black-edition/`):

| Archivo | Qué es | Dónde va |
|---|---|---|
| `original.webp` | La imagen tal cual se entregó (1344 × 756) | No se usa en pantalla: es la fuente de los otros |
| `marca.webp` | Isotipo y «BLACK EDITION» en dos líneas (875 × 429) | Encabezado de la pantalla de Black Edition |
| `isotipo.webp` | La H con las dos flechas, sola (372 × 372) | Botón de entrada, en la barra superior |
| `isotipo-96.webp` | El isotipo reducido | Botón en pantallas angostas |

Se usa siempre sobre negro, sin redibujar ni cambiar de color.

### Botón y pantalla de Black Edition

El botón va en la barra superior, entre la campana y el usuario, y solo se dibuja para quien tiene la habilitación.

| Estado | Cómo se ve |
|---|---|
| Normal | Píldora de 36 px de alto, radio 8 px; fondo `#0B0B0C`, borde 1 px `#2A2A2E`; isotipo de 22 × 22 y «Black Edition» en marfil `#E8E6E1`, 12,5 px, peso 600, separación 0,06 em |
| Al pasar el mouse | Borde `#4A4A50`, la luz interior sube al 26 %; 120 ms; no cambia de tamaño |
| Presionado | Fondo `#050506`, relieve hundido |
| Activo | Fondo `#17171A` y línea inferior de 2 px marfil |
| Foco con teclado | Contorno de 2 px celeste del sistema, separado 2 px |
| Angosto (hasta 760 px) | Solo el isotipo, en un cuadrado de 36 × 36 |

La pantalla usa el tema oscuro del sistema con cinco valores propios mientras está abierta (`:root[data-bk]` en
`oscuro.css`): fondo `#0B0B0C`, tarjetas `#141416` y `#1B1B1F`, líneas `#2A2A2E`, texto marfil `#E8E6E1`. No define
componentes nuevos: tablas, ventanas, campos y el cuadro de confirmación son los del sistema. La columna DIFERENCIA usa
el rojo de «vencido» cuando es positiva y el gris de texto secundario cuando es cero. Mientras está abierta se oculta
el botón de claro/oscuro; al salir vuelve el tema que tenía la persona.

## Etapa 3 · deuda bancaria unificada (diciembre 2026)

> Pantallas retiradas en la fase 2 de la reingeniería: se llevan en GSala Finanzas.

El detalle de datos y cálculos está en `docs/deuda-bancaria.md`. En lo visual:

- **Finanzas › Deudas y financiamiento** ordena la pantalla en: indicadores, aviso de fuente (legajo o planilla),
  bancos, préstamos, acuerdos y calificación, control cruzado, y al final las dos planillas anteriores como
  referencia.
- **Legajo de un préstamo** (`.pm-ficha`): indicadores, acciones (`.pm-acc`), cuadro de cuotas (`.pm-cuadro`),
  pagos e historial. Las cuotas pagas van atenuadas (`tr.pm-paga`) y los pagos anulados tachados (`tr.pm-anulado`).
- Los diálogos de pago, adelanto, tasa y traspaso reutilizan `.ci-dlg`; el de traspaso es más ancho (`.pm-dlg`).
- **Tesorería › Calendario financiero**: botones de tipo (`.sp-chip`), el calendario mensual compartido
  (`ERP.calendario`) y la lista del mes o del día. Colores de estado: los mismos del resto del sistema.
- **Tesorería › Bancos y conciliación** suma el registro único de bancos y el estado de cada cuenta.
- Un importe que no coincide entre legajo y planilla se marca con `td.pm-dif`.

## Reingeniería · fase 2 (diciembre 2026)

- **Inicio** (`src/shell/midia.js`): cuatro tarjetas (`.md-tile`) —ventas del día, turnos pendientes, gastos del mes y
  vencimientos de siete días— y el gráfico de cobros y pagos pendientes de catorce días (`.md-flujo`), con «A cobrar» y
  «A pagar» por separado y sin la diferencia. No hay indicadores de resultados ni de deuda.
- **Aviso de una dirección retirada** (`#aviso-retiro`): un renglón debajo del encabezado del Inicio, con el enlace a
  GSala Finanzas cuando corresponde. Usa el estilo de nota del sistema; no es una ventana ni tapa la pantalla.
- **Pagar o cobrar con cheque**: el cuadro de pago pide banco, número y fecha del cheque (`label.ci-chq`) y los anota en
  la factura.


## Reingeniería · fase 5 (diciembre 2026)

Gastos, Compras y Pagos, Facturación y las Cuentas corrientes comparten un mismo juego de piezas (`src/shell/libro-ui.js`
y el bloque «Libro de gastos, compras y comprobantes» de `src/shell/sistema.css`). Una pantalla nueva de este grupo usa
estas piezas; no inventa otras.

- **Ventana de carga** (`dialog.ci-dlg.cz-dlg.lb-dlg`, ancha con `.lb-ancho`): título, cuerpo (`.lb-cuerpo`) en bloques
  (`.lb-bloque`), el renglón de error (`.ci-err`) y el pie (`.ci-pie`) con el botón principal y «Cancelar». Reemplaza a
  los formularios desplegables que había dentro de cada pantalla. Antes de guardar pasa por el cuadro de confirmación
  único.
- **Barra de la pantalla** (`.lb-barra`): buscador (`.lb-buscar`), filtros y, a la derecha, el botón de carga. Si hay
  filtros puestos, «Ver todos» (`.lb-todos`).
- **Pestañas** (`.lb-tabs` / `.lb-tab.on`): se usan solo donde hay dos vistas del mismo dato (A y B).
- **Tabla** (`.lb-tabla`): importes a la derecha, estado con las píldoras de siempre, y las acciones del renglón
  (`.lb-acc`) como botones de texto; «Anular» se pone rojo solo al pasar el cursor (`.lb-anular`).
- **Indicadores** (`.sp-tile`): los del sistema. `.lb-rojo` marca lo vencido; `.lb-b`, el total de lo B.
- **Grupos que se abren** (`details.lb-grupo`): Pendientes de pago, Pendientes de cobro y Cuentas corrientes agrupan
  por proveedor o cliente, con el nombre (`.lb-nom`), tres tramos (`.lb-tramo`, con `.lb-vencido` y `.lb-siete`) y el
  saldo (`.lb-saldo`).
- **Desglose de un comprobante** (`.lb-desglose`): los importes en una grilla, el total destacado (`.lb-total`) y debajo
  la suma del desglose (`.lb-suma`), que se pone roja (`.lb-mal`) si no coincide con el total.
- **Renglones que se agregan** (`.lb-renglones`, «Agregar renglón» `.lb-mas-r`): productos de una orden, cantidades de
  una recepción, comprobantes que cancela un pago (`.lb-aplica`).
- **Control de orden, recepción y comprobante** (`.lb-control`): tres columnas; una diferencia se marca con `.lb-dif` y
  lo que coincide con `.lb-ok`. Avisa, no bloquea.
- **Sin dato** (`.lb-sin`): «Sin comprobante», «Sin vincular», «Sin vencimiento», en gris y en cursiva, nunca vacío.

**Textos.** Se dice «gasto» (no «egreso»), «comprobante» (no «factura», salvo cuando el tipo es Factura), «Anular» (no
«Borrar»), «Pendientes de pago» y «Pendientes de cobro». A y B se nombran siempre así, con la definición a la vista en
la pantalla Comprobantes A y B.
