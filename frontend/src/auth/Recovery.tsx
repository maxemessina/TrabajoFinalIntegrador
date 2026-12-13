import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { getMockRecoveryEmail, requestRecovery, resetPassword } from '../api/auth'
import { isRecord } from '../api/client'
import { FormError } from './form-errors'
import { passwordError } from './validation'

const isMockMode = import.meta.env.VITE_API_MODE === 'mock'

export function Recovery() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [mockToken, setMockToken] = useState('')
  const [mailboxLoading, setMailboxLoading] = useState(false)
  const [mailboxError, setMailboxError] = useState<unknown>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setLoading(true)
    try {
      setMessage(await requestRecovery(email))
    } catch (reason) {
      setError(reason)
    } finally {
      setLoading(false)
    }
  }

  async function handleOpenMockMailbox() {
    setMailboxError(null)
    setMailboxLoading(true)
    try {
      const delivery = await getMockRecoveryEmail(email)
      setMockToken(delivery.token)
    } catch (reason) {
      setMailboxError(reason)
    } finally {
      setMailboxLoading(false)
    }
  }

  return (
    <section className="content">
      <h1>Recuperar contraseña</h1>
      <p>Ingresá tu correo para solicitar instrucciones. La respuesta no confirma si la cuenta existe.</p>
      {message ? <p role="status">{message}</p> : (
        <form className="form" onSubmit={handleSubmit}>
          <label htmlFor="recuperacion-email">Correo electrónico</label>
          <input id="recuperacion-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
          <FormError error={error} />
          <button className="button" type="submit" disabled={loading}>{loading ? 'Enviando…' : 'Solicitar recuperación'}</button>
        </form>
      )}
      {message && isMockMode && (
        <div>
          <p>En el prototipo, las instrucciones ficticias están disponibles para cuentas @ejemplo.invalid.</p>
          <button className="button" type="button" onClick={handleOpenMockMailbox} disabled={mailboxLoading}>
            {mailboxLoading ? 'Consultando…' : 'Consultar buzón simulado'}
          </button>
          <FormError error={mailboxError} />
          {mockToken && (
            <p><Link to="/restablecer" state={{ recoveryToken: mockToken }}>Abrir instrucciones de restablecimiento</Link></p>
          )}
        </div>
      )}
      <p><Link to="/restablecer">Ya tengo un código de recuperación</Link></p>
      <Link to="/login">Volver a iniciar sesión</Link>
    </section>
  )
}

export function ResetPassword() {
  const location = useLocation()
  const [token, setToken] = useState(() => {
    const state = location.state
    return isRecord(state) && typeof state.recoveryToken === 'string' &&
      /^[A-Za-z0-9_-]{43}$/.test(state.recoveryToken) ? state.recoveryToken : ''
  })
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const invalidPassword = passwordError(password, confirmation)
    if (invalidPassword) {
      setError(invalidPassword)
      return
    }
    setError(null)
    setLoading(true)
    try {
      const result = await resetPassword(token, password)
      setToken('')
      setPassword('')
      setConfirmation('')
      setMessage(result)
    } catch (reason) {
      setError(reason)
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="content">
      <h1>Restablecer contraseña</h1>
      <p>Ingresá el código recibido y elegí una nueva contraseña.</p>
      {message ? <p role="status">{message}</p> : (
        <form className="form" onSubmit={handleSubmit}>
          <label htmlFor="reset-token">Código de recuperación</label>
          <input id="reset-token" type="password" autoComplete="off" required value={token} onChange={(event) => setToken(event.target.value)} />
          <label htmlFor="reset-password">Nueva contraseña</label>
          <input id="reset-password" type="password" autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} aria-describedby="reset-password-help" />
          <small id="reset-password-help">Entre 10 y 128 caracteres.</small>
          <label htmlFor="reset-confirmacion">Confirmar contraseña</label>
          <input id="reset-confirmacion" type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
          <FormError error={error} />
          <button className="button" type="submit" disabled={loading}>{loading ? 'Restableciendo…' : 'Restablecer contraseña'}</button>
        </form>
      )}
      <Link to="/login">Volver a iniciar sesión</Link>
    </section>
  )
}
