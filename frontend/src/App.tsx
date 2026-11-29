import { Link, NavLink, Outlet, Route, Routes } from 'react-router-dom'

function Layout() {
  return (
    <div className="app">
      <a className="skip-link" href="#contenido">Ir al contenido</a>
      <header className="header">
        <div className="container header-content">
          <Link className="brand" to="/">Portal de salud</Link>
          <nav aria-label="Navegación principal">
            <NavLink to="/" end>Inicio</NavLink>
            <NavLink to="/prototipo">Sobre el prototipo</NavLink>
          </nav>
        </div>
      </header>
      <main className="container main" id="contenido">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="container">Portal de Gestión para Profesionales de la Salud · Prototipo en desarrollo</div>
      </footer>
    </div>
  )
}

function Home() {
  return (
    <section className="intro">
      <p className="eyebrow">Trabajo Final Integrador · Grupo 28</p>
      <h1>Portal de Gestión para Profesionales de la Salud</h1>
      <p>Un espacio para conectar pacientes y profesionales y acompañar la gestión de turnos.</p>
      <p className="notice">Estamos construyendo el prototipo. Las funcionalidades todavía no están disponibles.</p>
      <Link className="button" to="/prototipo">Conocer el estado del prototipo</Link>
    </section>
  )
}

function Prototype() {
  return (
    <section className="content">
      <p className="eyebrow">Estado del proyecto</p>
      <h1>Sobre el prototipo</h1>
      <p>La entrega prevista es una aplicación navegable conectada a una API con datos ficticios, sin escrituras en PostgreSQL.</p>
      <p>La API mock, el inicio de sesión y los módulos de pacientes, profesionales y turnos están pendientes de integración.</p>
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

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="prototipo" element={<Prototype />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
