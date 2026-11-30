import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Server } from 'node:http'
import { createApp } from '../../../backend/src/app.ts'
import { readApiMode } from '../../../backend/src/config.ts'
import { createApiClient, ApiError } from '../../src/api/client.ts'
import { createAuthApi } from '../../src/api/auth.ts'

let server: Server
let base: string

before(async () => {
  const mode = readApiMode({ API_MODE: 'mock', DATABASE_URL: '' })
  server = await new Promise<Server>((resolve, reject) => {
    const listener = createApp({ corsOrigin: 'http://localhost:5173' }, undefined, mode)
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

test('el cliente consume identidad y errores del backend mock real', async () => {
  const auth = createAuthApi(createApiClient(base))
  const input = {
    nombre: 'Ana', apellido: 'Prueba', email: 'integracion@ejemplo.invalid',
    password: 'ClaveFicticia1', fecha_nacimiento: '1995-04-10',
  }
  const registered = await auth.register(input)
  assert.equal(registered.usuario.email, input.email)
  assert.deepEqual(registered.usuario.roles, ['paciente'])
  assert.equal(registered.paciente.usuario_id, registered.usuario.id)
  assert.equal(registered.paciente.fecha_nacimiento, input.fecha_nacimiento)
  await assert.rejects(auth.register(input), (error) =>
    error instanceof ApiError && error.status === 409 && error.code === 'CONFLICT')
  await assert.rejects(auth.login(input.email, 'incorrecta'), (error) =>
    error instanceof ApiError && error.status === 401 && error.code === 'UNAUTHENTICATED')

  const session = await auth.login(input.email, input.password)
  assert.equal(session.token_type, 'Bearer')
  assert.equal(session.expires_in, 3600)
  assert.equal((await auth.getMe(session.access_token)).id, registered.usuario.id)
  const updated = await auth.updateMe(session.access_token, { nombre: 'Anita', telefono: '12345' })
  assert.equal(updated.nombre, 'Anita')
  assert.equal(updated.telefono, '12345')
  assert.equal((await auth.updateMe(session.access_token, { telefono: null })).telefono, null)
  assert.equal((await auth.getMe(session.access_token)).nombre, 'Anita')

  const recovery = await auth.requestRecovery(input.email)
  assert.equal(await auth.requestRecovery('inexistente@ejemplo.invalid'), recovery)
  assert.match(recovery, /Si la cuenta existe/)
  await assert.rejects(auth.resetPassword('x'.repeat(43), 'NuevaClave123'), (error) =>
    error instanceof ApiError && error.status === 400 && error.code === 'VALIDATION_ERROR')
})

test('respuestas HTTP respetan estados, Location y forma de error', async () => {
  const headers = { 'Content-Type': 'application/json' }
  const response = await fetch(`${base}/auth/registro`, {
    method: 'POST', headers,
    body: JSON.stringify({ nombre: 'Sol', apellido: 'Prueba', email: 'sol@ejemplo.invalid', password: 'ClaveFicticia1' }),
  })
  assert.equal(response.status, 201)
  const created = await response.json()
  assert.equal(response.headers.get('location'), `/api/v1/pacientes/${created.data.paciente.id}`)
  assert.equal(created.data.paciente.usuario_id, created.data.usuario.id)
  const recovery = await fetch(`${base}/auth/recuperacion`, {
    method: 'POST', headers, body: JSON.stringify({ email: 'sol@ejemplo.invalid' }),
  })
  assert.equal(recovery.status, 202)
  const recoveryBody = await recovery.json()
  assert.deepEqual(Object.keys(recoveryBody), ['data'])
  assert.deepEqual(Object.keys(recoveryBody.data), ['message'])
  const denied = await fetch(`${base}/me`)
  assert.equal(denied.status, 401)
  const deniedBody = await denied.json()
  assert.equal(deniedBody.error.code, 'UNAUTHENTICATED')
  assert.equal(typeof deniedBody.error.message, 'string')
})

test('el correo se normaliza al registrar y se evita duplicar la identidad', async () => {
  const auth = createAuthApi(createApiClient(base))
  const input = {
    nombre: 'Correo', apellido: 'Prueba', email: '  Normalizado@Ejemplo.Invalid  ', password: 'ClaveFicticia1',
  }
  const registered = await auth.register(input)
  assert.equal(registered.usuario.email, 'normalizado@ejemplo.invalid')
  assert.equal((await auth.login('NORMALIZADO@EJEMPLO.INVALID', input.password)).usuario.id, registered.usuario.id)
  await assert.rejects(auth.register({ ...input, email: 'normalizado@ejemplo.invalid' }), (error) =>
    error instanceof ApiError && error.status === 409 && error.code === 'CONFLICT')
})

test('el frontend completa recuperación y cambio de contraseña con el buzón mock', async () => {
  const auth = createAuthApi(createApiClient(base))
  const email = 'recuperacion-frontend@ejemplo.invalid'
  await auth.register({
    nombre: 'Recuperación', apellido: 'Frontend', email, password: 'ClaveFicticia1',
  })
  const message = await auth.requestRecovery(email)
  assert.match(message, /Si la cuenta existe/)
  const delivery = await auth.getMockRecoveryEmail(email)
  assert.ok(Date.parse(delivery.expires_at) > Date.now())

  assert.match(await auth.resetPassword(delivery.token, 'NuevaClave123'), /se restableció/)
  await assert.rejects(auth.resetPassword(delivery.token, 'OtraClave123'), (error) =>
    error instanceof ApiError && error.status === 400 && error.code === 'VALIDATION_ERROR')
  await assert.rejects(auth.login(email, 'ClaveFicticia1'), (error) =>
    error instanceof ApiError && error.status === 401)
  assert.equal((await auth.login(email, 'NuevaClave123')).usuario.email, email)
})
