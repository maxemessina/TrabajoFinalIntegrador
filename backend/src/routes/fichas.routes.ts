import { Router } from 'express';
import type { RequestHandler } from 'express';
import { HttpError } from '../http-error.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';
import type { ApplicationModels, AuthService } from '../services/auth.service.ts';
import {
  parseFichaCreate,
  parseFichaId,
  parseFichaListQuery,
  parseNotaCreate,
  parseNotaListQuery,
} from '../schemas/ficha.schema.ts';
import { createFichaService } from '../services/ficha.service.ts';

type Dependencies = {
  models: ApplicationModels;
  authService: AuthService;
};

const unavailable: RequestHandler = (_request, _response, next) => {
  next(new HttpError(503, 'SERVICE_UNAVAILABLE', 'La API de fichas clínicas no está disponible temporalmente'));
};

export function createUnavailableFichasRouter() {
  const router = Router();
  router.get('/fichas', unavailable);
  router.post('/fichas', unavailable);
  router.get('/fichas/:id', unavailable);
  router.get('/fichas/:id/notas', unavailable);
  router.post('/fichas/:id/notas', unavailable);
  router.get('/fichas/:id/notas/:notaId', unavailable);
  return router;
}

export function createFichasRouter(dependencies: Dependencies) {
  const router = Router();
  const fichas = createFichaService(dependencies.models);
  const authenticate = requireAuth(dependencies.authService);
  const authorize = requireRoles('profesional');

  router.get('/fichas', authenticate, authorize, async (request, response) => {
    if (!request.auth) throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    const result = await fichas.list(parseFichaListQuery(request.query), request.auth);
    response.status(200).json(result);
  });

  router.post('/fichas', authenticate, authorize, async (request, response) => {
    if (!request.auth) throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    const input = parseFichaCreate(request.body);
    const ficha = await fichas.create(input.paciente_id, request.auth);
    response.location(`/api/v1/fichas/${ficha.id}`);
    response.status(201).json({ data: ficha });
  });

  router.get('/fichas/:id', authenticate, authorize, async (request, response) => {
    if (!request.auth) throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    const ficha = await fichas.get(parseFichaId(request.params.id), request.auth);
    response.status(200).json({ data: ficha });
  });

  router.get('/fichas/:id/notas', authenticate, authorize, async (request, response) => {
    if (!request.auth) throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    const result = await fichas.listNotes(
      parseFichaId(request.params.id),
      parseNotaListQuery(request.query),
      request.auth,
    );
    response.status(200).json(result);
  });

  router.post('/fichas/:id/notas', authenticate, authorize, async (request, response) => {
    if (!request.auth) throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    const nota = await fichas.createNote(
      parseFichaId(request.params.id),
      parseNotaCreate(request.body),
      request.auth,
    );
    response.location(`/api/v1/fichas/${request.params.id}/notas/${nota.id}`);
    response.status(201).json({ data: nota });
  });

  router.get('/fichas/:id/notas/:notaId', authenticate, authorize, async (request, response) => {
    if (!request.auth) throw new HttpError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
    const nota = await fichas.getNote(
      parseFichaId(request.params.id),
      parseFichaId(request.params.notaId),
      request.auth,
    );
    response.status(200).json({ data: nota });
  });

  return router;
}