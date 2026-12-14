# Rendimiento

Qué se midió, qué se cambió en la etapa 5 y cómo volver a medir.

## Cómo se mide

`tests/rendimiento.cjs` entra al sistema con un navegador real y mide, sin escribir nada:

- tiempo hasta la pantalla de ingreso y del clic en «Ingresar» al sistema a la vista;
- cuánto se descarga y en cuántos pedidos;
- cuántos registros y filas de planillas se leen de la base al entrar;
- cuánto tarda cada cambio de sección (las 43).

```bash
SITIO=https://… USUARIO=… CL=… NODE_PATH=$(npm root -g) npm run medir -- 3
RED=lenta …   # simula una conexión común (150 ms de demora, 4 Mbps) y una computadora 4 veces más lenta
```

Los tiempos dependen de la red de quien mide: sirven para comparar antes y después desde el mismo lugar.
Los pesos, la cantidad de pedidos y las lecturas no dependen de la red.

## Antes y después

Sitio publicado, perfil Administrador, mediana de tres corridas, 14/12/2026.

| | Antes | Después |
|---|---|---|
| **Del clic en «Ingresar» al sistema a la vista** (conexión común simulada) | 4,2 s | **2,4 s** |
| Lo mismo, con conexión directa | 1,35 s | 0,85 s |
| Hasta la pantalla de ingreso, primera visita (conexión común simulada) | 1,8 s | 1,7 s |
| Hasta la pantalla de ingreso, visitas siguientes | no medido | 0,6 s |
| Descarga total del sitio en la primera visita | 555 KB | 506 KB |
| Paquete principal (comprimido / sin comprimir) | 199 / 749 KB | 159 / 601 KB |
| Código del ERP (sin comprimir) | 400 KB | 302 KB |
| Registros leídos de la base al entrar | 313 (97 KB) | 209 (73 KB) |
| Filas de planillas leídas al entrar | 1.951 (408 KB) | 1.282 (171 KB) |
| Memoria usada por la página | 19 MB | 14 MB |
| Cambio de sección, mediana (computadora lenta simulada) | 0,16 s | 0,16 s |

Los resultados no cambiaron: `tests/resultados.cjs` guardó los 192 cálculos del sistema (por empresa) y el texto de las
43 secciones antes y después, con los datos reales, y son iguales. Las únicas diferencias son las horas de los ingresos
en el registro de accesos y en el historial.

## Qué se cambió

**Carga**

- *El código del ERP se baja por adelantado.* Antes, después de ingresar, el navegador pedía ocho archivos uno detrás
  del otro (1,9 de los 4,2 segundos). Ahora los pide todos juntos mientras la persona escribe su usuario y contraseña;
  al entrar ya están en la memoria del navegador y se ejecutan en el mismo orden de siempre (`src/shell/main.js`).
- *Archivos compactados.* El código del ERP se publica sin espacios ni comentarios (`tools/build.mjs`). El código
  fuente no cambia.
- *Paquete principal más chico.* El SDK de Firestore arrastra un motor de expresiones regulares (147 KB) para una
  función de consulta que el sistema no usa; se reemplaza por un aviso (`src/shell/sin-re2.js`).
- *Configuración en paralelo.* La configuración de Firebase se pide junto con el paquete, no después.
- *Caché.* Los archivos con versión (`?v=`) se guardan un año: en las visitas siguientes no se vuelven a pedir.
  La página de entrada se pide siempre, así que después de una publicación todos reciben la versión nueva al instante
  (antes podía quedar la anterior hasta una hora). `firebase.json`.

**Datos**

- *A demanda.* El índice de Google Drive (la mitad del peso de las planillas, y crece con la carpeta) y el historial de
  operaciones se piden recién cuando una pantalla los usa: Documentación, las tarjetas de documentos de cada módulo,
  el Historial o la ficha de un registro (`src/shell/datos.js`).
- *Historial acotado.* Se traen las 500 operaciones más recientes; «Traer operaciones anteriores» trae 500 más.
  La búsqueda abarca lo que está traído. La copia completa (Configuración → Descargar copia) lo incluye entero.
- *Cálculos con datos que están llegando.* El motor no arma un resultado con una entrada a medio llegar: lo marca
  «cargando» y lo recalcula cuando llega (`src/shell/dash.js`).

## Con volumen (etapa 6)

La prueba integral (`tests/integral.cjs`, punto 25) agrega de una vez 2.000 registros inventados a una base de prueba
—1.500 egresos, 300 cheques y 200 facturas— con la página abierta, y mide. Copia local, 14/12/2026.

| | Medido | Límite de la prueba |
|---|---|---|
| Los totales después de la carga | Exactos, al centavo | Exactos |
| Recalcular todos los resultados | 0,01 s | 1,5 s |
| Abrir Egresos (1.500 filas más) | 0,08 s | 2 s |
| Abrir Posición y flujo | 0,04 s | 2 s |
| Abrir Calendario financiero | 0,03 s | 2 s |
| Volver a entrar al sistema con todo cargado | 2,1 s | 15 s |
| Filas que la tabla dibuja de entrada | 51 (el resto, al avanzar) | menos de 300 |
| Memoria usada por la página | 25 MB | — |
| El servidor audita las 2.000 altas | 11 s, sin perder ninguna | 240 s |

El volumen de hoy es mucho menor (unos pocos cientos de registros). Con diez veces lo que hay, el sistema responde igual.

## Qué no se cambió, y por qué

- **Partir el código por módulo.** Ejecutar todo el código del ERP lleva 0,13 s (0,5 s en una computadora lenta);
  lo que pesaba era la red, no el código. Partirlo exige reescribir archivos que comparten variables entre sí, con
  riesgo de romper cálculos, para ahorrar poco. Queda descartado mientras los números sigan así.
- **Pantalla de ingreso en la primera visita (1,7 s con conexión común).** El tiempo se va en ejecutar el paquete de
  Firebase antes de mostrar el formulario. Se puede bajar a cerca de 1 s separando el ingreso del resto del paquete;
  toca la pantalla más delicada del sistema y la ganancia es solo en la primera visita, así que no se hizo.
- **Cambio de sección.** 0,04 s de mediana en una computadora común; la más pesada (Finanzas) llega a 0,2 s.
  No justifica cambios.
- **Guardar datos en el navegador para abrir sin conexión.** Dejaría información financiera en el disco de
  computadoras compartidas. La sesión sigue siendo por pestaña.

## Para tener en cuenta

- Las líneas de extractos bancarios (`extracto_mov`) se leen enteras al entrar porque alimentan la conciliación y la
  posición. Hoy no hay ninguna; si se cargan extractos de muchos meses conviene acotarlas por período.
- Cada ingreso se anota dos veces: en el registro de accesos del servidor y en el historial de operaciones
  («Ingreso al sistema»). Hoy 87 de cada 108 entradas del historial son ingresos.
- Si se actualiza el SDK de Firebase, correr las pruebas de punta a punta: confirman que el reemplazo de `re2js`
  sigue sin usarse.
