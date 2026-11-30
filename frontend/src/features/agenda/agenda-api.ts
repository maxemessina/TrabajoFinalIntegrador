
import { api, isRecord } from '../../api/client'

export type Horario = {
  id: string
  profesional_id: string
  dia_semana: number
  hora_inicio: string
  hora_fin: string
  vigente_desde: string
  vigente_hasta: string | null
  activo: boolean
  creado_en: string
  actualizado_en: string
}

export type Bloqueo = {
  id: string
  profesional_id: string
  inicio: string
  fin: string
  motivo: string | null
  creado_en: string
  actualizado_en: string
}

type ListaResponse<T> = {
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
    (typeof value.vigente_hasta === 'string' || value.vigente_hasta === null) &&
    typeof value.activo === 'boolean' &&
    typeof value.creado_en === 'string' &&
    typeof value.actualizado_en === 'string'
  )
}

function isBloqueo(value: unknown): value is Bloqueo {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.profesional_id === 'string' &&
    typeof value.inicio === 'string' &&
    typeof value.fin === 'string' &&
    (typeof value.motivo === 'string' || value.motivo === null) &&
    typeof value.creado_en === 'string' &&
    typeof value.actualizado_en === 'string'
  )
}

function isListaHorario(value: unknown): value is ListaResponse<Horario> {
  return (
    isRecord(value) &&
    Array.isArray(value.data) &&
    value.data.every(isHorario) &&
    isRecord(value.meta)
  )
}

function isListaBloqueo(value: unknown): value is ListaResponse<Bloqueo> {
  return (
    isRecord(value) &&
    Array.isArray(value.data) &&
    value.data.every(isBloqueo) &&
    isRecord(value.meta)
  )
}

// ID del perfil profesional de demostración del backend mock.
export const PROFESIONAL_DEMO_ID = '99999999-9999-4999-8999-999999999999'

export async function getHorarios(
  token: string,
  signal?: AbortSignal,
): Promise<Horario[]> {
  const respuesta = await api.request(
    `/profesionales/${PROFESIONAL_DEMO_ID}/horarios`,
    isListaHorario,
    { token, signal },
  )

  if (!respuesta) {
  throw new Error('No se pudieron obtener los horarios.')
}

return respuesta.data
}

export async function getBloqueos(
  token: string,
  signal?: AbortSignal,
): Promise<Bloqueo[]> {
  const respuesta = await api.request(
    `/profesionales/${PROFESIONAL_DEMO_ID}/bloqueos`,
    isListaBloqueo,
    { token, signal },
  )

  if (!respuesta) {
    throw new Error('No se pudieron obtener los bloqueos.')
  }

  return respuesta.data
}
