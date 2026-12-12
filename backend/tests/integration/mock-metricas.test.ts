import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import moment from 'moment-timezone';
import { createApp } from '../../src/app.ts';

test('métricas mock usan el estado compartido, protegen el acceso y filtran el período', async (context) => {
  const server = await new Promise<Server>((resolve, reject) => {
    const listener = createApp({ corsOrigin: 'http://localhost:5173' }, undefined, 'mock')
      .listen(0, '127.0.0.1', () => resolve(listener));
    listener.on('error', reject);
  });
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('El servidor no tiene puerto TCP');
    const base = `http://127.0.0.1:${address.port}/api/v1`;
    const request = (path: string, token?: string, method = 'GET', body?: object) => fetch(`${base}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const login = async (email: string) => {
      const result = await request('/auth/login', undefined, 'POST', { email, password: 'Demo123456' });
      assert.equal(result.status, 200);
      return (await result.json()).data.access_token as string;
    };
    const admin = await login('admin@ejemplo.invalid');
    const patient = await login('paciente@ejemplo.invalid');
    const professional = await login('profesional@ejemplo.invalid');
    const id = '99999999-9999-4999-8999-999999999999';
    const period = 'desde=2026-11-30T12:00:00Z&hasta=2026-11-30T16:00:00Z';
    for (const tipo of ['ausentismo', 'ocupacion', 'trafico']) {
      const path = `/admin/metricas/${tipo}?${period}`;
      assert.equal((await request(path)).status, 401);
      assert.equal((await request(path, patient)).status, 403);
      assert.equal((await request(`/admin/metricas/${tipo}?desde=invalido`, admin)).status, 400);
      assert.equal((await request(`${path}&profesional_id=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa`, admin)).status, 404);
    }
    const metric = async (tipo: string, query: string) => {
      const result = await request(`/admin/metricas/${tipo}?${query}`, admin);
      assert.equal(result.status, 200);
      return (await result.json()).data;
    };
    const common = { desde: '2026-11-30T12:00:00.000Z', hasta: '2026-11-30T16:00:00.000Z', profesional_id: null };
    assert.deepEqual(await metric('ausentismo', period), { ...common, atendidos: 1, ausentes: 0, tasa: 0 });
    assert.deepEqual(await metric('ocupacion', period), {
      ...common, segundos_disponibles: 14400, segundos_ocupados: 1800, tasa: 0.125, metodologia: 'agenda_actual',
    });
    const historical = 'desde=2020-01-06T12:00:00Z&hasta=2020-01-06T16:00:00Z';
    assert.deepEqual(await metric('trafico', historical), {
      desde: '2020-01-06T12:00:00.000Z', hasta: '2020-01-06T16:00:00.000Z',
      profesional_id: null, visita_inicio: 0, visita_perfil: 0,
    });
    const now = moment.tz('America/Argentina/Buenos_Aires');
    const currentFrom = now.clone().startOf('month').toISOString();
    const currentUntil = now.clone().add(1, 'day').startOf('day').toISOString();
    const current = `desde=${encodeURIComponent(currentFrom)}&hasta=${encodeURIComponent(currentUntil)}`;
    const currentPeriod = { desde: currentFrom, hasta: currentUntil, profesional_id: null };
    assert.deepEqual(await metric('trafico', current), { ...currentPeriod, visita_inicio: 1, visita_perfil: 1 });
    assert.deepEqual(await metric('trafico', `${current}&profesional_id=${id.toUpperCase()}`), {
      ...currentPeriod, profesional_id: id, visita_inicio: 0, visita_perfil: 1,
    });
    const tomorrow = `desde=${encodeURIComponent(currentUntil)}&hasta=${encodeURIComponent(now.clone().add(2, 'days').startOf('day').toISOString())}`;
    assert.equal((await metric('trafico', tomorrow)).visita_inicio, 0);
    assert.equal((await metric('trafico', tomorrow)).visita_perfil, 0);
    const short = 'desde=2026-11-30T11:00:00Z&hasta=2026-11-30T12:00:00Z';
    assert.equal((await metric('ausentismo', short)).tasa, null);
    assert.equal((await metric('ocupacion', short)).tasa, null);
    assert.equal((await metric('trafico', historical)).visita_inicio, 0);

    const block = await request(`/profesionales/${id}/bloqueos`, professional, 'POST', {
      inicio: '2026-11-30T12:15:00Z', fin: '2026-11-30T12:45:00Z',
    });
    assert.equal(block.status, 201);
    assert.deepEqual(await metric('ocupacion', period), {
      ...common, segundos_disponibles: 12600, segundos_ocupados: 900, tasa: 900 / 12600, metodologia: 'agenda_actual',
    });

    const day = moment.tz('America/Argentina/Buenos_Aires').add(1, 'week').startOf('isoWeek').format('YYYY-MM-DD');
    const slots = (await (await request(`/profesionales/${id}/disponibilidad?desde=${day}&hasta=${day}`)).json()).data;
    const booking = await request('/turnos', patient, 'POST', { profesional_id: id, inicio: slots[0].inicio });
    assert.equal(booking.status, 201);
    const turno = (await booking.json()).data;
    const future = `desde=${encodeURIComponent(slots[0].inicio)}&hasta=${encodeURIComponent(slots[0].fin)}&profesional_id=${id}`;
    assert.equal((await metric('ocupacion', future)).tasa, 1);
    assert.equal((await metric('ausentismo', future)).tasa, null);
    assert.equal((await request(`/turnos/${turno.id}?version=1`, patient, 'DELETE')).status, 200);
    assert.equal((await metric('ocupacion', future)).tasa, 0);
    const newBooking = await request('/turnos', patient, 'POST', { profesional_id: id, inicio: slots[0].inicio });
    assert.equal(newBooking.status, 201);
    const newTurno = (await newBooking.json()).data;
    const clock = context.mock.method(Date, 'now', () => Date.parse(newTurno.inicio) + 60_000);
    try {
      const currentProfessional = await login('profesional@ejemplo.invalid');
      assert.equal((await request(`/turnos/${newTurno.id}/estado`, currentProfessional, 'PATCH', {
        estado: 'ausente', version: 1,
      })).status, 200);
    } finally {
      clock.mock.restore();
    }
    const absence = await metric('ausentismo', future);
    assert.equal(absence.atendidos, 0);
    assert.equal(absence.ausentes, 1);
    assert.equal(absence.tasa, 1);
    assert.equal((await metric('ocupacion', future)).tasa, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
