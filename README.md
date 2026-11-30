# Portal de Gestión para Profesionales de la Salud

Trabajo Final Integrador — Grupo 28: Máximo Messina, Priscila Arrimada y Valentina Guerrieri.

Portal para buscar profesionales por zona y especialidad, gestionar turnos y acompañar la atención de pacientes.

## Estructura

- `backend/`: base de la API con Node.js, TypeScript y Express; ver [instrucciones de instalación y ejecución](backend/README.md).
- `frontend/`: base de la aplicación React y TypeScript; ver [instrucciones de instalación y ejecución](frontend/README.md).
- `docs/`: documentación compartida, [DER editable](docs/DER.md) y exportaciones [PDF](docs/DER.pdf)/[SVG](docs/DER.svg), [contrato API v1 propuesto](docs/contrato-api.md) y [evidencia del prototipo de agenda](docs/evidencia-prototipo-agenda.md).
- `postman/`: colecciones JSON con datos ficticios. `PGSI-7.json` cubre catálogos y profesionales; `PGSI-11.json`, usuarios y métricas; `PGSI-29-agenda.json`, agenda, turnos e historia clínica mock.
- [DER.md](docs/DER.md): fuente editable del modelo de datos PostgreSQL; entregar el PDF o SVG como archivo visual.

El backend incluye autenticación, pacientes, directorio, agenda, turnos, fichas, administración y parte de las notificaciones con PostgreSQL y Sequelize. El frontend cuenta con una base navegable y flujos de identidad conectados a la API mock, incluido el restablecimiento de contraseña por el buzón ficticio; los módulos de entidades siguen pendientes. El backend persistente corresponde al desarrollo de la aplicación final: sus operaciones pueden escribir en PostgreSQL.

## Alcance por entrega

- **Prototipo (30/11):** frontend navegable y API con datos ficticios y respuestas mock, sin movimientos en la base. El perfil aislado de [PGSI-29](https://messinamaximo.atlassian.net/browse/PGSI-29) está en desarrollo: simula identidad, usuarios, pacientes, catálogos, profesionales, agenda, turnos, fichas y métricas. Activarlo como indica el [README del backend](backend/README.md). Dejar `DATABASE_URL` vacía sin activar ese perfil solo ofrece health, no es un modo mock. El frontend debe consumir el mismo contrato de respuestas que se utilizará para la aplicación final.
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

## Ramas y contribuciones

- `main` corresponde a producción; `dev`, a integración de desarrollo. Ambas están protegidas y requieren una aprobación de PR.
- Crear una rama identificable desde `dev`, por ejemplo `feature/pgsi-1-messina`, y abrir un PR hacia `dev`. Mantener los cambios de cada integrante identificables.
- La integración de `dev` en `main` se realiza mediante PR para una liberación.
- El trabajo se organiza en el [tablero de Jira](https://messinamaximo.atlassian.net/jira/software/projects/PGSI/boards/2/backlog).

## Integración continua

GitHub Actions comprueba la estructura inicial, que los archivos `.env` estén ignorados y no versionados, y los errores de espacios del último commit en pushes y PR hacia `dev` o `main`. También instala las dependencias del backend y ejecuta lint, compilación, verificación de tipos, pruebas y migraciones contra PostgreSQL temporal.
