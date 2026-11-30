
import { api, isRecord } from '../../api/client'
import { collectPages } from '../../api/pagination'

export interface Ficha {
  id: string
  paciente_id: string
  profesional_id: string
  creado_en: string
  actualizado_en: string
}

export interface Nota {
  id: string
  ficha_id: string
  turno_id: string | null
  contenido: string
  creado_en: string
  actualizado_en: string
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

function isFicha(value: unknown): value is Ficha {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.paciente_id === 'string' &&
    typeof value.profesional_id === 'string' &&
    typeof value.creado_en === 'string' && Number.isFinite(Date.parse(value.creado_en)) &&
    typeof value.actualizado_en === 'string'
  )
}

function isNota(value: unknown): value is Nota {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.ficha_id === 'string' &&
    (typeof value.turno_id === 'string' || value.turno_id === null) &&
    typeof value.contenido === 'string' &&
    typeof value.creado_en === 'string' && Number.isFinite(Date.parse(value.creado_en)) &&
    typeof value.actualizado_en === 'string'
  )
}

function isFichaList(value: unknown): value is ListResponse<Ficha> {
  return (
    isRecord(value) &&
    Array.isArray(value.data) &&
    value.data.every(isFicha) && isPagination(value.meta)
  )
}

function isNotaList(value: unknown): value is ListResponse<Nota> {
  return (
    isRecord(value) &&
    Array.isArray(value.data) &&
    value.data.every(isNota) && isPagination(value.meta)
  )
}

function isPagination(value: unknown): value is ListResponse<Ficha>['meta'] {
  return isRecord(value) && typeof value.page === 'number' && Number.isSafeInteger(value.page) &&
    typeof value.limit === 'number' && Number.isSafeInteger(value.limit) &&
    typeof value.total === 'number' && Number.isSafeInteger(value.total) && value.total >= 0 &&
    typeof value.totalPages === 'number' && Number.isSafeInteger(value.totalPages) && value.totalPages >= 0
}

function isFichaResponse(value: unknown): value is { data: Ficha } {
  return isRecord(value) && isFicha(value.data)
}

function isNotaResponse(value: unknown): value is { data: Nota } {
  return isRecord(value) && isNota(value.data)
}

function requireData<T>(response: T | null, message: string): T {
  if (response === null) {
    throw new Error(message)
  }

  return response
}

export async function getFichas(token: string, signal?: AbortSignal): Promise<Ficha[]> {
  return collectPages(async (page, limit) => requireData(
    await api.request(`/fichas?page=${page}&limit=${limit}`, isFichaList, { token, signal }),
    'La API no devolvió las fichas.',
  ))
}

export async function crearFicha(
  token: string,
  pacienteId: string,
): Promise<Ficha> {
  const response = await api.request(
    '/fichas',
    isFichaResponse,
    {
      method: 'POST',
      token,
      body: { paciente_id: pacienteId },
    },
  )

  return requireData(
    response,
    'La API no devolvió la ficha creada.',
  ).data
}

export async function getNotas(
  token: string,
  fichaId: string,
  signal?: AbortSignal,
): Promise<Nota[]> {
  return collectPages(async (page, limit) => requireData(
    await api.request(`/fichas/${encodeURIComponent(fichaId)}/notas?page=${page}&limit=${limit}`, isNotaList, { token, signal }),
    'La API no devolvió las notas.',
  ))
}

export async function crearNota(
  token: string,
  fichaId: string,
  contenido: string,
  turnoId?: string,
): Promise<Nota> {
  const response = await api.request(
    `/fichas/${encodeURIComponent(fichaId)}/notas`,
    isNotaResponse,
    {
      method: 'POST',
      token,
      body: {
        contenido,
        ...(turnoId ? { turno_id: turnoId } : {}),
      },
    },
  )

  return requireData(
    response,
    'La API no devolvió la nota creada.',
  ).data
}
