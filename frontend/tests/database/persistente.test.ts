import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import type { Server } from 'node:http'
import { createApp } from '../../../backend/src/app.ts'
import { createDatabase, readDatabaseUrl } from '../../../backend/src/database/connection.ts'
import { runMigrations } from '../../../backend/src/database/migrator.ts'
import { seedIntegracion } from '../../../backend/src/database/seeders/integracion.ts'
import { ApiError, createApiClient } from '../../src/api/client.ts'
import { createAuthApi } from '../../src/api/auth.ts'
import { createPatientsApi } from '../../src/api/patients.ts'
import { createUsersApi } from '../../src/api/users.ts'

if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL debe apuntar a una base exclusiva para pruebas')
const databaseUrl = readDatabaseUrl({ DATABASE_URL: process.env.TEST_DATABASE_URL })
const schema = `frontend_test_${randomUUID().replaceAll('-', '')}`
const scopedUrl = new URL(databaseUrl)
scopedUrl.searchParams.set('options', `-c search_path=${schema},public`)
const adminDatabase = createDatabase(databaseUrl)
const database = createDatabase(scopedUrl.toString())
const password = 'password-ficticia-de-prueba'
let schemaCreated = false
let server: Server | undefined
let base = ''

async function startServer() {
  server = await new Promise<Server>((resolve, reject) => {
    const listener = createApp(
      { corsOrigin: 'http://127.0.0.1:5175' },
      { database, jwtSecret: 'test-secret-with-more-than-32-random-looking-bytes' },
    ).listen(0, '127.0.0.1', () => resolve(listener))
    listener.on('error', reject)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('La API no tiene un puerto TCP')
  base = `http://127.0.0.1:${address.port}/api/v1`
}

async function stopServer() {
  if (server) {
    const listener = server
    server = undefined
    await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()))
  }
}

before(async () => {
  await runMigrations(adminDatabase)
  await adminDatabase.query(`CREATE SCHEMA "${schema}"`)
  schemaCreated = true
  await adminDatabase.query(
    `CREATE TABLE "${schema}".schema_migrations (nombre varchar(255) PRIMARY KEY, ejecutada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  )
  await adminDatabase.query(
    `CREATE TABLE "${schema}".schema_seeds (nombre varchar(255) PRIMARY KEY, ejecutada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  )
  await runMigrations(database)
  await database.transaction((transaction) => seedIntegracion(database, transaction, password))
  await startServer()
})

after(async () => {
  try {
    await stopServer()
    await database.close()
    if (schemaCreated) await adminDatabase.query(`DROP SCHEMA "${schema}" CASCADE`)
  } finally {
    await adminDatabase.close()
  }
})

test('los clientes del frontend respetan identidad, perfiles y permisos de PostgreSQL', async () => {
  const client = createApiClient(base)
  const auth = createAuthApi(client)
  const patients = createPatientsApi(client)
  const users = createUsersApi(client)
  const patient = await auth.login('integracion.paciente@ejemplo.invalid', password)
  const admin = await auth.login('integracion.admin@ejemplo.invalid', password)
  const first = await auth.login('integracion.profesional1@ejemplo.invalid', password)
  const second = await auth.login('integracion.profesional2@ejemplo.invalid', password)
  assert.deepEqual(patient.usuario.roles, ['paciente'])
  assert.deepEqual(admin.usuario.roles, ['administrador'])
  assert.deepEqual(first.usuario.roles, ['profesional'])
  assert.deepEqual(second.usuario.roles, ['profesional'])
  await assert.rejects(auth.login(patient.usuario.email, 'clave-equivocada'), (error) =>
    error instanceof ApiError && error.status === 401 && error.code === 'UNAUTHENTICATED')

  const query = { q: '', activo: '', sortBy: 'apellido', order: 'asc', page: 1, limit: 10 } as const
  const own = await patients.list(patient.access_token, query)
  assert.equal(own.data.length, 1)
  const patientId = own.data[0]?.id
  assert.ok(patientId)
  assert.equal(own.data[0]?.usuario_id, patient.usuario.id)
  for (const token of [admin.access_token, first.access_token, second.access_token]) {
    assert.equal((await patients.get(token, patientId)).usuario_id, patient.usuario.id)
  }
  await assert.rejects(users.createPatient(patient.access_token, {
    nombre: 'No', apellido: 'Permitido', email: 'no-permitido@ejemplo.invalid', password,
  }), (error) => error instanceof ApiError && error.status === 403 && error.code === 'FORBIDDEN')

  const created = await users.createPatient(admin.access_token, {
    nombre: 'Paciente', apellido: 'Nuevo', email: 'nuevo@ejemplo.invalid', password,
  })
  assert.equal((await users.updateName(admin.access_token, created.id, { nombre: 'Paciente editado', apellido: 'Nuevo' })).nombre,
    'Paciente editado')
  const newPatient = await auth.login(created.email, password)
  assert.deepEqual(newPatient.usuario.roles, ['paciente'])
  assert.equal((await patients.list(admin.access_token, query)).meta.total, 2)
  const newPatientProfile = (await patients.list(newPatient.access_token, query)).data[0]
  assert.ok(newPatientProfile)
  assert.equal(newPatientProfile.usuario_id, created.id)
  await assert.rejects(patients.get(patient.access_token, newPatientProfile.id),
    (error) => error instanceof ApiError && error.status === 404 && error.code === 'NOT_FOUND')

  assert.equal((await auth.updateMe(patient.access_token, { nombre: 'Cambio persistente' })).nombre, 'Cambio persistente')
  await stopServer()
  await startServer()
  const restartedAuth = createAuthApi(createApiClient(base))
  assert.equal((await restartedAuth.getMe(patient.access_token)).nombre, 'Cambio persistente')
  assert.equal((await restartedAuth.login(created.email, password)).usuario.id, created.id)
})
