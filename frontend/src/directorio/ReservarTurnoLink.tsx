import { Link } from 'react-router-dom'
import { useSession } from '../auth/session-context'

export function ReservarTurnoLink({ id, nombre }: { id: string; nombre: string }) {
  const { session } = useSession()
  if (session && !session.user.roles.includes('paciente')) return null

  const params = new URLSearchParams({ profesional: id })
  const destino = session ? '/mis-turnos' : '/login'
  return (
    <Link className="button" to={`${destino}?${params}`} aria-label={`Reservar turno con ${nombre}`}>
      Reservar turno
    </Link>
  )
}
