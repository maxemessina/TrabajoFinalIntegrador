import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type ReCAPTCHA from 'react-google-recaptcha'
import { Link, useSearchParams } from 'react-router-dom'
import { register } from '../api/auth'
import { FormError } from './form-errors'
import { passwordError } from './validation'
import { CaptchaField } from './CaptchaField'
import { readRecaptchaSettings } from './recaptcha'

export function Register() {
  const [params] = useSearchParams()
  const profesional = params.get('profesional')
  const login = profesional ? `/login?${new URLSearchParams({ profesional })}` : '/login'
  const [nombre, setNombre] = useState('')
  const [apellido, setApellido] = useState('')
  const [email, setEmail] = useState('')
  const [telefono, setTelefono] = useState('')
  const [fechaNacimiento, setFechaNacimiento] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [success, setSuccess] = useState(false)
  const [verification, setVerification] = useState<{ correo_aceptado: boolean } | null>(null)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const captchaRef = useRef<ReCAPTCHA>(null)
  const captcha = readRecaptchaSettings()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    const invalidPassword = passwordError(password, confirmation)
    if (!nombre.trim() || !apellido.trim() || invalidPassword) {
      setError(invalidPassword ?? 'El nombre y el apellido no pueden estar vacíos.')
      return
    }
    if (captcha.enabled && ('error' in captcha || !captchaToken)) {
      setError('Completá la verificación de seguridad para continuar.')
      return
    }
    setError(null)
    setLoading(true)
    try {
      const result = await register({
        nombre, apellido, email, password,
        ...(telefono.trim() ? { telefono } : {}),
        ...(fechaNacimiento ? { fecha_nacimiento: fechaNacimiento } : {}),
        ...(captcha.enabled && captchaToken ? { captcha_token: captchaToken } : {}),
      })
      setVerification(result.verificacion ?? null)
      setPassword('')
      setConfirmation('')
      setSuccess(true)
    } catch (reason) {
      setError(reason)
    } finally {
      if (captcha.enabled) {
        captchaRef.current?.reset()
        setCaptchaToken(null)
      }
      setLoading(false)
    }
  }

  if (success) {
    if (verification) {
      return (
        <section className="content">
          <h1>Verificá tu correo</h1>
          <p role="status">{verification.correo_aceptado
            ? 'Se solicitó el envío de un código. Revisá tu correo para activar la cuenta.'
            : 'No se pudo enviar el código. Podés solicitar uno nuevo para activar la cuenta.'}</p>
          <Link to="/verificar-correo" state={{ email, profesional }}>Ingresar código o solicitar otro</Link>
        </section>
      )
    }
    return <section className="content"><h1>Registro completado</h1><p role="status">Tu cuenta fue creada. Iniciá sesión para continuar.</p><Link to={login}>Ir a iniciar sesión</Link></section>
  }

  return (
    <section className="content">
      <h1>Crear cuenta</h1>
      <p>{import.meta.env.VITE_API_MODE === 'mock'
        ? 'Registrate como paciente con datos ficticios para el prototipo.'
        : 'Registrate como paciente.'}</p>
      <form className="form" onSubmit={handleSubmit}>
        <label htmlFor="nombre">Nombre</label>
        <input id="nombre" autoComplete="given-name" required maxLength={100} value={nombre} onChange={(event) => setNombre(event.target.value)} />
        <label htmlFor="apellido">Apellido</label>
        <input id="apellido" autoComplete="family-name" required maxLength={100} value={apellido} onChange={(event) => setApellido(event.target.value)} />
        <label htmlFor="registro-email">Correo electrónico</label>
        <input id="registro-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="telefono">Teléfono (opcional)</label>
        <input id="telefono" type="tel" autoComplete="tel" maxLength={30} value={telefono} onChange={(event) => setTelefono(event.target.value)} />
        <label htmlFor="fecha-nacimiento">Fecha de nacimiento (opcional)</label>
        <input id="fecha-nacimiento" type="date" autoComplete="bday" value={fechaNacimiento} onChange={(event) => setFechaNacimiento(event.target.value)} />
        <label htmlFor="registro-password">Contraseña</label>
        <input id="registro-password" type="password" autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} aria-describedby="password-help" />
        <small id="password-help">Entre 10 y 128 caracteres.</small>
        <label htmlFor="registro-confirmacion">Confirmar contraseña</label>
        <input id="registro-confirmacion" type="password" autoComplete="new-password" required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
        {captcha.enabled && ('error' in captcha
          ? <p className="error" role="alert">{captcha.error}</p>
          : <CaptchaField siteKey={captcha.siteKey} widgetRef={captchaRef} onChange={setCaptchaToken} />)}
        <FormError error={error} />
        <button className="button" type="submit" disabled={loading || (captcha.enabled && !captchaToken)}>{loading ? 'Registrando…' : 'Crear cuenta'}</button>
      </form>
      <Link to={login}>Ya tengo una cuenta</Link>
    </section>
  )
}
