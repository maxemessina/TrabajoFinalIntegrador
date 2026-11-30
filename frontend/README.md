# Frontend

Base del portal con React, TypeScript, Vite y React Router. Incluye layout adaptable, navegación pública, cliente HTTP y flujos iniciales de sesión y consulta del perfil.

## Desarrollo local

Se requiere Node.js `^22.18.0 || >=24` y npm:

```powershell
cd frontend
npm ci
Copy-Item sample.env .env
npm run dev -- --host 127.0.0.1 --port 5175 --strictPort
```

Abrir `http://127.0.0.1:5175`, que coincide con el origen permitido por el ejemplo del backend. Si el puerto está ocupado, modificar la configuración de CORS del backend para que coincida con el nuevo origen. Para comprobar el código:

```sh
npm run lint
npm run build
npm test
```

Para publicar con `BrowserRouter`, el servidor debe servir `index.html` para rutas de la aplicación que no correspondan a archivos estáticos. `npm run preview` permite revisar localmente el build.

Para configurar las variables de compilación y el servicio estático del prototipo, consultar la [preparación del despliegue](../README.md#preparación-del-despliegue-del-prototipo).

## Módulos disponibles y modo prototipo

La API mock aislada de PGSI-29 permite registrarse, iniciar sesión, solicitar recuperación y consultar y editar el perfil con cuentas ficticias; también simula las rutas de usuarios, pacientes, catálogos, profesionales, agenda, disponibilidad, turnos, fichas y métricas. El tráfico usa eventos ficticios fechados al iniciar la instancia, no visitas reales. En modo mock, la pantalla de recuperación permite consultar un buzón ficticio para direcciones `@ejemplo.invalid` y completar el restablecimiento sin correo real. El token no se incluye en la respuesta estándar de recuperación ni en la URL de la pantalla. El backend en modo PostgreSQL puede escribir en la base y no debe usarse como sustituto del perfil mock de evaluación. Sin configurar una API el frontend sigue navegable, pero informa que las operaciones de identidad no están disponibles y no envía peticiones.

Activar el perfil mock como indica el [README del backend](../backend/README.md) y copiar `frontend/sample.env` a `frontend/.env`. El ejemplo apunta a la API local; si cambia su dirección, actualizar `VITE_API_BASE_URL`, incluido `/api/v1`, y reiniciar Vite. Conservar `VITE_API_MODE=mock`. Las variables `VITE_` son públicas: no incluir secretos. Usar solo credenciales y datos ficticios.

El cliente usa el [contrato compartido](../docs/contrato-api.md): `POST /auth/login`, `POST /auth/registro`, `POST /auth/recuperacion`, `POST /auth/restablecimiento`, `GET /me` y `PATCH /me`. El buzón en `GET /mock/buzon/recuperacion?email=...` es una extensión exclusiva del perfil mock y solo entrega tokens temporales para cuentas ficticias `@ejemplo.invalid`; no forma parte del contrato compartido ni existe en el perfil PostgreSQL. La recuperación estándar no muestra tokens ni confirma si existe una cuenta. La sesión vive solo en memoria: se pierde al recargar o cerrar la pestaña, y cerrar sesión no revoca el token en el servidor.

El listado de pacientes está disponible para profesionales y administradores y consume `GET /pacientes` con búsqueda por nombre o apellido, filtro de estado, orden, paginación y cantidad filtrada; la API determina qué perfiles puede ver cada identidad. Quien solo tenga rol paciente accede al directorio de profesionales, no al buscador de pacientes; desde «Mi perfil» puede abrir sus propios datos de paciente. La exportación XLSX descarga todas las páginas accesibles con los filtros y orden aplicados, no solamente la página visible. El detalle muestra los atributos del perfil. El administrador puede crear una cuenta y su perfil mediante `POST /usuarios`, asociar un usuario activo existente mediante `POST /pacientes` o dar de baja el perfil tras confirmar. Paciente propio y administrador pueden editar la fecha de nacimiento.

Mis turnos muestra únicamente las reservas personales del perfil de paciente, incluso en cuentas con varios roles; permite filtrar, ordenar, paginar, cancelar y reprogramar. Los turnos de pacientes del profesional se gestionan en Mi agenda, donde también puede marcarlos como atendidos o ausentes una vez iniciados. Los cambios usan la versión del turno y exponen conflictos de concurrencia de la API. El directorio, pacientes, Mis turnos y la agenda permiten imprimir o guardar como PDF desde el diálogo del navegador y descargar XLSX, recorriendo las páginas completas de los resultados filtrados. La impresión requiere permitir ventanas emergentes.

Para reservar, el paciente elige un profesional publicado y consulta sus horarios; los accesos del directorio y del perfil lo seleccionan automáticamente. Si no inició sesión, el acceso conserva la selección al iniciar sesión. Reprogramar consulta la disponibilidad del profesional del turno. El mock inicial incluye un solo profesional publicado; otros deben crearse y tener horarios para ofrecer turnos.

En disponibilidad se pueden seleccionar varios días y una fecha final de vigencia inclusiva; cada día se guarda por separado y se informa cualquier resultado parcial. Los horarios inactivos se pueden reactivar si no se superponen con otro horario activo. Los bloqueos son intervalos continuos, no franjas repetidas, y sus horas se interpretan en Buenos Aires. En la agenda se muestra el tramo bloqueado correspondiente a cada día. En historial se listan las fichas y se permite crear una para un paciente con un turno atendido, o asociar una nota a un turno atendido por fecha. Con una cuenta de roles profesional y paciente sin fichas previas, el historial no puede identificar su perfil profesional y no ofrece la creación. La agenda y disponibilidad siguen usando el profesional demo fijo; no representan una integración general para múltiples profesionales.

Agenda, disponibilidad e historial usan la API configurada. Con el perfil mock recomendado para el prototipo sus cambios quedan solo en memoria y no escriben en PostgreSQL. La autorización se valida también en la API: ocultar rutas o botones no sustituye los permisos del servidor.

La CI del frontend ejecuta `npm ci`, lint, build, pruebas unitarias y pruebas de integración con la API mock. Para ejecutar localmente estas últimas, instalar también las dependencias del backend y correr `npm run test:mock` desde `frontend/`. Las pruebas levantan instancias HTTP mock aisladas en puertos libres, no leen `.env` ni se conectan a PostgreSQL; validan identidad, pacientes y el ciclo de reserva, consulta, reprogramación, cancelación y exportación XLSX de turnos. Son pruebas de integración de clientes HTTP, no reemplazan una prueba E2E visual en navegador.

## Directorio y administración (prototipo)

Para repetir los flujos, iniciar frontend y backend con el perfil mock como se indicó arriba. Usar únicamente datos ficticios: las modificaciones se conservan en memoria y se pierden al reiniciar.

1. Abrir **Profesionales** sin iniciar sesión. Buscar por nombre o apellido, filtrar por zona y especialidad, cambiar el orden y recorrer las páginas. El total corresponde a los filtros aplicados. Desde el listado se puede imprimir o guardar como PDF, exportar XLSX y abrir el perfil o iniciar una reserva.
2. En el perfil público se muestran la matrícula, zona, especialidades, dirección y duración de consulta; también la foto, el contacto autorizado y los trabajos visibles cuando están informados. Un perfil solo aparece si está publicado, su cuenta y zona están activas y tiene al menos una especialidad activa.
3. Iniciar sesión con la cuenta administradora demo indicada en el [README del backend](../backend/README.md). En **Gestionar**, abrir **Zonas** o **Especialidades** para buscar, crear, editar o desactivar registros. En **Profesionales** se pueden filtrar perfiles, crear uno para un usuario activo sin perfil profesional, editarlo, ocultarlo y gestionar sus trabajos. En **Usuarios** se pueden administrar cuentas, estado y roles.
4. En **Gestionar > Dashboard**, seleccionar fechas y opcionalmente un profesional, consultar las métricas e imprimir o exportar los resultados a XLSX. El tráfico del mock usa eventos ficticios por tipo y período: no son visitantes únicos ni indican el canal de origen.

El directorio consulta `GET /profesionales` y `GET /profesionales/{id}`; las operaciones administrativas usan `/admin/profesionales`, sus `/trabajos`, `/admin/zonas`, `/admin/especialidades` y `/usuarios`. Las rutas de administración requieren el rol administrador. Los filtros, respuestas, ejemplos ficticios, permisos y reglas de publicación se detallan en el [contrato API](../docs/contrato-api.md#7-directorio-catálogos-y-trabajos); las métricas se describen en su [sección del contrato](../docs/contrato-api.md#11-métricas-y-notificaciones).

Se incorporó capturas y exportaciones del directorio y administración. Entre ellas se encuentran el [directorio](https://github.com/maxemessina/TrabajoFinalIntegrador/blob/77e0f15838bf06d38d474c1c3bf14de593c4abc0/docs/evidencias-Priscila/01-listado-profesionales.png), el [dashboard](https://github.com/maxemessina/TrabajoFinalIntegrador/blob/77e0f15838bf06d38d474c1c3bf14de593c4abc0/docs/evidencias-Priscila/dashboard.png) y una [respuesta de acceso denegado](https://github.com/maxemessina/TrabajoFinalIntegrador/blob/77e0f15838bf06d38d474c1c3bf14de593c4abc0/docs/evidencias-Priscila/postman-permisos403.png). Son evidencia de los recorridos realizados y pueden mostrar una versión anterior de la interfaz. La documentación y estas evidencias describen el prototipo; la integración y los permisos reales con PostgreSQL deben verificarse para la entrega final.

## Evidencia de pacientes e identidad (prototipo)

El 30/11/2026 se verificaron en navegador los siguientes pasos con una API en `API_MODE=mock`, sin PostgreSQL y con datos ficticios. El estado mock se pierde al reiniciar el backend.

1. Iniciar sesión como administrador demo y abrir **Pacientes**. En **Dar de alta paciente**, completar una cuenta ficticia; comprobar que contraseñas distintas producen un error y luego crearla.
2. Volver al listado, buscar el nombre y comprobar el total. Exportar XLSX y verificar el mensaje de descarga; abrir el detalle, editar nombre y fecha, y confirmar la baja. Filtrar por inactivos y comprobar el perfil dado de baja; una búsqueda sin coincidencias muestra total cero.
3. Cerrar sesión, registrar otro paciente ficticio e iniciar sesión. El buscador de pacientes no está disponible para ese rol. Al intentar abrir el detalle del perfil anterior se muestra «Paciente no encontrado».

Para repetirlo, seguir las instrucciones de modo mock anteriores, usar `admin@ejemplo.invalid` con la contraseña demo indicada en el README del backend y correos nuevos `@ejemplo.invalid`. Para comprobar paginación, cargar más de diez pacientes ficticios o ejecutar las pruebas automáticas. Las pruebas unitarias inspeccionan el archivo XLSX generado, y las de integración comprueban que la exportación recorre todas las páginas accesibles.

### Capturas y resultados

Las siguientes capturas se tomaron el 30/11/2026 en una instancia local mock aislada. Todos los nombres, fechas y correos son ficticios; no se usó PostgreSQL. La instancia se reinicia con sus datos iniciales, por lo que los identificadores generados cambian al repetir los pasos.

- Identidad: [inicio de sesión](../docs/evidencias-Maximo/01-inicio-sesion.png), [credenciales incorrectas](../docs/evidencias-Maximo/02-login-incorrecto.png), [sesión de administrador](../docs/evidencias-Maximo/03-sesion-administrador.png), [registro](../docs/evidencias-Maximo/15-registro-paciente.png), [sesión de paciente](../docs/evidencias-Maximo/16-sesion-paciente.png) y [solicitud de recuperación simulada](../docs/evidencias-Maximo/18-recuperacion-simulada.png).
- Pacientes: [validación del alta](../docs/evidencias-Maximo/04-alta-validacion.png), [alta exitosa](../docs/evidencias-Maximo/05-alta-exitosa.png), [detalle](../docs/evidencias-Maximo/06-detalle-paciente.png), [edición](../docs/evidencias-Maximo/07-edicion-paciente.png) y [baja](../docs/evidencias-Maximo/08-baja-paciente.png).
- Listado: [primera página](../docs/evidencias-Maximo/09-listado-pagina-1.png), [segunda página](../docs/evidencias-Maximo/10-listado-pagina-2.png), [búsqueda y filtro de inactivos](../docs/evidencias-Maximo/11-busqueda-y-filtro.png), [sin resultados](../docs/evidencias-Maximo/12-busqueda-sin-resultados.png) y [orden descendente](../docs/evidencias-Maximo/13-orden-descendente.png). Para repetir la paginación se crearon doce perfiles de prueba además del demo; uno se dio de baja y el listado del administrador incluyó los trece.
- Exportación: [descarga XLSX iniciada](../docs/evidencias-Maximo/14-exportacion-xlsx.png) y [solicitud de impresión](../docs/evidencias-Maximo/19-impresion-solicitada.png). Se comprobó que el XLSX descargado contenía registros de ambas páginas. La captura de impresión muestra la solicitud, no un PDF guardado.
- Aislamiento por usuario: [un paciente no puede consultar el detalle del paciente demo](../docs/evidencias-Maximo/17-acceso-paciente-ajeno.png); la API respondió `404`. Los casos de `401`, `403`, ID inexistente y permisos clínicos se comprueban también en las pruebas automatizadas.

El 30/11/2026 se ejecutaron `npm run build` en el frontend y las siguientes pruebas enfocadas: 22 pruebas de frontend y 4 del backend, todas aprobadas.

```powershell
# Desde frontend/
node --test tests/auth.test.ts tests/patient-access.test.ts tests/patient-export.test.ts tests/integration/mock-auth.test.ts tests/integration/mock-patients.test.ts

# Desde backend/
node --test tests/integration/mock-pacientes.test.ts tests/integration/mock-aislamiento.test.ts tests/integration/mock-fichas.test.ts
```

Desde `frontend/`, ejecutar `npm run lint`, `npm run build`, `npm test` y `npm run test:mock`. Las pruebas de identidad y pacientes cubren, entre otros, registro e inicio de sesión, validación, normalización de correo, 401/403, 404 por ID inexistente o fuera del alcance, CRUD, roles y exportación. Desde `backend/`, `node --test tests/integration/mock-aislamiento.test.ts tests/integration/mock-fichas.test.ts` verifica el aislamiento de la instancia mock y los permisos simulados de fichas y notas.

Esta evidencia corresponde al prototipo; no demuestra seguridad real, transacciones ni comportamiento con PostgreSQL. La regresión contra el backend persistente, el vencimiento y uso único de tokens reales y la integración de los módulos con ese backend quedan para la entrega final.
