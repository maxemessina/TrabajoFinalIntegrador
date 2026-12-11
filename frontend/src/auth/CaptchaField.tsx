import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import ReCAPTCHA from 'react-google-recaptcha'

type Props = {
  siteKey: string
  widgetRef: RefObject<ReCAPTCHA | null>
  onChange: (token: string | null) => void
}

export function CaptchaField({ siteKey, widgetRef, onChange }: Props) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setStatus((current) => current === 'loading' ? 'error' : current)
    }, 10000)
    return () => window.clearTimeout(timer)
  }, [])

  function failed() {
    onChange(null)
    setStatus('error')
  }

  return (
    <div>
      <p>Completá la verificación de seguridad para continuar.</p>
      <ReCAPTCHA
        ref={widgetRef}
        sitekey={siteKey}
        onChange={onChange}
        onExpired={() => onChange(null)}
        onErrored={failed}
        asyncScriptOnLoad={() => setStatus(widgetRef.current?.getWidgetId() != null ? 'ready' : 'error')}
      />
      {status === 'loading' && <p role="status">Cargando verificación de seguridad…</p>}
      {status === 'error' && <p role="alert">No se pudo cargar la verificación. Revisá tu conexión y recargá la página.</p>}
    </div>
  )
}
