import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { login } from '../api/auth'
import type { User } from '../api/auth'
import { SessionContext } from './session-context'
import type { Session } from './session-context'

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!session) return
    const expiresAt = session.expiresAt
    let timeout: number
    function scheduleExpiration() {
      const remaining = expiresAt - Date.now()
      if (remaining <= 0) {
        setSession(null)
        setNotice('La sesión venció. Iniciá sesión nuevamente.')
      } else {
        timeout = window.setTimeout(scheduleExpiration, Math.min(remaining, 2_147_483_647))
      }
    }
    scheduleExpiration()
    return () => window.clearTimeout(timeout)
  }, [session])

  async function signIn(email: string, password: string, captchaToken?: string) {
    setNotice('')
    const result = await login(email, password, captchaToken)
    setSession({
      token: result.access_token,
      user: result.usuario,
      expiresAt: Date.now() + result.expires_in * 1000,
    })
  }

  const signOut = useCallback((reason = '') => {
    setSession(null)
    setNotice(reason)
  }, [])

  const updateUser = useCallback((token: string, user: User) => {
    setSession((current) => current && current.token === token ? { ...current, user } : current)
  }, [])

  return <SessionContext.Provider value={{ session, notice, signIn, signOut, updateUser }}>{children}</SessionContext.Provider>
}
