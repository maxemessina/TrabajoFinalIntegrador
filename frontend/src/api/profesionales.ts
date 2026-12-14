
import { api, isRecord } from './client.ts'

export type Trabajo = {
  id: string
  titulo: string
  descripcion: string | null
  imagen_url: string | null
}

export type Profesional = {
  id: string
  nombre: string
  apellido: string
  zona_id: string
  matricula: string
  descripcion: string | null
  direccion_atencion: string
  foto_url: string | null
  contacto_publico: string | null
  zona_horaria: string
  duracion_consulta_min: number
  especialidad_ids: string[]
  trabajos: Trabajo[]
}

export type Catalogo = {
  id: string
  nombre: string
  provincia?: string
  activa: boolean
}

export type Paginacion = {
  page: number
  limit: number
  total: number
  totalPages: number
}

export type Listado<T> = {
  data: T[]
  meta: Paginacion
}

export type FiltrosProfesionales = {
  q?: string
  zona_id?: string
  especialidad_id?: string
  page?: number
  limit?: number
  sortBy?: 'nombre' | 'apellido' | 'matricula' | 'id'
  order?: 'asc' | 'desc'
}

function esTextoOpcional(value: unknown): boolean {
  return value === null || typeof value === 'string'
}

function esTrabajo(value: unknown): value is Trabajo {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.titulo === 'string' &&
    esTextoOpcional(value.descripcion) &&
    esTextoOpcional(value.imagen_url)
}

function esProfesional(value: unknown): value is Profesional {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.nombre === 'string' &&
    typeof value.apellido === 'string' &&
    typeof value.zona_id === 'string' &&
    typeof value.matricula === 'string' &&
    typeof value.direccion_atencion === 'string' &&
    typeof value.zona_horaria === 'string' &&
    typeof value.duracion_consulta_min === 'number' &&
    esTextoOpcional(value.descripcion) &&
    esTextoOpcional(value.foto_url) &&
    esTextoOpcional(value.contacto_publico) &&
    Array.isArray(value.especialidad_ids) &&
    value.especialidad_ids.every(id => typeof id === 'string') &&
    Array.isArray(value.trabajos) &&
    value.trabajos.every(esTrabajo)
}

function esCatalogo(value: unknown): value is Catalogo {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.nombre === 'string' &&
    typeof value.activa === 'boolean' &&
    (value.provincia === undefined ||
      typeof value.provincia === 'string')
}

function esPaginacion(value: unknown): value is Paginacion {
  return isRecord(value) &&
    typeof value.page === 'number' &&
    typeof value.limit === 'number' &&
    typeof value.total === 'number' &&
    typeof value.totalPages === 'number'
}

function esListado<T>(
  value: unknown,
  validar: (item: unknown) => item is T
): value is Listado<T> {
  return isRecord(value) &&
    Array.isArray(value.data) &&
    value.data.every(validar) &&
    esPaginacion(value.meta)
}

export function obtenerProfesionales(
  filtros: FiltrosProfesionales = {},
  signal?: AbortSignal
) {
  const params = new URLSearchParams()

  for (const [clave, valor] of Object.entries(filtros)) {
    if (valor !== undefined && valor !== '') {
      params.set(clave, String(valor))
    }
  }


  const query = params.toString()

  return api.request(
    `/profesionales${query ? `?${query}` : ''}`,
    (value): value is Listado<Profesional> =>
      esListado(value, esProfesional),
    { signal }
  )
}

export function obtenerMiProfesional(
  token: string,
  signal?: AbortSignal
) {
  return api.request(
    '/profesionales/me',
    (value): value is { data: Profesional } =>
      isRecord(value) && esProfesional(value.data),
    { token, signal }
  )
}
export function obtenerProfesional(id: string, signal?: AbortSignal) {
  return api.request(
    `/profesionales/${encodeURIComponent(id)}`,
    (value): value is { data: Profesional } =>
      isRecord(value) && esProfesional(value.data),
    { signal }
  )
}

export function obtenerZonas(page = 1, signal?: AbortSignal) {
  return api.request(
    `/zonas?page=${page}`,
    (value): value is Listado<Catalogo> =>
      esListado(value, esCatalogo),
    { signal }
  )
}

export function obtenerEspecialidades(page = 1, signal?: AbortSignal) {
  return api.request(
    `/especialidades?page=${page}`,
    (value): value is Listado<Catalogo> =>
      esListado(value, esCatalogo),
    { signal }
  )
}
