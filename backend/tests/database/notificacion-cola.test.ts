import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Sequelize } from 'sequelize';
import { readDatabaseUrl } from '../../src/database/connection.ts';
import { runMigrations } from '../../src/database/migrator.ts';
import { defineModels } from '../../src/models/index.ts';
import { createNotificacionColaService } from '../../src/services/notificacion-cola.service.ts';
import { createNotificacionWorker } from '../../src/services/notificacion-worker.service.ts';
import { startNotificationRunner } from '../../src/services/notificacion-runner.service.ts';
import { createResendEmailService } from '../../src/services/email.service.ts';
import type { AppointmentEmail } from '../../src/services/email.service.ts';

if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL debe apuntar a una base exclusiva para pruebas');
const url = readDatabaseUrl({ DATABASE_URL: process.env.TEST_DATABASE_URL });
const schema = `cola_test_${randomUUID().replaceAll('-', '')}`;
const adminDatabase = new Sequelize(url, { logging: false });
const database = new Sequelize(url, {
  logging: false,
  dialectOptions: { options: `-c search_path=${schema},public` },
});
const models = defineModels(database);
const { Usuario, Rol, UsuarioRol, Zona, Paciente, Profesional, Turno, Notificacion } = models;
const queue = createNotificacionColaService(models);
let schemaCreated = false;

before(async () => {
  await runMigrations(adminDatabase);
  await adminDatabase.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await adminDatabase.query(`CREATE TABLE "${schema}".schema_migrations (nombre varchar(255) PRIMARY KEY, ejecutada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`);
  await runMigrations(database);
});

beforeEach(async () => {
  await Notificacion.destroy({ where: {} });
});

after(async () => {
  try {
    await database.close();
    if (schemaCreated) await adminDatabase.query(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await adminDatabase.close();
  }
});

async function fixture() {
  const suffix = randomUUID();
  const user = await Usuario.create({
    nombre: 'Test', apellido: 'Ficticio', email: `${suffix}@example.invalid`, password_hash: 'hash-ficticio',
  });
  const professionalUser = await Usuario.create({
    nombre: 'Profesional', apellido: 'Ficticio', email: `profesional-${suffix}@example.invalid`, password_hash: 'hash-ficticio',
  });
  const role = await Rol.findOne({ where: { codigo: 'profesional' } });
  assert.ok(role);
  await UsuarioRol.create({ usuario_id: professionalUser.id, rol_id: role.id });
  const zone = await Zona.create({ nombre: suffix, provincia: 'Buenos Aires' });
  const patient = await Paciente.create({ usuario_id: user.id });
  const professional = await Profesional.create({
    usuario_id: professionalUser.id, zona_id: zone.id, matricula: suffix, direccion_atencion: 'Ficticia', duracion_consulta_min: 30,
  });
  const start = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const turno = await Turno.create({
    paciente_id: patient.id, profesional_id: professional.id, inicio: start,
    fin: new Date(start.getTime() + 30 * 60 * 1000), estado: 'reservado', cancelado_en: null,
  });
  const notification = await Notificacion.create({
    turno_id: turno.id, turno_version: 1, tipo: 'confirmacion_paciente',
    estado: 'pendiente', programada_para: new Date(Date.now() - 60_000),
  });
  return { turno, notification, user, professionalUser, role };
}

test('el consumidor entrega al adaptador datos mínimos y registra la confirmación', async () => {
  const { turno, notification, user } = await fixture();
  const messages: AppointmentEmail[] = [];
  const worker = createNotificacionWorker(models, {
    sendAppointment: async (message) => { messages.push(message); },
  });
  assert.equal(await worker.processNext(), 'sent');
  assert.equal(messages.length, 1);
  assert.deepEqual(messages[0], {
    recipient: user.email,
    tipo: 'confirmacion_paciente',
    inicio: turno.inicio,
    idempotencyKey: notification.id,
  });
  assert.equal((await Notificacion.findByPk(notification.id))?.estado, 'enviada');
  assert.equal(await worker.processNext(), 'empty');
});

test('el ciclo automático entrega una confirmación usando el adaptador y registra el resultado', async () => {
  const { notification, user } = await fixture();
  let request: RequestInit | undefined;
  let notify: (() => void) | undefined;
  const received = new Promise<void>((resolve) => { notify = resolve; });
  const sender = createResendEmailService({
    apiKey: 'clave-ficticia', from: 'portal@example.invalid', frontendOrigin: 'https://portal.example.invalid',
  }, async (_url, init) => {
    request = init;
    notify?.();
    return Response.json({ id: 'mensaje-ficticio' });
  });
  const stop = startNotificationRunner(createNotificacionWorker(models, sender));
  const timeout = setTimeout(() => notify?.(), 10_000);
  try {
    await received;
  } finally {
    clearTimeout(timeout);
    await stop();
  }
  assert.ok(request);
  assert.equal(new Headers(request.headers).get('Idempotency-Key'), `turno/${notification.id}`);
  const body = JSON.parse(String(request.body)) as { to: string[] };
  assert.deepEqual(body.to, [user.email]);
  assert.equal((await Notificacion.findByPk(notification.id))?.estado, 'enviada');
});

test('el consumidor entrega también los recordatorios pendientes', async () => {
  const { notification } = await fixture();
  await notification.update({ tipo: 'recordatorio_paciente' });
  const messages: AppointmentEmail[] = [];
  const worker = createNotificacionWorker(models, {
    sendAppointment: async (message) => { messages.push(message); },
  });
  assert.equal(await worker.processNext(), 'sent');
  assert.equal(messages[0]?.tipo, 'recordatorio_paciente');
});

test('el aviso profesional se entrega al profesional, no al paciente', async () => {
  const { turno, notification, user, professionalUser } = await fixture();
  await notification.update({ tipo: 'resumen_profesional' });
  const messages: AppointmentEmail[] = [];
  const worker = createNotificacionWorker(models, {
    sendAppointment: async (message) => { messages.push(message); },
  });
  assert.equal(await worker.processNext(), 'sent');
  assert.deepEqual(messages, [{
    recipient: professionalUser.email, tipo: 'resumen_profesional',
    inicio: turno.inicio, idempotencyKey: notification.id,
  }]);
  assert.notEqual(messages[0]?.recipient, user.email);
  assert.equal((await Notificacion.findByPk(notification.id))?.estado, 'enviada');
});

test('no se envía el aviso profesional si la cuenta está inactiva o perdió el rol', async () => {
  for (const reason of ['inactive', 'role'] as const) {
    const { notification, professionalUser, role } = await fixture();
    await notification.update({ tipo: 'resumen_profesional' });
    if (reason === 'inactive') await professionalUser.update({ estado: 'inactivo' });
    else await UsuarioRol.destroy({ where: { usuario_id: professionalUser.id, rol_id: role.id } });
    let sends = 0;
    const worker = createNotificacionWorker(models, {
      sendAppointment: async () => { sends++; },
    });
    assert.equal(await worker.processNext(), 'cancelled');
    assert.equal(sends, 0);
    assert.equal((await Notificacion.findByPk(notification.id))?.estado, 'cancelada');
  }
});

test('se descarta el aviso profesional de un turno reprogramado después de reclamarlo', async () => {
  const { turno, notification } = await fixture();
  await notification.update({ tipo: 'resumen_profesional' });
  const result = await queue.claimNext();
  assert.equal(result.status, 'claimed');
  if (result.status !== 'claimed') throw new Error('Se esperaba una reclamación');
  await turno.update({ version: 2 });
  let sends = 0;
  const worker = createNotificacionWorker(models, {
    sendAppointment: async () => { sends++; },
  });
  assert.equal(await worker.deliverClaim(result.claim), 'cancelled');
  assert.equal(sends, 0);
});

test('el fallo del aviso profesional se reintenta sin afectar el turno ni guardar datos privados', async () => {
  const { turno, notification } = await fixture();
  await notification.update({ tipo: 'resumen_profesional' });
  const worker = createNotificacionWorker(models, {
    sendAppointment: async () => { throw new Error('dato privado del proveedor'); },
  });
  assert.equal(await worker.processNext(), 'failed');
  const saved = await Notificacion.findByPk(notification.id);
  assert.equal(saved?.estado, 'pendiente');
  assert.equal(saved?.ultimo_error, 'No se pudo enviar la notificación');
  assert.equal((await Turno.findByPk(turno.id))?.estado, 'reservado');
});

test('un fallo del adaptador queda sanitizado y no modifica la reserva', async () => {
  const { turno, notification } = await fixture();
  const worker = createNotificacionWorker(models, {
    sendAppointment: async () => { throw new Error('dato privado del proveedor'); },
  });
  assert.equal(await worker.processNext(), 'failed');
  const saved = await Notificacion.findByPk(notification.id);
  assert.equal(saved?.estado, 'pendiente');
  assert.equal(saved?.ultimo_error, 'No se pudo enviar la notificación');
  assert.equal((await Turno.findByPk(turno.id))?.estado, 'reservado');
});

test('antes de enviar se descarta un turno cancelado después de la reclamación', async () => {
  const { turno, notification } = await fixture();
  let sends = 0;
  const worker = createNotificacionWorker(models, {
    sendAppointment: async () => { sends += 1; },
  });
  const result = await queue.claimNext();
  assert.equal(result.status, 'claimed');
  if (result.status !== 'claimed') throw new Error('Se esperaba una reclamación');
  await turno.update({ estado: 'cancelado', cancelado_en: new Date(), version: 2 });
  assert.equal(await worker.deliverClaim(result.claim), 'cancelled');
  assert.equal(sends, 0);
  assert.equal((await Notificacion.findByPk(notification.id))?.estado, 'cancelada');
});

test('antes de enviar se descarta una versión reemplazada después de la reclamación', async () => {
  const { turno, notification } = await fixture();
  let sends = 0;
  const worker = createNotificacionWorker(models, {
    sendAppointment: async () => { sends += 1; },
  });
  const result = await queue.claimNext();
  assert.equal(result.status, 'claimed');
  if (result.status !== 'claimed') throw new Error('Se esperaba una reclamación');
  await turno.update({ version: 2 });
  assert.equal(await worker.deliverClaim(result.claim), 'cancelled');
  assert.equal(sends, 0);
  assert.equal((await Notificacion.findByPk(notification.id))?.estado, 'cancelada');
});

test('no se envía un aviso atrasado cuando el turno ya comenzó', async () => {
  const { turno, notification } = await fixture();
  await turno.update({
    inicio: new Date(Date.now() - 60 * 60 * 1000),
    fin: new Date(Date.now() - 30 * 60 * 1000),
  });
  let sends = 0;
  const worker = createNotificacionWorker(models, {
    sendAppointment: async () => { sends += 1; },
  });
  assert.equal(await worker.processNext(), 'cancelled');
  assert.equal(sends, 0);
  assert.equal((await Notificacion.findByPk(notification.id))?.estado, 'cancelada');
});

test('el consumidor no envía una reclamación vencida o reemplazada', async () => {
  const { notification } = await fixture();
  let sends = 0;
  const worker = createNotificacionWorker(models, {
    sendAppointment: async () => { sends += 1; },
  });
  const first = await queue.claimNext();
  assert.equal(first.status, 'claimed');
  if (first.status !== 'claimed') throw new Error('Se esperaba una reclamación');
  await database.query(`UPDATE notificaciones SET actualizado_en = CURRENT_TIMESTAMP - INTERVAL '6 minutes' WHERE id = $id`, {
    bind: { id: notification.id },
  });
  assert.equal(await worker.deliverClaim(first.claim), 'lost');
  const second = await queue.claimNext();
  assert.equal(second.status, 'claimed');
  if (second.status !== 'claimed') throw new Error('Se esperaba una reclamación');
  assert.equal(await worker.deliverClaim(first.claim), 'lost');
  assert.equal(await worker.deliverClaim(second.claim), 'sent');
  assert.equal(sends, 1);
});

test('dos trabajadores no reclaman el mismo trabajo y se registra el envío', async () => {
  const { notification } = await fixture();
  const results = await Promise.all([queue.claimNext(), queue.claimNext()]);
  const claims = results.filter((result) => result.status === 'claimed');
  assert.equal(claims.length, 1);
  const result = claims[0];
  assert.ok(result && result.status === 'claimed');
  assert.equal(result.claim.id, notification.id);
  assert.equal(result.claim.attempt, 1);
  assert.equal(await queue.markSent(result.claim), true);
  assert.equal(await queue.markSent(result.claim), false);
  const saved = await Notificacion.findByPk(notification.id);
  assert.equal(saved?.estado, 'enviada');
  assert.ok(saved?.enviada_en);
});

test('los fallos quedan sanitizados, se reintentan con espera y terminan tras tres intentos', async () => {
  const { notification } = await fixture();
  for (let attempt = 1; attempt <= 3; attempt++) {
    const result = await queue.claimNext();
    assert.equal(result.status, 'claimed');
    if (result.status !== 'claimed') throw new Error('Se esperaba una reclamación');
    assert.equal(result.claim.attempt, attempt);
    assert.equal(await queue.markFailed(result.claim), true);
    const saved = await Notificacion.findByPk(notification.id);
    assert.equal(saved?.ultimo_error, 'No se pudo enviar la notificación');
    assert.equal(saved?.estado, attempt === 3 ? 'fallida' : 'pendiente');
    if (attempt < 3) {
      assert.ok(saved && saved.programada_para.getTime() > Date.now());
      assert.equal((await queue.claimNext()).status, 'empty');
      await database.query(`UPDATE notificaciones SET programada_para = CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE id = $id`, {
        bind: { id: notification.id },
      });
    }
  }
  assert.equal((await queue.claimNext()).status, 'empty');
});

test('una reclamación vencida se recupera y el trabajador anterior no puede confirmar ni fallar', async () => {
  const { notification } = await fixture();
  const first = await queue.claimNext();
  assert.equal(first.status, 'claimed');
  if (first.status !== 'claimed') throw new Error('Se esperaba una reclamación');
  assert.equal((await queue.claimNext()).status, 'empty');
  await database.query(`UPDATE notificaciones SET actualizado_en = CURRENT_TIMESTAMP - INTERVAL '6 minutes' WHERE id = $id`, {
    bind: { id: notification.id },
  });
  const second = await queue.claimNext();
  assert.equal(second.status, 'claimed');
  if (second.status !== 'claimed') throw new Error('Se esperaba una reclamación');
  assert.equal(second.claim.attempt, 2);
  assert.equal(await queue.markSent(first.claim), false);
  assert.equal(await queue.markFailed(first.claim), false);
  assert.equal(await queue.markSent(second.claim), true);
});

test('se cancelan trabajos de una versión obsoleta y no se reclaman trabajos futuros', async () => {
  const { turno, notification } = await fixture();
  await turno.update({ version: 2 });
  assert.equal((await queue.claimNext()).status, 'cancelled');
  assert.equal((await Notificacion.findByPk(notification.id))?.estado, 'cancelada');
  await Notificacion.create({
    turno_id: turno.id, turno_version: 2, tipo: 'recordatorio_paciente',
    estado: 'pendiente', programada_para: new Date(Date.now() + 60_000),
  });
  await Notificacion.create({
    turno_id: turno.id, turno_version: 2, tipo: 'resumen_profesional',
    estado: 'pendiente', programada_para: new Date(Date.now() + 60_000),
  });
  assert.equal((await queue.claimNext()).status, 'empty');
});

test('no se reclama una notificación cuyo turno ya no está reservado', async () => {
  const { turno, notification } = await fixture();
  await turno.update({ estado: 'cancelado', cancelado_en: new Date() });
  assert.equal((await queue.claimNext()).status, 'cancelled');
  assert.equal((await Notificacion.findByPk(notification.id))?.estado, 'cancelada');
});

test('una reclamación vencida tras el último intento queda fallida', async () => {
  const { notification } = await fixture();
  await database.query(`
    UPDATE notificaciones SET estado = 'enviando', intentos = 3,
      actualizado_en = CURRENT_TIMESTAMP - INTERVAL '6 minutes'
    WHERE id = $id
  `, { bind: { id: notification.id } });
  assert.equal((await queue.claimNext()).status, 'exhausted');
  const saved = await Notificacion.findByPk(notification.id);
  assert.equal(saved?.estado, 'fallida');
  assert.equal(saved?.ultimo_error, 'Se agotaron los intentos de envío');
});
