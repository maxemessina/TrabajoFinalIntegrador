type RecaptchaEnv = {
  VITE_API_MODE?: string
  VITE_RECAPTCHA_ENABLED?: string
  VITE_RECAPTCHA_SITE_KEY?: string
}

export type RecaptchaSettings =
  | { enabled: false }
  | { enabled: true; siteKey: string }
  | { enabled: true; error: string }

export function readRecaptchaSettings(env: RecaptchaEnv = import.meta.env): RecaptchaSettings {
  if (env.VITE_RECAPTCHA_ENABLED === undefined || env.VITE_RECAPTCHA_ENABLED === 'false') return { enabled: false }
  if (env.VITE_RECAPTCHA_ENABLED !== 'true' || env.VITE_API_MODE !== 'database') {
    return { enabled: true, error: 'La configuración de reCAPTCHA no es válida para este entorno.' }
  }
  const siteKey = env.VITE_RECAPTCHA_SITE_KEY
  if (!siteKey || siteKey !== siteKey.trim()) {
    return { enabled: true, error: 'Falta configurar la clave pública de reCAPTCHA.' }
  }
  return { enabled: true, siteKey }
}
