import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { getMe, updateMe } from '../api/auth'
import type { User } from '../api/auth'
import { ApiError } from '../api/client'
import { patientsApi } from '../api/patients'
import { canViewPatientList } from '../navigation/patient-access'
import { useSession } from './session-context'
import { FormError } from './form-errors'
import { profileChanges } from './validation'

type ProfileState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; user: User }

export function Profile() {
  const { session, signOut, updateUser } = useSession()
  const [state, setState] = useState<ProfileState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  const token = session?.token

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    getMe(token, controller.signal).then(
      (user) => {
        if (controller.signal.aborted) return
        setState({ status: 'ready', user })
        updateUser(token, user)
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 401) {
          signOut('La sesión no es válida o venció. Iniciá sesión nuevamente.')
          return
        }
        setState({ status: 'error', message: error instanceof ApiError ? error.message : 'No se pudo cargar el perfil.' })
      },
    )
    return () => controller.abort()
  }, [token, attempt, signOut, updateUser])

  if (state.status === 'loading') return <p role="status">Cargando perfil…</p>
  if (state.status === 'error') {
    return <section className="content"><h1>Mi perfil</h1><p className="error" role="alert">{state.message}</p><button className="button" onClick={() => { setState({ status: 'loading' }); setAttempt((value) => value + 1) }}>Reintentar</button></section>
  }
  const { user } = state
  return (
    <section className="content">
      <h1>Mi perfil</h1>
      {saved && <p role="status">Perfil actualizado.</p>}
      <dl>
        <dt>Nombre</dt><dd>{user.nombre} {user.apellido}</dd>
        <dt>Correo electrónico</dt><dd>{user.email}</dd>
        <dt>Teléfono</dt><dd>{user.telefono ?? 'No informado'}</dd>
        <dt>Roles</dt><dd>{user.roles.length ? user.roles.join(', ') : 'Sin roles'}</dd>
      </dl>
      {editing && token ? (
        <ProfileEditor
          user={user}
          token={token}
          onCancel={() => setEditing(false)}
          onSaved={(updated) => {
            updateUser(token, updated)
            setState({ status: 'ready', user: updated })
            setEditing(false)
            setSaved(true)
          }}
          onUnauthenticated={() => signOut('La sesión no es válida o venció. Iniciá sesión nuevamente.')}
        />
      ) : <button className="button" onClick={() => { setSaved(false); setEditing(true) }}>Editar perfil</button>}
      {token && user.roles.includes('paciente') && !canViewPatientList(user.roles) && (
        <PatientProfileAccess token={token} userId={user.id} onUnauthenticated={() => signOut('La sesión no es válida o venció. Iniciá sesión nuevamente.')} />
      )}
    </section>
  )
}

function PatientProfileAccess({ token, userId, onUnauthenticated }: {
  token: string
  userId: string
  onUnauthenticated: () => void
}) {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const pending = useRef<AbortController | null>(null)

  useEffect(() => () => pending.current?.abort(), [token])

  async function openPatientProfile() {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    setError(null)
    try {
      const result = await patientsApi.list(token, {
        q: '', activo: '', sortBy: 'apellido', order: 'asc', page: 1, limit: 10,
      }, controller.signal)
      if (controller.signal.aborted) return
      const own = result.data.find(patient => patient.usuario_id === userId)
      if (!own) {
        setError('No se encontró tu perfil de paciente.')
        return
      }
      navigate(`/pacientes/${own.id}`)
    } catch (reason) {
      if (!controller.signal.aborted) {
        if (reason instanceof ApiError && reason.status === 401) onUnauthenticated()
        else setError(reason)
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false)
      if (pending.current === controller) pending.current = null
    }
  }

  return (
    <div>
      <FormError error={error} />
      <p><button className="button" type="button" disabled={loading} onClick={() => void openPatientProfile()}>
        {loading ? 'Cargando…' : 'Mis datos de paciente'}
      </button></p>
    </div>
  )
}

function ProfileEditor({ user, token, onCancel, onSaved, onUnauthenticated }: {
  user: User
  token: string
  onCancel: () => void
  onSaved: (user: User) => void
  onUnauthenticated: () => void
}) {
  const [nombre, setNombre] = useState(user.nombre)
  const [apellido, setApellido] = useState(user.apellido)
  const [telefono, setTelefono] = useState(user.telefono ?? '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const pendingRequest = useRef<AbortController | null>(null)

  useEffect(() => () => pendingRequest.current?.abort(), [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!nombre.trim() || !apellido.trim()) {
      setError('El nombre y el apellido no pueden estar vacíos.')
      return
    }
    const changes = profileChanges(user, { nombre, apellido, telefono })
    if (Object.keys(changes).length === 0) {
      setError('No hay cambios para guardar.')
      return
    }
    setError(null)
    setLoading(true)
    const controller = new AbortController()
    pendingRequest.current = controller
    try {
      const updated = await updateMe(token, changes, controller.signal)
      if (!controller.signal.aborted) onSaved(updated)
    } catch (reason) {
      if (controller.signal.aborted) return
      if (reason instanceof ApiError && reason.status === 401) {
        onUnauthenticated()
      } else {
        setError(reason)
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false)
      if (pendingRequest.current === controller) pendingRequest.current = null
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <h2>Editar perfil</h2>
      <label htmlFor="perfil-nombre">Nombre</label>
      <input id="perfil-nombre" autoComplete="given-name" required maxLength={100} value={nombre} onChange={(event) => setNombre(event.target.value)} />
      <label htmlFor="perfil-apellido">Apellido</label>
      <input id="perfil-apellido" autoComplete="family-name" required maxLength={100} value={apellido} onChange={(event) => setApellido(event.target.value)} />
      <label htmlFor="perfil-telefono">Teléfono (opcional)</label>
      <input id="perfil-telefono" type="tel" autoComplete="tel" maxLength={30} value={telefono} onChange={(event) => setTelefono(event.target.value)} />
      <FormError error={error} />
      <button className="button" type="submit" disabled={loading}>{loading ? 'Guardando…' : 'Guardar cambios'}</button>
      <button type="button" onClick={onCancel} disabled={loading}>Cancelar</button>
    </form>
  )
}
