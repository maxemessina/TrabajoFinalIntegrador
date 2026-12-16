
# PGSI-41 â€” GuÃ­a de agenda y demostraciÃ³n

## 1. Objetivo

Este documento describe el flujo funcional de agenda y turnos del sistema, los permisos asociados a cada rol y las consideraciones necesarias para realizar una demostraciÃ³n reproducible.

La guÃ­a complementa el [DER](DER.md), el [contrato API v1](contrato-api.md) y la [evidencia del prototipo de agenda](evidencia-prototipo-agenda.md).

El objetivo es mostrar el recorrido de un paciente y un profesional desde la configuraciÃ³n de horarios hasta la reserva y gestiÃ³n de un turno, utilizando exclusivamente datos ficticios.

## 2. Alcance y perfiles de ejecuciÃ³n

El sistema contempla dos perfiles de ejecuciÃ³n que deben distinguirse durante las pruebas y la demostraciÃ³n:

- **Prototipo (mock):** utiliza respuestas y datos ficticios en memoria. Las modificaciones no se conservan al reiniciar la API.
- **AplicaciÃ³n persistente (database):** utiliza PostgreSQL, migraciones y operaciones transaccionales. Los cambios se conservan en la base de datos.

La evidencia existente de navegaciÃ³n y demostraciÃ³n de agenda corresponde al perfil mock. No debe interpretarse como una prueba de persistencia PostgreSQL, concurrencia real ni despliegue pÃºblico.

La validaciÃ³n definitiva de la versiÃ³n persistente deberÃ¡ realizarse sobre la versiÃ³n integrada por el equipo.

### PreparaciÃ³n reproducible con datos de integraciÃ³n

Para repetir el guion con persistencia, usar una base PostgreSQL **local, aislada y vacÃ­a**, con datos exclusivamente ficticios. El backend integra cuatro cuentas, dos profesionales visibles, horarios de lunes a viernes de 09:00 a 12:00, una zona y especialidad ficticias, y una ficha con turno atendido y nota ficticios por profesional. Los horarios empiezan el `2025-01-01` y no tienen fecha final; los turnos atendidos presembrados son histÃ³ricos y sirven para mostrar la ficha, no para demostrar una reserva prÃ³xima.

1. En el `.env` local, no versionado, de la raÃ­z, configurar `NODE_ENV=development`, `API_MODE=database`, `DATABASE_URL` apuntando a la base aislada, `JWT_SECRET` aleatorio propio de ese entorno, `INTEGRATION_DEMO_PASSWORD` de entre 10 y 128 caracteres, `PORT=3417` y `CORS_ORIGIN=http://127.0.0.1:5175`. No sobrescribir un `.env` existente sin revisarlo; no copiar secretos a este documento, a `frontend/.env` ni a una captura. La contraseÃ±a elegida se comparte entre las cuatro cuentas demo solo por un canal seguro.
2. Desde `backend/`, revisar la URL y preparar esa base con `npm run db:check`, `npm run db:migrate` y `npm run db:seed:integracion`; luego iniciar la API con `npm run dev`. La carga escribe datos reales en PostgreSQL y el seed exige `NODE_ENV=development` o `test`; no usar una base compartida con datos reales ni producciÃ³n.
3. En `frontend/.env.integracion.local`, definir `VITE_API_BASE_URL=http://127.0.0.1:3417/api/v1` y `VITE_API_MODE=database`. Desde `frontend/`, ejecutar `npm run dev -- --mode integracion --host 127.0.0.1 --port 5175 --strictPort`. El origen debe coincidir con `CORS_ORIGIN`.
4. Iniciar sesiÃ³n con una de estas cuentas ficticias; la contraseÃ±a es el valor local de `INTEGRATION_DEMO_PASSWORD`, no se imprime ni se documenta aquÃ­:

| Uso en la demo | Cuenta |
|---|---|
| Paciente para consultar y reservar | `integracion.paciente@ejemplo.invalid` |
| AdministraciÃ³n e identidad | `integracion.admin@ejemplo.invalid` |
| Profesional que presenta el directorio | `integracion.profesional2@ejemplo.invalid` |
| Profesional que presenta agenda e historia clÃ­nica | `integracion.profesional1@ejemplo.invalid` |

El seed registra `integracion_v1` y es de una sola carga: repetirlo no restaura los registros alterados ni elimina cambios. Para repetir desde un estado limpio, recrear explÃ­citamente la base aislada, aplicar las migraciones y volver a cargar el seed. La disponibilidad futura se calcula al momento de la demo a partir del horario; no se debe depender de una fecha de cita fija.

Para el recorrido de **mock**, seguir por separado la configuraciÃ³n de `API_MODE=mock` del [README del backend](../backend/README.md): dejar `DATABASE_URL` vacÃ­a, usar las cuentas `@ejemplo.invalid` descritas allÃ­ y seÃ±alar que altas y cambios existen solo en memoria. No ejecutar el seed PostgreSQL para esta modalidad. La evidencia de navegador ya escrita en [evidencia del prototipo](evidencia-prototipo-agenda.md) corresponde a una ejecuciÃ³n previa del mock; esta guÃ­a no afirma que se haya repetido en esta revisiÃ³n.

## 3. Roles y permisos

| Funcionalidad | Paciente | Profesional | Administrador |
|---|---|---|---|
| Consultar disponibilidad pÃºblica | SÃ­ | SÃ­ | SÃ­ |
| Consultar sus propios turnos | SÃ­ | SÃ­ | No por defecto |
| Reservar un turno | SÃ­ | No | No |
| Reprogramar un turno propio | SÃ­ | SÃ­, si es titular | No |
| Cancelar un turno propio | SÃ­ | SÃ­, si es titular | No |
| Configurar horarios propios | No | SÃ­ | No |
| Crear y administrar bloqueos propios | No | SÃ­ | No |
| Consultar fichas clÃ­nicas propias como profesional responsable | No | SÃ­ | No |
| Crear notas clÃ­nicas | No | SÃ­ | No |

La autorizaciÃ³n se realiza en el backend. Ocultar una opciÃ³n en el frontend no reemplaza la validaciÃ³n de permisos de la API.

El administrador no obtiene acceso automÃ¡tico a turnos individuales ni a informaciÃ³n clÃ­nica por tener el rol administrativo.

## 4. ConfiguraciÃ³n de horarios de atenciÃ³n

El profesional autenticado administra sus propios horarios.

Cada horario representa una franja semanal recurrente y contiene:

- DÃ­a de la semana (`dia_semana`), donde 1 representa lunes y 7 domingo.
- Hora de inicio (`hora_inicio`).
- Hora de finalizaciÃ³n (`hora_fin`).
- Fecha desde la que estÃ¡ vigente (`vigente_desde`).
- Fecha hasta la que estÃ¡ vigente (`vigente_hasta`), opcional.
- Estado de actividad (`activo`).

Las horas corresponden a la zona horaria configurada para el profesional.

Las franjas no cruzan la medianoche. Si se necesita cubrir dos dÃ­as, deben definirse como horarios separados.

No se permiten horarios activos solapados para el mismo dÃ­a y perÃ­odos de vigencia superpuestos.

La modificaciÃ³n o desactivaciÃ³n de un horario no debe dejar turnos reservados fuera de la disponibilidad. En ese caso, el servicio debe rechazar la operaciÃ³n con un conflicto (`409`).

## 5. Consulta de disponibilidad

La disponibilidad se calcula a partir de:

1. Los horarios activos y vigentes del profesional.
2. La duraciÃ³n configurada para cada consulta.
3. La zona horaria del profesional.
4. Los bloqueos de agenda existentes.
5. Los turnos que se encuentran reservados.

Las franjas ofrecidas deben tener la duraciÃ³n completa de la consulta y encontrarse en el futuro.

La consulta de disponibilidad no reserva una franja. La API debe volver a validar la disponibilidad al momento de crear el turno para evitar reservas duplicadas o sobre horarios que hayan cambiado.

Los instantes se almacenan y transmiten con referencia horaria explÃ­cita. Las respuestas normalizan los instantes a UTC.

## 6. Bloqueos de agenda

El profesional puede crear bloqueos para impedir reservas durante determinados perÃ­odos.

Cada bloqueo contiene:

- Fecha y hora de inicio (`inicio`).
- Fecha y hora de finalizaciÃ³n (`fin`).
- Motivo opcional (`motivo`), de carÃ¡cter privado.

Los intervalos utilizan el formato semiabierto `[inicio, fin)`: incluyen el inicio y excluyen el final.

El motivo del bloqueo no debe mostrarse al paciente.

No se permite crear o modificar un bloqueo que se superponga con turnos reservados. La operaciÃ³n debe responder con `409 CONFLICT`.

Las operaciones de horarios, bloqueos y turnos se coordinan mediante transacciones y bloqueos de la fila del profesional para evitar conflictos entre escrituras concurrentes.

## 7. Reserva de turnos

El paciente autenticado puede reservar una franja disponible para un profesional visible y elegible.

La solicitud de reserva informa:

- Identificador del profesional (`profesional_id`).
- Instante de inicio (`inicio`).

El paciente se obtiene de la identidad autenticada. No debe permitirse que el cliente indique libremente el `paciente_id` de la reserva.

Al crear un turno, el backend verifica:

- Que el usuario estÃ© activo y tenga el rol de paciente.
- Que el profesional estÃ© visible y habilitado.
- Que exista un horario vigente.
- Que la franja respete la duraciÃ³n configurada.
- Que no exista un bloqueo que se superponga.
- Que no exista otro turno reservado en el mismo intervalo.
- Que el inicio sea futuro.

Si la operaciÃ³n es vÃ¡lida, se crea el turno con estado `reservado` y versiÃ³n inicial `1`.

Si la franja dejÃ³ de estar disponible, la API debe responder con un conflicto (`409`) sin generar una reserva duplicada.

## 8. ReprogramaciÃ³n y cancelaciÃ³n

### ReprogramaciÃ³n

El paciente o profesional titular puede reprogramar un turno reservado.

La solicitud debe incluir el nuevo inicio y la versiÃ³n actual del turno.

El backend vuelve a validar la disponibilidad y aumenta la versiÃ³n del turno al confirmar el cambio.

Si la versiÃ³n enviada estÃ¡ desactualizada, se devuelve `409 CONFLICT`.

### CancelaciÃ³n

El paciente o profesional titular puede cancelar un turno.

La cancelaciÃ³n modifica su estado a `cancelado`, registra `cancelado_en` e incrementa la versiÃ³n.

La cancelaciÃ³n no elimina fÃ­sicamente el registro: se conserva el historial.

### Estados posibles

| Estado | DescripciÃ³n |
|---|---|
| `reservado` | Turno confirmado y pendiente de atenciÃ³n. |
| `cancelado` | Turno cancelado por un titular autorizado. |
| `atendido` | AtenciÃ³n realizada; solo el profesional puede establecerlo. |
| `ausente` | El paciente no asistiÃ³; solo el profesional puede establecerlo. |

Las transiciones permitidas parten de `reservado`. Un turno finalizado no puede volver a reservarse mediante una modificaciÃ³n de estado.

## 9. AtenciÃ³n e informaciÃ³n clÃ­nica

La gestiÃ³n clÃ­nica estÃ¡ restringida al profesional responsable de la relaciÃ³n de atenciÃ³n.

Una ficha clÃ­nica corresponde a una pareja paciente-profesional. No se considera una historia clÃ­nica compartida entre todos los profesionales del sistema.

Para crear una ficha debe existir una relaciÃ³n de atenciÃ³n vÃ¡lida, segÃºn las reglas del servicio.

Las notas clÃ­nicas:

- Pertenecen a una ficha.
- Pueden asociarse opcionalmente a un turno atendido de la misma pareja.
- Contienen informaciÃ³n privada.
- Solo pueden consultarse por el profesional titular autorizado.

En esta versiÃ³n del contrato no se ofrecen operaciones de ediciÃ³n o eliminaciÃ³n de notas clÃ­nicas.

### Limitaciones y cuidados

- La demostraciÃ³n debe utilizar exclusivamente informaciÃ³n ficticia.
- No utilizar nombres, documentos, telÃ©fonos ni antecedentes mÃ©dicos reales.
- No mostrar notas clÃ­nicas en listados pÃºblicos.
- No incluir informaciÃ³n clÃ­nica en logs, mÃ©tricas ni correos.
- El administrador no tiene acceso clÃ­nico automÃ¡tico.
- La auditorÃ­a de modificaciones clÃ­nicas y las polÃ­ticas de retenciÃ³n deben revisarse antes de habilitar un uso productivo.

## 10. Respuestas y conflictos esperados

| SituaciÃ³n | Resultado esperado |
|---|---|
| Usuario sin autenticaciÃ³n intenta operar sobre recursos protegidos | `401 UNAUTHENTICATED` |
| Usuario autenticado sin permiso suficiente | `403 FORBIDDEN` |
| Recurso inexistente o ajeno | `404 NOT_FOUND` |
| Franja ocupada o bloqueo incompatible | `409 CONFLICT` |
| VersiÃ³n de turno desactualizada | `409 CONFLICT` |
| API o servicio temporalmente no disponible | `503 SERVICE_UNAVAILABLE` |

Los mensajes de error no deben exponer informaciÃ³n privada de otros pacientes o profesionales.

## 11. Guion de demostraciÃ³n del equipo

La demostraciÃ³n debe realizarse con cuentas y datos ficticios preparados previamente.

### Parte 1 â€” MÃ¡ximo: identidad y pacientes

1. Iniciar sesiÃ³n con `integracion.admin@ejemplo.invalid` y explicar los roles y la administraciÃ³n de perfiles sin mostrar credenciales.
2. Indicar que el acceso a datos se decide en el backend; no atribuir al administrador permisos automÃ¡ticos sobre turnos ajenos o datos clÃ­nicos.
3. Para la parte paciente, cambiar a `integracion.paciente@ejemplo.invalid` y mostrar solo su perfil y sus turnos.

### Parte 2 â€” Priscila: profesionales y directorio

1. Mostrar el directorio pÃºblico con los profesionales demo visibles.
2. Abrir `profesional2` y seÃ±alar zona, especialidad y trabajo ficticios.
3. Explicar que la visibilidad y la elegibilidad dependen tambiÃ©n del estado del usuario y de los catÃ¡logos activos.

### Parte 3 â€” Valentina: agenda y turnos

1. Iniciar sesiÃ³n con `integracion.profesional1@ejemplo.invalid`; mostrar sus horarios y una franja futura calculada por la aplicaciÃ³n.
2. Si se demuestra un bloqueo, elegir una franja futura sin turnos, crear un bloqueo ficticio, comprobar que deja de ofrecerse y eliminar ese bloqueo antes de continuar. No revelar el motivo al paciente.
3. Iniciar sesiÃ³n con `integracion.paciente@ejemplo.invalid`, consultar disponibilidad y reservar una franja futura libre de `profesional1`.
4. Abrir el turno reciÃ©n creado: mostrar estado `reservado` y versiÃ³n `1`; reprogramarlo a otra franja libre y comprobar la versiÃ³n `2`; cancelarlo y mostrar estado `cancelado` y versiÃ³n `3`.
5. Volver a `profesional1` y mostrar la ficha y la nota ficticias presembradas. El turno atendido histÃ³rico de la ficha no es el turno reciÃ©n reservado; no confundirlos.

La reserva, reprogramaciÃ³n, cancelaciÃ³n y cambios de bloqueo modifican la base aislada. Para repetir exactamente el guion, recrear esa base y cargar nuevamente el seed; volver a ejecutar el seed sobre la misma base no reinicia la agenda. No presentar esta demostraciÃ³n local como evidencia de pruebas de concurrencia, seguridad o despliegue.

## 12. PreparaciÃ³n previa de la demostraciÃ³n

Antes de exponer, comprobar:

- [ ] API y frontend disponibles.
- [ ] Perfil de ejecuciÃ³n identificado: mock o database.
- [ ] Cuentas ficticias preparadas.
- [ ] Profesional visible y elegible.
- [ ] Horarios de atenciÃ³n vigentes.
- [ ] Al menos una franja disponible.
- [ ] Datos ficticios de paciente y profesional.
- [ ] Turnos de prueba identificados.
- [ ] Bloqueo de agenda preparado o disponible para crear.
- [ ] Acceso clÃ­nico limitado al profesional titular.
- [ ] No existen datos personales o clÃ­nicos reales en pantalla.

En el perfil mock, aclarar que los cambios son temporales y se conservan solo mientras la instancia permanece activa.

En el perfil persistente, verificar que la base utilizada sea aislada y contenga exclusivamente datos ficticios. La disponibilidad no reserva una franja hasta que la API confirma la operaciÃ³n; la creaciÃ³n de un turno tampoco garantiza la entrega de una notificaciÃ³n. La auditorÃ­a clÃ­nica, retenciÃ³n y condiciones de uso sanitario requieren definiciones adicionales antes de producciÃ³n.

## 13. Glosario

| TÃ©rmino | DefiniciÃ³n |
|---|---|
| Agenda | OrganizaciÃ³n de los horarios de atenciÃ³n de un profesional. |
| Horario de atenciÃ³n | Regla recurrente que establece los dÃ­as y las franjas en que un profesional atiende. |
| Disponibilidad | Conjunto de franjas que pueden reservarse segÃºn la agenda vigente. |
| Bloqueo | PerÃ­odo durante el cual un profesional no admite nuevas reservas. |
| Turno | Reserva que relaciona a un paciente con un profesional en una fecha y horario determinados. |
| ReprogramaciÃ³n | ModificaciÃ³n de la fecha u horario de un turno existente. |
| CancelaciÃ³n | Cambio del estado de un turno a cancelado, conservando su historial. |
| Ficha clÃ­nica | Registro asociado a un paciente y a un profesional responsable. |
| Nota clÃ­nica | Registro de informaciÃ³n relacionada con una atenciÃ³n. |
| Zona horaria | Referencia geogrÃ¡fica utilizada para interpretar los horarios locales de atenciÃ³n. |
| Persistencia | ConservaciÃ³n de los datos en una base de datos, incluso despuÃ©s de reiniciar la aplicaciÃ³n. |
| TransacciÃ³n | Conjunto de operaciones que se ejecutan como una unidad para mantener la consistencia de los datos. |
