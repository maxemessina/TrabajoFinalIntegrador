import { randomUUID } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Sequelize } from 'sequelize';
import { readDatabaseUrl } from '../../src/database/connection.ts';
import { runMigrations } from '../../src/database/migrator.ts';
import { defineModels } from '../../src/models/index.ts';
import { createNotificacionColaService } from '../../src/services/notificacion-cola.service.ts';

if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL debe apuntar a una base exclusiva para pruebas');
const url = readDatabaseUrl({ DATABASE_URL: process.env.TEST_DATABASE_URL });
const schema = `cola_test_${randomUUID().replaceAll('-', '')}`;
const adminDatabase = new Sequelize(url, { logging: false });
const database = new Sequelize(url, {
  logging: false,
  dialectOptions: { options: `-c search_path=${schema},public` },
});
const models = defineModels(database);
const { Usuario, Zona, Paciente, Profesional, Turno, Notificacion } = models;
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
  const zone = await Zona.create({ nombre: suffix, provincia: 'Buenos Aires' });
  const patient = await Paciente.create({ usuario_id: user.id });
  const professional = await Profesional.create({
    usuario_id: user.id, zona_id: zone.id, matricula: suffix, direccion_atencion: 'Ficticia', duracion_consulta_min: 30,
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
  return { turno, notification };
}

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

test('se cancelan trabajos de una versión obsoleta y no se reclaman trabajos futuros o clínicos', async () => {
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
    estado: 'pendiente', programada_para: new Date(Date.now() - 60_000),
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
