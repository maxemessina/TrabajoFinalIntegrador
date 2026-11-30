import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import type { Request } from 'express';
import { HttpError } from '../http-error.ts';
import { parseLogin, parseProfileUpdate } from '../schemas/auth.schema.ts';
import type { PublicUser } from '../services/auth.service.ts';
import { accessTokenLifetimeSeconds } from '../services/access-token.service.ts';

type MockAccount = { user: PublicUser; password: string };

export function createMockAuthRouter() {
  const router = Router();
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
  const sessions = new Map<string, { account: MockAccount; expiresAt: number }>();

  function authenticatedAccount(request: Request): MockAccount {
    const token = request.get('authorization')?.match(/^Bearer ([A-Za-z0-9._~-]+)$/)?.[1];
    if (!token) throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    const session = sessions.get(token);
    if (!session || session.expiresAt <= Date.now()) {
      sessions.delete(token);
      throw new HttpError(401, 'UNAUTHENTICATED', 'El token no es válido o expiró');
    }
    return session.account;
  }

  router.post('/auth/login', (request, response) => {
    const input = parseLogin(request.body);
    const account = accounts.find((item) =>
      item.user.email === input.email.toLowerCase() && item.password === input.password);
    if (!account) throw new HttpError(401, 'UNAUTHENTICATED', 'Credenciales inválidas');
    const token = randomBytes(32).toString('base64url');
    sessions.set(token, { account, expiresAt: Date.now() + accessTokenLifetimeSeconds * 1000 });
    response.json({
      data: { access_token: token, token_type: 'Bearer', expires_in: accessTokenLifetimeSeconds, usuario: account.user },
    });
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
