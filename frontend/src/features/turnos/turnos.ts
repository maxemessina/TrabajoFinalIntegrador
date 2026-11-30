
import { api, ApiError, isRecord } from '../../api/client'

export type TurnoEstado =
  | 'reservado'
  | 'cancelado'
  | 'atendido'
  | 'ausente'

export type Turno = {
  id: string
  paciente_id: string
  profesional_id: string
  inicio: string
  fin: string
  estado: TurnoEstado
  version: number
  cancelado_en: string | null
  creado_en: string
  actualizado_en: string
}

export type TurnoFilters = {
  desde?: string
  hasta?: string
  estado?: TurnoEstado
  page?: number
  limit?: number
  sortBy?: 'id' | 'inicio' | 'estado' | 'creado_en'
  order?: 'asc' | 'desc'
}

export type TurnosResponse = {
  data: Turno[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

function isTurnoEstado(value: unknown): value is TurnoEstado {
  return value === 'reservado' ||
    value === 'cancelado' ||
    value === 'atendido' ||
    value === 'ausente'
}

function isTurno(value: unknown): value is Turno {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.paciente_id === 'string' &&
    typeof value.profesional_id === 'string' &&
    typeof value.inicio === 'string' &&
    Number.isFinite(Date.parse(value.inicio)) &&
    typeof value.fin === 'string' &&
    Number.isFinite(Date.parse(value.fin)) &&
    isTurnoEstado(value.estado) &&
    typeof value.version === 'number' &&
    Number.isInteger(value.version) &&
    value.version >= 1 &&
    (typeof value.cancelado_en === 'string' || value.cancelado_en === null) &&
    typeof value.creado_en === 'string' &&
    typeof value.actualizado_en === 'string'
}

function isTurnosResponse(value: unknown): value is TurnosResponse {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.meta)) {
    return false
  }

  const { page, limit, total, totalPages } = value.meta

  return value.data.every(isTurno) &&
    typeof page === 'number' && Number.isInteger(page) && page >= 1 &&
    typeof limit === 'number' && Number.isInteger(limit) && limit >= 1 &&
    typeof total === 'number' && Number.isInteger(total) && total >= 0 &&
    typeof totalPages === 'number' && Number.isInteger(totalPages) && totalPages >= 0
}

function requireResponse<T>(response: T | null): T {
  if (response === null) {
    throw new ApiError(
      'La API devolvió una respuesta inválida.',
      'INVALID_RESPONSE',
      204,
    )
  }

  return response
}

export async function getTurnos(
  token: string,
  filters: TurnoFilters = {},
  signal?: AbortSignal,
): Promise<TurnosResponse> {
  const params = new URLSearchParams()

  if (filters.desde) params.set('desde', filters.desde)
  if (filters.hasta) params.set('hasta', filters.hasta)
  if (filters.estado) params.set('estado', filters.estado)

  params.set('page', String(filters.page ?? 1))
  params.set('limit', String(filters.limit ?? 10))
  params.set('sortBy', filters.sortBy ?? 'inicio')
  params.set('order', filters.order ?? 'asc')

  const response = await api.request(
    `/turnos?${params.toString()}`,
    isTurnosResponse,
    { token, signal },
  )

  return requireResponse(response)
}
