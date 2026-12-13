import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { patientsApi } from '../api/patients'
import type { PatientListQuery } from '../api/patients'
import { ApiError } from '../api/client'
import { useSession } from '../auth/session-context'
import { downloadFile } from '../reports/download'
import { abrirVentanaImpresion, imprimirTabla } from '../reports/print'
import { buildPatientWorkbook, collectPatientsForExport } from './export-patients'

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
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const [exportMessage, setExportMessage] = useState('')
  const exportRequest = useRef<AbortController | null>(null)
  const token = session?.token
  const searchPending = search.trim() !== query.q

  useEffect(() => () => exportRequest.current?.abort(), [token])

  useEffect(() => {
    if (!searchPending || exporting) return
    const timer = window.setTimeout(() => {
      setExportError('')
      setExportMessage('')
      setState({ status: 'loading' })
      setQuery((current) => ({ ...current, q: search.trim(), page: 1 }))
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search, searchPending, exporting])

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
    if (exportRequest.current) return
    setExportError('')
    setExportMessage('')
    setState({ status: 'loading' })
    setQuery({ ...query, q: search.trim(), activo: active, sortBy, order, page: 1 })
  }

  function changePage(page: number) {
    if (exportRequest.current || searchPending) return
    setExportError('')
    setExportMessage('')
    setState({ status: 'loading' })
    setQuery({ ...query, page })
  }

  async function exportPatients(format: 'pdf' | 'xlsx') {
    if (!token || state.status !== 'ready' || exportRequest.current || searchPending) return
    const controller = new AbortController()
    exportRequest.current = controller
    setExporting(true)
    setExportError('')
    setExportMessage('')
    let ventana: Window | null = null
    try {
      if (format === 'pdf') ventana = abrirVentanaImpresion('Pacientes')
      const patients = await collectPatientsForExport(patientsApi, token, query, state.result.meta.total, controller.signal)
      if (controller.signal.aborted) {
        ventana?.close()
        return
      }
      if (ventana) {
        imprimirTabla(ventana, 'Pacientes', ['Nombre', 'Apellido', 'Fecha de nacimiento', 'Estado'],
          patients.map(patient => [
            patient.nombre, patient.apellido, patient.fecha_nacimiento ?? 'No informada',
            patient.activo ? 'Activo' : 'Inactivo',
          ]))
        setExportMessage('Se abrió la impresión. Para guardar, elegí «Guardar como PDF».')
      } else {
        const blob = await buildPatientWorkbook(patients, query)
        if (controller.signal.aborted) return
        downloadFile(blob, 'pacientes.xlsx')
        setExportMessage(`Se inició la descarga de ${patients.length} pacientes.`)
      }
    } catch (error) {
      ventana?.close()
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.status === 401) {
        signOut('La sesión no es válida o venció. Iniciá sesión nuevamente.')
      } else {
        setExportError(error instanceof Error ? error.message : 'No se pudo generar el archivo. Intentá nuevamente.')
      }
    } finally {
      if (!controller.signal.aborted) setExporting(false)
      if (exportRequest.current === controller) exportRequest.current = null
    }
  }

  return (
    <section className="content">
      <h1>Pacientes</h1>
      <p>Se muestran los perfiles disponibles para tu sesión.</p>
      {session?.user.roles.includes('administrador') && <Link className="button" to="/pacientes/nuevo">Dar de alta paciente</Link>}
      <form className="form" onSubmit={applyFilters}>
        <label htmlFor="patient-search">Buscar por nombre o apellido</label>
        <input id="patient-search" maxLength={100} value={search} disabled={exporting} onChange={(event) => setSearch(event.target.value)} />
        {searchPending && <p role="status">Actualizando búsqueda…</p>}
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
        <button className="button" type="submit" disabled={exporting}>Aplicar filtros</button>
      </form>
      {state.status === 'loading' && <p role="status">Cargando pacientes…</p>}
      {state.status === 'error' && (
        <div>
          <p className="error" role="alert">{state.message}</p>
          <button className="button" disabled={searchPending} onClick={() => { setState({ status: 'loading' }); setAttempt((value) => value + 1) }}>Reintentar</button>
        </div>
      )}
      {state.status === 'ready' && (
        <div>
          <p role="status">Total de pacientes: {state.result.meta.total}</p>
          <p>La exportación incluye todos los resultados con los filtros aplicados, no solo esta página.</p>
          <button type="button" className="button" disabled={exporting || searchPending || state.result.meta.total === 0} onClick={() => void exportPatients('xlsx')}>
            {exporting ? 'Generando archivo…' : 'Exportar XLSX'}
          </button>
          {' '}
          <button type="button" className="button button-secondary" disabled={exporting || searchPending || state.result.meta.total === 0}
            onClick={() => void exportPatients('pdf')}>
            {exporting ? 'Preparando…' : 'Imprimir / Guardar PDF'}
          </button>
          <p>Para guardar el PDF, elegí «Guardar como PDF» en el diálogo de impresión. Permití las ventanas emergentes.</p>
          {exportError && <p className="error" role="alert">{exportError}</p>}
          {exportMessage && <p role="status">{exportMessage}</p>}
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
            <button type="button" disabled={exporting || searchPending || query.page <= 1} onClick={() => changePage(query.page - 1)}>Anterior</button>
            <span>{state.result.meta.totalPages ? `Página ${state.result.meta.page} de ${state.result.meta.totalPages}` : 'Sin páginas de resultados'}</span>
            <button type="button" disabled={exporting || searchPending || query.page >= state.result.meta.totalPages} onClick={() => changePage(query.page + 1)}>Siguiente</button>
          </div>
        </div>
      )}
    </section>
  )
}
