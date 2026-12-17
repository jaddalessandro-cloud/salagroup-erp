# Sala Group — Sistema de información y gestión

ERP de Sala Group (Shell · DSB Asociados, YPF · Combustibles Magdalena, Alvemem Tolosa y Olmos) publicado en **Firebase**,
con ingreso por usuario y contraseña, permisos controlados en el servidor, base de datos persistente, respaldos diarios
y sincronización de solo lectura con la carpeta **ESTACIONES** de Google Drive.

Dirección: `https://erp-sala-group.web.app` (HTTPS, la da Firebase Hosting).

## Cómo está armado

| Parte | Dónde | Qué hace |
|---|---|---|
| Pantalla de acceso, bienvenida y adaptadores | `src/shell/` | Ingreso, cambio obligatorio de contraseña provisoria, cierre por 30 min de inactividad, conexión con Firestore |
| ERP | `src/erp/` | Módulos, tableros, cálculos y formularios (mismo código y diseño del tablero original) |
| Reglas de seguridad | `firestore.rules`, `storage.rules` | Qué puede leer y escribir cada perfil; lo hace cumplir Google, no la pantalla |
| Funciones del servidor | `functions/` | Usuarios, contraseñas, registro de accesos, auditoría, respaldo diario, sincronización de Drive |
| Publicación | `.github/workflows/` | Prueba y publica en cada cambio de `main`; preparación inicial del proyecto |

### Perfiles

| Perfil | Puede |
|---|---|
| **Administrador** | Todo: registros, configuración, usuarios, importación de datos, Drive, registro de accesos y auditoría |
| **Gerencia** | Ver todo; dar de alta, modificar y dar de baja registros. No administra usuarios ni configuración |
| **Consulta** | Solo lectura |
| **Administración, Finanzas, Tesorería, Recursos Humanos, Operaciones, Comercial** | Ven y cargan solo las áreas que les asigna la tabla de permisos ([docs/permisos.md](docs/permisos.md)) |

Hernán, Javier y Christian se crean como **Administrador**.

### Seguridad

- Contraseñas guardadas cifradas por Firebase Authentication (nadie puede verlas). Mínimo 10 caracteres con letras y números,
  sin el usuario ni el nombre.
- Contraseña provisoria → cambio obligatorio en el primer ingreso; hasta entonces las reglas no dejan leer ningún dato.
- El perfil viaja en la credencial firmada (custom claim) y solo lo cambian las funciones del servidor.
- Permisos por área aplicados en el servidor: lo que un perfil no puede ver no sale de la base. La tabla está en
  `functions/lib/permisos.js` y las reglas se generan de ella (`npm run permisos`).
- Sesión por pestaña del navegador y cierre automático tras 30 minutos sin actividad.
- Registro de accesos (`accesos`) y auditoría de cada alta, modificación y baja con la persona que la hizo (`auditoria`);
  en una baja se guarda el registro completo.
- Adjuntos privados en Firebase Storage: se abren con la sesión de la persona, nunca con enlaces públicos.
- Los datos de la empresa **no** se guardan en este repositorio.

## Puesta en marcha (una sola vez)

1. **Proyecto de Firebase** — en <https://console.firebase.google.com> proyecto `erp-sala-group`
   (para usar otro, cargarlo como variable `FIREBASE_PROJECT` en GitHub → Settings → Secrets and variables → Actions → Variables).
   - Plan **Blaze** (pago por uso; para este volumen el costo esperado es de centavos o nulo, pero lo exigen las funciones y los respaldos).
   - Authentication → Método de acceso → habilitar **Correo electrónico/contraseña**.
   - Firestore Database → crear en modo producción, ubicación **southamerica-east1 (São Paulo)**.
   - Storage → crear, misma ubicación.
2. **Publicación sin claves** — GitHub Actions entra a Google con Workload Identity Federation (pool `github-pool`)
   como la cuenta `github-deploy@erp-sala-group.iam.gserviceaccount.com`; no hay claves JSON guardadas.
3. **Contraseña provisoria** — crear el secreto `CLAVE_INICIAL` con una contraseña provisoria (10+ caracteres, letras y números).
   Es la que van a usar Hernán, Javier y Christian la primera vez; el sistema los obliga a cambiarla.
4. **Preparar** — GitHub → Actions → *Preparar proyecto (una sola vez)* → *Run workflow*. Habilita las APIs, crea el depósito de
   respaldos y los tres usuarios. El resumen de la ejecución muestra el correo de la **cuenta del servidor**.
5. **Drive** — compartir la carpeta ESTACIONES, como **Lector**, con ese correo de cuenta de servicio
   (lo tiene que hacer la cuenta dueña de la carpeta).
6. **Publicar** — GitHub → Actions → *Publicar* → *Run workflow* (después se publica solo con cada cambio en `main`).
7. **Datos** — ingresar como Administrador → Administración → Configuración → *Importar datos* y elegir el paquete
   `salagroup-datos.json` (planillas del tablero actual). Después, *Sincronizar ahora* en Google Drive.

Usuarios: `hernan`, `javier`, `christian`. Nuevos usuarios y contraseñas provisorias se gestionan desde
Administración → Configuración → Usuarios y permisos.

## Lectura de comprobantes con IA

Los formularios de facturas, órdenes de compra, egresos, cheques y pagos a proveedores tienen el botón
**«Completar desde una foto o PDF»**. El servidor (función `leerImagen`) envía el archivo a Claude (Anthropic),
que devuelve los datos en un formato fijo; el sistema completa el formulario, resalta los campos y adjunta el archivo.
Nunca guarda nada solo: la persona revisa y toca Guardar.

Por defecto usa **Claude en Google Cloud (Vertex AI)** con la cuenta del servidor, facturado en el mismo proyecto:
la cuenta dueña del proyecto lo habilita una vez en Model Garden (Configuración → Lectura de comprobantes con IA
tiene el enlace) y después toca «Probar la lectura». Opcionalmente se puede cargar una clave propia de la API de
Claude (console.anthropic.com); queda en el servidor (colección `privado`, que las reglas no dejan leer desde la
página) y nunca se vuelve a mostrar. Costo aproximado: 1 a 3 centavos de dólar por lectura.

## Desarrollo local

Requiere Node 22 y Java 21 (emuladores).

```bash
npm ci && npm ci --prefix functions
npm test                 # pruebas del servidor
npm run emuladores       # arma public/ y levanta Firebase local en http://127.0.0.1:5000
```

Con los emuladores corriendo, crear usuarios locales y correr la prueba de punta a punta:

```bash
cd functions && FIREBASE_PROJECT=demo-salagroup GCLOUD_PROJECT=demo-salagroup FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 CLAVE_INICIAL=Provisoria2026x node scripts/usuarios-iniciales.js
```

```bash
CLAVE_INICIAL=Provisoria2026x DATOS=/ruta/salagroup-datos.json npm run e2e
```

Prueba de los nueve perfiles (usuarios y registros inventados, solo en el emulador):

```bash
npm run perfiles:sembrar && npm run perfiles
```

Prueba integral de los 25 puntos del plan de pruebas (vacía el emulador y usa datos inventados; ver [docs/pruebas.md](docs/pruebas.md)):

```bash
NODE_PATH=$(npm root -g) npm run integral
```

Control de integridad de los datos cargados (solo lectura; sirve contra el emulador o contra el sitio publicado):

```bash
SITIO=… USUARIO=… CL=… NODE_PATH=$(npm root -g) npm run integridad
```

Rendimiento y resultados (solo lectura; ver [docs/rendimiento.md](docs/rendimiento.md)):

```bash
SITIO=… USUARIO=… CL=… npm run medir                  # carga, ingreso, lecturas y cambio de sección
SITIO=… USUARIO=… CL=… npm run resultados -- foto.json # foto de todos los cálculos, para comparar antes y después
```

## Manual de usuario

El manual está en [docs/manual/](docs/manual/) (PDF). Se arma solo, a partir del sistema: `tools/manual/` carga datos de
ejemplo **inventados** en el emulador, recorre las pantallas, toma las capturas y compone el PDF con los textos de
`tools/manual/contenido/`. Para rehacerlo después de un cambio, con los emuladores corriendo (`npm run emuladores`, vacíos):

```bash
export NODE_PATH=$(npm root -g)
npm run manual:datos      # usuarios, planillas y registros de ejemplo, cargados por los formularios (unos 5 minutos)
npm run manual:capturas   # las 111 capturas, en docs/manual/capturas (unos 12 minutos; la carpeta no se sube)
npm run manual            # arma docs/manual/Manual de usuario - ERP Sala Group.pdf
```

La tapa y el pie indican la compilación del sistema a la que corresponde. Cambiar textos del manual no publica el sitio.

## Respaldos

- Automático: todos los días a las 03:17 (Buenos Aires) el servidor guarda una copia completa de registros y planillas,
  comprimida, en el depósito del proyecto (`respaldos/json/`), con 30 días de retención.
- Manual: Configuración → Usuarios y sistema → *Hacer un respaldo ahora*, *Bajar el último respaldo* o *Descargar copia completa (JSON)*.
- Restaurar: Configuración → Usuarios y sistema → *Importar datos* con el archivo bajado. Repone lo que falta sin duplicar.
- El paso a paso de publicación, vuelta atrás y recuperación está en [docs/despliegue-y-recuperacion.md](docs/despliegue-y-recuperacion.md).

## Documentación

| Documento | Contenido |
|---|---|
| [docs/auditoria-inicial.md](docs/auditoria-inicial.md) | Diagnóstico de los dos sistemas antes de unificarlos |
| [docs/modificaciones.md](docs/modificaciones.md) | Cambios por etapa, fórmulas modificadas e inventario de funciones |
| [docs/pruebas.md](docs/pruebas.md) | Plan de pruebas de 25 puntos y resultados |
| [docs/permisos.md](docs/permisos.md) | Qué lee y qué carga cada perfil |
| [docs/resumen-gsala.md](docs/resumen-gsala.md) | Resumen de solo lectura que el ERP le entrega a GSala Finanzas |
| [docs/deuda-bancaria.md](docs/deuda-bancaria.md) | Histórico: legajo de préstamos y líneas (retirado en la fase 2; se lleva en GSala Finanzas) |
| [docs/rendimiento.md](docs/rendimiento.md) | Mediciones de carga y con volumen |
| [docs/despliegue-y-recuperacion.md](docs/despliegue-y-recuperacion.md) | Publicación, vuelta atrás y recuperación de datos |
| [docs/manual/](docs/manual/) | Manual de usuario en PDF, con capturas del sistema definitivo |
| [docs/sistema-de-diseno.md](docs/sistema-de-diseno.md) | Colores, tipografía y componentes |
