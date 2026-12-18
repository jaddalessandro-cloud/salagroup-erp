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
| Reingeniería · fases 0 y 1 (preparación y cimientos) | Foto de datos y respaldo verificado; comparación con GSala; maestro de las cuatro estaciones y selector múltiple en la barra; reparto de un importe entre estaciones; cuadro único de confirmación para agregar, modificar y quitar; regla de tres niveles para quitar (descartar, anular, dar de baja); perfil Contador y área Haberes (detalle abajo) | Fórmulas, importes ya cargados y usuarios existentes: no se creó ni se modificó ningún usuario |
| Reingeniería · fase 2 (retiros) | Se retiran del ERP Tesorería (bancos, préstamos, acuerdos, valores, cheques, extractos y conciliación), el estado de resultados en todas sus apariciones, Metodología y supuestos y Proyectos. Inicio nuevo, sin indicadores de resultados ni de deuda. Cada dirección vieja abre Inicio con un aviso. Resumen de solo lectura para que GSala Finanzas arme el estado de resultados ([resumen-gsala.md](resumen-gsala.md)). Planilla de entrega de Proyectos (detalle abajo) | **Ningún dato**: las diez colecciones retiradas quedan guardadas tal cual, con la misma cantidad de registros. Egresos, planes de pago, cuentas corrientes, caja, ventas por turno y el resto de los módulos. Usuarios: no se creó ni se modificó ninguno |
| Reingeniería · fase 3 (Ventas) | Menú Ventas en lugar de Caja: Ventas por turno con cierre contra lo cobrado (tolerancia $ 10.000, estados y revisión), Ventas especiales con tres canales, Resumen de ventas único, Precios de cartel con vigencia, Tienda y Caja histórica de solo consulta. Se retira la segunda puerta de carga de Operativo (detalle abajo) | Importes de los turnos ya cargados, saldo de la caja histórica, usuarios existentes |
| Reingeniería · fase 4 (Proveedores y Clientes) | Menús propios Clientes y Proveedores en lugar de Comercial; fichas con condición de IVA, estaciones (una a cuatro), rubros, contacto, cuenta corriente con límite y plazo, patentes autorizadas y datos para transferir; CUIT único validado en el servidor; cambio de CBU con confirmación reforzada; cruce de órdenes de compra, egresos y pólizas contra el maestro, con lista de pendientes; se retira la pantalla Oportunidades (detalle abajo) | **Ningún dato**: las fichas existentes conservan todo lo que tenían, ningún registro perdió el texto de proveedor o cliente, y lo cargado en Oportunidades queda guardado. Ninguna fórmula ni importe |
| Reingeniería · fase 5 (Gastos, Compras y Pagos, Facturación) | Libro único de comprobantes con marca A o B y clave única; Gastos con trece rubros, origen, comprobante y estado calculado; planes de pago con la regla de acreedor; Compras y Pagos encadenados (orden, recepción, comprobante y pago) con el gasto creado por el servidor; Facturación de emitidos, cobros y cuentas corrientes calculadas; todas las cargas de dinero pasan por el servidor (detalle abajo) | Los datos anteriores (se muestran con la tabla de conversión, sin convertirlos); bancos, cheques y deuda bancaria (GSala Finanzas) |
| Reingeniería · fase 6 (Black Edition) | Espacio reservado con su botón propio en la barra de arriba: cartera de cheques con DESTINO, DIFERENCIA escrita a mano e importe aplicado calculado; historial y respaldo propios, aparte de los generales; pantalla para dar y quitar el acceso. Lo ven solo las personas con la habilitación individual, sea cual sea su perfil (detalle abajo) | Todo lo demás: Gastos, Compras y Pagos, Facturación, ventas y el resumen para GSala no cambian ni reciben datos de este espacio. Usuarios: no se creó ni se modificó ninguno |
| Reingeniería · fase 7 (Administración, Órdenes de Trabajo y Flota) | Administración con cinco submenús (Trámites y Societario, Contratos, Seguros, Habilitaciones y Normativa, Vencimientos legales). Seguros es la única fuente de una póliza: sus cuotas pasan solas a Gastos. Vencimientos legales y de la flota se calculan solos. Órdenes de Trabajo y Flota y Vehículos son menús propios: la orden finalizada con costo crea un gasto (uno solo); ficha del vehículo con seis solapas. Mantenimientos se convierten en órdenes (detalle abajo) | **Ningún dato**: los vencimientos cargados a mano y los mantenimientos quedan guardados (congelados), con la herramienta para revisarlos o convertirlos. Fórmulas de Gastos, Compras, Facturación y ventas. Usuarios: no se creó ni se modificó ninguno |
| Reingeniería · fase 8 (Recursos Humanos y perfil Contador) | Recibos de haberes en Recursos Humanos › Costo laboral: grilla del mes, carga uno por uno o en lote, reemplazo con versiones, anulación con motivo, cierre del período; matriz anual con faltantes; solapa de recibos en el legajo; aviso de faltantes en la campana desde el día 10. Costo laboral calculado desde los recibos. Totales de haberes por estación en Gastos, sin nombres. Perfil Contador con entrada directa a Recursos Humanos y solo cuatro submenús; no abre adjuntos ajenos (detalle abajo) | Legajos y datos ya cargados; fórmulas de Gastos, Compras, Facturación y ventas (los haberes no se suman a los gastos). Usuarios: no se creó ni se modificó ninguno; el usuario real del Contador espera la autorización expresa del dueño |

Cada etapa se publicó por separado, con sus pruebas, y se verificó en el sitio publicado en modo lectura.

## Reingeniería · fase 8: Recursos Humanos y perfil Contador

### Qué cambia en la pantalla

- **Recursos Humanos tiene exactamente cuatro submenús:** Tablero, Legajos, Costo laboral y Cumpleaños.
- **Tablero.** Cuatro números: dotación (activos y en licencia), altas del mes, bajas del mes y recibos que faltan del
  mes anterior (al tocarlo abre la grilla con solo los faltantes). Debajo, la dotación por sector y estación y la lista
  de períodos con recibos faltantes.
- **Costo laboral › Recibos del mes.** Una fila por persona que trabajó ese mes (activa, en licencia o dada de baja en
  ese mes), con su estado: Falta, Cargado o Reemplazado. Filtros por mes, tipo, estación y «solo faltantes». Desde cada
  fila: Subir, Modificar, Reemplazar el archivo, Quitar (anula con motivo; la fila vuelve a «Falta») y, para el
  Administrador, Versiones. «Carga en lote» toma varios PDF juntos y propone la persona por el CUIL del nombre del
  archivo; cada uno se confirma uno por uno.
- **El recibo.** Período (no posterior al mes actual), tipo (Mensual, Primera quincena, Segunda quincena, Aguinaldo,
  Vacaciones, Liquidación final), persona (solo legajos activos en ese período; la estación sale del legajo), PDF
  obligatorio de hasta 5 MB, bruto, descuentos, neto (bruto − descuentos = neto, con $ 1 de tolerancia), aportes del
  empleador, fecha de pago y observaciones. No se pueden cargar dos recibos de la misma persona, período y tipo: el
  sistema ofrece reemplazar el archivo. Si el neto difiere más de 30 % del recibo mensual anterior, avisa pero deja
  guardar.
- **Cerrar el período.** Solo si no falta ningún recibo. Cerrado, no se carga ni se cambia nada. Lo reabren Gerencia o
  el Administrador, con motivo.
- **Matriz anual.** Personas × meses del año: ✓ cargado, «Falta» (tocándolo se abre la carga), «—» si no trabajaba
  ese mes o «en curso» en el mes actual, que todavía no se liquidó.
- **Costo laboral.** Costo por mes y estación, y por persona, calculado desde los recibos (ver abajo).
- **Legajo.** Campo nuevo «Fecha de baja» (obligatorio para dar de baja; no puede ser anterior al ingreso) y columna
  «Baja» en la lista. Tarjeta «Recibos del legajo» con el historial de cada persona.
- **Campana.** «Faltan N recibos de haberes de <mes>» desde el día 10 del mes siguiente (el día se cambia en Costo
  laboral, entre 1 y 28). Lo reciben Recursos Humanos, el Contador y Gerencia.
- **Gastos › Resumen.** Tarjeta «Haberes por estación»: total de netos y de cargas sociales (descuentos retenidos +
  aportes del empleador) por estación y mes, sin nombres. No se suma a los gastos de arriba.
- **Perfil Contador.** Al entrar va directo a Recursos Humanos › Tablero; ve el selector de estaciones y los cuatro
  submenús, ningún otro menú, botón ni aviso (solo el de recibos), sin Black Edition, Configuración ni Historial. En el
  legajo ve la remuneración pero no los documentos personales.

### Cambio de fórmula (regla 3): costo laboral

| Cálculo | Antes | Ahora |
|---|---|---|
| Costo laboral por estación y mes | Estimado: cargas sociales pagadas según las planillas de gastos × un factor fijo para estimar los sueldos (cuadro «Costo laboral por unidad y período»), solo en los meses con ventas cargadas | Desde los recibos cargados: **costo = bruto + aportes del empleador** de cada recibo vigente (no anulado). Las cargas sociales de la tarjeta de Gastos son **descuentos retenidos + aportes del empleador** |
| Imputación a estaciones | Las cargas comunes de Alvemem se repartían entre Tolosa y Olmos según las cajas diarias | Cada recibo va a la estación del legajo. Un legajo de Alvemem se reparte 50 % Tolosa y 50 % Olmos; uno de Grupo (o sin estación), en partes iguales entre las cuatro |

El cuadro estimado anterior deja de mostrarse; su cálculo queda en el código (`costo_laboral_rangos`) sin borrar
nada. Los totales por estación los calcula el servidor en cada alta, cambio, reemplazo o anulación
(`haberes_totales/<AAAAMM>_<estación>`), dentro de la misma operación que guarda el recibo.

### Reglas y seguridad

- Los recibos (`recibos`), los períodos (`haberes_periodos`) y los totales (`haberes_totales`) los escribe solo el
  servidor (`functions/haberes.js`: `guardarRecibo` y `periodoHaberes`). Nadie los escribe directo en la base.
- Los PDF van a una carpeta aparte (`recibos/`) que solo leen quienes leen los recibos (Administrador, Gerencia,
  Recursos Humanos y Contador). Ningún otro perfil abre un recibo, aunque tenga la dirección exacta. Solo se aceptan PDF
  de hasta 5 MB, no se pueden pisar ni borrar.
- El Contador no lee ninguna otra colección ni abre adjuntos de la carpeta general, aunque tenga la dirección exacta.
- Los totales de haberes los leen quienes leen Gastos (no tienen nombres).
- **Consulta deja de ver Recursos Humanos › Costo laboral**: ahora sale de los recibos, que Consulta no lee (ya era así
  antes de esta fase). Los demás submenús de Recursos Humanos los sigue viendo. Es el único cambio de lo que ve un
  perfil existente; lo encontró la prueba de perfiles.
- Cada alta, cambio, reemplazo, anulación, cierre y reapertura queda en el historial. Reemplazar guarda el archivo
  anterior como versión con fecha y autor; quitar anula, no borra.

### Corrección después de publicar

- **Configuración › Usuarios › Nuevo usuario no ofrecía el perfil Contador** (sí lo aceptaba el servidor y figuraba
  en la lista para cambiar el perfil). Se agregó, en un grupo «Externo». Se probó en el emulador: un Administrador crea
  el usuario, queda con perfil Contador y contraseña provisoria.

### Lo que no se hizo

- La estación de cada recibo es la que tiene el legajo al cargarlo; el legajo no guarda un historial de cambios de
  estación.
- El usuario real del Contador no se creó: se crea solo con la autorización expresa del dueño.

## Reingeniería · fase 7: Administración, Órdenes de Trabajo y Flota y Vehículos

### Qué cambia en la pantalla

- **Menú.** «Operativo» y el tablero de Administración desaparecen. Quedan dos menús nuevos: **Órdenes de Trabajo**
  (Tablero · Órdenes) y **Flota y Vehículos** (Vehículos · Vencimientos · Mantenimientos). **Administración** tiene cinco
  submenús: Trámites y Societario (Documentos y Trámites), Contratos, Seguros, Habilitaciones y Normativa, Vencimientos
  legales. Las direcciones viejas (`#ope`, `#ope-ot`, `#adm-tablero`, `#adm-doc`, `#adm-tra`, `#flota-tablero`) abren
  la sección nueva que les corresponde: ninguna queda en blanco.
- **Documentos societarios.** La sociedad (DSB Asociados, Combustibles Magdalena o Alvemem) es obligatoria y propone la
  estación. El archivo es obligatorio al cargarlo. Un poder lleva fecha de vencimiento. Estados: Vigente, Vencido,
  Reemplazado.
- **Trámites.** Sociedad y organismo obligatorios. Estados: Iniciado, En curso, Observado, Terminado.
- **Contratos.** Tipo, contraparte elegida del maestro (proveedores o clientes; se guarda su código) y aviso de
  renovación en días (60 si no se escribe).
- **Seguros (única fuente).** Una póliza se carga una vez, en un solo formulario: compañía del maestro, número (único
  por compañía), ramo, qué asegura (estación, vehículo o personal), vigencia, suma asegurada, prima y plan de cuotas
  (la suma de las cuotas tiene que dar la prima) y el PDF obligatorio. Cada cuota pasa a **Gastos** como un gasto
  pendiente del rubro **Seguros**, origen «Póliza», imputado a la estación del vehículo ese día (o repartido entre las
  estaciones aseguradas). Un vehículo no puede tener dos pólizas del mismo ramo el mismo día. «Renovar» arma la
  siguiente, que empieza el día que termina la anterior. «Anular» se hace desde una fecha: las cuotas que vencen desde
  ese día se anulan; las pagadas no se tocan. Con una cuota pagada solo se cambian el detalle, el responsable, la suma y
  los PDF.
- **Habilitaciones y Normativa.** Un permiso por tipo y por estación, con la matriz estaciones × tipos a la vista (las
  celdas vacías dicen «Falta»). «Sin vencimiento» pide el motivo; «En renovación» pide el trámite.
- **Vencimientos legales.** Ya no tiene formulario: es la agenda calculada de documentos, trámites, contratos, pólizas y
  habilitaciones, en tres colores. Los vencimientos cargados a mano antes se ven abajo y se revisan uno por uno:
  se vinculan al registro de donde salen o se explican. Mientras no se revisan, siguen avisando.
- **Órdenes de Trabajo.** Número correlativo (OT 0001…), tipo, objeto (estación con su sector y surtidor, o vehículo
  con su kilometraje, que no puede ser menor al último), prioridad, responsable, fechas, costo estimado y «Afecta
  ventas» (se avisa en Inicio mientras esté abierta). Estados: Pendiente → En proceso → (En espera, con motivo) →
  Finalizada → Cerrada; Anulada con motivo. Finalizar pide fecha, trabajo realizado y costo real; con costo, la orden
  lleva su comprobante y crea **un gasto y solo uno** en Mantenimiento (origen la orden). Reabrir pide motivo y no
  cambia el costo si ya hay gasto: una corrección se hace con nota de crédito o de débito.
- **Flota y Vehículos.** Dominio único con formato argentino, kilometraje que no baja, estación asignada con
  historial. Ficha con seis solapas: Datos · Seguro (lee la póliza; si no hay, «Sin seguro vigente» y «Cargar póliza») ·
  VTV (cada verificación con su certificado; con costo, gasto en Mantenimiento a la planta del maestro) · Trámites
  (patente y otros; con costo, gasto en Impuestos y tasas) · Mantenimiento (órdenes del vehículo, costo de 12 meses,
  intervenciones y días en taller) · Asignación. «En taller» sale solo mientras haya una orden en proceso. La baja
  («Vendido o dado de baja») lleva fecha y motivo y no borra nada. Vencimientos de la flota: VTV, póliza, trámites y
  próximo servicio; el vehículo sin póliza vigente figura en una lista aparte con la fecha que tenía escrita antes.
- **Proveedores.** El «Recordar el» de una nota queda en la ficha del proveedor y avisa en la campana (antes se
  guardaba como vencimiento a mano).

### Reglas nuevas que tocan importes (documentadas por la regla 3)

- **Gastos no acepta el rubro Seguros a mano.** Las cuotas de un seguro nacen solo de la póliza. Lo cargado antes con
  ese rubro no cambia.
- **Gastos que nacen de otro lado.** Una cuota de póliza, el gasto de una orden de trabajo y el de una VTV o trámite del
  vehículo no se anulan desde Gastos (ni anulando su comprobante): se anulan desde la póliza, la orden o la ficha.
- **Imputación.** La cuota de una póliza de vehículo va a la estación asignada al vehículo en la fecha de la cuota; la
  de una póliza de varias estaciones se reparte en partes iguales; el gasto de una orden va a la estación de la orden.
  No cambia ninguna fórmula de totales: son gastos como los demás.

### Datos anteriores

- **Mantenimientos.** La colección queda congelada. Un Administrador puede convertir cada mantenimiento en una orden de
  trabajo con el mismo código (Flota › Mantenimientos › «Convertir los mantenimientos cargados antes»): el realizado
  pasa a «Finalizada» y el resto a «Pendiente»; no crea gastos; se compara la cantidad y el costo total antes y después
  y tienen que dar igual; correrla otra vez no duplica nada.
- **Vencimientos cargados a mano.** La colección pasa a escribirla solo el servidor (para registrar la revisión). No se
  borra nada.
- **Fechas escritas en la ficha del vehículo** (`vto_seguro`, `vto_vtv`): se muestran como referencia en la lista de
  vehículos sin póliza y en la agenda, hasta que se cargue la póliza o la VTV.
- **En producción, antes de publicar** (foto de solo lectura del 18/12/2026): vencimientos 0, contratos 0,
  documentos 0, seguros 0, trámites 0, vehículos 0, órdenes 0, mantenimientos 0. No había nada que convertir ni
  comparar; la conversión y la revisión quedan disponibles para cuando haya datos.

### Quién carga qué

Administración (y Gerencia y Administrador) carga documentos, trámites, contratos, pólizas, permisos y revisa
vencimientos. Operaciones (y Gerencia, Administrador) carga órdenes de trabajo y vehículos. Pólizas, permisos, órdenes,
vehículos y vencimientos los escribe solo el servidor (`functions/operativo.js`): nadie los escribe directo en la base.

### Lo que encontraron las pruebas y se corrigió antes de publicar

- **Totales armados con datos que el perfil no lee.** El tablero de Seguros contaba vehículos sin póliza (usa la flota)
  y cuotas pendientes (usa los gastos), y la lista de vehículos y la agenda de Flota mostraban la póliza de cada
  vehículo. A un perfil que no lee esa otra área (Finanzas, Tesorería, RRHH o Administración con la flota; RRHH con los
  gastos; Comercial con las pólizas) la base le niega esos datos y el número quedaba incompleto. Ahora esas pantallas
  no piden lo que el perfil no lee: muestran «—» y dicen dónde se ve.
- **Conversión de mantenimientos.** Si ya había una orden de trabajo con el mismo código que un mantenimiento, la
  conversión lo salteaba y la cantidad no daba igual. Ahora lo convierte con otro código libre (el mismo con «-MAN») y,
  si tampoco está libre, se detiene sin convertir nada más y avisa.
- **Manual.** La orden de ejemplo que queda «En espera» pasa primero por «En proceso», como exige el sistema; el
  capítulo 7 explica en qué orden se pasa de un estado a otro.

## Reingeniería · fase 6: Black Edition

Black Edition es un espacio reservado dentro del ERP para llevar una cartera de cheques. No está en el menú lateral:
se entra por un botón propio de la barra de arriba, entre la campana y el usuario. El botón no se dibuja, y el servidor
no entrega un solo dato, a quien no tiene la **habilitación individual**; el perfil no alcanza, tampoco el de
Administrador.

No comparte datos con ningún otro módulo: no genera gastos, no modifica ventas, no entra en el resumen para GSala
Finanzas, no figura en el buscador ni en el historial general. Los cheques que tenía la Tesorería retirada en la fase 2
no se copian. Mientras GSala no tenga inicio de sesión, Black Edition existe solo en el ERP (decisión de la dueña).

### El botón

| | |
|---|---|
| Forma | Píldora de 36 px de alto, radio de 8 px, ancho según el texto (unos 143 px). En pantallas angostas, solo el isotipo en un cuadrado de 36 × 36 |
| Colores | Fondo `#0B0B0C`, borde de 1 px `#2A2A2E`, texto «Black Edition» en marfil `#E8E6E1`, 12,5 px, peso 600, separación de 0,06 em |
| Isotipo | 22 × 22, a la izquierda (`isotipo-96.webp`) |
| Al pasar el mouse | Borde `#4A4A50` y la luz interior sube; transición de 120 ms, sin cambio de tamaño |
| Presionado | Fondo `#050506`, con relieve hundido |
| Activo (adentro) | Fondo `#17171A` y línea inferior de 2 px color marfil |
| Con el teclado | Contorno de 2 px celeste del sistema, separado 2 px |
| Nombre para lectores de pantalla | «Black Edition, espacio reservado» |

Adentro, el logo completo (`marca.webp`) encabeza la pantalla y todo se ve en tema oscuro con el mismo negro del botón,
tenga la persona el sistema en claro o en oscuro. Al salir (con el mismo botón, con «Salir de Black Edition», con Escape
o yendo a cualquier sección del menú) vuelve el tema que tenía y no queda ningún dato de los cheques en la pantalla.

### La cartera

Cuatro pestañas: **Cartera**, **Historial**, **Accesos** y **Respaldo**.

La lista muestra cheque (número, banco y tipo), librador, vencimiento, estado (y estación), destino, importe, importe
aplicado y **DIFERENCIA**, que está siempre a la vista, a la derecha: en rojo si es positiva, en gris si es cero y con
una raya (no un cero) cuando el cheque todavía no tiene diferencia. Arriba, cuatro totales: lo que está en cartera hoy
y, de lo filtrado, importe, aplicado y diferencia. Se filtra por período (según el vencimiento), estado, estación y
texto; los anulados no suman y se muestran solo con «Mostrar anulados».

| Campo | Regla |
|---|---|
| Número | 1 a 12 dígitos. Número, banco y librador no se repiten (tampoco contra un cheque anulado). Para comparar no cuentan los ceros a la izquierda, las mayúsculas, los acentos, los puntos, los espacios, el orden de las palabras, las formas societarias (SA, SRL…) ni, en el banco, «Banco», «de», «la» o «Argentina»: «Y.P.F. S.A.» es «YPF», y «Banco de la Nación Argentina» escrito en «Otro» es «Banco Nación» |
| Banco | Catálogo propio de este espacio, con «Otro» (pide el nombre) |
| Librador | Texto; sugiere los libradores ya cargados y los clientes |
| CUIT | Opcional; 11 dígitos con dígito verificador |
| Tipo | Físico o E-Cheq |
| Emisión y vencimiento | La emisión no puede ser posterior a hoy; el vencimiento no puede ser anterior a la emisión |
| Importe | Un número mayor que cero, con dos decimales |
| Estado | En cartera · Entregado · Depositado · Negociado · Cobrado · Rechazado. Un cheque nuevo arranca siempre «En cartera». «Anulado» no se elige: se llega con «Anular» |
| Estación | Una, o «Sin estación». Solo sirve para filtrar |
| DESTINO | Hasta 200 caracteres. Obligatorio en cuanto el cheque deja de estar «En cartera». Sugiere los destinos ya usados |
| DIFERENCIA | Se escribe a mano. Obligatoria en Entregado, Negociado y Cobrado (puede ser cero); opcional en Depositado; no se carga en «En cartera» ni en Rechazado |
| Importe aplicado | **No se escribe**: es siempre importe menos DIFERENCIA. Lo calcula el servidor y la ventana lo muestra al lado mientras se escribe la diferencia |
| Motivo de la diferencia | Obligatorio si la diferencia no es cero: Descuento por cambio · Gastos o impuestos · Saldo a favor pendiente · Redondeo · Ajuste a favor · Otro (con texto) |
| Observaciones y adjunto | Opcionales. El adjunto es una foto (JPG, PNG o WebP) o un PDF de hasta 5 MB. Va a una carpeta reservada del depósito que no se puede leer desde el navegador: «Ver adjunto» se lo pide al servidor, que lo entrega solo a quien tiene acceso, y lo muestra en una ventana de la misma pantalla |

Reglas de la DIFERENCIA:

- Positiva es plata que no se recibió. Negativa quiere decir que el cheque rindió más y exige el motivo «Ajuste a favor».
- Una diferencia mayor que el importe no se guarda.
- Si supera el 15 % del importe, el cuadro de confirmación lo dice en una línea aparte y no deja seguir sin tildar
  «Revisé la diferencia». El servidor exige esa misma revisión.
- Una diferencia distinta de cero no se guarda sin motivo.

Cada alta, modificación, anulación y reactivación pasa por el cuadro de confirmación de siempre, que dice qué cheque
es, qué cambia (antes y después) y la consecuencia: cómo queda la cartera o la diferencia del mes. Un cheque no se
borra: se **anula** con motivo, sale de los tres totales y queda guardado; «Reactivar» lo devuelve al estado que tenía.
No hay función del servidor que borre un cheque.

### Acceso

- La habilitación es una marca individual de la cuenta, independiente del perfil. La dan y la quitan solo quienes ya la
  tienen, desde la pestaña **Accesos** (antes no había pantalla). Siempre tiene que quedar al menos una persona.
- Quitarla corta el acceso **en el momento**: el servidor y la base la comprueban en la ficha del usuario en cada
  pedido, además de en la credencial.
- Quien tiene la habilitación con perfil Consulta mira la cartera y baja el respaldo; no carga, no modifica, no anula.
- **La contraseña provisoria de una persona habilitada la genera solo otra persona habilitada** (que además sea
  Administrador, como siempre). Con la contraseña provisoria de alguien se puede entrar como esa persona: si la pudiera
  generar cualquier Administrador, cualquier Administrador podría entrar a Black Edition.
- La primera habilitación la otorgó un Administrador **por única vez**. Ese camino quedó cerrado: aunque algún día no
  quedara nadie con la marca, un Administrador no se la puede dar a sí mismo ni a otro.
- Si a una persona le quitan el acceso (o la dan de baja) con Black Edition abierto, la pantalla se le cierra y el botón
  desaparece en el momento.
- El 16/12/2026, con autorización de la dueña, la tienen hernan, javier y christian. En esta fase no se otorgó ni se
  quitó ninguna.

### Historial y respaldo reservados

- **Historial propio.** Cada movimiento (alta, modificación con el antes y el después, anulación con su motivo,
  reactivación, acceso otorgado o quitado, respaldo hecho o bajado, reposición) queda en un historial que leen solo las
  personas con acceso. El historial general del sistema y la auditoría del servidor no registran nada de este espacio.
- **Respaldo aparte.** Los cheques y su historial **no** van en el respaldo general, ni en la foto de datos, ni en
  «Descargar copia completa». Se guardan todos los días a las 03:17 en un archivo separado
  (`respaldos/reservado/<fecha>_<hora>.json.gz`), que se conserva 30 días. Después de guardarlo el servidor lo vuelve a
  abrir y comprueba que coincide con la base y que en cada cheque el aplicado es importe menos diferencia.
- Desde la pestaña **Respaldo**, quien tiene acceso ve el estado del último, lo baja, hace uno en el momento o usa
  **Reponer lo que falte**: trae del último respaldo los cheques y movimientos que hoy no están en la base, sin
  modificar ni pisar ninguno que exista (y sin duplicar un cheque que ya se volvió a cargar a mano).

### Dónde se aplica cada regla

| Regla | Pantalla | Servidor | Base |
|---|---|---|---|
| Sin habilitación no se ve nada | El botón no se dibuja | Todas las funciones responden «No tenés acceso» | Las dos colecciones rechazan la lectura |
| Nadie escribe directo | — | Único que escribe | Rechaza toda escritura, también con habilitación y también de un Administrador |
| Importe aplicado = importe − DIFERENCIA | No es un campo | Lo calcula y descarta lo que mande la pantalla | — |
| Diferencia ≠ 0 exige motivo; > 15 % exige revisión; no puede superar el importe | Avisa antes de confirmar | Rechaza | — |
| Número + banco + librador no se repite | Avisa antes de confirmar | Rechaza dentro de la misma operación; dos cargas a la vez se ordenan una detrás de la otra | — |
| El adjunto se abre solo con acceso | «Ver adjunto» se lo pide al servidor | Lo entrega solo con la habilitación; al adjuntar comprueba que el archivo exista, sea de quien lo subió, sea foto o PDF y no pase de 5 MB, le quita cualquier enlace de descarga y guarda su huella | El depósito no deja leer ni listar la carpeta reservada a nadie; subir, solo con la habilitación, a la carpeta propia |
| Una modificación parte de lo que la persona vio | Manda la versión que tenía abierta | Rechaza si el cheque cambió mientras tanto, y también si no se dice qué versión se vio | — |
| La contraseña provisoria de una persona habilitada | — | La genera solo otra persona habilitada | — |
| Siempre queda una persona habilitada y activa | El botón «Quitar acceso» de la última queda apagado | Lo comprueba y hace el cambio en una sola operación | La ficha del usuario la escribe solo el servidor |

### Defecto encontrado al hacer este cambio

La función que da y quita la habilitación (existía desde las fases 0 y 1, sin pantalla) miraba solo la credencial de
quien la usaba. La credencial de una persona sigue viva hasta una hora después de que se le quita la habilitación, así
que en ese rato podía devolvérsela a sí misma. Ahora la función comprueba también la ficha del usuario, igual que el
resto de Black Edition. No había datos en riesgo: el espacio todavía no tenía contenido.

### Revisión independiente antes de publicar

Antes de publicar, una revisión de seguridad hecha aparte (solo lectura, buscando cómo entrar sin la habilitación o
cómo dejar datos inconsistentes) encontró lo que sigue. Todo se corrigió y se cubrió con pruebas **antes** de publicar:
nada de esto llegó al sistema real.

| Qué se encontró | Qué se hizo |
|---|---|
| **Grave.** Un Administrador sin acceso podía generarle una contraseña provisoria a una persona habilitada, entrar como ella y ver todo (o darse el acceso) | La contraseña provisoria de una persona habilitada la genera solo otra persona habilitada |
| Los adjuntos se abrían con un enlace de descarga del depósito, que no vence y funciona sin sesión: quien lo tuviera copiado seguía viendo el archivo aunque le quitaran el acceso | No hay más enlaces: el adjunto lo entrega el servidor a quien tiene acceso. El depósito no deja leer la carpeta reservada desde el navegador y al adjuntar se elimina cualquier enlace de descarga |
| La carpeta reservada del depósito aceptaba cualquier tipo de archivo, en cualquier subcarpeta | Solo fotos (JPG, PNG, WebP) o PDF de hasta 5 MB, en la carpeta de quien sube. Nada que un navegador pueda ejecutar |
| El camino de «la primera habilitación la da un Administrador» seguía abierto si alguna vez nadie tenía la marca, y dos pedidos simultáneos podían dejar el espacio sin nadie | El camino se cierra para siempre con la primera habilitación; el control de «tiene que quedar una persona» y el cambio se hacen en una sola operación, contando solo personas activas |
| La base comprobaba la marca en la ficha, pero no que la persona siguiera activa | Una persona dada de baja deja de leer en el momento, aunque su credencial siga viva |
| El freno a los duplicados se esquivaba con puntos o espacios («Y.P.F.» / «YPF») o escribiendo el banco en «Otro» | La comparación ya no depende de puntos, espacios, orden ni de cómo se escribió el banco |
| Dos personas cargando el mismo cheque en el mismo instante podían dejarlo dos veces | Las cargas se ordenan una detrás de la otra con un testigo del servidor |
| Una modificación armada a mano podía no decir qué versión del cheque había visto y pisar el cambio de otra persona | Decirlo es obligatorio |
| El importe aceptaba valores que no eran un número (y una fracción de centavo quedaba en cero) | Solo un número mayor que cero, con dos decimales |
| «Reponer lo que falte», si se le pedía un respaldo por nombre y no estaba, usaba el último sin avisar; y confiaba en los datos del archivo | Avisa si el respaldo pedido no está; recalcula la clave de cada cheque, no repone uno cuyos datos no cierran y deja constancia en el historial aunque la reposición quede por la mitad |
| Al salir de Black Edition con un cuadro de confirmación abierto, el cuadro quedaba a la vista; lo escrito en los buscadores se conservaba | Se cierran los cuadros y se limpian los buscadores |
| Con Black Edition abierto, a quien le quitaban el acceso le podía seguir llegando lo que ya tenía en pantalla | La pantalla escucha su propia ficha: se cierra y saca el botón en el momento |

Al probar la corrección de los adjuntos apareció una diferencia propia del emulador local: la pantalla y el servidor
usaban depósitos con nombre distinto (en el sitio publicado es uno solo, se comprobó). Se alineó el emulador.

Al repetir la regresión aparecieron tres fallas que eran de las pruebas y no del sistema (la fecha del navegador de
prueba después de las 21, y dos esperas que faltaban al cambiar de usuario). Se corrigieron las pruebas; el detalle
está en [pruebas.md](pruebas.md). La prueba de perfiles suma, para cada uno de los diez perfiles, que sin la
habilitación no hay botón, que el servidor no entrega nada y que la cartera no se lee directo contra la base. En el
manual, el ejemplo de la contraseña provisoria pasa a ser una persona sin acceso a Black Edition.

Al revisar las capturas del manual apareció un defecto de presentación: en la tabla de cheques, un destino largo no
bajaba de renglón y se montaba sobre el importe. Se corrigió (el destino ahora ocupa hasta tres renglones) y se
repitieron las dos pruebas de Black Edition. No cambia datos ni cálculos.

### Decisiones tomadas al construirlo

- **Catálogo de bancos propio**, sin leer el de otros módulos: este espacio no comparte datos con nada.
- **Rechazado** no lleva diferencia (el cheque no se cobró: no hay importe aplicado). **Depositado** la admite pero no
  la exige, porque al depositar todavía no se sabe si el banco descuenta algo.
- **El período filtra por vencimiento**, y «la diferencia del mes» de los cuadros de confirmación es la del mes de
  vencimiento del cheque.
- **Las escrituras pasan todas por el servidor.** Las reglas que se habían dejado preparadas en las fases 0 y 1
  permitían escribir desde la pantalla a quien tuviera la habilitación; se cerraron, porque el importe aplicado y el
  historial no se pueden garantizar si la pantalla escribe sola.
- **La habilitación se comprueba también en la ficha del usuario**, no solo en la credencial, para que quitarla valga
  en el acto y no una hora después.

### Límites conocidos

- Los **adjuntos** no van dentro del archivo de respaldo: quedan en el depósito del proyecto. Un adjunto subido no se
  reemplaza ni se borra desde la pantalla (para cambiarlo se adjunta otro desde «Modificar»; el anterior queda
  guardado). Si el archivo de un adjunto cambiara en el depósito después de cargado, el servidor no lo entrega.
- Subir un archivo a la carpeta reservada depende solo de la credencial: una persona a la que se le quitó el acceso
  puede, hasta que su credencial venza (una hora como mucho), subir un archivo a su propia carpeta. No lo puede leer ni
  adjuntar a ningún cheque, y no ve nada.
- **Quién tiene acceso no es secreto dentro del sistema.** La marca está en la ficha de cada usuario, que leen todos
  los usuarios activos, y el registro de accesos (que ve el Administrador) anota cuándo se otorga o se quita. Lo
  reservado es el contenido: cheques, historial, adjuntos y respaldo.
- Un Administrador sin acceso no entra, pero sí puede dar de baja o cambiarle el perfil a una persona habilitada (es su
  tarea de siempre). Eso puede dejarla sin poder cargar, nunca darle acceso a él. Queda en el registro de accesos.
- **Si todas las personas habilitadas olvidaran su contraseña a la vez**, ningún Administrador sin acceso podría
  generarles una nueva. Por eso conviene que haya siempre al menos dos personas habilitadas (hoy son tres). La salida
  de emergencia está en [despliegue-y-recuperacion.md](despliegue-y-recuperacion.md).
- El freno a los duplicados compara número, banco y librador sin puntos, espacios ni orden; no detecta un librador
  escrito con otra ortografía («Peres» / «Pérez»).
- El historial de la pantalla muestra los últimos 300 movimientos; el respaldo los trae todos.
- «Reponer lo que falte» trabaja con los respaldos que guarda el servidor (30 días). Un archivo bajado más viejo no se
  puede volver a cargar desde la pantalla.
- La estación es un dato del cheque para filtrar: el selector de empresa de la barra de arriba no filtra la cartera.
- El botón lo tiene que aprobar Hernán viéndolo en su pantalla y en su celular: eso no lo puede dar por cumplido una
  prueba automática.

### Cómo volver atrás

Volver a la versión anterior del código (ver [despliegue-y-recuperacion.md](despliegue-y-recuperacion.md)) hace
desaparecer el botón. Los cheques cargados quedan guardados en sus dos colecciones (`black_cheques` y
`black_historial`), que la versión anterior no muestra ni borra. **Cuidado:** la versión anterior no los separa del
respaldo general (los incluiría en el archivo que baja un Administrador) y sus reglas dejan escribir en esas
colecciones a quien tiene la habilitación. Si hay cheques cargados, antes de volver atrás hay que bajar el respaldo
reservado desde la pestaña Respaldo y avisar a la dueña; lo correcto es corregir hacia adelante y no volver atrás.

## Reingeniería · fase 5: Gastos, Compras y Pagos, Facturación

Un gasto se carga una sola vez y cuenta una sola vez. Los comprobantes, de proveedores y de clientes, pasan a un único
libro donde ninguno se puede repetir. Comprar es una cadena (orden → recepción → comprobante → pago) en la que el
gasto nace del comprobante, no de la orden ni del pago. Las cuentas corrientes dejan de cargarse a mano: se calculan.

No se borró ni se convirtió ningún dato guardado: los rubros nuevos de lo cargado antes salen de una tabla de
conversión que se aplica al mostrar, y el registro original queda como estaba. Con los mismos datos de ejemplo, la suma
de gastos por estación y por mes es la misma antes y después (45 combinaciones de estación y mes comparadas, ninguna
distinta).

### Qué cambió en el menú

| Antes | Ahora |
|---|---|
| Finanzas › Egresos | **Gastos** › Todos los gastos |
| — | **Gastos** › Resumen (nueva) |
| Finanzas › Planes de pago | **Gastos** › Planes de pago |
| — | **Gastos** › Comprobantes A y B (nueva) |
| Operativo › Compras y pagos | **Compras y Pagos** › Órdenes de compra · Recepciones · Pagos · Pendientes de pago |
| Administración › Facturación | **Facturación** › Comprobantes emitidos · Notas de crédito y débito · Pendientes de cobro |
| Finanzas › Cuentas corrientes | **Clientes** › Cuentas corrientes y **Proveedores** › Cuentas corrientes |

Son doce módulos: Inicio, Ventas, **Gastos**, **Compras y Pagos**, **Facturación**, Operativo, Clientes, Proveedores,
Administración, Recursos humanos, Documentación y Configuración. «Finanzas» deja de existir con ese nombre. La
dirección vieja de Cuentas corrientes (`fin-ctas`) abre Proveedores › Cuentas corrientes; las demás se conservan.

Se retiran los formularios «Nuevo egreso», «Nueva factura», «Nueva orden de compra», «Registrar pago» de una orden y
«Nueva cuenta corriente», y el cuadro «Pagar / Cobrar» de una factura. Cada carga tiene ahora su ventana propia, con
el cuadro de confirmación de siempre antes de guardar.

### Gastos

Un solo libro: gastos cargados, pagos de las planillas de gastos fijos, cuotas de los planes de pago propios y lo que
quedó de las órdenes de compra anteriores. Cada renglón dice su estación, su **rubro** y su **origen**.

- **Rubros** (lista cerrada de trece): Combustibles líquidos, GNC, Tienda, Lubricantes e insumos (nacen en Compras y
  Pagos), Seguros, Planes de pago, Haberes, Mantenimiento, Impuestos y tasas, Servicios, Honorarios, Alquileres y
  Otros gastos. «Otros gastos» pide un detalle obligatorio.
- **Origen**: Compra · Póliza · Plan de pago · Haberes · Orden de trabajo · Caja de la estación · Carga manual.
- **Estado**, que se calcula solo: Pendiente · Pagado en parte · Pagado · Anulado.
- **Comprobante**: cada gasto dice cuál es el suyo (se carga en la misma ventana o se elige uno ya cargado) o lleva
  «Sin comprobante» con el motivo escrito. Un comprobante puede respaldar más de un gasto mientras la suma no supere
  su total.
- **Proveedor del maestro**, obligatorio salvo en Haberes e Impuestos y tasas. Para cargarle un comprobante A, la ficha
  tiene que tener un CUIT válido.
- Se quitaron los campos «Banco» y «Proyecto». El medio de pago no pide banco: los bancos se llevan en GSala Finanzas.
- Un gasto cuenta en la fecha de su comprobante. **Pagar cambia el estado y nunca crea otro gasto.**
- Un gasto cargado no se modifica: si está mal, se anula (queda guardado como «Anulado», con el motivo) y se carga de
  nuevo. Si era el único gasto de su comprobante, el comprobante se anula con él.

#### Tabla de conversión de las catorce categorías anteriores

Lo cargado antes de esta fase conserva su categoría original y se muestra con el rubro que le corresponde:

| Categoría anterior | Rubro |
|---|---|
| Servicios | Servicios |
| Impuestos | Impuestos y tasas |
| Sueldos y cargas sociales | Haberes |
| Honorarios | Honorarios |
| Mantenimiento | Mantenimiento |
| Seguros | Seguros |
| Alquileres | Alquileres |
| Compras · Proveedores · Gastos operativos · Gastos administrativos · Otros conceptos · Ventas | Otros gastos |
| Gastos bancarios · Deudas y préstamos | Financiero (histórico) |

«Financiero (histórico)» no es un rubro que se pueda elegir: agrupa los gastos bancarios y las deudas cargados antes,
que hoy se llevan en GSala Finanzas. Las órdenes de compra anteriores van a su rubro por categoría (Combustible →
Combustibles líquidos; Lubricantes e Insumos → Lubricantes e insumos; el resto, igual nombre u Otros gastos). En las
planillas de gastos fijos: energía y servicios → Servicios; cargas sociales → Haberes; IIBB, IVA y anticipo de Ganancias
→ Impuestos y tasas; tarjeta y préstamos → Financiero (histórico); planes fiscales → Planes de pago; costo de GNC → GNC.

### Planes de pago

- El acreedor es el **fisco** (ARCA, ARBA o un municipio) o un **proveedor del maestro**. Un banco se rechaza con el
  mensaje «Las deudas con bancos se cargan en GSala Finanzas». Lo controla el servidor, no solo la pantalla.
- Los planes ya cargados con un banco como acreedor no se tocan: quedan en una lista aparte, «para revisar contra
  GSala», y no se suman otra vez.
- El alta de un plan pasa por el servidor. Un plan cargado no se modifica: si tiene un error, se anula y se carga de
  nuevo. Pagar y reprogramar cuotas sigue como antes.
- Cada cuota de un plan propio figura en Gastos en su vencimiento, con el rubro «Planes de pago».

### Comprobantes A y B

«A es lo que va en blanco, con comprobante fiscal; B es lo que va en negro, sin comprobante fiscal. Es una marca de
cada gasto o compra, no un rubro.»

- **A**: tipo (Factura, Nota de crédito, Nota de débito, Recibo, Tique), letra, punto de venta (cinco números), número
  (ocho), CUIT del emisor y desglose (neto e IVA al 21, 10,5 y 27 %, percepciones, impuestos internos, otros tributos,
  no gravado, exento). El total tiene que coincidir con el desglose con hasta un peso de diferencia. Con letra B o C
  alcanza el total.
- **Clave única**: emisor + tipo + letra + punto de venta + número. Un comprobante repetido no se puede guardar, lo
  cargue quien lo cargue y desde donde sea.
- **B**: fecha, a quién se le pagó, concepto, rubro, estación y total. El adjunto es opcional. Si ya hay otro B con la
  misma fecha, persona e importe, avisa y pide confirmar. Se guardan en una colección aparte.
- **Los B los ven y los cargan solo Administrador y Gerencia.** El resto de los perfiles no ve la pestaña ni el total,
  y la base no se los entrega.
- La pantalla tiene dos pestañas, A y B, cada una con su total, y el total general.
- Una **nota de crédito** resta del gasto de su comprobante y no puede superar su saldo; por el total, lo anula. Una
  **nota de débito** suma.

### Compras y Pagos

1. **Orden de compra.** Número correlativo que pone el sistema, proveedor activo del maestro, una o más estaciones de
   destino, categoría y renglones (producto, cantidad, unidad y precio estimado). Estados: Borrador · Emitida ·
   Recibida en parte · Recibida · Cerrada · Anulada. **La orden no es un gasto.**
2. **Recepción.** Sobre una orden emitida: fecha y hora, estación de descarga, remito (no se repite por proveedor),
   cantidades y quién recibió (un legajo activo de esa estación; si la estación no tiene legajos cargados, se escribe
   el nombre). Si lo recibido se pasa más de un 2 % de lo pedido, pide el motivo.
3. **Comprobante del proveedor.** Se carga desde la recepción con «Cargar comprobante»: entra al libro y **el servidor
   crea el gasto, con origen «Compra», uno solo**. Antes de guardar muestra el control de orden, recepción y
   comprobante; si hay diferencias no impide guardar, pero el comprobante queda marcado «Con diferencia».
4. **Pago.** Un pago puede cancelar varios comprobantes del mismo proveedor, entero o en parte. Lo que se paga de más
   o por adelantado queda como «Anticipo» y después se aplica. Transferencia, Cheque y E-Cheq piden la referencia.

**Pendientes de pago** agrupa por proveedor con tres totales (vencido, vence en siete días, vence después) y usa las
estaciones elegidas arriba. La ficha del proveedor y Proveedores › Cuentas corrientes muestran el mismo número, porque
sale de la misma cuenta.

Si se corta la conexión a mitad de una carga y la persona vuelve a apretar «Guardar», el servidor reconoce que es la
misma operación y devuelve lo que ya guardó: no hay un segundo gasto, ni un segundo comprobante, ni un segundo pago.

### Facturación

Registra las facturas **ya emitidas** a clientes (el sistema no emite).

- La sociedad emisora sale de la estación. La letra se propone según la condición de IVA del cliente. El número (punto
  de venta + número) no se repite por sociedad y letra.
- El cliente es del maestro y es obligatorio en letra A. Sin cliente es «Consumidor final»: solo letra B y de contado.
- Concepto: Combustibles · GNC · Tienda · Servicios · Otro.
- Si es «a cuenta», el vencimiento es obligatorio (se propone con el plazo de la ficha) y se pueden marcar las ventas
  especiales a cuenta que respalda (su suma no puede superar el total). Esas ventas dejan de estar «pendientes de
  facturar».
- Estados: Pendiente · Cobrada en parte · Cobrada · Anulada. Los importes de un comprobante emitido no se cambian: se
  anula con una nota de crédito por el total, que devuelve sus ventas a «Pendientes de facturar».
- El **cobro** se registra en Clientes › Cuentas corrientes (o con «Cobrar» en el comprobante). Puede cancelar varios
  comprobantes, entero o en parte; lo que sobra queda «A cuenta».
- **Saldo del cliente** = lo emitido − notas de crédito − cobros, más las ventas a cuenta todavía sin facturar.

### Cuentas corrientes

Ya no se cargan: se calculan con los comprobantes, las notas, los pagos o cobros y lo que quedó de las cuentas cargadas
a mano antes. Una cuenta vieja que repite un comprobante del libro no se suma dos veces.

### Lectura de comprobantes con una foto o un PDF

«Completar desde una foto o PDF» y arrastrar un archivo a la pantalla abren ahora la ventana que corresponde (gasto,
comprobante emitido, comprobante de una compra o pago) con los datos leídos para revisar. Las órdenes de compra se
escriben a mano. Un cheque sigue avisando que se carga en GSala Finanzas.

### Cambios de fórmulas y de criterio

| Qué | Antes | Ahora |
|---|---|---|
| Rubro de un gasto | Catorce categorías | Trece rubros; lo anterior, por la tabla de conversión. Los totales por estación y por mes no cambian |
| Cuotas de planes propios | No figuraban entre los egresos | Figuran en Gastos en su vencimiento (rubro «Planes de pago»), así que entran en «Gastos del mes», por rubro y por proveedor. Las cuotas de la planilla de planes siguen como estaban |
| Estado de un gasto | Lo elegía quien cargaba (Pendiente, Programado, Pagado…) | Se calcula: Pendiente, Pagado en parte, Pagado. «Programado» se muestra como Pendiente |
| Pendiente de cobro y de pago | Suma de las cuentas corrientes cargadas a mano | Saldo de los comprobantes del libro (total − notas de crédito − pagos o cobros) más las cuentas anteriores que no repiten un comprobante |
| Cuenta vieja que repite una factura | Se reconocía si el número estaba escrito igual | También si está escrito sin los ceros («FC A 3-101» es la 00003-00000101) |
| Avisos «Por cobrar» y «Por pagar» | Solo cuentas corrientes con vencimiento | Todos los pendientes del libro con vencimiento cargado, con su saldo |
| Antigüedad de la deuda de clientes | Por el total de cada factura | Por su saldo: lo ya cobrado no cuenta |
| Indicador «Facturas pendientes» (tablero de Administración) | Facturas emitidas y recibidas sin pagar | «Comprobantes por cobrar»: los emitidos con saldo. Lo de proveedores está en Pendientes de pago |
| Saldo en la ficha de un cliente o proveedor | Todas las estaciones | Las estaciones elegidas arriba, igual que Pendientes. El aviso de límite de crédito sigue mirando todas |
| Pago de una orden de compra | La orden se pagaba | Se paga el comprobante. Las órdenes anteriores a esta fase conservan sus pagos y su saldo |
| Gastos sin comprobante pendientes | — | No están en Pendientes de pago: se pagan desde Gastos |

### Resumen para GSala Finanzas

El resumen de solo lectura pasa al formato `resumen-gsala/2`: los gastos van con los trece rubros (más «Financiero
(histórico)», que GSala no suma), **los comprobantes B van en una lista aparte** (`gastos_b`), las compras llevan el
rubro nuevo y los planes viejos con un banco como acreedor van marcados para que GSala no los cuente otra vez. Detalle
en [resumen-gsala.md](resumen-gsala.md). GSala Finanzas tiene que adaptarse a este formato desde su propio
repositorio; el resumen sigue apagado hasta que la dueña genere la clave.

### Permisos

Detalle en [permisos.md](permisos.md). En resumen:

- Gastos, comprobantes, órdenes, recepciones, pagos y cobros **los escribe solo el servidor**. La base rechaza
  cualquier escritura directa, también de quien tiene permiso de carga. El Administrador conserva la escritura directa
  solo para restaurar un respaldo.
- Cargan los mismos perfiles que antes cargaban egresos y facturas: Administrador, Gerencia, Administración, Finanzas
  y Tesorería. Finanzas y Tesorería cargan Gastos y Compras (decisión de la dueña). El alta de un plan de pago sigue
  siendo de Finanzas, Gerencia y Administrador.
- Área nueva «Comprobantes B»: solo Administrador y Gerencia, para ver y para cargar. Consulta tampoco los ve.
- Vincular con el maestro un gasto o un comprobante anterior también pasa por el servidor, y no reescribe el texto
  original del registro.
- Ningún perfil ganó acceso a datos que antes no veía.

### Defectos encontrados al hacer este cambio

Una revisión de pruebas hecha por separado sobre las reglas nuevas encontró cinco defectos, corregidos antes de seguir
y cubiertos con prueba:

| Defecto | Corrección |
|---|---|
| Un proveedor con comprobantes vinculados y deuda anterior sin vincular quedaba en dos renglones, con dos saldos | Lo anterior que coincide por nombre con una ficha va al renglón de esa ficha, en Pendientes y en la ficha |
| «Municipalidad de…» no se reconocía como municipio | Se reconocen «Municipio de…» y «Municipalidad de…» |
| Un proveedor llamado «Lubricantes Patagonia» se tomaba por un banco | Patagonia, Galicia, Macro, Columbia, Piano y Bica son banco solo si el nombre dice «Banco» |
| Una cuenta vieja con el número sin ceros se sumaba además de su factura | Se compara punto de venta y número sin los ceros de relleno |
| Un comprobante B repartido entre estaciones no se podía restaurar desde un respaldo | La base acepta el reparto en los comprobantes B |

Al adaptar las pruebas de pantalla a las ventanas nuevas aparecieron ocho defectos más, también corregidos y con prueba:

| Defecto | Corrección |
|---|---|
| «Nueva operación» ofrecía Gasto, Comprobante emitido, Orden de compra y Pago solo al Administrador | Los ve quien carga gastos, compras, pagos y cobros |
| El botón «Repartir» de Anulados y pendientes aparecía solo al Administrador | Aparece a quien carga gastos y compras |
| A Consulta le salía el aviso de «totales armados con datos que el perfil no lee» en Anulados y pendientes | La lista «sin repartir» saltea lo que el perfil no lee (los comprobantes B) |
| El mismo aviso les salía a Recursos Humanos y a Contador | La lista de proveedores no se arma para quien no lee el maestro |
| En Anulados, la fecha de lo que anula el servidor salía vacía | Se muestra la fecha de anulación que guarda el servidor |
| Excel y PDF de Todos los gastos no bajaban nada | La tabla vuelve a declarar sus columnas |
| El filtro «Estado» de Todos los gastos vaciaba la tabla | Filtra por el estado del pago |
| La ventana «Elegir la estación» guardaba pero no se cerraba | Se cierra al guardar |

Además, la ventana de un cobro decía «Fecha del pago»: ahora dice «Fecha del cobro».

Al armar el manual, con las capturas a la vista, se corrigieron dos detalles de presentación (no cambian ningún dato
ni cálculo):

| Defecto | Corrección |
|---|---|
| En Gastos › Resumen, con cinco tarjetas en una fila, los importes largos se partían en dos o tres renglones | Las tarjetas son más anchas y el importe va en un solo renglón; si no entran todas, la última baja a la fila siguiente |
| En Planes de pago, antes de elegir un día, el título decía «Cuotas del Elegí un día del calendario» | Dice «Cuotas del día elegido», con la indicación debajo |

### Revisión independiente antes de publicar

Una revisión de solo lectura, hecha por separado antes de publicar, buscó cómo saltearse las reglas de esta fase con
un usuario que no es Administrador: armando a mano las llamadas al servidor o escribiendo directo en la base. Confirmó
que las diecinueve funciones nuevas piden sesión, perfil y área; que las colecciones de plata no se escriben desde la
pantalla; que lo B lo leen solo Gerencia y Administrador; que ningún campo llega al registro sin pasar por la lista
cerrada del servidor; y que no hay claves ni datos reales en el código. Encontró lo que sigue, que se corrigió antes
de publicar y quedó con prueba (`npm run seguridad`, `npm run test:reglas` y las pruebas unitarias):

| Hallazgo | Qué se hizo |
|---|---|
| Al cargar un gasto «ya pagado», la llamada podía traer el código de un pago que ya existía (de otra persona): ese pago quedaba reemplazado | El pago que nace con el gasto lleva siempre un código nuevo: si el código ya existe, no se guarda nada |
| Una nota de débito recibida, con un código armado a mano, podía reemplazar un gasto que ya existía | El gasto de la nota lleva siempre un código nuevo: si ya existe, no se guarda nada |
| El adjunto de un comprobante B se guardaba en la carpeta común de adjuntos, que el perfil Consulta puede listar y cualquier perfil activo abrir si conoce la ubicación | Los adjuntos de comprobantes B van a una carpeta propia: la abren, cargan y borran solo Gerencia y Administrador, y nadie la lista. El servidor no acepta un comprobante B con el adjunto en la carpeta común |
| «Vincular con el maestro» dejaba cambiar el proveedor o el cliente de un registro que ya lo tenía: la deuda pasaba de uno a otro | El vínculo se pone una sola vez. Un comprobante que ya tiene el CUIT de su emisor solo se vincula con la ficha de ese mismo CUIT |
| El cargo de una venta especial ya facturada o ya cobrada se podía volver a «Pendiente» escribiendo en la base, y facturarse o cobrarse otra vez | La base ya no deja cambiarle desde la pantalla el estado, el comprobante ni el cobro (solo observaciones y vencimiento). Además, al facturar, el servidor mira la venta, que no se escribe desde la pantalla |
| A una cuenta corriente anterior se le podía poner un importe negativo y usarla para dar por pagado un comprobante casi sin pagar | Un cargo sin importe mayor que cero no se paga ni se cobra |
| A un plan de pago se le podía cambiar el tipo (un «Préstamo» sale del libro de gastos), el capital o el proveedor escribiendo en la base | La base no deja cambiar esos datos desde la pantalla; las cuotas se siguen pagando igual |
| Una compra anulada con una nota de crédito por el total dejaba sus recepciones atadas al comprobante anulado: no se podía cargar el comprobante que lo reemplaza | Las recepciones quedan libres en el mismo momento |
| Un pago o un cobro se podía aplicar al comprobante de otro, si ese comprobante no estaba vinculado con el maestro | Un comprobante sin vincular solo se cancela a nombre de quien figura en él |
| «Elegir la estación» servía para cambiarle la estación a cualquier gasto, comprobante u orden | Solo para lo que quedó a «Grupo», a una sociedad o sin estación. Un comprobante emitido es de una sola estación |
| Se aceptaba como adjunto un enlace a cualquier sitio de afuera, que en la lista se veía como un archivo más | Solo se aceptan archivos subidos al sistema |
| Pagar un gasto o aplicar un anticipo, reintentado tras un corte de conexión, podía quedar hecho dos veces | Cada ventana manda un código de operación: el reintento de la misma operación no se suma |
| Se podía anular uno de varios gastos de un comprobante ya pagado; y un comprobante anterior marcado «Pagado» a mano se podía anular con una llamada directa | Con pagos aplicados, primero se anula el pago. Lo marcado a mano antes de esta fase lo anula Gerencia o un Administrador |
| Un reparto con porcentajes que suman 100 y todo el importe en una sola estación se aceptaba | El importe de cada estación tiene que coincidir con su porcentaje (se tolera el redondeo) |
| Corregirle un dato a una venta especial ya facturada la devolvía a «Pendientes de facturar» | Queda como facturada |
| «Hipotecario SA», «Mercado Pago» o un nombre con «préstamo» no se tomaban por banco al cargar un plan | Se rechazan con el mensaje que deriva a GSala. La regla sigue siendo por nombre: ver «Límites conocidos» |

Quedaron anotadas, sin cambios, cosas que son decisión ya tomada o que eran así antes de esta fase: los totales B
salen en el resumen para GSala en un total aparte, sin personas ni conceptos (decisión de la dueña: quién los ve allá
depende de GSala); las cuotas de un plan las marca como pagadas la pantalla, no el servidor; una cuenta corriente
anterior a esta fase todavía se puede corregir desde la pantalla; un cambio de perfil o una baja tardan hasta una hora
en cortar una sesión que ya estaba abierta; el Administrador escribe directo en la base, para restaurar un respaldo; y
quien subió un adjunto lo puede borrar.

### Fuera de esta fase

- **Emitir** facturas electrónicas: el sistema registra lo ya emitido.
- **Conciliación con bancos, cheques y deuda bancaria**: están en GSala Finanzas.
- **Precios pactados por cliente**: siguen sin hacerse (opcionales).

### Límites conocidos

- La última cuota de un plan no absorbe el redondeo (igual que antes).
- La planilla de planes fiscales y los planes cargados en el sistema pueden nombrar el mismo plan: conviene tener cada
  plan en un solo lugar.
- Una cuenta vieja que repetía una factura vuelve a figurar como pendiente si esa factura se anula.
- Dos fichas con la misma razón social no se adivinan: lo anterior sin vincular con ese nombre queda aparte, para
  resolver en Proveedores › Sin vincular.
- El control de orden, recepción y comprobante avisa y marca; no bloquea.
- La regla que rechaza a un banco como acreedor de un plan mira el nombre: un banco dado de alta como proveedor con un
  nombre que no lo delata («Galicia SA», «Macro») pasaría. Las deudas con bancos van en GSala.
- Un comprobante cargado sin proveedor (solo en Haberes e Impuestos y tasas) conviene cargarlo como «ya pagado»: para
  registrarle un pago después hay que vincularlo antes con la ficha que tiene su mismo CUIT.
- Un gasto pendiente que se cargó sin comprobante no figura en Compras y Pagos › Pendientes de pago: se paga desde
  Gastos › Todos los gastos, con «Pagar».
- Las ventanas de carga proponen repartir entre las cuatro estaciones cuando se elige «Grupo»; el reparto se corrige a
  mano en la misma ventana.
- «Reactivar» un gasto anulado por el servidor lo ofrece solo el Administrador y no reactiva su comprobante: lo que
  corresponde es cargar el gasto de nuevo.
- Excel y PDF de Todos los gastos bajan la lista completa, sin el filtro de fechas (igual que antes de esta fase).
- La lectura con una foto o un PDF propone datos: siempre hay que revisarlos antes de guardar.

### Cómo volver atrás

Volver a la versión anterior del código (ver [despliegue-y-recuperacion.md](despliegue-y-recuperacion.md)) restituye
los formularios de antes. Los datos anteriores no se modificaron. Lo cargado con las ventanas nuevas usa campos
agregados (`rubro`, `origen`, `clave`, `comprobante_id`, `aplicaciones`…) y tres colecciones nuevas (`recepciones`,
`cobros`, `gastos_b`): la versión anterior ignora esos campos y no muestra esas colecciones, pero no las borra. Las
reglas de la base de la versión anterior vuelven a permitir la escritura directa de egresos y facturas.

## Reingeniería · fase 4: Proveedores y Clientes

Clientes y Proveedores pasan a ser los dos maestros del sistema, cada uno con su menú, y nada se puede cargar dos
veces. El menú Comercial deja de existir.

No se borró ni se modificó ningún dato. Con los mismos datos de ejemplo, la foto de antes y la de después dan los
mismos resultados en los 124 cálculos comparados; las únicas dos diferencias son de presentación (se quitó el indicador
«Clientes registrados» del tablero que se retiró y cambió el nombre del módulo en la lista de documentos de Drive).

### Qué cambió en el menú

| Antes | Ahora |
|---|---|
| Comercial › Tablero | Se retira. El tablero comercial (los segmentos de la cartera) queda arriba de la lista de Clientes |
| Comercial › Clientes | **Clientes** (menú propio, una sola pantalla) |
| Administración › Proveedores | **Proveedores** › Proveedores |
| — | **Proveedores** › Sin vincular (nueva) |
| Comercial › Oportunidades | Se retira la pantalla (decisión de la dueña del 17/12/2026). Lo cargado se conserva |

Son diez módulos: Inicio, Finanzas, Ventas, Administración, Operativo, **Clientes**, **Proveedores**, Recursos humanos,
Documentación y Configuración. La dirección vieja `com-tablero` abre Clientes; `com-opor` y `oportunidades` abren el
Inicio con el aviso «La pantalla Oportunidades se retiró…». Las direcciones `adm-cli` y `adm-prov` se conservan.

### La ficha

| Dato | Cliente | Proveedor |
|---|---|---|
| Razón social | Obligatoria | Obligatoria |
| CUIT (11 números, con dígito verificador) | Obligatorio y único entre clientes; opcional solo si es «Consumidor final» | Obligatorio y único entre proveedores |
| Condición de IVA | Responsable inscripto · Monotributo · Exento · Consumidor final | Responsable inscripto · Monotributo · Exento |
| Estaciones | Una a cuatro | Una a cuatro |
| Rubros | — | Uno o más |
| Contacto | Obligatorio (teléfono, correo y domicilio opcionales) | Igual |
| Cuenta corriente | Sí / No; con «Sí», límite de crédito y plazo de pago obligatorios | — |
| Patentes autorizadas | Opcional | — |
| Plazo y medio de pago habitual | — | Opcionales |
| Datos para transferir (CBU de 22 números con verificador, o alias; y titular) | — | Opcionales |
| Estado | Activo · Inactivo | Activo · Inactivo |

- **Un CUIT, una ficha.** El alta y los cambios de identidad pasan por el servidor (`guardarTercero`), que comprueba el
  CUIT dentro de una operación única con un candado por maestro. Si el CUIT ya existe, la pantalla lo dice y abre la
  ficha existente. Un cliente sin CUIT con una razón social parecida a otra se guarda con una advertencia en el cuadro
  de confirmación. Un cliente que también es proveedor tiene dos fichas, una en cada maestro; cada ficha muestra el
  código de la otra cuando coincide el CUIT.
- **Estaciones.** Se guarda la lista (`estaciones`) y, para no romper nada de lo anterior, también el texto
  (`estacion`: «Shell», «Shell · YPF» o «Grupo» si son las cuatro). El selector de estación de arriba muestra las
  fichas que operan en la estación elegida: una ficha con dos estaciones aparece en las dos.
- **Fichas anteriores.** Conservan todos sus datos, incluido el texto libre de datos bancarios y de condiciones. Las
  que no tienen los datos nuevos se marcan «Ficha incompleta» y un aviso arriba de la lista dice cuántas son, con un
  botón que deja solo esas. No se completó ningún dato de forma automática: lo carga una persona.
- **Inactivo.** Una ficha inactiva deja de ofrecerse en las listas para elegir (facturas, ventas especiales, órdenes,
  pólizas); sus operaciones anteriores no cambian. Antes, la lista de proveedores de una orden de compra incluía
  también los nombres escritos en órdenes viejas: ahora ofrece solo fichas activas del maestro.

### Datos para transferir y confirmación reforzada

Los cargan y los cambian solo Administrador, Gerencia y Administración; los demás perfiles ven el campo apagado y el
servidor rechaza el cambio. Cambiar un CBU, un alias o un titular **que ya estaba cargado** abre un cuadro de
confirmación aparte, con el dato anterior y el nuevo, la advertencia «un cambio de CBU es la forma más común de desviar
un pago» y una tilde obligatoria («Lo confirmé con el proveedor por un teléfono que ya conocía»). Sin la tilde no se
puede confirmar, y el servidor tampoco acepta el cambio si no llega esa confirmación. El dato anterior se guarda en la
ficha (`cbu_historial`); en el historial de operaciones el CBU figura solo con sus últimos cuatro números.

### Cruce contra el maestro y lista de pendientes

Las órdenes de compra, los egresos y las pólizas se unen a su proveedor con el código de la ficha (`tercero_id`). El
texto que cada registro tenía escrito **no se modifica nunca**.

| Situación | Qué pasa |
|---|---|
| El CUIT escrito en el registro es el de un proveedor | Se puede vincular sin mirar: un botón vincula todos los de este tipo de una vez |
| La razón social, normalizada, es igual a la de un solo proveedor | El sistema lo propone y una persona lo acepta |
| No coincide con ninguno | Queda con su texto y la marca «Proveedor sin vincular» |

Proveedores › Sin vincular muestra los pendientes agrupados por el nombre que tienen escrito (una decisión por nombre,
no por registro) y permite descargarlos en una planilla, un registro por renglón. No se vinculó nada de forma
automática al publicar: el cruce lo dispara una persona desde esa pantalla. Un egreso puede nombrar a alguien que no es
proveedor (un banco, un organismo, el personal); ese queda sin vincular y no hace falta cargarlo.

De acá en adelante, una **orden de compra** y una **póliza** nuevas (o a las que se les cambia el nombre) exigen un
proveedor activo del maestro y guardan su código; «Agregar proveedor», debajo del campo, abre el alta y vuelve al
formulario con el proveedor ya elegido. En Facturación, «Agregar cliente» y «Agregar proveedor» hacen lo mismo y
reemplazan el alta rápida anterior, que creaba la ficha sin pasar por el control de CUIT. Los **egresos** siguen con el
beneficiario en texto libre. La ficha del proveedor muestra ahora también sus pólizas.

La carga desde Excel nunca crea una segunda ficha con un CUIT que ya existe: completa la que está.

### Ventas especiales a cuenta

Al cargar una venta especial «A cuenta», el cuadro de confirmación advierte —sin impedir guardar— si lo que el cliente
ya debe más esa venta supera su límite de crédito (con los tres números: saldo, venta y límite) y si la patente no está
entre las autorizadas de la ficha. Las sugerencias de patente empiezan por las autorizadas del cliente. El aviso de
crédito aparece solo a quien lee pagos y cobros. No cambia ningún importe ni ninguna fórmula.

### Oportunidades

La colección `oportunidades` queda guardada sin pantalla (congelada), igual que las de la fase 2: el navegador no la
pide, la leen los perfiles generales pidiéndola al servidor, la escribe solo el Administrador y entra en el respaldo
diario, en la foto de datos y en «Exportar / Importar datos». Se quitó el gráfico del embudo y la sección de
oportunidades de la ficha del cliente.

### Permisos

Detalle en [permisos.md](permisos.md). En resumen: el área «Comercial» pasa a llamarse «Tienda y planillas de ventas»;
la ficha de Clientes y Proveedores se da de alta por el servidor (las reglas rechazan el alta directa y el cambio
directo de razón social, CUIT, condición de IVA y datos bancarios, salvo al Administrador para restaurar un respaldo);
los datos para transferir son de tres perfiles. Ningún perfil ganó acceso a datos que antes no veía.

### Revisión independiente antes de publicar

Una revisión de solo lectura, hecha por separado antes de publicar, buscó cómo saltearse las reglas de esta fase con
un usuario que no es Administrador. No encontró forma de dar de alta una ficha sin pasar por el servidor, de repetir un
CUIT, de cambiar un CBU escribiendo directo en la base ni de leer Oportunidades; y las reglas de la base no quedaron
más flojas que antes en ningún punto. Sí encontró cuatro cosas, que se corrigieron antes de publicar y quedaron con
prueba:

| Hallazgo | Qué se hizo |
|---|---|
| Un perfil que no carga datos para transferir (Finanzas, Tesorería, Comercial) podía cambiarle la razón social y el CUIT a un proveedor que ya tenía CBU: el CBU quedaba a nombre de otro proveedor sin pasar por la confirmación | En una ficha de proveedor con datos para transferir, la razón social y el CUIT los cambian solo Administración, Gerencia o un Administrador; a los demás el servidor los rechaza y el formulario les muestra esos dos campos fijos |
| En el historial, la línea del cambio de CBU iba al final del detalle, que se corta a 900 letras: un cambio con textos largos la podía dejar afuera | El cambio de los datos para transferir y el motivo van primero |
| Al descartar una ficha recién cargada, el historial guardaba una copia del registro con el CBU completo | Esa copia lleva solo los últimos cuatro números y no incluye los datos anteriores para transferir |
| Al editar una orden de compra o una póliza ya vinculada, aunque no se tocara el proveedor, el texto original se reemplazaba por el nombre del maestro | Si el proveedor no se cambia, el texto, el CUIT y el vínculo quedan tal como estaban |

Quedaron anotadas, sin cambios, cosas que ya eran así antes de esta fase o que son decisión de criterio: volver a
poner «Activo» un proveedor dado de baja lo puede hacer cualquier perfil que carga fichas; el límite de crédito, el
plazo, las patentes y las estaciones de una ficha no son campos protegidos (se guardan por el servidor desde el
formulario, pero la base no impide cambiarlos a quien carga fichas); una ficha que solo tenía el texto viejo de «datos
bancarios» recibe su primer CBU sin la casilla de confirmación, porque no había un CBU anterior que cambiar; y la ficha
guarda los últimos veinte datos anteriores para transferir.

### Fuera de esta fase

- **Precios pactados por cliente**: el documento de reingeniería los da como opcionales; no se hicieron.
- **Cuenta corriente calculada, cobros y Facturación nueva**: son la fase 5.
- **Pagos a proveedores**: siguen unidos a su orden de compra; no llevan código de proveedor propio.

### Límites conocidos

- La coincidencia por razón social compara el nombre sin mayúsculas, acentos, puntuación ni la forma societaria final
  (SA, SRL…). Dos proveedores distintos con el mismo nombre no se proponen: quedan «sin vincular» para resolver a mano.
- El control de crédito mira el saldo que el navegador tiene cargado en ese momento: es un aviso, no un bloqueo.
- Un consumidor final sin CUIT no tiene control de unicidad estricto: solo el aviso por nombre parecido.

### Cómo volver atrás

Volver a la versión anterior del código (ver [despliegue-y-recuperacion.md](despliegue-y-recuperacion.md)) restituye el
menú Comercial y la pantalla Oportunidades con sus datos intactos. Los datos nuevos de las fichas (`estaciones`,
`rubros`, `condicion_iva`, `cta_cte`, `cbu`…) y los códigos `tercero_id` son campos agregados: la versión anterior los
ignora y no hay que deshacer nada en la base.

## Reingeniería · fase 3: Ventas

Todo lo que es vender queda en un solo menú, **Ventas**, que reemplaza a Caja, y cada turno se cierra contra lo
cobrado. Un turno se carga en un solo formulario y desde un solo lugar.

No se borró ningún dato ni se cambió el importe de ningún turno ya cargado. Con los mismos datos de ejemplo, la foto
de antes y la de después dan las mismas ventas al centavo, por grupo y por estación (ver [pruebas.md](pruebas.md)).

### Qué cambió en el menú

| Antes | Ahora |
|---|---|
| Caja › Ventas por turno | Ventas › Ventas por turno (carga y cierre) |
| — | Ventas › Ventas especiales (nueva) |
| Operativo › Tablero, Operación del período y Volúmenes; Comercial › Ventas | Ventas › Resumen de ventas (una sola pantalla) |
| Comercial › Precios | Ventas › Precios (precio de cartel con fecha de vigencia) |
| Comercial › Tienda | Ventas › Tienda |
| Caja › Movimientos de caja | Ventas › Caja histórica (solo consulta) |

Siguen siendo nueve módulos: Inicio, Finanzas, **Ventas**, Administración, Operativo, Comercial, Recursos humanos,
Documentación y Configuración. Operativo queda con Órdenes de trabajo y Flota; Comercial, con Tablero, Clientes y
Oportunidades. Las direcciones viejas (`ope-per`, `ope-res`, `ope-dia`, `ope-tablero`, `com-ventas`, `com-calc`)
abren Resumen de ventas. La carga de turnos que también estaba en Operativo › Operación del período dejó de existir
como segunda puerta: se carga solo en Ventas › Ventas por turno.

### Cierre de turno

Cada turno cargado se cierra: quien lo cierra indica el responsable (un legajo activo), lo cobrado en efectivo, con
tarjetas y con QR (los tres son obligatorios; se escribe 0 si no hubo), otros cobros con su detalle y el efectivo que
salió de la estación con su destino (retiro de la empresa, depósito en banco, traslado a otra estación u otro). La
cuenta corriente no se escribe: sale sola de las ventas especiales «A cuenta» de ese turno.

| Cuenta | Fórmula |
|---|---|
| Vendido del turno | filas del turno (cantidad × precio) − descuentos de las ventas especiales por surtidor + ventas especiales por cantidad y con envío (con su flete) |
| Cobrado | efectivo + tarjetas + QR + otros + cuenta corriente |
| Diferencia | vendido − cobrado (positivo = faltante, negativo = sobrante) |

- **Tolerancia: $ 10.000** (decisión del dueño, 17/12/2026). El Administrador la puede cambiar en Ventas › Ventas por
  turno › Configurar. Si la diferencia la supera, el turno no se cierra sin elegir el tipo de motivo y escribir la
  explicación, y queda «Con diferencia».
- **Estados:** Borrador (cargado, sin cerrar) · Cerrado · Con diferencia · Revisado. «Revisado» lo marcan solo
  Gerencia y el Administrador.
- **Un turno cerrado no se modifica.** Ni desde la pantalla ni escribiendo directo en la base: las reglas rechazan
  agregar, cambiar o quitar sus filas. Para corregir hay que reabrirlo con motivo; pasados 7 días lo reabren solo
  Gerencia y el Administrador. Cada cierre, reapertura y revisión queda en el historial del turno con quién y cuándo.
- **Continuidad:** un turno no se cierra si el anterior de esa estación, de los que ya se exigen, sigue sin cerrar.
- **Desde cuándo se exige cerrar:** desde la fecha que el Administrador ponga en Configurar o, si no hay ninguna, desde
  el primer turno que se cierre en cada estación. Los turnos anteriores quedan como estaban y nadie los reclama.
- **Controles al cerrar:** aritmético (las cuentas las hace el servidor, no la pantalla), de precio (un precio distinto
  del de cartel pide motivo y queda marcado), de continuidad y de cobro (los medios obligatorios y la diferencia).

El cierre, la reapertura y la revisión los hace el servidor (`cerrarTurno`, `reabrirTurno`, `revisarTurno`); las
reglas del cálculo están en `functions/lib/cierre.js` y la pantalla usa ese mismo archivo, así que no hay dos cuentas.

### Ventas especiales

Ventas a un precio distinto del de cartel, con tres canales (decisión del dueño):

| Canal | Qué es | Cómo entra en las cuentas |
|---|---|---|
| Por surtidor | Litros que pasaron por el surtidor de un turno, a un cliente con precio acordado | No suma litros (ya están en el turno): resta el descuento, (precio del turno − precio acordado) × cantidad. No puede superar los litros del producto en ese turno |
| Por cantidad | Venta por volumen que no pasa por el surtidor | Suma aparte cantidad e importe |
| Con envío | Igual que por cantidad, con entrega; pide dirección y admite flete | Suma aparte cantidad, importe y flete (el flete en su propio renglón) |

El cobro es «Contado» o «A cuenta». «A cuenta» exige cliente y genera el cargo en su cuenta corriente
(`CTA-<código de la venta>`). Una venta especial no se borra: se anula con motivo, queda a la vista como «Anulada» y
su cargo queda «Anulado». Cargar o anular una venta especial sobre un turno ya cerrado lo reabre (cambia su total) y
lo deja anotado en el historial del turno. Todo lo escribe el servidor (`guardarVentaEspecial`,
`anularVentaEspecial`).

Quedan para las fases 4 y 5, y por eso hoy no se controlan: el límite de crédito del cliente y la factura de la venta
(el registro guarda la marca «pendiente de facturar»).

### Resumen de ventas

Una sola pantalla para lo vendido, por estación, producto y día, con el detalle renglón por renglón. Su total es, al
centavo, la suma de los turnos: mismas filas, mismos descuentos, mismas ventas aparte. No muestra costos ni márgenes
(regla de la fase 2: el ERP no calcula resultados). Reemplaza a los cuatro lugares que mostraban ventas, que usaban la
misma fuente pero cada uno con su propio cuadro.

### Caja histórica

Movimientos de caja deja de cargarse: el efectivo se rinde en el cierre de cada turno (cobrado en efectivo y efectivo
que salió, con su destino). Los movimientos ya cargados quedan en Ventas › Caja histórica, de solo consulta, con su
saldo calculado como siempre. Desde la pantalla no se agregan, modifican ni anulan.

### Cambios de fórmulas y de criterio

| Qué | Antes | Ahora |
|---|---|---|
| Precio con el que arranca cada fila de la carga | El más reciente entre el último turno cargado y el historial de precios | El de cartel vigente (Ventas › Precios, por estación, producto y fecha de vigencia). Solo si no hay precio de cartel, el del último turno |
| Precio distinto del sugerido | Se aceptaba sin más | Pide motivo; la fila guarda el precio de cartel que regía, la marca «precio modificado» y el motivo |
| Total de un turno | Suma de sus filas | Suma de sus filas − descuentos de ventas especiales por surtidor + ventas especiales aparte. Sin ventas especiales da lo mismo que antes |
| Aviso de turnos pendientes (Inicio, menú, campana) | Turnos sin cargar | Turnos sin cargar más turnos cargados sin cerrar (de los que se exigen); el Inicio nombra también los que tienen diferencia sin revisar |
| Resumen para GSala Finanzas | Ventas por turno, tienda y planilla | Se agrega la fuente `especiales` ([resumen-gsala.md](resumen-gsala.md)): turnos + especiales = Resumen de ventas |

El importe de una fila (cantidad × precio, redondeado a centavos) no cambió. Ningún turno ya cargado cambia de total.

### Permisos

- Área nueva **«Precios de cartel»**. La carga Comercial (y Gerencia y el Administrador). La leen, además, quienes ya
  leían Comercial y **Tesorería**, que la necesita para cargar los turnos: es el único acceso de lectura que se agrega.
- **Colecciones protegidas:** los cierres de turno, las ventas especiales y la caja histórica se leen por área, pero
  ningún perfil las escribe desde la pantalla ni directo en la base. Las escribe el servidor, que hace las cuentas y
  valida. El Administrador conserva la escritura únicamente para restaurar un respaldo.
- Tesorería deja de cargar movimientos de caja (ya no se cargan). Sigue cargando turnos, y ahora los cierra.
- Cierran y reabren turnos y cargan ventas especiales los perfiles que cargan ventas (Tesorería, Operaciones, Gerencia
  y Administrador). Revisar una diferencia y reabrir un turno de más de 7 días: solo Gerencia y Administrador.

Detalle en [permisos.md](permisos.md). Las reglas de la base se regeneraron desde la tabla.

### Defecto encontrado al hacer este cambio

La insignia con la cantidad de turnos pendientes no aparecía en el botón del menú: buscaba el módulo por el comienzo
del nombre interno de la sección («caja») y el menú ya se llama Ventas. Ahora pregunta a qué módulo pertenece la
sección. Lo detectó la prueba integral antes de publicar.

### Revisión independiente antes de publicar

Antes de publicar, otra revisión (solo lectura, sin participar del desarrollo) buscó cómo saltearse el cierre. No encontró
ningún salto directo de permisos; sí estas vías indirectas, que se cerraron y quedaron con prueba:

| Qué encontró | Qué se hizo |
|---|---|
| El cargo en cuenta corriente de una venta especial «A cuenta» se podía anular, descartar o cambiar de importe desde Cuentas corrientes, y el cierre del turno quedaba con una cuenta corriente que ya no existía | Las reglas de la base traban ese cargo: se le registra el cobro, pero no se anula, reactiva ni descarta, ni se le cambia importe, cliente, estación o fecha. Eso se hace anulando la venta especial. La pantalla avisa lo mismo |
| Una fila de ventas escrita de otra manera («Shell » con espacio, el turno en minúsculas, una lista de estaciones, sin turno) no la veía el candado del turno cerrado, pero los resúmenes sí la sumaban | Las reglas solo aceptan una fila con su forma exacta: fecha, una de las cuatro estaciones, uno de los tres turnos, un producto de la lista y cifras que no sean negativas |
| Una carga anterior a los turnos (sin turno) se podía mover a un día con turnos cerrados | Queda de consulta: se le corrige una cifra o se anula, pero no cambia de día, de estación ni de producto. Pasarla a un turno exige la forma completa y que ese turno esté abierto |
| Un nombre de producto preparado a propósito podía alterar las cuentas del servidor | El servidor y las reglas solo aceptan los productos de la lista; la lista del servidor se compara con la de la pantalla en cada prueba |
| El producto de una venta especial era texto libre y llegaba como rubro al resumen para GSala | Tiene que ser un producto de la lista |
| El descuento de una venta por surtidor tomaba un solo precio aunque el turno tuviera el mismo producto cargado a dos precios | Con precios mezclados usa el precio promedio del turno (importe ÷ litros). Con un solo precio da lo mismo que antes |
| Cifras como texto vacío, negativas o desmedidas; fecha de entrega anterior a la venta; cliente con un identificador inválido | El servidor las rechaza antes de leer nada |
| La tarjeta «Descuento otorgado» mostraba el valor guardado y no el recalculado | Se recalcula igual que el resto del Resumen |
| Entre que la persona confirma y se guardan las filas, otra podía cerrar el turno | Se vuelve a mirar el cierre después de confirmar; si ya está cerrado, no guarda |

**Tope de la base.** Cada operación admite hasta 1.000 comprobaciones de reglas; si se pasa, la base la rechaza aunque
esté bien cargada. La primera versión de la regla de ventas por turno lo superaba al corregir una fila: lo detectó la
prueba de reglas, antes de publicar. Se resolvió dándole a las ventas por turno una comprobación propia y corta, y
escribiendo las listas de perfiles, áreas y colecciones en una forma que el motor cuenta como una sola comprobación
(`tools/permisos-reglas.mjs`). Medido con el emulador, las operaciones más pesadas (alta y anulación de una factura
y alta de un egreso repartidos entre las cuatro estaciones) quedaron con el mismo margen que la versión publicada, y
las de ventas por turno con más. La prueba de reglas ahora vigila también cuatro operaciones de ventas por turno y el
cobro de una cuenta corriente repartida.

Al rehacer el manual, la revisión de las pantallas encontró estos detalles, también corregidos antes de publicar:

| Qué se veía | Cómo quedó |
|---|---|
| En Resumen de ventas, los indicadores de arriba sumaban solo los surtidores y las tablas incluían las ventas especiales | Los indicadores (ventas del período, litros, GNC y lubricantes) salen de la misma cuenta que las tablas. Del tablero de indicadores general se quitaron los seis que repetían estos datos |
| En Ventas por turno, la grilla del día mostraba solo los surtidores y la lista de abajo, el vendido completo | La grilla muestra el mismo vendido que la lista y que el cierre, y avisa «Incluye 1 venta especial» |
| Fechas con formato técnico («2026-12-17 11:46») en el cierre y en la columna «Cargó» | dd/mm/aaaa hh:mm |
| El responsable aparecía como «Ortiz, Valeria» o «Valeria Ortiz» según cómo se había elegido | Siempre «Nombre Apellido» |
| La patente se listaba sin espacios | Se muestra «AA 123 BB» |
| El nombre del combustible se cortaba en la ventana de venta especial | El campo es más ancho |
| En «Qué puede cada perfil», Caja histórica decía «Carga» para Administrador y Gerencia | Dice «Ve»: no la carga nadie |

### Después de publicar: Comercial no ve los cierres de turno

Decisión de la dueña del 17/12/2026, al revisar la fase publicada.

- Los cierres de turno pasan a un área propia, **«Cierres de turno»**. La leen los perfiles generales, Tesorería y
  Operaciones. **Comercial deja de leerla:** el servidor ya no le entrega responsable, cobros por medio, efectivo que
  salió, diferencia ni motivo de ningún turno.
- Comercial deja de ver la pantalla **Ventas › Ventas por turno** (pide ventas y cierres). Sigue viendo Ventas
  especiales y Resumen de ventas, y cargando Precios y Tienda. En el Resumen, la columna «Con diferencia» le sale con
  una raya y las celdas de cada turno no llevan la marca de diferencia.
- Nadie más cambia: quien carga las ventas por turno sigue cerrando los turnos, y en la tabla de permisos figura con
  «Carga» en la columna nueva.
- No cambia ninguna cuenta ni ningún dato guardado. Las reglas de la base se regeneraron desde la tabla.

### Límites conocidos

- Guardar un turno escribe sus filas una por una. Si se corta la conexión a la mitad, puede quedar a medio guardar:
  la pantalla lo muestra al volver a abrir el turno y se guarda de nuevo. Cerrar el turno sí es una sola operación.
- Las cargas anteriores a los turnos no se pueden mover de día ni de estación desde la pantalla (ver la tabla anterior).
  Para corregir una así, se anula y se carga por turno.
- La aceptación «un encargado real cargó y cerró un turno en menos de tres minutos» solo se puede medir en la
  estación, con una persona; no se probó con datos reales.
- El control de precio compara contra el precio de cartel cargado en Ventas › Precios. Si una estación no tiene
  precios de cartel cargados, no hay contra qué comparar y la fila arranca con el precio del último turno.
- El responsable del cierre se elige entre los legajos activos de la estación (o del Grupo). Mientras una estación no
  tenga legajos cargados en Recursos humanos, el cierre acepta el nombre escrito a mano.
- La cuenta corriente del cierre sale de las ventas especiales «A cuenta». Otras ventas a cuenta corriente que no se
  carguen como venta especial van en «Otros cobros», con su detalle.
- GSala Finanzas tiene que sumar la fuente `especiales` para que sus ventas coincidan con el Resumen de ventas. Hasta
  que lo haga, ve las ventas por turno sin los descuentos ni las ventas aparte. Hoy no hay ninguna venta especial
  cargada, así que la diferencia es cero.

### Cómo volver atrás

Es un cambio de programa y de reglas, no de datos existentes: se vuelve a la versión anterior como indica
[despliegue-y-recuperacion.md](despliegue-y-recuperacion.md). Los turnos, sus filas y la caja histórica quedan como
estaban. Los cierres y las ventas especiales cargados con la versión nueva quedan guardados pero la versión anterior
no los muestra, y los cargos en cuenta corriente de las ventas «A cuenta» siguen a la vista como cargos comunes.

## Reingeniería · fase 2: retiros

El ERP deja de hacer dos cosas que pasan a GSala Finanzas —llevar los bancos y la deuda, y calcular resultados— y deja
de llevar Proyectos. Regla nueva: **el ERP no calcula resultados**. Puede mostrar ventas y gastos, cada uno con su total;
no muestra la diferencia entre ambos, ni márgenes, ni EBITDA.

No se borró ningún dato. La cuenta de registros por colección, la suma de egresos por estación y rubro y las filas de
cada planilla se tomaron antes y después con los mismos datos de ejemplo: dan igual (la única diferencia es el renglón
del historial que anota el ingreso de la segunda medición).

### Qué se retiró de la pantalla

| Qué | Dónde estaba | Qué pasa ahora |
|---|---|---|
| Tesorería: tablero, bancos, préstamos, acuerdos, valores negociados, cheques, calendario financiero, flujo y posición | Menú Tesorería | Se lleva en GSala Finanzas. El menú ya no existe |
| Saldos bancarios, Extractos y conciliación | Menú Caja | Se llevan en GSala Finanzas. En Caja quedan Ventas por turno y Movimientos de caja |
| Traspaso desde GSala | Configuración | Retirado: el ERP ya no copia datos de GSala. Queda la comparación (solo lectura), que hace falta hasta completar la migración |
| Estado de resultados, balance, comparativo por estación, indicadores | Finanzas › Tablero, Resultados y Balance; Estaciones; Inicio; Operativo; Comercial › Precios; Recursos humanos › Costo laboral | Se ve en GSala Finanzas. Finanzas queda con Egresos, Planes de pago y Cuentas corrientes |
| Metodología y supuestos | Documentación | Retirada: describía el modelo de resultados |
| Proyectos: tablero, lista, retorno de la inversión | Menú Proyectos y Reportes | Ya no forma parte del ERP |

El menú queda con **nueve módulos**: Inicio, Finanzas, Caja, Administración, Operativo, Comercial, Recursos humanos,
Documentación y Configuración.

### Inicio nuevo

Cuatro tarjetas —ventas del día, turnos pendientes, gastos del mes y vencimientos de los próximos siete días— y un
gráfico de cobros y pagos pendientes de los próximos catorce días, con lo que hay para cobrar y lo que hay para pagar
cada día, **sin la diferencia entre ambos**. Cada tarjeta se muestra solo a quien lee esos datos. No hay indicadores de
resultados, de deuda ni de saldos bancarios para ningún perfil.

### Direcciones viejas

Las 33 direcciones retiradas (enlaces guardados, favoritos, accesos del buscador) abren Inicio con un aviso de una línea.
Ninguna termina en una pantalla en blanco.

| Dirección vieja | Aviso |
|---|---|
| Tesorería, bancos, préstamos, acuerdos, valores, cheques, calendario, flujo, posición, saldos bancarios, extractos, conciliación (17) | «Tesorería ahora está en GSala Finanzas.» con el enlace para abrirla |
| Tablero de finanzas, resultados, balance, comparativo e indicadores por estación, metodología (9) | «El estado de resultados ahora está en GSala Finanzas.» con el enlace |
| Proyectos, lista, retorno de la inversión, reportes (7) | «Proyectos ya no forma parte del ERP.» |

El buscador no devuelve menús retirados y «Nueva operación» ya no ofrece Cheque.

### Qué se muestra distinto en las pantallas que quedan

| Pantalla | Antes | Ahora |
|---|---|---|
| Operativo › Volúmenes y día puntual | Ventas, EBITDA, margen y resultado por estación | Solo ventas: importes y cantidades |
| Comercial › Precios | Precio, costo, ganancia y margen por litro | «Precios de venta por litro»: solo el precio |
| Recursos humanos › Costo laboral | Costo laboral y su porcentaje sobre las ventas netas | Costo laboral en pesos, con las mismas cifras de 2026. No se muestra como porcentaje de las ventas ni contra ningún margen. El costo laboral de Shell de 2025 ya no figura: no era un dato cargado sino una estimación (ventas por la proporción del balance) |
| Finanzas › Egresos | Nota que distinguía los conceptos «que no son gasto del estado de resultados» | Sin esa nota: el ERP no arma el estado de resultados |
| Avisos y campana | Vencimientos de cuotas de préstamos, cheques por pagar, calificación bancaria usada, rentabilidad | Sin esos avisos. Quedan los de cuentas por cobrar y por pagar, vencimientos, planes de pago, flota, turnos sin cargar y cumpleaños |
| Indicadores de los tableros por área | Incluían deuda bancaria, saldos de bancos, cheques y cuotas vencidas de planes | Solo los de Administración, Comercial, Operativo, Recursos humanos y Flota |
| Configuración › Qué puede cada perfil | Áreas «Resultados y balance» y «Proyectos» | Sin esas dos áreas ([permisos.md](permisos.md)) |
| Configuración › Planillas vinculadas | Planes de pago, Situación (bancos) y Cheques emitidos | Solo Planes de pago. Lo ya importado de las otras dos queda guardado, sin actualizarse |
| Formulario de egresos | Campo «Proyecto (código, opcional)» | Sin el campo. Un egreso que ya lo tenía lo conserva guardado al modificarlo, aunque no se muestre |

### Cambio de criterio: pagar o cobrar con cheque

Antes, pagar una factura con cheque creaba un registro de cheque y el flujo de fondos contaba el cheque en su fecha de
pago. El ERP ya no lleva cheques: ahora el pago genera **un solo egreso «Pagado» con medio «Cheque»**, en la fecha del
pago, y el banco, el número y la fecha del cheque quedan anotados en la factura. Al cobrar con cheque, los datos del cheque también quedan anotados en la factura. El seguimiento del
cheque (entregado, debitado, rechazado) se hace en GSala Finanzas. Los cheques ya cargados quedan guardados.

### Cálculos

No cambió ninguna fórmula de las que siguen en uso. La foto de resultados antes y después (192 cálculos antes, 124
después, con los mismos datos de ejemplo) da:

- **22 cálculos retirados**: agenda financiera, indicadores del balance, cheques (resumen, por mes, por banco, por día,
  por semana, lista), conciliación, deuda (por banco, resumen, situación), flujo, gastos bancarios de extractos,
  resultados (por empresa, por rango, mensual), posición, proyectos, retorno de la inversión y sus flujos.
- **5 cálculos nuevos**, que entregan lo que antes salía del estado de resultados pero sin el resultado: ventas de Shell
  por mes y por rango, ventas por unidad por mes y por rango, y costo laboral por rango. El costo laboral usa el mismo
  criterio que tenía el cuadro: de cada unidad, solo los meses con ventas cargadas.
- **4 cálculos que cambian por lo que dejan de mirar**: alertas (de 29 a 21 con los datos de ejemplo), notificaciones
  (de 41 a 30), indicadores por área (de 38 a 21) y el índice de Drive (las carpetas bancarias figuran como «GSala
  Finanzas»).
- **El resto da igual**, cifra por cifra.

### Datos guardados sin pantalla (congelados)

Diez colecciones dejan de tener pantalla y quedan guardadas: las nueve bancarias (`prestamos`, `lineas_credito`,
`bancos`, `cuentas_banco`, `extractos`, `extracto_mov`, `conciliacion`, `cheques`, `cheques_estado`) y `proyectos`.

- El navegador no las pide para ningún perfil: no entran en totales, avisos ni indicadores.
- En el servidor las leen solo los perfiles generales y las escribe solo el Administrador. Ningún perfil por área las lee.
- Entran en el respaldo diario, en la foto de datos y en «Exportar / Importar datos»; la prueba de restauración las
  recupera.
- El historial de operaciones sigue mostrando legibles los movimientos viejos de esas colecciones.

**Las nueve colecciones bancarias todavía no se borraron.** Por decisión del dueño se borran del ERP, pero recién al
final de este orden: comparar cada una contra GSala, cargar en GSala lo que falte (desde GSala), verificar, guardar un
respaldo probado fuera del sistema y contar con la conformidad escrita del dueño sobre la comparación final. `proyectos`
queda congelada.

### Planilla de entrega de Proyectos

Configuración › Usuarios y sistema › Respaldos y registro de seguridad › «Planilla de entrega de Proyectos» (solo
Administrador). Baja un CSV con todos los proyectos cargados y sus campos, los egresos vinculados y la lista de
adjuntos. Solo lee. Como tiene datos de la empresa, no se guarda en el repositorio.

### Planillas viejas que siguen guardadas

Además de las diez colecciones, en la base quedan seis planillas importadas en etapas anteriores que ninguna pantalla
usa ya: cheques emitidos, deudas bancarias, líneas bancarias, balance 2025, inversión por rubro y supuestos de la
propuesta. No se borraron. Solo las pueden leer los perfiles generales (no figuran en la tabla de planillas por área),
pero su navegador todavía las descarga con el resto de las planillas, aunque no las muestre. Pendiente: dejar de
pedirlas y decidir su borrado junto con el de las colecciones bancarias, con el mismo respaldo y la misma conformidad.

### Resumen para GSala Finanzas

Servicio de solo lectura para que GSala arme el estado de resultados: totales de ventas, gastos, compras y planes de
pago por estación, rubro y mes; sin detalle ni nombres. Está **apagado** hasta que un Administrador genera una clave en
Configuración. El contrato completo está en [resumen-gsala.md](resumen-gsala.md).

Antes de publicar, una revisión de seguridad independiente del servidor y de las reglas no encontró nada grave: ningún
perfil gana acceso respecto de la versión anterior y ni la clave ni su huella se pueden leer desde la página. De sus
observaciones se aplicaron dos: el estado de la clave ya no deja ningún dato a la vista en la base (se consulta solo
con la función del Administrador) y varios pedidos simultáneos comparten una sola lectura de la base. El resto quedó
anotado como límites conocidos en el mismo documento.

### Permisos

Se quitaron las áreas «Resultados y balance» y «Proyectos» y se acortaron tres nombres. Ningún perfil ganó acceso a
nada. Las reglas de la base se regeneraron desde la tabla ([permisos.md](permisos.md)). Queda para decidir cómo se
redefinen los perfiles Finanzas y Tesorería ahora que bancos y deuda están en GSala.

### Código retirado

`src/erp/teso.js`, `src/erp/erp4.js`, `src/erp/prestamos.js`, `src/shell/cheques.js` y su prueba
(`functions/test/prestamos.test.js`); los lectores de las planillas «Situación» y «Cheques emitidos» dejan de usarse;
de `migrarGsala` queda solo el modo de comparación. Nuevo: `functions/lib/resumen.js` y su prueba. El documento
[deuda-bancaria.md](deuda-bancaria.md) queda como referencia histórica.

### Dos arreglos después de publicar

La revisión de las capturas del manual encontró dos detalles en la versión ya publicada, corregidos enseguida: el aviso
de una dirección retirada quedaba al pie del Inicio y ahora va arriba de todo, y la nota del formulario de planes de
pago dejó de nombrar «Deudas y financiamiento» (ahora dice que los préstamos bancarios se llevan en GSala Finanzas).
Ninguno toca datos ni cálculos.

### Cómo volver atrás

Es un cambio de programa, no de datos: se vuelve a la versión anterior como indica
[despliegue-y-recuperacion.md](despliegue-y-recuperacion.md) y todas las pantallas retiradas reaparecen con sus datos,
porque no se borró nada. Los pagos con cheque hechos con la versión nueva quedan como egreso pagado y no tienen
registro de cheque: si se vuelve atrás, esos cheques no figuran en la lista de cheques.

## Reingeniería · fases 0 y 1: preparación y cimientos

Primeras dos fases del plan de reingeniería. No cambian ninguna fórmula ni ningún importe cargado: preparan el terreno
(poder medir que nada se pierde) y unifican cuatro cosas que cada pantalla resolvía a su manera: de qué estación es un
registro, cómo se elige qué estaciones mirar, cómo se confirma una carga y cómo se quita un registro.

### Fase 0 · Preparación

| Qué | Cómo quedó |
|---|---|
| Foto de datos | Configuración › Seguridad › «Foto de datos» (solo Administrador). Cuenta los registros y suma los importes de cada colección, por estación y por mes, y la guarda en la base, en una colección aparte que solo escribe el servidor (fuera del repositorio). Dos fotos se comparan entre sí y la pantalla dice si son idénticas o lista las celdas que cambiaron. Leer no modifica nada |
| Respaldo verificado | Al terminar, cada respaldo (diario o manual) se vuelve a leer y se compara con la base: cantidad de registros por colección y una huella del contenido. El estado del último respaldo dice «verificado» o qué no coincidió |
| Restauración probada | La prueba integral borra colecciones enteras, restaura el respaldo con «Importar datos» y compara cantidades, estados e indicadores contra los de antes de la pérdida |
| Comparación con GSala Finanzas | Configuración › Seguridad › «Comparación con GSala Finanzas». Lee GSala (solo lectura) y arma la planilla de diferencias registro por registro: lo que está igual, lo que difiere (y en qué dato), lo que está solo en un lado. Se descarga en CSV. No escribe en ninguno de los dos sistemas |

### Fase 1 · Cimientos

**Estaciones.** `functions/lib/estaciones.js` es el maestro único: Shell, YPF, Tolosa y Olmos, cada una con su sociedad,
y la tabla de equivalencias con todas las formas en que venían escritas («Shell (DSB)», «Alvemem (Tolosa)», etc.).
Pantalla, servidor y reglas de la base leen de ahí.

**Selector de estación.** La barra de arriba tiene Grupo · Shell · YPF · Alvemem, con el logo de cada marca (decisión
del dueño del 17/12/2026 sobre el documento de reingeniería). «Grupo» es todo junto. Alvemem muestra siempre juntas a
Tolosa y Olmos: en la barra no se mira una sola, aunque cada dato se sigue cargando a Tolosa o a Olmos. Se pueden marcar
varias a la vez; la selección se guarda por usuario (en ese navegador) y se mantiene al cambiar de menú. Un registro viejo, cargado
a una sola estación, se ve igual que antes al filtrar por esa estación. Los tableros que vienen de las planillas de
Drive no saben combinar estaciones sueltas: con una combinación que no existe en la planilla muestran el total del grupo
y un aviso lo dice.

**Reparto entre estaciones (imputación).** En egresos, facturas, órdenes de compra, cuentas, contratos y vencimientos el
campo «Estación» ofrece cuatro atajos: una estación, partes iguales, por litros del mes anterior y manual. El reparto
tiene que sumar 100 % y el importe del registro: si no, no se guarda ni por la pantalla ni escribiendo directo contra la
base (lo rechazan las reglas, también a un Administrador). Un registro de una sola estación se guarda igual que siempre;
el de varias agrega el detalle `imputacion` (porcentaje e importe de cada estación). El egreso y el cheque que nacen al
pagar una factura repartida heredan el mismo reparto. «Grupo» ya no se puede elegir en cargas nuevas de esas pantallas;
los registros viejos cargados a «Grupo» quedan como están y se listan en Configuración › Anulados y pendientes ›
«Registros a repartir», con descarga en CSV, para decidir cómo repartirlos.

*No es un cambio de fórmula:* ningún total cambia. Para que un importe nunca se cuente dos veces, un registro
repartido entra en las listas y en los totales **una sola vez**: cuando están elegidas todas sus estaciones (o «Grupo»),
igual que ya pasaba con lo cargado a Alvemem, que se ve con el botón Alvemem marcado. Con una sola de sus estaciones
elegida no entra, y un aviso debajo de la barra dice cuántos registros repartidos quedaron afuera y cuánto le toca a esa
estación. Abrir cada registro por su parte dentro de una estación («parte de $ … (25 %)») llega con el módulo de Gastos
(fase 3), junto con sus listados.

**Cuadro único de confirmación.** Todo lo que guarda, modifica o quita pasa por el mismo cuadro: dice la acción, el
registro (con importe y estación), la consecuencia (qué número cambia y cuánto) y, al modificar, el antes y el después
de cada dato. Reemplaza los tres mecanismos anteriores (cuadros del navegador, segundo clic «¿Borrar?» y formularios
que guardaban directo). Los botones son «Cancelar» y el verbo de la acción. Es información para la persona, no un
control de seguridad: los permisos siguen aplicándose en el servidor y en las reglas.

**Quitar, en tres niveles.**

| Nivel | Cuándo | Qué pasa |
|---|---|---|
| Descartar | Registro propio, cargado hace menos de 15 minutos y sin vínculos | Se borra. Queda en la auditoría del servidor, que guarda el registro completo |
| Anular | Todo lo demás con importe o estado | Queda guardado con estado «Anulado», motivo obligatorio (diez letras o más), quién y cuándo. Deja de sumar. Lo reactiva Gerencia o Administrador, también con motivo, desde Configuración › Anulados y pendientes |
| Dar de baja | Maestros (clientes, proveedores, legajos, flota, bancos) | Pasan a «Inactivo» o «Baja»; no se borran |

Las reglas de la base aplican lo mismo: nadie borra un registro salvo quien lo cargó dentro de los 15 minutos (la hora
la pone el servidor y no se puede inventar ni cambiar) o un Administrador en mantenimiento; anular exige el motivo y
reactivar exige ser Gerencia o Administrador. Excepción documentada: las ventas por turno y las cuotas pagadas de un plan
de la planilla se guardan como un conjunto que se reemplaza entero al volver a guardar la carga, por eso se pueden
borrar; cada borrado queda en la auditoría del servidor.

**Adjuntos.** Quitar un adjunto ya no destruye el archivo: se desvincula del registro y queda anotado en el historial
con su nombre y su ubicación, para poder volver a vincularlo.

**Permisos.** Perfil nuevo **Contador** (entra solo a Recursos Humanos: lee los legajos y carga los recibos de
haberes) y área nueva **Haberes** (recibos de sueldo: los cargan el Contador y Recursos Humanos, por decisión del dueño del 17/12/2026; el perfil Consulta no los ve). Queda preparada la **habilitación reservada por usuario** para el espacio reservado de la fase siguiente: no
depende del perfil sino de una marca en la cuenta, que otorga quien ya la tiene (la primera vez, un Administrador);
al publicar no la tenía nadie; el 16/12/2026 se otorgó, con autorización expresa de la dueña, a las tres cuentas iniciales. Detalle en
[permisos.md](permisos.md). No se creó ningún usuario ni se cambió ningún perfil.

**Restaurar un respaldo.** Un Administrador puede reponer registros con la hora de carga y el estado que tenían en el
respaldo (hace falta para que «Importar datos» devuelva la base tal cual estaba). El reparto entre estaciones se le
exige igual que a todos.

### Defectos encontrados al hacer este cambio

| Defecto | Corrección |
|---|---|
| En el cuadro de pago de una factura, el comprobante adjunto no se subía | Se sube y queda vinculado al pago |
| Con las reglas nuevas, «Importar datos» no podía restaurar un respaldo (la hora de carga del respaldo no es la del momento) | Excepción para Administrador, con su prueba de reglas y la prueba integral de restauración |
| En el cuadro de pago, si llegaba una novedad de datos justo al abrirlo, el cursor volvía solo a «Forma de pago» y lo que se estaba escribiendo (por ejemplo el número de cheque) quedaba vacío. Venía de antes de este cambio | El cursor se acomoda solo si la persona todavía no empezó a escribir en el cuadro |
| Un registro repartido entre las cuatro estaciones (una factura, un vencimiento o un egreso con todos sus datos) no se podía guardar: las reglas de la base superaban el tope de 1.000 comprobaciones por operación que impone Firestore, y la base lo rechazaba. Lo encontró la prueba integral nueva | Las reglas se reescribieron en forma más corta, con exactamente los mismos controles. Los casos más pesados quedan con un 30 % de margen y hay pruebas de reglas que vigilan ese margen |
| Al tomar una foto de datos, el aviso «Foto guardada…» con la cantidad de registros y la huella se borraba apenas aparecía, porque la lista de fotos se refrescaba encima. Lo encontró la prueba integral | La lista se refresca sin tocar el aviso: el resultado queda a la vista |
| El perfil nuevo Contador veía en Recursos humanos el bloque «Documentación de empleados en Google Drive» vacío: no lee el índice de Drive. Lo encontró la prueba de perfiles | Los nueve bloques de documentos de Drive se muestran solo a quien lee ese índice (igual que el resto de los bloques por permiso) |
| Un registro repartido se habría contado entero en cada una de sus estaciones (dos veces al sumar Shell e YPF) | Entra una sola vez: con «Grupo» o con todas sus estaciones marcadas. Con una parte de ellas, la barra avisa cuántos quedaron afuera y cuánto le toca a la selección |

### Límites conocidos

- La selección de estaciones se guarda por usuario **en cada navegador**: en otra computadora arranca en «Grupo».
- «Por litros del mes anterior» necesita las ventas por turno de ese mes; si no hay, el atajo avisa y no reparte.
- La comprobación de «sin vínculos» para descartar se hace en la pantalla; las reglas garantizan autor y tiempo.
- Con una sola estación elegida, los registros repartidos con otras no se suman a sus totales: se informa aparte lo
  que le toca. La apertura por parte llega en la fase 3.
- Las áreas siguen siendo trece hasta la fase 2, que reordena el menú.
- Préstamos y egresos derivados de registros viejos pueden seguir en «Grupo»: aparecen en la lista para repartir.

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

## Tesorería organizada por banco: publicada y retirada (16/12/2026)

El 16/12/2026 se publicó en el ERP una reorganización de Tesorería por banco (grilla de bancos y
vista de cada banco). Fue un error de destino: el pedido era para **GSala Finanzas**, no para el ERP.
Se retiró el mismo día a pedido de la dueña del sistema.

- **Cómo se retiró:** se revirtió el cambio completo. El código, las pruebas, el manual y los
  permisos quedaron idénticos a la versión anterior («Tesorería como en GSala y menú Caja»), que ya
  estaba probada y publicada. Se verificó comparando archivo por archivo: sin diferencias.
- **Datos:** el cambio no había modificado ninguna colección ni formato, y retirarlo tampoco.
  Lo único que pudo haber quedado es el estado «Oculto» en algún banco del registro, si alguien usó
  «Ocultar» mientras estuvo publicado; se corrige editando el banco y volviendo su estado a «Activa».
- **Dónde quedó el trabajo:** en GSala Finanzas, en su propio repositorio
  (`jaddalessandro-cloud/gsala-finanzas`).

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

## Archivos del código por etapa

| Etapa | Cambios principales |
|---|---|
| 1 a 2 | `src/shell/rediseno.css`, `sistema.css`, `oscuro.css`, `interactivo.js`, `crm.js`, `cliente.js`, `lectura.js` |
| 3 | `src/erp/prestamos.js`, `src/erp/erp4.js`, `functions/lib/gsala.js` |
| 4 | `functions/lib/permisos.js`, `firestore.rules`, `storage.rules`, `src/shell/permisos.js`, `tools/permisos-reglas.mjs` |
| 5 | `tools/build.mjs`, `src/shell/datos.js`, `src/shell/main.js` |
| 6 | `src/erp/calc.js`, `src/erp/erp2.js`, `src/erp/erp4.js`, `src/shell/control.js`, `src/shell/vinculos.js`, `tests/integral*.cjs`, `tests/integridad.cjs` |
| 7 | `src/erp/calc.js` (signo del impuesto 2025, hora local), `src/erp/erp.js`, `src/erp/erp2.js`, `src/shell/cliente.js`, `src/shell/rediseno.css`, `src/erp/app.css`, `src/erp/index.html`, `tests/integridad.cjs`, `tools/manual/` (datos de ejemplo, capturas y armado del PDF), `docs/manual/` |
| Ventas por turno | `src/erp/turnos.js` (reglas: turnos exigidos, importe, precio sugerido, códigos), `src/erp/erp5.js` (formulario, grilla del día, aviso, configuración), `src/erp/erp.js`, `src/erp/erp2.js`, `src/erp/calc.js` (aviso de la campana), `src/erp/index.html`, `src/shell/sistema.css`, `src/shell/oscuro.css`, `functions/lib/permisos.js`, `firestore.rules`, `functions/test/turnos.test.js`, `tests/integral-bloques.cjs`, `tests/perfiles.cjs`, `tests/e2e.cjs` |
| Reingeniería · fases 0 y 1 | `functions/lib/estaciones.js`, `functions/lib/quitar.js`, `functions/lib/foto.js`, `functions/lib/permisos.js`, `functions/lib/gsala.js`, `functions/index.js`, `firestore.rules`, `storage.rules`, `tools/permisos-reglas.mjs`, `src/shell/cimientos.js` (cuadro, selector, reparto, anulados, foto de datos), `src/shell/paneles.js`, `src/shell/paneles.html`, `src/shell/circuito.js`, `src/shell/cliente.js`, `src/erp/erp.js` a `erp5.js`, `src/erp/index.html`, `src/shell/rediseno.css`, `src/shell/oscuro.css`, `tests/cuadro.cjs`, `tests/integral*.cjs`, `tests/reglas-firestore.test.mjs` |
| Reingeniería · fase 2 | Se quitan `src/erp/teso.js`, `erp4.js`, `prestamos.js` y `src/shell/cheques.js`. Cambian `src/erp/index.html`, `calc.js`, `app.js`, `erp.js`, `erp2.js`, `erp3.js`, `erp5.js`, `src/shell/midia.js` (Inicio), `circuito.js`, `control.js`, `vinculos.js`, `datos.js`, `paneles.*`, `cimientos.js`, `functions/lib/permisos.js`, `functions/index.js`, `firestore.rules`. Nuevo: `functions/lib/resumen.js` |
| Reingeniería · fase 3 | Nuevos: `functions/lib/cierre.js` (reglas del cierre y de las ventas especiales, compartidas por el servidor y la pantalla), `functions/test/cierre.test.js`, `src/shell/ventas.js` (cierre, ventas especiales, Resumen de ventas). Cambian `functions/index.js` (seis funciones nuevas del servidor), `functions/lib/permisos.js`, `quitar.js`, `foto.js`, `resumen.js`, `firestore.rules`, `tools/permisos-reglas.mjs`, `src/erp/index.html`, `turnos.js`, `erp.js`, `erp2.js`, `erp5.js`, `calc.js`, `src/shell/midia.js` (Inicio), `datos.js`, `main.js`, `sistema.css`, `oscuro.css`, `tests/integral-bloques*.cjs`, `tests/perfiles*.{cjs,mjs}`, `tests/reglas-firestore.test.mjs`, `tools/manual/` |
| Reingeniería · fase 4 | Nuevos: `functions/lib/terceros.js` (reglas de las fichas, CUIT, CBU, cruce y lista de pendientes, compartidas por el servidor y la pantalla), `functions/test/terceros.test.js`, `src/shell/terceros.js` (formularios de Clientes y Proveedores, confirmación reforzada, «Agregar proveedor», Sin vincular). Cambian `functions/index.js` (`guardarTercero`, importación desde Excel), `functions/lib/permisos.js`, `functions/lib/planillas.js`, `tools/permisos-reglas.mjs`, `firestore.rules`, `src/erp/index.html`, `app.js`, `erp.js`, `erp2.js`, `src/shell/main.js`, `cimientos.js` (tilde obligatoria en el cuadro), `cliente.js`, `crm.js`, `vinculos.js`, `lectura.js`, `ventas.js`, `control.js`, `datos.js`, `paneles.js`, `rediseno.css`, `oscuro.css`, las pruebas (`tests/`) y el manual (`tools/manual/`, `docs/manual/`) |
| Reingeniería · fase 5 | Nuevos: `functions/lib/libro.js` (reglas del libro: rubros, comprobantes, clave única, desglose, órdenes, recepciones, control de orden, recepción y comprobante, pagos y cobros, cuentas corrientes y planes, compartidas por el servidor y la pantalla), `functions/libro.js` (las funciones del servidor que escriben lo que es plata), `functions/test/libro.test.js`, `src/shell/libro-ui.js` (piezas de las ventanas), `gastos.js`, `compras.js`, `facturacion.js` y `ctas.js`. Se quita `src/shell/circuito.js`. Cambian `functions/index.js`, `functions/lib/permisos.js`, `resumen.js` (formato 2), `foto.js`, `quitar.js`, `estaciones.js`, `firestore.rules`, `src/erp/index.html`, `app.js`, `calc.js`, `erp.js`, `erp2.js`, `src/shell/main.js`, `cliente.js`, `lectura.js`, `interactivo.js`, `midia.js` (Inicio), `vinculos.js`, `terceros.js`, `control.js`, `datos.js`, `cimientos.js`, `sistema.css`, las pruebas (`tests/`, `functions/test/`) y el manual (`tools/manual/`, con `ventanas.cjs` nuevo, y `docs/manual/`) |
| Reingeniería · fase 6 | Nuevos: `functions/lib/black.js` (reglas de la cartera: campos, diferencia, importe aplicado, clave única, totales; compartidas por el servidor y la pantalla), `functions/black.js` (funciones del servidor `blackGuardar`, `blackAnular`, `blackReactivar`, `blackAccesos`, `blackRespaldo` y el respaldo reservado diario), `functions/test/black.test.js`, `src/shell/black.js` (botón, cartera, ventana del cheque, historial, accesos y respaldo), `tests/black.mjs` y `tests/black.cjs`. Cambian `functions/index.js` (el respaldo general, la foto de datos y la auditoría saltean las colecciones reservadas; `habilitarReservado` anota en el historial reservado), `functions/lib/permisos.js`, `functions/lib/foto.js`, `firestore.rules`, `tools/permisos-reglas.mjs`, `src/shell/main.js`, `src/shell/sistema.css`, `src/shell/oscuro.css`, `tests/perfiles-sembrar.mjs`, `tests/reglas-firestore.test.mjs` |
| Reingeniería · fase 7 | Nuevos: `functions/lib/operativo.js` (reglas de documentos, trámites, contratos, pólizas, habilitaciones, agendas, órdenes y flota; compartidas por el servidor y la pantalla), `functions/operativo.js` (`guardarPoliza`, `guardarHabilitacion`, `revisarVencimiento`, `guardarOrden`, `guardarVehiculo`, `convertirMantenimientos`), `functions/test/operativo.test.js`, `src/shell/administracion.js`, `src/shell/operativo.js`, `tests/operativo.mjs` y `tests/operativo.cjs`. Cambian `functions/libro.js` (el gasto se arma en dos pasos para que otro módulo lo cree dentro de su transacción; gastos de otro lado), `functions/lib/libro.js`, `functions/lib/permisos.js`, `functions/index.js`, `firestore.rules`, `src/erp/index.html`, `src/erp/erp.js`, `src/erp/calc.js`, `src/erp/erp2.js`, `src/shell/main.js`, `src/shell/datos.js`, `src/shell/midia.js`, `src/shell/interactivo.js`, `src/shell/cliente.js`, `src/shell/terceros.js`, `src/shell/sistema.css` y `package.json` (las pruebas `operativo` y `operativo:pantalla`). Pruebas ajustadas a lo nuevo: `tests/perfiles-sembrar.mjs` (forma de `habilitaciones`), `tests/e2e.cjs`, `tests/perfiles.cjs`, `tests/integral.cjs`, `tests/integral-bloques.cjs`, `tests/integral-bloques2.cjs`, `tests/integral-bloques3.cjs` y `tests/reglas-firestore.test.mjs` (los formularios retirados, los trece menús, los campos nuevos obligatorios y los vencimientos que ahora escribe solo el servidor). Manual: capítulos 1, 3, 7 y 10, `tools/manual/cargar.cjs` y `tools/manual/capturar.cjs`. Documentos: `docs/permisos.md`, `docs/despliegue-y-recuperacion.md`, `docs/pruebas.md` y `CLAUDE.md` |
| Reingeniería · fase 8 | Nuevos: `functions/lib/haberes.js` (reglas de los recibos, períodos, faltantes, matriz, imputación, totales y costo laboral; compartidas por el servidor y la pantalla), `functions/haberes.js` (`guardarRecibo`, `periodoHaberes`), `functions/test/haberes.test.js`, `src/shell/rrhh.js` (tablero, recibos del mes, matriz, costo laboral, carga en lote, recibos del legajo, tarjeta de Gastos, perfil Contador), `tests/haberes.mjs` y `tests/haberes.cjs`. Cambian `functions/index.js`, `functions/lib/permisos.js` (`SIN_ADJUNTOS`, `SOLO_RRHH`), `tools/permisos-reglas.mjs`, `firestore.rules`, `storage.rules`, `src/erp/index.html`, `src/erp/erp.js`, `src/erp/erp2.js`, `src/erp/calc.js`, `src/shell/main.js`, `src/shell/datos.js`, `src/shell/permisos.js`, `src/shell/claude.js`, `src/shell/sistema.css`, `package.json`, `functions/test/permisos.test.js` y `tests/perfiles-sembrar.mjs` |
