import { api, ApiError, createApiClient, isRecord } from '../../api/client.ts'

export type TurnoEstado = 'reservado' | 'cancelado' | 'atendido' | 'ausente'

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
  q?: string
  paciente_id?: string
  profesional_id?: string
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

export type FranjaDisponible = { inicio: string; fin: string; zona_horaria: string }

type ApiClient = ReturnType<typeof createApiClient>

function isTurnoEstado(value: unknown): value is TurnoEstado {
  return value === 'reservado' || value === 'cancelado' ||
    value === 'atendido' || value === 'ausente'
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
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.meta)) return false
  const { page, limit, total, totalPages } = value.meta
  return value.data.every(isTurno) &&
    typeof page === 'number' && Number.isInteger(page) && page >= 1 &&
    typeof limit === 'number' && Number.isInteger(limit) && limit >= 1 &&
    typeof total === 'number' && Number.isInteger(total) && total >= 0 &&
    typeof totalPages === 'number' && Number.isInteger(totalPages) && totalPages >= 0
}

function isTurnoResponse(value: unknown): value is { data: Turno } {
  return isRecord(value) && isTurno(value.data)
}

function isDisponibilidadResponse(value: unknown): value is {
  data: FranjaDisponible[]
  meta: TurnosResponse['meta']
} {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.meta)) return false
  const { page, limit, total, totalPages } = value.meta
  return value.data.every((slot) => isRecord(slot) &&
      typeof slot.inicio === 'string' && Number.isFinite(Date.parse(slot.inicio)) &&
      typeof slot.fin === 'string' && Number.isFinite(Date.parse(slot.fin)) &&
      typeof slot.zona_horaria === 'string') &&
    typeof page === 'number' && Number.isInteger(page) && page >= 1 &&
    typeof limit === 'number' && Number.isInteger(limit) && limit >= 1 &&
    typeof total === 'number' && Number.isInteger(total) && total >= 0 &&
    typeof totalPages === 'number' && Number.isInteger(totalPages) && totalPages >= 0
}

function requireResponse<T>(response: T | null): T {
  if (response === null) {
    throw new ApiError('La API devolvió una respuesta inválida.', 'INVALID_RESPONSE', 204)
  }
  return response
}

export function createTurnosApi(client: ApiClient) {
  return {
    async getTurnos(token: string, filters: TurnoFilters = {}, signal?: AbortSignal): Promise<TurnosResponse> {
      const params = new URLSearchParams()
      if (filters.desde) params.set('desde', filters.desde)
      if (filters.hasta) params.set('hasta', filters.hasta)
      if (filters.estado) params.set('estado', filters.estado)
      if (filters.q?.trim()) params.set('q', filters.q.trim())
      if (filters.paciente_id) params.set('paciente_id', filters.paciente_id)
      if (filters.profesional_id) params.set('profesional_id', filters.profesional_id)
      params.set('page', String(filters.page ?? 1))
      params.set('limit', String(filters.limit ?? 10))
      params.set('sortBy', filters.sortBy ?? 'inicio')
      params.set('order', filters.order ?? 'asc')

      const response = await client.request(`/turnos?${params.toString()}`, isTurnosResponse, { token, signal })
      return requireResponse(response)
    },

    async getTurno(token: string, id: string, signal?: AbortSignal): Promise<Turno> {
      const response = await client.request(`/turnos/${encodeURIComponent(id)}`, isTurnoResponse, { token, signal })
      return requireResponse(response).data
    },

    async getDisponibilidad(
      profesionalId: string, desde: string, hasta: string, signal?: AbortSignal,
    ): Promise<FranjaDisponible[]> {
      const params = new URLSearchParams({ desde, hasta, page: '1', limit: '100', sortBy: 'inicio', order: 'asc' })
      const response = await client.request(
        `/profesionales/${encodeURIComponent(profesionalId)}/disponibilidad?${params}`,
        isDisponibilidadResponse,
        { signal },
      )
      return requireResponse(response).data
    },

    async crearTurno(
      token: string, profesionalId: string, inicio: string, signal?: AbortSignal,
    ): Promise<Turno> {
      const response = await client.request('/turnos', isTurnoResponse, {
        method: 'POST', token, body: { profesional_id: profesionalId, inicio }, signal,
      })
      return requireResponse(response).data
    },

    async reprogramarTurno(
      token: string, turno: Pick<Turno, 'id' | 'version'>, inicio: string, signal?: AbortSignal,
    ): Promise<Turno> {
      const response = await client.request(`/turnos/${encodeURIComponent(turno.id)}`, isTurnoResponse, {
        method: 'PATCH', token, body: { inicio, version: turno.version }, signal,
      })
      return requireResponse(response).data
    },

    async actualizarEstadoTurno(
      token: string, turno: Pick<Turno, 'id' | 'version'>, estado: TurnoEstado, signal?: AbortSignal,
    ): Promise<Turno> {
      const response = await client.request(`/turnos/${encodeURIComponent(turno.id)}/estado`, isTurnoResponse, {
        method: 'PATCH', token, body: { estado, version: turno.version }, signal,
      })
      return requireResponse(response).data
    },

    async cancelarTurno(
      token: string, turno: Pick<Turno, 'id' | 'version'>, signal?: AbortSignal,
    ): Promise<Turno> {
      const params = new URLSearchParams({ version: String(turno.version) })
      const response = await client.request(`/turnos/${encodeURIComponent(turno.id)}?${params}`, isTurnoResponse, {
        method: 'DELETE', token, signal,
      })
      return requireResponse(response).data
    },
  }
}

export const turnosApi = createTurnosApi(api)

export const {
  getTurnos,
  getTurno,
  getDisponibilidad,
  crearTurno,
  reprogramarTurno,
  actualizarEstadoTurno,
  cancelarTurno,
} = turnosApi
