import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../../src/app.ts';

test('pacientes mock comparte identidad, aplica permisos y modifica solo memoria', async () => {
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
    assert.equal((await request('/pacientes')).status, 401);
    assert.equal((await request('/pacientes', 'POST', patient, {})).status, 403);
    assert.equal((await request('/pacientes', 'POST', professional, {})).status, 403);
    const ownList = await request('/pacientes', 'GET', patient);
    const own = (await ownList.json()).data[0];
    assert.equal(own.nombre, 'Paciente');
    assert.equal(own.activo, true);
    assert.equal('email' in own, false);
    assert.equal((await request(`/pacientes/${own.id}`, 'GET', professional)).status, 200);
    assert.deepEqual((await (await request('/pacientes', 'GET', professional)).json()).data.map((item: { id: string }) => item.id), [own.id]);
    assert.equal((await request(`/pacientes/${own.id}`, 'GET', patient)).status, 200);
    assert.equal((await request('/pacientes?activo=incorrecto', 'GET', admin)).status, 400);
    assert.equal((await request('/pacientes/no-es-uuid', 'GET', admin)).status, 400);

    const registration = await request('/auth/registro', 'POST', undefined, {
      nombre: 'Ana', apellido: 'Alvarez', email: 'ana@ejemplo.invalid', password: 'Demo123456',
    });
    assert.equal(registration.status, 201);
    const registered = (await registration.json()).data;
    assert.equal((await request(`/pacientes/${registered.paciente.id}`, 'GET', professional)).status, 404);
    const ana = await login('ana@ejemplo.invalid');
    assert.equal((await request(`/pacientes/${registered.paciente.id}`, 'GET', patient)).status, 404);
    assert.equal((await request(`/pacientes/${own.id}`, 'PATCH', ana, { fecha_nacimiento: null })).status, 404);
    assert.equal((await request(`/pacientes/${own.id}`, 'PATCH', patient, { fecha_nacimiento: '2999-01-01' })).status, 400);
    const edit = await request(`/pacientes/${own.id}`, 'PATCH', patient, { fecha_nacimiento: '1990-01-01' });
    assert.equal((await edit.json()).data.fecha_nacimiento, '1990-01-01');
    await request('/me', 'PATCH', patient, { nombre: 'Nombre actualizado' });
    assert.equal((await (await request(`/pacientes/${own.id}`, 'GET', admin)).json()).data.nombre, 'Nombre actualizado');

    const listed = await request('/pacientes?sortBy=apellido&order=asc&limit=1', 'GET', admin);
    const page = await listed.json();
    assert.equal(page.data[0].id, registered.paciente.id);
    assert.deepEqual(page.meta, { page: 1, limit: 1, total: 2, totalPages: 2 });
    const secondPage = await request('/pacientes?sortBy=apellido&order=asc&limit=1&page=2', 'GET', admin);
    assert.equal((await secondPage.json()).data[0].id, own.id);
    assert.equal((await (await request('/pacientes?q=actualizado', 'GET', admin)).json()).meta.total, 1);
    assert.equal((await (await request('/pacientes?q=sin-coincidencia', 'GET', admin)).json()).meta.totalPages, 0);

    const professionalUser = (await (await request('/me', 'GET', professional)).json()).data;
    const create = await request('/pacientes', 'POST', admin, {
      usuario_id: professionalUser.id, fecha_nacimiento: '1980-02-01',
    });
    assert.equal(create.status, 201);
    const created = (await create.json()).data;
    assert.equal(create.headers.get('location'), `/api/v1/pacientes/${created.id}`);
    assert.equal((await request('/pacientes', 'POST', admin, { usuario_id: professionalUser.id })).status, 409);
    assert.deepEqual((await (await request('/me', 'GET', professional)).json()).data.roles, ['profesional', 'paciente']);
    assert.equal((await request(`/pacientes/${created.id}`, 'DELETE', admin)).status, 204);
    assert.equal((await request(`/pacientes/${created.id}`, 'DELETE', admin)).status, 204);
    assert.deepEqual((await (await request('/me', 'GET', professional)).json()).data.roles, ['profesional']);
    assert.equal((await request(`/pacientes/${created.id}`, 'PATCH', professional, { fecha_nacimiento: null })).status, 403);
    const inactive = await request('/pacientes?activo=false', 'GET', admin);
    assert.deepEqual((await inactive.json()).data.map((item: { id: string }) => item.id), [created.id]);
    const reactivated = await request('/pacientes', 'POST', admin, { usuario_id: professionalUser.id });
    assert.equal(reactivated.status, 200);
    const reactivatedPatient = (await reactivated.json()).data;
    assert.equal(reactivatedPatient.id, created.id);
    assert.equal(reactivatedPatient.fecha_nacimiento, '1980-02-01');
    assert.equal((await request(`/pacientes/${created.id}`, 'PATCH', professional, { fecha_nacimiento: null })).status, 200);

    assert.equal((await request(`/pacientes/${registered.paciente.id}`, 'DELETE', admin)).status, 204);
    assert.equal((await request('/me', 'GET', ana)).status, 401);
    assert.equal((await request('/auth/login', 'POST', undefined, {
      email: 'ana@ejemplo.invalid', password: 'Demo123456',
    })).status, 401);
    assert.equal((await request('/pacientes', 'POST', admin, { usuario_id: registered.usuario.id })).status, 409);
    assert.equal((await request(`/pacientes/${registered.paciente.id}`, 'GET', admin)).status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
