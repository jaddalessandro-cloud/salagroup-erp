# Informe de auditoría inicial

Diagnóstico hecho antes de modificar nada (fases A, B y C del proyecto de unificación). Compara los dos sistemas que
existían —**GSala Finanzas** y **ERP Sala Group**—, registra los problemas encontrados y fija qué se conserva de cada uno.
Este documento no contiene datos de la empresa.

## Cómo se hizo

- GSala Finanzas se examinó funcionando, en escritorio y celular, con toda escritura bloqueada: no se guardó, pagó ni importó nada.
- El ERP se revisó por su código, sus pruebas y un entorno local con datos inventados. La versión publicada se revisó
  después, con un usuario Administrador y solo para leer.
- Google Drive se consultó en modo lectura; no se modificó ningún original.

## Los dos sistemas

| | GSala Finanzas | ERP Sala Group |
|---|---|---|
| Alcance | 7 pantallas en un solo archivo, deuda bancaria | 10 módulos, 42 pantallas |
| Ingreso | No pedía usuario ni contraseña | Usuario, contraseña provisoria, cierre por inactividad |
| Permisos | No tenía | Tres perfiles reales en el servidor (Administrador, Gerencia, Consulta) |
| Auditoría y respaldo | Registro sin identificar personas; respaldo manual | Auditoría por persona y respaldo diario restaurable |
| Integraciones | Importación manual de Excel o CSV | Drive de solo lectura, planillas vinculadas, lectura de comprobantes con IA |
| Diseño | Tipografía, colores, modo oscuro y celular bien resueltos | Correcto pero menos cuidado; menú lateral y pestañas repetidas |

**Conclusión:** la base técnica es el ERP. De GSala se traen el lenguaje visual completo y el legajo de préstamos, que el ERP no tenía.

## Hallazgos

| Gravedad | Hallazgo | Estado |
|---|---|---|
| Crítico | GSala Finanzas se abría sin usuario ni contraseña y publicaba un archivo con préstamos, líneas y cuentas | Pendiente del dueño de la cuenta: cerrar el acceso. Sus datos ya están migrados al ERP |
| Crítico | El código del ERP está en un repositorio público (sin datos de la empresa, pero con la lógica y las reglas) | Pendiente del dueño de la cuenta de GitHub: pasarlo a privado |
| Alto | Los perfiles por área solo ocultaban menús: la base distinguía tres perfiles y un usuario de un área podía leer y modificar otra | Corregido en la etapa 4 ([permisos.md](permisos.md)) |
| Alto | La deuda bancaria vivía en tres lugares (planilla de Drive, GSala y hojas en papel) que no se actualizaban a la vez | Corregido en la etapa 3 ([deuda-bancaria.md](deuda-bancaria.md)) |
| Medio | Navegación duplicada: el menú lateral y una fila de pestañas ofrecían las mismas opciones | Corregido en la etapa 1 |
| Medio | Todo el código y todos los datos se cargaban al entrar, se usaran o no | Corregido en la etapa 5 ([rendimiento.md](rendimiento.md)) |
| Bajo | Cada ingreso al sistema se anota dos veces: en el registro de accesos y en el historial de operaciones | Informado; es una decisión de funcionamiento que no se cambió |

## Duplicaciones encontradas y destino de cada una

| Función | Dónde estaba | Dónde queda |
|---|---|---|
| Préstamos bancarios | GSala (legajo con cuotas) y ERP (lectura de la planilla) | ERP › Finanzas › Deudas y financiamiento. La planilla queda como control cruzado |
| Acuerdos, valores negociados y calificación | GSala y planilla del ERP | El mismo módulo de deuda |
| Cheques | ERP y GSala | ERP › Tesorería › Cheques |
| Calendario | Calendario de cheques, Vencimientos y calendario de GSala | Un calendario financiero con filtros por tipo |
| Bancos y cuentas | ERP Tesorería y GSala | Un registro maestro en Tesorería |
| Pagos y cobranzas | Circuito del ERP y pantallas vacías de GSala | El circuito del ERP; el pago de una cuota genera el mismo egreso |
| Proyección de caja | Posición y flujo, «Tu día» y proyección de GSala | Un solo cálculo en Tesorería; el inicio muestra un resumen |
| Alertas | Notificaciones del ERP y alertas de GSala | El centro de notificaciones del ERP, con las reglas de deuda sumadas |
| Empresas | Tres en GSala; seis vistas en el ERP | Las del ERP, con Tolosa y Olmos dentro de Alvemem |

Ningún dato histórico se borró: se migró o se conserva como referencia.

## Lo que se decidió conservar sin tocar

- Autenticación, contraseñas provisorias, cierre por inactividad y registro de accesos.
- Auditoría de altas, modificaciones y bajas, con la persona que las hizo.
- Respaldo diario y copia completa descargable.
- Sincronización de solo lectura con Google Drive y planillas vinculadas.
- Circuito factura → pago → egreso y orden de compra → factura.
- Fórmulas financieras: hasta la etapa 5 no se cambió ninguna, y se comprobó comparando todos los cálculos antes y después.
  La etapa 6 corrigió seis cálculos que contaban dos veces un mismo movimiento; están detallados en [modificaciones.md](modificaciones.md).

## Límites del diagnóstico

- En GSala no se probó guardar, pagar cuotas ni importar, para no tocar datos.
- La velocidad de GSala se midió una sola vez.
- La comparación préstamo por préstamo contra la planilla se hizo durante la migración (etapa 3), no en el diagnóstico.
