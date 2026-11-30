import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../../src/app.ts';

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

test('las rutas todavía no simuladas devuelven 503 y nunca usan persistencia', async () => {
  const response = await fetch(`${base}/auth/registro`, { method: 'POST' });
  assert.equal(response.status, 503);
  const patient = await fetch(`${base}/pacientes`, { method: 'POST' });
  assert.equal(patient.status, 503);
});
