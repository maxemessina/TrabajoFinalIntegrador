import { createApp } from './app.ts';
import { loadEnv, readApiMode, readAuthConfig, readConfig, readEmailConfig, readEmailVerificationRequired, readRecaptchaConfig } from './config.ts';
import { createDatabase, readDatabaseUrl } from './database/connection.ts';
import { createRecaptchaVerifier } from './services/recaptcha.service.ts';
import { createResendEmailService } from './services/email.service.ts';

loadEnv();
const config = readConfig();
const mode = readApiMode();
const recaptcha = mode === 'database' ? readRecaptchaConfig() : undefined;
const email = mode === 'database' && process.env.DATABASE_URL ? readEmailConfig() : undefined;
const requireEmailVerification = mode === 'database' && process.env.DATABASE_URL
  ? readEmailVerificationRequired() : false;
const resend = email?.provider === 'resend'
  ? createResendEmailService({ ...email, frontendOrigin: config.corsOrigin })
  : undefined;
if (email?.provider === 'mock') {
  console.warn('El correo de identidad está simulado; no se enviarán instrucciones de recuperación');
}
const auth = mode === 'database' && process.env.DATABASE_URL
  ? {
    database: createDatabase(readDatabaseUrl()),
    jwtSecret: readAuthConfig().jwtSecret,
    ...(resend ? { emailService: resend, verificationSender: resend } : {}),
    requireEmailVerification,
    ...(recaptcha ? { captchaVerifier: createRecaptchaVerifier(recaptcha.secret, recaptcha.hostname) } : {}),
  }
  : undefined;
if (auth) {
  await auth.database.authenticate();
}
const server = createApp(config, auth, mode).listen(config.port, () => {
  console.log(`API escuchando en el puerto ${config.port}`);
});

server.on('error', (err) => {
  console.error('No se pudo iniciar la API:', err.message);
  process.exitCode = 1;
});
