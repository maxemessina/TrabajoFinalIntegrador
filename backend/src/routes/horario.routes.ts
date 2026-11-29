
import { Router } from 'express';
import type { RequestHandler } from 'express';
import { HttpError } from '../http-error.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';
import type {
  ApplicationModels,
  AuthService,
} from '../services/auth.service.ts';
import { createHorarioService } from '../services/horario.service.ts';
import {
  parseHorarioId,
  parseHorarioInput,
  parseHorarioListQuery,
} from '../schemas/agenda.schema.ts';

export type HorarioRouteDependencies = {
  models: ApplicationModels;
  authService: AuthService;
};

const unavailable: RequestHandler = (_request, _response, next) => {
  next(
    new HttpError(
      503,
      'SERVICE_UNAVAILABLE',
      'La API de horarios no está disponible temporalmente',
    ),
  );
};

export function createUnavailableHorarioRouter() {
  const router = Router();

  router.get('/profesionales/:id/horarios', unavailable);
  router.post('/profesionales/:id/horarios', unavailable);
  router.get('/horarios/:id', unavailable);
  router.patch('/horarios/:id', unavailable);
  router.delete('/horarios/:id', unavailable);

  return router;
}

export function createHorarioRouter(
  dependencies: HorarioRouteDependencies,
) {
  const router = Router();
  const horarios = createHorarioService(dependencies.models);
  const authenticate = requireAuth(dependencies.authService);
  const authorize = requireRoles('profesional');

  router.get(
    '/profesionales/:id/horarios',
    authenticate,
    authorize,
    async (request, response) => {
      if (!request.auth) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
      }

      const result = await horarios.list(
        parseHorarioId(request.params.id),
        request.auth,
        parseHorarioListQuery(request.query),
      );

      response.status(200).json(result);
    },
  );

  router.post(
    '/profesionales/:id/horarios',
    authenticate,
    authorize,
    async (request, response) => {
      if (!request.auth) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
      }

      const horario = await horarios.create(
        parseHorarioId(request.params.id),
        request.auth,
        parseHorarioInput(request.body),
      );

      response.location(`/api/v1/horarios/${horario.id}`);
      response.status(201).json({ data: horario });
    },
  );

  router.get(
    '/horarios/:id',
    authenticate,
    authorize,
    async (request, response) => {
      if (!request.auth) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
      }

      const horario = await horarios.get(
        parseHorarioId(request.params.id),
        request.auth,
      );

      response.status(200).json({ data: horario });
    },
  );

  router.patch(
    '/horarios/:id',
    authenticate,
    authorize,
    async (request, response) => {
      if (!request.auth) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
      }

      const horario = await horarios.update(
        parseHorarioId(request.params.id),
        request.auth,
        parseHorarioInput(request.body, true),
      );

      response.status(200).json({ data: horario });
    },
  );

  router.delete(
    '/horarios/:id',
    authenticate,
    authorize,
    async (request, response) => {
      if (!request.auth) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
      }

      await horarios.remove(
        parseHorarioId(request.params.id),
        request.auth,
      );

      response.status(204).end();
    },
  );

  return router;
}
