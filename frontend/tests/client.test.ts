import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ApiError, createApiClient, isRecord } from '../src/api/client.ts'

const isData = (value: unknown): value is { data: unknown } =>
  isRecord(value) && 'data' in value

test('sin URL configurada no se envían peticiones', async () => {
  let called = false
  const client = createApiClient(undefined, async () => {
    called = true
    throw new Error('No debería llamarse')
  })
  await assert.rejects(client.request('/auth/login', isData), (error) =>
    error instanceof ApiError && error.code === 'API_NOT_CONFIGURED')
  assert.equal(called, false)
})

test('envía JSON y autorización y conserva la respuesta completa', async () => {
  const client = createApiClient('https://mock.example/api/v1/', async (url, init) => {
    assert.equal(url, 'https://mock.example/api/v1/pacientes')
    assert.equal(init?.method, 'POST')
    const headers = new Headers(init?.headers)
    assert.equal(headers.get('accept'), 'application/json')
    assert.equal(headers.get('content-type'), 'application/json')
    assert.equal(headers.get('authorization'), 'Bearer token-ficticio')
    assert.equal(init?.body, JSON.stringify({ nombre: 'Ana' }))
    assert.equal(init?.credentials, 'omit')
    return Response.json({ data: [], meta: { page: 1, total: 0 } })
  })
  assert.deepEqual(await client.request('/pacientes', isData, {
    method: 'POST', token: 'token-ficticio', body: { nombre: 'Ana' },
  }), { data: [], meta: { page: 1, total: 0 } })
})

test('expone errores del contrato y rechaza respuestas inválidas', async () => {
  const client = createApiClient('https://mock.example/api/v1', async () =>
    Response.json({ error: { code: 'VALIDATION_ERROR', message: 'Datos inválidos', details: [{ field: 'email', message: 'Inválido' }] } }, { status: 400 }))
  await assert.rejects(client.request('/auth/login', isData), (error) =>
    error instanceof ApiError && error.status === 400 &&
    error.code === 'VALIDATION_ERROR' && error.details?.[0]?.field === 'email')

  const invalid = createApiClient('https://mock.example/api/v1', async () => Response.json({ unexpected: true }))
  await assert.rejects(invalid.request('/me', isData), (error) =>
    error instanceof ApiError && error.code === 'INVALID_RESPONSE')
})

test('maneja 204 y errores de conexión sin inventar resultados', async () => {
  const empty = createApiClient('https://mock.example/api/v1', async () => new Response(null, { status: 204 }))
  assert.equal(await empty.request('/pacientes/1', isData, { method: 'DELETE' }), null)

  const offline = createApiClient('https://mock.example/api/v1', async () => { throw new TypeError('network') })
  await assert.rejects(offline.request('/me', isData), (error) =>
    error instanceof ApiError && error.code === 'NETWORK_ERROR')
})
