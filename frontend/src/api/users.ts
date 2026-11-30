import { isUser } from './auth.ts'
import type { User } from './auth.ts'
import { api, ApiError, createApiClient, isRecord } from './client.ts'

type UserResponse = { data: User }
function isUserResponse(value: unknown): value is UserResponse {
  return isRecord(value) && isUser(value.data)
}

export function createUsersApi(client: ReturnType<typeof createApiClient>) {
  return {
    async createPatient(token: string, input: {
      nombre: string; apellido: string; email: string; password: string; telefono?: string; fecha_nacimiento?: string
    }, signal?: AbortSignal) {
      const response = await client.request('/usuarios', isUserResponse, {
        method: 'POST', token, body: { ...input, roles: ['paciente'] }, signal,
      })
      if (response === null) throw new ApiError('La API devolvió una respuesta inválida.', 'INVALID_RESPONSE', 204)
      return response.data
    },
    async updateName(token: string, id: string, name: { nombre: string; apellido: string }, signal?: AbortSignal) {
      const response = await client.request(`/usuarios/${encodeURIComponent(id)}`, isUserResponse, {
        method: 'PATCH', token, body: name, signal,
      })
      if (response === null) throw new ApiError('La API devolvió una respuesta inválida.', 'INVALID_RESPONSE', 204)
      return response.data
    },
  }
}

export const usersApi = createUsersApi(api)
