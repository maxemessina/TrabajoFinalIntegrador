
import { api, isRecord } from '../../api/client'
import { PROFESIONAL_DEMO_ID } from '../agenda/agenda-api'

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
  meta?: {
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
    typeof value.inicio === 'string' &&
    typeof value.fin === 'string' &&
    (typeof value.motivo === 'string' || value.motivo === null)
  )
}

function isHorarioList(value: unknown): value is ListResponse<Horario> {
  return (
    isRecord(value) &&
    Array.isArray(value.data) &&
    value.data.every(isHorario)
  )
}

function isBloqueoList(value: unknown): value is ListResponse<Bloqueo> {
  return (
    isRecord(value) &&
    Array.isArray(value.data) &&
    value.data.every(isBloqueo)
  )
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

const base = `/profesionales/${PROFESIONAL_DEMO_ID}`

function requireData<T>(response: T | null, message: string): T {
  if (response === null) {
    throw new Error(message)
  }

  return response
}

export async function getHorarios(token: string, signal?: AbortSignal): Promise<Horario[]> {
  const response = await api.request(
    `${base}/horarios`,
    isHorarioList,
    { token, signal },
  )

  return requireData(
    response,
    'No se pudieron obtener los horarios.',
  ).data
}

export async function getBloqueos(token: string, signal?: AbortSignal): Promise<Bloqueo[]> {
  const response = await api.request(
    `${base}/bloqueos`,
    isBloqueoList,
    { token, signal },
  )

  return requireData(
    response,
    'No se pudieron obtener los bloqueos.',
  ).data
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

export async function crearBloqueo(
  token: string,
  bloqueo: {
    inicio: string
    fin: string
    motivo?: string
  },
): Promise<Bloqueo> {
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
