import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type ReCAPTCHA from 'react-google-recaptcha'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { useSession } from './session-context'
import { CaptchaField } from './CaptchaField'
import { readRecaptchaSettings } from './recaptcha'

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
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const captchaRef = useRef<ReCAPTCHA>(null)
  const captcha = readRecaptchaSettings()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    if (captcha.enabled && ('error' in captcha || !captchaToken)) {
      setError('Completá la verificación de seguridad para continuar.')
      return
    }
    setError('')
    setLoading(true)
    try {
      const usuario = await signIn(
        email,
        password,
        captcha.enabled ? captchaToken ?? undefined : undefined
      )

      const destino = usuario.roles.includes('administrador')
        ? '/'
        : profesional
          ? `/mis-turnos?${new URLSearchParams({ profesional })}`
          : '/perfil'
          
      navigate(destino, { replace: true })
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : 'No se pudo iniciar sesión. Intentá nuevamente.')
    } finally {
      if (captcha.enabled) {
        captchaRef.current?.reset()
        setCaptchaToken(null)
      }
      setLoading(false)
    }
  }

  if (session) {
    return <section className="content"><h1>Ya tenés una sesión iniciada</h1><p>Podés consultar tu perfil desde el menú.</p></section>
  }

  return (
    <section className="content">
      <h1>Iniciar sesión</h1>
      <p>{import.meta.env.VITE_API_MODE === 'mock'
        ? 'Usá únicamente credenciales ficticias con la API mock del prototipo.'
        : 'Ingresá con tu correo y contraseña.'}</p>
      {notice && <p role="status">{notice}</p>}
      <form className="form" onSubmit={handleSubmit}>
        <label htmlFor="email">Correo electrónico</label>
        <input id="email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="password">Contraseña</label>
        <input id="password" type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} />
        {captcha.enabled && ('error' in captcha
          ? <p className="error" role="alert">{captcha.error}</p>
          : <CaptchaField siteKey={captcha.siteKey} widgetRef={captchaRef} onChange={setCaptchaToken} />)}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button" type="submit" disabled={loading || (captcha.enabled && !captchaToken)}>{loading ? 'Ingresando…' : 'Ingresar'}</button>
      </form>
      <p><Link to={registro}>Crear cuenta</Link></p>
      {import.meta.env.VITE_API_MODE === 'database' && <p><Link to="/verificar-correo">Verificar correo de registro</Link></p>}
      <p><Link to="/recuperar">Olvidé mi contraseña</Link></p>
    </section>
  )
}
