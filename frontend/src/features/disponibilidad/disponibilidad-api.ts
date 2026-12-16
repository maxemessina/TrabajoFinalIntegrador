import { api, isRecord } from '../../api/client'
import { collectPages } from '../../api/pagination'
import { obtenerMiProfesional } from '../../api/profesionales'

export interface Horario {
  id: string
  profesional_id: string
  dia_semana: number
  hora_inicio: string
  hora_fin: string
  vigente_desde: string
  vigente_hasta: string | null
  activo: boolean
}

export interface Bloqueo {
  id: string
  profesional_id: string
  inicio: string
  fin: string
  motivo: string | null
}

interface ListResponse<T> {
  data: T[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

function isHorario(value: unknown): value is Horario {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.profesional_id === 'string' &&
    typeof value.dia_semana === 'number' &&
    typeof value.hora_inicio === 'string' &&
    typeof value.hora_fin === 'string' &&
    typeof value.vigente_desde === 'string' &&
    (typeof value.vigente_hasta === 'string' ||
      value.vigente_hasta === null) &&
    typeof value.activo === 'boolean'
  )
}

function isBloqueo(value: unknown): value is Bloqueo {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.profesional_id === 'string' &&
    typeof value.inicio === 'string' && Number.isFinite(Date.parse(value.inicio)) &&
    typeof value.fin === 'string' && Number.isFinite(Date.parse(value.fin)) &&
    Date.parse(value.inicio) < Date.parse(value.fin) &&
    (typeof value.motivo === 'string' || value.motivo === null)
  )
}

function isHorarioList(value: unknown): value is ListResponse<Horario> {
  return (
    isRecord(value) &&
    Array.isArray(value.data) &&
    value.data.every(isHorario) && isPagination(value.meta)
  )
}

function isBloqueoList(value: unknown): value is ListResponse<Bloqueo> {
  return (
    isRecord(value) &&
    Array.isArray(value.data) &&
    value.data.every(isBloqueo) && isPagination(value.meta)
  )
}

function isPagination(value: unknown): value is ListResponse<Horario>['meta'] {
  return isRecord(value) && typeof value.page === 'number' && Number.isSafeInteger(value.page) &&
    typeof value.limit === 'number' && Number.isSafeInteger(value.limit) &&
    typeof value.total === 'number' && Number.isSafeInteger(value.total) && value.total >= 0 &&
    typeof value.totalPages === 'number' && Number.isSafeInteger(value.totalPages) && value.totalPages >= 0
}

function isHorarioResponse(value: unknown): value is { data: Horario } {
  return isRecord(value) && isHorario(value.data)
}

function isBloqueoResponse(value: unknown): value is { data: Bloqueo } {
  return isRecord(value) && isBloqueo(value.data)
}

function isEmptyResponse(value: unknown): value is unknown {
  return value === null || value === undefined || isRecord(value)
}

async function obtenerBaseProfesional(
  token: string,
  signal?: AbortSignal,
): Promise<string> {
  const respuesta = await obtenerMiProfesional(token, signal)

  if (!respuesta?.data.id) {
    throw new Error('No se pudo identificar al profesional autenticado.')
  }

  return `/profesionales/${encodeURIComponent(respuesta.data.id)}`
}

function requireData<T>(response: T | null, message: string): T {
  if (response === null) {
    throw new Error(message)
  }

  return response
}

export async function getHorarios(token: string, signal?: AbortSignal): Promise<Horario[]> {
  const base = await obtenerBaseProfesional(token, signal)

  return collectPages(async (page, limit) => requireData(
    await api.request(`${base}/horarios?page=${page}&limit=${limit}`, isHorarioList, { token, signal }),
    'No se pudieron obtener los horarios.',
  ))
}

export async function getBloqueos(token: string, signal?: AbortSignal): Promise<Bloqueo[]> {
  const base = await obtenerBaseProfesional(token, signal)

  return collectPages(async (page, limit) => requireData(
    await api.request(`${base}/bloqueos?page=${page}&limit=${limit}`, isBloqueoList, { token, signal }),
    'No se pudieron obtener los bloqueos.',
  ))
}

export async function crearHorario(
  token: string,
  horario: {
    dia_semana: number
    hora_inicio: string
    hora_fin: string
    vigente_desde: string
    vigente_hasta: string | null
    activo?: boolean
  },
): Promise<Horario> {
  const base = await obtenerBaseProfesional(token)

  const response = await api.request(
    `${base}/horarios`,
    isHorarioResponse,
    {
      method: 'POST',
      token,
      body: horario,
    },
  )

  return requireData(
    response,
    'La API no devolvió el horario creado.',
  ).data
}

export async function desactivarHorario(
  token: string,
  id: string,
): Promise<void> {
  await api.request(
    `/horarios/${encodeURIComponent(id)}`,
    isEmptyResponse,
    {
      method: 'DELETE',
      token,
    },
  )
}

export async function reactivarHorario(token: string, id: string): Promise<Horario> {
  const response = await api.request(
    `/horarios/${encodeURIComponent(id)}`,
    isHorarioResponse,
    { method: 'PATCH', token, body: { activo: true } },
  )
  return requireData(response, 'La API no devolvió el horario reactivado.').data
}

export async function crearBloqueo(
  token: string,
  bloqueo: {
    inicio: string
    fin: string
    motivo?: string
  },
): Promise<Bloqueo> {
  const base = await obtenerBaseProfesional(token)

  const response = await api.request(
    `${base}/bloqueos`,
    isBloqueoResponse,
    {
      method: 'POST',
      token,
      body: bloqueo,
    },
  )

  return requireData(
    response,
    'La API no devolvió el bloqueo creado.',
  ).data
}

export async function eliminarBloqueo(
  token: string,
  id: string,
): Promise<void> {
  await api.request(
    `/bloqueos/${encodeURIComponent(id)}`,
    isEmptyResponse,
    {
      method: 'DELETE',
      token,
    },
  )
}
