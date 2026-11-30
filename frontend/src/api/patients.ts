import { api, ApiError, createApiClient, isRecord } from './client.ts'

export type Patient = {
  id: string
  usuario_id: string
  nombre: string
  apellido: string
  fecha_nacimiento: string | null
  activo: boolean
  creado_en: string
  actualizado_en: string
}

export function isPatient(value: unknown): value is Patient {
  return isRecord(value) &&
    typeof value.id === 'string' && typeof value.usuario_id === 'string' &&
    typeof value.nombre === 'string' && typeof value.apellido === 'string' &&
    (typeof value.fecha_nacimiento === 'string' || value.fecha_nacimiento === null) &&
    typeof value.activo === 'boolean' &&
    typeof value.creado_en === 'string' && typeof value.actualizado_en === 'string'
}

export type PatientListQuery = {
  q: string
  activo: '' | 'true' | 'false'
  sortBy: 'id' | 'nombre' | 'apellido' | 'fecha_nacimiento' | 'creado_en'
  order: 'asc' | 'desc'
  page: number
  limit: number
}

type PatientListResponse = {
  data: Patient[]
  meta: { page: number; limit: number; total: number; totalPages: number }
}

function isPatientListResponse(value: unknown): value is PatientListResponse {
  if (!isRecord(value) || !Array.isArray(value.data) || !value.data.every(isPatient) || !isRecord(value.meta)) return false
  const { page, limit, total, totalPages } = value.meta
  return typeof page === 'number' && Number.isSafeInteger(page) && page >= 1 &&
    typeof limit === 'number' && Number.isSafeInteger(limit) && limit >= 1 && limit <= 100 &&
    typeof total === 'number' && Number.isSafeInteger(total) && total >= 0 &&
    typeof totalPages === 'number' && Number.isSafeInteger(totalPages) &&
    totalPages === Math.ceil(total / limit)
}

type PatientResponse = { data: Patient }
function isPatientResponse(value: unknown): value is PatientResponse {
  return isRecord(value) && isPatient(value.data)
}

function requirePatient(response: PatientResponse | null): Patient {
  if (response === null) throw new ApiError('La API devolvió una respuesta inválida.', 'INVALID_RESPONSE', 204)
  return response.data
}

export function createPatientsApi(client: ReturnType<typeof createApiClient>) {
  return {
    async list(token: string, query: PatientListQuery, signal?: AbortSignal) {
      const params = new URLSearchParams({
        page: String(query.page), limit: String(query.limit), sortBy: query.sortBy, order: query.order,
      })
      if (query.q.trim()) params.set('q', query.q.trim())
      if (query.activo) params.set('activo', query.activo)
      const response = await client.request(`/pacientes?${params}`, isPatientListResponse, { token, signal })
      if (response === null) throw new ApiError('La API devolvió una respuesta inválida.', 'INVALID_RESPONSE', 204)
      return response
    },
    async get(token: string, id: string, signal?: AbortSignal) {
      return requirePatient(await client.request(`/pacientes/${encodeURIComponent(id)}`, isPatientResponse, { token, signal }))
    },
    async create(token: string, usuarioId: string, fechaNacimiento?: string, signal?: AbortSignal) {
      return requirePatient(await client.request('/pacientes', isPatientResponse, {
        method: 'POST', token, body: { usuario_id: usuarioId, ...(fechaNacimiento ? { fecha_nacimiento: fechaNacimiento } : {}) }, signal,
      }))
    },
    async updateBirthDate(token: string, id: string, fechaNacimiento: string | null, signal?: AbortSignal) {
      return requirePatient(await client.request(`/pacientes/${encodeURIComponent(id)}`, isPatientResponse, {
        method: 'PATCH', token, body: { fecha_nacimiento: fechaNacimiento }, signal,
      }))
    },
    async remove(token: string, id: string, signal?: AbortSignal) {
      await client.request(`/pacientes/${encodeURIComponent(id)}`, (value): value is never => {
        void value
        return false
      }, {
        method: 'DELETE', token, signal,
      })
    },
  }
}

export const patientsApi = createPatientsApi(api)
