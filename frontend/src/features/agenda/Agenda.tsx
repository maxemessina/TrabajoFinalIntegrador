
import { useEffect, useMemo, useState } from 'react'
import { useSession } from '../../auth/session-context'
import { getTurnos } from '../turnos/turnos'
import type { Turno } from '../turnos/turnos'
import { getHorarios, getBloqueos } from './agenda-api'
import type { Horario, Bloqueo } from './agenda-api'
import './agenda.css'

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
  }).format(new Date(fecha))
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

export function Agenda() {
  const { session } = useSession()

  const [semana, setSemana] = useState(() =>
    inicioSemana(new Date()),
  )
  const [turnos, setTurnos] = useState<Turno[]>([])
  const [horarios, setHorarios] = useState<Horario[]>([])
  const [bloqueos, setBloqueos] = useState<Bloqueo[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [errorAgenda, setErrorAgenda] = useState('')
  const [turnoSeleccionado, setTurnoSeleccionado] =
    useState<Turno | null>(null)

  const finSemana = useMemo(
    () => sumarDias(semana, 7),
    [semana],
  )

  const token = session?.token

  // Cargar turnos de la semana.
  useEffect(() => {
    if (!token) {
      setCargando(false)
      setTurnos([])
      return
    }

    const controller = new AbortController()

    async function cargarTurnos() {
      setCargando(true)
      setError('')

      try {
        const respuesta = await getTurnos(
          token!,
          {
  desde: `${fechaLocalISO(semana)}T00:00:00-03:00`,
  hasta: `${fechaLocalISO(finSemana)}T00:00:00-03:00`,
  page: 1,
  limit: 100,
  sortBy: 'inicio',
  order: 'asc',
},
          controller.signal,
        )

        setTurnos(respuesta.data)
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
  }, [token, semana, finSemana])

  // Cargar horarios y bloqueos del profesional.
  useEffect(() => {
    if (!token) {
      setHorarios([])
      setBloqueos([])
      return
    }

    const controller = new AbortController()

    async function cargarAgenda() {
      setErrorAgenda('')

      try {
    const horariosData = await getHorarios(token!, controller.signal)
console.log('HORARIOS RECIBIDOS:', horariosData)

const bloqueosData = await getBloqueos(
  token!,
  controller.signal,
)
console.log('BLOQUEOS RECIBIDOS:', bloqueosData)

setHorarios(horariosData)
setBloqueos(bloqueosData)
      } catch (err) {
  if (!controller.signal.aborted) {
    console.error('ERROR REAL DE AGENDA:', err)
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
  }, [token, semana])

  // Agrupar los turnos según el día de la semana.
  const turnosPorDia = useMemo(() => {
    return DIAS.map((_, indice) => {
      const fecha = sumarDias(semana, indice)

      return turnos.filter((turno) => {
        const inicio = new Date(turno.inicio)

        return (
          inicio.getFullYear() === fecha.getFullYear() &&
          inicio.getMonth() === fecha.getMonth() &&
          inicio.getDate() === fecha.getDate()
        )
      })
    })
  }, [turnos, semana])

  function cambiarSemana(cantidad: number) {
    setSemana((actual) => sumarDias(actual, cantidad * 7))
    setTurnoSeleccionado(null)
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
            setSemana(inicioSemana(new Date()))
            setTurnoSeleccionado(null)
          }}
        >
          Hoy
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
          {turnos.length} {turnos.length === 1 ? 'turno' : 'turnos'}
        </span>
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
          <button onClick={() => cambiarSemana(0)}>
            Reintentar
          </button>
        </div>
      )}

      {cargando ? (
        <div className="agenda__message">
          Cargando agenda...
        </div>
      ) : (
        <div className="agenda__calendar">
          {DIAS.map((dia, indice) => {
            const fecha = sumarDias(semana, indice)
            const fechaISO = fechaLocalISO(fecha)

            const esHoy =
              fecha.toDateString() === new Date().toDateString()

            const horariosDelDia = horarios.filter((horario) =>
              horario.activo &&
              horario.dia_semana === diaSemana(fecha) &&
              horario.vigente_desde <= fechaISO &&
              (
                !horario.vigente_hasta ||
                horario.vigente_hasta >= fechaISO
              ),
            )

            const bloqueosDelDia = bloqueos.filter((bloqueo) => {
              const inicio = new Date(bloqueo.inicio)
              const fin = new Date(bloqueo.fin)
              const inicioDia = new Date(fecha)
              const finDia = sumarDias(fecha, 1)

              return inicio < finDia && fin > inicioDia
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

                  {bloqueosDelDia.map((bloqueo) => (
                    <div
                      className="agenda__block"
                      key={bloqueo.id}
                    >
                      <strong>No disponible</strong>
                      <span>
                        {formatoHora(bloqueo.inicio)} -{' '}
                        {formatoHora(bloqueo.fin)}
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
            <strong>ID del turno:</strong>{' '}
            {turnoSeleccionado.id}
          </p>
        </div>
      )}
    </section>
  )
}

