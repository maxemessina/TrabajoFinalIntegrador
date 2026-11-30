import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { Sequelize } from 'sequelize';
import { createApp } from '../../src/app.ts';

test('el perfil mock rechaza una dependencia de base de datos', async () => {
  const database = new Sequelize('postgres://localhost/mock-test', { logging: false });
  try {
    assert.throws(() => createApp(
      { corsOrigin: 'http://localhost:5173' },
      { database, jwtSecret: 'clave-ficticia' },
      'mock',
    ), /perfil mock no admite conexión a base de datos/);
  } finally {
    await database.close();
  }
});

test('las escrituras mock no consultan Sequelize y quedan aisladas por instancia', async (context) => {
  const query = context.mock.method(Sequelize.prototype, 'query', () => {
    throw new Error('El mock no debe ejecutar consultas SQL');
  });
  const authenticate = context.mock.method(Sequelize.prototype, 'authenticate', () => {
    throw new Error('El mock no debe autenticar una conexión a PostgreSQL');
  });
  const servers: Server[] = [];
  try {
    const urls: string[] = [];
    for (let i = 0; i < 2; i++) {
      const server = await new Promise<Server>((resolve, reject) => {
        const listener = createApp({ corsOrigin: 'http://localhost:5173' }, undefined, 'mock')
          .listen(0, '127.0.0.1', () => resolve(listener));
        listener.on('error', reject);
      });
      servers.push(server);
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('El servidor no tiene puerto TCP');
      urls.push(`http://127.0.0.1:${address.port}/api/v1`);
    }
    const [first, second] = urls;
    const request = (base: string | undefined, path: string, method = 'GET', token?: string, body?: object) =>
      fetch(`${base}${path}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    const login = await request(first, '/auth/login', 'POST', undefined, {
      email: 'admin@ejemplo.invalid', password: 'Demo123456',
    });
    assert.equal(login.status, 200);
    const token = (await login.json()).data.access_token as string;
    assert.equal((await request(second, '/me', 'GET', token)).status, 401);

    const created = await request(first, '/usuarios', 'POST', token, {
      nombre: 'Temporal', apellido: 'Prueba', email: 'aislamiento@ejemplo.invalid',
      password: 'Demo123456', roles: ['paciente'],
    });
    assert.equal(created.status, 201);
    const user = (await created.json()).data;
    const changed = await request(first, `/usuarios/${user.id}`, 'PATCH', token, { nombre: 'Editado' });
    assert.equal(changed.status, 200);
    assert.equal((await changed.json()).data.nombre, 'Editado');
    const roles = await request(first, `/usuarios/${user.id}/roles`, 'PUT', token, { roles: ['administrador'] });
    assert.equal(roles.status, 200);
    assert.deepEqual((await roles.json()).data.roles, ['administrador']);
    assert.equal((await request(first, `/usuarios/${user.id}`, 'DELETE', token)).status, 204);
    assert.equal((await (await request(first, `/usuarios/${user.id}`, 'GET', token)).json()).data.estado, 'inactivo');

    const secondLogin = await request(second, '/auth/login', 'POST', undefined, {
      email: 'admin@ejemplo.invalid', password: 'Demo123456',
    });
    assert.equal(secondLogin.status, 200);
    const secondToken = (await secondLogin.json()).data.access_token as string;
    assert.equal((await request(second, `/usuarios/${user.id}`, 'GET', secondToken)).status, 404);
    assert.equal(query.mock.callCount(), 0);
    assert.equal(authenticate.mock.callCount(), 0);
  } finally {
    await Promise.all(servers.map((server) =>
      new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))));
  }
});
