
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSession } from '../../auth/session-context'
import type { Ficha, Nota } from './historial-api'
import {
  crearFicha,
  crearNota,
  getFichas,
  getNotas,
} from './historial-api'
import './historial.css'

export default function Historial() {
  const { session } = useSession()
  const token = session?.token

  const [fichas, setFichas] = useState<Ficha[]>([])
  const [fichaSeleccionada, setFichaSeleccionada] = useState('')
  const [notas, setNotas] = useState<Nota[]>([])
  const [pacienteId, setPacienteId] = useState('')
  const [contenido, setContenido] = useState('')
  const [turnoId, setTurnoId] = useState('')
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [mensaje, setMensaje] = useState('')

  const cargarFichas = useCallback(async () => {
    if (!token) return

    try {
      const resultado = await getFichas(token)

      setFichas(resultado)
      setError('')

      if (
        resultado.length > 0 &&
        !resultado.some((ficha) => ficha.id === fichaSeleccionada)
      ) {
        setFichaSeleccionada(resultado[0].id)
      }

      if (resultado.length === 0) {
        setFichaSeleccionada('')
        setNotas([])
      }
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'No se pudieron cargar las fichas.',
      )
    } finally {
      setCargando(false)
    }
  }, [token, fichaSeleccionada])

  const cargarNotas = useCallback(async () => {
    if (!token || !fichaSeleccionada) return

    try {
      const resultado = await getNotas(token, fichaSeleccionada)
      setNotas(resultado)
      setError('')
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'No se pudieron cargar las notas.',
      )
    }
  }, [token, fichaSeleccionada])

  useEffect(() => {
    const accessToken = token
    if (!accessToken) return
    const controller = new AbortController()
    void getFichas(accessToken, controller.signal)
      .then((resultado) => {
        if (controller.signal.aborted) return
        setFichas(resultado)
        setError('')
        setFichaSeleccionada((actual) => {
          if (resultado.length === 0) return ''
          const primera = resultado[0]
          if (!primera) return ''
          return resultado.some((ficha) => ficha.id === actual) ? actual : primera.id
        })
        if (resultado.length === 0) setNotas([])
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : 'No se pudieron cargar las fichas.')
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCargando(false)
      })

    return () => controller.abort()
  }, [token])

  useEffect(() => {
    const accessToken = token
    if (!accessToken || !fichaSeleccionada) return
    const controller = new AbortController()
    void getNotas(accessToken, fichaSeleccionada, controller.signal)
      .then((resultado) => {
        if (controller.signal.aborted) return
        setNotas(resultado)
        setError('')
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) {
          setError(e instanceof Error ? e.message : 'No se pudieron cargar las notas.')
        }
      })

    return () => controller.abort()
  }, [token, fichaSeleccionada])

  async function agregarFicha(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!token || !pacienteId.trim()) return

    setError('')
    setMensaje('')

    try {
      const nueva = await crearFicha(token, pacienteId.trim())

      setPacienteId('')
      setMensaje('Ficha creada correctamente.')

      await cargarFichas()
      setNotas([])
      setFichaSeleccionada(nueva.id)
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'No se pudo crear la ficha.',
      )
    }
  }

  async function agregarNota(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (!token || !fichaSeleccionada || !contenido.trim()) return

    setGuardando(true)
    setError('')
    setMensaje('')

    try {
      await crearNota(
        token,
        fichaSeleccionada,
        contenido.trim(),
        turnoId.trim() || undefined,
      )

      setContenido('')
      setTurnoId('')
      setMensaje('Nota registrada correctamente.')

      await cargarNotas()
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'No se pudo registrar la nota.',
      )
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section className="historial-page">
      <header>
        <h1>Historial clínico</h1>
        <p>
          Consultá las fichas de tus pacientes y registrá nuevas notas de
          evolución.
        </p>
      </header>

      {error && <div className="notice notice-error">{error}</div>}
      {mensaje && <div className="notice notice-success">{mensaje}</div>}

      {!token && (
        <div className="notice notice-error">
          Necesitás iniciar sesión para consultar el historial clínico.
        </div>
      )}

      <section className="historial-panel">
        <h2>Crear ficha de paciente</h2>

        <form className="historial-form" onSubmit={agregarFicha}>
          <label>
            ID del paciente
            <input
              value={pacienteId}
              onChange={(e) => setPacienteId(e.target.value)}
              placeholder="UUID del paciente"
              required
            />
          </label>

          <button className="button" type="submit" disabled={!token}>
            Crear ficha
          </button>
        </form>

        <small>
          Solo se puede crear una ficha si existe un turno atendido entre
          el paciente y el profesional.
        </small>
      </section>

      <section className="historial-panel">
        <h2>Fichas clínicas</h2>

        {cargando ? (
          <p>Cargando fichas...</p>
        ) : fichas.length === 0 ? (
          <p>Todavía no hay fichas clínicas registradas.</p>
        ) : (
          <label className="historial-selector">
            Seleccionar paciente

            <select
              value={fichaSeleccionada}
              onChange={(e) => {
                setNotas([])
                setFichaSeleccionada(e.target.value)
              }}
            >
              {fichas.map((ficha) => (
                <option key={ficha.id} value={ficha.id}>
                  Paciente {ficha.paciente_id}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      {fichaSeleccionada && (
        <>
          <section className="historial-panel">
            <h2>Registrar nueva nota</h2>

            <form className="historial-form" onSubmit={agregarNota}>
              <label>
                Contenido
                <textarea
                  rows={5}
                  value={contenido}
                  onChange={(e) => setContenido(e.target.value)}
                  placeholder="Escribí la nota clínica..."
                  required
                />
              </label>

              <label>
                ID del turno (opcional)
                <input
                  value={turnoId}
                  onChange={(e) => setTurnoId(e.target.value)}
                  placeholder="UUID de un turno atendido"
                />
              </label>

              <button
                className="button"
                type="submit"
                disabled={guardando || !token}
              >
                {guardando ? 'Guardando...' : 'Guardar nota'}
              </button>
            </form>
          </section>

          <section className="historial-panel">
            <h2>Notas registradas</h2>

            {notas.length === 0 ? (
              <p>Esta ficha todavía no tiene notas.</p>
            ) : (
              <div className="historial-notas">
                {notas.map((nota) => (
                  <article className="historial-nota" key={nota.id}>
                    <div className="historial-nota-fecha">
                      {new Date(nota.creado_en).toLocaleString('es-AR')}
                    </div>

                    <p>{nota.contenido}</p>

                    {nota.turno_id && (
                      <small>Turno: {nota.turno_id}</small>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </section>
  )
}
