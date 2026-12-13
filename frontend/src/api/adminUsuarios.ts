
import { api, isRecord } from './client.ts'
import type { User, Role } from './auth'
import type { Listado } from './profesionales'

export type AltaUsuario = {
    nombre: string
    apellido: string
    email: string
    password: string
    telefono?: string
    fecha_nacimiento?: string
    roles: Role[]
}

export type DatosUsuario = {
    nombre?: string
    apellido?: string
    telefono?: string | null
    estado?: 'activo' | 'inactivo'
}

export type FiltrosUsuarios = {
    q?: string
    estado?: 'activo' | 'inactivo'
    rol?: Role
    page?: number
    limit?: number
    sortBy?: 'nombre' | 'apellido' | 'email' | 'creado_en' | 'id'
    order?: 'asc' | 'desc'
}

function esUsuario(value: unknown): value is User {
    return isRecord(value) &&
        typeof value.id === 'string' &&
        typeof value.nombre === 'string' &&
        typeof value.apellido === 'string' &&
        typeof value.email === 'string' &&
        (typeof value.telefono === 'string' || value.telefono === null) &&
        (value.estado === 'activo' || value.estado === 'inactivo') &&
        Array.isArray(value.roles) &&
        value.roles.every(rol =>
            rol === 'paciente' ||
            rol === 'profesional' ||
            rol === 'administrador'
        ) &&
        typeof value.creado_en === 'string' &&
        typeof value.actualizado_en === 'string'
}

function esDetalle(value: unknown): value is { data: User } {
    return isRecord(value) && esUsuario(value.data)
}

function esListado(value: unknown): value is Listado<User> {
    return isRecord(value) &&
        Array.isArray(value.data) &&
        value.data.every(esUsuario) &&
        isRecord(value.meta) &&
        typeof value.meta.page === 'number' &&
        typeof value.meta.limit === 'number' &&
        typeof value.meta.total === 'number' &&
        typeof value.meta.totalPages === 'number'
}

export function listarUsuarios(
    filtros: FiltrosUsuarios,
    token: string,
    signal?: AbortSignal
) {
    const params = new URLSearchParams()

    for (const [clave, valor] of Object.entries(filtros)) {
        if (valor !== undefined && valor !== '') {
            params.set(clave, String(valor))
        }
    }

    return api.request(
        `/usuarios?${params}`,
        esListado,
        { token, signal }
    )
}

export function obtenerUsuario(id: string, token: string) {
    return api.request(
        `/usuarios/${encodeURIComponent(id)}`,
        esDetalle,
        { token }
    )
}

export function crearUsuario(datos: AltaUsuario, token: string) {
    return api.request(
        '/usuarios',
        esDetalle,
        { method: 'POST', body: datos, token }
    )
}

export function editarUsuario(
    id: string,
    datos: DatosUsuario,
    token: string
) {
    return api.request(
        `/usuarios/${encodeURIComponent(id)}`,
        esDetalle,
        { method: 'PATCH', body: datos, token }
    )
}

export function modificarRoles(
    id: string,
    roles: Role[],
    token: string
) {
    return api.request(
        `/usuarios/${encodeURIComponent(id)}/roles`,
        esDetalle,
        { method: 'PUT', body: { roles }, token }
    )
}

export async function eliminarUsuario(id: string, token: string) {
    await api.request(
        `/usuarios/${encodeURIComponent(id)}`,
        (value: unknown): value is null => value === null,
        { method: 'DELETE', token }
    )
}

export function reactivarUsuario(id: string, token: string) {
    return editarUsuario(id, { estado: 'activo' }, token)
}
