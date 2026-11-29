import { api, ApiError, isRecord } from './client'

export type Role = 'paciente' | 'profesional' | 'administrador'

export type User = {
  id: string
  nombre: string
  apellido: string
  email: string
  telefono: string | null
  estado: 'activo' | 'inactivo'
  roles: Role[]
  creado_en: string
  actualizado_en: string
}

function isUser(value: unknown): value is User {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.nombre === 'string' &&
    typeof value.apellido === 'string' &&
    typeof value.email === 'string' &&
    (typeof value.telefono === 'string' || value.telefono === null) &&
    (value.estado === 'activo' || value.estado === 'inactivo') &&
    Array.isArray(value.roles) &&
    value.roles.every((role) => role === 'paciente' || role === 'profesional' || role === 'administrador') &&
    typeof value.creado_en === 'string' &&
    typeof value.actualizado_en === 'string'
}

type LoginResponse = {
  data: { access_token: string; token_type: 'Bearer'; expires_in: number; usuario: User }
}

function isLoginResponse(value: unknown): value is LoginResponse {
  if (!isRecord(value) || !isRecord(value.data)) return false
  const data = value.data
  return typeof data.access_token === 'string' && data.access_token.length > 0 &&
    data.token_type === 'Bearer' && typeof data.expires_in === 'number' &&
    Number.isFinite(data.expires_in) && data.expires_in > 0 && isUser(data.usuario)
}

type UserResponse = { data: User }
function isUserResponse(value: unknown): value is UserResponse {
  return isRecord(value) && isUser(value.data)
}

export async function login(email: string, password: string) {
  const response = await api.request('/auth/login', isLoginResponse, {
    method: 'POST',
    body: { email, password },
  })
  if (!response) throw new ApiError('La API devolvió una respuesta inválida.', 'INVALID_RESPONSE', 204)
  return response.data
}

export async function getMe(token: string, signal?: AbortSignal) {
  const response = await api.request('/me', isUserResponse, { token, signal })
  if (!response) throw new ApiError('La API devolvió una respuesta inválida.', 'INVALID_RESPONSE', 204)
  return response.data
}
