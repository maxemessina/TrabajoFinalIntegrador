import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import type { Server } from 'node:http'
import { strFromU8, unzipSync } from 'fflate'
import { createApp } from '../../../backend/src/app.ts'
import { createDatabase, readDatabaseUrl } from '../../../backend/src/database/connection.ts'
import { runMigrations } from '../../../backend/src/database/migrator.ts'
import { seedIntegracion } from '../../../backend/src/database/seeders/integracion.ts'
import { HttpError } from '../../../backend/src/http-error.ts'
import { ApiError, createApiClient } from '../../src/api/client.ts'
import { createAuthApi } from '../../src/api/auth.ts'
import { createPatientsApi } from '../../src/api/patients.ts'
import { createUsersApi } from '../../src/api/users.ts'
import { buildPatientWorkbook, collectPatientsForExport } from '../../src/patients/export-patients.ts'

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
  await assert.rejects(patients.list('token-invalido', query),
    (error) => error instanceof ApiError && error.status === 401)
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
  await assert.rejects(patients.updateBirthDate(patient.access_token, newPatientProfile.id, '1990-01-02'),
    (error) => error instanceof ApiError && error.status === 404)
  await assert.rejects(patients.updateBirthDate(first.access_token, patientId, '1990-01-02'),
    (error) => error instanceof ApiError && error.status === 403)
  await assert.rejects(patients.remove(newPatient.access_token, newPatientProfile.id),
    (error) => error instanceof ApiError && error.status === 403)
  await assert.rejects(patients.updateBirthDate(admin.access_token, newPatientProfile.id, '2999-01-01'),
    (error) => error instanceof ApiError && error.status === 400)
  assert.equal((await patients.updateBirthDate(admin.access_token, newPatientProfile.id, '1990-01-02')).fecha_nacimiento, '1990-01-02')

  assert.equal((await auth.updateMe(patient.access_token, { nombre: 'Cambio persistente' })).nombre, 'Cambio persistente')
  await stopServer()
  await startServer()
  const restartedClient = createApiClient(base)
  const restartedAuth = createAuthApi(restartedClient)
  const restartedPatients = createPatientsApi(restartedClient)
  assert.equal((await restartedAuth.getMe(patient.access_token)).nombre, 'Cambio persistente')
  assert.equal((await restartedAuth.login(created.email, password)).usuario.id, created.id)
  assert.equal((await restartedPatients.get(admin.access_token, newPatientProfile.id)).fecha_nacimiento, '1990-01-02')
  await restartedPatients.remove(admin.access_token, newPatientProfile.id)
  await stopServer()
  await startServer()
  const afterRemoval = createApiClient(base)
  assert.equal((await createPatientsApi(afterRemoval).get(admin.access_token, newPatientProfile.id)).activo, false)
  await assert.rejects(createAuthApi(afterRemoval).login(created.email, password),
    (error) => error instanceof ApiError && error.status === 401)
})

test('búsqueda, paginación y XLSX completo respetan filtros y permisos con PostgreSQL', async () => {
  await database.query(`
    INSERT INTO usuarios (id, nombre, apellido, email, password_hash, estado)
    SELECT gen_random_uuid(), 'Exportable ' || lpad(n::text, 3, '0'), 'LoteExportacion',
      'exportable' || n || '@ejemplo.invalid', 'hash-ficticio',
      CASE WHEN n = 102 THEN 'inactivo' ELSE 'activo' END
    FROM generate_series(0, 102) AS n
  `)
  await database.query(`
    INSERT INTO pacientes (id, usuario_id)
    SELECT gen_random_uuid(), id FROM usuarios WHERE apellido = 'LoteExportacion'
  `)
  await database.query(`
    INSERT INTO usuario_roles (usuario_id, rol_id)
    SELECT usuarios.id, roles.id FROM usuarios CROSS JOIN roles
    WHERE usuarios.apellido = 'LoteExportacion' AND roles.codigo = 'paciente'
  `)

  const client = createApiClient(base)
  const auth = createAuthApi(client)
  const patients = createPatientsApi(client)
  const admin = await auth.login('integracion.admin@ejemplo.invalid', password)
  const professional = await auth.login('integracion.profesional1@ejemplo.invalid', password)
  const query = { q: 'exportable', activo: 'true', sortBy: 'nombre', order: 'desc', page: 2, limit: 10 } as const
  const visible = await patients.list(admin.access_token, query)
  assert.equal(visible.meta.total, 102)
  assert.equal(visible.meta.totalPages, 11)
  assert.deepEqual(visible.data.map((item) => item.nombre), Array.from({ length: 10 }, (_, index) =>
    `Exportable ${String(91 - index).padStart(3, '0')}`))
  assert.equal((await patients.list(professional.access_token, query)).meta.total, 0)
  const inactive = await patients.list(admin.access_token, { ...query, activo: 'false', page: 1 })
  assert.equal(inactive.meta.total, 1)
  assert.equal(inactive.data[0]?.nombre, 'Exportable 102')
  assert.equal((await patients.list(admin.access_token, { ...query, q: '%', page: 1 })).meta.total, 0)

  const exported = await collectPatientsForExport(patients, admin.access_token, query, visible.meta.total)
  assert.equal(exported.length, 102)
  assert.equal(exported[0]?.nombre, 'Exportable 101')
  assert.equal(exported[101]?.nombre, 'Exportable 000')
  assert.equal(new Set(exported.map((item) => item.id)).size, 102)
  const workbook = await buildPatientWorkbook(exported, query)
  const files = unzipSync(new Uint8Array(await workbook.arrayBuffer()))
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml'])
  const strings = strFromU8(files['xl/sharedStrings.xml'])
  assert.equal((sheet.match(/<row /g) ?? []).length, 109)
  assert.match(strings, /Exportable 101/)
  assert.match(strings, /Exportable 000/)
  assert.doesNotMatch(strings, /Exportable 102/)
})

test('clientes de identidad envían CAPTCHA a la API persistente cuando está habilitado', async () => {
  const used = new Set<string>()
  const protectedApp = createApp(
    { corsOrigin: 'http://127.0.0.1:5175' },
    {
      database, jwtSecret: 'test-secret-with-more-than-32-random-looking-bytes',
      captchaVerifier: {
        async verify(token) {
          if (!['captcha-registro', 'captcha-login'].includes(token) || used.has(token)) {
            throw new HttpError(400, 'VALIDATION_ERROR', 'CAPTCHA inválido')
          }
          used.add(token)
        },
      },
    },
  )
  const listener = await new Promise<Server>((resolve, reject) => {
    const instance = protectedApp.listen(0, '127.0.0.1', () => resolve(instance))
    instance.on('error', reject)
  })
  try {
    const address = listener.address()
    if (!address || typeof address === 'string') throw new Error('La API no tiene un puerto TCP')
    const auth = createAuthApi(createApiClient(`http://127.0.0.1:${address.port}/api/v1`))
    const input = {
      nombre: 'Captcha', apellido: 'Prueba', email: 'captcha@ejemplo.invalid', password,
    }
    await assert.rejects(auth.register(input), (error) => error instanceof ApiError && error.status === 400)
    await auth.register({ ...input, captcha_token: 'captcha-registro' })
    await assert.rejects(auth.login(input.email, password, 'captcha-registro'),
      (error) => error instanceof ApiError && error.status === 400)
    assert.equal((await auth.login(input.email, password, 'captcha-login')).usuario.email, input.email)
    await assert.rejects(auth.login(input.email, password, 'captcha-login'),
      (error) => error instanceof ApiError && error.status === 400)
  } finally {
    await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()))
  }
})

test('el cliente completa registro y verificación con la API persistente protegida', async () => {
  const deliveries: string[] = []
  const used = new Set<string>()
  const app = createApp({ corsOrigin: 'http://127.0.0.1:5175' }, {
    database, jwtSecret: 'test-secret-with-more-than-32-random-looking-bytes', requireEmailVerification: true,
    verificationSender: { async sendEmailVerification(message) { deliveries.push(message.token) } },
    captchaVerifier: {
      async verify(token) {
        if (!token.startsWith('captcha-') || used.has(token)) throw new HttpError(400, 'VALIDATION_ERROR', 'CAPTCHA inválido')
        used.add(token)
      },
    },
  })
  const listener = await new Promise<Server>((resolve, reject) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance))
    instance.on('error', reject)
  })
  try {
    const address = listener.address()
    if (!address || typeof address === 'string') throw new Error('La API no tiene un puerto TCP')
    const auth = createAuthApi(createApiClient(`http://127.0.0.1:${address.port}/api/v1`))
    const input = {
      nombre: 'Verificación', apellido: 'Cliente', email: 'verificacion@ejemplo.invalid', password,
    }
    const registration = await auth.register({ ...input, captcha_token: 'captcha-registro' })
    assert.equal(registration.verificacion?.correo_aceptado, true)
    await assert.rejects(auth.login(input.email, password, 'captcha-login-pendiente'),
      (error) => error instanceof ApiError && error.status === 401)
    await auth.resendVerification(input.email, 'captcha-reenvio')
    assert.equal(deliveries.length, 2)
    await assert.rejects(auth.verifyEmail(deliveries[0] ?? ''),
      (error) => error instanceof ApiError && error.status === 400)
    await auth.verifyEmail(deliveries[1] ?? '')
    await assert.rejects(auth.verifyEmail(deliveries[1] ?? ''),
      (error) => error instanceof ApiError && error.status === 400)
    assert.equal((await auth.login(input.email, password, 'captcha-login-confirmado')).usuario.email, input.email)
  } finally {
    await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()))
  }
})
