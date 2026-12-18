
import { api, isRecord } from './client'

export type FiltrosMetricas = {
    desde: string
    hasta: string
    profesional_id?: string
}

type Periodo = {
    desde: string
    hasta: string
    profesional_id: string | null
}

export type Ausentismo = Periodo & {
    atendidos: number
    ausentes: number
    tasa: number | null
}

export type Ocupacion = Periodo & {
    segundos_disponibles: number
    segundos_ocupados: number
    tasa: number | null
    metodologia: 'agenda_actual'
}

export type Trafico = Periodo & {
    visita_inicio: number
    visita_perfil: number
}

export type ProfesionalFiltro = {
    id: string
    nombre: string
    apellido: string
}

export type EstadoApi = {
    status: 'ok'
    mode: 'database' | 'mock'
}

function esPeriodo(value: unknown): value is Periodo {
    return isRecord(value) &&
        typeof value.desde === 'string' &&
        typeof value.hasta === 'string' &&
        (typeof value.profesional_id === 'string' ||
            value.profesional_id === null)
}

function esTasa(value: unknown): value is number | null {
    return value === null ||
        (typeof value === 'number' &&
            Number.isFinite(value) &&
            value >= 0 &&
            value <= 1)
}

function esCantidad(value: unknown): value is number {
    return typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= 0
}

function esAusentismo(value: unknown): value is { data: Ausentismo } {
    if (!isRecord(value) || !isRecord(value.data)) return false

    const datos = value.data

    return esCantidad(datos.atendidos) &&
        esCantidad(datos.ausentes) &&
        esTasa(datos.tasa) &&
        esPeriodo(datos)
}

function esOcupacion(value: unknown): value is { data: Ocupacion } {
    if (!isRecord(value) || !isRecord(value.data)) return false

    const datos = value.data

    return esCantidad(datos.segundos_disponibles) &&
        esCantidad(datos.segundos_ocupados) &&
        datos.metodologia === 'agenda_actual' &&
        esTasa(datos.tasa) &&
        esPeriodo(datos)
}

function esTrafico(value: unknown): value is { data: Trafico } {
    if (!isRecord(value) || !isRecord(value.data)) return false

    const datos = value.data

    return esCantidad(datos.visita_inicio) &&
        esCantidad(datos.visita_perfil) &&
        esPeriodo(datos)
}

function esProfesional(value: unknown): value is ProfesionalFiltro {
    return isRecord(value) &&
        typeof value.id === 'string' &&
        typeof value.nombre === 'string' &&
        typeof value.apellido === 'string'
}

function esListadoProfesionales(value: unknown): value is {
    data: ProfesionalFiltro[]
    meta: { totalPages: number }
} {
    return isRecord(value) &&
        Array.isArray(value.data) &&
        value.data.every(esProfesional) &&
        isRecord(value.meta) &&
        typeof value.meta.totalPages === 'number'
}

function esEstadoApi(value: unknown): value is { data: EstadoApi } {
    return isRecord(value) &&
        isRecord(value.data) &&
        value.data.status === 'ok' &&
        (value.data.mode === 'database' || value.data.mode === 'mock')
}

function construirParametros(filtros: FiltrosMetricas) {
    const params = new URLSearchParams()

    params.set('desde', filtros.desde)
    params.set('hasta', filtros.hasta)

    if (filtros.profesional_id) {
        params.set('profesional_id', filtros.profesional_id)
    }

    return params.toString()
}

export function obtenerAusentismo(
    filtros: FiltrosMetricas,
    token: string,
    signal?: AbortSignal
) {
    return api.request(
        `/admin/metricas/ausentismo?${construirParametros(filtros)}`,
        esAusentismo,
        { token, signal }
    )
}

export function obtenerOcupacion(
    filtros: FiltrosMetricas,
    token: string,
    signal?: AbortSignal
) {
    return api.request(
        `/admin/metricas/ocupacion?${construirParametros(filtros)}`,
        esOcupacion,
        { token, signal }
    )
}

export function obtenerTrafico(
    filtros: FiltrosMetricas,
    token: string,
    signal?: AbortSignal
) {
    return api.request(
        `/admin/metricas/trafico?${construirParametros(filtros)}`,
        esTrafico,
        { token, signal }
    )
}

export async function obtenerProfesionalesMetricas(
    token: string,
    signal?: AbortSignal
) {
    const profesionales: ProfesionalFiltro[] = []
    let pagina = 1
    let totalPaginas: number

    do {
        const respuesta = await api.request(
            `/admin/profesionales?page=${pagina}&limit=100`,
            esListadoProfesionales,
            { token, signal }
        )

        if (!respuesta) {
            throw new Error('No se recibieron los profesionales.')
        }

        profesionales.push(...respuesta.data)
        totalPaginas = respuesta.meta.totalPages
        pagina++
    } while (pagina <= totalPaginas)

    return profesionales
}

export async function obtenerEstadoApi(signal?: AbortSignal) {
    const respuesta = await api.request(
        '/health',
        esEstadoApi,
        { signal }
    )

    if (!respuesta) {
        throw new Error('No se pudo consultar el estado de la API.')
    }

    return respuesta.data
}