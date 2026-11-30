import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../../src/app.ts';

test('horarios y bloqueos mock respetan propiedad, validaciones y cambios en memoria', async () => {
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
    const demo = (await (await request('/profesionales')).json()).data[0];
    const schedules = `/profesionales/${demo.id}/horarios`;
    const blocks = `/profesionales/${demo.id}/bloqueos`;
    assert.equal((await request(schedules)).status, 401);
    assert.equal((await request(schedules, 'GET', patient)).status, 403);
    assert.equal((await request(schedules, 'GET', admin)).status, 403);
    const list = await (await request(`${schedules}?dia_semana=1`, 'GET', professional)).json();
    assert.equal(list.meta.total, 1);
    assert.equal(list.data[0].hora_inicio, '09:00:00');
    const input = {
      dia_semana: 1, hora_inicio: '10:00', hora_fin: '11:00', vigente_desde: '2026-01-01',
    };
    assert.equal((await request(schedules, 'POST', professional, input)).status, 409);
    const createdResponse = await request(schedules, 'POST', professional, { ...input, activo: false });
    assert.equal(createdResponse.status, 201);
    const created = (await createdResponse.json()).data;
    assert.equal(createdResponse.headers.get('location'), `/api/v1/horarios/${created.id}`);
    assert.equal((await request(`/horarios/${created.id}`, 'PATCH', professional, { activo: true })).status, 409);
    assert.equal((await request(`/horarios/${created.id}`, 'PATCH', professional, { hora_fin: '09:00' })).status, 400);
    assert.equal((await (await request(`/horarios/${created.id}`, 'GET', professional)).json()).data.activo, false);
    assert.equal((await request(`/horarios/${created.id}`, 'PATCH', professional, {
      hora_inicio: '13:00', hora_fin: '14:00', activo: true,
    })).status, 200);
    assert.equal((await request(`/horarios/${created.id}`, 'DELETE', professional)).status, 204);
    assert.equal((await request(`/horarios/${created.id}`, 'DELETE', professional)).status, 204);

    const blockResponse = await request(blocks, 'POST', professional, {
      inicio: '2030-01-02T09:00:00-03:00', fin: '2030-01-02T10:00:00-03:00', motivo: 'Privado ficticio',
    });
    assert.equal(blockResponse.status, 201);
    const block = (await blockResponse.json()).data;
    assert.equal(block.inicio, '2030-01-02T12:00:00.000Z');
    assert.equal(blockResponse.headers.get('location'), `/api/v1/bloqueos/${block.id}`);
    assert.equal((await request(`/bloqueos/${block.id}`, 'PATCH', professional, { fin: '2030-01-02T11:00:00Z' })).status, 400);
    assert.equal((await (await request(`/bloqueos/${block.id}`, 'GET', professional)).json()).data.motivo, 'Privado ficticio');
    const overlap = await request(`${blocks}?desde=2030-01-02T12%3A30%3A00Z&hasta=2030-01-02T13%3A30%3A00Z`, 'GET', professional);
    assert.equal((await overlap.json()).meta.total, 1);
    const adjacent = await request(`${blocks}?desde=2030-01-02T13%3A00%3A00Z`, 'GET', professional);
    assert.equal((await adjacent.json()).meta.total, 0);

    const registration = await request('/auth/registro', 'POST', undefined, {
      nombre: 'Otro', apellido: 'Profesional', email: 'otro@ejemplo.invalid', password: 'Demo123456',
    });
    const newUser = (await registration.json()).data.usuario;
    const newProfile = await request('/admin/profesionales', 'POST', admin, {
      usuario_id: newUser.id, zona_id: demo.zona_id, matricula: 'DEMO-OTRO',
      direccion_atencion: 'Dirección ficticia', duracion_consulta_min: 30,
      especialidad_ids: demo.especialidad_ids,
    });
    assert.equal(newProfile.status, 201);
    const other = await login('otro@ejemplo.invalid');
    assert.equal((await request(schedules, 'GET', other)).status, 404);
    assert.equal((await request(`/horarios/${created.id}`, 'GET', other)).status, 404);
    assert.equal((await request(`/bloqueos/${block.id}`, 'GET', other)).status, 404);
    assert.equal((await request(`/bloqueos/${block.id}`, 'DELETE', other)).status, 404);
    assert.equal((await request(`/bloqueos/${block.id}`, 'DELETE', professional)).status, 204);
    assert.equal((await request(`/bloqueos/${block.id}`, 'DELETE', professional)).status, 404);
    assert.equal((await request(`/profesionales/${demo.id}/disponibilidad?desde=2030-01-01&hasta=2030-01-02`)).status, 503);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
