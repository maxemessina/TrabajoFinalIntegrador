import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAuthApi } from '../src/api/auth.ts'
import type { User } from '../src/api/auth.ts'
import { ApiError, createApiClient } from '../src/api/client.ts'
import { passwordError, profileChanges } from '../src/auth/validation.ts'

const user: User = {
  id: 'user-id', nombre: 'Ana', apellido: 'Ejemplo', email: 'ana@example.com',
  telefono: null, estado: 'activo', roles: ['paciente'],
  creado_en: '2026-11-23T12:00:00Z', actualizado_en: '2026-11-23T12:00:00Z',
}
const patient = {
  id: 'patient-id', usuario_id: 'user-id', nombre: 'Ana', apellido: 'Ejemplo',
  fecha_nacimiento: null, activo: true,
  creado_en: '2026-11-23T12:00:00Z', actualizado_en: '2026-11-23T12:00:00Z',
}

test('login y perfil conservan las respuestas y autorización del contrato', async () => {
  const auth = createAuthApi(createApiClient('https://mock.example/api/v1', async (url, init) => {
    if (url === 'https://mock.example/api/v1/auth/login') {
      assert.deepEqual(JSON.parse(String(init?.body)), { email: 'ana@example.com', password: 'ejemplo-ficticio' })
      return Response.json({ data: { access_token: 'token-ficticio', token_type: 'Bearer', expires_in: 3600, usuario: user } })
    }
    assert.equal(url, 'https://mock.example/api/v1/me')
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer token-ficticio')
    return Response.json({ data: user })
  }))
  assert.equal((await auth.login('ana@example.com', 'ejemplo-ficticio')).access_token, 'token-ficticio')
  assert.deepEqual(await auth.getMe('token-ficticio'), user)
})

test('edición de perfil envía PATCH autenticado y valida la respuesta', async () => {
  const updated = { ...user, nombre: 'Anita', telefono: null }
  const auth = createAuthApi(createApiClient('https://mock.example/api/v1', async (url, init) => {
    assert.equal(url, 'https://mock.example/api/v1/me')
    assert.equal(init?.method, 'PATCH')
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer token-ficticio')
    assert.deepEqual(JSON.parse(String(init?.body)), { nombre: 'Anita', telefono: null })
    return Response.json({ data: updated })
  }))
  assert.deepEqual(await auth.updateMe('token-ficticio', { nombre: 'Anita', telefono: null }), updated)
  const invalid = createAuthApi(createApiClient('https://mock.example/api/v1', async () =>
    Response.json({ data: { nombre: 'Anita' } })))
  await assert.rejects(invalid.updateMe('token-ficticio', { nombre: 'Anita' }), (error) =>
    error instanceof ApiError && error.code === 'INVALID_RESPONSE')
})

test('cambios de perfil solo incluyen campos modificados y borran teléfono con null', () => {
  const initial = { ...user, telefono: '12345' }
  assert.deepEqual(profileChanges(initial, { nombre: ' Ana ', apellido: 'Ejemplo', telefono: ' 12345 ' }), {})
  assert.deepEqual(profileChanges(initial, { nombre: 'Ana', apellido: 'Ejemplo', telefono: ' ' }), { telefono: null })
  assert.deepEqual(profileChanges(user, { nombre: 'Anita', apellido: 'Ejemplo', telefono: '' }), { nombre: 'Anita' })
})

test('registro envía los campos del contrato y valida usuario y paciente', async () => {
  const input = { nombre: 'Ana', apellido: 'Ejemplo', email: 'ana@example.com', password: 'ejemplo-ficticio' }
  const auth = createAuthApi(createApiClient('https://mock.example/api/v1', async (url, init) => {
    assert.equal(url, 'https://mock.example/api/v1/auth/registro')
    assert.equal(init?.method, 'POST')
    assert.deepEqual(JSON.parse(String(init?.body)), input)
    return Response.json({ data: { usuario: user, paciente: patient } }, { status: 201 })
  }))
  assert.deepEqual(await auth.register(input), { usuario: user, paciente: patient })
})

test('login y registro envían el token CAPTCHA solamente cuando se proporciona', async () => {
  const input = { nombre: 'Ana', apellido: 'Ejemplo', email: 'ana@example.com', password: 'ejemplo-ficticio' }
  const auth = createAuthApi(createApiClient('https://mock.example/api/v1', async (url, init) => {
    const body = JSON.parse(String(init?.body))
    assert.equal(body.captcha_token, 'captcha-ficticio')
    if (url.endsWith('/auth/login')) {
      return Response.json({ data: { access_token: 'token-ficticio', token_type: 'Bearer', expires_in: 3600, usuario: user } })
    }
    return Response.json({ data: { usuario: user, paciente: patient } }, { status: 201 })
  }))
  await auth.login(input.email, input.password, 'captcha-ficticio')
  await auth.register({ ...input, captcha_token: 'captcha-ficticio' })
})

test('registro rechaza respuestas incompletas o vacías', async () => {
  const input = { nombre: 'Ana', apellido: 'Ejemplo', email: 'ana@example.com', password: 'ejemplo-ficticio' }
  for (const response of [Response.json({ data: { usuario: user } }), new Response(null, { status: 204 })]) {
    const auth = createAuthApi(createApiClient('https://mock.example/api/v1', async () => response))
    await assert.rejects(auth.register(input), (error) =>
      error instanceof ApiError && error.code === 'INVALID_RESPONSE')
  }
})

test('registro valida el estado de envío y la verificación utiliza los endpoints correctos', async () => {
  const input = { nombre: 'Ana', apellido: 'Ejemplo', email: 'ana@example.com', password: 'ejemplo-ficticio' }
  const auth = createAuthApi(createApiClient('https://mock.example/api/v1', async (url, init) => {
    const body = JSON.parse(String(init?.body))
    if (url.endsWith('/auth/registro')) {
      return Response.json({ data: { usuario: user, paciente: patient, verificacion: { correo_aceptado: false } } })
    }
    if (url.endsWith('/auth/verificar-correo')) {
      assert.deepEqual(body, { token: 'codigo-ficticio' })
      return Response.json({ data: { message: 'Correo verificado.' } })
    }
    assert.equal(url, 'https://mock.example/api/v1/auth/reenviar-verificacion')
    assert.deepEqual(body, { email: input.email, captcha_token: 'captcha-ficticio' })
    return Response.json({ data: { message: 'Solicitud recibida.' } })
  }))
  assert.equal((await auth.register(input)).verificacion?.correo_aceptado, false)
  assert.equal(await auth.verifyEmail('codigo-ficticio'), 'Correo verificado.')
  assert.equal(await auth.resendVerification(input.email, 'captcha-ficticio'), 'Solicitud recibida.')
  const invalid = createAuthApi(createApiClient('https://mock.example/api/v1', async () =>
    Response.json({ data: { usuario: user, paciente: patient, verificacion: { correo_aceptado: 'si' } } })))
  await assert.rejects(invalid.register(input), (error) => error instanceof ApiError && error.code === 'INVALID_RESPONSE')
})

test('recuperación y restablecimiento envían el contrato y conservan el mensaje', async () => {
  const auth = createAuthApi(createApiClient('https://mock.example/api/v1', async (url, init) => {
    assert.equal(init?.method, 'POST')
    if (url === 'https://mock.example/api/v1/auth/recuperacion') {
      assert.deepEqual(JSON.parse(String(init?.body)), { email: 'ana@example.com' })
      return Response.json({ data: { message: 'Si la cuenta existe, recibirá instrucciones.' } }, { status: 202 })
    }
    assert.equal(url, 'https://mock.example/api/v1/auth/restablecimiento')
    assert.deepEqual(JSON.parse(String(init?.body)), { token: 'token-ficticio', password: 'nueva-clave-ficticia' })
    return Response.json({ data: { message: 'Contraseña restablecida.' } })
  }))
  assert.equal(await auth.requestRecovery('ana@example.com'), 'Si la cuenta existe, recibirá instrucciones.')
  assert.equal(await auth.resetPassword('token-ficticio', 'nueva-clave-ficticia'), 'Contraseña restablecida.')
})

test('el buzón simulado valida y recupera las instrucciones sin alterar el contrato de recuperación', async () => {
  const token = 'a'.repeat(43)
  const auth = createAuthApi(createApiClient('https://mock.example/api/v1', async (url, init) => {
    assert.equal(init?.method, 'GET')
    assert.equal(url, 'https://mock.example/api/v1/mock/buzon/recuperacion?email=ana%40ejemplo.invalid')
    return Response.json({ data: { token, expires_at: '2026-11-30T00:00:00.000Z' } })
  }))
  assert.deepEqual(await auth.getMockRecoveryEmail('ana@ejemplo.invalid'), {
    token, expires_at: '2026-11-30T00:00:00.000Z',
  })

  const invalid = createAuthApi(createApiClient('https://mock.example/api/v1', async () =>
    Response.json({ data: { token: 'corto', expires_at: 'fecha-invalida' } })))
  await assert.rejects(invalid.getMockRecoveryEmail('ana@ejemplo.invalid'), (error) =>
    error instanceof ApiError && error.code === 'INVALID_RESPONSE')
})

test('restablecimiento comunica errores del servidor sin simular éxito', async () => {
  const auth = createAuthApi(createApiClient('https://mock.example/api/v1', async () =>
    Response.json({ error: { code: 'VALIDATION_ERROR', message: 'Token inválido o expirado' } }, { status: 400 })))
  await assert.rejects(auth.resetPassword('invalido', 'nueva-clave-ficticia'), (error) =>
    error instanceof ApiError && error.status === 400 && error.code === 'VALIDATION_ERROR')
})

test('validación de contraseña respeta longitud en caracteres y confirmación', () => {
  assert.ok(passwordError('123456789', '123456789'))
  assert.ok(passwordError('a'.repeat(129), 'a'.repeat(129)))
  assert.ok(passwordError('1234567890', 'distinta'))
  assert.equal(passwordError('🔒'.repeat(10), '🔒'.repeat(10)), null)
  assert.equal(passwordError('1234567890', '1234567890'), null)
})
