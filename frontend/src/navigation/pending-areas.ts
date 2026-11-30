import type { Role } from '../api/auth'

type PendingArea = {
  title: string
  description: string
  roles?: readonly Role[]
}

const pendingAreas: readonly PendingArea[] = [
  { title: 'Directorio de profesionales', description: 'Búsqueda y consulta pública de profesionales.' },
  { title: 'Administración y reportes', description: 'Administración del portal y métricas.', roles: ['administrador'] },
]

export function getPendingAreas(roles: readonly Role[]): readonly PendingArea[] {
  return pendingAreas.filter((area) => !area.roles || area.roles.some((role) => roles.includes(role)))
}
