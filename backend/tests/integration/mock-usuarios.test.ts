import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import moment from 'moment-timezone';
import { createApp } from '../../src/app.ts';

test('administración mock respeta roles, perfiles y reservas pendientes', async () => {
  const server = await new Promise<Server>((resolve, reject) => {
    const listener = createApp({ corsOrigin: 'http://localhost:5173' }, undefined, 'mock')
      .listen(0, '127.0.0.1', () => resolve(listener));
    listener.on('error', reject);
  });
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('El servidor no tiene puerto TCP');
    const base = `http://127.0.0.1:${address.port}/api/v1`;
    const request = (path: string, method = 'GET', token?: string, body?: object) => fetch(`${base}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const login = async (email: string) => {
      const response = await request('/auth/login', 'POST', undefined, { email, password: 'Demo123456' });
      assert.equal(response.status, 200);
      return (await response.json()).data.access_token as string;
    };
    const admin = await login('admin@ejemplo.invalid');
    const patient = await login('paciente@ejemplo.invalid');
    const professional = await login('profesional@ejemplo.invalid');
    const adminUser = (await (await request('/me', 'GET', admin)).json()).data;
    const patientUser = (await (await request('/me', 'GET', patient)).json()).data;
    const professionalUser = (await (await request('/me', 'GET', professional)).json()).data;
    assert.equal((await request('/usuarios')).status, 401);
    assert.equal((await request('/usuarios', 'GET', patient)).status, 403);
    assert.equal((await request(`/usuarios/${adminUser.id}`, 'DELETE', admin)).status, 409);
    assert.equal((await request(`/usuarios/${adminUser.id}/roles`, 'PUT', admin, { roles: ['paciente'] })).status, 409);
    assert.equal((await request(`/usuarios/${adminUser.id}`, 'PATCH', admin, { estado: 'inactivo', nombre: 'No cambiado' })).status, 409);
    assert.equal((await (await request('/me', 'GET', admin)).json()).data.nombre, adminUser.nombre);

    const input = {
      nombre: 'Usuario', apellido: 'Ficticio', email: ' NUEVO@ejemplo.invalid ', password: 'Demo123456',
      roles: ['paciente', 'administrador'], fecha_nacimiento: '1990-01-01',
    };
    const createdResponse = await request('/usuarios', 'POST', admin, input);
    assert.equal(createdResponse.status, 201);
    const created = (await createdResponse.json()).data;
    assert.equal(createdResponse.headers.get('location'), `/api/v1/usuarios/${created.id}`);
    assert.equal(created.email, 'nuevo@ejemplo.invalid');
    assert.deepEqual(created.roles, ['administrador', 'paciente']);
    assert.equal('password' in created, false);
    assert.equal('password_hash' in created, false);
    assert.equal((await request('/usuarios', 'POST', admin, input)).status, 409);
    const newToken = await login('nuevo@ejemplo.invalid');
    const patientProfile = (await (await request('/pacientes', 'GET', newToken)).json()).data
      .find((item: { usuario_id: string }) => item.usuario_id === created.id);
    assert.equal(patientProfile.fecha_nacimiento, '1990-01-01');
    const filtered = await (await request('/usuarios?q=FICTICIO&rol=paciente&estado=activo&limit=1', 'GET', admin)).json();
    assert.equal(filtered.meta.total, 1);
    assert.equal(filtered.data[0].id, created.id);
    assert.equal((await request('/usuarios?rol=desconocido', 'GET', admin)).status, 400);
    assert.equal((await request(`/usuarios/${created.id}/roles`, 'PUT', admin, {
      roles: ['profesional', 'paciente'],
    })).status, 409);
    assert.deepEqual((await (await request(`/usuarios/${created.id}`, 'GET', admin)).json()).data.roles, created.roles);
    assert.equal((await request(`/usuarios/${created.id}/roles`, 'PUT', admin, { roles: [] })).status, 409);
    assert.equal((await request(`/usuarios/${created.id}`, 'DELETE', admin)).status, 204);
    assert.equal((await request(`/usuarios/${created.id}`, 'DELETE', admin)).status, 204);
    assert.equal((await request('/me', 'GET', newToken)).status, 401);
    assert.equal((await request(`/usuarios/${created.id}/roles`, 'PUT', admin, { roles: [] })).status, 200);
    assert.equal((await request(`/usuarios/${created.id}`, 'PATCH', admin, { estado: 'activo' })).status, 200);
    assert.equal((await request(`/usuarios/${created.id}/roles`, 'PUT', admin, { roles: ['paciente'] })).status, 200);
    const restored = await login('nuevo@ejemplo.invalid');
    const restoredProfile = (await (await request('/pacientes', 'GET', restored)).json()).data[0];
    assert.equal(restoredProfile.id, patientProfile.id);
    assert.equal(restoredProfile.fecha_nacimiento, '1990-01-01');

    const demo = (await (await request('/profesionales')).json()).data[0];
    const day = moment.tz('America/Argentina/Buenos_Aires').add(1, 'week').startOf('isoWeek').format('YYYY-MM-DD');
    const slots = (await (await request(`/profesionales/${demo.id}/disponibilidad?desde=${day}&hasta=${day}`)).json()).data;
    const booked = await request('/turnos', 'POST', patient, { profesional_id: demo.id, inicio: slots[0].inicio });
    assert.equal(booked.status, 201);
    const turno = (await booked.json()).data;
    assert.equal((await request(`/usuarios/${patientUser.id}`, 'DELETE', admin)).status, 409);
    assert.equal((await request(`/usuarios/${professionalUser.id}`, 'PATCH', admin, { estado: 'inactivo' })).status, 409);
    assert.equal((await request(`/usuarios/${professionalUser.id}/roles`, 'PUT', admin, { roles: ['paciente'] })).status, 409);
    assert.deepEqual((await (await request('/me', 'GET', professional)).json()).data.roles, ['profesional']);
    assert.equal((await request(`/turnos/${turno.id}?version=1`, 'DELETE', patient)).status, 200);
    assert.equal((await request(`/usuarios/${patientUser.id}`, 'DELETE', admin)).status, 204);
    assert.equal((await request('/me', 'GET', patient)).status, 401);
    assert.equal((await request(`/usuarios/${patientUser.id}`, 'PATCH', admin, { estado: 'activo' })).status, 200);
    assert.equal((await request('/me', 'GET', patient)).status, 200);
    assert.equal((await request(`/usuarios/${professionalUser.id}/roles`, 'PUT', admin, {
      roles: ['paciente', 'profesional'],
    })).status, 200);
    const proPatient = (await (await request('/pacientes', 'GET', professional)).json()).data
      .find((item: { usuario_id: string }) => item.usuario_id === professionalUser.id);
    assert.ok(proPatient);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
