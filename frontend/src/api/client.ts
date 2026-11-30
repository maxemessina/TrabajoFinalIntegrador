export type ApiErrorDetail = { field: string; message: string }

export class ApiError extends Error {
  readonly code: string
  readonly status?: number
  readonly details?: ApiErrorDetail[]

  constructor(
    message: string,
    code: string,
    status?: number,
    details?: ApiErrorDetail[],
  ) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  token?: string
  signal?: AbortSignal
}

export function createApiClient(baseUrl: string | undefined, fetchImpl: typeof fetch = fetch) {
  return {
    async request<T>(
      path: string,
      isResponse: (value: unknown) => value is T,
      options: RequestOptions = {},
    ): Promise<T | null> {
      if (!baseUrl) {
        throw new ApiError('Configurá la URL de la API mock para usar esta función.', 'API_NOT_CONFIGURED')
      }

      let base: URL
      try {
        base = new URL(baseUrl)
      } catch {
        throw new ApiError('La URL de la API no es válida.', 'INVALID_API_URL')
      }
      if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
        throw new ApiError('La URL de la API no es válida.', 'INVALID_API_URL')
      }
      if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || path.split('/').includes('..')) {
        throw new ApiError('La ruta de la API no es válida.', 'INVALID_API_PATH')
      }

      const headers = new Headers({ Accept: 'application/json' })
      if (options.body !== undefined) headers.set('Content-Type', 'application/json')
      if (options.token) headers.set('Authorization', `Bearer ${options.token}`)

      let response: Response
      try {
        response = await fetchImpl(`${base.href.replace(/\/+$/, '')}${path}`, {
          method: options.method ?? 'GET',
          headers,
          body: options.body === undefined ? undefined : JSON.stringify(options.body),
          signal: options.signal,
          credentials: 'omit',
        })
      } catch (error) {
        if (options.signal?.aborted) throw error
        throw new ApiError('No se pudo conectar con la API. Intentá nuevamente.', 'NETWORK_ERROR')
      }

      if (response.status === 204 && response.ok) return null

      let payload: unknown
      try {
        payload = await response.json()
      } catch {
        throw new ApiError('La API devolvió una respuesta inválida.', 'INVALID_RESPONSE', response.status)
      }

      if (!response.ok) {
        if (isRecord(payload) && isRecord(payload.error) &&
          typeof payload.error.code === 'string' && typeof payload.error.message === 'string') {
          const details = payload.error.details
          const validDetails = Array.isArray(details) && details.every(
            (detail) => isRecord(detail) && typeof detail.field === 'string' && typeof detail.message === 'string',
          )
          throw new ApiError(payload.error.message, payload.error.code, response.status, validDetails ? details : undefined)
        }
        throw new ApiError('La API devolvió un error inválido.', 'INVALID_RESPONSE', response.status)
      }
      if (!isResponse(payload)) {
        throw new ApiError('La API devolvió una respuesta inválida.', 'INVALID_RESPONSE', response.status)
      }
      return payload
    },
  }
}

export const api = createApiClient(import.meta.env?.VITE_API_BASE_URL)
