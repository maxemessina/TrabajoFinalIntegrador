import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { createApp } from '../../src/app.ts';

test('catálogos mock permiten consulta pública y administración aislada', async () => {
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
    assert.equal((await request('/admin/zonas')).status, 401);
    assert.equal((await request('/admin/especialidades', 'POST', patient, { nombre: 'Prueba' })).status, 403);
    assert.equal((await request('/zonas?activa=true')).status, 400);
    assert.equal((await request('/especialidades?provincia=Buenos%20Aires')).status, 400);
    assert.equal((await request('/zonas/invalido')).status, 400);

    for (const [kind, body, duplicate] of [
      ['zonas', { nombre: 'Zona Prueba', provincia: 'Córdoba' }, { nombre: 'zona prueba', provincia: 'córdoba' }],
      ['especialidades', { nombre: 'Especialidad Prueba' }, { nombre: 'especialidad prueba' }],
    ] as const) {
      const created = await request(`/admin/${kind}`, 'POST', admin, body);
      assert.equal(created.status, 201);
      const item = (await created.json()).data;
      assert.equal(created.headers.get('location'), `/api/v1/admin/${kind}/${item.id}`);
      assert.equal(item.activa, true);
      assert.equal(typeof item.creado_en, 'string');
      assert.equal((await request(`/admin/${kind}`, 'POST', admin, duplicate)).status, 409);
      assert.equal((await request(`/${kind}/${item.id}`)).status, 200);
      assert.equal((await request(`/admin/${kind}/${item.id}`, 'PATCH', patient, { activa: false })).status, 403);
      const update = await request(`/admin/${kind}/${item.id}`, 'PATCH', admin, { activa: false });
      assert.equal(update.status, 200);
      assert.equal((await update.json()).data.activa, false);
      assert.equal((await request(`/${kind}/${item.id}`)).status, 404);
      assert.equal((await (await request(`/${kind}?q=prueba`)).json()).meta.total, 0);
      assert.equal((await request(`/admin/${kind}/${item.id}`, 'GET', admin)).status, 200);
      const inactive = await request(`/admin/${kind}?activa=false`, 'GET', admin);
      assert.deepEqual((await inactive.json()).data.map((entry: { id: string }) => entry.id), [item.id]);
      assert.equal((await request(`/admin/${kind}/${item.id}`, 'DELETE', admin)).status, 204);
      assert.equal((await request(`/admin/${kind}/${item.id}`, 'DELETE', admin)).status, 204);
      assert.equal((await request(`/admin/${kind}/${item.id}`, 'PATCH', admin, { activa: true })).status, 200);
      assert.equal((await request(`/${kind}/${item.id}`)).status, 200);
    }

    const list = await request('/zonas?provincia=Buenos%20Aires&sortBy=nombre&order=asc&limit=1&page=2');
    const page = await list.json();
    assert.deepEqual(page.meta, { page: 2, limit: 1, total: 2, totalPages: 2 });
    assert.equal(page.data[0].nombre, 'Mar del Plata');
    const search = await request('/especialidades?q=prueba');
    assert.equal((await search.json()).meta.total, 1);
    const zones = await (await request('/zonas?provincia=Buenos%20Aires')).json();
    const conflict = await request(`/admin/zonas/${zones.data[0].id}`, 'PATCH', admin, {
      nombre: zones.data[1].nombre, provincia: zones.data[1].provincia,
    });
    assert.equal(conflict.status, 409);
    assert.equal((await (await request(`/zonas/${zones.data[0].id}`)).json()).data.nombre, zones.data[0].nombre);
    assert.equal((await request('/admin/zonas/99999999-9999-4999-8999-999999999999', 'DELETE', admin)).status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('los cambios de catálogos no se comparten entre instancias mock', async () => {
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
    const login = await fetch(`${first}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@ejemplo.invalid', password: 'Demo123456' }),
    });
    const token = (await login.json()).data.access_token as string;
    const created = await fetch(`${first}/admin/especialidades`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ nombre: 'Temporal' }),
    });
    assert.equal(created.status, 201);
    const getTotal = async (url: string | undefined) => {
      const response = await fetch(`${url}/especialidades?q=Temporal`);
      return (await response.json()).meta.total;
    };
    assert.equal(await getTotal(first), 1);
    assert.equal(await getTotal(second), 0);
  } finally {
    await Promise.all(servers.map((server) =>
      new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))));
  }
});
