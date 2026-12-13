import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { collectPages } from '../../api/pagination'
import { patientsApi } from '../../api/patients'
import type { Patient } from '../../api/patients'
import { useSession } from '../../auth/session-context'
import { turnosApi } from '../turnos/turnos'
import type { Turno } from '../turnos/turnos'
import { crearFicha, crearNota, getFichas, getNotas } from './historial-api'
import type { Ficha, Nota } from './historial-api'
import './historial.css'

function fechaTurno(fecha: string) {
  return new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date(fecha))
}

function mensajeError(error: unknown) {
  return error instanceof Error ? error.message : 'No se pudo completar la operación.'
}

export default function Historial() {
  const { session } = useSession()
  const token = session?.token
  const multirol = session?.user.roles.includes('paciente') ?? false
  const [fichas, setFichas] = useState<Ficha[]>([])
  const [pacientes, setPacientes] = useState<Patient[]>([])
  const [turnos, setTurnos] = useState<Turno[]>([])
  const [fichaSeleccionada, setFichaSeleccionada] = useState('')
  const [notas, setNotas] = useState<Nota[]>([])
  const [mostrarCrear, setMostrarCrear] = useState(false)
  const [pacienteId, setPacienteId] = useState('')
  const [contenido, setContenido] = useState('')
  const [turnoId, setTurnoId] = useState('')
  const [cargando, setCargando] = useState(true)
  const [cargandoNotas, setCargandoNotas] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [errorCarga, setErrorCarga] = useState('')
  const [errorNotas, setErrorNotas] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [intento, setIntento] = useState(0)
  const [intentoNotas, setIntentoNotas] = useState(0)

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    void Promise.all([
      getFichas(token, controller.signal),
      collectPages((page, limit) => patientsApi.list(token, {
        q: '', activo: '', sortBy: 'id', order: 'asc', page, limit,
      }, controller.signal)),
      collectPages((page, limit) => turnosApi.getTurnos(token, {
        estado: 'atendido', sortBy: 'id', order: 'asc', page, limit,
      }, controller.signal)),
    ]).then(([nuevasFichas, nuevosPacientes, nuevosTurnos]) => {
      if (controller.signal.aborted) return
      setFichas(nuevasFichas)
      setPacientes(nuevosPacientes)
      setTurnos(nuevosTurnos)
      setErrorCarga('')
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setErrorCarga(mensajeError(reason))
    }).finally(() => {
      if (!controller.signal.aborted) setCargando(false)
    })
    return () => controller.abort()
  }, [token, intento])

  useEffect(() => {
    if (!token || !fichaSeleccionada) return
    const controller = new AbortController()
    void getNotas(token, fichaSeleccionada, controller.signal)
      .then(resultado => {
        if (!controller.signal.aborted) {
          setNotas(resultado)
          setErrorNotas('')
        }
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setErrorNotas(mensajeError(reason))
      })
      .finally(() => {
        if (!controller.signal.aborted) setCargandoNotas(false)
      })
    return () => controller.abort()
  }, [token, fichaSeleccionada, intentoNotas])

  const profesionalId = fichas[0]?.profesional_id
  const turnosPropios = multirol
    ? turnos.filter(turno => profesionalId && turno.profesional_id === profesionalId)
    : turnos
  const fichaActual = fichas.find(ficha => ficha.id === fichaSeleccionada)
  const nombrePaciente = (id: string) => {
    const paciente = pacientes.find(item => item.id === id)
    return paciente ? `${paciente.nombre} ${paciente.apellido}` : 'Paciente no disponible'
  }
  const pacientesElegibles = pacientes.filter(paciente =>
    !fichas.some(ficha => ficha.paciente_id === paciente.id) &&
    turnosPropios.some(turno => turno.paciente_id === paciente.id))
  const turnosFicha = fichaActual
    ? turnosPropios.filter(turno => turno.paciente_id === fichaActual.paciente_id &&
      turno.profesional_id === fichaActual.profesional_id)
    : []

  function seleccionarFicha(id: string) {
    if (id === fichaSeleccionada) return
    setFichaSeleccionada(id)
    setNotas([])
    setCargandoNotas(true)
    setContenido('')
    setTurnoId('')
    setError('')
    setErrorNotas('')
    setMensaje('')
    setMostrarCrear(false)
  }

  async function agregarFicha(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token || !pacienteId || guardando) return
    setGuardando(true)
    setError('')
    setMensaje('')
    try {
      const nueva = await crearFicha(token, pacienteId)
      setFichas(actual => [nueva, ...actual])
      setPacienteId('')
      seleccionarFicha(nueva.id)
      setMensaje('Ficha creada correctamente.')
    } catch (reason) {
      setError(mensajeError(reason))
    } finally {
      setGuardando(false)
    }
  }

  async function agregarNota(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token || !fichaSeleccionada || !contenido.trim() || guardando || cargandoNotas || errorNotas) return
    setGuardando(true)
    setError('')
    setMensaje('')
    try {
      const nueva = await crearNota(token, fichaSeleccionada, contenido.trim(), turnoId || undefined)
      setNotas(actual => [nueva, ...actual])
      setContenido('')
      setTurnoId('')
      setMensaje('Nota registrada correctamente.')
    } catch (reason) {
      setError(mensajeError(reason))
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section className="historial-page">
      <header>
        <h1>Historial clínico</h1>
        <p>Consultá las fichas de tus pacientes y registrá nuevas notas de evolución.</p>
      </header>

      {error && <div className="notice notice-error" role="alert">{error}</div>}
      {errorCarga && <div className="notice notice-error" role="alert">{errorCarga}</div>}
      {mensaje && <div className="notice notice-success" role="status">{mensaje}</div>}

      <section className="historial-panel">
        <h2>Fichas clínicas</h2>
        <button className="button" type="button" disabled={cargando || guardando || Boolean(errorCarga)} onClick={() => {
          setMostrarCrear(actual => !actual)
          setError('')
          setMensaje('')
        }}>
          {mostrarCrear ? 'Cancelar creación' : 'Crear ficha de paciente'}
        </button>

        {mostrarCrear && (
          <form className="historial-form historial-crear" onSubmit={agregarFicha}>
            <p>Solo se puede crear una ficha para un paciente con un turno atendido.</p>
            {multirol && !profesionalId ? (
              <p>No se puede identificar el perfil profesional con los datos disponibles. Consultá al administrador.</p>
            ) : pacientesElegibles.length === 0 ? (
              <p>No hay pacientes con turnos atendidos que aún no tengan ficha.</p>
            ) : (
              <>
                <label>
                  Paciente
                  <select required value={pacienteId} onChange={event => setPacienteId(event.target.value)}>
                    <option value="">Seleccioná un paciente</option>
                    {pacientesElegibles.map(paciente => (
                      <option key={paciente.id} value={paciente.id}>{paciente.nombre} {paciente.apellido}</option>
                    ))}
                  </select>
                </label>
                <button className="button" type="submit" disabled={!pacienteId || guardando}>
                  {guardando ? 'Guardando...' : 'Crear ficha'}
                </button>
              </>
            )}
          </form>
        )}

        {cargando ? <p role="status">Cargando fichas...</p> : errorCarga ? null : fichas.length === 0 ? (
          <p>Todavía no hay fichas clínicas registradas.</p>
        ) : (
          <div className="historial-fichas">
            {fichas.map(ficha => (
              <article className="historial-nota" key={ficha.id}>
                <strong>{nombrePaciente(ficha.paciente_id)}</strong>
                <button className="button" type="button" disabled={guardando} onClick={() => seleccionarFicha(ficha.id)}>
                  Ver ficha
                </button>
              </article>
            ))}
          </div>
        )}
        {!cargando && errorCarga && (
          <button type="button" className="button" onClick={() => {
            setCargando(true)
            setErrorCarga('')
            setIntento(actual => actual + 1)
          }}>Reintentar carga</button>
        )}
      </section>

      {fichaActual && (
        <>
          <section className="historial-panel">
            <h2>Ficha de {nombrePaciente(fichaActual.paciente_id)}</h2>
            <form className="historial-form" onSubmit={agregarNota}>
              <label>
                Contenido de la nota
                <textarea rows={5} value={contenido} onChange={event => setContenido(event.target.value)}
                  placeholder="Escribí la nota clínica..." required />
              </label>
              <label>
                Turno atendido (opcional)
                <select value={turnoId} onChange={event => setTurnoId(event.target.value)}>
                  <option value="">Sin asociar a un turno</option>
                  {turnosFicha.map(turno => (
                    <option key={turno.id} value={turno.id}>
                      {fechaTurno(turno.inicio)} - {nombrePaciente(turno.paciente_id)}
                    </option>
                  ))}
                </select>
              </label>
              <p>Solo se muestran los turnos de este paciente marcados como atendidos en tu agenda. Un turno puede marcarse como atendido una vez iniciado.</p>
              <button className="button" type="submit" disabled={guardando || cargandoNotas || Boolean(errorNotas)}>
                {guardando ? 'Guardando...' : 'Guardar nota'}
              </button>
            </form>
          </section>

          <section className="historial-panel">
            <h2>Notas registradas</h2>
            {cargandoNotas ? <p role="status">Cargando notas...</p> : errorNotas ? (
              <div role="alert">
                <p>{errorNotas}</p>
                <button className="button" type="button" onClick={() => {
                  setCargandoNotas(true)
                  setErrorNotas('')
                  setIntentoNotas(actual => actual + 1)
                }}>Reintentar carga de notas</button>
              </div>
            ) : notas.length === 0 ? (
              <p>Esta ficha todavía no tiene notas.</p>
            ) : (
              <div className="historial-notas">
                {notas.map(nota => {
                  const turno = turnosFicha.find(item => item.id === nota.turno_id)
                  return (
                    <article className="historial-nota" key={nota.id}>
                      <div className="historial-nota-fecha">{fechaTurno(nota.creado_en)}</div>
                      <p>{nota.contenido}</p>
                      {nota.turno_id && <small>{turno ? `Turno: ${fechaTurno(turno.inicio)}` : 'Turno asociado no disponible'}</small>}
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        </>
      )}
    </section>
  )
}
