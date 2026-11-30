import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { useSession } from './session-context'

export function Login() {
  const { session, notice, signIn } = useSession()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const profesional = params.get('profesional')
  const registro = profesional ? `/registro?${new URLSearchParams({ profesional })}` : '/registro'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      await signIn(email, password)
      const destino = profesional
        ? `/mis-turnos?${new URLSearchParams({ profesional })}`
        : '/perfil'
      navigate(destino, { replace: true })
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'No se pudo iniciar sesión. Intentá nuevamente.')
    } finally {
      setLoading(false)
    }
  }

  if (session) {
    return <section className="content"><h1>Ya tenés una sesión iniciada</h1><p>Podés consultar tu perfil desde el menú.</p></section>
  }

  return (
    <section className="content">
      <h1>Iniciar sesión</h1>
      <p>Usá únicamente credenciales ficticias con la API mock del prototipo.</p>
      {notice && <p role="status">{notice}</p>}
      <form className="form" onSubmit={handleSubmit}>
        <label htmlFor="email">Correo electrónico</label>
        <input id="email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="password">Contraseña</label>
        <input id="password" type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button" type="submit" disabled={loading}>{loading ? 'Ingresando…' : 'Ingresar'}</button>
      </form>
      <p><Link to={registro}>Crear cuenta</Link></p>
      <p><Link to="/recuperar">Olvidé mi contraseña</Link></p>
    </section>
  )
}
