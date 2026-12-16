import { Router } from 'express';
import type { RequestHandler } from 'express';
import { HttpError } from '../http-error.ts';

import { requireAuth, requireRoles } from '../middleware/auth.ts';

import type {
  ApplicationModels,
  AuthService,
} from '../services/auth.service.ts';

import { createProfesionalService } from '../services/profesional.service.ts';
import { createTrabajoProfesionalService } from '../services/trabajo-profesional.service.ts';

import {
  parseProfesionalId,
  parseProfesionalCreate,
  parseProfesionalUpdate,
  parseProfesionalListQuery,
  parseTrabajoId,
  parseTrabajoCreate,
  parseTrabajoUpdate,
} from '../schemas/profesional.schema.ts';

export type ProfesionalRouteDependencies = {
  models: ApplicationModels;
  authService: AuthService;
};

const unavailable: RequestHandler = (_request, _response, next) => {
  next(new HttpError(
    503,
    'SERVICE_UNAVAILABLE',
    'La API de profesionales no está disponible temporalmente',
  ));
};

export function createUnavailableProfesionalesRouter() {
  const router = Router();

  router.get('/profesionales', unavailable);
  router.get('/profesionales/:id', unavailable);

  router.get('/admin/profesionales', unavailable);
  router.get('/admin/profesionales/:id', unavailable);
  router.post('/admin/profesionales', unavailable);
  router.patch('/admin/profesionales/:id', unavailable);
  router.delete('/admin/profesionales/:id', unavailable);

  router.post('/admin/profesionales/:id/trabajos', unavailable);
  router.get('/admin/profesionales/:id/trabajos/:trabajoId', unavailable);
  router.patch('/admin/profesionales/:id/trabajos/:trabajoId', unavailable);
  router.delete('/admin/profesionales/:id/trabajos/:trabajoId', unavailable);

  return router;
}

export function createProfesionalesRouter(
  dependencies: ProfesionalRouteDependencies,
) {
  const router = Router();

  const profesionales = createProfesionalService(
    dependencies.models,
  );

  const trabajos = createTrabajoProfesionalService(
    dependencies.models,
  );

  const authenticate = requireAuth(dependencies.authService);
  const authorize = requireRoles('administrador');

  // PROFESIONALES PUBLICOS
    router.get('/profesionales/me', authenticate, requireRoles('profesional'), async (request, response) => {
    const profesional = await profesionales.getByUserId(
      request.auth!.userId,
    );

    if (!profesional) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Perfil profesional no encontrado',
      );
    }

    response.status(200).json({ data: profesional });
  });

  router.get('/profesionales', async (request, response) => {
    const query = parseProfesionalListQuery(
      request.query,
      false,
    );

    const result = await profesionales.list(query, false);

    response.status(200).json(result);
  });

  router.get('/profesionales/:id', async (request, response) => {
    const profesional = await profesionales.get(
      parseProfesionalId(request.params.id),
      false,
    );

    if (!profesional) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Profesional no encontrado',
      );
    }

    response.status(200).json({ data: profesional });
  });

  // PROFESIONALES ADMINISTRACION

  router.get('/admin/profesionales', authenticate, authorize, async (request, response) => {
    const query = parseProfesionalListQuery(
      request.query,
      true,
    );

    const result = await profesionales.list(query, true);

    response.status(200).json(result);
  });

  router.get('/admin/profesionales/:id', authenticate, authorize, async (request, response) => {
    const profesional = await profesionales.get(
      parseProfesionalId(request.params.id),
      true,
    );

    if (!profesional) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Profesional no encontrado',
      );
    }

    response.status(200).json({ data: profesional });
  });

  router.post('/admin/profesionales', authenticate, authorize, async (request, response) => {
    const profesional = await profesionales.create(
      parseProfesionalCreate(request.body),
    );

    if (!profesional) {
      throw new Error('No se pudo recuperar el profesional creado');
    }

    response.location(
      `/api/v1/admin/profesionales/${profesional.id}`,
    );

    response.status(201).json({ data: profesional });
  });

  router.patch('/admin/profesionales/:id', authenticate, authorize, async (request, response) => {
    const profesional = await profesionales.update(
      parseProfesionalId(request.params.id),
      parseProfesionalUpdate(request.body),
    );

    if (!profesional) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Profesional no encontrado',
      );
    }

    response.status(200).json({ data: profesional });
  });

  router.delete('/admin/profesionales/:id', authenticate, authorize, async (request, response) => {
    const removed = await profesionales.remove(
      parseProfesionalId(request.params.id),
    );

    if (!removed) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Profesional no encontrado',
      );
    }

    response.status(204).end();
  });

  // TRABAJOS DE PROFESIONALES

  router.post('/admin/profesionales/:id/trabajos', authenticate, authorize, async (request, response) => {
    const profesionalId = parseProfesionalId(
      request.params.id,
    );

    const trabajo = await trabajos.create(
      profesionalId,
      parseTrabajoCreate(request.body),
    );

    if (!trabajo) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Profesional no encontrado',
      );
    }

    response.location(
      `/api/v1/admin/profesionales/${profesionalId}/trabajos/${trabajo.id}`,
    );

    response.status(201).json({ data: trabajo });
  });

  router.get('/admin/profesionales/:id/trabajos/:trabajoId', authenticate, authorize, async (request, response) => {
    const trabajo = await trabajos.get(
      parseProfesionalId(request.params.id),
      parseTrabajoId(request.params.trabajoId),
    );

    if (!trabajo) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Trabajo no encontrado',
      );
    }

    response.status(200).json({ data: trabajo });
  });

  router.patch('/admin/profesionales/:id/trabajos/:trabajoId', authenticate, authorize, async (request, response) => {
    const trabajo = await trabajos.update(
      parseProfesionalId(request.params.id),
      parseTrabajoId(request.params.trabajoId),
      parseTrabajoUpdate(request.body),
    );

    if (!trabajo) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Trabajo no encontrado',
      );
    }

    response.status(200).json({ data: trabajo });
  });

  router.delete('/admin/profesionales/:id/trabajos/:trabajoId', authenticate, authorize, async (request, response) => {
    const removed = await trabajos.remove(
      parseProfesionalId(request.params.id),
      parseTrabajoId(request.params.trabajoId),
    );

    if (!removed) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Trabajo no encontrado',
      );
    }

    response.status(204).end();
  });

  return router;
}