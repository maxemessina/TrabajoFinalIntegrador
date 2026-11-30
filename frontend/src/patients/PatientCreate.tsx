import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import { patientsApi } from '../api/patients'
import { usersApi } from '../api/users'
import { FormError } from '../auth/form-errors'
import { useSession } from '../auth/session-context'
import { passwordError } from '../auth/validation'

export function PatientCreate() {
  const { session, signOut, updateUser } = useSession()
  const [mode, setMode] = useState<'new' | 'existing'>('new')
  const [nombre, setNombre] = useState('')
  const [apellido, setApellido] = useState('')
  const [email, setEmail] = useState('')
  const [telefono, setTelefono] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [usuarioId, setUsuarioId] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [createdId, setCreatedId] = useState('')
  const [createdName, setCreatedName] = useState('')
  const pending = useRef<AbortController | null>(null)

  useEffect(() => () => pending.current?.abort(), [])
  if (!session?.user.roles.includes('administrador')) {
    return <section className="content"><h1>Alta de paciente</h1><p>No tenés acceso a esta pantalla.</p><Link to="/pacientes">Volver al listado</Link></section>
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!session || pending.current) return
    if (mode === 'new') {
      const invalidPassword = passwordError(password, confirmation)
      if (!nombre.trim() || !apellido.trim() || invalidPassword) {
        setError(invalidPassword ?? 'El nombre y el apellido no pueden estar vacíos.')
        return
      }
    }
    const controller = new AbortController()
    pending.current = controller
    setError(null)
    setLoading(true)
    try {
      if (mode === 'new') {
        const user = await usersApi.createPatient(session.token, {
          nombre, apellido, email, password,
          ...(telefono.trim() ? { telefono } : {}),
          ...(birthDate ? { fecha_nacimiento: birthDate } : {}),
        }, controller.signal)
        if (controller.signal.aborted) return
        setCreatedName(`${user.nombre} ${user.apellido}`)
      } else {
        const patient = await patientsApi.create(session.token, usuarioId.trim().toLowerCase(), birthDate || undefined, controller.signal)
        if (controller.signal.aborted) return
        if (patient.usuario_id === session.user.id && !session.user.roles.includes('paciente')) {
          updateUser(session.token, { ...session.user, roles: [...session.user.roles, 'paciente'] })
        }
        setCreatedId(patient.id)
      }
      setPassword('')
      setConfirmation('')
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

  if (createdId || createdName) {
    return (
      <section className="content">
        <h1>Alta de paciente</h1>
        <p role="status">Perfil de paciente disponible{createdName ? `: ${createdName}` : ''}.</p>
        {createdId ? <p><Link to={`/pacientes/${createdId}`}>Ver detalle del paciente</Link></p> : <p>Buscá el nombre en el listado para consultar el detalle.</p>}
        <Link to="/pacientes">Volver al listado</Link>
      </section>
    )
  }

  return (
    <section className="content">
      <h1>Alta de paciente</h1>
      <p>Usá únicamente datos ficticios. La recuperación simulada requiere un correo @ejemplo.invalid.</p>
      <fieldset disabled={loading}>
        <legend>Tipo de alta</legend>
        <label><input type="radio" name="patient-create-mode" checked={mode === 'new'} onChange={() => { setMode('new'); setError(null) }} /> Cuenta nueva</label>{' '}
        <label><input type="radio" name="patient-create-mode" checked={mode === 'existing'} onChange={() => { setMode('existing'); setError(null) }} /> Usuario existente</label>
      </fieldset>
      {mode === 'existing' && <p>El usuario debe estar activo. Si ya tiene un perfil sin el rol paciente, se reactivará; sin fecha se conserva la existente.</p>}
      <form className="form" onSubmit={handleSubmit}>
        {mode === 'new' ? (
          <>
            <label htmlFor="create-name">Nombre</label>
            <input id="create-name" required maxLength={100} value={nombre} onChange={(event) => setNombre(event.target.value)} />
            <label htmlFor="create-surname">Apellido</label>
            <input id="create-surname" required maxLength={100} value={apellido} onChange={(event) => setApellido(event.target.value)} />
            <label htmlFor="create-email">Correo electrónico</label>
            <input id="create-email" type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
            <label htmlFor="create-phone">Teléfono (opcional)</label>
            <input id="create-phone" type="tel" maxLength={30} value={telefono} onChange={(event) => setTelefono(event.target.value)} />
            <label htmlFor="create-password">Contraseña ficticia</label>
            <input id="create-password" type="password" autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} aria-describedby="create-password-help" />
            <small id="create-password-help">Entre 10 y 128 caracteres.</small>
            <label htmlFor="create-confirmation">Confirmar contraseña</label>
            <input id="create-confirmation" type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
          </>
        ) : (
          <>
            <label htmlFor="create-user-id">Identificador del usuario (UUID)</label>
            <input id="create-user-id" required pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}" value={usuarioId} onChange={(event) => setUsuarioId(event.target.value)} />
          </>
        )}
        <label htmlFor="create-birth">Fecha de nacimiento (opcional)</label>
        <input id="create-birth" type="date" max={new Date().toISOString().slice(0, 10)} value={birthDate} onChange={(event) => setBirthDate(event.target.value)} />
        <FormError error={error} />
        <button className="button" type="submit" disabled={loading}>{loading ? 'Guardando…' : 'Dar de alta'}</button>
      </form>
      <Link to="/pacientes">Volver al listado</Link>
    </section>
  )
}
