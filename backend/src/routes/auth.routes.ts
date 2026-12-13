import { Router } from 'express';
import type { RequestHandler } from 'express';
import { HttpError } from '../http-error.ts';
import { requireAuth } from '../middleware/auth.ts';
import { parseLogin, parsePasswordReset, parseProfileUpdate, parseRecoveryRequest, parseRegistration, parseVerificationToken } from '../schemas/auth.schema.ts';
import { createAuthService } from '../services/auth.service.ts';
import type { AuthService } from '../services/auth.service.ts';
import type { EmailService, EmailVerificationSender } from '../services/email.service.ts';
import { createMockEmailService } from '../services/email.service.ts';
import type { CaptchaVerifier } from '../services/recaptcha.service.ts';
import type { Sequelize } from 'sequelize';

export type AuthRouteDependencies = {
  database: Sequelize;
  jwtSecret: string;
  emailService?: EmailService;
  captchaVerifier?: CaptchaVerifier;
  verificationSender?: EmailVerificationSender;
  requireEmailVerification?: boolean;
};

function captchaBody(value: unknown): { token: string; body: Record<string, unknown> } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos');
  }
  const { captcha_token: token, ...body } = value as Record<string, unknown>;
  if (typeof token !== 'string' || token.length === 0 || token.length > 8192 || token !== token.trim()) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Completá la verificación de seguridad', [
      { field: 'captcha_token', message: 'Debe ser un token de verificación válido' },
    ]);
  }
  return { token, body };
}

const unavailable: RequestHandler = (_request, _response, next) => {
  next(new HttpError(503, 'SERVICE_UNAVAILABLE', 'La autenticación no está disponible temporalmente'));
};

export function createUnavailableAuthRouter() {
  const router = Router();
  router.post('/auth/registro', unavailable);
  router.post('/auth/login', unavailable);
  router.post('/auth/recuperacion', unavailable);
  router.post('/auth/restablecimiento', unavailable);
  router.post('/auth/verificar-correo', unavailable);
  router.post('/auth/reenviar-verificacion', unavailable);
  router.get('/me', unavailable);
  router.patch('/me', unavailable);
  return router;
}

export function createAuthRouter(dependencies: AuthRouteDependencies, authService?: AuthService) {
  const router = Router();
  const service = authService ?? createAuthService(
    dependencies.database,
    dependencies.jwtSecret,
    dependencies.emailService ?? createMockEmailService(),
    undefined,
    { ...(dependencies.verificationSender ? { sender: dependencies.verificationSender } : {}),
      required: dependencies.requireEmailVerification ?? false },
  );
  const authenticate = requireAuth(service);

  router.post('/auth/registro', async (request, response) => {
    const captcha = dependencies.captchaVerifier ? captchaBody(request.body) : undefined;
    const input = parseRegistration(captcha ? captcha.body : request.body);
    if (captcha && dependencies.captchaVerifier) await dependencies.captchaVerifier.verify(captcha.token);
    const result = await service.register(input);
    response
      .status(201)
      .location(`/api/v1/pacientes/${result.patient.id}`)
      .json({ data: { usuario: result.user, paciente: result.patient,
        ...(result.verification ? { verificacion: result.verification } : {}) } });
  });

  router.post('/auth/login', async (request, response) => {
    const captcha = dependencies.captchaVerifier ? captchaBody(request.body) : undefined;
    const input = parseLogin(captcha ? captcha.body : request.body);
    if (captcha && dependencies.captchaVerifier) await dependencies.captchaVerifier.verify(captcha.token);
    const result = await service.login(input.email, input.password);
    response.status(200).json({
      data: {
        access_token: result.accessToken,
        token_type: result.tokenType,
        expires_in: result.expiresIn,
        usuario: result.user,
      },
    });
  });

  router.post('/auth/recuperacion', async (request, response) => {
    const input = parseRecoveryRequest(request.body);
    await service.requestPasswordReset(input.email);
    response.status(202).json({
      data: { message: 'Si la cuenta existe y está activa, intentaremos enviar instrucciones de recuperación.' },
    });
  });

  router.post('/auth/restablecimiento', async (request, response) => {
    const input = parsePasswordReset(request.body);
    await service.resetPassword(input.token, input.password);
    response.status(200).json({
      data: { message: 'La contraseña se restableció correctamente.' },
    });
  });

  router.post('/auth/verificar-correo', async (request, response) => {
    const { token } = parseVerificationToken(request.body);
    await service.verifyEmail(token);
    response.status(200).json({ data: { message: 'Correo verificado. Ya podés iniciar sesión.' } });
  });

  router.post('/auth/reenviar-verificacion', async (request, response) => {
    if (!dependencies.captchaVerifier) {
      throw new HttpError(503, 'SERVICE_UNAVAILABLE', 'El reenvío de verificación no está disponible');
    }
    const captcha = captchaBody(request.body);
    const input = parseRecoveryRequest(captcha.body);
    await dependencies.captchaVerifier.verify(captcha.token);
    await service.resendVerification(input.email);
    response.status(202).json({
      data: { message: 'Si hay una cuenta pendiente, intentaremos enviar un código de verificación.' },
    });
  });

  router.get('/me', authenticate, (request, response) => {
    if (!request.auth) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    }
    response.status(200).json({ data: request.auth.user });
  });

  router.patch('/me', authenticate, async (request, response) => {
    if (!request.auth) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    }
    const changes = parseProfileUpdate(request.body);
    const user = await service.updateProfile(request.auth.userId, changes);
    response.status(200).json({ data: user });
  });

  return router;
}
