
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSession } from '../../auth/session-context'
import { fechaHoraEnBuenosAires, formatearFechaHora } from '../agenda/agenda-time'
import type { Bloqueo, Horario } from './disponibilidad-api'
import {
  crearBloqueo,
  crearHorario,
  desactivarHorario,
  eliminarBloqueo,
  getBloqueos,
  getHorarios,
  reactivarHorario,
} from './disponibilidad-api'
import './disponibilidad.css'

const DIAS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
]

function fechaHoy() {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const parte = (tipo: string) => partes.find(item => item.type === tipo)?.value ?? ''
  return `${parte('year')}-${parte('month')}-${parte('day')}`
}

export default function Disponibilidad() {
  const { session } = useSession()
  const token = session?.token

  const [horarios, setHorarios] = useState<Horario[]>([])
  const [bloqueos, setBloqueos] = useState<Bloqueo[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [errorCarga, setErrorCarga] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [intentoCarga, setIntentoCarga] = useState(0)

  const [dias, setDias] = useState<number[]>([1])
  const [horaInicio, setHoraInicio] = useState('09:00')
  const [horaFin, setHoraFin] = useState('13:00')
  const [vigenteDesde, setVigenteDesde] = useState(fechaHoy())
  const [vigenteHasta, setVigenteHasta] = useState('')
  const [guardandoHorario, setGuardandoHorario] = useState(false)

  const [bloqueoDesde, setBloqueoDesde] = useState('')
  const [bloqueoHasta, setBloqueoHasta] = useState('')
  const [motivo, setMotivo] = useState('')
  const [guardandoBloqueo, setGuardandoBloqueo] = useState(false)

  const cargar = useCallback(async () => {
    if (!token) return

    try {
      const [listaHorarios, listaBloqueos] = await Promise.all([
        getHorarios(token),
        getBloqueos(token),
      ])

      setHorarios(listaHorarios)
      setBloqueos(listaBloqueos)
      setErrorCarga('')
    } catch (e) {
      setErrorCarga(`No se pudo actualizar la disponibilidad: ${e instanceof Error ? e.message : 'Error de conexión.'}`)
      throw e
    } finally {
      setCargando(false)
    }
  }, [token])

  useEffect(() => {
    if (!token) return
    let vigente = true
    const controller = new AbortController()
    void Promise.all([
      getHorarios(token, controller.signal),
      getBloqueos(token, controller.signal),
    ])
      .then(([listaHorarios, listaBloqueos]) => {
        if (!vigente) return
        setHorarios(listaHorarios)
        setBloqueos(listaBloqueos)
        setErrorCarga('')
      })
      .catch((e: unknown) => {
        if (vigente && !controller.signal.aborted) {
          setErrorCarga(e instanceof Error ? e.message : 'No se pudo cargar la disponibilidad.')
        }
      })
      .finally(() => {
        if (vigente) setCargando(false)
      })

    return () => {
      vigente = false
      controller.abort()
    }
  }, [token, intentoCarga])

  async function guardarHorario(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!token || guardandoHorario || guardandoBloqueo || cargando || errorCarga) return

    if (horaFin <= horaInicio) {
      setError('La hora de finalización debe ser posterior a la de inicio.')
      return
    }
    if (dias.length === 0) {
      setError('Seleccioná al menos un día de la semana.')
      return
    }
    if (vigenteHasta && vigenteHasta < vigenteDesde) {
      setError('La fecha de fin de vigencia no puede ser anterior a la fecha de inicio.')
      return
    }

    setError('')
    setMensaje('')
    setGuardandoHorario(true)
    const guardados: number[] = []
    const fallidos: number[] = []
    const errores: string[] = []
    try {
      for (const dia of dias) {
        try {
          await crearHorario(token, {
            dia_semana: dia,
            hora_inicio: `${horaInicio}:00`,
            hora_fin: `${horaFin}:00`,
            vigente_desde: vigenteDesde,
            vigente_hasta: vigenteHasta || null,
            activo: true,
          })
          guardados.push(dia)
        } catch (e) {
          fallidos.push(dia)
          errores.push(`${DIAS[dia - 1]}: ${e instanceof Error ? e.message : 'No se pudo guardar el horario.'}`)
        }
      }
      if (guardados.length > 0) {
        setMensaje(`Horarios agregados: ${guardados.map(dia => DIAS[dia - 1]).join(', ')}.`)
        setCargando(true)
        try {
          await cargar()
        } catch (e) {
          errores.push(`No se pudo actualizar la lista: ${e instanceof Error ? e.message : 'Error de conexión.'}`)
        }
      }
      if (fallidos.length > 0) setDias(fallidos)
      if (errores.length > 0) setError(errores.join(' '))
    } finally {
      setGuardandoHorario(false)
    }
  }

  async function cambiarHorario(horario: Horario) {
    if (!token || guardandoHorario || guardandoBloqueo || cargando || errorCarga ||
      !window.confirm(horario.activo ? '¿Desactivar este horario?' : '¿Reactivar este horario?')) return

    setError('')
    setMensaje('')
    setGuardandoHorario(true)

    try {
      if (horario.activo) await desactivarHorario(token, horario.id)
      else await reactivarHorario(token, horario.id)
      setMensaje(horario.activo ? 'Horario desactivado correctamente.' : 'Horario reactivado correctamente.')
      setCargando(true)
      await cargar()
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo modificar el horario.',
      )
    } finally {
      setGuardandoHorario(false)
    }
  }

  async function guardarBloqueo(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!token || guardandoBloqueo || guardandoHorario || cargando || errorCarga) return

    if (!bloqueoDesde || !bloqueoHasta) {
      setError('Completá la fecha y hora de inicio y finalización.')
      return
    }

    const inicio = fechaHoraEnBuenosAires(bloqueoDesde)
    const fin = fechaHoraEnBuenosAires(bloqueoHasta)
    if (!Number.isFinite(inicio) || !Number.isFinite(fin) || fin <= inicio) {
      setError('El final del bloqueo debe ser posterior al inicio.')
      return
    }

    setError('')
    setMensaje('')
    setGuardandoBloqueo(true)

    try {
      await crearBloqueo(token, {
        inicio: new Date(inicio).toISOString(),
        fin: new Date(fin).toISOString(),
        motivo: motivo.trim() || undefined,
      })

      setMensaje('Bloqueo agregado correctamente.')
      setBloqueoDesde('')
      setBloqueoHasta('')
      setMotivo('')

      setCargando(true)
      await cargar()
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'No se pudo guardar el bloqueo.',
      )
    } finally {
      setGuardandoBloqueo(false)
    }
  }

  async function quitarBloqueo(id: string) {
    if (!token || guardandoHorario || guardandoBloqueo || cargando || errorCarga ||
      !window.confirm('¿Eliminar este bloqueo?')) return

    setError('')
    setMensaje('')
    setGuardandoBloqueo(true)

    try {
      await eliminarBloqueo(token, id)
      setMensaje('Bloqueo eliminado correctamente.')
      setCargando(true)
      await cargar()
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo eliminar el bloqueo.',
      )
    } finally {
      setGuardandoBloqueo(false)
    }
  }

  return (
    <section className="disponibilidad-page">
      <header className="disponibilidad-header">
        <h1>Disponibilidad</h1>
        <p>
          Administrá tus horarios de atención y los días en los que no
          estarás disponible.
        </p>
      </header>

      {error && <div className="notice notice-error" role="alert">{error}</div>}
      {errorCarga && (
        <div className="notice notice-error" role="alert">
          <p>{errorCarga}</p>
          <button className="button" type="button" onClick={() => {
            setCargando(true)
            setErrorCarga('')
            setIntentoCarga(actual => actual + 1)
          }}>Reintentar carga</button>
        </div>
      )}
      {mensaje && <div className="notice notice-success" role="status">{mensaje}</div>}

      {!token && (
        <div className="notice notice-error">
          Necesitás iniciar sesión para administrar tu disponibilidad.
        </div>
      )}

      <div className="disponibilidad-grid">
        <section className="disponibilidad-panel">
          <h2>Agregar horario semanal</h2>

          <form onSubmit={guardarHorario} className="disponibilidad-form">
            <fieldset className="disponibilidad-dias">
              <legend>Días de la semana</legend>
                {DIAS.map((nombre, i) => (
                  <label key={nombre}>
                    <input type="checkbox" checked={dias.includes(i + 1)} onChange={(e) => {
                      setDias(actual => e.target.checked
                        ? [...actual, i + 1].sort((a, b) => a - b)
                        : actual.filter(dia => dia !== i + 1))
                    }} />
                    {nombre}
                  </label>
                ))}
            </fieldset>

            <label>
              Desde
              <input
                type="time"
                value={horaInicio}
                onChange={(e) => setHoraInicio(e.target.value)}
                required
              />
            </label>

            <label>
              Hasta
              <input
                type="time"
                value={horaFin}
                onChange={(e) => setHoraFin(e.target.value)}
                required
              />
            </label>

            <label>
              Vigente desde
              <input
                type="date"
                value={vigenteDesde}
                onChange={(e) => setVigenteDesde(e.target.value)}
                required
              />
            </label>

            <label>
              Vigente hasta (opcional)
              <input type="date" min={vigenteDesde} value={vigenteHasta}
                onChange={(e) => setVigenteHasta(e.target.value)} />
            </label>

            <button className="button" type="submit"
              disabled={!token || cargando || Boolean(errorCarga) || guardandoHorario || guardandoBloqueo}>
              {guardandoHorario ? 'Guardando...' : 'Agregar horario'}
            </button>
          </form>
        </section>

        <section className="disponibilidad-panel">
          <h2>Agregar bloqueo</h2>
          <p>El bloqueo es continuo desde el inicio hasta el fin. Las horas corresponden a Buenos Aires.</p>

          <form onSubmit={guardarBloqueo} className="disponibilidad-form">
            <label>
              Inicio
              <input
                type="datetime-local"
                value={bloqueoDesde}
                onChange={(e) => setBloqueoDesde(e.target.value)}
                required
              />
            </label>

            <label>
              Fin
              <input
                type="datetime-local"
                value={bloqueoHasta}
                onChange={(e) => setBloqueoHasta(e.target.value)}
                required
              />
            </label>

            <label>
              Motivo (opcional)
              <input
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ej. Vacaciones"
              />
            </label>

            <button className="button" type="submit"
              disabled={!token || cargando || Boolean(errorCarga) || guardandoHorario || guardandoBloqueo}>
              {guardandoBloqueo ? 'Guardando...' : 'Agregar bloqueo'}
            </button>
          </form>
        </section>
      </div>

      <section className="disponibilidad-panel">
        <h2>Mis horarios</h2>

        {cargando ? (
          <p>Cargando horarios...</p>
        ) : errorCarga ? null : horarios.length === 0 ? (
          <p>No hay horarios registrados.</p>
        ) : (
          <div className="disponibilidad-lista">
            {[...horarios].sort((a, b) => a.dia_semana - b.dia_semana ||
              a.hora_inicio.localeCompare(b.hora_inicio) || a.hora_fin.localeCompare(b.hora_fin)).map((h) => (
              <article className="disponibilidad-item" key={h.id}>
                <div>
                  <strong>{DIAS[h.dia_semana - 1] ?? 'Día'}</strong>
                  <p>
                    {h.hora_inicio.slice(0, 5)} a {h.hora_fin.slice(0, 5)}
                  </p>
                  <small>
                    Desde {h.vigente_desde}{h.vigente_hasta ? ` hasta ${h.vigente_hasta}` : ' sin fecha de fin'} · {h.activo ? 'Activo' : 'Inactivo'}
                  </small>
                </div>

                <button
                  className="button button-secondary"
                  type="button"
                  disabled={guardandoHorario || guardandoBloqueo}
                  onClick={() => void cambiarHorario(h)}
                >
                  {h.activo ? 'Desactivar' : 'Reactivar'}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="disponibilidad-panel">
        <h2>Bloqueos de agenda</h2>

        {cargando ? (
          <p>Cargando bloqueos...</p>
        ) : errorCarga ? null : bloqueos.length === 0 ? (
          <p>No hay bloqueos registrados.</p>
        ) : (
          <div className="disponibilidad-lista">
            {bloqueos.map((b) => (
              <article className="disponibilidad-item" key={b.id}>
                <div>
                  <strong>
                    {formatearFechaHora(b.inicio)}
                  </strong>
                  <p>
                    Hasta {formatearFechaHora(b.fin)}
                  </p>
                  {b.motivo && <small>{b.motivo}</small>}
                </div>

                <button
                  className="button button-secondary"
                  type="button"
                  disabled={guardandoHorario || guardandoBloqueo}
                  onClick={() => void quitarBloqueo(b.id)}
                >
                  Eliminar
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  )
}
