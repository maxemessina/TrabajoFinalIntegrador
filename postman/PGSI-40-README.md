# PGSI-40 — Colección Postman para API persistente PostgreSQL

## Entregables

- `PGSI-40-API-Persistente.postman_collection.json`: colección importable de Postman.
- `PGSI-40-PostgreSQL-Integracion.postman_environment.json`: entorno local de integración.
- Los archivos YAML de esta carpeta conservan la definición organizada por módulos utilizada durante el trabajo.

## Requisitos previos

1. Tener Node.js y acceso a PostgreSQL; Docker es opcional.
2. Levantar la base PostgreSQL aislada de integración y cargar los datos ficticios del proyecto.
3. Iniciar el backend apuntando al archivo local `.env.integracion.local`. Para ejecutar los logins de la colección sin CAPTCHA, configurar `RECAPTCHA_ENABLED=false` y `EMAIL_VERIFICATION_REQUIRED=false` en ese entorno aislado.
4. No utilizar esta colección contra producción ni contra el entorno desplegado.

## Configuración local

Desde la raíz del repositorio, en PowerShell:

```powershell
$env:DOTENV_CONFIG_PATH = (Resolve-Path .env.integracion.local).Path
$env:PORT = "3002"
npm --prefix backend run dev
```

Mantener ese proceso activo. La colección utiliza `http://localhost:3002` como base URL.

En Postman:

1. Importar el archivo de colección y el archivo de entorno JSON.
2. Seleccionar el entorno **PGSI-40 - PostgreSQL Integración local**.
3. Completar localmente las variables de contraseña con la clave de integración definida en `.env.integracion.local`. No guardar contraseñas ni tokens en el repositorio ni compartirlos.
4. Ejecutar primero los tres requests de login (administrador, paciente y profesional). Los scripts de la colección guardan los tokens en el entorno.
5. Ejecutar luego los módulos de pacientes, profesionales/catálogos, agenda, turnos, historial clínico, métricas y permisos.

## Alcance y comprobaciones

La colección cubre salud y autenticación, identidad, pacientes, profesionales y catálogos, agenda y disponibilidad, turnos, historial clínico, métricas y controles de autorización.

Se verificaron respuestas satisfactorias y de control de acceso, incluyendo respuestas `200`, `401` y `403`. La consulta de tráfico devuelve `503 SERVICE_UNAVAILABLE` porque la captura de visitas está deshabilitada en esta configuración.

También se verificó persistencia creando un turno ficticio mediante la API y recuperándolo posteriormente mediante su identificador. La prueba se realizó sobre la base aislada de integración.

## Solicitudes que modifican datos y precauciones

La colección de verificación entregada está diseñada principalmente para lectura. Los requests de login no modifican datos de negocio. La prueba de persistencia (alta de turno) se realizó como evidencia controlada y no debe repetirse indiscriminadamente: crea un turno reservado en la base de integración.

No ejecutar requests de alta, modificación o eliminación de otras colecciones del repositorio contra producción. Antes de probar operaciones mutantes, confirmar que el backend apunta a la base aislada y utilizar exclusivamente datos ficticios.

## Integraciones externas y limitaciones

- El envío de correo está simulado en el entorno local; no se envían correos reales.
- La verificación/reenvío que depende de CAPTCHA puede responder `503` si el verificador externo no está configurado.
- La captura de visitas/tráfico está deshabilitada y su endpoint responde `503`.

## Seguridad

El environment contiene variables para credenciales y tokens, pero sus valores sensibles deben completarse localmente. No versionar archivos `.env`, contraseñas, tokens ni datos reales de pacientes.

## Evidencia y entrega

Las pruebas de respuestas, permisos y persistencia se documentaron en la tarea Jira **PGSI-40**. Los dos archivos JSON importables están junto a este README.
