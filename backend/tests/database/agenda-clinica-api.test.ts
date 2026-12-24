import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import moment from 'moment-timezone';
import { QueryTypes, Sequelize } from 'sequelize';
import { createApp } from '../../src/app.ts';
import { readDatabaseUrl } from '../../src/database/connection.ts';
import { runMigrations } from '../../src/database/migrator.ts';
import { defineModels } from '../../src/models/index.ts';
import { createAccessTokenService } from '../../src/services/access-token.service.ts';
import type { CodigoRol } from '../../src/models/Rol.ts';

if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL debe apuntar a una base exclusiva para pruebas');
const url = readDatabaseUrl({ DATABASE_URL: process.env.TEST_DATABASE_URL });
const schema = `agenda_api_${randomUUID().replaceAll('-', '')}`;
const options = { logging: false, dialectOptions: { options: `-c search_path=${schema},public` } };
const adminDatabase = new Sequelize(url, { logging: false });
const database = new Sequelize(url, options);
const appDatabase = new Sequelize(url, options);
const models = defineModels(database);
const { Usuario, Rol, UsuarioRol, Paciente, Zona, Especialidad, Profesional, ProfesionalEspecialidad, Turno, Notificacion } = models;
const secret = 'agenda-api-test-secret-with-more-than-thirty-two-bytes';
const tokens = createAccessTokenService(secret);
const zone = 'America/Argentina/Buenos_Aires';
let server: Server;
let baseUrl: string;
let schemaCreated = false;
let zoneId: string;
let specialtyId: string;

before(async () => {
  await runMigrations(adminDatabase);
  await adminDatabase.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await adminDatabase.query(`CREATE TABLE "${schema}".schema_migrations (nombre varchar(255) PRIMARY KEY, ejecutada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await runMigrations(database);
  zoneId = (await Zona.create({ nombre: 'Zona ficticia', provincia: 'Buenos Aires' })).id;
  specialtyId = (await Especialidad.create({ nombre: 'Especialidad ficticia' })).id;
  server = await new Promise<Server>((resolve, reject) => {
    const listener = createApp({ corsOrigin: 'http://localhost:5173' }, { database: appDatabase, jwtSecret: secret })
      .listen(0, '127.0.0.1', () => resolve(listener));
    listener.on('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Servidor sin puerto TCP');
  baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
});

after(async () => {
  try {
    if (server) await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await Promise.all([database.close(), appDatabase.close()]);
    if (schemaCreated) await adminDatabase.query(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await adminDatabase.close();
  }
});

async function user(roles: CodigoRol[]) {
  const instance = await Usuario.create({
    nombre: 'Test', apellido: 'Ficticio', email: `${randomUUID()}@example.invalid`,
    password_hash: 'hash-ficticio', estado: 'activo',
  });
  for (const code of roles) {
    const role = await Rol.findOne({ where: { codigo: code } });
    assert.ok(role);
    await UsuarioRol.create({ usuario_id: instance.id, rol_id: role.id });
  }
  return { instance, token: await tokens.issue(instance.id) };
}

async function fixture() {
  const patientUser = await user(['paciente']);
  const patient = await Paciente.create({ usuario_id: patientUser.instance.id, fecha_nacimiento: null });
  const professionalUser = await user(['profesional']);
  const professional = await Profesional.create({
    usuario_id: professionalUser.instance.id, zona_id: zoneId, matricula: randomUUID(),
    direccion_atencion: 'Direccion ficticia', zona_horaria: zone, duracion_consulta_min: 30, visible: true,
  });
  await ProfesionalEspecialidad.create({ profesional_id: professional.id, especialidad_id: specialtyId });
  const day = moment.tz(zone).add(14, 'days').startOf('day');
  const schedule = await request('POST', `/profesionales/${professional.id}/horarios`, professionalUser.token, {
    dia_semana: day.isoWeekday(), hora_inicio: '09:00:00', hora_fin: '17:00:00',
    vigente_desde: day.format('YYYY-MM-DD'), vigente_hasta: day.format('YYYY-MM-DD'),
  });
  assert.equal(schedule.status, 201);
  return { patientUser, patient, professionalUser, professional, day };
}

function request(method: string, path: string, token?: string, body?: unknown) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function data<T>(response: Response): Promise<T> {
  return (await response.json() as { data: T }).data;
}

test('agenda y turnos: disponibilidad, permisos, reserva, reprogramación y cancelación', async () => {
  const f = await fixture();
  const first = f.day.clone().hour(9).toISOString();
  const second = f.day.clone().hour(10).toISOString();
  assert.equal((await request('POST', '/turnos', undefined, {})).status, 401);
  assert.equal((await request('POST', '/turnos', f.professionalUser.token, {})).status, 403);
  assert.equal((await request('GET', `/profesionales/${f.professional.id}/horarios`, f.patientUser.token)).status, 403);
  const available = await request('GET', `/profesionales/${f.professional.id}/disponibilidad?desde=${f.day.format('YYYY-MM-DD')}&hasta=${f.day.format('YYYY-MM-DD')}`);
  assert.equal(available.status, 200);
  assert.ok((await data<Array<{ inicio: string }>>(available)).some((slot) => slot.inicio === first));
  const created = await request('POST', '/turnos', f.patientUser.token, { profesional_id: f.professional.id, inicio: first });
  assert.equal(created.status, 201);
  const appointment = await data<{ id: string; version: number }>(created);
  const firstNotifications = await Notificacion.findAll({ where: { turno_id: appointment.id }, order: [['tipo', 'ASC']] });
  assert.deepEqual(firstNotifications.map((item) => [item.tipo, item.turno_version, item.estado]), [
    ['confirmacion_paciente', 1, 'pendiente'],
    ['recordatorio_paciente', 1, 'pendiente'],
    ['resumen_profesional', 1, 'pendiente'],
  ]);
  assert.equal(firstNotifications[1]?.programada_para.toISOString(), new Date(Date.parse(first) - 24 * 60 * 60 * 1000).toISOString());
  assert.equal(firstNotifications[2]?.programada_para.toISOString(), new Date(Date.parse(first) - 24 * 60 * 60 * 1000).toISOString());
  assert.equal((await request('POST', `/profesionales/${f.professional.id}/bloqueos`, f.professionalUser.token, {
    inicio: first, fin: f.day.clone().hour(9).minute(30).toISOString(),
  })).status, 409);
  assert.equal((await request('POST', '/turnos', f.patientUser.token, { profesional_id: f.professional.id, inicio: first })).status, 409);
  const changed = await request('PATCH', `/turnos/${appointment.id}`, f.patientUser.token, { inicio: second, version: 1 });
  assert.equal(changed.status, 200);
  assert.equal((await data<{ version: number }>(changed)).version, 2);
  const rescheduledNotifications = await Notificacion.findAll({ where: { turno_id: appointment.id }, order: [['turno_version', 'ASC'], ['tipo', 'ASC']] });
  assert.deepEqual(rescheduledNotifications.map((item) => [item.turno_version, item.estado]), [
    [1, 'cancelada'], [1, 'cancelada'], [1, 'cancelada'],
    [2, 'pendiente'], [2, 'pendiente'], [2, 'pendiente'],
  ]);
  assert.equal(rescheduledNotifications[4]?.programada_para.toISOString(), new Date(Date.parse(second) - 24 * 60 * 60 * 1000).toISOString());
  assert.equal(rescheduledNotifications[5]?.programada_para.toISOString(), new Date(Date.parse(second) - 24 * 60 * 60 * 1000).toISOString());
  assert.equal((await request('DELETE', `/turnos/${appointment.id}?version=1`, f.patientUser.token)).status, 409);
  const cancelled = await request('DELETE', `/turnos/${appointment.id}?version=2`, f.patientUser.token);
  assert.equal(cancelled.status, 200);
  assert.equal((await data<{ estado: string; version: number }>(cancelled)).estado, 'cancelado');
  assert.equal(await Notificacion.count({ where: { turno_id: appointment.id, estado: 'pendiente' } }), 0);
  assert.equal(await Notificacion.count({ where: { turno_id: appointment.id, estado: 'cancelada' } }), 6);
});

test('un fallo al registrar trabajos revierte el turno en la misma transacción', async () => {
  const f = await fixture();
  const first = f.day.clone().hour(10).toISOString();
  const created = await request('POST', '/turnos', f.patientUser.token, {
    profesional_id: f.professional.id, inicio: first,
  });
  assert.equal(created.status, 201);
  const appointment = await data<{ id: string }>(created);
  await database.query(`
    CREATE FUNCTION fail_notification_insert() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'fallo de prueba'; END $$`);
  await database.query(`
    CREATE TRIGGER fail_notification_insert BEFORE INSERT ON notificaciones
    FOR EACH ROW EXECUTE FUNCTION fail_notification_insert()`);
  try {
    const response = await request('POST', '/turnos', f.patientUser.token, {
      profesional_id: f.professional.id, inicio: f.day.clone().hour(11).toISOString(),
    });
    assert.equal(response.status, 500);
    assert.equal(await Turno.count({ where: { paciente_id: f.patient.id } }), 1);
    const changed = await request('PATCH', `/turnos/${appointment.id}`, f.patientUser.token, {
      inicio: f.day.clone().hour(12).toISOString(), version: 1,
    });
    assert.equal(changed.status, 500);
    const unchanged = await Turno.findByPk(appointment.id);
    assert.equal(unchanged?.version, 1);
    assert.equal(unchanged?.inicio.toISOString(), first);
    assert.equal(await Notificacion.count({ where: { turno_id: appointment.id, estado: 'pendiente', turno_version: 1 } }), 3);
  } finally {
    await database.query('DROP TRIGGER fail_notification_insert ON notificaciones');
    await database.query('DROP FUNCTION fail_notification_insert()');
  }
});

test('una reserva con menos de 24 horas programa el aviso profesional de inmediato y omite el recordatorio del paciente', async () => {
  const f = await fixture();
  const start = moment.tz(zone).add(2, 'hours').startOf('hour');
  const date = start.format('YYYY-MM-DD');
  const schedule = await request('POST', `/profesionales/${f.professional.id}/horarios`, f.professionalUser.token, {
    dia_semana: start.isoWeekday(), hora_inicio: start.format('HH:mm:ss'),
    hora_fin: start.clone().add(30, 'minutes').format('HH:mm:ss'),
    vigente_desde: date, vigente_hasta: date,
  });
  assert.equal(schedule.status, 201);
  const created = await request('POST', '/turnos', f.patientUser.token, {
    profesional_id: f.professional.id, inicio: start.toISOString(),
  });
  assert.equal(created.status, 201);
  const appointment = await data<{ id: string }>(created);
  const notifications = await Notificacion.findAll({ where: { turno_id: appointment.id }, order: [['tipo', 'ASC']] });
  assert.deepEqual(notifications.map((item) => item.tipo), ['confirmacion_paciente', 'resumen_profesional']);
  assert.equal(notifications[1]?.programada_para.getTime(), notifications[0]?.programada_para.getTime());
});

test('la cancelación conserva trabajos ya enviados y cancela solo los pendientes', async () => {
  const f = await fixture();
  const created = await request('POST', '/turnos', f.patientUser.token, {
    profesional_id: f.professional.id, inicio: f.day.clone().hour(11).toISOString(),
  });
  assert.equal(created.status, 201);
  const appointment = await data<{ id: string }>(created);
  await Notificacion.update(
    { estado: 'enviada', enviada_en: new Date() },
    { where: { turno_id: appointment.id, tipo: 'confirmacion_paciente' } },
  );
  assert.equal((await request('DELETE', `/turnos/${appointment.id}?version=1`, f.patientUser.token)).status, 200);
  const notifications = await Notificacion.findAll({ where: { turno_id: appointment.id }, order: [['tipo', 'ASC']] });
  assert.deepEqual(notifications.map((item) => [item.tipo, item.estado]), [
    ['confirmacion_paciente', 'enviada'], ['recordatorio_paciente', 'cancelada'],
    ['resumen_profesional', 'cancelada'],
  ]);
});

test('un horario local con turno reservado al día UTC siguiente no puede modificarse ni darse de baja', async () => {
  const f = await fixture();
  const response = await request('POST', `/profesionales/${f.professional.id}/horarios`, f.professionalUser.token, {
    dia_semana: f.day.isoWeekday(), hora_inicio: '21:00:00', hora_fin: '23:00:00',
    vigente_desde: f.day.format('YYYY-MM-DD'), vigente_hasta: f.day.format('YYYY-MM-DD'),
  });
  assert.equal(response.status, 201);
  const schedule = await data<{ id: string }>(response);
  const reserved = await request('POST', '/turnos', f.patientUser.token, {
    profesional_id: f.professional.id, inicio: f.day.clone().hour(22).toISOString(),
  });
  assert.equal(reserved.status, 201);
  assert.equal((await request('PATCH', `/horarios/${schedule.id}`, f.professionalUser.token, { activo: false })).status, 409);
  assert.equal((await request('DELETE', `/horarios/${schedule.id}`, f.professionalUser.token)).status, 409);
  const appointment = await data<{ id: string }>(reserved);
  assert.equal((await request('DELETE', `/turnos/${appointment.id}?version=1`, f.patientUser.token)).status, 200);
  assert.equal((await request('DELETE', `/horarios/${schedule.id}`, f.professionalUser.token)).status, 204);
});

test('dos reservas y una reserva frente a un bloqueo se serializan por profesional', async () => {
  const f = await fixture();
  const other = await user(['paciente']);
  await Paciente.create({ usuario_id: other.instance.id, fecha_nacimiento: null });
  const first = f.day.clone().hour(12).toISOString();
  const reservations = await Promise.all([
    request('POST', '/turnos', f.patientUser.token, { profesional_id: f.professional.id, inicio: first }),
    request('POST', '/turnos', other.token, { profesional_id: f.professional.id, inicio: first }),
  ]);
  assert.deepEqual(reservations.map((response) => response.status).sort(), [201, 409]);
  const next = f.day.clone().hour(13).toISOString();
  const race = await Promise.all([
    request('POST', '/turnos', f.patientUser.token, { profesional_id: f.professional.id, inicio: next }),
    request('POST', `/profesionales/${f.professional.id}/bloqueos`, f.professionalUser.token, {
      inicio: next, fin: f.day.clone().hour(13).minute(30).toISOString(),
    }),
  ]);
  assert.deepEqual(race.map((response) => response.status).sort(), [201, 409]);
});

test('horarios y bloqueos permiten operaciones propias y ocultan las ajenas', async () => {
  const f = await fixture();
  const other = await fixture();
  const list = await request('GET', `/profesionales/${f.professional.id}/horarios`, f.professionalUser.token);
  const schedules = await data<Array<{ id: string }>>(list);
  assert.equal(schedules.length, 1);
  const id = schedules[0]?.id;
  assert.ok(id);
  assert.equal((await request('GET', `/horarios/${id}`, other.professionalUser.token)).status, 404);
  const updatedSchedule = await request('PATCH', `/horarios/${id}`, f.professionalUser.token, { hora_fin: '16:00:00' });
  assert.equal(updatedSchedule.status, 200);
  const scheduleData = await data<{ actualizado_en: string }>(updatedSchedule);
  assert.equal(typeof scheduleData.actualizado_en, 'string');
  assert.ok(Number.isFinite(Date.parse(scheduleData.actualizado_en)));
  const created = await request('POST', `/profesionales/${f.professional.id}/bloqueos`, f.professionalUser.token, {
    inicio: f.day.clone().hour(14).toISOString(), fin: f.day.clone().hour(15).toISOString(), motivo: 'Privado',
  });
  assert.equal(created.status, 201);
  const block = await data<{ id: string }>(created);
  assert.equal((await request('GET', `/bloqueos/${block.id}`, other.professionalUser.token)).status, 404);
  const updatedBlock = await request('PATCH', `/bloqueos/${block.id}`, f.professionalUser.token, { motivo: 'Otro' });
  assert.equal(updatedBlock.status, 200);
  const blockData = await data<{ actualizado_en: string }>(updatedBlock);
  assert.equal(typeof blockData.actualizado_en, 'string');
  assert.ok(Number.isFinite(Date.parse(blockData.actualizado_en)));
  assert.equal((await request('DELETE', `/bloqueos/${block.id}`, f.professionalUser.token)).status, 204);
  assert.equal((await request('DELETE', `/horarios/${id}`, f.professionalUser.token)).status, 204);
});

test('turnos respetan roles vigentes, titularidad profesional y el límite superior exclusivo', async () => {
  const f = await fixture();
  const multi = await user(['paciente', 'profesional']);
  const multiPatient = await Paciente.create({ usuario_id: multi.instance.id, fecha_nacimiento: null });
  await Profesional.create({
    usuario_id: multi.instance.id, zona_id: zoneId, matricula: randomUUID(),
    direccion_atencion: 'Direccion ficticia', duracion_consulta_min: 30,
  });
  const start = f.day.clone().subtract(20, 'days').hour(9).toDate();
  const historical = await Turno.create({
    paciente_id: multiPatient.id, profesional_id: f.professional.id, inicio: start,
    fin: new Date(start.getTime() + 30 * 60_000), estado: 'reservado', cancelado_en: null,
  });
  assert.equal((await request('PATCH', `/turnos/${historical.id}/estado`, multi.token, { estado: 'atendido', version: 1 })).status, 403);
  const bound = encodeURIComponent(start.toISOString());
  const filtered = await request('GET', `/turnos?hasta=${bound}`, multi.token);
  assert.equal(filtered.status, 200);
  assert.equal((await data<Array<{ id: string }>>(filtered)).some((item) => item.id === historical.id), false);
  const included = await request('GET', `/turnos?desde=${bound}`, multi.token);
  assert.equal((await data<Array<{ id: string }>>(included)).some((item) => item.id === historical.id), true);
  assert.equal((await request('GET', `/turnos?desde=${bound}&hasta=${bound}`, multi.token)).status, 400);
  const role = await Rol.findOne({ where: { codigo: 'paciente' } });
  assert.ok(role);
  await UsuarioRol.destroy({ where: { usuario_id: multi.instance.id, rol_id: role.id } });
  assert.equal((await request('GET', `/turnos/${historical.id}`, multi.token)).status, 404);
  const list = await request('GET', '/turnos', multi.token);
  assert.equal((await data<Array<{ id: string }>>(list)).some((item) => item.id === historical.id), false);
});

test('un paciente sin rol profesional no accede a la antigua agenda profesional', async () => {
  const f = await fixture();
  const other = await fixture();
  await Paciente.create({ usuario_id: f.professionalUser.instance.id, fecha_nacimiento: null });
  const patientRole = await Rol.findOne({ where: { codigo: 'paciente' } });
  const professionalRole = await Rol.findOne({ where: { codigo: 'profesional' } });
  assert.ok(patientRole);
  assert.ok(professionalRole);
  await UsuarioRol.create({ usuario_id: f.professionalUser.instance.id, rol_id: patientRole.id });
  const historical = await Turno.create({
    paciente_id: other.patient.id, profesional_id: f.professional.id,
    inicio: f.day.clone().subtract(20, 'days').hour(9).toDate(),
    fin: f.day.clone().subtract(20, 'days').hour(9).minute(30).toDate(),
    estado: 'atendido', cancelado_en: null,
  });
  await UsuarioRol.destroy({ where: { usuario_id: f.professionalUser.instance.id, rol_id: professionalRole.id } });
  assert.equal((await request('GET', `/turnos/${historical.id}`, f.professionalUser.token)).status, 404);
  const list = await request('GET', '/turnos', f.professionalUser.token);
  assert.equal((await data<Array<{ id: string }>>(list)).some((item) => item.id === historical.id), false);
});

test('la reserva revalida el rol después de esperar una baja concurrente', async () => {
  const f = await fixture();
  const role = await Rol.findOne({ where: { codigo: 'paciente' } });
  assert.ok(role);
  const transaction = await database.transaction();
  let committed = false;
  try {
    await Usuario.findByPk(f.patientUser.instance.id, { transaction, lock: transaction.LOCK.UPDATE });
    await UsuarioRol.destroy({ where: { usuario_id: f.patientUser.instance.id, rol_id: role.id }, transaction });
    const booking = request('POST', '/turnos', f.patientUser.token, {
      profesional_id: f.professional.id, inicio: f.day.clone().hour(11).toISOString(),
    });
    let waiting = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      const rows = await adminDatabase.query<{ waiting: string }>(
        `SELECT count(*)::text AS waiting FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%usuarios%' AND query LIKE '%FOR UPDATE%'`,
        { type: QueryTypes.SELECT },
      );
      if (Number(rows[0]?.waiting) > 0) { waiting = true; break; }
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    assert.equal(waiting, true, 'La reserva debe esperar el bloqueo del usuario');
    await transaction.commit();
    committed = true;
    assert.equal((await booking).status, 403);
    assert.equal(await Turno.count({ where: { paciente_id: f.patient.id } }), 0);
  } finally {
    if (!committed) await transaction.rollback();
  }
});

test('una baja y una reserva simultáneas no dejan un turno para un paciente sin rol', async () => {
  const f = await fixture();
  const adminRole = await Rol.findOne({ where: { codigo: 'administrador' } });
  assert.ok(adminRole);
  await UsuarioRol.create({ usuario_id: f.patientUser.instance.id, rol_id: adminRole.id });
  const admin = await user(['administrador']);
  const [reservation, deletion] = await Promise.all([
    request('POST', '/turnos', f.patientUser.token, {
      profesional_id: f.professional.id, inicio: f.day.clone().hour(11).toISOString(),
    }),
    request('DELETE', `/pacientes/${f.patient.id}`, admin.token),
  ]);
  assert.ok(
    (reservation.status === 201 && deletion.status === 409) ||
    (reservation.status === 403 && deletion.status === 204),
    `Reserva ${reservation.status}, baja ${deletion.status}`,
  );
  assert.equal(await Turno.count({ where: { paciente_id: f.patient.id, estado: 'reservado' } }), reservation.status === 201 ? 1 : 0);
});

test('fichas y notas protegen el acceso y exponen solo los campos del contrato', async () => {
  const f = await fixture();
  const other = await user(['profesional']);
  await Profesional.create({
    usuario_id: other.instance.id, zona_id: zoneId, matricula: randomUUID(),
    direccion_atencion: 'Direccion ficticia', duracion_consulta_min: 30,
  });
  const start = f.day.clone().subtract(20, 'days').hour(9).toDate();
  const attended = await Turno.create({
    paciente_id: f.patient.id, profesional_id: f.professional.id, inicio: start,
    fin: new Date(start.getTime() + 30 * 60_000), estado: 'atendido', cancelado_en: null,
  });
  assert.equal((await request('POST', '/fichas', f.patientUser.token, { paciente_id: f.patient.id })).status, 403);
  assert.equal((await request('POST', '/fichas', other.token, { paciente_id: f.patient.id })).status, 409);
  const created = await request('POST', '/fichas', f.professionalUser.token, { paciente_id: f.patient.id });
  assert.equal(created.status, 201);
  const ficha = await data<{ id: string }>(created);
  assert.equal((await request('GET', `/fichas/${ficha.id}`, other.token)).status, 404);
  assert.equal((await request('POST', `/fichas/${ficha.id}/notas`, f.professionalUser.token, { contenido: ' ' })).status, 400);
  assert.equal((await request('POST', `/fichas/${ficha.id}/notas`, f.professionalUser.token, {
    contenido: 'Nota ficticia', turno_id: randomUUID(),
  })).status, 400);
  const noteResponse = await request('POST', `/fichas/${ficha.id}/notas`, f.professionalUser.token, {
    contenido: 'Nota ficticia', turno_id: attended.id,
  });
  assert.equal(noteResponse.status, 201);
  const note = await data<{ id: string; creado_en: string } & Record<string, unknown>>(noteResponse);
  const expected = ['id', 'ficha_id', 'turno_id', 'contenido', 'creado_en', 'actualizado_en'].sort();
  assert.deepEqual(Object.keys(note).sort(), expected);
  const detail = await request('GET', `/fichas/${ficha.id}/notas/${note.id}`, f.professionalUser.token);
  assert.deepEqual(Object.keys(await data<Record<string, unknown>>(detail)).sort(), expected);
  const before = await request('GET', `/fichas/${ficha.id}/notas?hasta=${encodeURIComponent(note.creado_en)}`, f.professionalUser.token);
  assert.equal((await data<unknown[]>(before)).length, 0);
  const list = await request('GET', `/fichas/${ficha.id}/notas?desde=${encodeURIComponent(note.creado_en)}`, f.professionalUser.token);
  const notes = await data<Array<Record<string, unknown>>>(list);
  assert.equal(notes.length, 1);
  assert.deepEqual(Object.keys(notes[0] ?? {}).sort(), expected);
  assert.equal((await request('GET', `/fichas/${ficha.id}/notas`, other.token)).status, 404);
  assert.equal((await request('GET', `/fichas/${ficha.id}/notas?desde=${encodeURIComponent(note.creado_en)}&hasta=${encodeURIComponent(note.creado_en)}`, f.professionalUser.token)).status, 400);
});
