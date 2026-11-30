
import { Link, NavLink, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { Login } from './auth/Login'
import { Profile } from './auth/Profile'
import { Recovery, ResetPassword } from './auth/Recovery'
import { Register } from './auth/Register'
import { useSession } from './auth/session-context'
import { getPendingAreas } from './navigation/pending-areas'
import { Directorio } from './directorio/Directorio'
import { PerfilProfesional } from './directorio/PerfilProfesional'
import { GestionCatalogos } from './admin/GestionCatalogos'
import { GestionProfesionales } from './admin/GestionProfesionales'

function Layout() {
    const { session, signOut } = useSession()

    return (
        <div className="app">
            <a className="skip-link" href="#contenido">Ir al contenido</a>

            <header className="header">
                <div className="container header-content">
                    <Link className="brand" to="/">Portal de salud</Link>

                    <nav aria-label="Navegación principal">
                        <NavLink to="/" end>Inicio</NavLink>
                        <NavLink to="/profesionales">Profesionales</NavLink>
                        <NavLink to="/prototipo">Sobre el prototipo</NavLink>

                        {session ? (
                            <>
                                {session.user.roles.includes('administrador') && (
                                    <details className="nav-desplegable">
                                        <summary>Gestionar</summary>

                                        <div className="nav-desplegable-menu">
                                            <NavLink
                                                to="/admin/zonas"
                                                onClick={e => e.currentTarget.closest('details')?.removeAttribute('open')}
                                            >
                                                Zonas
                                            </NavLink>

                                            <NavLink
                                                to="/admin/especialidades"
                                                onClick={e => e.currentTarget.closest('details')?.removeAttribute('open')}
                                            >
                                                Especialidades
                                            </NavLink>

                                            <NavLink
                                                to="/admin/profesionales"
                                                onClick={e => e.currentTarget.closest('details')?.removeAttribute('open')}
                                            >
                                                Profesionales
                                            </NavLink>
                                        </div>
                                    </details>
                                )}

                                <NavLink to="/perfil">Mi perfil</NavLink>

                                <button
                                    className="nav-button"
                                    onClick={() => signOut()}
                                >
                                    Cerrar sesión
                                </button>
                            </>
                        ) : (
                            <NavLink to="/login">Iniciar sesión</NavLink>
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

                <h1>Portal de Gestión para Profesionales de la Salud</h1>

                <p>
                    Un espacio para conectar pacientes y profesionales
                    y acompañar la gestión de turnos.
                </p>

                <p className="notice">
                    Estamos construyendo el prototipo. Los flujos de identidad
                    requieren configurar la API mock; los módulos siguen en desarrollo.
                </p>
            </section>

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
                                </>
                            )}

                            <li>
                                <Link to="/prototipo">Estado del prototipo</Link>
                            </li>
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

                        <li>
                            <Link to="/prototipo">Estado del prototipo</Link>
                        </li>
                    </ul>
                )}
            </section>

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
        </>
    )
}

function Prototype() {
    return (
        <section className="content">
            <p className="eyebrow">Estado del proyecto</p>

            <h1>Sobre el prototipo</h1>

            <p>
                La entrega prevista es una aplicación navegable conectada
                a una API con datos ficticios, sin escrituras en PostgreSQL.
            </p>

            <p>
                Los flujos de identidad pueden utilizar la API mock configurada.
                El directorio público y la administración de zonas,
                especialidades y profesionales están incorporados.
                Los demás módulos siguen en desarrollo.
            </p>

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

    return session ? <Outlet /> : <Navigate to="/login" replace />
}

export default function App() {
    return (
        <Routes>
            <Route element={<Layout />}>
                <Route index element={<Home />} />

                <Route path="prototipo" element={<Prototype />} />
                <Route path="login" element={<Login />} />
                <Route path="registro" element={<Register />} />
                <Route path="recuperar" element={<Recovery />} />
                <Route path="restablecer" element={<ResetPassword />} />

                <Route path="profesionales" element={<Directorio />} />
                <Route path="profesionales/:id" element={<PerfilProfesional />} />

                <Route element={<ProtectedRoute />}>
                    <Route path="perfil" element={<Profile />} />
                    <Route path="admin/zonas" element={<GestionCatalogos key="zonas" tipo="zonas" />} />
                    <Route path="admin/especialidades" element={<GestionCatalogos key="especialidades" tipo="especialidades" />} />
                    <Route path="admin/profesionales" element={<GestionProfesionales />} />
                </Route>

                <Route path="*" element={<NotFound />} />
            </Route>
        </Routes>
    )
}
