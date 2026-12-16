
import { Link, NavLink, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { Login } from './auth/Login'
import { Profile } from './auth/Profile'
import { Recovery, ResetPassword } from './auth/Recovery'
import { Register } from './auth/Register'
import { VerifyEmail } from './auth/VerifyEmail'
import { useSession } from './auth/session-context'
import { getPendingAreas } from './navigation/pending-areas'
import { canViewPatientList, patientListRoles } from './navigation/patient-access'
import { Directorio } from './directorio/Directorio'
import { PerfilProfesional } from './directorio/PerfilProfesional'
import { GestionCatalogos } from './admin/GestionCatalogos'
import { GestionProfesionales } from './admin/GestionProfesionales'
import { GestionUsuarios } from './admin/GestionUsuarios'
import { DashboardAdmin } from './admin/DashboardAdmin'
import { PatientList } from './patients/PatientList'
import { PatientDetail } from './patients/PatientDetail'
import { PatientCreate } from './patients/PatientCreate'
import { MisTurnos } from './features/turnos/MisTurnos'
import { Agenda } from './features/agenda/Agenda'
import Disponibilidad from './features/disponibilidad/Disponibilidad'
import Historial from './features/historial/Historial'
import type { Role } from './api/auth'
import { ResumenMetricasHome } from './admin/ResumenMetricasHome'

function Layout() {
    const { session, signOut } = useSession()

    return (
        <div className="app">
            <a className="skip-link" href="#contenido">Ir al contenido</a>

            <header className="header">
                <div className="container header-content">
                    <Link className="brand" to="/">Portal de salud</Link>

                    <nav className="main-nav" aria-label="Navegación principal">
                        <div className="nav-links">
                            <NavLink to="/" end>Inicio</NavLink>
                            <NavLink to="/profesionales">Profesionales</NavLink>

                            {session && canViewPatientList(session.user.roles) && (
                                <NavLink to="/pacientes">Pacientes</NavLink>
                            )}

                            {session?.user.roles.some(
                                role => role === 'paciente' || role === 'profesional'
                            ) && (
                                    <NavLink to="/mis-turnos">
                                        Mis turnos
                                    </NavLink>
                                )}

                            {session?.user.roles.includes('profesional') && (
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

                            {session?.user.roles.includes('administrador') && (
                                <details className="nav-desplegable">
                                    <summary>Gestionar</summary>

                                    <div className="nav-desplegable-menu">
                                        <NavLink
                                            to="/admin/zonas"
                                            onClick={event => event.currentTarget.closest('details')?.removeAttribute('open')}
                                        >
                                            Zonas
                                        </NavLink>

                                        <NavLink
                                            to="/admin/especialidades"
                                            onClick={event => event.currentTarget.closest('details')?.removeAttribute('open')}
                                        >
                                            Especialidades
                                        </NavLink>

                                        <NavLink
                                            to="/admin/profesionales"
                                            onClick={event => event.currentTarget.closest('details')?.removeAttribute('open')}
                                        >
                                            Profesionales
                                        </NavLink>

                                        <NavLink
                                            to="/admin/usuarios"
                                            onClick={event => event.currentTarget.closest('details')?.removeAttribute('open')}
                                        >
                                            Usuarios
                                        </NavLink>

                                        <NavLink
                                            to="/admin/dashboard"
                                            onClick={event => event.currentTarget.closest('details')?.removeAttribute('open')}
                                        >
                                            Dashboard
                                        </NavLink>
                                    </div>
                                </details>
                            )}
                        </div>
                        <div className="nav-account">
                            {session ? (
                                <>
                                    <NavLink to="/perfil">Mi perfil</NavLink>
                                    <button className="nav-button" onClick={() => signOut()}>
                                        Cerrar sesión
                                    </button>
                                </>
                            ) : <NavLink to="/login">Iniciar sesión</NavLink>}
                        </div>
                    </nav>
                </div>
            </header>

            <main className="container main" id="contenido">
                <Outlet />
            </main>

            <footer className="footer">
                <div className="container">
                    Portal de Gestión para Profesionales de la Salud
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

                <h1>Portal de Gestión para Profesionales de la Salud</h1>

                <p>
                    Un espacio para conectar pacientes y profesionales
                    y acompañar la gestión de turnos.
                </p>

                <p className="notice">
                    Las funcionalidades utilizan una API con datos simulados.
                </p>
            </section>

            {session?.user.roles.includes('administrador') && (
                <ResumenMetricasHome />
            )}

            <section className="home-section" aria-labelledby="access-heading">
                <h2 id="access-heading">Accesos rápidos</h2>

                {session ? (
                    <>
                        <p>
                            Hola, {session.user.nombre}. Estos accesos corresponden a tu sesión.
                        </p>

                        <ul className="quick-links">
                            <li>
                                <Link to="/perfil">Mi perfil</Link>
                            </li>

                            <li>
                                <Link to="/profesionales">Directorio de profesionales</Link>
                            </li>

                            {canViewPatientList(session.user.roles) && (
                                <li>
                                    <Link to="/pacientes">Listado de pacientes</Link>
                                </li>
                            )}

                            {session.user.roles.some(
                                role => role === 'paciente' || role === 'profesional'
                            ) && (
                                <li>
                                    <Link to="/mis-turnos">Mis turnos</Link>
                                </li>
                            )}

                            {session.user.roles.includes('profesional') && (
                                <>
                                    <li>
                                        <Link to="/agenda">Mi agenda</Link>
                                    </li>

                                    <li>
                                        <Link to="/disponibilidad">Disponibilidad</Link>
                                    </li>

                                    <li>
                                        <Link to="/historial">Historial clínico</Link>
                                    </li>
                                </>
                            )}

                            {session.user.roles.includes('administrador') && (
                                <>
                                    <li>
                                        <Link to="/admin/zonas">Gestionar zonas</Link>
                                    </li>

                                    <li>
                                        <Link to="/admin/especialidades">Gestionar especialidades</Link>
                                    </li>

                                    <li>
                                        <Link to="/admin/profesionales">Gestionar profesionales</Link>
                                    </li>

                                    <li>
                                        <Link to="/admin/usuarios">Gestionar usuarios</Link>
                                    </li>

                                    <li>
                                        <Link to="/admin/dashboard">Dashboard administrativo</Link>
                                    </li>
                                </>
                            )}
                        </ul>
                    </>
                ) : (
                    <ul className="quick-links">
                        <li>
                            <Link to="/profesionales">Directorio de profesionales</Link>
                        </li>

                        <li>
                            <Link to="/login">Iniciar sesión</Link>
                        </li>

                        <li>
                            <Link to="/registro">Crear cuenta</Link>
                        </li>

                        <li>
                            <Link to="/recuperar">Recuperar contraseña</Link>
                        </li>
                    </ul>
                )}
            </section>

            {pendingAreas.length > 0 && (
                <section className="home-section" aria-labelledby="pending-heading">
                    <h2 id="pending-heading">Módulos en desarrollo</h2>

                    <p>Estas funciones todavía no están disponibles.</p>

                    <ul className="area-list">
                        {pendingAreas.map(area => (
                            <li key={area.title}>
                                <h3>{area.title}</h3>
                                <p>{area.description}</p>
                                <span className="pending-label">Pendiente</span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}
        </>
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

    return session ? <Outlet /> : <Navigate to="/login" replace />
}

function RoleProtectedRoute({ roles }: { roles: Role[] }) {
    const { session } = useSession()

    if (!session) {
        return <Navigate to="/login" replace />
    }

    const hasAccess = roles.some(
        role => session.user.roles.includes(role)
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

                <Route path="login" element={<Login />} />
                <Route path="registro" element={<Register />} />
                <Route path="verificar-correo" element={<VerifyEmail />} />
                <Route path="recuperar" element={<Recovery />} />
                <Route path="restablecer" element={<ResetPassword />} />

                <Route path="profesionales" element={<Directorio />} />
                <Route path="profesionales/:id" element={<PerfilProfesional />} />

                <Route element={<ProtectedRoute />}>
                    <Route path="perfil" element={<Profile />} />

                    <Route path="pacientes/:id" element={<PatientDetail />} />

                    <Route element={<RoleProtectedRoute roles={patientListRoles} />}>
                        <Route path="pacientes" element={<PatientList />} />
                    </Route>

                    <Route element={<RoleProtectedRoute roles={['administrador']} />}>
                        <Route path="pacientes/nuevo" element={<PatientCreate />} />
                    </Route>

                    <Route element={<RoleProtectedRoute roles={['paciente', 'profesional']} />}>
                        <Route path="mis-turnos" element={<MisTurnos />} />
                    </Route>

                    <Route element={<RoleProtectedRoute roles={['profesional']} />}>
                        <Route path="agenda" element={<Agenda />} />
                        <Route path="disponibilidad" element={<Disponibilidad />} />
                        <Route path="historial" element={<Historial />} />
                    </Route>

                    <Route element={<RoleProtectedRoute roles={['administrador']} />}>
                        <Route path="admin/zonas" element={<GestionCatalogos key="zonas" tipo="zonas" />} />
                        <Route path="admin/especialidades" element={<GestionCatalogos key="especialidades" tipo="especialidades" />} />
                        <Route path="admin/profesionales" element={<GestionProfesionales />} />
                        <Route path="admin/usuarios" element={<GestionUsuarios />} />
                        <Route path="admin/dashboard" element={<DashboardAdmin />} />
                    </Route>
                </Route>

                <Route path="*" element={<NotFound />} />
            </Route>
        </Routes>
    )
}
