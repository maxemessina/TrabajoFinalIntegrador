import { createContext, useContext } from 'react'
import type { User } from '../api/auth'

export type Session = { token: string; user: User; expiresAt: number }
export type SessionContextValue = {
  session: Session | null
  notice: string
  signIn: (email: string, password: string, captchaToken?: string) => Promise<void>
  signOut: (reason?: string) => void
  updateUser: (token: string, user: User) => void
}

export const SessionContext = createContext<SessionContextValue | null>(null)

export function useSession() {
  const context = useContext(SessionContext)
  if (!context) throw new Error('useSession debe usarse dentro de SessionProvider')
  return context
}
