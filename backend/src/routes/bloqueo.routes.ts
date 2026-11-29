
import { Router } from 'express';
import type { RequestHandler } from 'express';
import { HttpError } from '../http-error.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';
import type { ApplicationModels, AuthService } from '../services/auth.service.ts';
import { createBloqueoService } from '../services/bloqueo.service.ts';
import {
  parseBloqueoId,
  parseBloqueoInput,
  parseBloqueoListQuery,
} from '../schemas/agenda.schema.ts';

export type BloqueoRouteDependencies = {
  models: ApplicationModels;
  authService: AuthService;
};

const unavailable: RequestHandler = (_request, _response, next) => {
  next(
    new HttpError(
      503,
      'SERVICE_UNAVAILABLE',
      'La API de bloqueos no está disponible temporalmente',
    ),
  );
};

export function createUnavailableBloqueoRouter() {
  const router = Router();

  router.get('/profesionales/:id/bloqueos', unavailable);
  router.post('/profesionales/:id/bloqueos', unavailable);
  router.get('/bloqueos/:id', unavailable);
  router.patch('/bloqueos/:id', unavailable);
  router.delete('/bloqueos/:id', unavailable);

  return router;
}

export function createBloqueoRouter(
  dependencies: BloqueoRouteDependencies,
) {
  const router = Router();
  const bloqueos = createBloqueoService(dependencies.models);
  const authenticate = requireAuth(dependencies.authService);
  const authorize = requireRoles('profesional');

  router.get(
    '/profesionales/:id/bloqueos',
    authenticate,
    authorize,
    async (request, response) => {
      if (!request.auth) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
      }

      const result = await bloqueos.list(
        parseBloqueoId(request.params.id),
        request.auth,
        parseBloqueoListQuery(request.query),
      );

      response.status(200).json(result);
    },
  );

  router.post(
    '/profesionales/:id/bloqueos',
    authenticate,
    authorize,
    async (request, response) => {
      if (!request.auth) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
      }

      const bloqueo = await bloqueos.create(
        parseBloqueoId(request.params.id),
        request.auth,
        parseBloqueoInput(request.body),
      );

      response.location(`/api/v1/bloqueos/${bloqueo.id}`);
      response.status(201).json({ data: bloqueo });
    },
  );

  router.get(
    '/bloqueos/:id',
    authenticate,
    authorize,
    async (request, response) => {
      if (!request.auth) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
      }

      const bloqueo = await bloqueos.get(
        parseBloqueoId(request.params.id),
        request.auth,
      );

      response.status(200).json({ data: bloqueo });
    },
  );

  router.patch(
    '/bloqueos/:id',
    authenticate,
    authorize,
    async (request, response) => {
      if (!request.auth) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
      }

      const bloqueo = await bloqueos.update(
        parseBloqueoId(request.params.id),
        request.auth,
        parseBloqueoInput(request.body, true),
      );

      response.status(200).json({ data: bloqueo });
    },
  );

  router.delete(
    '/bloqueos/:id',
    authenticate,
    authorize,
    async (request, response) => {
      if (!request.auth) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
      }

      await bloqueos.remove(
        parseBloqueoId(request.params.id),
        request.auth,
      );

      response.status(204).end();
    },
  );

  return router;
}
