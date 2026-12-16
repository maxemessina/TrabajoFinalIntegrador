import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import express from 'express';
import { createApp } from '../../src/app.ts';
import { errorHandler } from '../../src/middleware/errors.ts';
import { createMockAuthRouter } from '../../src/mock/auth.ts';
import type { PasswordResetEmail } from '../../src/services/email.service.ts';

let server: Server;
let base: string;

before(async () => {
  server = await new Promise<Server>((resolve, reject) => {
    const listener = createApp({ corsOrigin: 'http://localhost:5173' }, undefined, 'mock')
      .listen(0, '127.0.0.1', () => resolve(listener));
    listener.on('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('El servidor no tiene puerto TCP');
  base = `http://127.0.0.1:${address.port}/api/v1`;
});

after(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('el perfil mock permite iniciar sesión con cada rol ficticio', async () => {
  for (const [email, role] of [
    ['paciente@ejemplo.invalid', 'paciente'],
    ['profesional@ejemplo.invalid', 'profesional'],
    ['admin@ejemplo.invalid', 'administrador'],
  ]) {
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Demo123456' }),
    });
    assert.equal(response.status, 200);
    const { data } = await response.json();
    assert.equal(data.token_type, 'Bearer');
    assert.equal(data.expires_in, 3600);
    assert.deepEqual(data.usuario.roles, [role]);
    assert.equal(data.usuario.email, email);
    assert.equal('password' in data.usuario, false);
    const me = await fetch(`${base}/me`, { headers: { Authorization: `Bearer ${data.access_token}` } });
    assert.equal(me.status, 200);
    assert.deepEqual((await me.json()).data, data.usuario);
  }
});
test('GET /profesionales/me devuelve el perfil del profesional autenticado y respeta los roles', async () => {
  const login = async (email: string) => {
    const response = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'Demo123456',
      }),
    });

    assert.equal(response.status, 200);

    const { data } = await response.json();
    return data.access_token as string;
  };

  // Sin autenticación
  const unauthorized = await fetch(`${base}/profesionales/me`);
  assert.equal(unauthorized.status, 401);

  // Un paciente no puede consultar el perfil profesional
  const patientToken = await login('paciente@ejemplo.invalid');
  const forbiddenPatient = await fetch(`${base}/profesionales/me`, {
    headers: { Authorization: `Bearer ${patientToken}` },
  });
  assert.equal(forbiddenPatient.status, 403);

  // Un administrador tampoco puede acceder a esta ruta
  const adminToken = await login('admin@ejemplo.invalid');
  const forbiddenAdmin = await fetch(`${base}/profesionales/me`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  assert.equal(forbiddenAdmin.status, 403);

  // El profesional autenticado obtiene su propio perfil
  const professionalToken = await login('profesional@ejemplo.invalid');
  const response = await fetch(`${base}/profesionales/me`, {
    headers: { Authorization: `Bearer ${professionalToken}` },
  });

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.id, '99999999-9999-4999-8999-999999999999');
  assert.equal(data.nombre, 'Profesional');
  assert.equal(data.apellido, 'Demo');
  assert.equal('usuario_id' in data, false);
});

test('perfil mock valida credenciales y permite editar solo el perfil autenticado', async () => {
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'paciente@ejemplo.invalid', password: 'incorrecta' }),
  });
  assert.equal(login.status, 401);
  assert.equal((await fetch(`${base}/me`)).status, 401);
  const successful = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'paciente@ejemplo.invalid', password: 'Demo123456' }),
  });
  const { data } = await successful.json();
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${data.access_token}` };
  const invalid = await fetch(`${base}/me`, {
    method: 'PATCH', headers, body: JSON.stringify({ roles: ['administrador'] }),
  });
  assert.equal(invalid.status, 400);
  const updated = await fetch(`${base}/me`, {
    method: 'PATCH', headers, body: JSON.stringify({ nombre: 'Nuevo nombre', telefono: '123' }),
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).data.nombre, 'Nuevo nombre');
  const me = await fetch(`${base}/me`, { headers });
  assert.equal((await me.json()).data.telefono, '123');
  assert.equal((await fetch(`${base}/me`, { headers: { Authorization: 'Bearer invalido' } })).status, 401);
});

test('el registro simulado crea un paciente con el contrato y permite iniciar sesión', async () => {
  const input = {
    nombre: ' Ana ', apellido: ' Ejemplo ', email: ' ANA@ejemplo.invalid ',
    password: 'ClaveFicticia1', fecha_nacimiento: '1995-04-10',
  };
  const headers = { 'Content-Type': 'application/json' };
  const response = await fetch(`${base}/auth/registro`, {
    method: 'POST', headers, body: JSON.stringify(input),
  });
  assert.equal(response.status, 201);
  const { data } = await response.json();
  assert.equal(response.headers.get('location'), `/api/v1/pacientes/${data.paciente.id}`);
  assert.equal(data.usuario.email, 'ana@ejemplo.invalid');
  assert.equal(data.usuario.nombre, 'Ana');
  assert.deepEqual(data.usuario.roles, ['paciente']);
  assert.equal(data.paciente.usuario_id, data.usuario.id);
  assert.equal(data.paciente.fecha_nacimiento, '1995-04-10');
  assert.equal('password' in data.usuario, false);
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers, body: JSON.stringify({ email: input.email, password: input.password }),
  });
  assert.equal(login.status, 200);
  assert.equal((await login.json()).data.usuario.id, data.usuario.id);
  const duplicate = await fetch(`${base}/auth/registro`, {
    method: 'POST', headers, body: JSON.stringify(input),
  });
  assert.equal(duplicate.status, 409);
  const invalid = await fetch(`${base}/auth/registro`, {
    method: 'POST', headers, body: JSON.stringify({ ...input, roles: ['administrador'] }),
  });
  assert.equal(invalid.status, 400);
  const recovery = await fetch(`${base}/auth/recuperacion`, {
    method: 'POST', headers, body: JSON.stringify({ email: input.email }),
  });
  assert.equal(recovery.status, 202);
  assert.deepEqual(await recovery.json(), {
    data: { message: 'Si la cuenta existe y está activa, intentaremos enviar instrucciones de recuperación.' },
  });
});

test('recuperación mock no revela cuentas y consume el token simulado una sola vez', async (context) => {
  const emails: PasswordResetEmail[] = [];
  const app = express();
  app.use(express.json());
  app.use('/api/v1', createMockAuthRouter({
    sendPasswordReset: async (message) => { emails.push(message); },
  }));
  app.use(errorHandler);
  const isolated = await new Promise<Server>((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.on('error', reject);
  });
  try {
    const address = isolated.address();
    if (!address || typeof address === 'string') throw new Error('El servidor no tiene puerto TCP');
    const url = `http://127.0.0.1:${address.port}/api/v1`;
    const post = (path: string, body: object) => fetch(`${url}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const missing = await post('/auth/recuperacion', { email: 'no-existe@ejemplo.invalid' });
    const existing = await post('/auth/recuperacion', { email: 'PACIENTE@ejemplo.invalid' });
    assert.equal(missing.status, 202);
    assert.equal(existing.status, 202);
    assert.deepEqual(await existing.json(), await missing.json());
    assert.equal(emails.length, 1);
    const first = emails[0];
    if (!first) throw new Error('Se esperaba un correo simulado');
    assert.equal(first.recipient, 'paciente@ejemplo.invalid');
    await post('/auth/recuperacion', { email: 'paciente@ejemplo.invalid' });
    const second = emails[1];
    if (!second) throw new Error('Se esperaba un segundo correo simulado');
    const reset = (token: string) => post('/auth/restablecimiento', { token, password: 'NuevaClave123' });
    assert.equal((await reset(first.token)).status, 400);
    assert.equal((await reset(second.token)).status, 200);
    assert.equal((await reset(second.token)).status, 400);
    assert.equal((await post('/auth/login', {
      email: 'paciente@ejemplo.invalid', password: 'Demo123456',
    })).status, 401);
    assert.equal((await post('/auth/login', {
      email: 'paciente@ejemplo.invalid', password: 'NuevaClave123',
    })).status, 200);
    await post('/auth/recuperacion', { email: 'paciente@ejemplo.invalid' });
    const third = emails[2];
    if (!third) throw new Error('Se esperaba un tercer correo simulado');
    const now = Date.now();
    const clock = context.mock.method(Date, 'now', () => now + 31 * 60 * 1000);
    try {
      assert.equal((await reset(third.token)).status, 400);
    } finally {
      clock.mock.restore();
    }
  } finally {
    await new Promise<void>((resolve, reject) => isolated.close((error) => error ? reject(error) : resolve()));
  }
});

test('el buzón mock entrega instrucciones solo para cuentas ficticias y permite restablecer desde la UI', async () => {
  const isolated = await new Promise<Server>((resolve, reject) => {
    const listener = createApp({ corsOrigin: 'http://localhost:5173' }, undefined, 'mock')
      .listen(0, '127.0.0.1', () => resolve(listener));
    listener.on('error', reject);
  });
  try {
    const address = isolated.address();
    if (!address || typeof address === 'string') throw new Error('El servidor no tiene puerto TCP');
    const url = `http://127.0.0.1:${address.port}/api/v1`;
    const post = (path: string, body: object) => fetch(`${url}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const email = 'recuperacion@ejemplo.invalid';
    const registered = await post('/auth/registro', {
      nombre: 'Recuperación', apellido: 'Mock', email, password: 'ClaveFicticia1',
    });
    assert.equal(registered.status, 201);
    const requested = await post('/auth/recuperacion', { email });
    assert.equal(requested.status, 202);
    assert.deepEqual(await requested.json(), {
      data: { message: 'Si la cuenta existe y está activa, intentaremos enviar instrucciones de recuperación.' },
    });

    const mailbox = await fetch(`${url}/mock/buzon/recuperacion?email=${encodeURIComponent(email)}`);
    assert.equal(mailbox.status, 200);
    const delivery = (await mailbox.json()).data;
    assert.match(delivery.token, /^[A-Za-z0-9_-]{43}$/);
    assert.ok(Date.parse(delivery.expires_at) > Date.now());
    assert.equal((await fetch(`${url}/mock/buzon/recuperacion?email=ausente%40ejemplo.invalid`)).status, 404);
    assert.equal((await fetch(`${url}/mock/buzon/recuperacion?email=real%40example.com`)).status, 404);

    const reset = await post('/auth/restablecimiento', { token: delivery.token, password: 'NuevaClave123' });
    assert.equal(reset.status, 200);
    assert.equal((await post('/auth/restablecimiento', {
      token: delivery.token, password: 'OtraClave123',
    })).status, 400);
    assert.equal((await post('/auth/login', { email, password: 'ClaveFicticia1' })).status, 401);
    assert.equal((await post('/auth/login', { email, password: 'NuevaClave123' })).status, 200);
    assert.equal((await fetch(`${url}/mock/buzon/recuperacion?email=${encodeURIComponent(email)}`)).status, 404);

    const databaseProfile = await new Promise<Server>((resolve, reject) => {
      const listener = createApp({ corsOrigin: 'http://localhost:5173' })
        .listen(0, '127.0.0.1', () => resolve(listener));
      listener.on('error', reject);
    });
    try {
      const databaseAddress = databaseProfile.address();
      if (!databaseAddress || typeof databaseAddress === 'string') throw new Error('El servidor no tiene puerto TCP');
      assert.equal((await fetch(
        `http://127.0.0.1:${databaseAddress.port}/api/v1/mock/buzon/recuperacion?email=${encodeURIComponent(email)}`,
      )).status, 404);
    } finally {
      await new Promise<void>((resolve, reject) =>
        databaseProfile.close((error) => error ? reject(error) : resolve()));
    }
  } finally {
    await new Promise<void>((resolve, reject) => isolated.close((error) => error ? reject(error) : resolve()));
  }
});
