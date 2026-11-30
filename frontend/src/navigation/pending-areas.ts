
import type { Role } from '../api/auth'

type PendingArea = {
    title: string
    description: string
    roles?: readonly Role[]
}

const pendingAreas: readonly PendingArea[] = [
    {
        title: 'Mis turnos',
        description: 'Consulta y gestión de los turnos propios.',
        roles: ['paciente', 'profesional']
    },
    {
        title: 'Mi perfil de paciente',
        description: 'Datos específicos del perfil de paciente.',
        roles: ['paciente']
    },
    {
        title: 'Pacientes',
        description: 'Pacientes vinculados o administración de perfiles, según corresponda.',
        roles: ['profesional', 'administrador']
    },
    {
        title: 'Agenda e historial',
        description: 'Agenda propia y fichas del profesional.',
        roles: ['profesional']
    },
    {
        title: 'Administración y reportes',
        description: 'Gestión de usuarios y métricas del portal.',
        roles: ['administrador']
    }
]

export function getPendingAreas(roles: readonly Role[]): readonly PendingArea[] {
    return pendingAreas.filter(area =>
        !area.roles || area.roles.some(role => roles.includes(role))
    )
}
