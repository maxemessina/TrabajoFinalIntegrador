import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Server } from 'node:http'
import { createApp } from '../../../backend/src/app.ts'
import { createApiClient, ApiError } from '../../src/api/client.ts'
import { createAuthApi } from '../../src/api/auth.ts'
import { createPatientsApi } from '../../src/api/patients.ts'
import type { PatientListQuery } from '../../src/api/patients.ts'

let server: Server
let base: string
const query: PatientListQuery = { q: '', activo: '', sortBy: 'apellido', order: 'asc', page: 1, limit: 5 }

before(async () => {
  server = await new Promise<Server>((resolve, reject) => {
    const listener = createApp({ corsOrigin: 'http://localhost:5173' }, undefined, 'mock')
      .listen(0, '127.0.0.1', () => resolve(listener))
    listener.on('error', reject)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('El servidor mock no tiene puerto TCP')
  base = `http://127.0.0.1:${address.port}/api/v1`
})

after(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
})

test('listado usa filtros, orden, paginación y alcance de la API mock', async () => {
  const client = createApiClient(base)
  const auth = createAuthApi(client)
  const patients = createPatientsApi(client)
  for (let index = 0; index < 7; index++) {
    await auth.register({
      nombre: `Ejemplo ${index}`, apellido: 'Prueba', email: `listado${index}@ejemplo.invalid`, password: 'ClaveFicticia1',
    })
  }
  const admin = await auth.login('admin@ejemplo.invalid', 'Demo123456')
  const first = await patients.list(admin.access_token, { ...query, q: ' prueba ', activo: 'true', sortBy: 'nombre', order: 'desc' })
  assert.equal(first.meta.total, 7)
  assert.equal(first.meta.totalPages, 2)
  assert.deepEqual(first.data.map((patient) => patient.nombre), ['Ejemplo 6', 'Ejemplo 5', 'Ejemplo 4', 'Ejemplo 3', 'Ejemplo 2'])
  const second = await patients.list(admin.access_token, { ...query, q: 'prueba', activo: 'true', sortBy: 'nombre', order: 'desc', page: 2 })
  assert.deepEqual(second.data.map((patient) => patient.nombre), ['Ejemplo 1', 'Ejemplo 0'])
  const empty = await patients.list(admin.access_token, { ...query, q: 'sin coincidencias' })
  assert.equal(empty.meta.total, 0)
  assert.equal(empty.meta.totalPages, 0)
  assert.deepEqual(empty.data, [])
  const inactive = await patients.list(admin.access_token, { ...query, activo: 'false' })
  assert.equal(inactive.meta.total, 0)
  const patient = await auth.login('listado0@ejemplo.invalid', 'ClaveFicticia1')
  const own = await patients.list(patient.access_token, query)
  assert.equal(own.meta.total, 1)
  assert.equal(own.data[0]?.usuario_id, patient.usuario.id)
  await assert.rejects(patients.list('token-invalido', query), (error) =>
    error instanceof ApiError && error.status === 401)
})

test('el cliente rechaza respuestas de listado inválidas', async () => {
  const client = createApiClient(base, async () => new Response(JSON.stringify({
    data: [], meta: { page: 1, limit: 5, total: 7, totalPages: 0 },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  await assert.rejects(createPatientsApi(client).list('token', query), (error) =>
    error instanceof ApiError && error.code === 'INVALID_RESPONSE')
})
