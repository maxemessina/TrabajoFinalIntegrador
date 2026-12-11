import { createHash, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { Sequelize } from 'sequelize';
import express from 'express';
import { createApp } from '../../src/app.ts';
import { readDatabaseUrl } from '../../src/database/connection.ts';
import { runMigrations } from '../../src/database/migrator.ts';
import { defineModels } from '../../src/models/index.ts';
import { createAuthService } from '../../src/services/auth.service.ts';
import { createEmailVerificationService } from '../../src/services/email-verification.service.ts';
import { createVerificacionEmail } from '../../src/database/migrations/013_create_verificacion_email.ts';
import type { PasswordResetEmail } from '../../src/services/email.service.ts';
import { createResendEmailService, EmailDeliveryError } from '../../src/services/email.service.ts';
import { createAccessTokenService } from '../../src/services/access-token.service.ts';
import { verifyPassword } from '../../src/services/password.service.ts';
import { requireAuth, requireRoles } from '../../src/middleware/auth.ts';
import { errorHandler } from '../../src/middleware/errors.ts';
import { HttpError } from '../../src/http-error.ts';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL debe apuntar a una base exclusiva para pruebas');
}

const databaseUrl = readDatabaseUrl({ DATABASE_URL: process.env.TEST_DATABASE_URL });
const schema = `auth_test_${randomUUID().replaceAll('-', '')}`;
const databaseOptions = { logging: false, dialectOptions: { options: `-c search_path=${schema},public` } };
const adminDatabase = new Sequelize(databaseUrl, { logging: false });
const database = new Sequelize(databaseUrl, databaseOptions);
const authDatabase = new Sequelize(databaseUrl, databaseOptions);
const { Usuario, Rol, UsuarioRol, Paciente, TokenRecuperacion, TokenVerificacionEmail } = defineModels(database);
const jwtSecret = 'test-secret-with-more-than-32-random-looking-bytes';
const emails: PasswordResetEmail[] = [];
const emailService = {
  async sendPasswordReset(message: PasswordResetEmail) {
    emails.push(message);
  },
};
let server: Server;
let adminServer: Server;
let baseUrl: string;
let adminBaseUrl: string;
let schemaCreated = false;

before(async () => {
  await runMigrations(adminDatabase);
  await adminDatabase.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;
  await adminDatabase.query(
    `CREATE TABLE "${schema}".schema_migrations (nombre varchar(255) PRIMARY KEY, ejecutada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  );
  await runMigrations(database);
  const app = createApp(
    { corsOrigin: 'http://localhost:5173' },
    { database: authDatabase, jwtSecret, emailService },
  );
  const authService = createAuthService(authDatabase, jwtSecret, emailService);
  const adminApp = express();
  adminApp.get('/test-admin', requireAuth(authService), requireRoles('administrador'), (_request, response) => {
    response.status(200).json({ data: { status: 'ok' } });
  });
  adminApp.use(errorHandler);
  server = await new Promise<Server>((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.on('error', reject);
  });
  adminServer = await new Promise<Server>((resolve, reject) => {
    const listener = adminApp.listen(0, '127.0.0.1', () => resolve(listener));
    listener.on('error', reject);
  });
  const address = server.address();
  const adminAddress = adminServer.address();
  if (!address || typeof address === 'string' || !adminAddress || typeof adminAddress === 'string') {
    throw new Error('El servidor de prueba no tiene un puerto TCP');
  }
  baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
  adminBaseUrl = `http://127.0.0.1:${adminAddress.port}/test-admin`;
});

after(async () => {
  try {
    if (server) {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => error ? reject(error) : resolve()));
    }
    if (adminServer) {
      await new Promise<void>((resolve, reject) =>
        adminServer.close((error) => error ? reject(error) : resolve()));
    }
    await Promise.all([database.close(), authDatabase.close()]);
    if (schemaCreated) {
      await adminDatabase.query(`DROP SCHEMA "${schema}" CASCADE`);
    }
  } finally {
    await adminDatabase.close();
  }
});

async function post(path: string, body: unknown, token?: string): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function readJson<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>;
}

test('registro valida el DTO y crea usuario, rol y perfil de forma segura', async () => {
  const email = `auth-${randomUUID()}@example.invalid`;
  const password = 'contraseña-segura-1';
  const invalid = await post('/auth/registro', {
    nombre: 'Ana', apellido: 'Ejemplo', email, password, rol: 'administrador',
  });
  assert.equal(invalid.status, 400);

  const response = await post('/auth/registro', {
    nombre: ' Ana ', apellido: ' Ejemplo ', email: ` ${email.toUpperCase()} `, password,
    fecha_nacimiento: '1990-01-01',
  });
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('location')?.startsWith('/api/v1/pacientes/'), true);
  const result = await readJson<{ data: { usuario: Record<string, unknown>; paciente: Record<string, unknown> } }>(response);
  const userId = result.data.usuario.id;
  assert.equal(result.data.usuario.email, email.toLowerCase());
  assert.deepEqual(result.data.usuario.roles, ['paciente']);
  assert.equal(result.data.paciente.usuario_id, userId);
  assert.equal(result.data.paciente.fecha_nacimiento, '1990-01-01');
  assert.equal(result.data.paciente.activo, true);
  assert.equal('password_hash' in result.data.usuario, false);
  const user = await Usuario.findByPk(String(userId));
  assert.ok(user);
  assert.notEqual(user.password_hash, password);
  assert.match(user.password_hash, /^scrypt\$/);
  assert.equal(await verifyPassword(password, user.password_hash), true);
  assert.equal(await Paciente.count({ where: { usuario_id: user.id } }), 1);
  assert.deepEqual((await Rol.findAll({
    include: [{ model: Usuario, as: 'usuarios', where: { id: user.id }, through: { attributes: [] } }],
  })).map((role) => role.codigo), ['paciente']);

  const duplicate = await post('/auth/registro', {
    nombre: 'Ana', apellido: 'Ejemplo', email: email.toUpperCase(), password,
  });
  assert.equal(duplicate.status, 409);
  assert.equal(await Usuario.count({ where: { email: email.toLowerCase() } }), 1);

  const futureDate = await post('/auth/registro', {
    nombre: 'Ana', apellido: 'Ejemplo', email: `fecha-${randomUUID()}@example.invalid`,
    password, fecha_nacimiento: '2099-01-01',
  });
  assert.equal(futureDate.status, 400);
});

test('login y registro protegidos requieren CAPTCHA válido antes de acceder a la autenticación', async () => {
  const checked: string[] = [];
  const app = createApp(
    { corsOrigin: 'http://localhost:5173' },
    {
      database: authDatabase, jwtSecret, emailService,
      captchaVerifier: {
        async verify(token) {
          checked.push(token);
          if (token === 'proveedor-caido') throw new HttpError(503, 'SERVICE_UNAVAILABLE', 'Proveedor no disponible');
          if (token !== 'token-valido') throw new HttpError(400, 'VALIDATION_ERROR', 'CAPTCHA inválido');
        },
      },
    },
  );
  const listener = await new Promise<Server>((resolve, reject) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    instance.on('error', reject);
  });
  try {
    const address = listener.address();
    if (!address || typeof address === 'string') throw new Error('El servidor no tiene un puerto TCP');
    const base = `http://127.0.0.1:${address.port}/api/v1`;
    const email = `captcha-${randomUUID()}@example.invalid`;
    const registration = { nombre: 'Captcha', apellido: 'Prueba', email, password: 'contraseña-segura-1' };
    const login = { email, password: 'contraseña-segura-1' };
    async function request(path: string, body: object) {
      return fetch(`${base}${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
    }

    for (const [path, body] of [['/auth/registro', registration], ['/auth/login', login]] as const) {
      assert.equal((await request(path, body)).status, 400);
      assert.equal((await request(path, { ...body, captcha_token: '' })).status, 400);
      assert.equal((await request(path, { ...body, captcha_token: 'x'.repeat(8193) })).status, 400);
      assert.equal((await request(path, { ...body, captcha_token: 'token-valido', desconocido: true })).status, 400);
      assert.equal((await request(path, { ...body, captcha_token: 'token-invalido' })).status, 400);
      assert.equal((await request(path, { ...body, captcha_token: 'proveedor-caido' })).status, 503);
    }
    assert.equal(await Usuario.count({ where: { email } }), 0);
    assert.equal((await request('/auth/registro', { ...registration, captcha_token: 'token-valido' })).status, 201);
    assert.equal((await request('/auth/login', { ...login, captcha_token: 'token-valido' })).status, 200);
    assert.deepEqual(checked, [
      'token-invalido', 'proveedor-caido', 'token-invalido', 'proveedor-caido', 'token-valido', 'token-valido',
    ]);
  } finally {
    await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  }
});

test('login, perfil propio, permisos, desactivación y roles vigentes', async () => {
  const email = `login-${randomUUID()}@example.invalid`;
  const password = 'contraseña-segura-2';
  const registration = await post('/auth/registro', {
    nombre: 'Paciente', apellido: 'Autenticado', email, password,
  });
  const registered = await readJson<{ data: { usuario: { id: string } } }>(registration);
  const userId = registered.data.usuario.id;

  const login = await post('/auth/login', { email: email.toUpperCase(), password });
  assert.equal(login.status, 200);
  const response = await readJson<{ data: { access_token: string; token_type: string; expires_in: number; usuario: Record<string, unknown> } }>(login);
  assert.equal(response.data.token_type, 'Bearer');
  assert.equal(response.data.expires_in, 3600);
  assert.deepEqual(response.data.usuario.roles, ['paciente']);
  assert.equal('password_hash' in response.data.usuario, false);

  const profile = await fetch(`${baseUrl}/me`, { headers: { Authorization: `Bearer ${response.data.access_token}` } });
  assert.equal(profile.status, 200);
  const profileBody = await readJson<{ data: Record<string, unknown> }>(profile);
  assert.equal(profileBody.data.id, userId);
  assert.equal('password_hash' in profileBody.data, false);

  const missingToken = await fetch(`${baseUrl}/me`);
  assert.equal(missingToken.status, 401);
  const invalidToken = await fetch(`${baseUrl}/me`, { headers: { Authorization: 'Bearer invalid' } });
  assert.equal(invalidToken.status, 401);
  const invalidPassword = await post('/auth/login', { email, password: 'password equivocada' });
  const unknownAccount = await post('/auth/login', { email: `no-existe-${randomUUID()}@example.invalid`, password });
  assert.equal(invalidPassword.status, 401);
  assert.deepEqual(await readJson(invalidPassword), await readJson(unknownAccount));

  const deniedAdmin = await fetch(adminBaseUrl, {
    headers: { Authorization: `Bearer ${response.data.access_token}` },
  });
  assert.equal(deniedAdmin.status, 403);
  const adminRole = await Rol.findOne({ where: { codigo: 'administrador' } });
  assert.ok(adminRole);
  await UsuarioRol.create({ usuario_id: userId, rol_id: adminRole.id });
  const allowedAdmin = await fetch(adminBaseUrl, {
    headers: { Authorization: `Bearer ${response.data.access_token}` },
  });
  assert.equal(allowedAdmin.status, 200);
  await UsuarioRol.destroy({ where: { usuario_id: userId, rol_id: adminRole.id } });
  const roleRemoved = await fetch(adminBaseUrl, {
    headers: { Authorization: `Bearer ${response.data.access_token}` },
  });
  assert.equal(roleRemoved.status, 403);

  const updated = await fetch(`${baseUrl}/me`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${response.data.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ nombre: 'Nombre actualizado', telefono: null }),
  });
  assert.equal(updated.status, 200);
  const updatedBody = await readJson<{ data: Record<string, unknown> }>(updated);
  assert.equal(updatedBody.data.nombre, 'Nombre actualizado');
  assert.equal(updatedBody.data.telefono, null);
  assert.equal(typeof updatedBody.data.actualizado_en, 'string');
  assert.ok(Number.isFinite(Date.parse(String(updatedBody.data.actualizado_en))));
  const forbiddenUpdate = await fetch(`${baseUrl}/me`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${response.data.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ rol: 'administrador' }),
  });
  assert.equal(forbiddenUpdate.status, 400);

  await Usuario.update({ estado: 'inactivo' }, { where: { id: userId } });
  const inactiveToken = await fetch(`${baseUrl}/me`, { headers: { Authorization: `Bearer ${response.data.access_token}` } });
  const inactiveLogin = await post('/auth/login', { email, password });
  assert.equal(inactiveToken.status, 401);
  assert.equal(inactiveLogin.status, 401);
});

test('recuperación no enumera cuentas y consume tokens de manera atómica', async () => {
  const email = `recovery-${randomUUID()}@example.invalid`;
  const password = 'contraseña-inicial-3';
  await post('/auth/registro', { nombre: 'Ana', apellido: 'Ejemplo', email, password });
  const known = await post('/auth/recuperacion', { email });
  const unknown = await post('/auth/recuperacion', { email: `ausente-${randomUUID()}@example.invalid` });
  assert.equal(known.status, 202);
  assert.equal(unknown.status, 202);
  const knownResponse = await readJson(known);
  assert.deepEqual(knownResponse, await readJson(unknown));
  assert.equal(emails.length, 1);
  const firstEmail = emails[0];
  assert.ok(firstEmail);
  assert.equal(firstEmail.recipient, email);
  assert.equal(firstEmail.token.length, 43);
  assert.equal(firstEmail.expiresAt.getTime() > Date.now(), true);
  const expectedHash = createHash('sha256').update(firstEmail.token).digest('hex');
  const stored = await TokenRecuperacion.findOne({ where: { token_hash: expectedHash } });
  assert.ok(stored);
  assert.notEqual(stored.token_hash, firstEmail.token);
  assert.equal(stored.expira_en.getTime() - Date.now() <= 30 * 60 * 1000, true);

  await post('/auth/recuperacion', { email });
  const secondEmail = emails[1];
  assert.ok(secondEmail);
  const invalidated = await post('/auth/restablecimiento', {
    token: firstEmail.token, password: 'contraseña-nueva-4',
  });

  assert.equal(invalidated.status, 400);
  const reset = await post('/auth/restablecimiento', {
    token: secondEmail.token, password: 'contraseña-nueva-4',
  });
  assert.equal(reset.status, 200);
  const reused = await post('/auth/restablecimiento', {
    token: secondEmail.token, password: 'contraseña-reutilizada-5',
  });
  assert.equal(reused.status, 400);
  assert.equal((await post('/auth/login', { email, password })).status, 401);
  assert.equal((await post('/auth/login', { email, password: 'contraseña-nueva-4' })).status, 200);

  await post('/auth/recuperacion', { email });
  const expiringEmail = emails[2];
  assert.ok(expiringEmail);
  const expiringHash = createHash('sha256').update(expiringEmail.token).digest('hex');
  await TokenRecuperacion.update({ expira_en: new Date(Date.now() - 1000) }, {
    where: { token_hash: expiringHash },
  });
  const expired = await post('/auth/restablecimiento', {
    token: expiringEmail.token, password: 'otra-contraseña-nueva-6',
  });
  assert.equal(expired.status, 400);

  await post('/auth/recuperacion', { email });
  const concurrentEmail = emails[3];
  assert.ok(concurrentEmail);
  const attempts = await Promise.all([
    post('/auth/restablecimiento', { token: concurrentEmail.token, password: 'contraseña-concurrente-7' }),
    post('/auth/restablecimiento', { token: concurrentEmail.token, password: 'contraseña-concurrente-8' }),
  ]);
  assert.deepEqual(attempts.map((attempt) => attempt.status).sort(), [200, 400]);
  const credentials = await Promise.all([
    post('/auth/login', { email, password: 'contraseña-concurrente-7' }),
    post('/auth/login', { email, password: 'contraseña-concurrente-8' }),
  ]);
  assert.deepEqual(credentials.map((credential) => credential.status).sort(), [200, 401]);
});

test('el proveedor de correo entrega un código que permite restablecer la contraseña', async () => {
  const email = `resend-${randomUUID()}@example.invalid`;
  const password = 'contraseña-inicial-3';
  await post('/auth/registro', { nombre: 'Correo', apellido: 'Prueba', email, password });
  let code = '';
  const provider = createResendEmailService({
    apiKey: 'secreto-ficticio', from: 'portal@example.invalid', frontendOrigin: 'https://portal.example.invalid',
  }, async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as { to: string[]; text: string };
    assert.deepEqual(body.to, [email]);
    code = body.text.split('\n').find((line) => /^[A-Za-z0-9_-]{43}$/.test(line)) ?? '';
    return Response.json({ id: 'mensaje-ficticio' });
  });
  const app = createApp({ corsOrigin: 'https://portal.example.invalid' }, {
    database: authDatabase, jwtSecret, emailService: provider,
  });
  const listener = await new Promise<Server>((resolve, reject) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    instance.on('error', reject);
  });
  try {
    const address = listener.address();
    if (!address || typeof address === 'string') throw new Error('El servidor no tiene un puerto TCP');
    const response = await fetch(`http://127.0.0.1:${address.port}/api/v1/auth/recuperacion`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
    });
    assert.equal(response.status, 202);
    assert.equal(code.length, 43);
    assert.equal((await post('/auth/restablecimiento', { token: code, password: 'contraseña-nueva-4' })).status, 200);
    assert.equal((await post('/auth/restablecimiento', { token: code, password: 'contraseña-nueva-5' })).status, 400);
    assert.equal((await post('/auth/login', { email, password: 'contraseña-nueva-4' })).status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  }
});

test('una falla de correo conserva la respuesta genérica de recuperación y registra el problema sin secretos', async (context) => {
  const logged = context.mock.method(console, 'error', () => {});
  const email = `fallo-${randomUUID()}@example.invalid`;
  await post('/auth/registro', { nombre: 'Correo', apellido: 'Prueba', email, password: 'contraseña-inicial-3' });
  const provider = createResendEmailService({
    apiKey: 'secreto-ficticio', from: 'portal@example.invalid', frontendOrigin: 'https://portal.example.invalid',
  }, async () => new Response('fallo con datos sensibles', { status: 500 }));
  const app = createApp({ corsOrigin: 'https://portal.example.invalid' }, {
    database: authDatabase, jwtSecret, emailService: provider,
  });
  const listener = await new Promise<Server>((resolve, reject) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    instance.on('error', reject);
  });
  try {
    const address = listener.address();
    if (!address || typeof address === 'string') throw new Error('El servidor no tiene un puerto TCP');
    const url = `http://127.0.0.1:${address.port}/api/v1/auth/recuperacion`;
    const request = (recipient: string) => fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: recipient }),
    });
    const known = await request(email);
    const unknown = await request('ausente@example.invalid');
    assert.equal(known.status, 202);
    assert.equal(unknown.status, 202);
    assert.deepEqual(await known.json(), await unknown.json());
    assert.equal(logged.mock.callCount(), 1);
    assert.doesNotMatch(JSON.stringify(logged.mock.calls[0]?.arguments), /secreto-ficticio|fallo con datos sensibles|@example/);
  } finally {
    await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  }
});

test('la migración conserva verificadas las cuentas existentes', async () => {
  const legacySchema = `legacy_test_${randomUUID().replaceAll('-', '')}`;
  let created = false;
  const legacyDatabase = new Sequelize(databaseUrl, {
    logging: false, dialectOptions: { options: `-c search_path=${legacySchema},public` },
  });
  try {
    await adminDatabase.query(`CREATE SCHEMA "${legacySchema}"`);
    created = true;
    await legacyDatabase.query('CREATE TABLE usuarios (id uuid PRIMARY KEY DEFAULT gen_random_uuid())');
    await legacyDatabase.query('INSERT INTO usuarios DEFAULT VALUES');
    await legacyDatabase.transaction((transaction) =>
      createVerificacionEmail(legacyDatabase.getQueryInterface(), transaction));
    const [rows] = await legacyDatabase.query('SELECT email_verificado FROM usuarios');
    assert.deepEqual(rows, [{ email_verificado: true }]);
  } finally {
    await legacyDatabase.close();
    if (created) await adminDatabase.query(`DROP SCHEMA "${legacySchema}" CASCADE`);
  }
});

test('los códigos de verificación se guardan como hash, vencen y se consumen una sola vez', async () => {
  const service = createEmailVerificationService(authDatabase);
  const user = await Usuario.create({
    nombre: 'Verificación', apellido: 'Prueba', email: `verificar-${randomUUID()}@example.invalid`,
    password_hash: 'hash-ficticio', email_verificado: false,
  });
  const first = await service.issue(user.id);
  assert.equal(first.recipient, user.email);
  assert.ok(first.expiresAt.getTime() > Date.now());
  const firstHash = createHash('sha256').update(first.token).digest('hex');
  const stored = await TokenVerificacionEmail.findOne({ where: { token_hash: firstHash } });
  assert.ok(stored);
  assert.notEqual(stored.token_hash, first.token);
  assert.ok(first.expiresAt.getTime() - Date.now() <= 30 * 60 * 1000);

  const expired = await service.issue(user.id);
  await assert.rejects(service.verify(first.token), (error) => error instanceof HttpError && error.status === 400);
  await TokenVerificacionEmail.update({ expira_en: new Date(Date.now() - 1000) }, {
    where: { token_hash: createHash('sha256').update(expired.token).digest('hex') },
  });
  await assert.rejects(service.verify(expired.token), (error) => error instanceof HttpError && error.status === 400);
  await assert.rejects(service.verify('token-invalido'), (error) => error instanceof HttpError && error.status === 400);
  assert.equal((await Usuario.findByPk(user.id))?.email_verificado, false);

  const current = await service.issue(user.id);
  const attempts = await Promise.allSettled([service.verify(current.token), service.verify(current.token)]);
  assert.deepEqual(attempts.map((attempt) => attempt.status).sort(), ['fulfilled', 'rejected']);
  const rejected = attempts.find((attempt) => attempt.status === 'rejected');
  assert.ok(rejected && rejected.status === 'rejected' && rejected.reason instanceof HttpError);
  assert.equal(rejected.reason.status, 400);
  assert.equal((await Usuario.findByPk(user.id))?.email_verificado, true);
  await assert.rejects(service.issue(user.id), (error) => error instanceof HttpError && error.status === 409);
});

test('verificar correo nunca reactiva una cuenta deshabilitada', async () => {
  const service = createEmailVerificationService(authDatabase);
  const user = await Usuario.create({
    nombre: 'Cuenta', apellido: 'Deshabilitada', email: `deshabilitada-${randomUUID()}@example.invalid`,
    password_hash: 'hash-ficticio', email_verificado: false,
  });
  const message = await service.issue(user.id);
  await Usuario.update({ estado: 'inactivo' }, { where: { id: user.id } });
  await assert.rejects(service.verify(message.token), (error) => error instanceof HttpError && error.status === 400);
  await assert.rejects(service.issue(user.id), (error) => error instanceof HttpError && error.status === 409);
  const stored = await Usuario.findByPk(user.id);
  assert.equal(stored?.estado, 'inactivo');
  assert.equal(stored?.email_verificado, false);
});

test('emitir y consumir códigos simultáneamente conserva el estado coherente', async () => {
  const service = createEmailVerificationService(authDatabase);
  const user = await Usuario.create({
    nombre: 'Verificación', apellido: 'Concurrente', email: `concurrente-${randomUUID()}@example.invalid`,
    password_hash: 'hash-ficticio', email_verificado: false,
  });
  const current = await service.issue(user.id);
  const [verification, reissue] = await Promise.allSettled([service.verify(current.token), service.issue(user.id)]);
  assert.notEqual(verification.status, reissue.status);
  if (reissue.status === 'fulfilled') {
    assert.equal((await Usuario.findByPk(user.id))?.email_verificado, false);
    await service.verify(reissue.value.token);
  }
  assert.equal((await Usuario.findByPk(user.id))?.email_verificado, true);
});

test('registro protegido requiere verificar correo, permite reenviar y conserva privacidad ante fallos', async (context) => {
  const logged = context.mock.method(console, 'error', () => {});
  const deliveries: PasswordResetEmail[] = [];
  let failDelivery = false;
  const app = createApp({ corsOrigin: 'http://localhost:5173' }, {
    database: authDatabase, jwtSecret, emailService, requireEmailVerification: true,
    verificationSender: {
      async sendEmailVerification(message) {
        if (failDelivery) throw new EmailDeliveryError();
        deliveries.push(message);
      },
    },
    captchaVerifier: {
      async verify(token) {
        if (token !== 'captcha-valido') throw new HttpError(400, 'VALIDATION_ERROR', 'CAPTCHA inválido');
      },
    },
  });
  const listener = await new Promise<Server>((resolve, reject) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    instance.on('error', reject);
  });
  try {
    const address = listener.address();
    if (!address || typeof address === 'string') throw new Error('El servidor no tiene un puerto TCP');
    const base = `http://127.0.0.1:${address.port}/api/v1`;
    const request = (path: string, body: object) => fetch(`${base}${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const email = `registro-verificacion-${randomUUID()}@example.invalid`;
    const input = { nombre: 'Registro', apellido: 'Prueba', email, password: 'contraseña-inicial-3' };
    assert.equal((await request('/auth/registro', input)).status, 400);
    assert.equal((await request('/auth/registro', { ...input, captcha_token: 'invalido' })).status, 400);
    const registered = await request('/auth/registro', { ...input, captcha_token: 'captcha-valido' });
    assert.equal(registered.status, 201);
    const data = await readJson<{ data: { usuario: { id: string }; verificacion: { correo_aceptado: boolean } } }>(registered);
    assert.equal(data.data.verificacion.correo_aceptado, true);
    assert.equal(deliveries.length, 1);
    assert.equal(deliveries[0]?.recipient, email);
    const first = deliveries[0];
    assert.ok(first);
    const stored = await Usuario.findByPk(data.data.usuario.id);
    assert.equal(stored?.email_verificado, false);
    assert.equal((await request('/auth/login', { email, password: input.password, captcha_token: 'captcha-valido' })).status, 401);
    const jwt = await createAccessTokenService(jwtSecret).issue(data.data.usuario.id);
    assert.equal((await fetch(`${base}/me`, { headers: { Authorization: `Bearer ${jwt}` } })).status, 401);
    const beforeRecovery = emails.length;
    await request('/auth/recuperacion', { email });
    assert.equal(emails.length, beforeRecovery);

    await TokenVerificacionEmail.update({ expira_en: new Date(Date.now() - 1000) }, {
      where: { token_hash: createHash('sha256').update(first.token).digest('hex') },
    });
    assert.equal((await request('/auth/verificar-correo', { token: first.token })).status, 400);
    assert.equal((await request('/auth/reenviar-verificacion', { email })).status, 400);
    assert.equal((await request('/auth/reenviar-verificacion', { email, captcha_token: 'invalido' })).status, 400);
    const resent = await request('/auth/reenviar-verificacion', { email, captcha_token: 'captcha-valido' });
    const absent = await request('/auth/reenviar-verificacion', {
      email: `ausente-${randomUUID()}@example.invalid`, captcha_token: 'captcha-valido',
    });
    assert.equal(resent.status, 202);
    assert.equal(absent.status, 202);
    assert.deepEqual(await resent.json(), await absent.json());
    const second = deliveries[1];
    assert.ok(second);
    assert.equal((await request('/auth/verificar-correo', { token: second.token })).status, 200);
    assert.equal((await request('/auth/verificar-correo', { token: second.token })).status, 400);
    assert.equal((await request('/auth/login', { email, password: input.password, captcha_token: 'captcha-valido' })).status, 200);

    failDelivery = true;
    const failedEmail = `fallo-registro-${randomUUID()}@example.invalid`;
    const failed = await request('/auth/registro', { ...input, email: failedEmail, captcha_token: 'captcha-valido' });
    assert.equal(failed.status, 201);
    assert.equal((await readJson<{ data: { verificacion: { correo_aceptado: boolean } } }>(failed)).data.verificacion.correo_aceptado, false);
    assert.equal((await request('/auth/login', { email: failedEmail, password: input.password, captcha_token: 'captcha-valido' })).status, 401);
    const failedResend = await request('/auth/reenviar-verificacion', { email: failedEmail, captcha_token: 'captcha-valido' });
    assert.equal(failedResend.status, 202);
    assert.equal(logged.mock.callCount(), 2);
    assert.doesNotMatch(JSON.stringify(logged.mock.calls.map((call) => call.arguments)), /@example|captcha-valido|contraseña/);
    failDelivery = false;
    await request('/auth/reenviar-verificacion', { email: failedEmail, captcha_token: 'captcha-valido' });
    const retry = deliveries[2];
    assert.ok(retry);
    assert.equal(retry.recipient, failedEmail);
    assert.equal((await request('/auth/verificar-correo', { token: retry.token })).status, 200);
    assert.equal((await request('/auth/login', { email: failedEmail, password: input.password, captcha_token: 'captcha-valido' })).status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  }
});
