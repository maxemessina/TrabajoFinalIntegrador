import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../../src/app.ts';

test('directorio y administración mock comparten cuentas y catálogos', async () => {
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
    const initial = await (await request('/profesionales')).json();
    assert.equal(initial.meta.total, 1);
    const demo = initial.data[0];
    assert.equal('usuario_id' in demo, false);
    assert.equal('email' in demo, false);
    assert.equal('visible' in demo, false);
    assert.equal((await request('/admin/profesionales')).status, 401);
    assert.equal((await request('/admin/profesionales', 'GET', patient)).status, 403);
    assert.equal((await request('/profesionales?visible=true')).status, 400);
    assert.equal((await request('/profesionales/no-es-uuid')).status, 400);
    await request('/me', 'PATCH', professional, { nombre: 'Actualizado' });
    assert.equal((await (await request(`/profesionales/${demo.id}`)).json()).data.nombre, 'Actualizado');
    assert.equal((await (await request(`/profesionales?q=actualizado&zona_id=${demo.zona_id}&especialidad_id=${demo.especialidad_ids[0]}`)).json()).meta.total, 1);

    const workPath = `/admin/profesionales/${demo.id}/trabajos`;
    assert.equal((await request(workPath, 'POST', patient, { titulo: 'Ejemplo' })).status, 403);
    const workResponse = await request(workPath, 'POST', admin, { titulo: 'Trabajo ficticio' });
    assert.equal(workResponse.status, 201);
    const work = (await workResponse.json()).data;
    assert.equal(workResponse.headers.get('location'), `/api/v1${workPath}/${work.id}`);
    assert.equal(work.visible, false);
    assert.deepEqual((await (await request(`/profesionales/${demo.id}`)).json()).data.trabajos, []);
    assert.equal((await request(`${workPath}/${work.id}`, 'GET', admin)).status, 200);
    assert.equal((await request(`${workPath}/${work.id}`, 'PATCH', admin, { visible: true })).status, 200);
    const publicWork = (await (await request(`/profesionales/${demo.id}`)).json()).data.trabajos[0];
    assert.equal(publicWork.id, work.id);
    assert.equal('visible' in publicWork, false);
    assert.equal('profesional_id' in publicWork, false);
    assert.equal((await request(`${workPath}/${work.id}`, 'DELETE', admin)).status, 204);
    assert.equal((await request(`${workPath}/${work.id}`, 'DELETE', admin)).status, 204);
    assert.deepEqual((await (await request(`/profesionales/${demo.id}`)).json()).data.trabajos, []);

    const register = await request('/auth/registro', 'POST', undefined, {
      nombre: 'Ana', apellido: 'Alvarez', email: 'ana-profesional@ejemplo.invalid', password: 'Demo123456',
    });
    const registration = (await register.json()).data;
    const ana = await login('ana-profesional@ejemplo.invalid');
    const input = {
      usuario_id: registration.usuario.id, zona_id: demo.zona_id, matricula: 'DEMO-456',
      direccion_atencion: 'Dirección ficticia', duracion_consulta_min: 30,
      especialidad_ids: demo.especialidad_ids, visible: true,
    };
    assert.equal((await request('/admin/profesionales', 'POST', patient, input)).status, 403);
    assert.equal((await request('/admin/profesionales', 'POST', admin, { ...input, zona_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' })).status, 404);
    assert.equal((await request('/admin/profesionales', 'POST', admin, { ...input, especialidad_ids: [] })).status, 409);
    assert.equal((await request('/admin/profesionales', 'POST', admin, { ...input, matricula: demo.matricula })).status, 409);
    assert.deepEqual((await (await request('/me', 'GET', ana)).json()).data.roles, ['paciente']);
    const createdResponse = await request('/admin/profesionales', 'POST', admin, input);
    assert.equal(createdResponse.status, 201);
    const created = (await createdResponse.json()).data;
    assert.equal(createdResponse.headers.get('location'), `/api/v1/admin/profesionales/${created.id}`);
    assert.deepEqual((await (await request('/me', 'GET', ana)).json()).data.roles, ['paciente', 'profesional']);
    assert.equal((await request('/admin/profesionales', 'POST', admin, input)).status, 409);
    const page = await (await request('/profesionales?limit=1&sortBy=apellido&order=asc')).json();
    assert.equal(page.data[0].id, created.id);
    assert.deepEqual(page.meta, { page: 1, limit: 1, total: 2, totalPages: 2 });
    assert.equal((await request(`/admin/profesionales/${created.id}`, 'PATCH', admin, { especialidad_ids: [] })).status, 409);
    assert.deepEqual((await (await request(`/admin/profesionales/${created.id}`, 'GET', admin)).json()).data.especialidad_ids, demo.especialidad_ids);
    assert.equal((await request(`/admin/profesionales/${created.id}`, 'DELETE', admin)).status, 204);
    assert.equal((await request(`/admin/profesionales/${created.id}`, 'DELETE', admin)).status, 204);
    assert.equal((await request(`/profesionales/${created.id}`)).status, 404);
    assert.equal((await (await request('/admin/profesionales?visible=false', 'GET', admin)).json()).meta.total, 1);
    assert.deepEqual((await (await request('/me', 'GET', ana)).json()).data.roles, ['paciente', 'profesional']);

    assert.equal((await request(`/admin/especialidades/${demo.especialidad_ids[0]}`, 'DELETE', admin)).status, 204);
    assert.equal((await request(`/profesionales/${demo.id}`)).status, 404);
    assert.equal((await request(`/admin/profesionales/${demo.id}`, 'GET', admin)).status, 200);
    assert.equal((await request(`/admin/profesionales/${demo.id}`, 'PATCH', admin, { visible: true })).status, 409);
    assert.equal((await request(`/admin/especialidades/${demo.especialidad_ids[0]}`, 'PATCH', admin, { activa: true })).status, 200);
    assert.equal((await request(`/profesionales/${demo.id}`)).status, 200);
    assert.equal((await request(`/admin/zonas/${demo.zona_id}`, 'DELETE', admin)).status, 204);
    assert.equal((await request(`/profesionales/${demo.id}`)).status, 404);
    assert.equal((await request(`/admin/zonas/${demo.zona_id}`, 'PATCH', admin, { activa: true })).status, 200);
    assert.equal((await request(`/profesionales/${demo.id}`)).status, 200);
    assert.equal((await request(`/admin/profesionales/${created.id}/trabajos/${work.id}`, 'GET', admin)).status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
