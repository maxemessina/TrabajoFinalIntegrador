import { randomBytes, randomUUID } from 'node:crypto';
import { Router } from 'express';
import type { Request } from 'express';
import { HttpError } from '../http-error.ts';
import {
  parseLogin, parsePasswordReset, parseProfileUpdate, parseRecoveryRequest, parseRegistration,
} from '../schemas/auth.schema.ts';
import type { PublicUser } from '../services/auth.service.ts';
import { accessTokenLifetimeSeconds } from '../services/access-token.service.ts';
import type { EmailService } from '../services/email.service.ts';
import type { CodigoRol } from '../models/Rol.ts';

export type MockPatient = {
  id: string;
  usuario_id: string;
  fecha_nacimiento: string | null;
  creado_en: Date;
  actualizado_en: Date;
};
export type MockAccount = { user: PublicUser; password: string; patient?: MockPatient };
type MockRecoveryDelivery = { token: string; expiresAt: Date };

export function createMockState() {
  const now = new Date();
  const accounts: MockAccount[] = ([
    ['11111111-1111-4111-8111-111111111111', 'Paciente', 'paciente', 'paciente'],
    ['22222222-2222-4222-8222-222222222222', 'Profesional', 'profesional', 'profesional'],
    ['33333333-3333-4333-8333-333333333333', 'Administrador', 'admin', 'administrador'],
  ] as const).map(([id, nombre, address, role]): MockAccount => ({
    user: {
      id, nombre, apellido: 'Demo', email: `${address}@ejemplo.invalid`, telefono: null,
      estado: 'activo', roles: [role], creado_en: now, actualizado_en: now,
    },
    password: 'Demo123456',
  }));
  const demoPatient = accounts[0];
  if (!demoPatient) throw new Error('Falta la cuenta de paciente ficticia');
  demoPatient.patient = {
    id: '44444444-4444-4444-8444-444444444444',
    usuario_id: demoPatient.user.id, fecha_nacimiento: null, creado_en: now, actualizado_en: now,
  };
  const sessions = new Map<string, { account: MockAccount; expiresAt: number }>();
  function authenticatedAccount(request: Request): MockAccount {
    const token = request.get('authorization')?.match(/^Bearer ([A-Za-z0-9._~-]+)$/)?.[1];
    if (!token) throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    const session = sessions.get(token);
    if (!session || session.expiresAt <= Date.now()) {
      sessions.delete(token);
      throw new HttpError(401, 'UNAUTHENTICATED', 'El token no es válido o expiró');
    }
    if (session.account.user.estado !== 'activo') {
      throw new HttpError(401, 'UNAUTHENTICATED', 'La sesión ya no es válida');
    }
    return session.account;
  }
  const recoveryMailbox = new Map<string, MockRecoveryDelivery>();
  return { accounts, sessions, recoveryMailbox, authenticatedAccount };
}

export type MockState = ReturnType<typeof createMockState>;

export function createMockPatient(userId: string, birthDate: string | null = null): MockPatient {
  const now = new Date();
  return {
    id: randomUUID(), usuario_id: userId, fecha_nacimiento: birthDate,
    creado_en: now, actualizado_en: now,
  };
}

export function createMockAccount(
  state: MockState, input: ReturnType<typeof parseRegistration>, roles: CodigoRol[],
): MockAccount {
  const email = input.email.toLowerCase();
  if (state.accounts.some((account) => account.user.email === email)) {
    throw new HttpError(409, 'CONFLICT', 'Ya existe una cuenta con ese email');
  }
  const now = new Date();
  const user: PublicUser = {
    id: randomUUID(), nombre: input.nombre, apellido: input.apellido, email,
    telefono: input.telefono ?? null, estado: 'activo', roles: [...roles].sort(),
    creado_en: now, actualizado_en: now,
  };
  const account: MockAccount = {
    user, password: input.password,
    ...(roles.includes('paciente') ? { patient: createMockPatient(user.id, input.fecha_nacimiento ?? null) } : {}),
  };
  state.accounts.push(account);
  return account;
}

export function authorizeMock(state: MockState, request: Request, roles: CodigoRol[]) {
  const account = state.authenticatedAccount(request);
  if (!roles.some((role) => account.user.roles.includes(role))) {
    throw new HttpError(403, 'FORBIDDEN', 'No tiene permisos para esta operación');
  }
  return account;
}

export function createMockAuthRouter(emailService?: EmailService, state: MockState = createMockState()) {
  const router = Router();
  const { accounts, sessions, authenticatedAccount } = state;
  const recoveryTokens = new Map<string, { account: MockAccount; expiresAt: number }>();
  const recoveryEmailService: EmailService = emailService ?? {
    sendPasswordReset: async ({ recipient, token, expiresAt }) => {
      const email = recipient.toLowerCase();
      if (email.endsWith('@ejemplo.invalid')) {
        state.recoveryMailbox.set(email, { token, expiresAt });
      }
    },
  };

  function invalidateRecoveryTokens(account: MockAccount) {
    for (const [token, recovery] of recoveryTokens) {
      if (recovery.account === account) recoveryTokens.delete(token);
    }
    state.recoveryMailbox.delete(account.user.email);
  }

  router.post('/auth/registro', (request, response) => {
    const input = parseRegistration(request.body);
    const account = createMockAccount(state, input, ['paciente']);
    const { user, patient } = account;
    if (!patient) throw new Error('El registro no creó el perfil de paciente');
    response.status(201).location(`/api/v1/pacientes/${patient.id}`).json({
      data: { usuario: user, paciente: { ...patient, nombre: user.nombre, apellido: user.apellido, activo: true } },
    });
  });

  router.post('/auth/login', (request, response) => {
    const input = parseLogin(request.body);
    const account = accounts.find((item) =>
      item.user.email === input.email.toLowerCase() && item.password === input.password && item.user.estado === 'activo');
    if (!account) throw new HttpError(401, 'UNAUTHENTICATED', 'Credenciales inválidas');
    const token = randomBytes(32).toString('base64url');
    sessions.set(token, { account, expiresAt: Date.now() + accessTokenLifetimeSeconds * 1000 });
    response.json({
      data: { access_token: token, token_type: 'Bearer', expires_in: accessTokenLifetimeSeconds, usuario: account.user },
    });
  });

  router.post('/auth/recuperacion', async (request, response) => {
    const input = parseRecoveryRequest(request.body);
    const account = accounts.find((item) => item.user.email === input.email.toLowerCase() && item.user.estado === 'activo');
    if (account) {
      invalidateRecoveryTokens(account);
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      recoveryTokens.set(token, { account, expiresAt: expiresAt.getTime() });
      await recoveryEmailService.sendPasswordReset({ recipient: account.user.email, token, expiresAt });
    }
    response.status(202).json({
      data: { message: 'Si la cuenta existe y está activa, intentaremos enviar instrucciones de recuperación.' },
    });
  });

  router.get('/mock/buzon/recuperacion', (request, response) => {
    const { email: rawEmail } = parseRecoveryRequest(request.query);
    const email = rawEmail.toLowerCase();
    if (!email.endsWith('@ejemplo.invalid')) {
      throw new HttpError(404, 'NOT_FOUND', 'No hay un correo de recuperación simulado pendiente');
    }
    const delivery = state.recoveryMailbox.get(email);
    const account = accounts.find((item) => item.user.email === email && item.user.estado === 'activo');
    if (!delivery || !account || delivery.expiresAt.getTime() <= Date.now()) {
      state.recoveryMailbox.delete(email);
      throw new HttpError(404, 'NOT_FOUND', 'No hay un correo de recuperación simulado pendiente');
    }
    response.json({ data: { token: delivery.token, expires_at: delivery.expiresAt.toISOString() } });
  });

  router.post('/auth/restablecimiento', (request, response) => {
    const input = parsePasswordReset(request.body);
    const recovery = recoveryTokens.get(input.token);
    if (!recovery || recovery.expiresAt <= Date.now() || recovery.account.user.estado !== 'activo') {
      recoveryTokens.delete(input.token);
      throw new HttpError(400, 'VALIDATION_ERROR', 'El token no es válido o expiró', [
        { field: 'token', message: 'El token no es válido o expiró' },
      ]);
    }
    recovery.account.password = input.password;
    recovery.account.user = { ...recovery.account.user, actualizado_en: new Date() };
    invalidateRecoveryTokens(recovery.account);
    response.json({ data: { message: 'La contraseña se restableció correctamente.' } });
  });

  router.get('/me', (request, response) => {
    response.json({ data: authenticatedAccount(request).user });
  });

  router.patch('/me', (request, response) => {
    const account = authenticatedAccount(request);
    const changes = parseProfileUpdate(request.body);
    account.user = { ...account.user, ...changes, actualizado_en: new Date() };
    response.json({ data: account.user });
  });

  return router;
}
