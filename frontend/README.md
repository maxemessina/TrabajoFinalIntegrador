# Frontend

Aplicación React con TypeScript, Vite y React Router. Incluye navegación pública, identidad, administración, pacientes, agenda, turnos e historial, conectados a la API configurada.

## Desarrollo local

Se requiere Node.js `^22.18.0 || >=24` y npm:

```powershell
cd frontend
npm ci
if (-not (Test-Path .env)) {
    Copy-Item sample.env .env
} else {
    Write-Output 'El archivo ya existe; revisalo antes de cambiarlo.'
}
npm run dev -- --host 127.0.0.1 --port 5175 --strictPort
```

Abrir `http://127.0.0.1:5175`, que coincide con el origen permitido por el ejemplo del backend. Si el puerto está ocupado, modificar la configuración de CORS del backend para que coincida con el nuevo origen. Para comprobar el código:

```sh
npm run lint
npm run build
npm test
npm run test:component
```

Para publicar con `BrowserRouter`, el servidor debe servir `index.html` para rutas de la aplicación que no correspondan a archivos estáticos. `npm run preview` permite revisar localmente el build.

Para conectar la API persistente local, configurar el backend y `frontend/.env` como se indica en el [inicio de integración](../backend/README.md#inicio-local-de-integración-persistente). El modo `database` desactiva el buzón ficticio del mock. Agenda y disponibilidad consultan el perfil profesional de la sesión autenticada.

| Variable | Uso |
| --- | --- |
| `VITE_API_BASE_URL` | URL de la API con `/api/v1`. |
| `VITE_API_MODE` | `database` para PostgreSQL o `mock` para el perfil en memoria. |
| `VITE_RECAPTCHA_ENABLED` | `true` para habilitar el widget; `false` o ausente lo desactiva. |
| `VITE_RECAPTCHA_SITE_KEY` | Clave pública de reCAPTCHA, necesaria cuando el widget está habilitado. |

Las variables `VITE_` se incorporan al build y son públicas; nunca incluir secretos.

### reCAPTCHA de registro e inicio de sesión

Está desactivado por defecto. Para habilitarlo en el perfil persistente, registrar el hostname del frontend en Google reCAPTCHA v2 (casilla «No soy un robot»), y configurar en `frontend/.env`:

```env
VITE_API_MODE=database
VITE_RECAPTCHA_ENABLED=true
VITE_RECAPTCHA_SITE_KEY=CLAVE_PUBLICA
```

Configurar también `RECAPTCHA_ENABLED=true`, la clave privada correspondiente y el hostname exacto en el backend, como indica su [README](../backend/README.md#recaptcha-pgsi-31). Activar o desactivar ambos lados de forma coordinada; con el backend activo, un frontend sin CAPTCHA no podrá iniciar sesión ni registrar cuentas. Reiniciar Vite después de cambiar variables; en un despliegue estático deben estar disponibles durante el build. La clave pública es visible en el navegador; nunca poner la clave privada en variables `VITE_` ni subirla a Git.

El botón se habilita al completar el desafío y se solicita uno nuevo después de cada intento. Una configuración inválida o un fallo de carga bloquea el envío; ante un fallo de carga, comprobar la conexión y recargar la página. El perfil mock no usa CAPTCHA y debe conservarlo desactivado. Las pruebas automatizadas simulan Google; las claves y el servicio real requieren configuración por entorno.

Con la [verificación de registro](../backend/README.md#verificación-de-registro-pgsi-31) habilitada en el backend, el usuario debe ingresar el código recibido en `/verificar-correo` antes de iniciar sesión. Puede solicitar otro código con CAPTCHA; la respuesta no confirma la entrega. Si el proveedor falla durante el registro, la cuenta queda pendiente y se ofrece el reenvío. Con la opción desactivada se conserva el registro anterior. La entrega real depende de la configuración de cada entorno.

En el perfil persistente, la recuperación puede enviar un código por correo con el proveedor configurado en el [backend](../backend/README.md#correo-de-recuperación-pgsi-31). El enlace abre la pantalla de restablecimiento y el usuario copia allí el código; este no se incluye en la URL. La respuesta genérica de recuperación no garantiza entrega; esta debe comprobarse en cada entorno.

Para configurar las variables de compilación y el servicio estático, consultar el [despliegue de la aplicación persistente](../README.md#despliegue-de-la-aplicación-persistente).

## Módulos disponibles y modo prototipo

La API mock aislada de PGSI-29 permite registrarse, iniciar sesión, solicitar recuperación y consultar y editar el perfil con cuentas ficticias; también simula las rutas de usuarios, pacientes, catálogos, profesionales, agenda, disponibilidad, turnos, fichas y métricas. El tráfico usa eventos ficticios fechados al iniciar la instancia, no visitas reales. En modo mock, la pantalla de recuperación permite consultar un buzón ficticio para direcciones `@ejemplo.invalid` y completar el restablecimiento sin correo real. El token no se incluye en la respuesta estándar de recuperación ni en la URL de la pantalla. El backend en modo PostgreSQL puede escribir en la base y no debe usarse como sustituto del perfil mock de evaluación. Sin configurar una API el frontend sigue navegable, pero informa que las operaciones de identidad no están disponibles y no envía peticiones.

Activar el perfil mock como indica el [README del backend](../backend/README.md) y copiar `frontend/sample.env` a `frontend/.env`. El ejemplo apunta a la API local; si cambia su dirección, actualizar `VITE_API_BASE_URL`, incluido `/api/v1`, y reiniciar Vite. Conservar `VITE_API_MODE=mock`. Las variables `VITE_` son públicas: no incluir secretos. Usar solo credenciales y datos ficticios.

El cliente usa el [contrato compartido](../docs/contrato-api.md): `POST /auth/login`, `POST /auth/registro`, `POST /auth/recuperacion`, `POST /auth/restablecimiento`, `GET /me` y `PATCH /me`. El buzón en `GET /mock/buzon/recuperacion?email=...` es una extensión exclusiva del perfil mock y solo entrega tokens temporales para cuentas ficticias `@ejemplo.invalid`; no forma parte del contrato compartido ni existe en el perfil PostgreSQL. La recuperación estándar no muestra tokens ni confirma si existe una cuenta. La sesión vive solo en memoria: se pierde al recargar o cerrar la pestaña, y cerrar sesión no revoca el token en el servidor.

El listado de pacientes está disponible para profesionales y administradores y consume `GET /pacientes` con búsqueda por nombre o apellido, filtro de estado, orden, paginación y cantidad filtrada; la API determina qué perfiles puede ver cada identidad. La búsqueda se aplica automáticamente tras 300 ms sin escribir, y el botón también permite aplicar los filtros de inmediato. Quien solo tenga rol paciente accede al directorio de profesionales, no al buscador de pacientes; desde «Mi perfil» puede abrir sus propios datos de paciente. La exportación XLSX descarga todas las páginas accesibles con los filtros y orden aplicados, no solamente la página visible. El detalle muestra los atributos del perfil. El administrador puede crear una cuenta y su perfil mediante `POST /usuarios`, asociar un usuario activo existente mediante `POST /pacientes` o dar de baja el perfil tras confirmar. Paciente propio y administrador pueden editar la fecha de nacimiento.

Mis turnos muestra únicamente las reservas personales del perfil de paciente, incluso en cuentas con varios roles; permite filtrar, ordenar, paginar, cancelar y reprogramar. Los turnos de pacientes del profesional se gestionan en Mi agenda, donde también puede marcarlos como atendidos o ausentes una vez iniciados. Los cambios usan la versión del turno y exponen conflictos de concurrencia de la API. El directorio, pacientes, Mis turnos y la agenda permiten imprimir o guardar como PDF desde el diálogo del navegador y descargar XLSX, recorriendo las páginas completas de los resultados filtrados. La impresión requiere permitir ventanas emergentes.

Para reservar, el paciente elige un profesional publicado y consulta sus horarios; los accesos del directorio y del perfil lo seleccionan automáticamente. Si no inició sesión, el acceso conserva la selección al iniciar sesión. Reprogramar consulta la disponibilidad del profesional del turno. El mock inicial incluye un solo profesional publicado; otros deben crearse y tener horarios para ofrecer turnos.

En disponibilidad se pueden seleccionar varios días y una fecha final de vigencia inclusiva; cada día se guarda por separado y se informa cualquier resultado parcial. Los horarios inactivos se pueden reactivar si no se superponen con otro horario activo. Los bloqueos son intervalos continuos, no franjas repetidas, y sus horas se interpretan en Buenos Aires. En la agenda se muestra el tramo bloqueado correspondiente a cada día. En historial se listan las fichas y se permite crear una para un paciente con un turno atendido, o asociar una nota a un turno atendido por fecha. Con una cuenta de roles profesional y paciente sin fichas previas, el historial no puede identificar su perfil profesional y no ofrece la creación.

Agenda, disponibilidad e historial usan la API configurada. Con el perfil mock recomendado para el prototipo sus cambios quedan solo en memoria y no escriben en PostgreSQL. La autorización se valida también en la API: ocultar rutas o botones no sustituye los permisos del servidor.

La CI del frontend ejecuta `npm ci`, lint, build, pruebas unitarias y pruebas de integración con la API mock. Para ejecutar localmente estas últimas, instalar también las dependencias del backend y correr `npm run test:mock` desde `frontend/`. Las pruebas levantan instancias HTTP mock aisladas en puertos libres, no leen `.env` ni se conectan a PostgreSQL; validan identidad, pacientes y el ciclo de reserva, consulta, reprogramación, cancelación y exportación XLSX de turnos. Son pruebas de integración de clientes HTTP, no reemplazan una prueba E2E visual en navegador.

La CI también ejecuta `npm run test:database` desde `frontend/` con dependencias de ambos proyectos y `TEST_DATABASE_URL` apuntando a una base PostgreSQL exclusiva de pruebas, nunca a desarrollo o producción. La prueba aplica migraciones, crea y elimina un esquema temporal, carga el seed de integración y conecta los clientes HTTP de identidad y pacientes a la API persistente. Comprueba los tres roles, ambos profesionales, permisos, validaciones, alta, edición y baja tras reiniciar la API. Además verifica filtros, paginación y un XLSX con más de 100 pacientes ficticios sin incluir resultados inactivos o fuera del alcance. Las pruebas de componente cubren búsqueda diferida, errores, edición, baja y contenido preparado para imprimir todas las páginas; no comprueban visualmente el PDF generado por el navegador ni sustituyen una prueba de todos los módulos.

## Directorio y administración (prototipo)

Para repetir los flujos, iniciar frontend y backend con el perfil mock como se indicó arriba. Usar únicamente datos ficticios: las modificaciones se conservan en memoria y se pierden al reiniciar.

1. Abrir **Profesionales** sin iniciar sesión. Buscar por nombre o apellido, filtrar por zona y especialidad, cambiar el orden y recorrer las páginas. El total corresponde a los filtros aplicados. Desde el listado se puede imprimir o guardar como PDF, exportar XLSX y abrir el perfil o iniciar una reserva.
2. En el perfil público se muestran la matrícula, zona, especialidades, dirección y duración de consulta; también la foto, el contacto autorizado y los trabajos visibles cuando están informados. Un perfil solo aparece si está publicado, su cuenta y zona están activas y tiene al menos una especialidad activa.
3. Iniciar sesión con la cuenta administradora demo indicada en el [README del backend](../backend/README.md). En **Gestionar**, abrir **Zonas** o **Especialidades** para buscar, crear, editar o desactivar registros. En **Profesionales** se pueden filtrar perfiles, crear uno para un usuario activo sin perfil profesional, editarlo, ocultarlo y gestionar sus trabajos. En **Usuarios** se pueden administrar cuentas, estado y roles.
4. En **Gestionar > Dashboard**, seleccionar fechas y opcionalmente un profesional, consultar las métricas e imprimir o exportar los resultados a XLSX. El tráfico del mock usa eventos ficticios por tipo y período: no son visitantes únicos ni indican el canal de origen.

El directorio consulta `GET /profesionales` y `GET /profesionales/{id}`; las operaciones administrativas usan `/admin/profesionales`, sus `/trabajos`, `/admin/zonas`, `/admin/especialidades` y `/usuarios`. Las rutas de administración requieren el rol administrador. Los filtros, respuestas, ejemplos ficticios, permisos y reglas de publicación se detallan en el [contrato API](../docs/contrato-api.md#7-directorio-catálogos-y-trabajos); las métricas se describen en su [sección del contrato](../docs/contrato-api.md#11-métricas-y-notificaciones).

Se incorporaron [capturas y exportaciones del directorio y administración](../docs/evidencias-directorio-administracion/). Entre ellas se encuentran el [directorio](../docs/evidencias-directorio-administracion/01-listado-profesionales.png), el [dashboard](../docs/evidencias-directorio-administracion/dashboard.png) y una [respuesta de acceso denegado](../docs/evidencias-directorio-administracion/postman-permisos403.png). Son evidencia histórica de recorridos del prototipo y pueden mostrar una interfaz anterior; no prueban el despliegue persistente.

## Agenda, turnos e historial (prototipo)

Para repetir los recorridos, iniciar frontend y backend en modo mock como se explicó arriba. Usar las cuentas ficticias `paciente@ejemplo.invalid` y `profesional@ejemplo.invalid` con la contraseña demo indicada en el [README del backend](../backend/README.md). El estado se pierde al reiniciar; no cargar información clínica real.

1. Como paciente, abrir **Mis turnos**, elegir un profesional publicado y una fecha futura con horarios, consultar disponibilidad y reservar una franja. El listado permite filtrar por fechas y estado, ordenar, paginar y abrir el detalle. Desde un turno reservado, consultar otra fecha y horario para reprogramar o confirmar su cancelación. También se puede iniciar la reserva desde el directorio o el perfil profesional.
2. Como profesional, abrir **Disponibilidad**. Agregar horarios semanales con días, horas y vigencia; los días seleccionados se guardan por separado y pueden producir resultados parciales. Un horario inactivo se puede reactivar si no entra en conflicto. Crear o eliminar bloqueos continuos; luego abrir **Mi agenda**, recorrer semanas, buscar por ID, filtrar por estado, ordenar y abrir el detalle de un turno. El profesional puede cancelar o reprogramar y marcar un turno como atendido o ausente una vez iniciado.
3. En **Historial clínico**, abrir una ficha existente, escribir una nota ficticia y, opcionalmente, asociar un turno atendido de ese paciente. La creación de una ficha requiere una atención previa entre ambos. Las notas no se editan ni eliminan en v1.
4. **Mis turnos** y **Mi agenda** ofrecen XLSX y **Imprimir / Guardar PDF**. La impresión abre el diálogo del navegador y requiere permitir ventanas emergentes. Los reportes usan los filtros aplicados y recorren las páginas correspondientes.

### Reglas y permisos

- Los horarios usan la zona del profesional (el demo usa `America/Argentina/Buenos_Aires`); sus fechas de vigencia son inclusivas. Los intervalos son `[inicio, fin)`: se permiten franjas contiguas, pero no horarios activos superpuestos. Los bloqueos son continuos y descuentan disponibilidad. Un cambio de horario o bloqueo que afecte una reserva devuelve conflicto; no cancela el turno.
- La disponibilidad no reserva por sí sola. Un turno comienza `reservado` y solo puede pasar a `cancelado`, `atendido` o `ausente`. Reprogramar y cambiar estado incrementa `version`; una versión desactualizada o una franja en conflicto produce `409`. Las validaciones inválidas pueden responder `400`; sin sesión se devuelve `401`, un rol no autorizado puede recibir `403` y un recurso ajeno o inexistente, `404`.
- Cada paciente gestiona sus reservas personales y cada profesional su agenda. Un administrador sin rol profesional no obtiene acceso clínico automático. Solo el profesional dueño accede a sus fichas; una nota vinculada requiere un turno atendido de la misma pareja paciente-profesional. La corrección clínica requiere auditoría previa antes de habilitar edición en producción.
- Agenda y disponibilidad identifican al profesional autenticado. El historial de una cuenta profesional y paciente sin fichas previas puede no identificar su perfil profesional.
- Las pantallas de agenda y disponibilidad utilizan `America/Argentina/Buenos_Aires` para sus cálculos y presentación, aunque la API admite zonas horarias IANA por profesional.

Los endpoints, cuerpos de ejemplo, filtros y reglas se detallan en el contrato de [horarios y bloqueos](../docs/contrato-api.md#8-horarios-disponibilidad-y-bloqueos), [turnos](../docs/contrato-api.md#9-turnos) y [fichas](../docs/contrato-api.md#10-fichas-y-notas-clínicas). Para probarlos en Postman, importar la [colección mock](../postman/Portal-Salud-Prototipo.postman_collection.json) y ejecutar las carpetas en orden contra una instancia local recién iniciada, siguiendo el [README principal](../README.md#colección-postman-del-prototipo). La colección modifica datos mock y no debe ejecutarse contra Render compartido ni PostgreSQL.

### Evidencia y pruebas

El 30/11/2026 se realizaron en navegador los siguientes recorridos con API mock aislada y datos ficticios. Las fechas e identificadores generados cambiarán al repetirlos:

- Paciente: [consulta de franjas](../docs/evidencias-agenda-turnos-historial/01-disponibilidad-reserva.png), [reserva](../docs/evidencias-agenda-turnos-historial/02-turno-reservado.png), [reprogramación y versión 2](../docs/evidencias-agenda-turnos-historial/03-turno-reprogramado.png), [cancelación y versión 3](../docs/evidencias-agenda-turnos-historial/04-turno-cancelado.png) y [solicitud de descarga XLSX](../docs/evidencias-agenda-turnos-historial/05-exportacion-turnos.png).
- Profesional: [rechazo de horario superpuesto](../docs/evidencias-agenda-turnos-historial/06-horario-superpuesto.png), [bloqueo](../docs/evidencias-agenda-turnos-historial/07-bloqueo.png), [agenda semanal](../docs/evidencias-agenda-turnos-historial/08-agenda-semanal.png), [detalle del turno](../docs/evidencias-agenda-turnos-historial/09-agenda-detalle.png), [nota ficticia asociada](../docs/evidencias-agenda-turnos-historial/10-historial-nota.png) y [horario contiguo aceptado](../docs/evidencias-agenda-turnos-historial/11-horario-contiguo.png).
- Reportes guardados: [turnos en XLSX](../docs/evidencias-agenda-turnos-historial/turnos-2026-11-30.xlsx) y [agenda en PDF](../docs/evidencias-agenda-turnos-historial/turnos.pdf).

Las pruebas siguientes aprobaron 6 casos de frontend y 4 de backend: cubren, entre otros, exportación de turnos, reserva y reprogramación, conflictos de versión, bloqueo frente a reserva, permisos y notas. La prueba de turnos mock también simula dos reservas simultáneas; esto no demuestra concurrencia real ni seguridad de PostgreSQL.

```powershell
# Desde frontend/
node --test tests/agenda-time.test.ts tests/integration/mock-turnos.test.ts

# Desde backend/
node --test tests/integration/mock-agenda.test.ts tests/integration/mock-turnos.test.ts tests/integration/mock-fichas.test.ts
```

Esta evidencia mock no demuestra por sí sola el comportamiento de PostgreSQL, la seguridad clínica ni una auditoría para uso sanitario.

## Evidencia de pacientes e identidad (prototipo)

El 30/11/2026 se verificaron en navegador los siguientes pasos con una API en `API_MODE=mock`, sin PostgreSQL y con datos ficticios. El estado mock se pierde al reiniciar el backend.

1. Iniciar sesión como administrador demo y abrir **Pacientes**. En **Dar de alta paciente**, completar una cuenta ficticia; comprobar que contraseñas distintas producen un error y luego crearla.
2. Volver al listado, buscar el nombre y comprobar el total. Exportar XLSX y verificar el mensaje de descarga; abrir el detalle, editar nombre y fecha, y confirmar la baja. Filtrar por inactivos y comprobar el perfil dado de baja; una búsqueda sin coincidencias muestra total cero.
3. Cerrar sesión, registrar otro paciente ficticio e iniciar sesión. El buscador de pacientes no está disponible para ese rol. Al intentar abrir el detalle del perfil anterior se muestra «Paciente no encontrado».

Para repetirlo, seguir las instrucciones de modo mock anteriores, usar `admin@ejemplo.invalid` con la contraseña demo indicada en el README del backend y correos nuevos `@ejemplo.invalid`. Para comprobar paginación, cargar más de diez pacientes ficticios o ejecutar las pruebas automáticas. Las pruebas unitarias inspeccionan el archivo XLSX generado, y las de integración comprueban que la exportación recorre todas las páginas accesibles.

### Capturas y resultados

Las siguientes capturas se tomaron el 30/11/2026 en una instancia local mock aislada. Todos los nombres, fechas y correos son ficticios; no se usó PostgreSQL. La instancia se reinicia con sus datos iniciales, por lo que los identificadores generados cambian al repetir los pasos.

- Identidad: [inicio de sesión](../docs/evidencias-pacientes-identidad/01-inicio-sesion.png), [credenciales incorrectas](../docs/evidencias-pacientes-identidad/02-login-incorrecto.png), [sesión de administrador](../docs/evidencias-pacientes-identidad/03-sesion-administrador.png), [registro](../docs/evidencias-pacientes-identidad/15-registro-paciente.png), [sesión de paciente](../docs/evidencias-pacientes-identidad/16-sesion-paciente.png) y [solicitud de recuperación simulada](../docs/evidencias-pacientes-identidad/18-recuperacion-simulada.png).
- Pacientes: [validación del alta](../docs/evidencias-pacientes-identidad/04-alta-validacion.png), [alta exitosa](../docs/evidencias-pacientes-identidad/05-alta-exitosa.png), [detalle](../docs/evidencias-pacientes-identidad/06-detalle-paciente.png), [edición](../docs/evidencias-pacientes-identidad/07-edicion-paciente.png) y [baja](../docs/evidencias-pacientes-identidad/08-baja-paciente.png).
- Listado: [primera página](../docs/evidencias-pacientes-identidad/09-listado-pagina-1.png), [segunda página](../docs/evidencias-pacientes-identidad/10-listado-pagina-2.png), [búsqueda y filtro de inactivos](../docs/evidencias-pacientes-identidad/11-busqueda-y-filtro.png), [sin resultados](../docs/evidencias-pacientes-identidad/12-busqueda-sin-resultados.png) y [orden descendente](../docs/evidencias-pacientes-identidad/13-orden-descendente.png). Para repetir la paginación se crearon doce perfiles de prueba además del demo; uno se dio de baja y el listado del administrador incluyó los trece.
- Exportación: [descarga XLSX iniciada](../docs/evidencias-pacientes-identidad/14-exportacion-xlsx.png) y [solicitud de impresión](../docs/evidencias-pacientes-identidad/19-impresion-solicitada.png). También se guardaron los reportes de pacientes en [XLSX](../docs/evidencias-pacientes-identidad/pacientes.xlsx) y [PDF](../docs/evidencias-pacientes-identidad/pacientes.pdf). Se comprobó que el XLSX contenía registros de ambas páginas; la captura de impresión muestra la solicitud.
- Aislamiento por usuario: [un paciente no puede consultar el detalle del paciente demo](../docs/evidencias-pacientes-identidad/17-acceso-paciente-ajeno.png); la API respondió `404`. Los casos de `401`, `403`, ID inexistente y permisos clínicos se comprueban también en las pruebas automatizadas.

El 30/11/2026 se ejecutaron `npm run build` en el frontend y las siguientes pruebas enfocadas: 22 pruebas de frontend y 4 del backend, todas aprobadas.

```powershell
# Desde frontend/
node --test tests/auth.test.ts tests/patient-access.test.ts tests/patient-export.test.ts tests/integration/mock-auth.test.ts tests/integration/mock-patients.test.ts

# Desde backend/
node --test tests/integration/mock-pacientes.test.ts tests/integration/mock-aislamiento.test.ts tests/integration/mock-fichas.test.ts
```

Desde `frontend/`, ejecutar `npm run lint`, `npm run build`, `npm test` y `npm run test:mock`. Las pruebas de identidad y pacientes cubren, entre otros, registro e inicio de sesión, validación, normalización de correo, 401/403, 404 por ID inexistente o fuera del alcance, CRUD, roles y exportación. Desde `backend/`, `node --test tests/integration/mock-aislamiento.test.ts tests/integration/mock-fichas.test.ts` verifica el aislamiento de la instancia mock y los permisos simulados de fichas y notas.

Esta evidencia corresponde al prototipo; no demuestra por sí sola seguridad real, transacciones ni comportamiento con PostgreSQL. Las pruebas del backend persistente se describen en su [README](../backend/README.md#comprobaciones).
