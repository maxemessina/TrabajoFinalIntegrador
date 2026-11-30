import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Server } from 'node:http'
import { createApp } from '../../../backend/src/app.ts'
import { createApiClient, ApiError } from '../../src/api/client.ts'
import { createAuthApi } from '../../src/api/auth.ts'
import { createPatientsApi } from '../../src/api/patients.ts'
import { createUsersApi } from '../../src/api/users.ts'
import { collectPatientsForExport } from '../../src/patients/export-patients.ts'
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

test('detalle, edición y baja respetan el contrato y el alcance de la sesión', async () => {
  const client = createApiClient(base)
  const auth = createAuthApi(client)
  const patients = createPatientsApi(client)
  const users = createUsersApi(client)
  const admin = await auth.login('admin@ejemplo.invalid', 'Demo123456')
  const registered = await users.createPatient(admin.access_token, {
    nombre: 'Detalle', apellido: 'Prueba', email: 'detalle@ejemplo.invalid',
    password: 'ClaveFicticia1', fecha_nacimiento: '1990-01-02',
  })
  await assert.rejects(users.createPatient(admin.access_token, {
    nombre: 'Duplicado', apellido: 'Prueba', email: 'detalle@ejemplo.invalid', password: 'ClaveFicticia1',
  }), (error) => error instanceof ApiError && error.status === 409)
  const patient = await auth.login('detalle@ejemplo.invalid', 'ClaveFicticia1')
  const patientList = await patients.list(patient.access_token, query)
  const patientId = patientList.data[0]?.id
  assert.ok(patientId)
  assert.equal(registered.id, patient.usuario.id)
  assert.equal((await patients.get(admin.access_token, patientId)).usuario_id, patient.usuario.id)
  assert.equal((await patients.updateBirthDate(patient.access_token, patientId, null)).fecha_nacimiento, null)
  await assert.rejects(patients.updateBirthDate(patient.access_token, patientId, '2999-01-01'), (error) =>
    error instanceof ApiError && error.status === 400)
  assert.equal((await users.updateName(admin.access_token, patient.usuario.id, { nombre: 'Nombre nuevo', apellido: 'Prueba' })).nombre, 'Nombre nuevo')
  assert.equal((await patients.get(admin.access_token, patientId)).nombre, 'Nombre nuevo')
  await assert.rejects(users.createPatient(patient.access_token, {
    nombre: 'No', apellido: 'Permitido', email: 'denegado@ejemplo.invalid', password: 'ClaveFicticia1',
  }), (error) => error instanceof ApiError && error.status === 403)
  await assert.rejects(users.updateName(patient.access_token, patient.usuario.id, { nombre: 'No', apellido: 'Permitido' }), (error) =>
    error instanceof ApiError && error.status === 403)
  await assert.rejects(patients.remove(patient.access_token, patientId), (error) =>
    error instanceof ApiError && error.status === 403)
  await patients.remove(admin.access_token, patientId)
  assert.equal((await patients.get(admin.access_token, patientId)).activo, false)
  await assert.rejects(auth.login('detalle@ejemplo.invalid', 'ClaveFicticia1'), (error) =>
    error instanceof ApiError && error.status === 401)
})

test('IDs inexistentes o fuera del alcance no exponen perfiles y el formato inválido se rechaza', async () => {
  const client = createApiClient(base)
  const auth = createAuthApi(client)
  const patients = createPatientsApi(client)
  const admin = await auth.login('admin@ejemplo.invalid', 'Demo123456')
  const professional = await auth.login('profesional@ejemplo.invalid', 'Demo123456')
  const first = await auth.register({
    nombre: 'Primero', apellido: 'Aislamiento', email: 'aislamiento1@ejemplo.invalid', password: 'ClaveFicticia1',
  })
  const second = await auth.register({
    nombre: 'Segundo', apellido: 'Aislamiento', email: 'aislamiento2@ejemplo.invalid', password: 'ClaveFicticia1',
  })
  const patient = await auth.login('aislamiento1@ejemplo.invalid', 'ClaveFicticia1')
  const missing = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  const notFound = (error: unknown) => error instanceof ApiError && error.status === 404 && error.code === 'NOT_FOUND'

  await assert.rejects(patients.get(admin.access_token, missing), notFound)
  await assert.rejects(patients.updateBirthDate(admin.access_token, missing, null), notFound)
  await assert.rejects(patients.remove(admin.access_token, missing), notFound)
  await assert.rejects(patients.create(admin.access_token, missing), notFound)
  await assert.rejects(patients.get(admin.access_token, 'no-es-uuid'), (error) =>
    error instanceof ApiError && error.status === 400 && error.code === 'VALIDATION_ERROR')
  assert.equal((await patients.get(patient.access_token, first.paciente.id)).usuario_id, first.usuario.id)
  await assert.rejects(patients.get(patient.access_token, second.paciente.id), notFound)
  await assert.rejects(patients.updateBirthDate(patient.access_token, second.paciente.id, null), notFound)
  await assert.rejects(patients.get(professional.access_token, second.paciente.id), notFound)
  assert.deepEqual((await patients.list(patient.access_token, { ...query, q: 'Aislamiento' })).data.map((item) => item.id),
    [first.paciente.id])
})

test('alta para usuario existente y reactivación conservan la fecha omitida', async () => {
  const client = createApiClient(base)
  const auth = createAuthApi(client)
  const patients = createPatientsApi(client)
  const admin = await auth.login('admin@ejemplo.invalid', 'Demo123456')
  const professional = await auth.login('profesional@ejemplo.invalid', 'Demo123456')
  const created = await patients.create(admin.access_token, professional.usuario.id, '1980-03-04')
  assert.deepEqual((await auth.getMe(professional.access_token)).roles, ['profesional', 'paciente'])
  await assert.rejects(patients.create(admin.access_token, professional.usuario.id), (error) =>
    error instanceof ApiError && error.status === 409)
  await patients.remove(admin.access_token, created.id)
  assert.deepEqual((await auth.getMe(professional.access_token)).roles, ['profesional'])
  const restored = await patients.create(admin.access_token, professional.usuario.id)
  assert.equal(restored.id, created.id)
  assert.equal(restored.fecha_nacimiento, '1980-03-04')
  assert.equal(restored.activo, true)
  assert.deepEqual((await auth.getMe(professional.access_token)).roles, ['profesional', 'paciente'])
})

test('exportación recorre todas las páginas filtradas y conserva el alcance de la identidad', async () => {
  const client = createApiClient(base)
  const auth = createAuthApi(client)
  const patients = createPatientsApi(client)
  await Promise.all(Array.from({ length: 103 }, (_, index) => auth.register({
    nombre: `Exportable ${String(index).padStart(3, '0')}`,
    apellido: 'Prueba', email: `export${index}@ejemplo.invalid`, password: 'ClaveFicticia1',
  })))
  const admin = await auth.login('admin@ejemplo.invalid', 'Demo123456')
  const filtered = { ...query, q: 'Exportable', activo: 'true' as const, sortBy: 'nombre' as const, order: 'desc' as const, page: 2 }
  const visible = await patients.list(admin.access_token, filtered)
  assert.equal(visible.meta.total, 103)
  const exported = await collectPatientsForExport(patients, admin.access_token, filtered, visible.meta.total)
  assert.equal(exported.length, 103)
  assert.equal(exported[0]?.nombre, 'Exportable 102')
  assert.equal(exported[102]?.nombre, 'Exportable 000')
  assert.equal(new Set(exported.map((patient) => patient.id)).size, 103)
  await assert.rejects(collectPatientsForExport(patients, admin.access_token, filtered, 102), (error) =>
    error instanceof ApiError && error.code === 'EXPORT_RESULTS_CHANGED')
  const patient = await auth.login('export0@ejemplo.invalid', 'ClaveFicticia1')
  const own = await collectPatientsForExport(patients, patient.access_token, filtered, 1)
  assert.equal(own.length, 1)
  assert.equal(own[0]?.usuario_id, patient.usuario.id)
})
