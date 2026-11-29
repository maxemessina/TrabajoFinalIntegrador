import { useEffect, useState } from 'react'
import { getMe } from '../api/auth'
import type { User } from '../api/auth'
import { ApiError } from '../api/client'
import { useSession } from './session-context'

type ProfileState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; user: User }

export function Profile() {
  const { session, signOut } = useSession()
  const [state, setState] = useState<ProfileState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const token = session?.token

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    getMe(token, controller.signal).then(
      (user) => setState({ status: 'ready', user }),
      (error: unknown) => {
        if (controller.signal.aborted) return
        if (error instanceof ApiError && error.status === 401) {
          signOut('La sesión no es válida o venció. Iniciá sesión nuevamente.')
          return
        }
        setState({ status: 'error', message: error instanceof ApiError ? error.message : 'No se pudo cargar el perfil.' })
      },
    )
    return () => controller.abort()
  }, [token, attempt, signOut])

  if (state.status === 'loading') return <p role="status">Cargando perfil…</p>
  if (state.status === 'error') {
    return <section className="content"><h1>Mi perfil</h1><p className="error" role="alert">{state.message}</p><button className="button" onClick={() => { setState({ status: 'loading' }); setAttempt((value) => value + 1) }}>Reintentar</button></section>
  }
  const { user } = state
  return (
    <section className="content">
      <h1>Mi perfil</h1>
      <dl>
        <dt>Nombre</dt><dd>{user.nombre} {user.apellido}</dd>
        <dt>Correo electrónico</dt><dd>{user.email}</dd>
        <dt>Teléfono</dt><dd>{user.telefono ?? 'No informado'}</dd>
        <dt>Roles</dt><dd>{user.roles.length ? user.roles.join(', ') : 'Sin roles'}</dd>
      </dl>
      <p>La edición del perfil está pendiente.</p>
    </section>
  )
}
