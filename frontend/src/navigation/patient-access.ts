import type { Role } from '../api/auth.ts'

export const patientListRoles: Role[] = ['profesional', 'administrador']

export function canViewPatientList(roles: Role[]): boolean {
    return roles.some(role => patientListRoles.includes(role))
}
