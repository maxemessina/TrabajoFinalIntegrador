import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError } from '../../api/client'
import { collectPages } from '../../api/pagination'
import { patientsApi } from '../../api/patients'
import { obtenerProfesionales } from '../../api/profesionales'
import type { Profesional } from '../../api/profesionales'
import { useSession } from '../../auth/session-context'
import { downloadFile } from '../../reports/download'
import { abrirVentanaImpresion } from '../../reports/print'
import {
  cancelarTurno,
  crearTurno,
  getDisponibilidad,
  getTurno,
  getTurnos,
  reprogramarTurno,
  turnosApi,
} from './turnos'
import type { FranjaDisponible, Turno, TurnoEstado, TurnoFilters } from './turnos'
import { buildTurnosWorkbook, collectTurnosForExport, imprimirTurnos } from './export-turnos'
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

function fechaHoy(zona = ZONA_DEMO) {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: zona,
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

function formatFechaHora(fecha: string, zona = ZONA_DEMO) {
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: zona,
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
  const [params, setParams] = useSearchParams()
  const profesionalId = params.get('profesional') ?? ''
  const token = session?.token
  const puedeReservar = session?.user.roles.includes('paciente') ?? false
  const usuarioId = session?.user.id
  const [pacienteId, setPacienteId] = useState('')
  const [intentoPaciente, setIntentoPaciente] = useState(0)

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
  const [profesionales, setProfesionales] = useState<Profesional[]>([])
  const [cargandoProfesionales, setCargandoProfesionales] = useState(puedeReservar)
  const [errorProfesionales, setErrorProfesionales] = useState('')
  const [intentoProfesionales, setIntentoProfesionales] = useState(0)
  const [franjasReserva, setFranjasReserva] = useState<FranjaDisponible[]>([])
  const [franjaReserva, setFranjaReserva] = useState('')
  const [claveConsultaReserva, setClaveConsultaReserva] = useState('')
  const [buscandoReserva, setBuscandoReserva] = useState(false)
  const consultaReserva = useRef<AbortController | null>(null)
  const consultaReprogramacion = useRef<AbortController | null>(null)
  const [errorReserva, setErrorReserva] = useState('')
  const [reservando, setReservando] = useState(false)
  const [exportando, setExportando] = useState(false)
  const profesionalSeleccionado = profesionales.find(profesional => profesional.id === profesionalId)
  const claveReserva = `${profesionalId}|${fechaReserva}`
  const reservaConsultada = claveConsultaReserva === claveReserva
  const franjasActuales = reservaConsultada ? franjasReserva : []

  useEffect(() => {
    if (!puedeReservar) return
    const controller = new AbortController()
    void collectPages(async (page, limit) => {
      const resultado = await obtenerProfesionales({ page, limit, sortBy: 'id', order: 'asc' }, controller.signal)
      if (!resultado) throw new Error('La API no devolvió los profesionales.')
      return resultado
    }).then(resultado => {
      if (!controller.signal.aborted) {
        setProfesionales(resultado)
        setErrorProfesionales('')
      }
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setErrorProfesionales(formatError(err))
    }).finally(() => {
      if (!controller.signal.aborted) setCargandoProfesionales(false)
    })
    return () => controller.abort()
  }, [puedeReservar, intentoProfesionales])

  useEffect(() => () => {
    consultaReserva.current?.abort()
    consultaReprogramacion.current?.abort()
  }, [])

  useEffect(() => () => consultaReserva.current?.abort(), [profesionalId, fechaReserva])

  useEffect(() => {
    if (!token || !usuarioId || !puedeReservar) return
    const controller = new AbortController()
    void collectPages((page, limit) => patientsApi.list(token, {
      q: '', activo: '', sortBy: 'id', order: 'asc', page, limit,
    }, controller.signal)).then(pacientes => {
      if (controller.signal.aborted) return
      const propio = pacientes.find(paciente => paciente.usuario_id === usuarioId && paciente.activo)
      if (!propio) throw new Error('No se encontró tu perfil activo de paciente.')
      setPacienteId(propio.id)
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) {
        setError(formatError(err))
        setCargando(false)
      }
    })
    return () => controller.abort()
  }, [token, usuarioId, puedeReservar, intentoPaciente])

  useEffect(() => {
    if (!token || !pacienteId || !puedeReservar) return
    const controller = new AbortController()

    void getTurnos(token, { ...filtrosAQuery(filtros, pagina), paciente_id: pacienteId }, controller.signal)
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
  }, [token, pacienteId, puedeReservar, filtros, pagina, recarga])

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
    consultaReprogramacion.current?.abort()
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
    profesional: string,
    fecha: string,
    alGuardar: (franjas: FranjaDisponible[]) => void,
    alError: (mensaje: string) => void,
    alCargar: (cargando: boolean) => void,
    controlador: AbortController,
  ) {
    alError('')
    alCargar(true)
    try {
      const resultado = await getDisponibilidad(profesional, fecha, fecha, controlador.signal)
      if (!controlador.signal.aborted) alGuardar(resultado)
    } catch (err) {
      if (!controlador.signal.aborted) alError(formatError(err))
    } finally {
      alCargar(false)
    }
  }

  async function reservar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token || !pacienteId || !profesionalSeleccionado || !reservaConsultada || !franjaReserva ||
      !franjasActuales.some(franja => franja.inicio === franjaReserva)) return
    setReservando(true)
    setErrorReserva('')
    setMensaje('')
    try {
      await crearTurno(token, profesionalSeleccionado.id, franjaReserva)
      setMensaje('Turno reservado correctamente.')
      setFranjaReserva('')
      setFranjasReserva([])
      setClaveConsultaReserva('')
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
    if (!token || !pacienteId) return
    setExportando(true)
    setError('')
    setMensaje('')
    let ventana: Window | null = null
    try {
      if (formato === 'pdf') ventana = abrirVentanaImpresion('Mis turnos')
      const query = { ...filtrosAQuery(filtros, 1), paciente_id: pacienteId }
      const turnosCompletos = await collectTurnosForExport(turnosApi, token, query, total)
      if (ventana) {
        imprimirTurnos(ventana, turnosCompletos, 'Mis turnos')
        setMensaje('Se abrió la impresión. Para guardar, elegí «Guardar como PDF».')
      } else {
        const archivo = await buildTurnosWorkbook(turnosCompletos, 'Mis turnos')
        downloadFile(archivo, `turnos-${crearArchivo(new Date())}.xlsx`)
        setMensaje('Se inició la descarga XLSX.')
      }
    } catch (err) {
      ventana?.close()
      setError(formatError(err))
    } finally {
      setExportando(false)
    }
  }

  if (!puedeReservar) {
    return (
      <section className="mis-turnos content">
        <h1>Mis turnos</h1>
        <p>Esta sección muestra tus reservas personales como paciente. Los turnos de tus pacientes están en tu agenda.</p>
        <Link className="button" to="/agenda">Ir a mi agenda</Link>
      </section>
    )
  }

  return (
    <section className="mis-turnos content">
      <div className="mis-turnos-heading">
        <p className="eyebrow">Gestión de turnos</p>
        <h1>Mis turnos</h1>
        <p>
          Consultá, reservá y gestioná tus turnos personales con datos simulados.
        </p>
      </div>

      {puedeReservar && (
        <section className="turnos-panel" aria-labelledby="reservar-turno-titulo">
          <h2 id="reservar-turno-titulo">Reservar un turno</h2>
          <p>Elegí un profesional y una fecha para consultar sus horarios disponibles.</p>
          {errorProfesionales && (
            <div className="turnos-inline-error" role="alert">
              <p>{errorProfesionales}</p>
              <button className="button button-secondary" type="button" onClick={() => {
                setErrorProfesionales('')
                setCargandoProfesionales(true)
                setIntentoProfesionales(actual => actual + 1)
              }}>Reintentar carga de profesionales</button>
            </div>
          )}
          {!cargandoProfesionales && !errorProfesionales && profesionales.length === 0 && (
            <p>No hay profesionales disponibles para reservar.</p>
          )}
          {!cargandoProfesionales && !errorProfesionales && profesionalId && !profesionalSeleccionado && (
            <p className="turnos-inline-error" role="alert">El profesional seleccionado no está disponible. Elegí otro.</p>
          )}
          <div className="turnos-form-row">
            <label>
              Profesional
              <select value={profesionalSeleccionado?.id ?? ''} disabled={cargandoProfesionales || buscandoReserva || reservando}
                onChange={(event) => {
                  const id = event.target.value
                  const nuevos = new URLSearchParams(params)
                  if (id) nuevos.set('profesional', id)
                  else nuevos.delete('profesional')
                  const seleccionado = profesionales.find(profesional => profesional.id === id)
                  if (seleccionado) {
                    const hoy = fechaHoy(seleccionado.zona_horaria)
                    if (fechaReserva < hoy) setFechaReserva(hoy)
                  }
                  setParams(nuevos)
                  setFranjasReserva([])
                  setFranjaReserva('')
                  setClaveConsultaReserva('')
                  setErrorReserva('')
                }}>
                <option value="">{cargandoProfesionales ? 'Cargando profesionales...' : 'Seleccioná un profesional'}</option>
                {profesionales.map(profesional => (
                  <option key={profesional.id} value={profesional.id}>
                    {profesional.nombre} {profesional.apellido} · {profesional.matricula}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Fecha
              <input
                type="date"
                min={fechaHoy(profesionalSeleccionado?.zona_horaria)}
                value={fechaReserva}
                disabled={buscandoReserva || reservando}
                onChange={(event) => {
                  setFechaReserva(event.target.value)
                  setFranjasReserva([])
                  setFranjaReserva('')
                  setClaveConsultaReserva('')
                  setErrorReserva('')
                }}
              />
            </label>
            <button
              className="button button-secondary"
              type="button"
              disabled={!profesionalSeleccionado || !fechaReserva ||
                fechaReserva < fechaHoy(profesionalSeleccionado?.zona_horaria) || buscandoReserva || reservando}
              onClick={() => {
                if (!profesionalSeleccionado) return
                const controller = new AbortController()
                consultaReserva.current = controller
                setFranjasReserva([])
                setFranjaReserva('')
                setClaveConsultaReserva(claveReserva)
                void buscarFranjas(profesionalSeleccionado.id, fechaReserva,
                  setFranjasReserva, setErrorReserva, setBuscandoReserva, controller)
              }}
            >
              {buscandoReserva ? 'Buscando...' : 'Consultar disponibilidad'}
            </button>
          </div>
          {errorReserva && <p className="turnos-inline-error" role="alert">{errorReserva}</p>}
          {franjasActuales.length === 0 && !buscandoReserva && !errorReserva && !reservaConsultada && (
            <p className="turnos-ayuda">Consultá la disponibilidad para ver las franjas reservables.</p>
          )}
          {franjasActuales.length === 0 && !buscandoReserva && !errorReserva && reservaConsultada && (
            <p className="turnos-ayuda">No hay horarios disponibles para esa fecha.</p>
          )}
          {franjasActuales.length > 0 && (
            <form className="turnos-form-row" onSubmit={(event) => void reservar(event)}>
              <label>
                Horario disponible
                <select required value={franjaReserva} onChange={(event) => setFranjaReserva(event.target.value)}>
                  <option value="">Seleccioná un horario</option>
                  {franjasActuales.map((franja) => (
                    <option key={franja.inicio} value={franja.inicio}>
                      {formatFechaHora(franja.inicio, franja.zona_horaria)} ({franja.zona_horaria})
                    </option>
                  ))}
                </select>
              </label>
              <button className="button" type="submit" disabled={!pacienteId || !franjaReserva || reservando}>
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
          <button className="button" type="submit" disabled={!pacienteId}>Aplicar filtros</button>
          <button className="button button-secondary" type="button" disabled={cargando || exportando || total === 0} onClick={() => void exportar('xlsx')}>
            {exportando ? 'Exportando...' : 'Exportar XLSX'}
          </button>
          <button className="button button-secondary" type="button" disabled={cargando || exportando || total === 0} onClick={() => void exportar('pdf')}>
            {exportando ? 'Preparando...' : 'Imprimir / Guardar PDF'}
          </button>
        </div>
      </form>
      <p>Para guardar el PDF, elegí «Guardar como PDF» en el diálogo de impresión. Permití las ventanas emergentes.</p>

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
            if (pacienteId) setRecarga((actual) => actual + 1)
            else setIntentoPaciente((actual) => actual + 1)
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
                consultaReprogramacion.current?.abort()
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
                  {puedeReservar && (
                    <form className="turnos-form-row" onSubmit={(event) => void guardarReprogramacion(event)}>
                      <label>
                        Nueva fecha
                        <input type="date" min={fechaHoy()} value={fechaReprogramacion} disabled={buscandoReprogramacion} onChange={(event) => {
                          setFechaReprogramacion(event.target.value)
                          setFranjasReprogramacion([])
                          setFranjaReprogramacion('')
                          setReprogramacionConsultada(false)
                        }} />
                      </label>
                      <button className="button button-secondary" type="button" disabled={!fechaReprogramacion || buscandoReprogramacion} onClick={() => {
                        setReprogramacionConsultada(true)
                        const controller = new AbortController()
                        consultaReprogramacion.current = controller
                        void buscarFranjas(detalle.profesional_id, fechaReprogramacion,
                          setFranjasReprogramacion, setErrorAccion, setBuscandoReprogramacion, controller)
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
                              {franjasReprogramacion.map((franja) => <option key={franja.inicio} value={franja.inicio}>{formatFechaHora(franja.inicio, franja.zona_horaria)} ({franja.zona_horaria})</option>)}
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
