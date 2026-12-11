import { api, ApiError, createApiClient, isRecord } from './client.ts'
import { isPatient } from './patients.ts'
import type { Patient } from './patients.ts'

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

export function isUser(value: unknown): value is User {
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

export type ProfileChanges = { nombre?: string; apellido?: string; telefono?: string | null }

type Registration = {
  nombre: string
  apellido: string
  email: string
  password: string
  telefono?: string
  fecha_nacimiento?: string
  captcha_token?: string
}

type RegistrationResponse = { data: { usuario: User; paciente: Patient; verificacion?: { correo_aceptado: boolean } } }
function isRegistrationResponse(value: unknown): value is RegistrationResponse {
  if (!isRecord(value) || !isRecord(value.data) || !isUser(value.data.usuario)) return false
  const verification = value.data.verificacion
  return isPatient(value.data.paciente) && (verification === undefined ||
    (isRecord(verification) && typeof verification.correo_aceptado === 'boolean'))
}

type MessageResponse = { data: { message: string } }
function isMessageResponse(value: unknown): value is MessageResponse {
  return isRecord(value) && isRecord(value.data) &&
    typeof value.data.message === 'string' && value.data.message.trim().length > 0
}

type MockRecoveryEmailResponse = { data: { token: string; expires_at: string } }
function isMockRecoveryEmailResponse(value: unknown): value is MockRecoveryEmailResponse {
  if (!isRecord(value) || !isRecord(value.data)) return false
  const { token, expires_at: expiresAt } = value.data
  return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token) &&
    typeof expiresAt === 'string' && Number.isFinite(Date.parse(expiresAt))
}

function requireResponse<T>(response: T | null): T {
  if (response === null) throw new ApiError('La API devolvió una respuesta inválida.', 'INVALID_RESPONSE', 204)
  return response
}

export function createAuthApi(client: ReturnType<typeof createApiClient>) {
  return {
    async login(email: string, password: string, captchaToken?: string) {
      const response = await client.request('/auth/login', isLoginResponse, {
        method: 'POST', body: { email, password, ...(captchaToken ? { captcha_token: captchaToken } : {}) },
      })
      return requireResponse(response).data
    },
    async getMe(token: string, signal?: AbortSignal) {
      const response = await client.request('/me', isUserResponse, { token, signal })
      return requireResponse(response).data
    },
    async updateMe(token: string, changes: ProfileChanges, signal?: AbortSignal) {
      const response = await client.request('/me', isUserResponse, {
        method: 'PATCH', token, body: changes, signal,
      })
      return requireResponse(response).data
    },
    async register(input: Registration) {
      const response = await client.request('/auth/registro', isRegistrationResponse, {
        method: 'POST', body: input,
      })
      return requireResponse(response).data
    },
    async requestRecovery(email: string) {
      const response = await client.request('/auth/recuperacion', isMessageResponse, {
        method: 'POST', body: { email },
      })
      return requireResponse(response).data.message
    },
    async verifyEmail(token: string) {
      const response = await client.request('/auth/verificar-correo', isMessageResponse, {
        method: 'POST', body: { token },
      })
      return requireResponse(response).data.message
    },
    async resendVerification(email: string, captchaToken?: string) {
      const response = await client.request('/auth/reenviar-verificacion', isMessageResponse, {
        method: 'POST', body: { email, ...(captchaToken ? { captcha_token: captchaToken } : {}) },
      })
      return requireResponse(response).data.message
    },
    async getMockRecoveryEmail(email: string) {
      const response = await client.request(
        `/mock/buzon/recuperacion?email=${encodeURIComponent(email)}`,
        isMockRecoveryEmailResponse,
      )
      return requireResponse(response).data
    },
    async resetPassword(token: string, password: string) {
      const response = await client.request('/auth/restablecimiento', isMessageResponse, {
        method: 'POST', body: { token, password },
      })
      return requireResponse(response).data.message
    },
  }
}

export const {
  login, getMe, updateMe, register, requestRecovery, getMockRecoveryEmail, resetPassword, verifyEmail, resendVerification,
} = createAuthApi(api)
