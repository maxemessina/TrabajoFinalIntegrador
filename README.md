# Portal de Gestión para Profesionales de la Salud

Trabajo Final Integrador — Grupo 28: Máximo Messina, Priscila Arrimada y Valentina Guerrieri.

Portal para buscar profesionales por zona y especialidad, gestionar turnos y acompañar la atención de pacientes.

## Estructura

- `backend/`: base de la API con Node.js, TypeScript y Express; ver [instrucciones de instalación y ejecución](backend/README.md).
- `frontend/`: base de la aplicación React y TypeScript; ver [instrucciones de instalación y ejecución](frontend/README.md).
- `docs/`: documentación compartida, [DER editable](docs/DER.md) y exportaciones [PDF](docs/DER.pdf)/[SVG](docs/DER.svg), [contrato API v1 propuesto](docs/contrato-api.md) y [evidencia del prototipo de agenda](docs/evidencia-prototipo-agenda.md).
- `postman/`: colecciones y solicitudes para probar la API. `PGSI-7.json` cubre catálogos y profesionales; `PGSI-11.json`, usuarios y métricas; `PGSI-29-agenda.json`, agenda, turnos e historia clínica mock.
- [DER.md](docs/DER.md): fuente editable de la propuesta de modelo de datos PostgreSQL; entregar el PDF o SVG como archivo visual.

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

   No subir `.env` ni credenciales al repositorio. Seguir las instrucciones del [backend](backend/README.md) y del [frontend](frontend/README.md) para instalarlos, iniciarlos y ejecutar sus comprobaciones. Para probar los flujos con datos ficticios es necesario iniciar ambos servicios con la configuración mock.

## Uso del prototipo

Las cuentas demo del mock son `paciente@ejemplo.invalid`, `profesional@ejemplo.invalid` y `admin@ejemplo.invalid`, todas con contraseña `Demo123456`. Son exclusivamente ficticias y no sirven en el backend persistente.

- **Directorio:** desde Profesionales se puede buscar por nombre, filtrar por zona y especialidad, ordenar y recorrer las páginas. El perfil muestra datos públicos y trabajos visibles; desde el directorio o el perfil se puede iniciar una reserva. El listado permite imprimir o guardar PDF y exportar XLSX.
- **Administración:** con la cuenta administradora, el menú Gestionar permite administrar zonas, especialidades, profesionales, trabajos y usuarios. En Dashboard se seleccionan fechas y, opcionalmente, un profesional para consultar ocupación, ausentismo y tráfico, e imprimir o exportar los resultados. El tráfico del mock son eventos ficticios, no visitas reales ni canales de origen.
- **Turnos y atención:** el paciente reserva desde el directorio y consulta, reprograma o cancela sus turnos en Mis turnos. El profesional gestiona horarios y bloqueos en Disponibilidad, atiende sus reservas en Mi agenda y consulta fichas y notas en Historial clínico. Las notas vinculadas a un turno requieren que esté atendido y corresponda al paciente y profesional de la ficha.

Los cambios del mock se guardan solo en memoria y se pierden al reiniciar. La agenda y disponibilidad del frontend todavía utilizan el profesional demo fijo; no representan una integración general para múltiples profesionales. Para reglas, permisos, ejemplos y limitaciones, consultar el [README del frontend](frontend/README.md), el [README del backend](backend/README.md) y el [contrato API](docs/contrato-api.md).

## Backend persistente para la entrega final

El backend con PostgreSQL está en desarrollo y **no es el perfil de evaluación del prototipo**. Su [inicio local de integración](backend/README.md#inicio-local-de-integración-persistente) explica la configuración, migraciones y datos ficticios. Requiere `API_MODE=database`, una base PostgreSQL y un `JWT_SECRET` propios; nunca usar credenciales reales en el repositorio ni apuntar las pruebas a una base de producción. Las URLs locales no son un entorno compartido publicado. La integración completa con el frontend y el despliegue final siguen pendientes.

Para conectar instancias locales a la base del equipo en Render, consultar la [guía provisional de base compartida](docs/integracion-base-compartida.md).

## Colección Postman del prototipo

Importar [Portal-Salud-Prototipo.postman_collection.json](postman/Portal-Salud-Prototipo.postman_collection.json) en Postman y ejecutar las carpetas en orden contra una instancia mock local recién iniciada, siguiendo el [README del backend](backend/README.md). La variable `base_url` usa `http://127.0.0.1:3417/api/v1`; cambiarla si el puerto local es distinto. El runner obtiene tokens ficticios por rol, genera una cuenta para probar recuperación y ejecuta verificaciones de respuestas y permisos.

La colección modifica datos simulados y al final oculta el profesional demo. No ejecutarla contra Render compartido, producción ni PostgreSQL. Reiniciar el backend mock antes de repetirla; los datos en memoria se pierden al reiniciar. No exportar ni compartir los valores de tokens generados durante una ejecución. Los archivos en `postman/collections/` contienen las solicitudes individuales; el JSON es el archivo consolidado para importar y entregar.

## Preparación del despliegue del prototipo

El frontend y la API mock del prototipo se despliegan como servicios separados en Render; las URLs públicas se informan en la plantilla de entrega. Verificar que la versión publicada coincida con la rama entregada y que la navegación y la conexión entre servicios funcionen. El despliegue de la aplicación persistente corresponde a la entrega final.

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

GitHub Actions comprueba la estructura inicial, que los archivos `.env` estén ignorados y no versionados, y los errores de espacios del último commit en pushes y PR hacia `dev` o `main`. Ejecuta lint, compilación y pruebas del frontend, incluidas pruebas de integración con el mock y de sus clientes de identidad y pacientes contra PostgreSQL temporal; también ejecuta lint, compilación, verificación de tipos y pruebas del backend, además de migraciones y pruebas de base.
