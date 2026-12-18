# Procedimiento de despliegue y recuperación

Cómo se publica el sistema, cómo se comprueba que quedó bien y cómo se vuelve atrás o se recuperan datos.
Este documento no contiene claves ni datos de la empresa.

## Publicar una versión

La publicación es automática: cada cambio que entra a la rama `main` dispara el flujo **Publicar** de GitHub Actions.

1. Corre las pruebas del servidor (`npm test`) y las de permisos sobre el emulador (`npm run test:reglas`).
   Si alguna falla, no se publica nada.
2. Arma el sitio (`npm run build`). La versión es el código corto del último cambio y se ve al pie del sistema.
3. Publica reglas de la base, funciones del servidor y sitio; después, las reglas de los adjuntos.

No hay claves guardadas: GitHub entra a Google con identidad federada como la cuenta `github-deploy`.

Para publicar a mano sin cambios: GitHub → Actions → **Publicar** → *Run workflow*.

### Antes de publicar

```bash
npm ci && npm ci --prefix functions
```

```bash
npm test
```

```bash
npm run test:reglas
```

Con los emuladores levantados (`npm run emuladores`), las pruebas de pantalla:

```bash
npm run integral
```

```bash
npm run perfiles:sembrar && npm run perfiles
```

`npm run integral` deja el emulador vacío, crea un Administrador de prueba y recorre los 25 puntos del plan con datos
inventados. Tiene que terminar con `INTEGRAL OK`.

### Después de publicar

1. En GitHub → Actions, el flujo **Publicar** tiene que terminar en verde.
2. Abrir el sitio y comprobar que el pie muestra la versión nueva.
3. Control de integridad, de solo lectura, con un usuario Administrador (la contraseña va por variable de entorno, nunca en un archivo):

```bash
SITIO=https://erp-sala-group.web.app/ USUARIO=… CL=… npm run integridad
```

Tiene que terminar con `INTEGRIDAD OK`. Revisa que ninguna factura tenga dos egresos ni dos pagos, que ninguna cuota tenga más de
un egreso, que no haya vínculos rotos y el estado del respaldo y de la sincronización de Drive. Solo imprime cantidades.

4. Si el cambio toca cálculos, comparar la foto de resultados de antes y de después (`npm run resultados -- foto.json`):
   solo pueden diferir los valores que el cambio se propuso modificar.

## Volver atrás una versión

| Qué falló | Cómo se vuelve |
|---|---|
| El sitio (pantalla) | Firebase → Hosting → historial de versiones → *Revertir* a la anterior. Es inmediato y no toca datos |
| Sitio, reglas o funciones | `git revert <cambio>` y subirlo a `main`: el flujo **Publicar** vuelve a publicar la versión anterior completa |
| Una regla de permisos | Igual que arriba. Las reglas se generan de `functions/lib/permisos.js` (`npm run permisos`): no se editan a mano |

Volver atrás el código no cambia los datos. Si la versión fallada llegó a guardar datos mal, se recuperan como sigue.

## Respaldos

- **Automático:** todos los días a las 03:17 (hora de Buenos Aires) el servidor guarda una copia completa de los registros
  y las planillas, comprimida, en el depósito del proyecto (`respaldos/json/<fecha>_<hora>.json.gz`). Se conservan 30 días.
- **Manual:** Configuración → Respaldos → *Hacer un respaldo ahora*.
- El archivo no se puede leer desde la página, ni siquiera con sesión de Administrador: se baja con el botón
  *Bajar el último respaldo*, que deja registro en accesos.
- **Copia desde la pantalla:** Configuración → *Descargar copia completa (JSON)* baja lo mismo, con el historial completo.
- El estado del último respaldo (fecha, cantidad de registros, error si lo hubo) se ve en Configuración.
- **Respaldo verificado:** después de guardarlo, el servidor vuelve a bajar el archivo, lo abre y compara su foto de
  datos con la de la base. Si coinciden, el estado dice «verificado»; si no, dice en cuántos grupos difiere.
- **Foto de datos:** Configuración → *Tomar una foto ahora* cuenta los registros y suma los importes de cada colección,
  por estación y por mes, y la guarda en la base (no en el repositorio). Cada respaldo guarda también la suya.
  Antes de publicar un cambio que toque datos se toma una; después de publicar, *Comparar con la base de ahora* tiene
  que decir «Idénticas» (o mostrar solo lo que se cargó en el medio). La foto no modifica ningún registro.
- **Black Edition va aparte.** Los cheques del espacio reservado y su historial no están en ninguno de los respaldos de
  arriba ni en la foto de datos. Tienen su propio archivo diario (`respaldos/reservado/<fecha>_<hora>.json.gz`, a la
  misma hora, 30 días, también comprobado después de guardarlo), que ve, baja y hace a mano solo quien tiene acceso a
  Black Edition, desde Black Edition › Respaldo. Los adjuntos de los cheques no van dentro del archivo.
- El índice de Google Drive no entra en el respaldo: se vuelve a armar con *Sincronizar ahora*. Los originales de Drive
  nunca se modifican.

## Recuperar datos

### Un registro dado de baja por error

Historial → Auditoría del servidor → en la fila de la baja, **Recuperar**. Vuelve tal como estaba. Solo Administrador.

Los comprobantes (facturas, egresos, pagos, órdenes de compra, cuentas y movimientos de caja) no se borran:
se **anulan** con motivo y quedan guardados. Para revertir una anulación, se cambia el estado del registro.

### Pérdida o daño de muchos registros

1. Configuración → Respaldos → **Bajar el último respaldo** (o pedir uno anterior, de los últimos 30 días).
2. Configuración → **Importar datos** → elegir ese archivo.
3. Comprobar con el control de integridad y mirando Inicio y Finanzas › Egresos.

La importación escribe cada registro con su mismo código: restaura lo que falta y repone lo dañado, sin duplicar.
Importar dos veces el mismo respaldo deja todo igual. Lo cargado **después** del respaldo no se pierde, salvo que sea
un registro que el respaldo también trae: en ese caso queda la versión del respaldo.

La prueba integral ensaya este procedimiento completo: borra colecciones enteras (también de las guardadas sin
pantalla: bancos, préstamos, cheques y proyectos), restaura el respaldo y compara que la cantidad de registros, el
saldo de caja y los egresos den exactamente lo mismo que antes.

### Cheques de Black Edition

Lo hace una persona con acceso a Black Edition (no alcanza con ser Administrador):

1. Black Edition › Respaldo → **Reponer lo que falte**. El sistema compara el último respaldo reservado con la base y
   dice cuántos cheques y movimientos faltan, sin escribir nada.
2. Si falta algo, muestra el cuadro de confirmación con la cantidad y el importe. Al confirmar, los vuelve a cargar tal
   como estaban el día del respaldo.

Nunca modifica ni pisa un cheque que existe, y no repone uno que ya se volvió a cargar a mano (mismo número, banco y
librador). Reponer dos veces deja todo igual. Queda anotado en el historial reservado. Trabaja con los respaldos que
guarda el servidor (30 días); un cheque anulado por error no necesita respaldo: se reactiva desde la cartera, con
«Mostrar anulados». Si se pide un respaldo que ya no está guardado, avisa: nunca usa otro en su lugar.

### Pólizas, órdenes de trabajo, vehículos y permisos (fase 7)

No se borran: se **anulan** con motivo. Una póliza anulada desde una fecha deja anuladas en Gastos solo las cuotas que
vencen después; las anteriores se mantienen. Una orden finalizada por error se **reabre** con motivo; su gasto no se
duplica al volver a finalizarla. Un vehículo dado de baja conserva toda su historia.

Si hay que volver atrás la versión de la fase 7 entera:

1. `git revert` del cambio de la fase 7 y subirlo a `main` (vuelven la pantalla, las reglas y las funciones anteriores).
2. Lo cargado con la fase 7 (pólizas, permisos, órdenes, vehículos, sus gastos) queda en la base: la versión anterior no
   lo muestra, pero no lo borra. Los gastos de las cuotas y de las órdenes siguen en Gastos con su origen.
3. Los mantenimientos cargados antes (`mantenimientos`) nunca se tocan: la conversión crea órdenes nuevas y deja los
   originales tal cual, con una marca de a qué orden pasaron. Volver atrás los vuelve a mostrar en la pantalla vieja.
4. Los vencimientos cargados a mano no se borran: la revisión solo les agrega el vínculo o la explicación.

### Una persona con acceso a Black Edition olvidó su contraseña

Su contraseña provisoria la genera **otra persona que también tenga acceso a Black Edition y sea Administrador**
(Configuración › Usuarios, como siempre). Un Administrador sin ese acceso recibe el aviso «Esta persona tiene acceso a
Black Edition…» y no puede: es a propósito, porque con la contraseña provisoria de alguien se entra como esa persona.

Por eso conviene que haya siempre al menos dos personas habilitadas, y que una de ellas sea Administrador. Si todas
perdieran el acceso a la vez, no hay forma de resolverlo desde la pantalla: hay que pedirlo por escrito a quien
mantiene el sistema, que lo hace desde la consola del proyecto con autorización de la dueña y lo deja asentado.

### Un usuario que no puede entrar

Configuración → Usuarios → **Contraseña provisoria**. La persona entra con ella y el sistema la obliga a cambiarla.
Si se quedó sin acceso el único Administrador, se vuelve a correr el flujo *Preparar proyecto* de GitHub Actions.

### El sitio no abre

1. Revisar en GitHub → Actions si la última publicación falló.
2. Revertir la versión en Firebase → Hosting (arriba).
3. El flujo **Diagnóstico** de GitHub Actions revisa permisos de las cuentas del servidor sin modificar nada.

## Qué no hace falta respaldar aparte

- Las contraseñas: las guarda Firebase Authentication, cifradas.
- El código: está en el repositorio, con todo su historial.
- Los adjuntos: quedan en el depósito del proyecto; borrar un registro no borra su adjunto salvo que se quite a propósito.
