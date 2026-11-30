import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import moment from 'moment-timezone';
import { createApp } from '../../src/app.ts';

test('fichas mock requieren atención y protegen las notas por profesional', async (context) => {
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
    let professional = await login('profesional@ejemplo.invalid');
    assert.equal((await request('/fichas')).status, 401);
    assert.equal((await request('/fichas', 'GET', patient)).status, 403);
    assert.equal((await request('/fichas', 'GET', admin)).status, 403);
    const seeded = await (await request('/fichas', 'GET', professional)).json();
    assert.equal(seeded.meta.total, 1);
    const demoFicha = seeded.data[0];
    const demoNotes = await (await request(`/fichas/${demoFicha.id}/notas`, 'GET', professional)).json();
    assert.equal(demoNotes.meta.total, 1);
    assert.equal(demoNotes.data[0].contenido, 'Nota ficticia de demostración.');
    assert.equal((await request(`/fichas/${demoFicha.id}/notas`, 'GET', patient)).status, 403);
    assert.equal((await request('/fichas', 'POST', professional, { paciente_id: demoFicha.paciente_id })).status, 409);

    const registration = await request('/auth/registro', 'POST', undefined, {
      nombre: 'Otro', apellido: 'Paciente', email: 'ficha@ejemplo.invalid', password: 'Demo123456',
    });
    assert.equal(registration.status, 201);
    const registered = (await registration.json()).data;
    const otherPatient = await login('ficha@ejemplo.invalid');
    assert.equal((await request('/fichas', 'POST', professional, { paciente_id: registered.paciente.id })).status, 409);
    assert.equal((await request('/fichas', 'POST', professional, {
      paciente_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    })).status, 404);
    const demo = (await (await request('/profesionales')).json()).data[0];
    const day = moment.tz('America/Argentina/Buenos_Aires').add(1, 'week').startOf('isoWeek').format('YYYY-MM-DD');
    const slots = (await (await request(`/profesionales/${demo.id}/disponibilidad?desde=${day}&hasta=${day}`)).json()).data;
    const booking = await request('/turnos', 'POST', otherPatient, { profesional_id: demo.id, inicio: slots[0].inicio });
    assert.equal(booking.status, 201);
    const turno = (await booking.json()).data;
    assert.equal((await request('/fichas', 'POST', professional, { paciente_id: registered.paciente.id })).status, 409);
    assert.equal((await request(`/fichas/${demoFicha.id}/notas`, 'POST', professional, {
      contenido: 'Ficticio', turno_id: turno.id,
    })).status, 400);
    const clock = context.mock.method(Date, 'now', () => Date.parse(turno.inicio) + 60_000);
    try {
      professional = await login('profesional@ejemplo.invalid');
      assert.equal((await request(`/turnos/${turno.id}/estado`, 'PATCH', professional, {
        estado: 'atendido', version: 1,
      })).status, 200);
    } finally {
      clock.mock.restore();
    }

    const createdResponse = await request('/fichas', 'POST', professional, { paciente_id: registered.paciente.id });
    assert.equal(createdResponse.status, 201);
    const ficha = (await createdResponse.json()).data;
    assert.equal(createdResponse.headers.get('location'), `/api/v1/fichas/${ficha.id}`);
    assert.equal((await request('/fichas', 'POST', professional, { paciente_id: registered.paciente.id })).status, 409);
    assert.equal((await (await request(`/fichas?paciente_id=${registered.paciente.id}`, 'GET', professional)).json()).meta.total, 1);
    assert.equal((await request(`/fichas/${ficha.id}/notas`, 'POST', professional, { contenido: '  ' })).status, 400);
    const noteResponse = await request(`/fichas/${ficha.id}/notas`, 'POST', professional, {
      contenido: '  Texto ficticio  ', turno_id: turno.id,
    });
    assert.equal(noteResponse.status, 201);
    const note = (await noteResponse.json()).data;
    assert.equal(note.contenido, 'Texto ficticio');
    assert.equal(note.turno_id, turno.id);
    assert.equal('paciente_id' in note, false);
    assert.equal(noteResponse.headers.get('location'), `/api/v1/fichas/${ficha.id}/notas/${note.id}`);
    assert.equal((await request(`/fichas/${ficha.id}/notas/${note.id}`, 'GET', professional)).status, 200);
    assert.equal((await request(`/fichas/${demoFicha.id}/notas/${note.id}`, 'GET', professional)).status, 404);
    const unlinked = await request(`/fichas/${ficha.id}/notas`, 'POST', professional, { contenido: 'Otra nota ficticia' });
    assert.equal((await unlinked.json()).data.turno_id, null);
    const page = await (await request(`/fichas/${ficha.id}/notas?limit=1&page=2`, 'GET', professional)).json();
    assert.deepEqual(page.meta, { page: 2, limit: 1, total: 2, totalPages: 2 });
    assert.equal((await (await request(`/fichas/${ficha.id}/notas?hasta=2020-01-01`, 'GET', professional)).json()).meta.total, 0);

    const profile = await request('/admin/profesionales', 'POST', admin, {
      usuario_id: registered.usuario.id, zona_id: demo.zona_id, matricula: 'FICTICIA-02',
      direccion_atencion: 'Dirección ficticia', duracion_consulta_min: 30, especialidad_ids: demo.especialidad_ids,
    });
    assert.equal(profile.status, 201);
    const anotherProfessional = await login('ficha@ejemplo.invalid');
    assert.equal((await (await request('/fichas', 'GET', anotherProfessional)).json()).meta.total, 0);
    assert.equal((await request(`/fichas/${ficha.id}`, 'GET', anotherProfessional)).status, 404);
    assert.equal((await request(`/fichas/${ficha.id}/notas/${note.id}`, 'GET', anotherProfessional)).status, 404);
    assert.equal((await request(`/fichas/${ficha.id}/notas`, 'POST', anotherProfessional, { contenido: 'Ficticio' })).status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
