# Diagrama entidad-relación: Portal de Gestión para Profesionales de la Salud

## 1. Objetivo y alcance

Este documento describe el modelo PostgreSQL de esta revisión y mantiene su fuente editable en Markdown. Las migraciones `001`–`013` son la fuente de verdad del esquema; el diagrama contiene las 18 tablas que esas migraciones crean. Las reglas se identifican como restricciones de base o validaciones de servicio para no presentar propuestas como garantías del esquema.

El [contrato API v1](contrato-api.md) documenta representaciones, permisos, operaciones y ejemplos; continúa marcado como propuesta, no como aprobación de equipo.

Las páginas de requisitos compartidas como fotos cubren solo parte de `Prototipo_V1.1.pdf`; el documento completo y la plantilla oficial `Plantilla_entrega_prototipo_v3.docx` no están en este repositorio. Conservar la plantilla de entrega en DOCX y completarla en ese formato. El DER se adjunta por separado como archivo visual.

La consigna del **prototipo** pide un sistema navegable con respuestas mock y sin generar movimientos en la base de datos. El modelo siguiente contempla la **aplicación final** con persistencia real. Para evaluar el prototipo, usar datos ficticios y un modo mock sin escrituras persistentes; altas, bajas y modificaciones pueden simularse en memoria o responder 2xx, aclarando el comportamiento. Mantener la misma forma de respuesta acordada para no obligar al frontend a cambiar al conectar PostgreSQL.

El Markdown es la fuente descriptiva y `DER-final.drawio` es la fuente editable del diagrama; `DER-final.svg` y `DER-final.pdf` son sus exportaciones. Las tres representan el mismo esquema, incluidas las claves compuestas y restricciones implementadas. El formato de la plantilla oficial no reemplaza ni debe convertirse a partir de estos archivos del DER.

### Criterios de diseño propuestos

- Un usuario puede tener uno o más roles: paciente, profesional o administrador. Los datos específicos de paciente y profesional están en perfiles separados.
- Un profesional tiene una zona principal y una dirección de atención; puede tener varias especialidades. Varios consultorios o zonas por profesional quedan fuera de esta primera versión.
- El canal de contacto directo se resuelve inicialmente mostrando los datos de contacto autorizados del profesional; no se modela chat interno.
- La ficha de un paciente para un profesional se identifica por el par paciente-profesional. Las notas son privadas de ese profesional. No se asume una historia clínica compartida entre profesionales.
- Recordatorios, recuperación de contraseña y métricas se modelan para el producto final; en el prototipo pueden ser simulados.
- Se propone usar una zona horaria IANA por profesional, inicialmente `America/Argentina/Buenos_Aires`, y almacenar fechas de eventos como `timestamptz`.

## 2. Diagrama

El diagrama muestra las claves y los atributos que permiten entender las relaciones. El detalle completo de campos y reglas está en el diccionario de la sección 4. `PK` identifica una clave primaria; `FK`, una clave foránea; `UK`, un valor único.

```mermaid
erDiagram
    USUARIOS ||--o{ USUARIO_ROLES : tiene
    ROLES ||--o{ USUARIO_ROLES : asigna
    USUARIOS ||--o| PACIENTES : posee
    USUARIOS ||--o| PROFESIONALES : posee
    USUARIOS ||--o{ TOKENS_RECUPERACION : solicita
    USUARIOS ||--o{ TOKENS_VERIFICACION_EMAIL : verifica
    ZONAS ||--o{ PROFESIONALES : agrupa
    PROFESIONALES ||--o{ PROFESIONAL_ESPECIALIDADES : ofrece
    ESPECIALIDADES ||--o{ PROFESIONAL_ESPECIALIDADES : clasifica
    PROFESIONALES ||--o{ TRABAJOS_PROFESIONAL : publica
    PROFESIONALES ||--o{ HORARIOS_ATENCION : define
    PROFESIONALES ||--o{ BLOQUEOS_AGENDA : registra
    PROFESIONALES ||--o{ TURNOS : atiende
    PACIENTES ||--o{ TURNOS : reserva
    PACIENTES ||--o{ FICHAS_CLINICAS : tiene
    PROFESIONALES ||--o{ FICHAS_CLINICAS : administra
    FICHAS_CLINICAS ||--o{ NOTAS_CLINICAS : contiene
    TURNOS o|--o{ NOTAS_CLINICAS : contextualiza
    TURNOS ||--o{ NOTIFICACIONES : genera
    USUARIOS o|--o{ EVENTOS_VISITA : realiza
    PROFESIONALES o|--o{ EVENTOS_VISITA : recibe

    USUARIOS {
        uuid id PK
        string email UK
        string password_hash
        string nombre
        string apellido
        string estado
        boolean email_verificado
    }
    ROLES {
        smallint id PK
        string codigo UK
    }
    USUARIO_ROLES {
        uuid usuario_id PK, FK
        smallint rol_id PK, FK
    }
    PACIENTES {
        uuid id PK
        uuid usuario_id FK, UK
        date fecha_nacimiento
    }
    PROFESIONALES {
        uuid id PK
        uuid usuario_id FK, UK
        uuid zona_id FK
        string matricula UK
        string zona_horaria
    }
    ZONAS {
        uuid id PK
        string nombre
        string provincia
    }
    ESPECIALIDADES {
        uuid id PK
        string nombre UK
    }
    PROFESIONAL_ESPECIALIDADES {
        uuid profesional_id PK, FK
        uuid especialidad_id PK, FK
    }
    TRABAJOS_PROFESIONAL {
        uuid id PK
        uuid profesional_id FK
        string titulo
    }
    HORARIOS_ATENCION {
        uuid id PK
        uuid profesional_id FK
        smallint dia_semana
        time hora_inicio
        time hora_fin
    }
    BLOQUEOS_AGENDA {
        uuid id PK
        uuid profesional_id FK
        timestamptz inicio
        timestamptz fin
    }
    TURNOS {
        uuid id PK
        uuid paciente_id FK
        uuid profesional_id FK
        timestamptz inicio
        timestamptz fin
        string estado
        integer version
    }
    FICHAS_CLINICAS {
        uuid id PK
        uuid paciente_id FK
        uuid profesional_id FK
    }
    NOTAS_CLINICAS {
        uuid id PK
        uuid ficha_id FK
        uuid turno_id FK
        uuid paciente_id FK
        uuid profesional_id FK
        text contenido
    }
    NOTIFICACIONES {
        uuid id PK
        uuid turno_id FK
        integer turno_version
        string tipo
        string estado
    }
    TOKENS_RECUPERACION {
        uuid id PK
        uuid usuario_id FK
        string token_hash UK
        timestamptz expira_en
    }
    EVENTOS_VISITA {
        uuid id PK
        uuid usuario_id FK
        uuid profesional_id FK
        string tipo
        timestamptz ocurrido_en
    }
    TOKENS_VERIFICACION_EMAIL {
        uuid id PK
        uuid usuario_id FK
        string token_hash UK
        timestamptz expira_en
        timestamptz usado_en
    }
```

### Lectura de cardinalidades

`||` significa exactamente uno; `o|`, cero o uno; `o{`, cero o muchos. Por ejemplo, cada turno pertenece a un paciente y a un profesional, y cada uno puede tener muchos turnos. Una nota pertenece a una ficha y puede asociarse a un turno; un turno puede tener varias notas.

## 3. Convenciones comunes

- PostgreSQL; nombres de tablas y columnas en `snake_case`. Las PK son UUID salvo `roles` y las tablas de unión, que tienen clave compuesta.
- Cada PK UUID tiene un valor predeterminado `gen_random_uuid()` en PostgreSQL. `creado_en` y `actualizado_en` tienen `CURRENT_TIMESTAMP` como valor predeterminado al insertar; la actualización posterior de `actualizado_en` corresponde a la aplicación. Las tablas de unión tienen solo `creado_en`.
- `Obligatorio` significa `NOT NULL`; `opcional` admite `NULL`. Las longitudes de cadenas son límites máximos propuestos, no validación suficiente por sí sola.
- Todas las FKs creadas por las migraciones `001`–`013` usan `RESTRICT`; no se configura borrado en cascada. Los catálogos y usuarios se desactivan en vez de eliminarse cuando tienen referencias.
- Las migraciones son la fuente de verdad del esquema. Los modelos Sequelize describen las columnas y las asociaciones simples; algunas claves únicas de soporte y las dos FKs compuestas de `notas_clinicas` solo están declaradas por las migraciones. No depender de `sync({ force: true })` en producción.
- Se indica cada identificador con `_id`; las fechas de nacimiento usan `date`, horarios recurrentes `time` y eventos concretos `timestamptz`.

## 4. Diccionario de datos

En cada tabla se sobreentienden los campos comunes de la sección 3. Todos los ID listados son obligatorios salvo que se indique lo contrario.

### 4.1. Acceso y perfiles

#### `usuarios`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `nombre`, `apellido` | varchar(100) | Obligatorios. |
| `email` | varchar(254) | Obligatorio, único sin distinguir mayúsculas/minúsculas; normalizar y validar en el servidor. |
| `password_hash` | text | Obligatorio; hash seguro, nunca contraseña en texto plano. |
| `telefono` | varchar(30) | Opcional; solo mostrar si corresponde y está autorizado. |
| `estado` | varchar(20) | `activo` o `inactivo`; predeterminado `activo`. |
| `email_verificado` | boolean | Obligatorio; predeterminado `true`. Indica si se verificó el correo electrónico del usuario. |

#### `roles` y `usuario_roles`

| Tabla | Campos | Reglas |
|---|---|---|
| `roles` | `id` smallint PK, `codigo` varchar(30) | `codigo` único y limitado a `paciente`, `profesional` o `administrador`; los tres roles se cargan en la migración `002`. |
| `usuario_roles` | `usuario_id` UUID FK → `usuarios`, `rol_id` smallint FK → `roles` | PK compuesta (`usuario_id`, `rol_id`); un usuario puede tener varios roles. |

La asignación del rol y la creación de su perfil deben ser coherentes y ejecutarse en una transacción. Un perfil existente no habilita por sí solo el acceso si el rol fue retirado.

#### `pacientes`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `usuario_id` | UUID | FK única → `usuarios.id`: como máximo un perfil de paciente por usuario. |
| `fecha_nacimiento` | date | Opcional; no puede ser futura. |

#### `profesionales`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `usuario_id` | UUID | FK única → `usuarios.id`: como máximo un perfil profesional por usuario. |
| `zona_id` | UUID | FK → `zonas.id`, obligatoria. |
| `matricula` | varchar(100) | Obligatoria y única en este diseño; validar su formato según jurisdicción antes de implementar. |
| `descripcion` | text | Opcional; presentación pública. |
| `direccion_atencion` | varchar(255) | Obligatoria; lugar de atención. |
| `foto_url` | text | Opcional; referencia a imagen, no archivo binario. |
| `contacto_publico` | varchar(255) | Opcional; canal que el profesional autoriza mostrar. |
| `zona_horaria` | varchar(64) | Obligatoria; identificador IANA válido, por defecto `America/Argentina/Buenos_Aires`. |
| `duracion_consulta_min` | integer | Obligatoria y positiva; duración predeterminada para generar disponibilidad. |
| `visible` | boolean | Obligatorio; controla su aparición en el directorio, sin borrar datos históricos. |

Se propone una matrícula única global para simplificar. Si una persona puede tener varias matrículas o existe numeración repetida por jurisdicción/profesión, reemplazarla por una entidad de matrículas con clave adecuada antes de migrar.

#### `tokens_recuperacion`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `usuario_id` | UUID | FK → `usuarios.id`. |
| `token_hash` | varchar(255) | Obligatorio, único; guardar solo el hash de un token aleatorio. |
| `expira_en` | timestamptz | Obligatorio. |
| `usado_en` | timestamptz | Opcional; se completa al consumir el token. |

El token es de un solo uso, expira y su consumo debe ser atómico. No incluirlo en logs. La respuesta pública de recuperación no debe revelar si el email existe.

#### `tokens_verificacion_email`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `usuario_id` | UUID | FK → `usuarios.id`; obligatorio. |
| `token_hash` | varchar(255) | Obligatorio y único; almacenar solo el hash del token. |
| `expira_en` | timestamptz | Obligatorio; fecha y hora de expiración. |
| `usado_en` | timestamptz | Opcional; se completa cuando se consume el token. |
| `creado_en` | timestamptz | Obligatorio; predeterminado `CURRENT_TIMESTAMP`. |
| `actualizado_en` | timestamptz | Obligatorio; predeterminado `CURRENT_TIMESTAMP`. |

El token se utiliza para verificar el correo asociado a un usuario. Su hash no debe exponerse ni incluirse en logs. La tabla tiene un índice sobre `usuario_id` para consultar los tokens de cada usuario.

### 4.2. Directorio y catálogos

#### `zonas`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `nombre` | varchar(100) | Obligatorio; localidad o zona de cobertura. |
| `provincia` | varchar(100) | Obligatoria. |
| `activa` | boolean | Obligatoria; predeterminado `true`. |

La migración `004` aplica unicidad a (`provincia`, `nombre`) normalizados sin distinguir mayúsculas/minúsculas con la intercalación ICU `und-x-icu`. Se propone Argentina como alcance inicial; ampliar el modelo si se necesitan otros países.

#### `especialidades`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `nombre` | varchar(100) | Obligatorio y único sin distinguir mayúsculas/minúsculas con la intercalación ICU `und-x-icu`. |
| `activa` | boolean | Obligatoria; predeterminado `true`. |

#### `profesional_especialidades`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `profesional_id` | UUID | FK → `profesionales.id`; parte de la PK. |
| `especialidad_id` | UUID | FK → `especialidades.id`; parte de la PK. |

PK compuesta: (`profesional_id`, `especialidad_id`). La creación/publicación de un profesional requiere al menos una especialidad activa; esta regla se valida en el servicio.

#### `trabajos_profesional`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `profesional_id` | UUID | FK → `profesionales.id`. |
| `titulo` | varchar(150) | Obligatorio. |
| `descripcion` | text | Opcional; contenido de su perfil público. |
| `imagen_url` | text | Opcional. |
| `visible` | boolean | Obligatorio; indica si se publica. |

Solo publicar material autorizado y sin datos identificatorios de pacientes. La carga, validación y almacenamiento físico de archivos no se resuelven con este DER.

### 4.3. Disponibilidad y turnos

#### `horarios_atencion`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `profesional_id` | UUID | FK → `profesionales.id`. |
| `dia_semana` | smallint | Obligatorio; 1 = lunes, 7 = domingo. |
| `hora_inicio`, `hora_fin` | time | Obligatorios; hora local del profesional, con `hora_inicio < hora_fin`. |
| `vigente_desde`, `vigente_hasta` | date | Inicio obligatorio y fin opcional, inclusivos; `vigente_hasta >= vigente_desde`. |
| `activo` | boolean | Obligatorio; permite desactivar la regla. |

Cada fila define una franja semanal recurrente. Una franja no cruza medianoche: si hace falta, se divide en dos. La base valida día, horas y vigencia; la prevención de solapamientos de horarios activos es una validación transaccional del servicio, no una restricción de base.

#### `bloqueos_agenda`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `profesional_id` | UUID | FK → `profesionales.id`. |
| `inicio`, `fin` | timestamptz | Obligatorios; `inicio < fin`. Intervalo semiabierto `[inicio, fin)`. |
| `motivo` | varchar(255) | Opcional y privado; no mostrar al paciente. |

Permite bloquear horas, días o períodos. La base valida `inicio < fin`, pero no define una restricción de exclusión entre bloqueos y turnos. El servicio rechaza un bloqueo que colisiona con turnos reservados; crea y modifica bloqueos en una transacción bloqueando la fila del profesional, coordinada con las operaciones de turnos y horarios.

#### `turnos`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `paciente_id` | UUID | FK → `pacientes.id`. |
| `profesional_id` | UUID | FK → `profesionales.id`. |
| `inicio`, `fin` | timestamptz | Obligatorios; `inicio < fin`. Se conservan aunque cambie la duración configurada. |
| `estado` | varchar(20) | Obligatorio: `reservado`, `cancelado`, `atendido` o `ausente`. |
| `version` | integer | Obligatoria, inicial 1; aumentar al modificar fecha, horario o estado. |
| `cancelado_en` | timestamptz | Opcional; obligatorio si el estado es `cancelado`. |

Restricciones y reglas implementadas en esta revisión:

1. Los intervalos son `[inicio, fin)`: un turno puede empezar justo cuando termina otro.
2. La migración `009` aplica checks para intervalo, estado, versión positiva y consistencia de `cancelado_en`, además de una exclusión GiST para que los turnos `reservado` de un profesional no se solapen. La exclusión permite intervalos contiguos y no cubre bloqueos.
3. La reserva y reprogramación verifican horario vigente, duración, zona horaria, bloqueos y otros turnos reservados. Las operaciones de turnos, bloqueos y horarios toman el bloqueo transaccional de la fila del profesional para coordinar esas escrituras; la protección frente a bloqueos es de la aplicación, no una restricción que proteja escrituras SQL externas a los servicios.
4. El servicio rechaza cambios de horario que dejarían turnos reservados fuera de disponibilidad, valida permisos y respeta versión/transiciones. La validación no depende del calendario del frontend.

### 4.4. Gestión clínica

#### `fichas_clinicas`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `paciente_id` | UUID | FK → `pacientes.id`. |
| `profesional_id` | UUID | FK → `profesionales.id`. |

Restricción única (`paciente_id`, `profesional_id`). Se propone crear la ficha cuando exista una relación de atención válida, verificando los permisos en el servicio.

#### `notas_clinicas`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `ficha_id` | UUID | FK → `fichas_clinicas.id`. |
| `turno_id` | UUID | FK opcional → `turnos.id`; si existe, debe corresponder al mismo paciente y profesional que la ficha. |
| `paciente_id`, `profesional_id` | UUID | Obligatorios; copias técnicas de los titulares de la ficha para reforzar integridad con claves foráneas compuestas. |
| `contenido` | text | Obligatorio; evolución o nota clínica. |

Las FKs compuestas (`ficha_id`, `paciente_id`, `profesional_id`) y (`turno_id`, `paciente_id`, `profesional_id`) implementadas por la migración `012` garantizan la correspondencia; la segunda permite `turno_id` nulo. Para que esas FKs puedan referenciar sus destinos, la misma migración agrega claves únicas de soporte (`id`, `paciente_id`, `profesional_id`) a `fichas_clinicas` y `turnos`. Esas restricciones compuestas no se expresan completas mediante las asociaciones Sequelize de los modelos. El servicio obtiene los titulares de la ficha y valida permisos y estado del turno. El profesional dueño de la ficha es el autor responsable en este diseño; registrar auditoría de cambios antes de habilitar edición o eliminación clínica en producción.

### 4.5. Notificaciones y métricas

#### `notificaciones`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `turno_id` | UUID | FK → `turnos.id`. |
| `turno_version` | integer | Obligatoria; versión del turno que originó el envío. |
| `tipo` | varchar(40) | Obligatorio: `confirmacion_paciente`, `recordatorio_paciente` o `resumen_profesional`. |
| `estado` | varchar(20) | Obligatorio: `pendiente`, `enviando`, `enviada`, `fallida` o `cancelada`. |
| `programada_para` | timestamptz | Obligatoria; momento previsto de envío. |
| `enviada_en` | timestamptz | Opcional; obligatorio si `estado = enviada`. |
| `intentos` | integer | Obligatorio, inicial 0; no negativo. |
| `ultimo_error` | varchar(500) | Opcional; mensaje sanitizado, sin datos clínicos ni secretos. |

Única (`turno_id`, `turno_version`, `tipo`) para evitar crear trabajos duplicados. Al reprogramar o cancelar se invalidan trabajos pendientes de versiones anteriores y se comprueba estado/versión antes del envío. La confirmación se programa al reservar; el recordatorio del paciente y el aviso al profesional, 24 horas antes. Si restan 24 horas o menos se omite el recordatorio del paciente y se programa el aviso profesional inmediatamente. El tipo `resumen_profesional` es un aviso sin contenido clínico y no se genera retroactivamente para turnos anteriores.

El trabajador de envío reclama tareas de forma atómica y permite reintentos controlados. La unicidad de la fila **no garantiza por sí sola entrega exactamente una vez**: se usa idempotencia del proveedor con las limitaciones de este. La ficha clínica y el resumen previo son sensibles; el aviso profesional no incluye esos datos y enlaza a las áreas autenticadas. Antes de enviar contenido clínico por email deben definirse consentimiento y canal seguro.

#### `eventos_visita`

| Campo | Tipo | Regla y finalidad |
|---|---|---|
| `id` | UUID | PK. |
| `usuario_id` | UUID | FK opcional → `usuarios.id`; `NULL` para visita anónima. |
| `profesional_id` | UUID | FK → `profesionales.id`; obligatorio para `visita_perfil` y `NULL` para `visita_inicio`. |
| `tipo` | varchar(30) | Obligatorio: `visita_inicio` o `visita_perfil`. |
| `ocurrido_en` | timestamptz | Obligatorio. |

Es una propuesta mínima para contar **visitas de página**, no visitantes únicos ni una solución completa de analítica. No guardar IP, cookies ni información clínica en esta tabla. Definir retención, consentimiento y configuración de privacidad antes de activarla; el prototipo puede usar métricas mock.

## 5. Relaciones, integridad y borrado

| Relación | Cardinalidad y regla |
|---|---|
| Usuario ↔ rol | Muchos a muchos mediante `usuario_roles`; al menos un rol para usar el sistema es una regla de servicio, no una restricción de base. |
| Usuario → paciente/profesional | Como máximo un perfil de cada tipo por usuario; puede tener ambos si tiene ambos roles. |
| Zona → profesional | Una zona principal por profesional; una zona puede tener muchos profesionales. |
| Profesional ↔ especialidad | Muchos a muchos; exigir una especialidad activa para publicar es una regla de servicio. |
| Profesional → trabajos, horarios, bloqueos y turnos | Uno a muchos. |
| Paciente → turno | Uno a muchos; cada turno tiene un único paciente. |
| Paciente + profesional → ficha | Una ficha por combinación; contiene cero o más notas. |
| Ficha → nota → turno | Cada nota pertenece a una ficha y puede referenciar un turno de esa misma pareja paciente-profesional. |
| Turno → notificaciones | Uno a muchos, con unicidad por versión y tipo. |
| Usuario → tokens de recuperación/verificación | Uno a muchos; cada token pertenece a un usuario. Los hashes de ambos tipos son únicos. |
| Usuario/profesional → eventos de visita | Cada referencia es opcional; un usuario o profesional puede estar asociado a cero o muchos eventos. `tipo` condiciona si `profesional_id` debe ser nulo. |

Las claves candidatas y foráneas compuestas implementadas son:

| Tabla | Clave o restricción | Uso |
|---|---|---|
| `zonas` | Única normalizada (`provincia`, `nombre`) | Evita repetir una localidad dentro de la provincia, sin distinguir mayúsculas y minúsculas. |
| `fichas_clinicas` | Única (`paciente_id`, `profesional_id`) | Una ficha por pareja. También única (`id`, `paciente_id`, `profesional_id`) como destino de la FK de notas. |
| `turnos` | Única (`id`, `paciente_id`, `profesional_id`) | Clave de soporte para validar que el turno asociado a una nota corresponde a los titulares de la ficha. |
| `notas_clinicas` | FK (`ficha_id`, `paciente_id`, `profesional_id`) y FK opcional (`turno_id`, `paciente_id`, `profesional_id`) | Ambas impiden combinar una ficha o un turno con titulares distintos. `turno_id` puede ser nulo. |
| `notificaciones` | Única (`turno_id`, `turno_version`, `tipo`) | Evita duplicar el mismo tipo para una versión del turno. |

`usuarios.email` tiene un índice único sobre `lower(email)`; `especialidades.nombre`, sobre `lower(nombre COLLATE "und-x-icu")`; y `zonas`, la clave normalizada indicada arriba. No son restricciones únicas ordinarias sobre el texto original. `turnos` además tiene una exclusión GiST que impide intervalos reservados solapados por profesional.

No usar `ON DELETE CASCADE` desde usuarios, pacientes, profesionales, turnos o fichas hacia información clínica o transaccional. En la primera versión, desactivar usuarios/catálogos y cancelar turnos según corresponda; conservar el historial. La eliminación definitiva y sus plazos requieren definir obligaciones legales y una política específica antes de producción.

## 6. Consultas y reportes previstos

| Necesidad | Datos de referencia | Regla |
|---|---|---|
| Directorio | `profesionales`, `usuarios`, `zonas`, `especialidades` | Solo profesionales visibles con usuario activo y catálogo activo; filtrar por nombre, zona y especialidad. |
| Disponibilidad | `horarios_atencion`, `bloqueos_agenda`, `turnos` | Generar franjas en zona horaria del profesional; restar bloqueos y turnos reservados. |
| Mis turnos / agenda | `turnos`, `pacientes`, `profesionales`, `usuarios` | Limitar por identidad y rol; ordenar por fecha. |
| Ficha y evolución | `fichas_clinicas`, `notas_clinicas`, `turnos` | Restringir al profesional dueño; nunca incluir notas en respuestas públicas. |
| Ocupación | `turnos` y disponibilidad de la agenda | Definir período y fórmula; no confundir turnos reservados con capacidad total. |
| Ausentismo | `turnos` | Por ejemplo, ausentes / (`atendidos` + `ausentes`) por período, excluyendo cancelados; manejar denominador cero. |
| Tráfico | `eventos_visita` | Conteo de visitas por tipo y período; no representa usuarios únicos. |

Como criterio de evaluación acordado, los listados deben soportar orden, filtros, página, límite y total; el frontend debe ofrecer búsqueda, paginación, detalle y exportación PDF o XLSX. En el prototipo, las escrituras se simulan. Esto describe el criterio funcional, no certifica que cada entidad esté completa en la entrega final; consultar los README de backend y frontend para el alcance implementado en esta revisión.

### Índices y restricciones de acceso

Las migraciones crean índices únicos normalizados para email, zonas y especialidades; índices inversos para las tablas de unión; índices de zona para profesionales, profesional para trabajos, usuario para tokens, profesional/día para horarios, profesional/inicio para bloqueos y turnos, paciente/inicio para turnos, ficha/fecha para notas, estado/fecha para notificaciones y tipo/fecha o profesional/fecha para eventos. La migración `009` también crea la exclusión GiST de turnos reservados. No se crea un índice independiente de visibilidad para profesionales.

También se crea un índice sobre `tokens_verificacion_email.usuario_id` para consultar los tokens de verificación asociados a cada usuario.

Esta lista describe el esquema de las migraciones `001`–`013`; revisar el plan de consultas antes de añadir otros índices. Para búsqueda parcial insensible a mayúsculas, evaluar `pg_trgm` si el volumen lo justifica.

## 7. Seguridad y datos sensibles

- Solo el dueño autorizado de una ficha accede a sus notas; un administrador del portal **no recibe acceso clínico automático**. Cualquier acceso del paciente a su historia requiere definir el alcance y las reglas por separado.
- Validar autorización en cada endpoint usando la identidad autenticada, no IDs o roles enviados por el cliente. No devolver `password_hash`, hashes de tokens, motivos privados de bloqueo ni datos clínicos en el directorio o reportes públicos.
- Usar HTTPS, contraseñas con hash resistente, secretos fuera del repositorio, datos demo ficticios, backups protegidos y logs sin contenido clínico ni credenciales.
- Esta propuesta no sustituye una revisión legal y de seguridad sobre datos de salud, consentimiento, acceso, auditoría, retención y envío de información antes de una puesta en producción real.

## 8. Guía de trabajo del equipo

| Responsable previsto | Entidad evaluable y aporte | Coordinación |
|---|---|---|
| Máximo | Pacientes: listado, detalle, formulario, exportación y CRUD API; usuarios, roles, arquitectura, migraciones e integración. | Define contratos y claves compartidas; revisa relaciones y combina cambios en `dev`. |
| Priscila | Profesionales: listado, detalle, formulario, exportación y CRUD API; zonas, especialidades y directorio. | Coordina con Máximo los perfiles y con Valentina el ID y disponibilidad del profesional. |
| Valentina | Turnos: listado, detalle, formulario, exportación y CRUD API; horarios, bloqueos y gestión clínica. | Coordina los IDs de paciente/profesional y las reglas transaccionales de agenda. |

Cada integrante debe dejar trazabilidad propia en Git y cubrir frontend y backend de su entidad. Las responsabilidades anteriores siguen la planificación del tablero; no impiden colaborar en otros módulos. Antes de trabajar en paralelo:

1. Máximo comparte la migración base y los contratos de IDs, roles, errores y paginación.
2. Cada integrante acuerda sus migraciones y asociaciones antes de crear tablas que dependan de otras; documenta en el PR cualquier modificación del contrato.
3. Cargar datos ficticios coherentes: usuarios/roles y catálogos primero; pacientes y profesionales después; relaciones, horarios, turnos, fichas y notas al final.
4. Probar datos normales, búsqueda sin resultados, IDs inexistentes, permisos, límites de página, solapamientos, cancelación y correspondencia ficha/turno. No usar información clínica real.
5. Para la entrega: revisar que el diagrama exportado sea legible y coincida con el modelo efectivamente implementado, y adjuntarlo o enlazarlo según la plantilla.

## 9. Decisiones abiertas antes de producción

1. Confirmar con el equipo la unicidad y jurisdicción de matrículas, y si cada profesional necesita más de un consultorio o zona.
2. Definir el acceso del paciente a su propia historia, auditoría clínica, retención y política de eliminación con asesoramiento apropiado.
3. Acordar qué ocurre con recordatorios cuando se reserva con menos de 24 horas de anticipación y cuándo se avisa al profesional.
4. Definir consentimiento y canal seguro antes de enviar cualquier resumen clínico; considerar una notificación sin datos sensibles.
5. Precisar fórmula de ocupación, uso de analítica y política de privacidad; el modelo de visitas propuesto no mide usuarios únicos.
6. Confirmar con el docente que el modo mock separado es válido si también se presenta una versión final con persistencia real.
