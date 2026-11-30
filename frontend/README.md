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

La API mock aislada de PGSI-29 permite registrarse, iniciar sesión, solicitar recuperación y consultar y editar el perfil con cuentas ficticias; también simula las rutas de usuarios, pacientes, catálogos, profesionales, agenda, disponibilidad, turnos, fichas y métricas. El tráfico usa eventos ficticios fijos, no visitas reales. No entrega correos ni tokens de recuperación al frontend, por lo que el restablecimiento exitoso solo puede probarse por ahora con un adaptador inyectado en las pruebas del backend. El backend en modo PostgreSQL puede escribir en la base y no debe usarse como sustituto del perfil mock de evaluación. Sin configurar una API el frontend sigue navegable, pero informa que las operaciones de identidad no están disponibles y no envía peticiones.

Activar el perfil mock como indica el [README del backend](../backend/README.md), copiar `frontend/sample.env` a `frontend/.env` y completar `VITE_API_BASE_URL` con la URL base de esa API, incluido `/api/v1`; reiniciar Vite. Las variables `VITE_` son públicas: no incluir secretos. Usar solo credenciales y datos ficticios.

El cliente usa el [contrato compartido](../docs/contrato-api.md): `POST /auth/login`, `POST /auth/registro`, `POST /auth/recuperacion`, `POST /auth/restablecimiento`, `GET /me` y `PATCH /me`. El perfil permite editar nombre, apellido y teléfono; email y roles son de solo lectura. La recuperación no muestra tokens ni confirma si existe una cuenta; la pantalla de restablecimiento acepta manualmente un token. El mecanismo para entregarlo mediante un enlace o correo queda pendiente y no está integrado. La sesión vive solo en memoria: se pierde al recargar o cerrar la pestaña, y cerrar sesión no revoca el token en el servidor.

Inicio ofrece accesos existentes y muestra, sin enlaces, módulos pendientes según los roles de la última respuesta de identidad. Un usuario con varios roles ve la unión de sus áreas; el administrador no recibe acceso clínico o a turnos por ese rol. La navegación y el guard de sesión son ayudas de interfaz, no reemplazan la autorización de la API. No hay rutas de módulos protegidas por rol hasta que esos módulos se implementen.

Para verificar la integración de identidad, instalar también las dependencias del backend y ejecutar `npm run test:mock` desde `frontend/`. La prueba inicia una instancia HTTP mock aislada en un puerto libre, sin leer `.env` ni conectarse a PostgreSQL. Se verificaron además los flujos navegables con el servidor configurado con `API_MODE=mock`; no se ha verificado el restablecimiento exitoso desde el navegador por la limitación indicada.

Las pantallas de directorio y administración corresponden a Priscila; agenda, turnos e historial, a Valentina. No se consideran implementadas ni integradas.
