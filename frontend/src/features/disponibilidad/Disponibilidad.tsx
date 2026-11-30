
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSession } from '../../auth/session-context'
import type { Bloqueo, Horario } from './disponibilidad-api'
import {
  crearBloqueo,
  crearHorario,
  desactivarHorario,
  eliminarBloqueo,
  getBloqueos,
  getHorarios,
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
  const ahora = new Date()
  const local = new Date(
    ahora.getTime() - ahora.getTimezoneOffset() * 60000,
  )

  return local.toISOString().slice(0, 10)
}

export default function Disponibilidad() {
  const { session } = useSession()
  const token = session?.token

  const [horarios, setHorarios] = useState<Horario[]>([])
  const [bloqueos, setBloqueos] = useState<Bloqueo[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')

  const [dia, setDia] = useState('1')
  const [horaInicio, setHoraInicio] = useState('09:00')
  const [horaFin, setHoraFin] = useState('13:00')
  const [vigenteDesde, setVigenteDesde] = useState(fechaHoy())

  const [bloqueoDesde, setBloqueoDesde] = useState('')
  const [bloqueoHasta, setBloqueoHasta] = useState('')
  const [motivo, setMotivo] = useState('')

  const cargar = useCallback(async () => {
    if (!token) return

    try {
      const [listaHorarios, listaBloqueos] = await Promise.all([
        getHorarios(token),
        getBloqueos(token),
      ])

      setHorarios(listaHorarios)
      setBloqueos(listaBloqueos)
      setError('')
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'No se pudo cargar la disponibilidad.',
      )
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
        setError('')
      })
      .catch((e: unknown) => {
        if (vigente && !controller.signal.aborted) {
          setError(e instanceof Error ? e.message : 'No se pudo cargar la disponibilidad.')
        }
      })
      .finally(() => {
        if (vigente) setCargando(false)
      })

    return () => {
      vigente = false
      controller.abort()
    }
  }, [token])

  async function guardarHorario(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!token) return

    if (horaFin <= horaInicio) {
      setError('La hora de finalización debe ser posterior a la de inicio.')
      return
    }

    setError('')
    setMensaje('')

    try {
      await crearHorario(token, {
        dia_semana: Number(dia),
        hora_inicio: `${horaInicio}:00`,
        hora_fin: `${horaFin}:00`,
        vigente_desde: vigenteDesde,
        vigente_hasta: null,
        activo: true,
      })

      setMensaje('Horario agregado correctamente.')
      setCargando(true)
      await cargar()
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'No se pudo guardar el horario.',
      )
    }
  }

  async function quitarHorario(id: string) {
    if (!token || !window.confirm('¿Desactivar este horario?')) return

    setError('')
    setMensaje('')

    try {
      await desactivarHorario(token, id)
      setMensaje('Horario desactivado correctamente.')
      setCargando(true)
      await cargar()
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo desactivar el horario.',
      )
    }
  }

  async function guardarBloqueo(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!token) return

    if (!bloqueoDesde || !bloqueoHasta) {
      setError('Completá la fecha y hora de inicio y finalización.')
      return
    }

    if (new Date(bloqueoHasta) <= new Date(bloqueoDesde)) {
      setError('El final del bloqueo debe ser posterior al inicio.')
      return
    }

    setError('')
    setMensaje('')

    try {
      await crearBloqueo(token, {
        inicio: new Date(bloqueoDesde).toISOString(),
        fin: new Date(bloqueoHasta).toISOString(),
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
    }
  }

  async function quitarBloqueo(id: string) {
    if (!token || !window.confirm('¿Eliminar este bloqueo?')) return

    setError('')
    setMensaje('')

    try {
      await eliminarBloqueo(token, id)
      setMensaje('Bloqueo eliminado correctamente.')
      setCargando(true)
      await cargar()
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'No se pudo eliminar el bloqueo.',
      )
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

      {error && <div className="notice notice-error">{error}</div>}
      {mensaje && <div className="notice notice-success">{mensaje}</div>}

      {!token && (
        <div className="notice notice-error">
          Necesitás iniciar sesión para administrar tu disponibilidad.
        </div>
      )}

      <div className="disponibilidad-grid">
        <section className="disponibilidad-panel">
          <h2>Agregar horario semanal</h2>

          <form onSubmit={guardarHorario} className="disponibilidad-form">
            <label>
              Día
              <select
                value={dia}
                onChange={(e) => setDia(e.target.value)}
              >
                {DIAS.map((nombre, i) => (
                  <option key={i} value={i + 1}>
                    {nombre}
                  </option>
                ))}
              </select>
            </label>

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

            <button className="button" type="submit" disabled={!token}>
              Agregar horario
            </button>
          </form>
        </section>

        <section className="disponibilidad-panel">
          <h2>Agregar bloqueo</h2>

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

            <button className="button" type="submit" disabled={!token}>
              Agregar bloqueo
            </button>
          </form>
        </section>
      </div>

      <section className="disponibilidad-panel">
        <h2>Mis horarios</h2>

        {cargando ? (
          <p>Cargando horarios...</p>
        ) : horarios.length === 0 ? (
          <p>No hay horarios registrados.</p>
        ) : (
          <div className="disponibilidad-lista">
            {horarios.map((h) => (
              <article className="disponibilidad-item" key={h.id}>
                <div>
                  <strong>{DIAS[h.dia_semana - 1] ?? 'Día'}</strong>
                  <p>
                    {h.hora_inicio.slice(0, 5)} a {h.hora_fin.slice(0, 5)}
                  </p>
                  <small>
                    Desde {h.vigente_desde} · {h.activo ? 'Activo' : 'Inactivo'}
                  </small>
                </div>

                {h.activo && (
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => void quitarHorario(h.id)}
                  >
                    Desactivar
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="disponibilidad-panel">
        <h2>Bloqueos de agenda</h2>

        {cargando ? (
          <p>Cargando bloqueos...</p>
        ) : bloqueos.length === 0 ? (
          <p>No hay bloqueos registrados.</p>
        ) : (
          <div className="disponibilidad-lista">
            {bloqueos.map((b) => (
              <article className="disponibilidad-item" key={b.id}>
                <div>
                  <strong>
                    {new Date(b.inicio).toLocaleString('es-AR')}
                  </strong>
                  <p>
                    Hasta {new Date(b.fin).toLocaleString('es-AR')}
                  </p>
                  {b.motivo && <small>{b.motivo}</small>}
                </div>

                <button
                  className="button button-secondary"
                  type="button"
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
