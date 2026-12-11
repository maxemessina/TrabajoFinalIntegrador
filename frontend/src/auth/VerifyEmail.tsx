import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type ReCAPTCHA from 'react-google-recaptcha'
import { Link, useLocation } from 'react-router-dom'
import { resendVerification, verifyEmail } from '../api/auth'
import { isRecord } from '../api/client'
import { CaptchaField } from './CaptchaField'
import { FormError } from './form-errors'
import { readRecaptchaSettings } from './recaptcha'

export function VerifyEmail() {
  const { state } = useLocation()
  const profesional = isRecord(state) && typeof state.profesional === 'string' ? state.profesional : null
  const login = profesional ? `/login?${new URLSearchParams({ profesional })}` : '/login'
  const [email, setEmail] = useState(() =>
    isRecord(state) && typeof state.email === 'string' ? state.email : '')
  const [token, setToken] = useState('')
  const [verified, setVerified] = useState('')
  const [verifyError, setVerifyError] = useState<unknown>(null)
  const [resendMessage, setResendMessage] = useState('')
  const [resendError, setResendError] = useState<unknown>(null)
  const [verifying, setVerifying] = useState(false)
  const [sending, setSending] = useState(false)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const captchaRef = useRef<ReCAPTCHA>(null)
  const captcha = readRecaptchaSettings()

  async function handleVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (verifying) return
    setVerifyError(null)
    setVerifying(true)
    try {
      setVerified(await verifyEmail(token))
      setToken('')
    } catch (reason) {
      setVerifyError(reason)
    } finally {
      setVerifying(false)
    }
  }

  async function handleResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    if (!captcha.enabled || 'error' in captcha || !captchaToken) {
      setResendError('Completá la verificación de seguridad para continuar.')
      return
    }
    setResendError(null)
    setResendMessage('')
    setSending(true)
    try {
      setResendMessage(await resendVerification(email, captchaToken))
    } catch (reason) {
      setResendError(reason)
    } finally {
      captchaRef.current?.reset()
      setCaptchaToken(null)
      setSending(false)
    }
  }

  return (
    <section className="content">
      <h1>Verificar correo</h1>
      {verified ? <p role="status">{verified}</p> : (
        <>
          <p>Ingresá el código que recibiste por correo para activar tu cuenta.</p>
          <form className="form" onSubmit={handleVerify}>
            <label htmlFor="verification-token">Código de verificación</label>
            <input id="verification-token" type="password" autoComplete="off" required value={token} onChange={(event) => setToken(event.target.value)} />
            <FormError error={verifyError} />
            <button className="button" type="submit" disabled={verifying}>{verifying ? 'Verificando…' : 'Verificar correo'}</button>
          </form>
          <h2>Solicitar otro código</h2>
          <p>Solicitar uno nuevo invalida el código anterior, aunque falle el envío.</p>
          <form className="form" onSubmit={handleResend}>
            <label htmlFor="verification-email">Correo electrónico</label>
            <input id="verification-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />
            {!captcha.enabled && <p role="alert">El reenvío requiere reCAPTCHA habilitado.</p>}
            {captcha.enabled && ('error' in captcha
              ? <p role="alert">{captcha.error}</p>
              : <CaptchaField siteKey={captcha.siteKey} widgetRef={captchaRef} onChange={setCaptchaToken} />)}
            <FormError error={resendError} />
            {resendMessage && <p role="status">{resendMessage}</p>}
            <button className="button" type="submit" disabled={sending || !captcha.enabled || !captchaToken}>
              {sending ? 'Solicitando…' : 'Solicitar código'}
            </button>
          </form>
        </>
      )}
      <Link to={login}>Ir a iniciar sesión</Link>
    </section>
  )
}
