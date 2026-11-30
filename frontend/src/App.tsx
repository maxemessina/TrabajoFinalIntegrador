
import {
  Link,
  NavLink,
  Navigate,
  Outlet,
  Route,
  Routes,
} from 'react-router-dom'

import { Login } from './auth/Login'
import { Profile } from './auth/Profile'
import { Recovery, ResetPassword } from './auth/Recovery'
import { Register } from './auth/Register'
import { useSession } from './auth/session-context'

import { getPendingAreas } from './navigation/pending-areas'
import { PatientList } from './patients/PatientList'
import { PatientDetail } from './patients/PatientDetail'
import { PatientCreate } from './patients/PatientCreate'

import { MisTurnos } from './features/turnos/MisTurnos'
import { Agenda } from './features/agenda/Agenda'
import Disponibilidad from './features/disponibilidad/Disponibilidad'
import Historial from './features/historial/Historial'

function Layout() {
  const { session, signOut } = useSession()

  return (
    <div className="app">
      <a className="skip-link" href="#contenido">
        Ir al contenido
      </a>

      <header className="header">
        <div className="container header-content">
          <Link className="brand" to="/">
            Portal de salud
          </Link>

          <nav aria-label="Navegación principal">
            <NavLink to="/" end>
              Inicio
            </NavLink>

            <NavLink to="/prototipo">
              Sobre el prototipo
            </NavLink>

            {session ? (
              <>
                <NavLink to="/perfil">
                  Mi perfil
                </NavLink>

                <NavLink to="/pacientes">
                  Pacientes
                </NavLink>

                <button
                  className="nav-button"
                  onClick={() => signOut()}
                >
                  Cerrar sesión
                </button>

                {session.user.roles.some(
                  (role) => role === 'paciente' || role === 'profesional',
                ) && (
                  <NavLink to="/mis-turnos">
                    Mis turnos
                  </NavLink>
                )}

                {session.user.roles.includes('profesional') && (
                  <>
                    <NavLink to="/agenda">
                      Mi agenda
                    </NavLink>

                    <NavLink to="/disponibilidad">
                      Disponibilidad
                    </NavLink>

                    <NavLink to="/historial">
                      Historial clínico
                    </NavLink>
                  </>
                )}

              </>
            ) : (
              <NavLink to="/login">
                Iniciar sesión
              </NavLink>
            )}
          </nav>
        </div>
      </header>

      <main className="container main" id="contenido">
        <Outlet />
      </main>

      <footer className="footer">
        <div className="container">
          Portal de Gestión para Profesionales de la Salud · Prototipo en desarrollo
        </div>
      </footer>
    </div>
  )
}

function Home() {
  const { session } = useSession()
  const pendingAreas = getPendingAreas(session?.user.roles ?? [])

  return (
    <>
      <section className="intro">
        <p className="eyebrow">
          Trabajo Final Integrador · Grupo 28
        </p>

        <h1>
          Portal de Gestión para Profesionales de la Salud
        </h1>

        <p>
          Un espacio para conectar pacientes y profesionales y acompañar la gestión de turnos.
        </p>

        <p className="notice">
          Estamos construyendo el prototipo. Los flujos de identidad requieren configurar la API mock; el directorio y la administración siguen en desarrollo.
        </p>
      </section>

      <section className="home-section" aria-labelledby="access-heading">
        <h2 id="access-heading">
          Accesos rápidos
        </h2>

        {session ? (
          <>
            <p>
              Hola, {session.user.nombre}. Estos accesos corresponden a tu sesión.
            </p>

            <ul className="quick-links">
              <li><Link to="/perfil">Mi perfil</Link></li>
              {session.user.roles.some((role) => ['paciente', 'profesional', 'administrador'].includes(role)) &&
                <li><Link to="/pacientes">Listado de pacientes</Link></li>}
              <li><Link to="/prototipo">Estado del prototipo</Link></li>
            </ul>
          </>
        ) : (
          <ul className="quick-links">
            <li>
              <Link to="/login">Iniciar sesión</Link>
            </li>
            <li>
              <Link to="/registro">Crear cuenta</Link>
            </li>
            <li>
              <Link to="/recuperar">Recuperar contraseña</Link>
            </li>
            <li>
              <Link to="/prototipo">Estado del prototipo</Link>
            </li>
          </ul>
        )}
      </section>

      <section className="home-section" aria-labelledby="pending-heading">
        <h2 id="pending-heading">
          Módulos en desarrollo
        </h2>

        <p>
          Estas funciones todavía no están disponibles.
        </p>

        <ul className="area-list">
          {pendingAreas.map((area) => (
            <li key={area.title}>
              <h3>{area.title}</h3>
              <p>{area.description}</p>
              <span className="pending-label">Pendiente</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

function Prototype() {
  return (
    <section className="content">
      <p className="eyebrow">
        Estado del proyecto
      </p>

      <h1>Sobre el prototipo</h1>
      <p>La entrega prevista es una aplicación navegable conectada a una API con datos ficticios, sin escrituras en PostgreSQL.</p>
      <p>Los módulos de identidad, pacientes y turnos están conectados a la API mock. Agenda, disponibilidad e historial también usan datos simulados; el directorio público y las funciones de administración y reportes siguen pendientes.</p>
      <Link to="/">Volver al inicio</Link>
    </section>
  )
}

function NotFound() {
  return (
    <section className="content">
      <h1>Página no encontrada</h1>
      <p>La dirección solicitada no existe.</p>
      <Link to="/">Volver al inicio</Link>
    </section>
  )
}

function ProtectedRoute() {
  const { session } = useSession()

  return session
    ? <Outlet />
    : <Navigate to="/login" replace />
}

function RoleProtectedRoute({
  roles,
}: {
  roles: ('paciente' | 'profesional' | 'administrador')[]
}) {
  const { session } = useSession()

  if (!session) {
    return <Navigate to="/login" replace />
  }

  const hasAccess = roles.some(
    (role) => session.user.roles.includes(role),
  )

  return hasAccess
    ? <Outlet />
    : <Navigate to="/" replace />
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="prototipo" element={<Prototype />} />

        {/* Autenticación */}
        <Route path="login" element={<Login />} />
        <Route path="registro" element={<Register />} />
        <Route path="recuperar" element={<Recovery />} />
        <Route path="restablecer" element={<ResetPassword />} />

        {/* Rutas para cualquier usuario autenticado */}
        <Route element={<ProtectedRoute />}>
          <Route path="perfil" element={<Profile />} />
          <Route path="pacientes" element={<PatientList />} />
          <Route path="pacientes/nuevo" element={<PatientCreate />} />
          <Route path="pacientes/:id" element={<PatientDetail />} />

          {/* Turnos: paciente y profesional */}
          <Route element={
            <RoleProtectedRoute roles={['paciente', 'profesional']} />
          }>
            <Route path="mis-turnos" element={<MisTurnos />} />
          </Route>

          {/* Funciones exclusivas del profesional */}
          <Route element={
            <RoleProtectedRoute roles={['profesional']} />
          }>
            <Route path="agenda" element={<Agenda />} />
            <Route path="disponibilidad" element={<Disponibilidad />} />
            <Route path="historial" element={<Historial />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
