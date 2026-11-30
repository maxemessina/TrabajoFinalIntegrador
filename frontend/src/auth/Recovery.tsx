import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { requestRecovery, resetPassword } from '../api/auth'
import { FormError } from './form-errors'
import { passwordError } from './validation'

export function Recovery() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)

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

  return (
    <section className="content">
      <h1>Recuperar contraseña</h1>
      <p>Ingresá tu correo para solicitar instrucciones. En el prototipo la solicitud es simulada: el mock no envía correos ni entrega un token para restablecer la contraseña.</p>
      {message ? <p role="status">{message}</p> : (
        <form className="form" onSubmit={handleSubmit}>
          <label htmlFor="recuperacion-email">Correo electrónico</label>
          <input id="recuperacion-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
          <FormError error={error} />
          <button className="button" type="submit" disabled={loading}>{loading ? 'Enviando…' : 'Solicitar recuperación'}</button>
        </form>
      )}
      <p><Link to="/restablecer">Ya tengo un token de recuperación</Link></p>
      <Link to="/login">Volver a iniciar sesión</Link>
    </section>
  )
}

export function ResetPassword() {
  const [token, setToken] = useState('')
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
      {message ? <p role="status">{message}</p> : (
        <form className="form" onSubmit={handleSubmit}>
          <label htmlFor="reset-token">Token de recuperación</label>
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
