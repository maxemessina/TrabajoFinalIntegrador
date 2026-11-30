# Portal de Gestión para Profesionales de la Salud

Trabajo Final Integrador — Grupo 28: Máximo Messina, Priscila Arrimada y Valentina Guerrieri.

Portal para buscar profesionales por zona y especialidad, gestionar turnos y acompañar la atención de pacientes.

## Estructura

- `backend/`: base de la API con Node.js, TypeScript y Express; ver [instrucciones de instalación y ejecución](backend/README.md).
- `frontend/`: base de la aplicación React y TypeScript; ver [instrucciones de instalación y ejecución](frontend/README.md).
- `docs/`: documentación compartida y [contrato API v1 propuesto](docs/contrato-api.md).
- `postman/`: solicitudes y colección exportada para probar la API mock del prototipo.
- [DER.md](docs/DER.md): propuesta de modelo de datos para PostgreSQL.

El backend incluye autenticación, pacientes, directorio, agenda, turnos, fichas, administración y parte de las notificaciones con PostgreSQL y Sequelize. El frontend es navegable y utiliza la API mock para identidad y los módulos del prototipo, incluido el restablecimiento de contraseña por el buzón ficticio. El backend persistente corresponde al desarrollo de la aplicación final: sus operaciones pueden escribir en PostgreSQL.

## Alcance por entrega

- **Prototipo (30/11):** frontend navegable y API con datos ficticios y respuestas mock, sin movimientos en la base. El perfil aislado de [PGSI-29](https://messinamaximo.atlassian.net/browse/PGSI-29) simula identidad, usuarios, pacientes, catálogos, profesionales, agenda, turnos, fichas y métricas. Activarlo como indica el [README del backend](backend/README.md). Dejar `DATABASE_URL` vacía sin activar ese perfil solo ofrece health, no es un modo mock. El frontend debe consumir el mismo contrato de respuestas que se utilizará para la aplicación final.
- **Entrega final (antes del 08/02/2027 para aprobación directa):** frontend conectado al backend con lectura y escritura en PostgreSQL, JWT y roles. Además quedan pendientes, entre otros, reCAPTCHA en login y registro, correo de registro y recuperación, búsquedas con debounce, exportación PDF y XLSX/CSV por entidad, pruebas de componentes/E2E, gráfico estadístico y despliegue desde `main`.

El trabajo de persistencia y lógica real ya realizado se conserva para la entrega final; no sustituye al perfil mock del prototipo. Hay que preservar la rama del prototipo antes de continuar con la versión productiva.

El repositorio es público: utilizar únicamente datos ficticios y no versionar datos de pacientes ni credenciales.

## Preparación local

1. Instalar Git y Node.js con npm. PostgreSQL solo es necesario para el backend persistente, no para el prototipo mock.
2. Clonar el repositorio y entrar en él:

   ```sh
   git clone https://github.com/maxemessina/TrabajoFinalIntegrador.git
   cd TrabajoFinalIntegrador
   ```

3. Copiar `sample.env` a `.env` y ajustar la configuración local si es necesario. En PowerShell:

   ```powershell
   Copy-Item sample.env .env
   ```

   No subir `.env` ni credenciales al repositorio. Seguir las instrucciones del [backend](backend/README.md) y del [frontend](frontend/README.md) para instalarlos, iniciarlos y ejecutar sus comprobaciones. No se necesita iniciar el backend para navegar la base del frontend.

## Colección Postman del prototipo

Importar [Portal-Salud-Prototipo.postman_collection.json](postman/Portal-Salud-Prototipo.postman_collection.json) en Postman y ejecutar las carpetas en orden contra una instancia mock local recién iniciada, siguiendo el [README del backend](backend/README.md). La variable `base_url` usa `http://127.0.0.1:3417/api/v1`; cambiarla si el puerto local es distinto. El runner obtiene tokens ficticios por rol, genera una cuenta para probar recuperación y ejecuta verificaciones de respuestas y permisos.

La colección modifica datos simulados y al final oculta el profesional demo. No ejecutarla contra Render compartido, producción ni PostgreSQL. Reiniciar el backend mock antes de repetirla; los datos en memoria se pierden al reiniciar. No exportar ni compartir los valores de tokens generados durante una ejecución. Los archivos en `postman/collections/` contienen las solicitudes individuales; el JSON es el archivo consolidado para importar y entregar.

## Preparación del despliegue del prototipo

Esta guía prepara dos servicios para PGSI-20, sin elegir proveedor ni afirmar que ya están publicados. La aceptación del prototipo requiere comprobar las URLs públicas, la navegación y la conexión entre ambos servicios después de integrar los módulos pendientes. El despliegue de la aplicación persistente corresponde a la entrega final.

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

- `main` corresponde a producción; `dev`, a integración de desarrollo. Ambas están protegidas y requieren una aprobación de PR.
- La integración de `dev` en `main` se realiza mediante PR para una liberación.
- El trabajo se organiza en el [tablero de Jira](https://messinamaximo.atlassian.net/jira/software/projects/PGSI/boards/2/backlog).

## Integración continua

GitHub Actions comprueba la estructura inicial, que los archivos `.env` estén ignorados y no versionados, y los errores de espacios del último commit en pushes y PR hacia `dev` o `main`. También instala las dependencias del backend y ejecuta lint, compilación, verificación de tipos, pruebas y migraciones contra PostgreSQL temporal.
