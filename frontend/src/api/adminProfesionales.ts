
import { api, isRecord } from './client'
import type { Profesional, Trabajo, Listado, FiltrosProfesionales } from './profesionales'

export type TrabajoAdmin = Trabajo & {
    visible: boolean
}

export type ProfesionalAdmin = Omit<Profesional, 'trabajos'> & {
    usuario_id: string
    visible: boolean
    trabajos: TrabajoAdmin[]
}

export type DatosProfesional = {
    zona_id: string
    matricula: string
    descripcion: string | null
    direccion_atencion: string
    foto_url: string | null
    contacto_publico: string | null
    zona_horaria: string
    duracion_consulta_min: number
    especialidad_ids: string[]
    visible: boolean
}

export type AltaProfesional = DatosProfesional & {
    usuario_id: string
}

export type DatosTrabajo = {
    titulo: string
    descripcion: string | null
    imagen_url: string | null
    visible: boolean
}

export type FiltrosAdmin = FiltrosProfesionales & {
    visible?: string
}

export type UsuarioDisponible = {
    id: string
    nombre: string
    apellido: string
    email: string
    estado: string
}

function textoOpcional(value: unknown): boolean {
    return value === null || typeof value === 'string'
}

function esTrabajo(value: unknown): value is TrabajoAdmin {
    return isRecord(value) &&
        typeof value.id === 'string' &&
        typeof value.titulo === 'string' &&
        textoOpcional(value.descripcion) &&
        textoOpcional(value.imagen_url) &&
        typeof value.visible === 'boolean'
}

function esProfesional(value: unknown): value is ProfesionalAdmin {
    return isRecord(value) &&
        typeof value.id === 'string' &&
        typeof value.usuario_id === 'string' &&
        typeof value.nombre === 'string' &&
        typeof value.apellido === 'string' &&
        typeof value.zona_id === 'string' &&
        typeof value.matricula === 'string' &&
        typeof value.direccion_atencion === 'string' &&
        typeof value.zona_horaria === 'string' &&
        typeof value.duracion_consulta_min === 'number' &&
        typeof value.visible === 'boolean' &&
        textoOpcional(value.descripcion) &&
        textoOpcional(value.foto_url) &&
        textoOpcional(value.contacto_publico) &&
        Array.isArray(value.especialidad_ids) &&
        value.especialidad_ids.every(id => typeof id === 'string') &&
        Array.isArray(value.trabajos) &&
        value.trabajos.every(esTrabajo)
}

function esUsuario(value: unknown): value is UsuarioDisponible {
    return isRecord(value) &&
        typeof value.id === 'string' &&
        typeof value.nombre === 'string' &&
        typeof value.apellido === 'string' &&
        typeof value.email === 'string' &&
        typeof value.estado === 'string'
}

function esDetalle(value: unknown): value is { data: ProfesionalAdmin } {
    return isRecord(value) && esProfesional(value.data)
}

function esDetalleTrabajo(value: unknown): value is { data: TrabajoAdmin } {
    return isRecord(value) && esTrabajo(value.data)
}

function esListado<T>(
    value: unknown,
    validar: (item: unknown) => item is T
): value is Listado<T> {
    return isRecord(value) &&
        Array.isArray(value.data) &&
        value.data.every(validar) &&
        isRecord(value.meta) &&
        typeof value.meta.page === 'number' &&
        typeof value.meta.limit === 'number' &&
        typeof value.meta.total === 'number' &&
        typeof value.meta.totalPages === 'number'
}

export function listarProfesionalesAdmin(
    filtros: FiltrosAdmin,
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
        `/admin/profesionales?${params}`,
        (value): value is Listado<ProfesionalAdmin> =>
            esListado(value, esProfesional),
        { token, signal }
    )
}

export function obtenerProfesionalAdmin(
    id: string,
    token: string
) {
    return api.request(
        `/admin/profesionales/${encodeURIComponent(id)}`,
        esDetalle,
        { token }
    )
}

export function crearProfesional(
    datos: AltaProfesional,
    token: string
) {
    return api.request(
        '/admin/profesionales',
        esDetalle,
        { method: 'POST', body: datos, token }
    )
}

export function editarProfesional(
    id: string,
    datos: DatosProfesional,
    token: string
) {
    return api.request(
        `/admin/profesionales/${encodeURIComponent(id)}`,
        esDetalle,
        { method: 'PATCH', body: datos, token }
    )
}

export function eliminarProfesional(
    id: string,
    token: string
) {
    return api.request(
        `/admin/profesionales/${encodeURIComponent(id)}`,
        esDetalle,
        { method: 'DELETE', token }
    )
}

export async function obtenerUsuariosDisponibles(
    token: string,
    signal?: AbortSignal
) {
    const usuarios: UsuarioDisponible[] = []
    let pagina = 1
    let totalPaginas: number

    do {
        const resultado = await api.request(
            `/usuarios?estado=activo&page=${pagina}&limit=10`,
            (value): value is Listado<UsuarioDisponible> =>
                esListado(value, esUsuario),
            { token, signal }
        )

        if (!resultado) {
            throw new Error('No se pudieron cargar los usuarios.')
        }

        usuarios.push(...resultado.data)
        totalPaginas = resultado.meta.totalPages
        pagina++
    } while (pagina <= totalPaginas)

    return usuarios
}

export function crearTrabajo(
    profesionalId: string,
    datos: DatosTrabajo,
    token: string
) {
    return api.request(
        `/admin/profesionales/${encodeURIComponent(profesionalId)}/trabajos`,
        esDetalleTrabajo,
        { method: 'POST', body: datos, token }
    )
}

export function obtenerTrabajo(
    profesionalId: string,
    trabajoId: string,
    token: string
) {
    return api.request(
        `/admin/profesionales/${encodeURIComponent(profesionalId)}/trabajos/${encodeURIComponent(trabajoId)}`,
        esDetalleTrabajo,
        { token }
    )
}

export function editarTrabajo(
    profesionalId: string,
    trabajoId: string,
    datos: DatosTrabajo,
    token: string
) {
    return api.request(
        `/admin/profesionales/${encodeURIComponent(profesionalId)}/trabajos/${encodeURIComponent(trabajoId)}`,
        esDetalleTrabajo,
        { method: 'PATCH', body: datos, token }
    )
}

export function eliminarTrabajo(
    profesionalId: string,
    trabajoId: string,
    token: string
) {
    return api.request(
        `/admin/profesionales/${encodeURIComponent(profesionalId)}/trabajos/${encodeURIComponent(trabajoId)}`,
        esDetalleTrabajo,
        { method: 'DELETE', token }
    )
}
