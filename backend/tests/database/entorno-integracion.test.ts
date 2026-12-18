import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Sequelize } from 'sequelize';
import { readDatabaseUrl } from '../../src/database/connection.ts';
import { runMigrations } from '../../src/database/migrator.ts';
import { seedIntegracion } from '../../src/database/seeders/integracion.ts';

if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL debe apuntar a una base exclusiva para pruebas');
const databaseUrl = readDatabaseUrl({ DATABASE_URL: process.env.TEST_DATABASE_URL });
const schema = `entorno_test_${randomUUID().replaceAll('-', '')}`;
const adminDatabase = new Sequelize(databaseUrl, { logging: false });
const database = new Sequelize(databaseUrl, {
  logging: false, dialectOptions: { options: `-c search_path=${schema},public` },
});
const password = 'password-ficticia-de-prueba';
const jwtSecret = 'test-secret-with-more-than-32-random-looking-bytes';
const frontendOrigin = 'http://127.0.0.1:5175';
let schemaCreated = false;
let server: ChildProcessWithoutNullStreams | undefined;
let baseUrl = '';

async function freePort(): Promise<number> {
  const listener = createServer();
  await new Promise<void>((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const address = listener.address();
  if (!address || typeof address === 'string') throw new Error('No se pudo reservar un puerto de prueba');
  await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

async function startServer() {
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}/api/v1`;
  const child = spawn(process.execPath, [fileURLToPath(new URL('../../src/server.ts', import.meta.url))], {
    env: {
      ...process.env, NODE_ENV: 'test', API_MODE: 'database', DATABASE_URL: databaseUrl,
      PGOPTIONS: `-c search_path=${schema},public`, JWT_SECRET: jwtSecret,
      CORS_ORIGIN: frontendOrigin, PORT: String(port),
    },
    stdio: 'pipe',
  });
  server = child;
  child.stderr.resume();
  await new Promise<void>((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => finish(new Error('El servidor no inició dentro del plazo')), 15000);
    const onError = () => finish(new Error('No se pudo iniciar el proceso del servidor'));
    const onExit = (code: number | null) => finish(new Error(`El servidor terminó antes de iniciar (código ${code})`));
    const onData = (chunk: Buffer) => {
      output += chunk.toString();
      if (output.includes(`API escuchando en el puerto ${port}`)) finish();
    };
    function finish(error?: Error) {
      clearTimeout(timer);
      child.off('error', onError);
      child.off('exit', onExit);
      child.stdout.off('data', onData);
      if (error) reject(error);
      else resolve();
    }
    child.once('error', onError);
    child.once('exit', onExit);
    child.stdout.on('data', onData);
  });
  child.stdout.resume();
}

async function stopServer() {
  const child = server;
  server = undefined;
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  if (!child.kill()) throw new Error('No se pudo detener el servidor de prueba');
  await exited;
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
  await database.transaction((transaction) => seedIntegracion(database, transaction, password));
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

test('el servidor persistente aplica configuración, contrato y conserva cambios al reiniciar', async () => {
  await startServer();
  const health = await fetch(`${baseUrl}/health`, { headers: { Origin: frontendOrigin } });
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('access-control-allow-origin'), frontendOrigin);
  assert.deepEqual(await health.json(), { data: { status: 'ok', mode: 'database' } });

  const preflightHeaders = {
    Origin: frontendOrigin, 'Access-Control-Request-Method': 'PATCH',
    'Access-Control-Request-Headers': 'authorization,content-type',
  };
  const preflight = await fetch(`${baseUrl}/me`, { method: 'OPTIONS', headers: preflightHeaders });
  assert.equal(preflight.headers.get('access-control-allow-origin'), frontendOrigin);
  assert.match(preflight.headers.get('access-control-allow-headers') ?? '', /authorization/i);
  const denied = await fetch(`${baseUrl}/me`, {
    method: 'OPTIONS', headers: { ...preflightHeaders, Origin: 'http://otro-origen.example' },
  });
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  assert.equal((await fetch(`${baseUrl}/me`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/me`, { headers: { Authorization: 'Bearer token-invalido' } })).status, 401);

  const login = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: frontendOrigin },
    body: JSON.stringify({ email: 'integracion.paciente@ejemplo.invalid', password }),
  });
  assert.equal(login.status, 200);
  assert.equal(login.headers.get('access-control-allow-origin'), frontendOrigin);
  const result = await login.json() as { data: { access_token: string; token_type: string; expires_in: number; usuario: { roles: string[] } } };
  assert.equal(result.data.token_type, 'Bearer');
  assert.equal(result.data.expires_in, 3600);
  assert.deepEqual(result.data.usuario.roles, ['paciente']);
  const authorization = { Authorization: `Bearer ${result.data.access_token}` };
  assert.equal((await fetch(`${baseUrl}/usuarios`, { headers: authorization })).status, 403);
  const update = await fetch(`${baseUrl}/me`, {
    method: 'PATCH', headers: { ...authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre: 'Persistencia verificada' }),
  });
  assert.equal(update.status, 200);

  await stopServer();
  await startServer();
  const profile = await fetch(`${baseUrl}/me`, { headers: authorization });
  assert.equal(profile.status, 200);
  const body = await profile.json() as { data: { nombre: string } };
  assert.equal(body.data.nombre, 'Persistencia verificada');
});
