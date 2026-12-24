
import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { login, getMe } from '../api/auth'
import type { User } from '../api/auth'
import { SessionContext } from './session-context'
import type { Session } from './session-context'

const SESSION_STORAGE_KEY = 'portal-salud-session'

function recuperarSesion(): Session | null {
  try {
    const guardada = sessionStorage.getItem(SESSION_STORAGE_KEY)

    if (!guardada) return null

    const session = JSON.parse(guardada) as Partial<Session>

    if (
      typeof session.token !== 'string' ||
      typeof session.expiresAt !== 'number' ||
      !Number.isFinite(session.expiresAt) ||
      typeof session.user !== 'object' ||
      session.user === null ||
      session.expiresAt <= Date.now()
    ) {
      sessionStorage.removeItem(SESSION_STORAGE_KEY)
      return null
    }

    return session as Session
  } catch {
    sessionStorage.removeItem(SESSION_STORAGE_KEY)
    return null
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(recuperarSesion)
  const [notice, setNotice] = useState('')

  // Comprueba que la sesión recuperada siga siendo válida.
  useEffect(() => {
    if (!session) return

    const token = session.token
    let cancelado = false

    async function validarSesion() {
      try {
        const user = await getMe(token)

        if (cancelado) return

        setSession((actual) =>
          actual?.token === token
            ? { ...actual, user }
            : actual
        )
      } catch {
        if (cancelado) return

        setSession((actual) => {
          if (actual?.token !== token) return actual

          sessionStorage.removeItem(SESSION_STORAGE_KEY)
          setNotice('La sesión ya no es válida. Iniciá sesión nuevamente.')
          return null
        })
      }
    }

    void validarSesion()

    return () => {
      cancelado = true
    }
  }, [session])

  // Controla el vencimiento del token.
  useEffect(() => {
    if (!session) return

    const expiresAt = session.expiresAt
    let timeout: number

    function scheduleExpiration() {
      const remaining = expiresAt - Date.now()

      if (remaining <= 0) {
        sessionStorage.removeItem(SESSION_STORAGE_KEY)
        setSession(null)
        setNotice('La sesión venció. Iniciá sesión nuevamente.')
      } else {
        timeout = window.setTimeout(
          scheduleExpiration,
          Math.min(remaining, 2_147_483_647)
        )
      }
    }

    scheduleExpiration()

    return () => window.clearTimeout(timeout)
  }, [session])

  // Mantiene sincronizada la sesión con sessionStorage.
  useEffect(() => {
    if (session) {
      sessionStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify(session)
      )
    } else {
      sessionStorage.removeItem(SESSION_STORAGE_KEY)
    }
  }, [session])

  async function signIn(
    email: string,
    password: string,
    captchaToken?: string
  ) {
    setNotice('')

    const result = await login(email, password, captchaToken)

    setSession({
      token: result.access_token,
      user: result.usuario,
      expiresAt: Date.now() + result.expires_in * 1000,
    })

    return result.usuario
  }

  const signOut = useCallback((reason = '') => {
    sessionStorage.removeItem(SESSION_STORAGE_KEY)
    setSession(null)
    setNotice(reason)
  }, [])

  const updateUser = useCallback((token: string, user: User) => {
    setSession((current) =>
      current && current.token === token
        ? { ...current, user }
        : current
    )
  }, [])

  return (
    <SessionContext.Provider
      value={{ session, notice, signIn, signOut, updateUser }}
    >
      {children}
    </SessionContext.Provider>
  )
}
