import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Sequelize, UniqueConstraintError } from 'sequelize';
import { createApp } from '../../src/app.ts';
import { readDatabaseUrl } from '../../src/database/connection.ts';
import { runMigrations } from '../../src/database/migrator.ts';
import { seedIntegracion } from '../../src/database/seeders/integracion.ts';
import { defineModels } from '../../src/models/index.ts';
import { PasswordValidationError } from '../../src/services/password.service.ts';

if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL debe apuntar a una base exclusiva para pruebas');
const databaseUrl = readDatabaseUrl({ DATABASE_URL: process.env.TEST_DATABASE_URL });
const schema = `integracion_test_${randomUUID().replaceAll('-', '')}`;
const options = { logging: false, dialectOptions: { options: `-c search_path=${schema},public` } };
const adminDatabase = new Sequelize(databaseUrl, { logging: false });
let database = new Sequelize(databaseUrl, options);
let schemaCreated = false;
let server: Server | undefined;
let baseUrl = '';
const password = 'password-ficticia-de-prueba';

function runSeed(env: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, [fileURLToPath(new URL('../../src/database/seed-integracion.ts', import.meta.url))], {
    encoding: 'utf8',
    env: {
      ...process.env, DATABASE_URL: databaseUrl, NODE_ENV: 'test', INTEGRATION_DEMO_PASSWORD: password,
      PGOPTIONS: `-c search_path=${schema},public`, ...env,
    },
  });
}

async function startServer() {
  const app = createApp(
    { corsOrigin: 'http://localhost:5173' },
    { database, jwtSecret: 'test-secret-with-more-than-32-random-looking-bytes' },
  );
  server = await new Promise<Server>((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.on('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('El servidor no tiene un puerto TCP');
  baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
}

async function stopServer() {
  if (server) {
    const listener = server;
    server = undefined;
    await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  }
}

before(async () => {
  await runMigrations(adminDatabase);
  await adminDatabase.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await adminDatabase.query(
    `CREATE TABLE "${schema}".schema_migrations (nombre varchar(255) PRIMARY KEY, ejecutada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  );
  await adminDatabase.query(
    `CREATE TABLE "${schema}".schema_seeds (nombre varchar(255) PRIMARY KEY, ejecutada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  );
  await runMigrations(database);
});

after(async () => {
  try {
    await stopServer();
    await database.close();
    if (schemaCreated) await adminDatabase.query(`DROP SCHEMA "${schema}" CASCADE`);
  } finally {
    await adminDatabase.close();
  }
});

test('el seed revierte contraseñas inválidas y conflictos sin modificar datos existentes', async () => {
  const production = runSeed({ NODE_ENV: 'production' });
  assert.notEqual(production.status, 0);
  assert.match(production.stderr, /no usar en producción/);
  const missingPassword = runSeed({ INTEGRATION_DEMO_PASSWORD: '' });
  assert.notEqual(missingPassword.status, 0);
  assert.match(missingPassword.stderr, /INTEGRATION_DEMO_PASSWORD es obligatoria/);
  const { Usuario } = defineModels(database);
  await assert.rejects(database.transaction((transaction) => seedIntegracion(database, transaction, 'corta')), PasswordValidationError);
  assert.equal(await Usuario.count(), 0);

  const transaction = await database.transaction();
  try {
    const existing = await Usuario.create({
      nombre: 'Existente', apellido: 'Prueba', email: 'integracion.profesional1@ejemplo.invalid', password_hash: 'ficticio',
    }, { transaction });
    await assert.rejects(
      database.transaction({ transaction }, (savepoint) => seedIntegracion(database, savepoint, password)),
      UniqueConstraintError,
    );
    assert.equal(await Usuario.count({ transaction }), 1);
    assert.equal((await existing.reload({ transaction })).nombre, 'Existente');
  } finally {
    await transaction.rollback();
  }
});

test('el seed habilita roles, dos profesionales y persiste cambios tras reiniciar la API', async () => {
  const firstRun = runSeed();
  assert.equal(firstRun.status, 0, firstRun.stderr);
  assert.match(firstRun.stdout, /Datos de integración cargados/);
  const { Usuario, Profesional, ProfesionalEspecialidad, HorarioAtencion, FichaClinica, NotaClinica } = defineModels(database);
  const professionals = await Profesional.findAll({ order: [['matricula', 'ASC']] });
  assert.equal(professionals.length, 2);
  for (const professional of professionals) {
    assert.equal(professional.visible, true);
    assert.equal(await ProfesionalEspecialidad.count({ where: { profesional_id: professional.id } }), 1);
    assert.equal(await HorarioAtencion.count({ where: { profesional_id: professional.id } }), 5);
    assert.equal(await FichaClinica.count({ where: { profesional_id: professional.id } }), 1);
    assert.equal(await NotaClinica.count({ where: { profesional_id: professional.id } }), 1);
  }

  await startServer();
  const tokens: string[] = [];
  for (const [email, role] of [
    ['integracion.paciente@ejemplo.invalid', 'paciente'],
    ['integracion.admin@ejemplo.invalid', 'administrador'],
    ['integracion.profesional1@ejemplo.invalid', 'profesional'],
    ['integracion.profesional2@ejemplo.invalid', 'profesional'],
  ]) {
    const response = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }),
    });
    assert.equal(response.status, 200);
    const result = await response.json() as { data: { access_token: string; usuario: { roles: string[] } } };
    assert.deepEqual(result.data.usuario.roles, [role]);
    tokens.push(result.data.access_token);
  }
  const [patientToken, adminToken, firstToken, secondToken] = tokens;
  assert.ok(patientToken && adminToken && firstToken && secondToken);
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  assert.equal((await fetch(`${baseUrl}/usuarios`, { headers: auth(adminToken) })).status, 200);
  assert.equal((await fetch(`${baseUrl}/usuarios`, { headers: auth(patientToken) })).status, 403);
  assert.equal((await fetch(`${baseUrl}/profesionales/${professionals[0]?.id}/horarios`, { headers: auth(firstToken) })).status, 200);
  assert.equal((await fetch(`${baseUrl}/profesionales/${professionals[1]?.id}/horarios`, { headers: auth(secondToken) })).status, 200);
  assert.equal((await fetch(`${baseUrl}/profesionales/${professionals[1]?.id}/horarios`, { headers: auth(firstToken) })).status, 404);
  const listing = await fetch(`${baseUrl}/profesionales`);
  assert.equal(listing.status, 200);
  const result = await listing.json() as { data: unknown[] };
  assert.equal(result.data.length, 2);

  const update = await fetch(`${baseUrl}/me`, {
    method: 'PATCH', headers: { ...auth(patientToken), 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre: 'Cambio conservado' }),
  });
  assert.equal(update.status, 200);
  const secondRun = runSeed();
  assert.equal(secondRun.status, 0, secondRun.stderr);
  assert.match(secondRun.stdout, /ya fueron cargados/);
  assert.equal((await Usuario.findOne({ where: { email: 'integracion.paciente@ejemplo.invalid' } }))?.nombre, 'Cambio conservado');

  await stopServer();
  await database.close();
  database = new Sequelize(databaseUrl, options);
  await startServer();
  const profile = await fetch(`${baseUrl}/me`, { headers: auth(patientToken) });
  assert.equal(profile.status, 200);
  const body = await profile.json() as { data: { nombre: string } };
  assert.equal(body.data.nombre, 'Cambio conservado');
});
