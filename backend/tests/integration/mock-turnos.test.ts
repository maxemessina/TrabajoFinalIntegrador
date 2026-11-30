import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import moment from 'moment-timezone';
import { createApp } from '../../src/app.ts';

test('disponibilidad y turnos mock comparten agenda, pacientes y permisos', async () => {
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
    const demoPatient = await login('paciente@ejemplo.invalid');
    const professional = await login('profesional@ejemplo.invalid');
    assert.equal((await request('/auth/registro', 'POST', undefined, {
      nombre: 'Otro', apellido: 'Paciente', email: 'otro@ejemplo.invalid', password: 'Demo123456',
    })).status, 201);
    const patient = await login('otro@ejemplo.invalid');
    const otherPatient = demoPatient;
    const demo = (await (await request('/profesionales')).json()).data[0];
    const patientProfile = (await (await request('/pacientes', 'GET', patient)).json()).data[0];
    const schedule = (await (await request(`/profesionales/${demo.id}/horarios?dia_semana=1`, 'GET', professional)).json()).data[0];
    const day = moment.tz('America/Argentina/Buenos_Aires').add(1, 'week').startOf('isoWeek').format('YYYY-MM-DD');
    const url = `/profesionales/${demo.id}/disponibilidad?desde=${day}&hasta=${day}`;
    const availability = async () => (await (await request(url)).json()).data as Array<{ inicio: string; fin: string }>;
    const slots = await availability();
    assert.equal(slots.length, 8);
    assert.equal((await request(`/profesionales/${demo.id}/disponibilidad?desde=${day}`)).status, 400);
    assert.equal((await request('/turnos')).status, 401);
    assert.equal((await request('/turnos', 'GET', admin)).status, 403);
    assert.equal((await request(`/pacientes/${patientProfile.id}`, 'GET', professional)).status, 404);
    const booking = await request('/turnos', 'POST', patient, { profesional_id: demo.id, inicio: slots[0]?.inicio });
    assert.equal(booking.status, 201);
    const turno = (await booking.json()).data;
    assert.equal(booking.headers.get('location'), `/api/v1/turnos/${turno.id}`);
    assert.equal(turno.version, 1);
    assert.equal(turno.fin, slots[0]?.fin);
    assert.equal((await request(`/turnos/${turno.id}`, 'GET', otherPatient)).status, 404);
    assert.equal((await availability()).length, 7);
    // Las franjas contiguas no se consideran superpuestas.
assert.equal(slots[0]?.fin, slots[1]?.inicio);
assert.ok((await availability()).some((item) => item.inicio === slots[1]?.inicio));

const adjacentBooking = await request('/turnos', 'POST', patient, {
  profesional_id: demo.id,
  inicio: slots[1]?.inicio,
});
assert.equal(adjacentBooking.status, 201);

const adjacentTurno = (await adjacentBooking.json()).data;
assert.equal(adjacentTurno.inicio, slots[1]?.inicio);

assert.equal(
  (await request(`/turnos/${adjacentTurno.id}?version=1`, 'DELETE', professional)).status,
  200,
);
    assert.equal((await request(`/pacientes/${patientProfile.id}`, 'GET', professional)).status, 200);
    assert.equal((await (await request('/turnos?estado=reservado', 'GET', professional)).json()).meta.total, 1);
    assert.equal((await request(`/pacientes/${patientProfile.id}`, 'DELETE', admin)).status, 409);
    assert.equal((await request(`/horarios/${schedule.id}`, 'DELETE', professional)).status, 409);
    assert.equal((await request(`/horarios/${schedule.id}`, 'PATCH', professional, { hora_fin: '12:00' })).status, 409);
    const blockPath = `/profesionales/${demo.id}/bloqueos`;
    assert.equal((await request(blockPath, 'POST', professional, { inicio: slots[0]?.inicio, fin: slots[0]?.fin })).status, 409);
    assert.equal((await request('/turnos', 'POST', otherPatient, { profesional_id: demo.id, inicio: slots[0]?.inicio })).status, 409);
    assert.equal((await request(`/turnos/${turno.id}`, 'PATCH', patient, { inicio: slots[2]?.inicio, version: 2 })).status, 409);
    const moved = await request(`/turnos/${turno.id}`, 'PATCH', patient, { inicio: slots[2]?.inicio, version: 1 });
    assert.equal(moved.status, 200);
    assert.equal((await moved.json()).data.version, 2);
    assert.ok((await availability()).some((item) => item.inicio === slots[0]?.inicio));
    assert.equal((await request(`/turnos/${turno.id}/estado`, 'PATCH', patient, { estado: 'atendido', version: 2 })).status, 403);
    assert.equal((await request(`/turnos/${turno.id}/estado`, 'PATCH', professional, { estado: 'atendido', version: 2 })).status, 409);
    assert.equal((await request(`/turnos/${turno.id}?version=1`, 'DELETE', professional)).status, 409);
    const canceled = await request(`/turnos/${turno.id}?version=2`, 'DELETE', professional);
    assert.equal(canceled.status, 200);
    assert.equal((await canceled.json()).data.estado, 'cancelado');
    assert.equal((await request(`/pacientes/${patientProfile.id}`, 'GET', professional)).status, 404);
    assert.equal((await request(`/turnos/${turno.id}?version=3`, 'DELETE', patient)).status, 409);
    assert.equal((await availability()).length, 8);
    const concurrent = await Promise.all([patient, otherPatient].map((token) =>
      request('/turnos', 'POST', token, { profesional_id: demo.id, inicio: slots[0]?.inicio })));
    assert.deepEqual(concurrent.map((item) => item.status).sort(), [201, 409]);
    const successful = concurrent.find((item) => item.status === 201);
    if (!successful) throw new Error('Se esperaba una reserva exitosa');
    const secondTurno = (await successful.json()).data;
    assert.equal((await request(`/turnos/${secondTurno.id}?version=1`, 'DELETE', professional)).status, 200);
    assert.equal((await request(blockPath, 'POST', professional, { inicio: slots[2]?.inicio, fin: slots[2]?.fin })).status, 201);
    // No se permite reservar una franja que ya está bloqueada.
assert.equal(
  (await request('/turnos', 'POST', patient, {
    profesional_id: demo.id,
    inicio: slots[2]?.inicio,
  })).status,
  409,
);
    assert.equal((await availability()).length, 7);
    assert.equal((await request(`/horarios/${schedule.id}`, 'DELETE', professional)).status, 204);
    assert.deepEqual(await availability(), []);
    assert.equal((await request(`/admin/profesionales/${demo.id}`, 'DELETE', admin)).status, 204);
    assert.equal((await request(url)).status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('el profesional puede marcar un turno iniciado y conserva el vínculo del paciente', async (context) => {
  const server = await new Promise<Server>((resolve, reject) => {
    const listener = createApp({ corsOrigin: 'http://localhost:5173' }, undefined, 'mock')
      .listen(0, '127.0.0.1', () => resolve(listener));
    listener.on('error', reject);
  });
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('El servidor no tiene puerto TCP');
    const base = `http://127.0.0.1:${address.port}/api/v1`;
    const post = (path: string, body: object, token?: string) => fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    const patientLogin = await post('/auth/login', { email: 'paciente@ejemplo.invalid', password: 'Demo123456' });
    const patient = (await patientLogin.json()).data.access_token as string;
    const demo = (await (await fetch(`${base}/profesionales`)).json()).data[0];
    const date = moment.tz('America/Argentina/Buenos_Aires').add(1, 'week').startOf('isoWeek').format('YYYY-MM-DD');
    const slots = (await (await fetch(`${base}/profesionales/${demo.id}/disponibilidad?desde=${date}&hasta=${date}`)).json()).data;
    const booking = await post('/turnos', { profesional_id: demo.id, inicio: slots[0].inicio }, patient);
    const turno = (await booking.json()).data;
    const clock = context.mock.method(Date, 'now', () => Date.parse(turno.inicio) + 60_000);
    try {
      const login = await post('/auth/login', { email: 'profesional@ejemplo.invalid', password: 'Demo123456' });
      const professional = (await login.json()).data.access_token as string;
      const attended = await fetch(`${base}/turnos/${turno.id}/estado`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${professional}` },
        body: JSON.stringify({ estado: 'atendido', version: 1 }),
      });
      assert.equal(attended.status, 200);
      assert.equal((await attended.json()).data.estado, 'atendido');
      const linked = await fetch(`${base}/pacientes/${turno.paciente_id}`, {
        headers: { Authorization: `Bearer ${professional}` },
      });
      assert.equal(linked.status, 200);
    } finally {
      clock.mock.restore();
    }
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
