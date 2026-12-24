# Evidencia del prototipo: agenda y turnos

**Fecha:** 30/11/2026<br>
**Alcance:** recorrido individual del prototipo con datos ficticios y API en memoria (`API_MODE=mock`). No es una validación de seguridad real, concurrencia ni persistencia PostgreSQL.

## Preparación

1. Seguir las instrucciones de modo mock del [backend](../backend/README.md); configurar `API_MODE=mock`, `PORT=3417` y `CORS_ORIGIN=http://127.0.0.1:5175`, y dejar `DATABASE_URL` vacía en el archivo local seleccionado.
2. Iniciar la API desde `backend/` con `npm ci` y `npm run dev`.
3. Configurar `frontend/.env` con `VITE_API_BASE_URL=http://127.0.0.1:3417/api/v1` y `VITE_API_MODE=mock`; desde `frontend/`, ejecutar `npm ci` y `npm run dev -- --host 127.0.0.1 --port 5175 --strictPort`.
4. Usar únicamente las cuentas y datos ficticios `@ejemplo.invalid` documentados en el backend. El estado escrito por la API mock es temporal y se reinicia al reiniciar el proceso.

## Recorrido de navegación y evidencia observada

El recorrido se ejecutó el 30/11/2026 en el navegador contra una instancia mock aislada, con cuentas y datos ficticios:

| Rol | Navegación / acción | Resultado |
|---|---|---|
| Paciente | Iniciar sesión y abrir **Mis turnos**. Filtrar por estado y revisar orden/paginación. | Se mostraron dos turnos después de reservar uno; el filtro `cancelado` devolvió uno y el filtro `reservado` sin coincidencias mostró cero. Estaban visibles el total, los controles de orden y la paginación. |
| Paciente | Consultar disponibilidad, reservar una franja, abrir el detalle, reprogramar y cancelar. | Se reservó el 07/12/2026 a las 09:00, se reprogramó al 14/12 a las 09:30 y se canceló. El detalle reflejó las versiones 1, 2 y 3 y el estado final `Cancelado`. |
| Paciente | Exportar el listado a PDF y XLSX. | La interfaz confirmó la generación de ambos formatos. Las pruebas automatizadas comprueban la exportación XLSX y el recorrido completo de páginas. |
| Profesional | Abrir **Disponibilidad** y **Historial clínico**. Crear un horario y un bloqueo ficticios; consultar fichas y notas. | La navegación profesional mostró ambos módulos; el horario y el bloqueo nuevos aparecieron en pantalla y se visualizó la nota ficticia de la ficha demo. Las pruebas de API cubren actualización y baja. |
| Administrador | Intentar abrir **Historial clínico**. | El menú no ofrece la ruta clínica y la navegación directa redirigió al inicio de sesión; la prueba de API mock verifica la respuesta `403`. |

La suite de cliente además comprueba paginación de turnos con dos registros y páginas de un elemento. Las pruebas de pacientes validan búsqueda textual, filtros, orden, totales y paginación con más de una coincidencia.

El historial utiliza fichas/notas del perfil mock; las pruebas también verifican que una nota no se vincule a un turno de otra pareja paciente-profesional. Estos casos son simulaciones locales, no evidencia de controles contra una base persistente.

## Matriz de pruebas de aceptación — PGSI-27

| Requisito | Prueba ejecutada / resultado | Evidencia y limitación |
|---|---|---|
| Navegación mock para paciente y profesional: turnos, disponibilidad e historial | **Aprobado** en el recorrido manual de navegador del 30/11/2026, descrito arriba. | Interfaz conectada a API mock con datos ficticios en memoria; no prueba un deploy ni PostgreSQL. |
| Horarios y bloqueos: listado/detalle y altas, modificaciones y bajas | **Aprobado** en Newman: `GET` listado/detalle, `POST`, `PATCH` y `DELETE`; tests de API mock de agenda aprobados. | El estado se descarta al detener la instancia; no es una prueba de concurrencia real. |
| Turnos: listado filtrado/ordenado/paginado con total, detalle, reserva, reprogramación y cancelación | **Aprobado** por la colección Newman y la integración frontend; el recorrido de navegador registró listado/detalle y versiones 1→2→3. | Se verificó el perfil mock. La versión persistente PostgreSQL y la exclusión transaccional no forman parte de esta aceptación. |
| Historia clínica: acceso profesional y denegación para ADMIN | **Aprobado**: Newman consultó ficha/notas y verificó `403` para ADMIN; prueba mock de fichas aprobada. | Solo datos clínicos ficticios mock; no sustituye una revisión de seguridad. |
| Exportación de agenda/turnos PDF y XLSX | **Aprobado** en el recorrido del navegador; la suite `npm run test:mock` verifica la exportación XLSX y la paginación completa. | Archivos generados en el cliente frontend; no hay endpoint de exportación Postman. |
| Postman JSON del recorrido PGSI-27 | **Aprobado** con Newman 6.2.3 contra una instancia mock local: 29 solicitudes, 24 scripts de prueba, 24 aserciones; cero solicitudes, scripts o aserciones fallidas. | La ejecución usó `base_url=http://localhost:3011/api/v1`; la colección mantiene `localhost:3000` como valor predeterminado. No equivale a una verificación en el Postman UI. |
| Comprobaciones automáticas y build/lint frontend y backend | **Aprobado**: frontend `npm test` 29/29, `npm run test:mock` 13/13; backend mock 7/7; lint y build de ambos paquetes completados sin errores. | Las suites verifican el código local y las rutas mock, no el despliegue. |

No se ejecutaron pruebas contra una URL pública ni contra PostgreSQL. No quedan verificadas en esta matriz la concurrencia real de reservas/bloqueos, las ramas/perfiles de todos los integrantes, el acceso efectivo al tablero ni la integración de módulos fuera del alcance PGSI-27.

## Postman

Importar [`postman/PGSI-29-agenda.json`](../postman/PGSI-29-agenda.json) y ejecutar las carpetas en orden. La colección realiza login con cuentas demo, descubre IDs ficticios y prepara automáticamente la fecha de agenda para la semana siguiente. Requiere que la API mock esté disponible en `http://localhost:3000/api/v1`; ajustar `base_url` si usa otro puerto.

La colección prueba listado y detalle del paciente propio, búsqueda/paginación de pacientes y las operaciones de agenda, reserva, detalle, reprogramación y cancelación de turnos, además de CRUD de horarios/bloqueos y consulta autorizada de fichas/notas. Incluye una consulta denegada de fichas como administrador. Las exportaciones PDF/XLSX se generan en el cliente frontend, por lo que su verificación se hace desde **Mis turnos**, no mediante un endpoint de Postman.

## Comprobaciones automatizadas

Desde `frontend/`:

```sh
npm test
npm run test:mock
```

Desde `backend/`:

```sh
node --test tests/integration/mock-turnos.test.ts tests/integration/mock-agenda.test.ts tests/integration/mock-fichas.test.ts tests/integration/mock-pacientes.test.ts tests/integration/mock-aislamiento.test.ts
```

Las pruebas mock cubren filtros, totales y paginación de turnos; consulta de detalle; reserva, reprogramación, cancelación y versiones; CRUD de horarios/bloqueos; permisos simulados de fichas/notas; y generación de XLSX. La prueba de cliente verifica también el orden y los metadatos al paginar resultados. La regresión final de PostgreSQL, la seguridad real y el comportamiento concurrente quedan fuera de esta evidencia del prototipo.

Para repetir la verificación de Newman documentada arriba, iniciar la API desde `backend/` en PowerShell:

```powershell
$env:API_MODE='mock'
$env:DATABASE_URL=''
$env:PORT='3011'
node src/server.ts
```

En otra terminal, desde la raíz, ejecutar:

```sh
npx --yes newman run postman/PGSI-29-agenda.json --env-var "base_url=http://localhost:3011/api/v1"
```

Comprobaciones repetidas para esta integración: `npm test` (29 aprobadas), `npm run test:mock` (13 aprobadas), las pruebas backend mock indicadas en la matriz (7 aprobadas), Newman (29 solicitudes y 24 aserciones aprobadas), y lint/build de frontend y backend finalizados correctamente.
