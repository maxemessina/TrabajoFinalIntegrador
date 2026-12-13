
import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useSession } from '../../auth/session-context'
import { downloadFile } from '../../reports/download'
import { abrirVentanaImpresion } from '../../reports/print'
import { actualizarEstadoTurno, cancelarTurno, getDisponibilidad, getTurnos, reprogramarTurno, turnosApi } from '../turnos/turnos'
import type { FranjaDisponible, Turno } from '../turnos/turnos'
import { buildTurnosWorkbook, collectTurnosForExport, imprimirTurnos } from '../turnos/export-turnos'
import { getHorarios, getBloqueos } from '../disponibilidad/disponibilidad-api'
import type { Horario, Bloqueo } from '../disponibilidad/disponibilidad-api'
import { tramoBloqueo } from './agenda-time'
import './agenda.css'
import { obtenerMiProfesional } from '../../api/profesionales'

const DIAS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
]

function inicioSemana(fecha: Date) {
  const inicio = new Date(fecha)
  const dia = inicio.getDay()

  inicio.setDate(inicio.getDate() + (dia === 0 ? -6 : 1 - dia))
  inicio.setHours(0, 0, 0, 0)

  return inicio
}

function sumarDias(fecha: Date, cantidad: number) {
  const resultado = new Date(fecha)
  resultado.setDate(resultado.getDate() + cantidad)
  return resultado
}

// Formatea una fecha local como YYYY-MM-DD, sin convertirla a UTC.
function fechaLocalISO(fecha: Date) {
  const anio = fecha.getFullYear()
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  const dia = String(fecha.getDate()).padStart(2, '0')

  return `${anio}-${mes}-${dia}`
}

function formatoFecha(fecha: Date) {
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
  }).format(fecha)
}

function formatoHora(fecha: string) {
  return new Intl.DateTimeFormat('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date(fecha))
}

function fechaEnZona(fecha: string) {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(fecha))
  const parte = (tipo: string) => partes.find((item) => item.type === tipo)?.value ?? ''
  return `${parte('year')}-${parte('month')}-${parte('day')}`
}

function hoyEnZona() {
  const [anio, mes, dia] = fechaEnZona(new Date().toISOString()).split('-').map(Number)
  return new Date(anio, mes - 1, dia)
}

function diaSemana(fecha: Date) {
  return fecha.getDay() === 0 ? 7 : fecha.getDay()
}

function formatoSemana(inicio: Date, fin: Date) {
  const opciones: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'long',
  }

  const desde = new Intl.DateTimeFormat('es-AR', opciones).format(inicio)
  const hasta = new Intl.DateTimeFormat('es-AR', opciones).format(fin)

  return `${desde} - ${hasta}`
}

function etiquetaEstado(estado: Turno['estado']) {
  const etiquetas: Record<Turno['estado'], string> = {
    reservado: 'Reservado',
    atendido: 'Atendido',
    cancelado: 'Cancelado',
    ausente: 'Ausente',
  }

  return etiquetas[estado]
}

function AccionesTurno({ token, turno, onActualizado }: {
  token: string
  turno: Turno
  onActualizado: (turno: Turno) => void
}) {
  const [guardando, setGuardando] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [fecha, setFecha] = useState('')
  const [franjas, setFranjas] = useState<FranjaDisponible[]>([])
  const [franja, setFranja] = useState('')
  const [consultada, setConsultada] = useState(false)
  const consulta = useRef<AbortController | null>(null)

  useEffect(() => () => consulta.current?.abort(), [])

  async function actualizar(operacion: () => Promise<Turno>, exito: string) {
    if (guardando || buscando) return
    setGuardando(true)
    setError('')
    setMensaje('')
    try {
      const resultado = await operacion()
      onActualizado(resultado)
      setMensaje(exito)
      setFranjas([])
      setFranja('')
      setConsultada(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el turno.')
    } finally {
      setGuardando(false)
    }
  }

  async function consultar() {
    if (!fecha || buscando || guardando) return
    const controller = new AbortController()
    consulta.current = controller
    setBuscando(true)
    setConsultada(true)
    setError('')
    setFranjas([])
    setFranja('')
    try {
      const resultado = await getDisponibilidad(turno.profesional_id, fecha, fecha, controller.signal)
      if (!controller.signal.aborted) setFranjas(resultado)
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudo consultar la disponibilidad.')
    } finally {
      if (!controller.signal.aborted) setBuscando(false)
    }
  }

  function reprogramar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!franja || !franjas.some(item => item.inicio === franja)) return
    void actualizar(() => reprogramarTurno(token, turno, franja), 'El turno se reprogramó correctamente.')
  }

  return (
    <div className="agenda__actions">
      {error && <p role="alert">{error}</p>}
      {mensaje && <p role="status">{mensaje}</p>}
      {turno.estado === 'reservado' && (
        <>
          <div className="turnos-acciones">
            <button type="button" className="button button-secondary" disabled={guardando || buscando}
              onClick={() => void actualizar(() => actualizarEstadoTurno(token, turno, 'atendido'), 'Turno marcado como atendido.')}>
              Marcar atendido
            </button>
            <button type="button" className="button button-secondary" disabled={guardando || buscando}
              onClick={() => void actualizar(() => actualizarEstadoTurno(token, turno, 'ausente'), 'Turno marcado como ausente.')}>
              Marcar ausente
            </button>
            <button type="button" className="button button-secondary" disabled={guardando || buscando}
              onClick={() => {
                if (window.confirm('¿Querés cancelar este turno?')) {
                  void actualizar(() => cancelarTurno(token, turno), 'Turno cancelado.')
                }
              }}>Cancelar turno</button>
          </div>
          <p>Un turno puede marcarse como atendido o ausente una vez iniciado.</p>
          <form className="turnos-form-row" onSubmit={reprogramar}>
            <label>
              Nueva fecha
              <input type="date" min={fechaEnZona(new Date().toISOString())} value={fecha} disabled={buscando || guardando}
                onChange={event => {
                  setFecha(event.target.value)
                  setFranjas([])
                  setFranja('')
                  setConsultada(false)
                }} />
            </label>
            <button type="button" className="button button-secondary" disabled={!fecha || buscando || guardando}
              onClick={() => void consultar()}>{buscando ? 'Buscando...' : 'Consultar horarios'}</button>
            {consultada && !buscando && !error && franjas.length === 0 && <p>No hay horarios disponibles para esa fecha.</p>}
            {franjas.length > 0 && (
              <>
                <label>
                  Horario
                  <select value={franja} required onChange={event => setFranja(event.target.value)}>
                    <option value="">Seleccioná un horario</option>
                    {franjas.map(item => (
                      <option key={item.inicio} value={item.inicio}>
                        {new Intl.DateTimeFormat('es-AR', {
                          dateStyle: 'short', timeStyle: 'short', timeZone: item.zona_horaria,
                        }).format(new Date(item.inicio))}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="button" type="submit" disabled={!franja || guardando || buscando}>
                  {guardando ? 'Guardando...' : 'Confirmar reprogramación'}
                </button>
              </>
            )}
          </form>
        </>
      )}
    </div>
  )
}

export function Agenda() {
  const { session } = useSession()
  const [profesionalId, setProfesionalId] = useState<string | null>(null)

  const [semana, setSemana] = useState(() =>
    inicioSemana(hoyEnZona()),
  )
  const [turnos, setTurnos] = useState<Turno[]>([])
  const [horarios, setHorarios] = useState<Horario[]>([])
  const [bloqueos, setBloqueos] = useState<Bloqueo[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [errorAgenda, setErrorAgenda] = useState('')
  const [totalTurnos, setTotalTurnos] = useState(0)
  const [exportando, setExportando] = useState(false)
  const [recargaAgenda, setRecargaAgenda] = useState(0)
  const [recargaTurnos, setRecargaTurnos] = useState(0)
  const [estadoFiltro, setEstadoFiltro] = useState<Turno['estado'] | ''>('')
  const [busqueda, setBusqueda] = useState('')
  const [orden, setOrden] = useState<'asc' | 'desc'>('asc')
  const [turnoSeleccionado, setTurnoSeleccionado] =
    useState<Turno | null>(null)

  const finSemana = useMemo(
    () => sumarDias(semana, 7),
    [semana],
  )

  const token = session?.token
    useEffect(() => {
    if (!token) {
      setProfesionalId(null)
      return
    }

    const accessToken = token
    const controller = new AbortController()

    async function cargarProfesional() {
      try {
        const respuesta = await obtenerMiProfesional(
          accessToken,
          controller.signal
        )

        if (!controller.signal.aborted) {
          setProfesionalId(respuesta?.data.id ?? null)
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setProfesionalId(null)
          setError(
            err instanceof Error
              ? err.message
              : 'No se pudo obtener el perfil profesional.'
          )
        }
      }
    }

    void cargarProfesional()

    return () => controller.abort()
  }, [token])

  // Cargar turnos de la semana.
  useEffect(() => {
const accessToken: string = token ?? ''
const idProfesional = profesionalId

if (!accessToken || !idProfesional) return


    const controller = new AbortController()

    async function cargarTurnos() {
      try {
        const filtros = {
          profesional_id: idProfesional ?? undefined,
          desde: `${fechaLocalISO(semana)}T00:00:00-03:00`,
          hasta: `${fechaLocalISO(finSemana)}T00:00:00-03:00`,
          ...(estadoFiltro ? { estado: estadoFiltro } : {}),
          page: 1,
          limit: 100,
          sortBy: 'inicio' as const,
          order: 'asc' as const,
        }
        const respuesta = await getTurnos(
          accessToken,
          filtros,
          controller.signal,
        )

        const listaCompleta = respuesta.data.length < respuesta.meta.total
          ? await collectTurnosForExport(turnosApi, accessToken, filtros, respuesta.meta.total, controller.signal)
          : respuesta.data
        if (controller.signal.aborted) return
        setTurnos(listaCompleta)
        setTotalTurnos(respuesta.meta.total)
      } catch (err) {
        if (controller.signal.aborted) return

        setError(
          err instanceof Error
            ? err.message
            : 'No se pudieron cargar los turnos.',
        )
      } finally {
        if (!controller.signal.aborted) {
          setCargando(false)
        }
      }
    }

    void cargarTurnos()

    return () => controller.abort()
  }, [token, profesionalId, semana, finSemana, estadoFiltro, recargaTurnos])

  // Cargar horarios y bloqueos del profesional.
  useEffect(() => {
    const accessToken: string = token ?? ''
    if (accessToken.length === 0) return

    const controller = new AbortController()

    async function cargarAgenda() {
      try {
        const horariosData = await getHorarios(accessToken, controller.signal)
        const bloqueosData = await getBloqueos(accessToken, controller.signal)
        if (controller.signal.aborted) return
        setHorarios(horariosData)
        setBloqueos(bloqueosData)
        setErrorAgenda('')
      } catch (err) {
        if (!controller.signal.aborted) {
          setErrorAgenda(
            err instanceof Error
              ? err.message
              : 'No se pudieron cargar los horarios y bloqueos.',
          )
        }
      }
    }

    void cargarAgenda()

    return () => controller.abort()
  }, [token, recargaAgenda])

  // Agrupar los turnos según el día de la semana.
  const turnosFiltrados = useMemo(() => {
    const termino = busqueda.trim().toLocaleLowerCase('es-AR')
    return turnos
      .filter((turno) => !termino ||
        turno.id.toLowerCase().includes(termino) ||
        turno.paciente_id.toLowerCase().includes(termino))
      .sort((a, b) => {
        const diferencia = Date.parse(a.inicio) - Date.parse(b.inicio)
        return orden === 'asc' ? diferencia : -diferencia
      })
  }, [turnos, busqueda, orden])

  const turnosPorDia = useMemo(() => {
    return DIAS.map((_, indice) => {
      const fecha = sumarDias(semana, indice)

      return turnosFiltrados.filter((turno) => {
        return fechaEnZona(turno.inicio) === fechaLocalISO(fecha)
      })
    })
  }, [turnosFiltrados, semana])

  function cambiarSemana(cantidad: number) {
    setSemana((actual) => sumarDias(actual, cantidad * 7))
    setTurnos([])
    setTotalTurnos(0)
    setTurnoSeleccionado(null)
    setError('')
    setCargando(true)
  }

  async function exportarAgenda(formato: 'pdf' | 'xlsx') {
    if (!token || !profesionalId || cargando) return
    const idProfesional = profesionalId
    setExportando(true)
    setError('')
    let ventana: Window | null = null
    try {
      if (formato === 'pdf') ventana = abrirVentanaImpresion('Mi agenda')
      const filtros = {
        profesional_id: idProfesional,
        desde: `${fechaLocalISO(semana)}T00:00:00-03:00`,
        hasta: `${fechaLocalISO(finSemana)}T00:00:00-03:00`,
        ...(estadoFiltro ? { estado: estadoFiltro } : {}),
        sortBy: 'inicio' as const,
        order: 'asc' as const,
      }


      const listaCompleta = await collectTurnosForExport(turnosApi, token, filtros, totalTurnos)
      const termino = busqueda.trim().toLowerCase()
      const turnosCompletos = listaCompleta.filter((turno) => !termino ||
        turno.id.toLowerCase().includes(termino) ||
        turno.paciente_id.toLowerCase().includes(termino))
      const titulo = `Agenda ${formatoSemana(semana, sumarDias(finSemana, -1))}`
      if (ventana) imprimirTurnos(ventana, turnosCompletos, titulo)
      else {
        const archivo = await buildTurnosWorkbook(turnosCompletos, titulo)
        downloadFile(archivo, `agenda-${fechaLocalISO(semana)}.xlsx`)
      }
    } catch (err) {
      ventana?.close()
      setError(err instanceof Error ? err.message : 'No se pudo exportar la agenda.')
    } finally {
      setExportando(false)
    }
  }

  return (
    <section className="agenda">
      <header className="agenda__header">
        <div>
          <p className="agenda__eyebrow">GESTIÓN PROFESIONAL</p>
          <h1>Mi agenda</h1>
          <p className="agenda__description">
            Consultá tus turnos y organizá tu semana.
          </p>
        </div>

        <button
          className="agenda__today"
          onClick={() => {
            setSemana(inicioSemana(hoyEnZona()))
            setTurnos([])
            setTotalTurnos(0)
            setTurnoSeleccionado(null)
            setError('')
            setCargando(true)
          }}
        >
          Hoy
        </button>
        <button className="agenda__today" onClick={() => void exportarAgenda('xlsx')} disabled={cargando || exportando || turnosFiltrados.length === 0}>
          {exportando ? 'Exportando...' : 'Exportar XLSX'}
        </button>
        <button className="agenda__today" onClick={() => void exportarAgenda('pdf')} disabled={cargando || exportando || turnosFiltrados.length === 0}>
          {exportando ? 'Preparando...' : 'Imprimir / Guardar PDF'}
        </button>
      </header>

      <div className="agenda__toolbar">
        <div className="agenda__navigation">
          <button
            aria-label="Semana anterior"
            onClick={() => cambiarSemana(-1)}
          >
            ‹
          </button>

          <button
            aria-label="Semana siguiente"
            onClick={() => cambiarSemana(1)}
          >
            ›
          </button>

          <h2>
            {formatoSemana(semana, sumarDias(finSemana, -1))}
          </h2>
        </div>

        <span className="agenda__count">
          {turnosFiltrados.length} visibles · {totalTurnos} en la semana
        </span>
      </div>

      <div className="agenda__filters">
        <label>
          Buscar por ID de turno o paciente
          <input value={busqueda} onChange={(event) => setBusqueda(event.target.value)} />
        </label>
        <label>
          Estado
          <select value={estadoFiltro} onChange={(event) => {
            setEstadoFiltro(event.target.value as Turno['estado'] | '')
            setTurnos([])
            setTotalTurnos(0)
            setError('')
            setCargando(true)
          }}>
            <option value="">Todos los estados</option>
            <option value="reservado">Reservado</option>
            <option value="cancelado">Cancelado</option>
            <option value="atendido">Atendido</option>
            <option value="ausente">Ausente</option>
          </select>
        </label>
        <label>
          Orden de los turnos
          <select value={orden} onChange={(event) => setOrden(event.target.value as 'asc' | 'desc')}>
            <option value="asc">Más próximos primero</option>
            <option value="desc">Más lejanos primero</option>
          </select>
        </label>
      </div>

      {error && (
        <div className="agenda__error" role="alert">
          <p>{error}</p>
          <button onClick={() => cambiarSemana(0)}>
            Reintentar
          </button>
        </div>
      )}

      {errorAgenda && (
        <div className="agenda__error" role="alert">
          <p>{errorAgenda}</p>
          <button onClick={() => setRecargaAgenda((actual) => actual + 1)}>
            Reintentar
          </button>
        </div>
      )}

      {cargando ? (
        <div className="agenda__message">
          Cargando agenda...
        </div>
      ) : (
        <>
        {turnosFiltrados.length === 0 && (
          <p className="agenda__message" role="status">No hay turnos que coincidan con los filtros de esta semana.</p>
        )}
        <div className="agenda__calendar">
          {DIAS.map((dia, indice) => {
            const fecha = sumarDias(semana, indice)
            const fechaISO = fechaLocalISO(fecha)

            const esHoy = fechaISO === fechaEnZona(new Date().toISOString())

            const horariosDelDia = horarios.filter((horario) =>
              horario.activo &&
              horario.dia_semana === diaSemana(fecha) &&
              horario.vigente_desde <= fechaISO &&
              (
                !horario.vigente_hasta ||
                horario.vigente_hasta >= fechaISO
              ),
            ).sort((a, b) => a.hora_inicio.localeCompare(b.hora_inicio) || a.hora_fin.localeCompare(b.hora_fin))

            const bloqueosDelDia = bloqueos.flatMap((bloqueo) => {
              const tramo = tramoBloqueo(bloqueo.inicio, bloqueo.fin, fechaISO)
              return tramo ? [{ bloqueo, tramo }] : []
            })

            return (
              <article className="agenda__day" key={dia}>
                <header
                  className={`agenda__day-header ${esHoy ? 'is-today' : ''}`}
                >
                  <span>{dia}</span>
                  <strong>{formatoFecha(fecha)}</strong>
                </header>

                <div className="agenda__appointments">
                  {horariosDelDia.map((horario) => (
                    <div
                      className="agenda__schedule"
                      key={horario.id}
                    >
                      <strong>Atención</strong>
                      <span>
                        {horario.hora_inicio.slice(0, 5)} -{' '}
                        {horario.hora_fin.slice(0, 5)}
                      </span>
                    </div>
                  ))}

                  {bloqueosDelDia.map(({ bloqueo, tramo }) => (
                    <div
                      className="agenda__block"
                      key={bloqueo.id}
                    >
                      <strong>No disponible</strong>
                      <span>
                        {tramo.desde} - {tramo.hasta}
                      </span>
                      {bloqueo.motivo && (
                        <small>{bloqueo.motivo}</small>
                      )}
                    </div>
                  ))}

                  {turnosPorDia[indice].length === 0 ? (
                    <p className="agenda__empty">Sin turnos</p>
                  ) : (
                    turnosPorDia[indice].map((turno) => (
                      <button
                        className={`agenda__appointment agenda__appointment--${turno.estado}`}
                        key={turno.id}
                        onClick={() => setTurnoSeleccionado(turno)}
                      >
                        <strong>
                          {formatoHora(turno.inicio)}
                        </strong>
                        <span>
                          {formatoHora(turno.fin)}
                        </span>
                        <small>
                          {etiquetaEstado(turno.estado)}
                        </small>
                      </button>
                    ))
                  )}
                </div>
              </article>
            )
          })}
        </div>
        </>
      )}

      {turnoSeleccionado && (
        <div className="agenda__detail">
          <div>
            <h3>Detalle del turno</h3>
            <button
              className="agenda__close"
              onClick={() => setTurnoSeleccionado(null)}
              aria-label="Cerrar detalle"
            >
              ×
            </button>
          </div>

          <p>
            <strong>Fecha:</strong>{' '}
            {formatoFecha(new Date(turnoSeleccionado.inicio))}
          </p>

          <p>
            <strong>Horario:</strong>{' '}
            {formatoHora(turnoSeleccionado.inicio)} -{' '}
            {formatoHora(turnoSeleccionado.fin)}
          </p>

          <p>
            <strong>Estado:</strong>{' '}
            {etiquetaEstado(turnoSeleccionado.estado)}
          </p>

          <p>
            <strong>Paciente:</strong>{' '}
            {turnoSeleccionado.paciente_id}
          </p>

          <p>
            <strong>Profesional:</strong>{' '}
            {turnoSeleccionado.profesional_id}
          </p>

          <p>
            <strong>ID del turno:</strong>{' '}
            {turnoSeleccionado.id}
          </p>

          <p>
            <strong>Versión:</strong>{' '}
            {turnoSeleccionado.version}
          </p>

          <p>
            <strong>Creado:</strong>{' '}
            {formatoHora(turnoSeleccionado.creado_en)}
          </p>

          <p>
            <strong>Actualizado:</strong>{' '}
            {formatoHora(turnoSeleccionado.actualizado_en)}
          </p>
          {token && <AccionesTurno key={turnoSeleccionado.id} token={token} turno={turnoSeleccionado}
            onActualizado={(actualizado) => {
              setTurnoSeleccionado(actual => actual?.id === actualizado.id ? actualizado : actual)
              setError('')
              setCargando(true)
              setRecargaTurnos(actual => actual + 1)
            }} />}
        </div>
      )}
    </section>
  )
}
