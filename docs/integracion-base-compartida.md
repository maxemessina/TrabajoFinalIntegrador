# Inicio local con la base compartida

Guía provisional para trabajar en la entrega final con frontend y backend locales y una base PostgreSQL compartida en Render. No modifica los servicios publicados del prototipo.

## Antes de comenzar

- Instalar Git, Node.js `^22.18.0 || >=24` y npm. No es necesario instalar PostgreSQL localmente para usar la base compartida.
- Tener el repositorio en la versión acordada con el equipo. La guía y los cambios de PGSI-30 estarán en `dev` solo después de integrarlos; mientras tanto, usar la rama indicada por quien los preparó. No descartar cambios propios al cambiar de rama.
- Pedir a quien administra la base que habilite la IP pública de tu conexión en Render. Si cambia tu IP, tendrá que actualizarla.
- Recibir por un canal privado la **External Database URL** y la contraseña de las cuentas demo. La URL contiene credenciales de PostgreSQL: no publicarla, subirla a Git ni colocarla en el frontend.

La base ya debe tener las migraciones y el seed de integración aplicados por la persona que la preparó. No repetirlos por cuenta propia: coordinar cualquier cambio de esquema con el equipo.

## 1. Configurar el backend

Los siguientes comandos usan PowerShell. Abrir una terminal en la raíz del repositorio e instalar las dependencias:

```powershell
cd backend
npm ci
```

Crear en la **raíz del repositorio** el archivo `.env.compartida.local`, sin sobrescribirlo si ya existe:

```powershell
Test-Path '..\.env.compartida.local'
```

Si devuelve `False`, abrirlo y aceptar su creación:

```powershell
notepad '..\.env.compartida.local'
```

Completar y guardar, reemplazando los marcadores por los valores correspondientes:

```text
NODE_ENV=development
API_MODE=database
PORT=3417
CORS_ORIGIN=http://127.0.0.1:5175
DATABASE_URL=URL_EXTERNA_DE_RENDER
JWT_SECRET=SECRETO_LOCAL_PROPIO
```

La URL externa debe incluir `sslmode=verify-full` una sola vez. Si no tiene parámetros, agregar `?sslmode=verify-full`; si ya tiene otros, agregar `&sslmode=verify-full`. Si ya incluye `sslmode`, cambiar su valor en vez de duplicarlo. Si la URL está entre comillas, el parámetro va dentro de ellas.

Generar un secreto JWT propio con el siguiente comando y copiar el resultado en el archivo:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Cada integrante usa su propio secreto; no hace falta compartirlo. Tampoco hace falta guardar la contraseña demo en este archivo para iniciar la API.

## 2. Comprobar e iniciar la API

En la misma terminal, desde `backend`, cargar la configuración y comprobar el destino sin imprimir credenciales:

```powershell
$env:DOTENV_CONFIG_PATH = '..\.env.compartida.local'
node -r dotenv/config --input-type=module -e "const u = new URL(process.env.DATABASE_URL); console.log('Host:', u.hostname, 'Base:', u.pathname.slice(1), 'SSL:', u.searchParams.get('sslmode'))"
```

Verificar que el host y la base coincidan con los informados por quien administra Render y que aparezca `SSL: verify-full`. Si no coinciden, no continuar. Las variables ya presentes en el entorno tienen prioridad sobre el archivo; el `.env` habitual de la raíz solo completa valores faltantes.

Comprobar la conexión e iniciar la API:

```powershell
node -r dotenv/config src/database/check.ts
node -r dotenv/config --watch src/server.ts
```

Ejecutar el segundo comando solo si el primero terminó sin errores. Mantener la terminal abierta. La API local responde en `http://127.0.0.1:3417/api/v1`; se puede comprobar que arrancó en `http://127.0.0.1:3417/api/v1/health`. Para detenerla, usar Ctrl+C.

Si falla la conexión, comprobar que la IP esté habilitada, que la URL sea la externa y que el certificado TLS se valide. No desactivar la verificación TLS. Al pedir ayuda, quitar credenciales, URL completa y tokens del mensaje de error.

## 3. Configurar e iniciar el frontend

Abrir otra terminal en la raíz del repositorio:

```powershell
cd frontend
npm ci
Test-Path '.env.integracion.local'
```

Si el último comando devuelve `False`, abrir el archivo y aceptar su creación. Si ya existe, revisar su contenido antes de modificarlo.

```powershell
notepad '.env.integracion.local'
```

Configurar:

```text
VITE_API_BASE_URL=http://127.0.0.1:3417/api/v1
VITE_API_MODE=database
```

Guardar e iniciar:

```powershell
npm run dev -- --mode integracion --host 127.0.0.1 --port 5175 --strictPort
```

Abrir `http://127.0.0.1:5175`. El origen debe coincidir con `CORS_ORIGIN` del backend. Vite combina archivos `.env` y prioriza las variables del entorno; reiniciarlo después de cambiar su configuración. Las variables `VITE_` son públicas: no colocar secretos.

## 4. Ingresar y trabajar

Usar la contraseña demo recibida por privado con cualquiera de estas cuentas ficticias:

| Rol | Email |
| --- | --- |
| Paciente | `integracion.paciente@ejemplo.invalid` |
| Administración | `integracion.admin@ejemplo.invalid` |
| Profesional 1 | `integracion.profesional1@ejemplo.invalid` |
| Profesional 2 | `integracion.profesional2@ejemplo.invalid` |

Las cuentas y los datos son compartidos: los cambios de una persona afectan a las demás y persisten al reiniciar. Coordinar modificaciones o bajas de cuentas y usar **solo datos ficticios**. El seed no restablece registros ni cambia contraseñas al repetirlo. La agenda y disponibilidad del frontend todavía usan un profesional demo fijo; la integración general de múltiples profesionales sigue pendiente.

Para pruebas automáticas con PostgreSQL, usar **otra base exclusiva de pruebas** y `TEST_DATABASE_URL`, nunca la base compartida. Ver las [instrucciones de pruebas del backend](../backend/README.md#comprobaciones) y del [frontend](../frontend/README.md#módulos-disponibles-y-modo-prototipo).
