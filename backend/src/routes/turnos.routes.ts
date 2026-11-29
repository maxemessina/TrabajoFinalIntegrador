
import { Router } from 'express';
import type { RequestHandler } from 'express';
import { HttpError } from '../http-error.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';
import type { AuthService, ApplicationModels } from '../services/auth.service.ts';
import { createTurnoService } from '../services/turno.service.ts';
import {
  parseTurnoCreateInput,
  parseTurnoId,
  parseTurnoListQuery,
  parseTurnoRescheduleInput,
  parseTurnoStateInput,
  parseVersionQuery,
} from '../schemas/turno.schema.ts';

export type TurnoRouteDependencies = {
  models: ApplicationModels;
  authService: AuthService;
};

const unavailable: RequestHandler = (_request, _response, next) => {
  next(new HttpError(
    503,
    'SERVICE_UNAVAILABLE',
    'La API de turnos no está disponible temporalmente',
  ));
};

export function createUnavailableTurnosRouter() {
  const router = Router();

  router.get('/turnos', unavailable);
  router.get('/turnos/:id', unavailable);
  router.post('/turnos', unavailable);
  router.patch('/turnos/:id', unavailable);
  router.patch('/turnos/:id/estado', unavailable);
  router.delete('/turnos/:id', unavailable);

  return router;
}

export function createTurnosRouter(dependencies: TurnoRouteDependencies) {
  const router = Router();
  const turnos = createTurnoService(dependencies.models);
  const authenticate = requireAuth(dependencies.authService);
  const authorize = requireRoles('paciente', 'profesional');

  router.get('/turnos', authenticate, authorize, async (request, response) => {
    if (!request.auth) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    }

    const query = parseTurnoListQuery(request.query);
    const result = await turnos.list(request.auth, query);

    response.status(200).json(result);
  });

  router.get('/turnos/:id', authenticate, authorize, async (request, response) => {
    if (!request.auth) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    }

    const result = await turnos.getById(
      parseTurnoId(request.params.id),
      request.auth,
    );

    response.status(200).json({ data: result });
  });

  router.post('/turnos', authenticate, requireRoles('paciente'), async (request, response) => {
    if (!request.auth) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    }

    const input = parseTurnoCreateInput(request.body);
    const result = await turnos.create(request.auth, input);

    response
      .status(201)
      .location(`/api/v1/turnos/${result.id}`)
      .json({ data: result });
  });

  router.patch('/turnos/:id', authenticate, authorize, async (request, response) => {
    if (!request.auth) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    }

    const result = await turnos.reschedule(
      parseTurnoId(request.params.id),
      request.auth,
      parseTurnoRescheduleInput(request.body),
    );

    response.status(200).json({ data: result });
  });

  router.patch('/turnos/:id/estado', authenticate, authorize, async (request, response) => {
    if (!request.auth) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    }

    const result = await turnos.changeState(
      parseTurnoId(request.params.id),
      request.auth,
      parseTurnoStateInput(request.body),
    );

    response.status(200).json({ data: result });
  });

  router.delete('/turnos/:id', authenticate, authorize, async (request, response) => {
    if (!request.auth) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    }

    const version = parseVersionQuery(request.query.version);
    const result = await turnos.cancel(
      parseTurnoId(request.params.id),
      request.auth,
      version,
    );

    response.status(200).json({ data: result });
  });

  return router;
}
