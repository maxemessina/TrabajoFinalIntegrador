# Frontend

Base del portal con React, TypeScript, Vite y React Router. Incluye layout adaptable, navegación pública, cliente HTTP y flujos iniciales de sesión y consulta del perfil.

## Desarrollo local

Se requiere Node.js `^22.18.0 || >=24` y npm:

```sh
cd frontend
npm ci
npm run dev
```

Abrir la URL que informa Vite (habitualmente `http://localhost:5173`). Para comprobar el código:

```sh
npm run lint
npm run build
npm test
```

Para publicar con `BrowserRouter`, el servidor debe servir `index.html` para rutas de la aplicación que no correspondan a archivos estáticos. `npm run preview` permite revisar localmente el build.

## Estado y siguientes bloques

La API mock aislada de PGSI-29 permite registrarse, iniciar sesión, solicitar recuperación y consultar y editar el perfil con cuentas ficticias; también simula las rutas de usuarios, pacientes, catálogos, profesionales, agenda, disponibilidad, turnos, fichas y métricas. El tráfico usa eventos ficticios fijos, no visitas reales. En modo mock, la pantalla de recuperación permite consultar un buzón ficticio para direcciones `@ejemplo.invalid` y completar el restablecimiento sin correo real. El token no se incluye en la respuesta estándar de recuperación ni en la URL de la pantalla. El backend en modo PostgreSQL puede escribir en la base y no debe usarse como sustituto del perfil mock de evaluación. Sin configurar una API el frontend sigue navegable, pero informa que las operaciones de identidad no están disponibles y no envía peticiones.

Activar el perfil mock como indica el [README del backend](../backend/README.md), copiar `frontend/sample.env` a `frontend/.env`, completar `VITE_API_BASE_URL` con la URL base de esa API, incluido `/api/v1`, y conservar `VITE_API_MODE=mock`; reiniciar Vite. Las variables `VITE_` son públicas: no incluir secretos. Usar solo credenciales y datos ficticios.

El cliente usa el [contrato compartido](../docs/contrato-api.md): `POST /auth/login`, `POST /auth/registro`, `POST /auth/recuperacion`, `POST /auth/restablecimiento`, `GET /me` y `PATCH /me`. El buzón en `GET /mock/buzon/recuperacion?email=...` es una extensión exclusiva del perfil mock y solo entrega tokens temporales para cuentas ficticias `@ejemplo.invalid`; no forma parte del contrato compartido ni existe en el perfil PostgreSQL. La recuperación estándar no muestra tokens ni confirma si existe una cuenta. La sesión vive solo en memoria: se pierde al recargar o cerrar la pestaña, y cerrar sesión no revoca el token en el servidor.

Inicio ofrece acceso al listado de pacientes para los roles reconocidos. El listado consume `GET /pacientes` con búsqueda por nombre o apellido, filtro de estado, orden, paginación y cantidad filtrada; la API determina qué perfiles puede ver cada identidad. La exportación XLSX descarga todas las páginas accesibles con los filtros y orden aplicados, no solamente la página visible. El archivo incluye filtros, cantidad y atributos del perfil. Si detecta cambios de cantidad o registros repetidos durante la descarga, solicita volver a aplicar los filtros; la API no ofrece una instantánea transaccional entre páginas. El detalle muestra los atributos del perfil. El administrador puede crear una cuenta y su perfil mediante `POST /usuarios`, o asociar un usuario activo existente mediante `POST /pacientes`; también puede dar de baja el perfil tras confirmar. Paciente propio y administrador pueden editar la fecha de nacimiento; el nombre y apellido se guardan por separado en `PATCH /me` o `PATCH /usuarios/{id}`, respectivamente. Los demás módulos pendientes se muestran según los roles de la última respuesta de identidad. La navegación y los controles de interfaz no reemplazan la autorización de la API.

Para verificar la integración de identidad y pacientes, instalar también las dependencias del backend y ejecutar `npm run test:mock` desde `frontend/`. Las pruebas inician instancias HTTP mock aisladas en puertos libres, sin leer `.env` ni conectarse a PostgreSQL. Recorren el restablecimiento por el buzón simulado y el listado, detalle, alta, edición, baja y exportación de pacientes. Integran los clientes con la API; no reemplazan una prueba E2E visual en navegador.

Las pantallas de directorio y administración corresponden a Priscila; agenda, turnos e historial, a Valentina. No se consideran implementadas ni integradas.
