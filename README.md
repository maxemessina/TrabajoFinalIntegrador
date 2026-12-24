# Portal de Gestión para Profesionales de la Salud

Trabajo Final Integrador — Grupo 28: Máximo Messina, Priscila Arrimada y Valentina Guerrieri.

Portal para buscar profesionales por zona y especialidad, gestionar turnos y acompañar la atención de pacientes. La aplicación persistente conecta un frontend React con una API y PostgreSQL.

## Estructura

- `backend/`: API con Node.js, TypeScript y Express; ver su [guía](backend/README.md).
- `frontend/`: aplicación React y TypeScript; ver su [guía](frontend/README.md).
- `docs/`: [modelo de datos](docs/DER.md), diagrama editable [draw.io](docs/DER-final.drawio) y exportaciones [PDF](docs/DER-final.pdf) y [SVG](docs/DER-final.svg), [contrato API v1](docs/contrato-api.md) y [guía de demostración](docs/Guia-agenda-y-demostracion.md).
- `postman/`: [colección y guía para la API persistente](postman/PGSI-40-README.md), y colecciones para el perfil mock.

El sistema incluye autenticación con roles, pacientes, directorio, agenda, turnos, fichas, administración, métricas y notificaciones. El backend persistente escribe en PostgreSQL. Existe además un perfil mock aislado con datos ficticios en memoria.

## Alcance y seguridad

La autenticación persistente usa JWT y roles; reCAPTCHA, verificación de correo y notificaciones pueden habilitarse mediante configuración. Las búsquedas, exportaciones y métricas disponibles se describen en las guías de cada componente. Las capturas del prototipo identificadas como mock documentan recorridos históricos y no prueban el despliegue persistente.

El repositorio es público: utilizar datos ficticios y no versionar datos de pacientes ni credenciales. El sistema no sustituye una revisión legal y de seguridad para uso sanitario real; se requieren políticas de auditoría clínica, retención y privacidad.

## Preparación local

1. Instalar Git y Node.js `^22.18.0 || >=24` con npm. Para el perfil persistente se necesita una base PostgreSQL propia o autorizada.
2. Clonar el repositorio y entrar en él:

   ```sh
   git clone https://github.com/maxemessina/TrabajoFinalIntegrador.git
   cd TrabajoFinalIntegrador
   ```

3. Crear el archivo local del backend sin sobrescribir una configuración existente. En PowerShell, desde la raíz:

   ```powershell
   if (-not (Test-Path .env.compartida.local)) {
       Copy-Item sample.env .env.compartida.local
   } else {
       Write-Output 'El archivo ya existe; revisalo antes de cambiarlo.'
   }
   ```

4. El ejemplo usa el perfil mock. Para PostgreSQL, configurar `API_MODE=database`, `DATABASE_URL` y `JWT_SECRET` propios, aplicar las migraciones y configurar `frontend/.env` con `VITE_API_MODE=database`. Seguir el [inicio persistente](backend/README.md#inicio-local-de-integración-persistente) y la [guía del frontend](frontend/README.md). No subir archivos de entorno ni credenciales.

## Uso del prototipo

Las cuentas demo del mock son `paciente@ejemplo.invalid`, `profesional@ejemplo.invalid` y `admin@ejemplo.invalid`, todas con contraseña `Demo123456`. Son exclusivamente ficticias y no sirven en el backend persistente.

- **Directorio:** desde Profesionales se puede buscar por nombre, filtrar por zona y especialidad, ordenar y recorrer las páginas. El perfil muestra datos públicos y trabajos visibles; desde el directorio o el perfil se puede iniciar una reserva. El listado permite imprimir o guardar PDF y exportar XLSX.
- **Administración:** con la cuenta administradora, el menú Gestionar permite administrar zonas, especialidades, profesionales, trabajos y usuarios. En Dashboard se seleccionan fechas y, opcionalmente, un profesional para consultar ocupación, ausentismo y tráfico, e imprimir o exportar los resultados. El tráfico del mock son eventos ficticios, no visitas reales ni canales de origen.
- **Turnos y atención:** el paciente reserva desde el directorio y consulta, reprograma o cancela sus turnos en Mis turnos. El profesional gestiona horarios y bloqueos en Disponibilidad, atiende sus reservas en Mi agenda y consulta fichas y notas en Historial clínico. Las notas vinculadas a un turno requieren que esté atendido y corresponda al paciente y profesional de la ficha.

Los cambios del mock se guardan solo en memoria y se pierden al reiniciar. Para reglas, permisos, ejemplos y limitaciones, consultar el [README del frontend](frontend/README.md), el [README del backend](backend/README.md) y el [contrato API](docs/contrato-api.md).

## Aplicación persistente

El [inicio local de integración](backend/README.md#inicio-local-de-integración-persistente) explica la configuración, migraciones y datos ficticios. Las pruebas automatizadas deben usar una base exclusiva, nunca la base compartida o de despliegue. Los datos se conservan al reiniciar mientras la base persista.

Para conectar instancias locales a una base del equipo, consultar la [guía de base compartida](docs/integracion-base-compartida.md).

## Despliegue de la aplicación persistente

El frontend estático y la API son servicios separados. Sus URLs y credenciales de evaluación se proporcionan por los canales acordados; no se incluyen secretos en Git. La rama y el commit efectivos de cada servicio deben comprobarse en el proveedor y coincidir con la versión liberada.

- **API:** raíz `backend`, Node.js `^22.18.0 || >=24`, build `npm ci --include=dev && npm run build` y arranque `npm run db:migrate && npm start`. Configurar `NODE_ENV=production`, `API_MODE=database`, `DATABASE_URL`, `JWT_SECRET` y `CORS_ORIGIN`; el proveedor asigna `PORT`. La URL PostgreSQL debe usar conexión cifrada y verificación de certificado conforme al proveedor. `/api/v1/health` comprueba el proceso, no la base.
- **Frontend:** raíz `frontend`, build `npm ci --include=dev && npm run build`, publicar `dist`. Configurar `VITE_API_BASE_URL` con la URL HTTPS de la API y `/api/v1`, y `VITE_API_MODE=database` antes del build. Las rutas de navegación deben servir `index.html`.
- `CORS_ORIGIN` debe coincidir con el origen HTTPS exacto del frontend, sin ruta ni barra final. Las variables `VITE_` son públicas y se incorporan al build.
- Para registro y recuperación con correo real, configurar de forma coordinada reCAPTCHA y Resend según las guías de [backend](backend/README.md#recaptcha-pgsi-31) y [frontend](frontend/README.md#recaptcha-de-registro-e-inicio-de-sesión). El envío de notificaciones automáticas requiere configuración adicional y autorización previa.

Antes de habilitar envíos automáticos, revisar la cola y sus destinatarios y asegurar que el proceso consumidor permanezca activo; una instancia que se duerme puede demorar recordatorios. Verificar conectividad, migraciones, acceso por rol, persistencia tras reinicio y entrega de correo en el entorno utilizado. Proteger los respaldos y comprobar su restauración en una base aislada antes de depender de ellos.

Para revertir una publicación, identificar primero el commit estable y verificar su compatibilidad con el esquema y los datos actuales. Las migraciones no ofrecen reversión automática: no restaurar ni reemplazar la base sin evaluar la pérdida de escrituras posteriores, disponer de un respaldo comprobado y coordinar una ventana de mantenimiento. Si la verificación de correo está activa, considerar las cuentas pendientes antes de volver a un frontend anterior.

## Colección Postman del prototipo

Importar [Portal-Salud-Prototipo.postman_collection.json](postman/Portal-Salud-Prototipo.postman_collection.json) en Postman y ejecutar las carpetas en orden contra una instancia mock local recién iniciada, siguiendo el [README del backend](backend/README.md). La variable `base_url` usa `http://127.0.0.1:3417/api/v1`; cambiarla si el puerto local es distinto. El runner obtiene tokens ficticios por rol, genera una cuenta para probar recuperación y ejecuta verificaciones de respuestas y permisos.

La colección modifica datos simulados y al final oculta el profesional demo. No ejecutarla contra Render compartido, producción ni PostgreSQL. Reiniciar el backend mock antes de repetirla; los datos en memoria se pierden al reiniciar. No exportar ni compartir los valores de tokens generados durante una ejecución. Los archivos en `postman/collections/` contienen las solicitudes individuales; el JSON es el archivo consolidado para importar y entregar.

## Preparación del despliegue del prototipo

El frontend y la API mock pueden desplegarse como servicios separados. Esta sección describe únicamente el perfil histórico en memoria; para PostgreSQL usar la sección de aplicación persistente.

### Alcance y precauciones

La API del prototipo usa `API_MODE=mock`: los datos y sesiones viven en memoria, son compartidos por quienes usen la misma instancia y se pierden al reiniciarla. Usar una única instancia para evitar que las solicitudes de una sesión lleguen a memorias distintas. No conectar PostgreSQL ni cargar datos reales; el mock no ofrece seguridad productiva, sus cuentas demo y buzón de recuperación son ficticios y no deben utilizarse para información sensible. Una publicación pública queda accesible a terceros.

`npm run start:mock` es el arranque específico del prototipo: requiere `API_MODE=mock` y rechaza `DATABASE_URL` con contenido antes de iniciar la API. El arranque normal `npm start` permanece disponible para la aplicación final y no debe usarse como sustituto de esta protección en el prototipo.

### API mock

Configurar un servicio Node.js con raíz de trabajo `backend`, Node.js `^22.18.0 || >=24`, instalación `npm ci --include=dev`, compilación `npm run build` y arranque `npm run start:mock`. El proveedor debe mantener disponible la carpeta compilada y las dependencias de ejecución entre compilación y arranque. No ejecutar migraciones ni seeds.

Configurar estas variables en el servicio:

| Variable | Valor para el prototipo |
| --- | --- |
| `NODE_ENV` | `production` |
| `API_MODE` | `mock` |
| `DATABASE_URL` | Ausente o vacía |
| `CORS_ORIGIN` | Origen HTTPS exacto del frontend, por ejemplo `https://portal.example`, sin ruta ni barra final |
| `PORT` | Puerto asignado por el proveedor; si no lo asigna, el servidor usa `3000` |

No es necesario `JWT_SECRET` para el mock. No agregar credenciales de PostgreSQL, secretos ni datos reales. Configurar el health check en `/api/v1/health`, que devuelve `{"data":{"status":"ok"}}`; health por sí solo **no** demuestra que el modo mock esté activo. Verificar el comando y las variables efectivas del servicio y probar el inicio de sesión demo.

### Frontend

Configurar un sitio estático con raíz de trabajo `frontend`, Node.js `^22.18.0 || >=24`, instalación `npm ci --include=dev`, compilación `npm run build` y directorio publicado `dist`. Configurar **antes de compilar**:

| Variable | Valor para el prototipo |
| --- | --- |
| `VITE_API_BASE_URL` | URL HTTPS pública de la API, incluida la ruta `/api/v1`, por ejemplo `https://api.example/api/v1` |
| `VITE_API_MODE` | `mock` |

Las variables `VITE_` se incorporan al build y son públicas: no colocar secretos. Si cambia la URL de la API o el modo, recompilar y volver a publicar. Configurar el proveedor para servir `index.html` en rutas de navegación del frontend, por ejemplo `/login` o `/pacientes`, sin reemplazar archivos estáticos inexistentes por HTML. `npm run preview` sirve solo para comprobar localmente el build, no como servidor público de producción.

El origen exacto del sitio publicado debe coincidir con `CORS_ORIGIN` de la API, incluido el esquema y el puerto si corresponde. Si el proveedor cambia el dominio, actualizar CORS y volver a comprobar. HTTPS en ambos servicios evita contenido mixto en el navegador.


## Ramas y contribuciones

- `main` es la rama prevista para la versión liberada; `dev`, para integración. Verificar la revisión efectiva del despliegue en el proveedor.
- La integración de `dev` en `main` se realiza mediante PR para una liberación.
- El trabajo se organiza en el [tablero de Jira](https://messinamaximo.atlassian.net/jira/software/projects/PGSI/boards/2/backlog).

## Integración continua

GitHub Actions comprueba la estructura inicial, que los archivos `.env` estén ignorados y no versionados, y los errores de espacios del último commit en pushes y PR hacia `dev` o `main`. Ejecuta lint, compilación y pruebas del frontend, incluidas pruebas de integración con el mock y de sus clientes de identidad y pacientes contra PostgreSQL temporal; también ejecuta lint, compilación, verificación de tipos y pruebas del backend, además de migraciones y pruebas de base.
