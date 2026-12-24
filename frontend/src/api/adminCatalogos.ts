
import { api, isRecord } from './client.ts'
import type { Catalogo, Listado } from './profesionales'

export type TipoCatalogo = 'zonas' | 'especialidades'

export type DatosCatalogo = {
    nombre: string
    provincia?: string
    activa: boolean
}

function esCatalogo(value: unknown): value is Catalogo {
    return isRecord(value) &&
        typeof value.id === 'string' &&
        typeof value.nombre === 'string' &&
        typeof value.activa === 'boolean' &&
        (value.provincia === undefined || typeof value.provincia === 'string')
}

function esDetalle(value: unknown): value is { data: Catalogo } {
    return isRecord(value) && esCatalogo(value.data)
}

function esListado(value: unknown): value is Listado<Catalogo> {
    return isRecord(value) &&
        Array.isArray(value.data) &&
        value.data.every(esCatalogo) &&
        isRecord(value.meta) &&
        typeof value.meta.page === 'number' &&
        typeof value.meta.limit === 'number' &&
        typeof value.meta.total === 'number' &&
        typeof value.meta.totalPages === 'number'
}

export function listarCatalogos(
    tipo: TipoCatalogo,
    token: string,
    pagina = 1,
    busqueda = '',
    estado = '',
    orden = 'asc',
    signal?: AbortSignal
) {
    const params = new URLSearchParams({
        page: String(pagina),
        limit: '10',
        sortBy: 'nombre',
        order: orden
    })

    if (busqueda.trim()) {
        params.set('q', busqueda.trim())
    }

    if (estado) {
        params.set('activa', estado)
    }

    return api.request(
        `/admin/${tipo}?${params}`,
        esListado,
        { token, signal }
    )
}

export function obtenerCatalogo(
    tipo: TipoCatalogo,
    id: string,
    token: string
) {
    return api.request(
        `/admin/${tipo}/${encodeURIComponent(id)}`,
        esDetalle,
        { token }
    )
}

export function crearCatalogo(
    tipo: TipoCatalogo,
    datos: DatosCatalogo,
    token: string
) {
    return api.request(
        `/admin/${tipo}`,
        esDetalle,
        { method: 'POST', body: datos, token }
    )
}

export function editarCatalogo(
    tipo: TipoCatalogo,
    id: string,
    datos: DatosCatalogo,
    token: string
) {
    return api.request(
        `/admin/${tipo}/${encodeURIComponent(id)}`,
        esDetalle,
        { method: 'PATCH', body: datos, token }
    )
}

export function eliminarCatalogo(
    tipo: TipoCatalogo,
    id: string,
    token: string
) {
    return api.request(
        `/admin/${tipo}/${encodeURIComponent(id)}`,
        esDetalle,
        { method: 'DELETE', token }
    )
}
