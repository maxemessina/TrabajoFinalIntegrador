import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError } from '../../api/client'
import { useSession } from '../../auth/session-context'
import { PROFESIONAL_DEMO_ID } from '../agenda/agenda-api'
import {
  actualizarEstadoTurno,
  cancelarTurno,
  crearTurno,
  getDisponibilidad,
  getTurno,
  getTurnos,
  reprogramarTurno,
  turnosApi,
} from './turnos'
import type { FranjaDisponible, Turno, TurnoEstado, TurnoFilters } from './turnos'
import { buildTurnosPdf, buildTurnosWorkbook, collectTurnosForExport, downloadFile } from './export-turnos'
import './turnos.css'

const estados: { value: TurnoEstado | ''; label: string }[] = [
  { value: '', label: 'Todos los estados' },
  { value: 'reservado', label: 'Reservado' },
  { value: 'cancelado', label: 'Cancelado' },
  { value: 'atendido', label: 'Atendido' },
  { value: 'ausente', label: 'Ausente' },
]

const etiquetasEstado: Record<TurnoEstado, string> = {
  reservado: 'Reservado',
  cancelado: 'Cancelado',
  atendido: 'Atendido',
  ausente: 'Ausente',
}

type Filtros = {
  desde: string
  hasta: string
  estado: TurnoEstado | ''
  sortBy: NonNullable<TurnoFilters['sortBy']>
  order: NonNullable<TurnoFilters['order']>
}

const ZONA_DEMO = 'America/Argentina/Buenos_Aires'

function fechaHoy() {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_DEMO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const parte = (tipo: string) => partes.find((item) => item.type === tipo)?.value ?? ''
  return `${parte('year')}-${parte('month')}-${parte('day')}`
}

function fechaIsoLocal(fecha: string, siguienteDia = false) {
  if (!fecha) return undefined
  const fechaLocal = new Date(`${fecha}T00:00:00-03:00`)
  if (siguienteDia) fechaLocal.setUTCDate(fechaLocal.getUTCDate() + 1)
  return fechaLocal.toISOString()
}

function formatFecha(fecha: string) {
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'long',
    timeZone: ZONA_DEMO,
  }).format(new Date(fecha))
}

function formatFechaHora(fecha: string) {
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: ZONA_DEMO,
  }).format(new Date(fecha))
}

function formatError(error: unknown) {
  if (error instanceof ApiError) return error.message
  return error instanceof Error ? error.message : 'Ocurrió un error inesperado.'
}

function filtrosAQuery(filtros: Filtros, pagina: number): TurnoFilters {
  return {
    desde: fechaIsoLocal(filtros.desde),
    hasta: fechaIsoLocal(filtros.hasta, true),
    estado: filtros.estado || undefined,
    page: pagina,
    limit: 10,
    sortBy: filtros.sortBy,
    order: filtros.order,
  }
}

function crearArchivo(fecha: Date) {
  return fecha.toISOString().slice(0, 10)
}

function TurnoCard({
  turno,
  onVerDetalle,
}: {
  turno: Turno
  onVerDetalle: (id: string) => void
}) {
  return (
    <article className="turno-card">
      <div className="turno-card-header">
        <div>
          <p className="turno-fecha">{formatFecha(turno.inicio)}</p>
          <p className="turno-horario">
            {formatFechaHora(turno.inicio)} a {new Intl.DateTimeFormat('es-AR', {
              hour: '2-digit',
              minute: '2-digit',
              timeZone: ZONA_DEMO,
            }).format(new Date(turno.fin))} hs.
          </p>
        </div>

        <span className={`turno-estado turno-estado-${turno.estado}`}>
          {etiquetasEstado[turno.estado]}
        </span>
      </div>

      <div className="turno-card-details">
        <p><strong>ID del paciente:</strong> {turno.paciente_id}</p>
        <p><strong>ID del profesional:</strong> {turno.profesional_id}</p>
        <p><strong>Número de turno:</strong> {turno.id}</p>
      </div>

      <button className="button button-secondary" onClick={() => onVerDetalle(turno.id)}>
        Ver detalle y acciones
      </button>
    </article>
  )
}

export function MisTurnos() {
  const { session } = useSession()
  const token = session?.token
  const puedeReservar = session?.user.roles.includes('paciente') ?? false
  const puedeGestionarAgenda = session?.user.roles.includes('profesional') ?? false
  const puedeReprogramar = puedeReservar || puedeGestionarAgenda

  const [turnos, setTurnos] = useState<Turno[]>([])
  const [total, setTotal] = useState(0)
  const [pagina, setPagina] = useState(1)
  const [totalPaginas, setTotalPaginas] = useState(0)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [recarga, setRecarga] = useState(0)
  const [filtrosBorrador, setFiltrosBorrador] = useState<Filtros>({
    desde: '',
    hasta: '',
    estado: '',
    sortBy: 'inicio',
    order: 'asc',
  })
  const [filtros, setFiltros] = useState<Filtros>({
    desde: '',
    hasta: '',
    estado: '',
    sortBy: 'inicio',
    order: 'asc',
  })

  const [detalle, setDetalle] = useState<Turno | null>(null)
  const [detalleCargando, setDetalleCargando] = useState(false)
  const [errorAccion, setErrorAccion] = useState('')
  const [accionCargando, setAccionCargando] = useState(false)
  const [fechaReprogramacion, setFechaReprogramacion] = useState('')
  const [franjasReprogramacion, setFranjasReprogramacion] = useState<FranjaDisponible[]>([])
  const [franjaReprogramacion, setFranjaReprogramacion] = useState('')
  const [reprogramacionConsultada, setReprogramacionConsultada] = useState(false)
  const [buscandoReprogramacion, setBuscandoReprogramacion] = useState(false)

  const [fechaReserva, setFechaReserva] = useState(fechaHoy)
  const [franjasReserva, setFranjasReserva] = useState<FranjaDisponible[]>([])
  const [franjaReserva, setFranjaReserva] = useState('')
  const [reservaConsultada, setReservaConsultada] = useState(false)
  const [buscandoReserva, setBuscandoReserva] = useState(false)
  const [errorReserva, setErrorReserva] = useState('')
  const [reservando, setReservando] = useState(false)
  const [exportando, setExportando] = useState(false)

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()

    void getTurnos(token, filtrosAQuery(filtros, pagina), controller.signal)
      .then((resultado) => {
        setTurnos(resultado.data)
        setTotal(resultado.meta.total)
        setTotalPaginas(resultado.meta.totalPages)
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(formatError(err))
      })
      .finally(() => {
        if (!controller.signal.aborted) setCargando(false)
      })

    return () => controller.abort()
  }, [token, filtros, pagina, recarga])

  function aplicarFiltros(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (filtrosBorrador.desde && filtrosBorrador.hasta &&
      filtrosBorrador.desde > filtrosBorrador.hasta) {
      setError('La fecha “desde” no puede ser posterior a “hasta”.')
      return
    }
    setError('')
    setMensaje('')
    setCargando(true)
    setPagina(1)
    setFiltros({ ...filtrosBorrador })
  }

  function actualizarBorrador(cambios: Partial<Filtros>) {
    setFiltrosBorrador((actual) => ({ ...actual, ...cambios }))
  }

  async function verDetalle(id: string) {
    if (!token) return
    setDetalleCargando(true)
    setErrorAccion('')
    setDetalle(null)
    setFechaReprogramacion('')
    setFranjasReprogramacion([])
    setFranjaReprogramacion('')
    setReprogramacionConsultada(false)
    try {
      setDetalle(await getTurno(token, id))
    } catch (err) {
      setErrorAccion(formatError(err))
    } finally {
      setDetalleCargando(false)
    }
  }

  async function buscarFranjas(
    fecha: string,
    alGuardar: (franjas: FranjaDisponible[]) => void,
    alError: (mensaje: string) => void,
    alCargar: (cargando: boolean) => void,
  ) {
    alError('')
    alCargar(true)
    try {
      const resultado = await getDisponibilidad(PROFESIONAL_DEMO_ID, fecha, fecha)
      alGuardar(resultado)
    } catch (err) {
      alError(formatError(err))
    } finally {
      alCargar(false)
    }
  }

  async function reservar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token || !franjaReserva) return
    setReservando(true)
    setErrorReserva('')
    setMensaje('')
    try {
      await crearTurno(token, PROFESIONAL_DEMO_ID, franjaReserva)
      setMensaje('Turno reservado correctamente.')
      setFranjaReserva('')
      setFranjasReserva([])
      setReservaConsultada(false)
      setCargando(true)
      setRecarga((actual) => actual + 1)
    } catch (err) {
      setErrorReserva(formatError(err))
    } finally {
      setReservando(false)
    }
  }

  async function ejecutarAccion(
    operacion: (turno: Turno) => Promise<Turno>,
    exito: string,
  ): Promise<boolean> {
    if (!detalle) return false
    setAccionCargando(true)
    setErrorAccion('')
    setMensaje('')
    try {
      const actualizado = await operacion(detalle)
      setDetalle(actualizado)
      setMensaje(exito)
      setCargando(true)
      setRecarga((actual) => actual + 1)
      return true
    } catch (err) {
      setErrorAccion(formatError(err))
      return false
    } finally {
      setAccionCargando(false)
    }
  }

  async function guardarReprogramacion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detalle || !franjaReprogramacion || !token) return
    const guardado = await ejecutarAccion(
      (turno) => reprogramarTurno(token, turno, franjaReprogramacion),
      'El turno se reprogramó correctamente.',
    )
    if (guardado) {
      setFranjasReprogramacion([])
      setFranjaReprogramacion('')
      setReprogramacionConsultada(false)
    }
  }

  async function exportar(formato: 'pdf' | 'xlsx') {
    if (!token) return
    setExportando(true)
    setError('')
    setMensaje('')
    try {
      const query = filtrosAQuery(filtros, 1)
      const turnosCompletos = await collectTurnosForExport(turnosApi, token, query, total)
      const titulo = 'Mis turnos'
      const archivo = formato === 'pdf'
        ? await buildTurnosPdf(turnosCompletos, titulo)
        : await buildTurnosWorkbook(turnosCompletos, titulo)
      downloadFile(archivo, `turnos-${crearArchivo(new Date())}.${formato}`)
      setMensaje(`Se generó la exportación ${formato.toUpperCase()}.`)
    } catch (err) {
      setError(formatError(err))
    } finally {
      setExportando(false)
    }
  }

  return (
    <section className="mis-turnos content">
      <div className="mis-turnos-heading">
        <p className="eyebrow">Gestión de turnos</p>
        <h1>Mis turnos</h1>
        <p>
          {puedeReservar
            ? 'Consultá, reservá y gestioná tus turnos con datos simulados.'
            : 'Consultá y gestioná los turnos de tu agenda con datos simulados.'}
        </p>
      </div>

      {puedeReservar && (
        <section className="turnos-panel" aria-labelledby="reservar-turno-titulo">
          <h2 id="reservar-turno-titulo">Reservar un turno</h2>
          <p>Elegí una fecha para consultar los horarios disponibles del profesional de demostración.</p>
          <div className="turnos-form-row">
            <label>
              Fecha
              <input
                type="date"
                min={fechaHoy()}
                value={fechaReserva}
                onChange={(event) => {
                  setFechaReserva(event.target.value)
                  setFranjasReserva([])
                  setFranjaReserva('')
                  setReservaConsultada(false)
                }}
              />
            </label>
            <button
              className="button button-secondary"
              type="button"
              disabled={!fechaReserva || buscandoReserva}
              onClick={() => {
                setReservaConsultada(true)
                void buscarFranjas(fechaReserva, setFranjasReserva, setErrorReserva, setBuscandoReserva)
              }}
            >
              {buscandoReserva ? 'Buscando...' : 'Consultar disponibilidad'}
            </button>
          </div>
          {errorReserva && <p className="turnos-inline-error" role="alert">{errorReserva}</p>}
          {franjasReserva.length === 0 && !buscandoReserva && !errorReserva && !reservaConsultada && (
            <p className="turnos-ayuda">Consultá la disponibilidad para ver las franjas reservables.</p>
          )}
          {franjasReserva.length === 0 && !buscandoReserva && !errorReserva && reservaConsultada && (
            <p className="turnos-ayuda">No hay horarios disponibles para esa fecha.</p>
          )}
          {franjasReserva.length > 0 && (
            <form className="turnos-form-row" onSubmit={(event) => void reservar(event)}>
              <label>
                Horario disponible
                <select required value={franjaReserva} onChange={(event) => setFranjaReserva(event.target.value)}>
                  <option value="">Seleccioná un horario</option>
                  {franjasReserva.map((franja) => (
                    <option key={franja.inicio} value={franja.inicio}>
                      {formatFechaHora(franja.inicio)} ({franja.zona_horaria})
                    </option>
                  ))}
                </select>
              </label>
              <button className="button" type="submit" disabled={!franjaReserva || reservando}>
                {reservando ? 'Reservando...' : 'Reservar turno'}
              </button>
            </form>
          )}
        </section>
      )}

      <form className="turnos-filtros turnos-filtros-grid" onSubmit={aplicarFiltros}>
        <h2>Filtros de mis turnos</h2>
        <label>
          Desde
          <input type="date" value={filtrosBorrador.desde} onChange={(event) => actualizarBorrador({ desde: event.target.value })} />
        </label>
        <label>
          Hasta
          <input type="date" value={filtrosBorrador.hasta} onChange={(event) => actualizarBorrador({ hasta: event.target.value })} />
        </label>
        <label>
          Estado
          <select value={filtrosBorrador.estado} onChange={(event) => actualizarBorrador({ estado: event.target.value as TurnoEstado | '' })}>
            {estados.map((opcion) => <option key={opcion.value} value={opcion.value}>{opcion.label}</option>)}
          </select>
        </label>
        <label>
          Ordenar por
          <select value={filtrosBorrador.sortBy} onChange={(event) => actualizarBorrador({ sortBy: event.target.value as Filtros['sortBy'] })}>
            <option value="inicio">Fecha</option>
            <option value="estado">Estado</option>
            <option value="creado_en">Creación</option>
            <option value="id">Identificador</option>
          </select>
        </label>
        <label>
          Dirección
          <select value={filtrosBorrador.order} onChange={(event) => actualizarBorrador({ order: event.target.value as Filtros['order'] })}>
            <option value="asc">Ascendente</option>
            <option value="desc">Descendente</option>
          </select>
        </label>
        <div className="turnos-filtros-actions">
          <button className="button" type="submit">Aplicar filtros</button>
          <button className="button button-secondary" type="button" disabled={cargando || exportando || total === 0} onClick={() => void exportar('xlsx')}>
            {exportando ? 'Exportando...' : 'Exportar XLSX'}
          </button>
          <button className="button button-secondary" type="button" disabled={cargando || exportando || total === 0} onClick={() => void exportar('pdf')}>
            {exportando ? 'Exportando...' : 'Exportar PDF'}
          </button>
        </div>
      </form>

      <div className="turnos-resumen" aria-live="polite">
        {total} {total === 1 ? 'turno encontrado' : 'turnos encontrados'}
      </div>

      {mensaje && <p className="turnos-success" role="status">{mensaje}</p>}
      {cargando && <p className="notice" role="status">Cargando turnos...</p>}
      {!cargando && error && (
        <div className="turnos-error" role="alert">
          <p>{error}</p>
          <button className="button" onClick={() => {
            setError('')
            setCargando(true)
            setRecarga((actual) => actual + 1)
          }}>Reintentar</button>
        </div>
      )}
      {!cargando && !error && turnos.length === 0 && (
        <div className="turnos-vacio">
          <h2>No hay turnos para mostrar</h2>
          <p>No encontramos turnos que coincidan con los filtros seleccionados.</p>
        </div>
      )}
      {!cargando && !error && turnos.length > 0 && (
        <>
          <div className="turnos-lista">
            {turnos.map((turno) => <TurnoCard key={turno.id} turno={turno} onVerDetalle={(id) => void verDetalle(id)} />)}
          </div>
          <div className="turnos-paginacion">
            <button className="button button-secondary" disabled={pagina <= 1} onClick={() => {
              setCargando(true)
              setPagina((actual) => actual - 1)
            }}>Anterior</button>
            <span>Página {pagina} de {Math.max(totalPaginas, 1)}</span>
            <button className="button button-secondary" disabled={pagina >= totalPaginas} onClick={() => {
              setCargando(true)
              setPagina((actual) => actual + 1)
            }}>Siguiente</button>
          </div>
        </>
      )}

      {(detalleCargando || detalle || errorAccion) && (
        <section className="turnos-panel" aria-labelledby="detalle-turno-titulo">
          <div className="turnos-panel-heading">
            <h2 id="detalle-turno-titulo">Detalle del turno</h2>
            <button className="button button-secondary" onClick={() => {
              setDetalle(null)
              setErrorAccion('')
            }}>Cerrar detalle</button>
          </div>
          {detalleCargando && <p role="status">Cargando detalle...</p>}
          {errorAccion && <p className="turnos-inline-error" role="alert">{errorAccion}</p>}
          {detalle && (
            <>
              <div className="turno-card-details">
                <p><strong>ID del turno:</strong> {detalle.id}</p>
                <p><strong>Paciente:</strong> {detalle.paciente_id}</p>
                <p><strong>Profesional:</strong> {detalle.profesional_id}</p>
                <p><strong>Inicio:</strong> {formatFechaHora(detalle.inicio)}</p>
                <p><strong>Fin:</strong> {formatFechaHora(detalle.fin)}</p>
                <p><strong>Estado:</strong> {etiquetasEstado[detalle.estado]}</p>
                <p><strong>Versión para concurrencia:</strong> {detalle.version}</p>
                <p><strong>Creado:</strong> {formatFechaHora(detalle.creado_en)}</p>
                <p><strong>Actualizado:</strong> {formatFechaHora(detalle.actualizado_en)}</p>
                {detalle.cancelado_en && <p><strong>Cancelado:</strong> {formatFechaHora(detalle.cancelado_en)}</p>}
              </div>
              {detalle.estado === 'reservado' && (
                <div className="turnos-acciones">
                  <button
                    className="button button-secondary"
                    disabled={accionCargando}
                    onClick={() => {
                      if (!token) return
                      if (window.confirm('¿Querés cancelar este turno?')) {
                        void ejecutarAccion((turno) => cancelarTurno(token, turno), 'El turno se canceló correctamente.')
                      }
                    }}
                  >Cancelar turno</button>
                  {puedeGestionarAgenda && (
                    <>
                      <button className="button button-secondary" disabled={accionCargando} onClick={() => {
                        if (!token) return
                        void ejecutarAccion((turno) => actualizarEstadoTurno(token, turno, 'atendido'), 'El turno se marcó como atendido.')
                      }}>Marcar atendido</button>
                      <button className="button button-secondary" disabled={accionCargando} onClick={() => {
                        if (!token) return
                        void ejecutarAccion((turno) => actualizarEstadoTurno(token, turno, 'ausente'), 'El turno se marcó como ausente.')
                      }}>Marcar ausente</button>
                    </>
                  )}
                  {puedeReprogramar && (
                    <form className="turnos-form-row" onSubmit={(event) => void guardarReprogramacion(event)}>
                      <label>
                        Nueva fecha
                        <input type="date" min={fechaHoy()} value={fechaReprogramacion} onChange={(event) => {
                          setFechaReprogramacion(event.target.value)
                          setFranjasReprogramacion([])
                          setFranjaReprogramacion('')
                          setReprogramacionConsultada(false)
                        }} />
                      </label>
                      <button className="button button-secondary" type="button" disabled={!fechaReprogramacion || buscandoReprogramacion} onClick={() => {
                        setReprogramacionConsultada(true)
                        void buscarFranjas(fechaReprogramacion, setFranjasReprogramacion, setErrorAccion, setBuscandoReprogramacion)
                      }}>
                        {buscandoReprogramacion ? 'Buscando...' : 'Consultar horarios'}
                      </button>
                      {franjasReprogramacion.length === 0 && !buscandoReprogramacion && !errorAccion && reprogramacionConsultada && (
                        <p className="turnos-ayuda">No hay horarios disponibles para esa fecha.</p>
                      )}
                      {franjasReprogramacion.length > 0 && (
                        <>
                          <label>
                            Horario
                            <select required value={franjaReprogramacion} onChange={(event) => setFranjaReprogramacion(event.target.value)}>
                              <option value="">Seleccioná un horario</option>
                              {franjasReprogramacion.map((franja) => <option key={franja.inicio} value={franja.inicio}>{formatFechaHora(franja.inicio)}</option>)}
                            </select>
                          </label>
                          <button className="button" type="submit" disabled={!franjaReprogramacion || accionCargando}>
                            {accionCargando ? 'Guardando...' : 'Confirmar reprogramación'}
                          </button>
                        </>
                      )}
                    </form>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </section>
  )
}
