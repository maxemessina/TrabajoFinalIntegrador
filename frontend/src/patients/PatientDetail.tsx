import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { updateMe } from '../api/auth'
import { ApiError } from '../api/client'
import { patientsApi } from '../api/patients'
import type { Patient } from '../api/patients'
import { usersApi } from '../api/users'
import { FormError } from '../auth/form-errors'
import { useSession } from '../auth/session-context'
import { canViewPatientList } from '../navigation/patient-access'

type DetailState = { status: 'loading' } | { status: 'error'; id: string; error: unknown } | { status: 'ready'; id: string; patient: Patient }

export function PatientDetail() {
  const { id = '' } = useParams()
  const { session, signOut } = useSession()
  const [state, setState] = useState<DetailState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const token = session?.token

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    patientsApi.get(token, id, controller.signal).then(
      (patient) => { if (!controller.signal.aborted) setState({ status: 'ready', id, patient }) },
      (error: unknown) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 401) {
          signOut('La sesión no es válida o venció. Iniciá sesión nuevamente.')
        } else {
          setState({ status: 'error', id, error })
        }
      },
    )
    return () => controller.abort()
  }, [id, token, attempt, signOut])

  return (
    <section className="content patient-detail">
      <h1>Detalle de paciente</h1>
      {(state.status === 'loading' || state.id !== id) && <p role="status">Cargando paciente…</p>}
      {state.status === 'error' && state.id === id && (
        <div>
          <FormError error={state.error} />
          <button className="button" onClick={() => { setState({ status: 'loading' }); setAttempt((value) => value + 1) }}>Reintentar</button>
        </div>
      )}
      {state.status === 'ready' && state.id === id && session &&
        <PatientDetails key={state.patient.id} initialPatient={state.patient} />}
      <p>
        {session && canViewPatientList(session.user.roles)
          ? <Link className="button button-secondary" to="/pacientes">Volver al listado</Link>
          : <Link className="button button-secondary" to="/perfil">Volver a mi perfil</Link>}
      </p>
    </section>
  )
}

function PatientDetails({ initialPatient }: { initialPatient: Patient }) {
  const { session, signOut, updateUser } = useSession()
  const [patient, setPatient] = useState(initialPatient)
  const [nombre, setNombre] = useState(patient.nombre)
  const [apellido, setApellido] = useState(patient.apellido)
  const [birthDate, setBirthDate] = useState(patient.fecha_nacimiento ?? '')
  const [editingName, setEditingName] = useState(false)
  const [editingDate, setEditingDate] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [message, setMessage] = useState('')
  const pending = useRef<AbortController | null>(null)

  useEffect(() => () => pending.current?.abort(), [])
  if (!session) return null

  const isAdmin = session.user.roles.includes('administrador')
  const isOwn = session.user.id === patient.usuario_id && session.user.roles.includes('paciente')
  const canEdit = isAdmin || isOwn

  async function perform(action: (signal: AbortSignal) => Promise<void>) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setError(null)
    setMessage('')
    setLoading(true)
    try {
      await action(controller.signal)
    } catch (reason) {
      if (!controller.signal.aborted) {
        if (reason instanceof ApiError && reason.status === 401) {
          signOut('La sesión no es válida o venció. Iniciá sesión nuevamente.')
        } else {
          setError(reason)
        }
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false)
      if (pending.current === controller) pending.current = null
    }
  }

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!session) return
    const name = { nombre: nombre.trim(), apellido: apellido.trim() }
    if (!name.nombre || !name.apellido) {
      setError('El nombre y el apellido no pueden estar vacíos.')
      return
    }
    if (name.nombre === patient.nombre && name.apellido === patient.apellido) {
      setError('No hay cambios para guardar.')
      return
    }
    await perform(async (signal) => {
      const user = isAdmin
        ? await usersApi.updateName(session.token, patient.usuario_id, name, signal)
        : await updateMe(session.token, name, signal)
      if (signal.aborted) return
      if (session.user.id === user.id) updateUser(session.token, user)
      setPatient((current) => ({ ...current, nombre: user.nombre, apellido: user.apellido }))
      setNombre(user.nombre)
      setApellido(user.apellido)
      setEditingName(false)
      setMessage('Nombre y apellido actualizados.')
    })
  }

  async function saveBirthDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!session) return
    if ((birthDate || null) === patient.fecha_nacimiento) {
      setError('No hay cambios para guardar.')
      return
    }
    await perform(async (signal) => {
      const updated = await patientsApi.updateBirthDate(session.token, patient.id, birthDate || null, signal)
      if (signal.aborted) return
      setPatient(updated)
      setBirthDate(updated.fecha_nacimiento ?? '')
      setEditingDate(false)
      setMessage('Fecha de nacimiento actualizada.')
    })
  }

  async function removePatient() {
    if (!session) return
    await perform(async (signal) => {
      await patientsApi.remove(session.token, patient.id, signal)
      if (signal.aborted) return
      if (session.user.id === patient.usuario_id) {
        updateUser(session.token, { ...session.user, roles: session.user.roles.filter((role) => role !== 'paciente') })
      }
      setPatient((current) => ({ ...current, activo: false }))
      setConfirming(false)
      setEditingName(false)
      setEditingDate(false)
      setMessage('Perfil de paciente dado de baja. Se conserva el historial.')
    })
  }

  return (
    <>
      {message && <p role="status">{message}</p>}
      <FormError error={error} />
      <dl>
        <dt>Nombre</dt><dd>{patient.nombre}</dd>
        <dt>Apellido</dt><dd>{patient.apellido}</dd>
        <dt>Fecha de nacimiento</dt><dd>{patient.fecha_nacimiento ?? 'No informada'}</dd>
        <dt>Estado</dt><dd>{patient.activo ? 'Activo' : 'Inactivo'}</dd>
        <dt>Identificador de paciente</dt><dd>{patient.id}</dd>
        <dt>Identificador de usuario</dt><dd>{patient.usuario_id}</dd>
        <dt>Creado</dt><dd>{patient.creado_en}</dd>
        <dt>Actualizado</dt><dd>{patient.actualizado_en}</dd>
      </dl>
      {canEdit && (
        <>
          {editingName ? (
            <form className="form" onSubmit={saveName}>
              <h2>Editar nombre y apellido</h2>
              <label htmlFor="patient-name">Nombre</label>
              <input id="patient-name" required maxLength={100} value={nombre} onChange={(event) => setNombre(event.target.value)} />
              <label htmlFor="patient-surname">Apellido</label>
              <input id="patient-surname" required maxLength={100} value={apellido} onChange={(event) => setApellido(event.target.value)} />
              <button className="button" disabled={loading}>Guardar nombre</button>
              <button type="button" disabled={loading} onClick={() => { setNombre(patient.nombre); setApellido(patient.apellido); setEditingName(false); setError(null) }}>Cancelar</button>
            </form>
          ) : <button className="button" disabled={loading} onClick={() => { setEditingName(true); setError(null); setMessage('') }}>Editar nombre</button>}
          {editingDate ? (
            <form className="form" onSubmit={saveBirthDate}>
              <h2>Editar fecha de nacimiento</h2>
              <label htmlFor="patient-birth">Fecha de nacimiento (opcional)</label>
              <input id="patient-birth" type="date" max={new Date().toISOString().slice(0, 10)} value={birthDate} onChange={(event) => setBirthDate(event.target.value)} />
              <button className="button" disabled={loading}>Guardar fecha</button>
              <button type="button" disabled={loading} onClick={() => { setBirthDate(patient.fecha_nacimiento ?? ''); setEditingDate(false); setError(null) }}>Cancelar</button>
            </form>
          ) : <p><button className="button" disabled={loading} onClick={() => { setEditingDate(true); setError(null); setMessage('') }}>Editar fecha de nacimiento</button></p>}
        </>
      )}
      {isAdmin && patient.activo && (
        confirming ? (
          <div>
            <p>¿Dar de baja el perfil de paciente? Se conservará el historial; la cuenta puede quedar inactiva si no tiene otros roles.</p>
            <button className="button" disabled={loading} onClick={removePatient}>Confirmar baja</button>{' '}
            <button className="button button-secondary" type="button" disabled={loading} onClick={() => { setConfirming(false); setError(null) }}>Cancelar</button>
          </div>
        ) : <p><button className="button button-danger" type="button" disabled={loading} onClick={() => { setConfirming(true); setError(null); setMessage('') }}>Dar de baja paciente</button></p>
      )}
    </>
  )
}
