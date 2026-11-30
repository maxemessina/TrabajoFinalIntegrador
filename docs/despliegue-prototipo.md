# Preparación del despliegue del prototipo

Esta guía prepara dos servicios para PGSI-20, sin elegir proveedor ni afirmar que ya están publicados. La aceptación del prototipo requiere comprobar las URLs públicas, la navegación y la conexión entre ambos servicios después de integrar los módulos pendientes. El despliegue de la aplicación persistente corresponde a la entrega final.

## Alcance y precauciones

La API del prototipo usa `API_MODE=mock`: los datos y sesiones viven en memoria, son compartidos por quienes usen la misma instancia y se pierden al reiniciarla. Usar una única instancia para evitar que las solicitudes de una sesión lleguen a memorias distintas. No conectar PostgreSQL ni cargar datos reales; el mock no ofrece seguridad productiva, sus cuentas demo y buzón de recuperación son ficticios y no deben utilizarse para información sensible. Una publicación pública queda accesible a terceros.

`npm run start:mock` es el arranque específico del prototipo: requiere `API_MODE=mock` y rechaza `DATABASE_URL` con contenido antes de iniciar la API. El arranque normal `npm start` permanece disponible para la aplicación final y no debe usarse como sustituto de esta protección en el prototipo.

## API mock

Configurar un servicio Node.js con raíz de trabajo `backend`, Node.js `^22.18.0 || >=24`, instalación `npm ci --include=dev`, compilación `npm run build` y arranque `npm run start:mock`. El proveedor debe mantener disponible la carpeta compilada y las dependencias de ejecución entre compilación y arranque. No ejecutar migraciones ni seeds.

Configurar estas variables en el servicio:

| Variable | Valor para el prototipo |
| --- | --- |
| `NODE_ENV` | `production` |
| `API_MODE` | `mock` |
| `DATABASE_URL` | Ausente o vacía |
| `CORS_ORIGIN` | Origen HTTPS exacto del frontend, por ejemplo `https://portal.example`, sin ruta ni barra final |
| `PORT` | Puerto asignado por el proveedor; si no lo asigna, el servidor usa `3000` |

No es necesario `JWT_SECRET` para el mock. No agregar credenciales de PostgreSQL, secretos ni datos reales. Configurar el health check en `/api/v1/health`, que devuelve `{"data":{"status":"ok"}}`; health por sí solo **no** demuestra que el modo mock esté activo. Verificar el comando y las variables efectivas del servicio y probar el inicio de sesión demo.

## Frontend

Configurar un sitio estático con raíz de trabajo `frontend`, Node.js `^22.18.0 || >=24`, instalación `npm ci --include=dev`, compilación `npm run build` y directorio publicado `dist`. Configurar **antes de compilar**:

| Variable | Valor para el prototipo |
| --- | --- |
| `VITE_API_BASE_URL` | URL HTTPS pública de la API, incluida la ruta `/api/v1`, por ejemplo `https://api.example/api/v1` |
| `VITE_API_MODE` | `mock` |

Las variables `VITE_` se incorporan al build y son públicas: no colocar secretos. Si cambia la URL de la API o el modo, recompilar y volver a publicar. Configurar el proveedor para servir `index.html` en rutas de navegación del frontend, por ejemplo `/login` o `/pacientes`, sin reemplazar archivos estáticos inexistentes por HTML. `npm run preview` sirve solo para comprobar localmente el build, no como servidor público de producción.

El origen exacto del sitio publicado debe coincidir con `CORS_ORIGIN` de la API, incluido el esquema y el puerto si corresponde. Si el proveedor cambia el dominio, actualizar CORS y volver a comprobar. HTTPS en ambos servicios evita contenido mixto en el navegador.

## Comprobación después de publicar

1. Verificar desde la configuración del proveedor `API_MODE=mock`, `DATABASE_URL` vacía o ausente, `npm run start:mock` y una sola instancia. Consultar `/api/v1/health`.
2. Abrir la URL pública del frontend y una ruta directa como `/login`. Iniciar sesión con la cuenta demo administradora del [README del backend](../backend/README.md), consultar pacientes y probar una edición ficticia. Comprobar la consola/red del navegador si hay errores de CORS. La sesión del frontend se pierde al recargar la página.
3. Comprobar el preflight contra la API reemplazando las URL de ejemplo:

   ```sh
   curl -i -X OPTIONS "https://api.example/api/v1/pacientes/11111111-1111-4111-8111-111111111111" -H "Origin: https://portal.example" -H "Access-Control-Request-Method: PATCH" -H "Access-Control-Request-Headers: authorization,content-type"
   ```

   Debe responder `204`, con `Access-Control-Allow-Origin` igual al origen del frontend y autorización para `PATCH`, `authorization` y `content-type`. Repetir con otro origen y comprobar que no se devuelve `Access-Control-Allow-Origin`. CORS no reemplaza la autorización de la API.
4. Registrar las URLs, versión integrada, fecha y resultado de la comprobación en la entrega. Verificar que la información publicada no sugiera que la integración completa o la persistencia real ya están listas.

Las pruebas locales no sustituyen estas comprobaciones públicas. La integración completa con los módulos del equipo y la aceptación final de PGSI-20 siguen pendientes.
