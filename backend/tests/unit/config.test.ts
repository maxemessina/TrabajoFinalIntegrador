import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readApiMode, readAuthConfig, readConfig, readEmailConfig, readEmailVerificationRequired, readNotificationWorkerEnabled, readRecaptchaConfig } from '../../src/config.ts';

test('el consumidor de notificaciones requiere activación explícita, PostgreSQL y Resend', () => {
  assert.equal(readNotificationWorkerEnabled({}), false);
  assert.equal(readNotificationWorkerEnabled({ NOTIFICATIONS_ENABLED: 'false' }), false);
  assert.throws(() => readNotificationWorkerEnabled({ NOTIFICATIONS_ENABLED: 'si' }), /NOTIFICATIONS_ENABLED/);
  assert.throws(() => readNotificationWorkerEnabled({ NOTIFICATIONS_ENABLED: 'true' }), /PostgreSQL/);
  assert.throws(() => readNotificationWorkerEnabled({
    NOTIFICATIONS_ENABLED: 'true', API_MODE: 'mock', DATABASE_URL: 'postgres://localhost/test', EMAIL_PROVIDER: 'resend',
  }), /PostgreSQL/);
  assert.throws(() => readNotificationWorkerEnabled({
    NOTIFICATIONS_ENABLED: 'true', API_MODE: 'database', DATABASE_URL: 'postgres://localhost/test', EMAIL_PROVIDER: 'mock',
  }), /EMAIL_PROVIDER=resend/);
  assert.equal(readNotificationWorkerEnabled({
    NOTIFICATIONS_ENABLED: 'true', API_MODE: 'database', DATABASE_URL: 'postgres://localhost/test', EMAIL_PROVIDER: 'resend',
  }), true);
});

test('la verificación de registro requiere Resend y CAPTCHA configurados explícitamente', () => {
  assert.equal(readEmailVerificationRequired({}), false);
  assert.equal(readEmailVerificationRequired({ EMAIL_VERIFICATION_REQUIRED: 'false' }), false);
  assert.throws(() => readEmailVerificationRequired({ EMAIL_VERIFICATION_REQUIRED: 'si' }), /EMAIL_VERIFICATION_REQUIRED/);
  assert.throws(() => readEmailVerificationRequired({ EMAIL_VERIFICATION_REQUIRED: 'true' }), /Resend y reCAPTCHA/);
  assert.throws(() => readEmailVerificationRequired({
    EMAIL_VERIFICATION_REQUIRED: 'true', EMAIL_PROVIDER: 'resend', RECAPTCHA_ENABLED: 'false',
  }), /Resend y reCAPTCHA/);
  assert.equal(readEmailVerificationRequired({
    EMAIL_VERIFICATION_REQUIRED: 'true', EMAIL_PROVIDER: 'resend', RECAPTCHA_ENABLED: 'true',
  }), true);
});

test('el proveedor de correo exige configuración explícita y válida', () => {
  assert.deepEqual(readEmailConfig({}), { provider: 'mock' });
  assert.throws(() => readEmailConfig({ EMAIL_PROVIDER: 'otro' }), /EMAIL_PROVIDER/);
  assert.throws(() => readEmailConfig({ EMAIL_PROVIDER: 'resend' }), /RESEND_API_KEY/);
  assert.throws(() => readEmailConfig({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'ficticia' }), /EMAIL_FROM/);
  assert.throws(() => readEmailConfig({
    EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'ficticia\n', EMAIL_FROM: 'prueba@example.invalid',
  }), /RESEND_API_KEY/);
  assert.deepEqual(readEmailConfig({
    EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'ficticia', EMAIL_FROM: 'prueba@example.invalid',
  }), { provider: 'resend', apiKey: 'ficticia', from: 'prueba@example.invalid' });
});

test('el servidor persistente rechaza Resend incompleto antes de conectar', () => {
  const result = spawnSync(process.execPath, ['src/server.ts'], {
    cwd: new URL('../..', import.meta.url),
    env: {
      ...process.env, API_MODE: 'database', DATABASE_URL: 'postgres://localhost:1/test',
      NODE_ENV: 'development', RECAPTCHA_ENABLED: 'false',
      EMAIL_PROVIDER: 'resend', RESEND_API_KEY: '', EMAIL_FROM: '',
    },
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /RESEND_API_KEY/);
});

test('el servidor rechaza activar notificaciones con proveedor simulado antes de conectar', () => {
  const result = spawnSync(process.execPath, ['src/server.ts'], {
    cwd: new URL('../..', import.meta.url),
    env: {
      ...process.env, API_MODE: 'database', DATABASE_URL: 'postgres://localhost:1/test',
      NODE_ENV: 'development', NOTIFICATIONS_ENABLED: 'true', EMAIL_PROVIDER: 'mock',
    },
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /EMAIL_PROVIDER=resend/);
});

test('reCAPTCHA es explícito y exige clave y hostname válidos si se habilita', () => {
  assert.equal(readRecaptchaConfig({}), undefined);
  assert.equal(readRecaptchaConfig({ RECAPTCHA_ENABLED: 'false' }), undefined);
  assert.throws(() => readRecaptchaConfig({ RECAPTCHA_ENABLED: 'si' }), /RECAPTCHA_ENABLED/);
  assert.throws(() => readRecaptchaConfig({ RECAPTCHA_ENABLED: 'true' }), /RECAPTCHA_SECRET_KEY/);
  for (const hostname of ['', 'https://ejemplo.invalid', 'localhost:5175', 'otro..invalid', '-error.invalid']) {
    assert.throws(() => readRecaptchaConfig({
      RECAPTCHA_ENABLED: 'true', RECAPTCHA_SECRET_KEY: 'secreto-ficticio', RECAPTCHA_EXPECTED_HOSTNAME: hostname,
    }), /RECAPTCHA_EXPECTED_HOSTNAME/);
  }
  assert.deepEqual(readRecaptchaConfig({
    RECAPTCHA_ENABLED: 'true', RECAPTCHA_SECRET_KEY: 'secreto-ficticio', RECAPTCHA_EXPECTED_HOSTNAME: 'LOCALHOST',
  }), { secret: 'secreto-ficticio', hostname: 'localhost' });
});

test('el modo mock es explícito y no admite una URL de base de datos', () => {
  assert.equal(readApiMode({}), 'database');
  assert.equal(readApiMode({ API_MODE: 'mock', DATABASE_URL: '' }), 'mock');
  assert.throws(() => readApiMode({ API_MODE: 'mock', DATABASE_URL: 'postgres://example' }), /DATABASE_URL/);
  assert.throws(() => readApiMode({ API_MODE: 'invalido' }), /API_MODE/);
});

test('el servidor rechaza mock con una base configurada antes de conectar', () => {
  const result = spawnSync(process.execPath, ['src/server.ts'], {
    cwd: new URL('../..', import.meta.url),
    env: { ...process.env, API_MODE: 'mock', DATABASE_URL: 'postgres://invalid.invalid/db', NODE_ENV: 'development' },
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /perfil mock requiere DATABASE_URL vacía/);
  assert.doesNotMatch(result.stderr, /invalid\.invalid/);
});

test('el inicio del prototipo exige el perfil mock y rechaza una base configurada', () => {
  for (const [mode, databaseUrl, expected] of [
    ['database', 'postgres://invalid.invalid/db', /requiere API_MODE=mock/],
    ['mock', 'postgres://invalid.invalid/db', /DATABASE_URL vacía/],
  ] as const) {
    const result = spawnSync(process.execPath, ['src/server-mock.ts'], {
      cwd: new URL('../..', import.meta.url),
      env: { ...process.env, API_MODE: mode, DATABASE_URL: databaseUrl, NODE_ENV: 'production' },
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.equal(result.error, undefined);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, expected);
    assert.doesNotMatch(result.stderr, /invalid\.invalid/);
  }
});

test('la configuración local tiene valores predeterminados', () => {
  assert.deepEqual(readConfig({}), { port: 3000, corsOrigin: 'http://localhost:5173' });
});

test('producción requiere un origen explícito y válido', () => {
  assert.throws(() => readConfig({ NODE_ENV: 'production' }), /CORS_ORIGIN/);
  assert.throws(() => readConfig({ NODE_ENV: 'production', CORS_ORIGIN: '*' }), /CORS_ORIGIN/);
  assert.throws(() => readConfig({ NODE_ENV: 'production', CORS_ORIGIN: 'https://example.com/path' }), /CORS_ORIGIN/);
  assert.equal(
    readConfig({ NODE_ENV: 'production', CORS_ORIGIN: 'https://portal.example' }).corsOrigin,
    'https://portal.example',
  );
});

test('rechaza puertos y entornos inválidos', () => {
  for (const port of ['', '0', '65536', '3000abc', '-1']) {
    assert.throws(() => readConfig({ PORT: port }), /PORT/);
  }
  assert.throws(() => readConfig({ NODE_ENV: 'produccion' }), /NODE_ENV/);
  assert.throws(() => readConfig({ CORS_ORIGIN: '' }), /CORS_ORIGIN/);
});

test('la configuración de autenticación exige una clave aleatoria de al menos 32 bytes', () => {
  const secret = 'clave-de-prueba-aleatoria-de-32-bytes';
  assert.deepEqual(readAuthConfig({ JWT_SECRET: secret }), { jwtSecret: secret });
  for (const JWT_SECRET of ['', 'corta', `${secret} `]) {
    assert.throws(() => readAuthConfig({ JWT_SECRET }), /JWT_SECRET/);
  }
  assert.deepEqual(readConfig({}), { port: 3000, corsOrigin: 'http://localhost:5173' });
});
