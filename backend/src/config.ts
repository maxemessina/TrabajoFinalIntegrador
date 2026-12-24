import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

export type AppConfig = {
  port: number;
  corsOrigin: string;
};

export type AuthConfig = {
  jwtSecret: string;
};

export type RecaptchaConfig = {
  secret: string;
  hostname: string;
};

export type EmailConfig =
  | { provider: 'mock' }
  | { provider: 'resend'; apiKey: string; from: string };

export function readNotificationWorkerEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env.NOTIFICATIONS_ENABLED ?? 'false';
  if (value !== 'true' && value !== 'false') {
    throw new Error('NOTIFICATIONS_ENABLED debe ser true o false');
  }
  if (value === 'true' && (env.API_MODE === 'mock' || !env.DATABASE_URL || env.EMAIL_PROVIDER !== 'resend')) {
    throw new Error('Las notificaciones requieren PostgreSQL y EMAIL_PROVIDER=resend');
  }
  return value === 'true';
}

export function readEmailVerificationRequired(env: NodeJS.ProcessEnv = process.env): boolean {
  const value = env.EMAIL_VERIFICATION_REQUIRED ?? 'false';
  if (value !== 'true' && value !== 'false') {
    throw new Error('EMAIL_VERIFICATION_REQUIRED debe ser true o false');
  }
  if (value === 'true' && (env.EMAIL_PROVIDER !== 'resend' || env.RECAPTCHA_ENABLED !== 'true')) {
    throw new Error('La verificación de registro requiere Resend y reCAPTCHA habilitados');
  }
  return value === 'true';
}

export function readEmailConfig(env: NodeJS.ProcessEnv = process.env): EmailConfig {
  const provider = env.EMAIL_PROVIDER ?? 'mock';
  if (provider === 'mock') return { provider };
  if (provider !== 'resend') throw new Error('EMAIL_PROVIDER debe ser mock o resend');
  const apiKey = env.RESEND_API_KEY;
  const from = env.EMAIL_FROM;
  if (!apiKey || apiKey !== apiKey.trim() || /[\r\n]/.test(apiKey)) {
    throw new Error('RESEND_API_KEY es obligatoria y no debe tener espacios externos');
  }
  if (!from || from !== from.trim() || /[\r\n]/.test(from)) {
    throw new Error('EMAIL_FROM es obligatorio y no debe tener espacios externos');
  }
  return { provider, apiKey, from };
}

export function readRecaptchaConfig(env: NodeJS.ProcessEnv = process.env): RecaptchaConfig | undefined {
  const enabled = env.RECAPTCHA_ENABLED ?? 'false';
  if (enabled !== 'true' && enabled !== 'false') {
    throw new Error('RECAPTCHA_ENABLED debe ser true o false');
  }
  if (enabled === 'false') return undefined;
  const secret = env.RECAPTCHA_SECRET_KEY;
  const hostname = env.RECAPTCHA_EXPECTED_HOSTNAME?.toLowerCase();
  if (!secret || secret !== secret.trim()) {
    throw new Error('RECAPTCHA_SECRET_KEY es obligatoria y no debe tener espacios externos');
  }
  if (!hostname || hostname.length > 253 || hostname.split('.').some((label) =>
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
    throw new Error('RECAPTCHA_EXPECTED_HOSTNAME debe ser un hostname válido sin esquema ni puerto');
  }
  return { secret, hostname };
}

export function readApiMode(env: NodeJS.ProcessEnv = process.env): 'database' | 'mock' {
  const mode = env.API_MODE ?? 'database';
  if (mode !== 'database' && mode !== 'mock') {
    throw new Error('API_MODE debe ser database o mock');
  }
  if (mode === 'mock' && env.DATABASE_URL) {
    throw new Error('El perfil mock requiere DATABASE_URL vacía para mantener los datos aislados');
  }
  return mode;
}

export function loadEnv() {
  const result = dotenv.config({
    path: process.env.DOTENV_CONFIG_PATH
      ?? fileURLToPath(new URL('../../.env.compartida.local', import.meta.url)),
    quiet: true,
  });

const error: unknown = result.error;
if (error && !(typeof error === 'object' && 'code' in error && error.code === 'ENOENT')) {
  throw error;
}
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV debe ser development, test o production');
  }

  const portValue = env.PORT ?? '3000';
  if (!/^\d+$/.test(portValue) || Number(portValue) < 1 || Number(portValue) > 65535) {
    throw new Error('PORT debe ser un entero entre 1 y 65535');
  }

  const corsOrigin = env.CORS_ORIGIN ?? (nodeEnv === 'production' ? '' : 'http://localhost:5173');
  let url: URL;
  try {
    url = new URL(corsOrigin);
  } catch {
    throw new Error('CORS_ORIGIN debe ser un origen HTTP o HTTPS válido');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== corsOrigin) {
    throw new Error('CORS_ORIGIN debe ser un origen HTTP o HTTPS sin ruta ni barra final');
  }

  return { port: Number(portValue), corsOrigin };
}

export function readAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.trim() !== jwtSecret || Buffer.byteLength(jwtSecret, 'utf8') < 32) {
    throw new Error('JWT_SECRET debe tener al menos 32 bytes aleatorios, sin espacios al inicio o al final');
  }
  return { jwtSecret };
}
