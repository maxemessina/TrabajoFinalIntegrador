# Frontend

Base del portal con React, TypeScript, Vite y React Router. Este primer bloque incluye layout adaptable, navegación pública y página de ruta inexistente.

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
```

Para publicar con `BrowserRouter`, el servidor debe servir `index.html` para rutas de la aplicación que no correspondan a archivos estáticos. `npm run preview` permite revisar localmente el build.

## Estado y siguientes bloques

Esta base **no realiza peticiones** y no está conectada a ninguna API. La API mock aislada corresponde a PGSI-29 y está pendiente; el backend actual puede escribir en PostgreSQL y no debe usarse como sustituto del perfil mock de evaluación. No se requieren variables de entorno para este bloque.

En PGSI-13 quedan pendientes el cliente HTTP conforme al [contrato compartido](../docs/contrato-api.md), la sesión, las rutas protegidas y los flujos de login, registro, recuperación y perfil. Las pantallas de directorio y administración corresponden a Priscila; agenda, turnos e historial, a Valentina. No se consideran implementadas ni integradas.
