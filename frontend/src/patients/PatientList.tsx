import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { patientsApi } from '../api/patients'
import type { PatientListQuery } from '../api/patients'
import { ApiError } from '../api/client'
import { useSession } from '../auth/session-context'

type ListResult = Awaited<ReturnType<typeof patientsApi.list>>
type ListState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; result: ListResult }

const initialQuery: PatientListQuery = { q: '', activo: '', sortBy: 'apellido', order: 'asc', page: 1, limit: 10 }

export function PatientList() {
  const { session, signOut } = useSession()
  const [query, setQuery] = useState(initialQuery)
  const [search, setSearch] = useState('')
  const [active, setActive] = useState<PatientListQuery['activo']>('')
  const [sortBy, setSortBy] = useState<PatientListQuery['sortBy']>('apellido')
  const [order, setOrder] = useState<PatientListQuery['order']>('asc')
  const [state, setState] = useState<ListState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const token = session?.token

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    patientsApi.list(token, query, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setState({ status: 'ready', result })
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 401) {
          signOut('La sesión no es válida o venció. Iniciá sesión nuevamente.')
          return
        }
        setState({ status: 'error', message: error instanceof ApiError ? error.message : 'No se pudo cargar el listado.' })
      },
    )
    return () => controller.abort()
  }, [token, query, attempt, signOut])

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setState({ status: 'loading' })
    setQuery({ ...query, q: search.trim(), activo: active, sortBy, order, page: 1 })
  }

  function changePage(page: number) {
    setState({ status: 'loading' })
    setQuery({ ...query, page })
  }

  return (
    <section className="content">
      <h1>Pacientes</h1>
      <p>Se muestran los perfiles disponibles para tu sesión.</p>
      {session?.user.roles.includes('administrador') && <Link className="button" to="/pacientes/nuevo">Dar de alta paciente</Link>}
      <form className="form" onSubmit={applyFilters}>
        <label htmlFor="patient-search">Buscar por nombre o apellido</label>
        <input id="patient-search" maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} />
        <label htmlFor="patient-active">Estado</label>
        <select id="patient-active" value={active} onChange={(event) => {
          const value = event.target.value
          if (value === '' || value === 'true' || value === 'false') setActive(value)
        }}>
          <option value="">Todos</option><option value="true">Activos</option><option value="false">Inactivos</option>
        </select>
        <label htmlFor="patient-sort">Ordenar por</label>
        <select id="patient-sort" value={sortBy} onChange={(event) => {
          const value = event.target.value
          if (value === 'id' || value === 'nombre' || value === 'apellido' || value === 'fecha_nacimiento' || value === 'creado_en') setSortBy(value)
        }}>
          <option value="apellido">Apellido</option><option value="nombre">Nombre</option><option value="id">Identificador</option>
          <option value="fecha_nacimiento">Fecha de nacimiento</option><option value="creado_en">Fecha de creación</option>
        </select>
        <label htmlFor="patient-order">Dirección</label>
        <select id="patient-order" value={order} onChange={(event) => {
          const value = event.target.value
          if (value === 'asc' || value === 'desc') setOrder(value)
        }}>
          <option value="asc">Ascendente</option><option value="desc">Descendente</option>
        </select>
        <button className="button" type="submit">Aplicar filtros</button>
      </form>
      {state.status === 'loading' && <p role="status">Cargando pacientes…</p>}
      {state.status === 'error' && (
        <div>
          <p className="error" role="alert">{state.message}</p>
          <button className="button" onClick={() => { setState({ status: 'loading' }); setAttempt((value) => value + 1) }}>Reintentar</button>
        </div>
      )}
      {state.status === 'ready' && (
        <div>
          <p role="status">Total de pacientes: {state.result.meta.total}</p>
          {state.result.data.length === 0 ? <p>No hay pacientes para mostrar en esta página.</p> : (
            <ul className="patient-list">
              {state.result.data.map((patient) => (
                <li key={patient.id}>
                  <strong><Link to={`/pacientes/${patient.id}`}>{patient.apellido}, {patient.nombre}</Link></strong>
                  <span>{patient.activo ? 'Activo' : 'Inactivo'}</span>
                  <span>Fecha de nacimiento: {patient.fecha_nacimiento ?? 'No informada'}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="pagination" aria-label="Paginación de pacientes">
            <button type="button" disabled={query.page <= 1} onClick={() => changePage(query.page - 1)}>Anterior</button>
            <span>{state.result.meta.totalPages ? `Página ${state.result.meta.page} de ${state.result.meta.totalPages}` : 'Sin páginas de resultados'}</span>
            <button type="button" disabled={query.page >= state.result.meta.totalPages} onClick={() => changePage(query.page + 1)}>Siguiente</button>
          </div>
        </div>
      )}
    </section>
  )
}
