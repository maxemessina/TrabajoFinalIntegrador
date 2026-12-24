# Backend

API con Node.js, TypeScript, Express y Sequelize. Incluye persistencia PostgreSQL, autenticación, recursos de dominio y un seed demo opcional. El prototipo dispone de un perfil mock aislado sin escrituras en PostgreSQL.

## Arquitectura

```text
backend/
  src/
    app.ts                 Aplicación y montaje de rutas y middlewares
    server.ts              Arranque HTTP
    config.ts              Variables de entorno
    models/                Modelos y asociaciones Sequelize
    routes/                Endpoints HTTP
    schemas/               Validación estricta de solicitudes
    services/              Lógica de autenticación y servicios compartidos
    middleware/            Middlewares compartidos
    database/
      connection.ts        Configuración de Sequelize para PostgreSQL
      check.ts             Comprobación explícita de conectividad
      migrate.ts           Comando para aplicar migraciones
      migrator.ts          Registro y ejecución de migraciones
      migrations/          Migraciones PostgreSQL
      seeders/             Datos de demostración opcionales
  tests/
    unit/                  Pruebas unitarias
    integration/           Pruebas HTTP y de integración
    database/              Pruebas con PostgreSQL aislado
```

Las rutas validan las solicitudes mediante esquemas y delegan la lógica a los servicios. Los archivos de rutas utilizan el sufijo `.routes.ts`; modelos y servicios, `.ts`; esquemas, `.schema.ts`. Si una ruta necesita un controlador separado, podrá agregarse sin obligar a usarlo en todas. Las carpetas vacías contienen `.gitkeep`, no código funcional.

Las migraciones son la fuente de verdad del esquema; los modelos deben reflejarlas, según el [DER](../docs/DER.md).

## Instalación y ejecución

Requiere Node.js 22.18 o superior dentro de la versión 22, o Node.js 24 o superior, y npm. Desde la raíz, crear el archivo local solo si todavía no existe; el ejemplo habilita el perfil mock:

```powershell
if (-not (Test-Path .env.compartida.local)) {
    Copy-Item sample.env .env.compartida.local
} else {
    Write-Output 'El archivo ya existe; revisalo antes de cambiarlo.'
}
```

Antes de continuar, revisar el archivo existente y las variables del entorno: si apuntan a PostgreSQL, el backend usará esa base. Para ejecutar el mock, confirmar `API_MODE=mock` y `DATABASE_URL` vacía. Luego, desde la raíz:

```powershell
cd backend
npm ci
npm run dev
```

`npm run dev` ejecuta TypeScript con recarga automática. Para ejecutar la versión compilada del prototipo, usar `npm run build` y luego `npm run start:mock`. Consultar `http://127.0.0.1:3417/api/v1/health` para verificar que responde con la configuración de ejemplo. Para detenerlo, usar Ctrl+C.

En modo `database`, sin `DATABASE_URL`, el servidor solo ofrece health; las rutas de dominio responden `503 SERVICE_UNAVAILABLE`. Esto no es el perfil mock. Para habilitar la API con persistencia, completar `DATABASE_URL` y `JWT_SECRET`, ejecutar `npm run db:migrate` desde `backend/` y luego iniciar la API. El servidor comprueba la conexión al arrancar.

### Perfil mock del prototipo

El `sample.env` de la raíz configura `API_MODE=mock` y deja `DATABASE_URL` vacía. El servidor rechaza el arranque si ambas están configuradas; no se conecta a PostgreSQL ni requiere `JWT_SECRET`. Iniciar con `npm run dev`. Para conectar el frontend, copiar también `frontend/sample.env` a `frontend/.env` y seguir las instrucciones de arranque del frontend.

Para publicar el prototipo, compilar con `npm run build` e iniciar con `npm run start:mock`: este comando exige explícitamente `API_MODE=mock` y rechaza una base configurada. Consultar la [preparación del despliegue](../README.md#preparación-del-despliegue-del-prototipo).

El mock ofrece registro, inicio de sesión, recuperación, perfil y rutas de usuarios, pacientes, catálogos, profesionales con sus trabajos, agenda, disponibilidad, turnos, fichas con notas y métricas. Ausentismo y ocupación se calculan sobre el estado ficticio en memoria; tráfico usa dos eventos ficticios fechados al iniciar cada instancia y no registra visitas reales. Las cuentas ficticias son `paciente@ejemplo.invalid`, `profesional@ejemplo.invalid` y `admin@ejemplo.invalid`; la contraseña de las tres es `Demo123456`. Son exclusivamente para el mock, no deben utilizarse como cuentas reales.

Las cuentas registradas, el perfil, las sesiones, los tokens de recuperación y el buzón simulado se guardan solo en memoria y se pierden al reiniciar el proceso; las sesiones del mock no sirven en el modo persistente. No envía correos reales. Tras solicitar recuperación, `GET /api/v1/mock/buzon/recuperacion?email=...` permite consultar el token temporal únicamente para cuentas ficticias cuyo correo termina en `@ejemplo.invalid`; la respuesta estándar de `POST /auth/recuperacion` sigue siendo genérica y nunca incluye el token. El buzón y su ruta solo existen en `API_MODE=mock`; cada solicitud nueva invalida instrucciones previas, el token vence a los 30 minutos y desaparece del buzón al usarlo. Para volver al perfil de aplicación final, configurar `API_MODE=database`, `DATABASE_URL` y `JWT_SECRET` propios de ese entorno.

El paciente demo tiene un perfil ficticio y los registros nuevos crean el suyo. El administrador puede listar, crear, editar y dar de baja perfiles y cuentas en memoria; también puede reactivar usuarios y gestionar sus roles. Se protege al último administrador activo y se rechazan bajas o retiros de roles que dejen turnos reservados pendientes. Los pacientes solo acceden a su perfil y los profesionales a pacientes vinculados por turnos.

Los catálogos mock incluyen zonas y especialidades ficticias. Sus consultas públicas muestran solo elementos activos; el administrador puede consultar y modificar todos. El directorio incluye un profesional ficticio asociado a la cuenta profesional demo; su visibilidad pública depende del estado de su cuenta y catálogos. El administrador puede gestionar perfiles y trabajos. Los cambios se guardan en memoria y se pierden al reiniciar.

El profesional demo tiene horarios de lunes a viernes de 09:00 a 13:00 y puede administrar sus horarios y bloqueos en memoria. La disponibilidad descuenta bloqueos y turnos reservados; la reserva, reprogramación y cancelación solo afectan memoria. Los cambios de agenda que afecten reservas se rechazan. El perfil mock no envía confirmaciones ni recordatorios.

El paciente y el profesional demo comparten un turno atendido ficticio del 30/11/2026, una ficha y una nota para mostrar el historial sin esperar una nueva atención. Solo el profesional dueño accede a sus fichas y notas; crear una ficha requiere un turno atendido y las notas no se editan ni eliminan. Usar exclusivamente contenido ficticio.

Por defecto, el backend lee `.env.compartida.local` en la raíz, independientemente del directorio desde donde se inicie. Para elegir otro archivo, establecer `DOTENV_CONFIG_PATH` en el entorno antes de iniciar el comando; una ruta relativa se interpreta desde el directorio de ejecución. Las variables ya presentes en el entorno tienen prioridad. El backend no carga automáticamente un segundo archivo `.env` como respaldo. No compartir archivos de entorno ni incluir datos reales.

La prueba `tests/integration/mock-aislamiento.test.ts`, incluida en `npm test`, ejercita POST, PATCH, PUT y DELETE con dos instancias mock y verifica que no se llamen los métodos de consulta y autenticación de Sequelize. Junto con el rechazo de `DATABASE_URL` en modo mock, comprueba el aislamiento de estos flujos, no el despliegue persistente.

| Variable | Descripción |
| --- | --- |
| `NODE_ENV` | `development`, `test` o `production`; por defecto `development`. |
| `PORT` | Puerto TCP entre 1 y 65535; por defecto `3000`. |
| `CORS_ORIGIN` | Un único origen permitido, sin ruta ni barra final. En desarrollo por defecto es `http://localhost:5173`; en producción es obligatorio configurarlo explícitamente. |
| `API_MODE` | `database` por defecto o `mock` para el prototipo; mock exige `DATABASE_URL` vacía. |
| `DATABASE_URL` | URL PostgreSQL para el modo `database`, migraciones y seeds; en modo `mock` debe estar vacía. |
| `JWT_SECRET` | Secreto aleatorio de al menos 32 bytes para firmar JWT. Se exige al arrancar en modo `database` con `DATABASE_URL`; el mock no lo necesita. |
| `RECAPTCHA_ENABLED` | `true` o `false`; por defecto `false`. |
| `RECAPTCHA_SECRET_KEY`, `RECAPTCHA_EXPECTED_HOSTNAME` | Clave privada y hostname del frontend, requeridos al habilitar reCAPTCHA. |
| `EMAIL_PROVIDER` | `mock` por defecto o `resend` para correo real. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Clave privada y remitente autorizado, requeridos con Resend. |
| `EMAIL_VERIFICATION_REQUIRED` | `true` o `false`; por defecto `false`. Para `true` se necesitan Resend y reCAPTCHA. |
| `NOTIFICATIONS_ENABLED` | `true` o `false`; por defecto `false`. Para `true` se necesitan PostgreSQL y Resend. |
| `DOTENV_CONFIG_PATH` | Opcional; seleccionar el archivo de entorno desde la terminal antes de iniciar el comando. |
| `INTEGRATION_DEMO_PASSWORD` | Solo para cargar el seed de integración en una base aislada. |
| `TEST_DATABASE_URL` | Solo para las pruebas de PostgreSQL, con una base exclusiva de pruebas. |

CORS controla qué respuestas puede leer un navegador desde otro origen; no sustituye autenticación ni autorización.

Generar un secreto local para autenticación desde PowerShell:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Guardar el resultado solo en el archivo local seleccionado o en el entorno privado como `JWT_SECRET`; no usar el valor vacío de `sample.env`, una contraseña humana ni el mismo secreto en distintos entornos.

## Conexión a PostgreSQL

Instalar PostgreSQL 13 o superior con soporte ICU y la extensión `btree_gist` disponible, y crear una base local vacía con un usuario autorizado para crear tablas, índices y la extensión. La migración de catálogos requiere la intercalación `und-x-icu`, disponible en instalaciones PostgreSQL con ICU. En el archivo local seleccionado, completar `DATABASE_URL` con una URL `postgres://` o `postgresql://` que incluya host y nombre de base. Ejemplo de formato, con marcadores que deben reemplazarse localmente:

```text
DATABASE_URL=postgres://USUARIO:CONTRASENA@localhost:5432/portal_salud
```

Codificar los caracteres especiales del usuario o contraseña como componentes de URL. No versionar credenciales reales. Desde `backend/`, ejecutar:

```sh
npm run db:check
```

El comando verifica la conexión con Sequelize y cierra el pool; devuelve un error y código de salida distinto de cero si falla. No crea tablas, migra ni carga datos. Health continúa disponible sin PostgreSQL; con `DATABASE_URL`, la API verifica la conexión antes de ofrecer autenticación.

Para aplicar las migraciones a la base indicada por `DATABASE_URL`:

```sh
npm run db:migrate
```

La primera migración crea `usuarios`, con UUID, timestamps, estado validado y email único sin distinguir mayúsculas. No crea usuarios de demostración. Las migraciones registradas se aplican en orden en una transacción, con bloqueo para evitar ejecuciones simultáneas; su historial queda en `schema_migrations`. Repetir el comando no vuelve a ejecutarlas. Un fallo revierte la aplicación y se informa; si el historial no coincide con esta versión del proyecto, el comando se detiene.

La segunda migración crea `roles` y `usuario_roles` y carga los códigos fijos `paciente`, `profesional` y `administrador`. Un usuario puede tener varios roles, sin asignaciones duplicadas; las referencias restringen el borrado físico de usuarios y roles asignados. Estos códigos son datos del sistema, no usuarios de demostración.

La tercera migración crea `pacientes`: cada perfil pertenece a un usuario distinto y su fecha de nacimiento opcional no puede ser futura según la fecha de la base de datos. No permite borrar físicamente un usuario con perfil de paciente. La tabla por sí sola no asigna el rol; el registro crea usuario, rol y perfil en una transacción.

La cuarta migración crea los catálogos `zonas` y `especialidades`, sin cargarlos todavía. Una zona es única por provincia y nombre y una especialidad por nombre, sin distinguir mayúsculas y minúsculas, incluso con acentos, mediante ICU. Ambas están activas por defecto y pueden desactivarse. Las consultas futuras que busquen estas claves sin distinguir mayúsculas deben usar la misma expresión `lower(campo COLLATE pg_catalog."und-x-icu")`.

La quinta migración crea perfiles de `profesionales`, sus asociaciones con especialidades y sus trabajos. Cada perfil requiere un usuario y una zona, matrícula única y duración positiva; los perfiles y trabajos son invisibles por defecto. La migración no sustituye las validaciones de publicación y permisos de los servicios.

La sexta migración crea `horarios_atencion` y `bloqueos_agenda`, vinculados a profesionales. Valida día semanal, orden de horas y fechas de vigencia, e intervalos de bloqueo; los horarios están activos por defecto. Las tablas por sí solas no calculan disponibilidad: la lógica de agenda y turnos corresponde a los servicios de PGSI-8 y PGSI-9. El motivo del bloqueo es privado.

La séptima migración crea `tokens_recuperacion`, vinculada a usuarios, con hash único, vencimiento y fecha opcional de uso. La tabla no genera ni envía tokens y no valida por sí sola el vencimiento o el uso único; estas reglas corresponden al servicio de recuperación.

La octava migración crea `eventos_visita`: admite visitas anónimas y distingue visitas al inicio de visitas a un perfil profesional. Es solo el esquema; no activa la captura real ni implementa métricas. Antes de registrar visitas deben definirse consentimiento, retención y privacidad. No almacena IP, cookies ni información clínica.

La novena migración crea `turnos` y la extensión `btree_gist` si no existe. Una restricción impide solapar turnos reservados del mismo profesional y permite intervalos contiguos `[inicio, fin)`; los demás estados no ocupan la franja. Esto no sustituye los servicios de PGSI-8 y PGSI-9, que coordinan horarios, bloqueos y turnos y controlan permisos, disponibilidad, transiciones y versiones.

La décima migración crea `notificaciones`, asociadas a un turno y su versión, con tipos y estados restringidos. La unicidad por turno, versión y tipo evita registros duplicados, pero no garantiza entrega exactamente una vez.

La undécima migración crea `fichas_clinicas`, con una ficha por paciente y profesional y referencias que restringen el borrado de ambos perfiles.

La duodécima migración crea `notas_clinicas`. Sus columnas técnicas `paciente_id` y `profesional_id` permiten que claves foráneas compuestas garanticen que la ficha y el turno opcional pertenecen a la misma pareja, y restringen borrar o cambiar sus titulares mientras estén referenciados. El servicio obtiene esos IDs de la ficha, valida la relación de atención y autoriza al profesional dueño. No habilitar edición ni eliminación clínica sin auditoría y política de retención.

Agregar futuras migraciones a `src/database/migrations/` y registrarlas al final de la lista en `src/database/migrator.ts`, con nombres crecientes y únicos. No modificar ni renombrar migraciones ya aplicadas: agregar otra. No usar `sequelize.sync()` para crear el esquema de la aplicación. `defineModels` inicializa los modelos y sus asociaciones para una conexión Sequelize; las respuestas nunca deben exponer `password_hash`.

## Autenticación con PostgreSQL

PGSI-5 implementa `POST /api/v1/auth/registro`, `POST /api/v1/auth/login`, `POST /api/v1/auth/recuperacion`, `POST /api/v1/auth/restablecimiento`, `GET /api/v1/me` y `PATCH /api/v1/me`, según el contrato. El registro público crea solo el rol paciente y el perfil correspondiente dentro de una transacción; no puede autoasignarse roles profesionales o administrador. Los cuerpos rechazan campos desconocidos.

Las contraseñas se guardan mediante `scrypt` con sal aleatoria; nunca se devuelven. Los JWT HS256 duran una hora, requieren `JWT_SECRET` y contienen solo el ID del usuario; cada solicitud autenticada vuelve a comprobar usuario activo y roles vigentes en PostgreSQL. Usar `Authorization: Bearer <access_token>`. Los endpoints futuros deben aplicar `requireAuth` y `requireRoles(...)`; el perfil de paciente o profesional por sí solo no concede permisos.

La recuperación guarda únicamente SHA-256 del token aleatorio, invalida tokens previos y consume el token y actualiza la contraseña en una transacción; vence en 30 minutos. Puede usar Resend o el adaptador mock, que no entrega correo. La recuperación no distingue cuentas existentes en su respuesta. El cierre de sesión de v1 es del lado del cliente: descartar el access token; no revoca uno ya emitido.

En modo `database`, si `DATABASE_URL` no está configurada, las rutas de auth devuelven `503` explícito, sin simular registro o login. Con DB configurada se requiere migrar el esquema y establecer `JWT_SECRET` antes de iniciar la API.

### reCAPTCHA (PGSI-31)

El backend persistente admite verificación de Google reCAPTCHA v2 en `POST /auth/registro` y `POST /auth/login`. Por compatibilidad, está desactivada por defecto y no afecta al perfil mock del prototipo. El frontend persistente incluye el widget; configurar ambos lados de forma coordinada según el [README del frontend](../frontend/README.md#recaptcha-de-registro-e-inicio-de-sesión). Esta configuración parcial no completa la seguridad para producción.

Para probar la API de forma aislada, configurar `RECAPTCHA_ENABLED=true`, `RECAPTCHA_SECRET_KEY` con la clave privada y `RECAPTCHA_EXPECTED_HOSTNAME` con el hostname exacto del frontend, sin esquema ni puerto. Guardar la clave privada solo en variables de entorno o `.env` ignorado, nunca en Git ni en el frontend. Si falta o es inválida la configuración, el backend no arranca. El cliente debe enviar `captcha_token` en cada registro y login: falta o token inválido/expirado devuelve `400`; un fallo de Google o una respuesta inesperada devuelve `503`, sin exponer claves ni tokens. La verificación usa HTTPS, timeout y exige el hostname configurado. Cada token es de un solo uso y debe renovarse tras un intento.

El verificador, las rutas y el widget se prueban con dobles, sin llamar a Google ni necesitar claves reales. El reenvío del código de registro también requiere un CAPTCHA nuevo.

### Correo de recuperación (PGSI-31)

En el perfil persistente, el correo usa `EMAIL_PROVIDER=mock` por defecto y muestra una advertencia al iniciar: **no se entrega ningún mensaje**. Para habilitar Resend, configurar variables privadas del backend:

```env
EMAIL_PROVIDER=resend
RESEND_API_KEY=CLAVE_PRIVADA
EMAIL_FROM=remitente@dominio-verificado.example
```

`CORS_ORIGIN` debe ser el origen exacto del frontend: también se usa para formar el enlace a `/restablecer` del correo. Se exige HTTPS salvo `http://localhost` o `http://127.0.0.1` para desarrollo. Reiniciar el backend después de cambiar la configuración. Crear la clave en Resend y guardar secretos solo en el entorno privado; nunca en Git, `VITE_`, logs o capturas. No configurar el proveedor real con datos demo ni enviar correos sin autorización.

Para una prueba limitada, Resend permite usar `onboarding@resend.dev` solo hacia la dirección asociada a la cuenta de Resend. Para enviar a otros destinatarios es necesario [verificar un dominio propio](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) y usar un remitente de ese dominio. La aceptación por Resend no garantiza la entrega final.

El correo contiene el código y un enlace sin código en la URL; el usuario lo copia en la pantalla de restablecimiento. Las solicitudes nuevas invalidan códigos anteriores, incluso si falla el envío. El backend registra el fallo sin destinatario, token ni respuesta del proveedor, pero mantiene `202` y el mismo mensaje para no revelar si la cuenta existe; no significa que el correo haya sido entregado. El adaptador usa HTTPS con timeout, sin reintentos automáticos para recuperación. Las pruebas automatizadas usan dobles y PostgreSQL aislado; también se comprobó manualmente la recuperación local con Resend, lo que no garantiza la entrega en otros entornos.

### Verificación de registro (PGSI-31)

Después de aplicar la migración `013_create_verificacion_email`, se puede habilitar en el perfil persistente con `EMAIL_VERIFICATION_REQUIRED=true`, además de `EMAIL_PROVIDER=resend` y `RECAPTCHA_ENABLED=true` con sus claves. El backend rechaza el arranque si se activa sin Resend o reCAPTCHA. Configurar también el widget en el frontend. Por compatibilidad, la opción está desactivada por defecto y el perfil mock no cambia.

En un despliegue existente, publicar primero el frontend compatible y mantener la opción desactivada hasta verificar su configuración y el proveedor. Antes de volver a un frontend anterior, desactivar la opción; las cuentas ya pendientes seguirán requiriendo verificación con un frontend compatible.

Con la opción activa, el registro crea la cuenta pendiente y un código en una transacción, luego solicita su envío por Resend. El login, JWT y recuperación no autorizan la cuenta hasta verificarla. El código vence en 30 minutos, se guarda como hash y se consume una sola vez. El correo enlaza a `/verificar-correo` sin incluir el código en la URL. Si el proveedor falla, la cuenta queda pendiente y la pantalla lo informa; se puede solicitar un código nuevo usando CAPTCHA. El reenvío responde de forma genérica aunque la cuenta no exista o falle el proveedor; la respuesta no garantiza entrega. Un reenvío invalida el código anterior aunque falle el envío.

La migración trata como verificadas las cuentas existentes para preservar el acceso; **esto no demuestra que sus direcciones se hayan comprobado realmente**. Desactivar la opción no activa cuentas pendientes: para reenviar sus códigos siguen siendo necesarios Resend y reCAPTCHA. Las pruebas automatizadas usan dobles; la entrega real debe verificarse en cada entorno.

## Pacientes (PGSI-6)

Están implementados `GET /api/v1/pacientes`, `GET /api/v1/pacientes/:id`, `POST /api/v1/pacientes`, `PATCH /api/v1/pacientes/:id` y `DELETE /api/v1/pacientes/:id`. Las listas validan búsqueda por nombre/apellido, filtro de actividad, orden y paginación; `total` cuenta todos los resultados visibles antes de paginar. Un paciente consulta solo su perfil, un profesional solo perfiles con turnos compartidos no cancelados y el administrador puede consultar todos. La respuesta no incluye email, teléfono, contraseña ni datos clínicos.

Solo un administrador puede dar de alta un perfil para un usuario activo existente: se crea el perfil y se asigna el rol paciente en una transacción. Si el perfil ya existe sin el rol, se reactiva la asignación y se conserva la fecha de nacimiento salvo que se envíe otra o `null`; si ya tiene el rol, se responde `409`. El paciente dueño o un administrador pueden modificar únicamente `fecha_nacimiento`, con una fecha no futura o `null`.

La baja lógica solo puede realizarla un administrador: conserva el perfil y su historial, retira el rol paciente y desactiva al usuario únicamente si no quedan otros roles. Se rechaza con `409` si hay turnos reservados cuyo fin aún no pasó. El campo y filtro `activo` indican que el usuario está activo **y** mantiene el rol paciente. Para coordinar la reserva con la baja, ambas bloquean usuario y perfil de paciente en ese orden; la reserva vuelve a comprobar estado y rol dentro de la transacción.

Para una base remota, configurar una conexión cifrada y certificados verificados de acuerdo con el proveedor PostgreSQL; no desactivar la verificación de certificados.

## Notificaciones

Al reservar o reprogramar se registran trabajos pendientes de confirmación y, si el turno comienza dentro de más de 24 horas, de recordatorio al paciente 24 horas antes. Si restan 24 horas o menos se omite el recordatorio al paciente. También se programa un aviso al profesional 24 horas antes; si restan 24 horas o menos, se programa inmediatamente. Esta política está expresada en tiempo transcurrido, independientemente de la zona horaria. Al reprogramar o cambiar el estado se cancelan los trabajos pendientes anteriores. Los trabajos se escriben en la misma transacción del turno: un error al registrarlos revierte esa operación para evitar perderlos.

El aviso profesional se programa para reservas nuevas o reprogramadas a partir de esta versión: no se crean trabajos retroactivos para turnos anteriores. El tipo histórico `resumen_profesional` representa un **aviso sin resumen clínico**. El correo no incluye identidad del paciente, ficha ni notas; enlaza a agenda e historial protegidos, donde el profesional consulta únicamente lo que sus permisos permitan. Se comprueba que la cuenta esté activa y conserve el rol profesional antes de enviar. Para compartir contenido clínico por correo se necesitarían consentimiento y un canal seguro; esta implementación no lo hace.

La cola interna permite reclamar trabajos vencidos de forma atómica, recuperar reclamaciones que llevan cinco minutos sin finalizar y registrar hasta tres intentos con una espera de cinco minutos entre fallos. Solo guarda errores genéricos, sin datos del proveedor. El número de intento impide que una reclamación antigua cambie el estado de otra más reciente.

El consumidor automático está desactivado por defecto. Para habilitarlo, configurar `API_MODE=database`, `DATABASE_URL`, `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM` y `NOTIFICATIONS_ENABLED=true` en el entorno privado. El servidor rechaza la activación sin PostgreSQL o con el proveedor mock; este último no debe marcar mensajes como entregados. No activar envíos reales sin autorización ni usar datos reales en pruebas.

Con la opción activa, el servidor procesa hasta 25 trabajos por ciclo y vuelve a consultar cada 30 segundos, sin ciclos simultáneos en el mismo proceso. El consumidor verifica la reclamación y el estado y versión del turno antes del envío, descarta avisos cuyo turno ya comenzó y registra errores genéricos. Resend recibe una clave de idempotencia por notificación y un mensaje sin datos clínicos, con fecha UTC y enlace autenticado a Mis turnos. La aceptación del proveedor no confirma la entrega al destinatario.

Como el envío externo ocurre después de la verificación, un cambio concurrente de turno o permisos aún podría ocurrir entre ambos; una reclamación vencida también puede haber llegado al proveedor antes de una interrupción. La idempotencia de Resend está limitada por las condiciones y el plazo del proveedor, por lo que no se garantiza entrega exactamente una vez. Los fallos de envío no revierten una reserva ya confirmada. Antes de activar envíos, revisar la cola y los destinatarios autorizados, comprobar la entrega en el entorno y asegurar la disponibilidad del proceso: si el servicio se duerme, los recordatorios pueden demorarse.

## Profesionales, catálogos y trabajos (PGSI-7)

Se implementan los endpoints establecidos en la sección 7 del contrato API.

### Profesionales

| Método | Endpoint | Acceso |
|---|---|---|
| GET | /api/v1/profesionales | Público |
| GET | /api/v1/profesionales/:id | Público |
| GET | /api/v1/admin/profesionales | Administrador |
| GET | /api/v1/admin/profesionales/:id | Administrador |
| POST | /api/v1/admin/profesionales | Administrador |
| PATCH | /api/v1/admin/profesionales/:id | Administrador |
| DELETE | /api/v1/admin/profesionales/:id | Administrador |

El listado permite búsqueda por nombre y apellido, filtros por zona y especialidad, ordenamiento y paginación. El listado administrativo también permite filtrar por visibilidad.

El directorio público muestra únicamente profesionales visibles cuyo usuario y zona estén activos y tengan al menos una especialidad activa.

El alta del perfil, la asociación de especialidades y la asignación del rol profesional se realizan dentro de una transacción.

La baja es lógica: oculta el perfil sin eliminar el usuario, el rol ni el historial.

### Catálogos

| Método | Endpoint | Acceso |
|---|---|---|
| GET | /api/v1/zonas | Público |
| GET | /api/v1/zonas/:id | Público |
| GET | /api/v1/especialidades | Público |
| GET | /api/v1/especialidades/:id | Público |
| GET | /api/v1/admin/zonas | Administrador |
| GET | /api/v1/admin/zonas/:id | Administrador |
| POST | /api/v1/admin/zonas | Administrador |
| PATCH | /api/v1/admin/zonas/:id | Administrador |
| DELETE | /api/v1/admin/zonas/:id | Administrador |
| GET | /api/v1/admin/especialidades | Administrador |
| GET | /api/v1/admin/especialidades/:id | Administrador |
| POST | /api/v1/admin/especialidades | Administrador |
| PATCH | /api/v1/admin/especialidades/:id | Administrador |
| DELETE | /api/v1/admin/especialidades/:id | Administrador |

Los catálogos admiten búsqueda, filtros, ordenamiento y paginación. Las consultas públicas solo muestran registros activos.

La desactivación conserva las relaciones existentes.

### Trabajos profesionales

| Método | Endpoint | Acceso |
|---|---|---|
| POST | /api/v1/admin/profesionales/:id/trabajos | Administrador |
| GET | /api/v1/admin/profesionales/:id/trabajos/:trabajoId | Administrador |
| PATCH | /api/v1/admin/profesionales/:id/trabajos/:trabajoId | Administrador |
| DELETE | /api/v1/admin/profesionales/:id/trabajos/:trabajoId | Administrador |

Los trabajos deben pertenecer al profesional indicado en la ruta. Su baja es lógica y únicamente los trabajos visibles se incluyen en el directorio público.

### Seguridad y validaciones

- Autenticación mediante JWT.
- Autorización por rol administrador.
- Validación de identificadores UUID.
- Validación de cuerpos y parámetros de consulta.
- Restricción de campos desconocidos.
- Protección de datos privados en respuestas públicas.
- Transacciones para operaciones relacionadas.
- Respuestas HTTP según el contrato API.

### Ejemplo de consulta

GET /api/v1/profesionales?page=1&limit=10&sortBy=apellido&order=asc

### Pruebas automatizadas

Se incorporan 24 pruebas unitarias y 26 pruebas de integración correspondientes a catálogos, profesionales y trabajos.

Archivos:

- tests/unit/catalogo-schema.test.ts
- tests/unit/profesional-schema.test.ts
- tests/database/catalogos-api.test.ts
- tests/database/profesionales-api.test.ts

Ejecutar desde backend:

```powershell
npm run lint
npm run typecheck
npm test
npm run test:db
```

Las pruebas de base de datos requieren TEST_DATABASE_URL y utilizan esquemas aislados dentro de una base exclusiva para testing.



## Datos de demostración

Solo en una base local o de pruebas sin datos reales, con `NODE_ENV=development` o `NODE_ENV=test`, ejecutar primero `npm run db:migrate` y luego:

```sh
npm run db:seed:demo
```

La carga es transaccional y registra `demo_v1` en `schema_seeds`. Repetirla, incluso simultáneamente, no duplica ni modifica datos; si después se modifican o borran registros demo, repetirla no los restaura. Un conflicto con datos existentes revierte toda la carga y se informa. Verificar siempre `DATABASE_URL`: `NODE_ENV` por sí solo no garantiza que la base sea local. No usar este comando en producción.

Incluye usuarios y roles, catálogos, perfiles, un trabajo, un horario, un bloqueo, un turno atendido, una ficha y una nota con texto ficticio. Las cuentas están inactivas y tienen un marcador que no es una contraseña ni un hash válido: **no permiten iniciar sesión**. El profesional y su trabajo no están publicados. No crea tokens, visitas ni notificaciones pendientes, y no envía mensajes. El seed escribe en PostgreSQL y no implementa el modo mock del prototipo.

### Datos para integración final

En una base aislada sin datos reales y con acceso restringido, configurar `NODE_ENV=development` o `test`, `DATABASE_URL` y `INTEGRATION_DEMO_PASSWORD` en el archivo local seleccionado, nunca en Git. La contraseña debe tener entre 10 y 128 caracteres y se usa para las cuatro cuentas demo; compartirla por un canal seguro y no reutilizar credenciales reales. Estas cuentas no son para producción ni para un entorno público.

Desde `backend/`:

```sh
npm run db:migrate
npm run db:seed:integracion
```

Las cuentas son `integracion.paciente@ejemplo.invalid`, `integracion.admin@ejemplo.invalid`, `integracion.profesional1@ejemplo.invalid` e `integracion.profesional2@ejemplo.invalid`. Cada profesional tiene zona, especialidad, trabajo visible, horarios de lunes a viernes y una ficha con turno atendido y nota ficticia para el paciente demo.

El seed es independiente de `demo_v1`, transaccional y registra `integracion_v1`: repetirlo no duplica ni modifica datos, cambia contraseñas ni restaura registros borrados. Si hay conflictos, la carga se revierte. Comprobar la URL de la base antes de ejecutarlo: `NODE_ENV` no garantiza aislamiento.

Estas direcciones `.invalid` no reciben correos reales. Para una demostración pública, preparar cuentas ficticias con direcciones controladas y credenciales diferentes por canal privado. El proyecto no incluye un procedimiento automatizado para crear el primer administrador en producción; el alta debe coordinarse de forma segura sin reutilizar el seed de integración.

### Inicio local de integración persistente

1. Crear una base vacía y aislada para integración, distinta de la base exclusiva de pruebas, y configurar en `.env.compartida.local` de la raíz `NODE_ENV=development`, `API_MODE=database`, `DATABASE_URL`, `JWT_SECRET`, `INTEGRATION_DEMO_PASSWORD`, `PORT=3417` y `CORS_ORIGIN=http://127.0.0.1:5175`. Revisar el archivo existente antes de modificarlo. Generar un `JWT_SECRET` distinto para cada entorno según las instrucciones anteriores. La contraseña demo no es el secreto JWT ni la contraseña de PostgreSQL.
2. Desde `backend/`, ejecutar `npm run db:check`, `npm run db:migrate`, `npm run db:seed:integracion` y `npm run dev`. La API local responde en `http://127.0.0.1:3417/api/v1`; health está en `/api/v1/health`. Al reiniciar, PostgreSQL conserva los cambios.
3. En `frontend/.env`, configurar `VITE_API_BASE_URL=http://127.0.0.1:3417/api/v1` y `VITE_API_MODE=database`. Iniciar Vite como indica el [README del frontend](../frontend/README.md). El origen exacto del frontend debe coincidir con `CORS_ORIGIN`; reiniciar Vite después de cambiar sus variables.

No sobrescribir archivos `.env` existentes sin revisar su contenido. No versionar ni compartir contraseñas, tokens o URLs con credenciales; el frontend nunca debe recibir `DATABASE_URL` ni `JWT_SECRET`. Estas URLs son locales, no un entorno compartido publicado. Usar solo datos ficticios y restringir el acceso de red: las cuentas de integración tienen permisos reales sobre la base.

Si se quiere conservar la configuración predeterminada, se puede usar un archivo ignorado `.env.integracion.local` en la raíz con todas las variables del paso 1. Desde `backend/`, seleccionarlo al ejecutar los comandos:

```powershell
$env:DOTENV_CONFIG_PATH = '..\.env.integracion.local'
node -r dotenv/config src/database/check.ts
node -r dotenv/config src/database/migrate.ts
node -r dotenv/config src/database/seed-integracion.ts
node -r dotenv/config --watch src/server.ts
```

Las variables ya presentes en el entorno tienen prioridad; el backend no completa valores desde otro archivo. Revisar la configuración efectiva antes de ejecutar migraciones o el seed. Para el frontend, usar `frontend/.env.integracion.local` con las dos variables del paso 3 y ejecutar desde `frontend/`:

```powershell
npm run dev -- --mode integracion --host 127.0.0.1 --port 5175 --strictPort
```

Vite combina ese archivo con los demás archivos `.env`; las variables exportadas en el entorno tienen prioridad. No compartir el secreto JWT. La contraseña demo y, si se usa una base compartida, su URL con credenciales se entregan únicamente al equipo por un canal seguro. Ver la [guía de base compartida](../docs/integracion-base-compartida.md).

La prueba `tests/database/entorno-integracion.test.ts` inicia el proceso real de la API con PostgreSQL aislado, comprueba el contrato de identidad, JWT y CORS, escribe un perfil y confirma la lectura tras reiniciar. La prueba se incluye en `npm run test:db` y en CI.

## Comprobaciones

Desde `backend/`:

```sh
npm run lint
npm run build
npm run typecheck
npm test
```

Para las pruebas de PostgreSQL, crear **otra base exclusiva para pruebas** y definir `TEST_DATABASE_URL` en el entorno con su URL. No usar una base de desarrollo o producción: el comando aplica las migraciones a esa base y conserva el esquema y el historial; los registros de prueba se revierten. El usuario de la base debe poder crear esquemas: las pruebas del seed usan un esquema temporal propio y lo eliminan al terminar.

```sh
npm run test:db
```

El comando exige `TEST_DATABASE_URL` explícita y no usa `DATABASE_URL` como alternativa. La CI ejecuta estas comprobaciones con Node.js 22.18 y 24 contra un PostgreSQL temporal. `typecheck` también verifica los tipos de las pruebas; `build` genera la aplicación en `dist/`.

## Respuestas

Estas formas coinciden con el [contrato API v1](../docs/contrato-api.md).

- `GET /api/v1/health`: `200` y `{"data":{"status":"ok"}}`. Verifica que el proceso responde, no la conexión a una base de datos.
- Rutas inexistentes y errores: `{"error":{"code":"NOT_FOUND","message":"Recurso no encontrado"}}`, con el estado HTTP correspondiente. Los errores internos no exponen detalles al cliente y se registran en el servidor.

El cuerpo JSON está limitado a 100 KB. El perfil mock no escribe en PostgreSQL.
