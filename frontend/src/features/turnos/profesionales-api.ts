import { api, isRecord } from '../../api/client'

export type ProfesionalDisponible = {
  id: string
  nombre: string
  apellido: string
  direccion_atencion: string
  zona_horaria: string
  duracion_consulta_min: number
}

type ProfesionalesResponse = {
  data: ProfesionalDisponible[]
  meta: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

function isProfesional(value: unknown): value is ProfesionalDisponible {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.nombre === 'string' &&
    typeof value.apellido === 'string' &&
    typeof value.direccion_atencion === 'string' &&
    typeof value.zona_horaria === 'string' &&
    typeof value.duracion_consulta_min === 'number'
  )
}

function isProfesionalesResponse(
  value: unknown,
): value is ProfesionalesResponse {
  if (
    !isRecord(value) ||
    !Array.isArray(value.data) ||
    !isRecord(value.meta)
  ) {
    return false
  }

  const { page, limit, total, totalPages } = value.meta

  return (
    value.data.every(isProfesional) &&
    typeof page === 'number' &&
    typeof limit === 'number' &&
    typeof total === 'number' &&
    typeof totalPages === 'number'
  )
}

export async function getProfesionales(
  signal?: AbortSignal,
): Promise<ProfesionalDisponible[]> {
  const response = await api.request(
    '/profesionales?page=1&limit=100&sortBy=apellido&order=asc',
    isProfesionalesResponse,
    { signal },
  )

  if (response === null) {
    throw new Error('La API no devolvió los profesionales.')
  }

  return response.data
}