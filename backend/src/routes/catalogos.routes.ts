import { Router } from 'express';
import type { RequestHandler } from 'express';
import { HttpError } from '../http-error.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';
import type { ApplicationModels, AuthService } from '../services/auth.service.ts';
import { createCatalogoService } from '../services/catalogo.service.ts';

import {
  parseCatalogoId,
  parseCatalogoListQuery,
  parseZonaCreate,
  parseZonaUpdate,
  parseEspecialidadCreate,
  parseEspecialidadUpdate,
} from '../schemas/catalogo.schema.ts';

export type CatalogoRouteDependencies = {
  models: ApplicationModels;
  authService: AuthService;
};

const unavailable: RequestHandler = (_request, _response, next) => {
  next(new HttpError(
    503,
    'SERVICE_UNAVAILABLE',
    'La API de catálogos no está disponible temporalmente',
  ));
};

export function createUnavailableCatalogosRouter() {
  const router = Router();

  for (const entidad of ['zonas', 'especialidades']) {
    router.get(`/${entidad}`, unavailable);
    router.get(`/${entidad}/:id`, unavailable);
    router.get(`/admin/${entidad}`, unavailable);
    router.get(`/admin/${entidad}/:id`, unavailable);
    router.post(`/admin/${entidad}`, unavailable);
    router.patch(`/admin/${entidad}/:id`, unavailable);
    router.delete(`/admin/${entidad}/:id`, unavailable);
  }

  return router;
}

export function createCatalogosRouter(dependencies: CatalogoRouteDependencies) {
  const router = Router();
  const catalogos = createCatalogoService(dependencies.models);

  const authenticate = requireAuth(dependencies.authService);
  const authorize = requireRoles('administrador');

  // ZONAS PUBLICAS

  router.get('/zonas', async (request, response) => {
    const query = parseCatalogoListQuery(request.query, 'zonas', false);
    const result = await catalogos.listZonas(query, false);

    response.status(200).json(result);
  });

  router.get('/zonas/:id', async (request, response) => {
    const zona = await catalogos.getZona(
      parseCatalogoId(request.params.id),
      false,
    );

    if (!zona) {
      throw new HttpError(404, 'NOT_FOUND', 'Zona no encontrada');
    }

    response.status(200).json({ data: zona });
  });

  // ZONAS ADMINISTRACION

  router.get('/admin/zonas', authenticate, authorize, async (request, response) => {
    const query = parseCatalogoListQuery(request.query, 'zonas', true);
    const result = await catalogos.listZonas(query, true);

    response.status(200).json(result);
  });

  router.get('/admin/zonas/:id', authenticate, authorize, async (request, response) => {
    const zona = await catalogos.getZona(
      parseCatalogoId(request.params.id),
      true,
    );

    if (!zona) {
      throw new HttpError(404, 'NOT_FOUND', 'Zona no encontrada');
    }

    response.status(200).json({ data: zona });
  });

  router.post('/admin/zonas', authenticate, authorize, async (request, response) => {
    const zona = await catalogos.createZona(
      parseZonaCreate(request.body),
    );

    response.location(`/api/v1/admin/zonas/${zona.id}`);
    response.status(201).json({ data: zona });
  });

  router.patch('/admin/zonas/:id', authenticate, authorize, async (request, response) => {
    const zona = await catalogos.updateZona(
      parseCatalogoId(request.params.id),
      parseZonaUpdate(request.body),
    );

    if (!zona) {
      throw new HttpError(404, 'NOT_FOUND', 'Zona no encontrada');
    }

    response.status(200).json({ data: zona });
  });

  router.delete('/admin/zonas/:id', authenticate, authorize, async (request, response) => {
    const removed = await catalogos.removeZona(
      parseCatalogoId(request.params.id),
    );

    if (!removed) {
      throw new HttpError(404, 'NOT_FOUND', 'Zona no encontrada');
    }

    response.status(204).end();
  });

  // ESPECIALIDADES PUBLICAS

  router.get('/especialidades', async (request, response) => {
    const query = parseCatalogoListQuery(
      request.query,
      'especialidades',
      false,
    );

    const result = await catalogos.listEspecialidades(query, false);

    response.status(200).json(result);
  });

  router.get('/especialidades/:id', async (request, response) => {
    const especialidad = await catalogos.getEspecialidad(
      parseCatalogoId(request.params.id),
      false,
    );

    if (!especialidad) {
      throw new HttpError(404, 'NOT_FOUND', 'Especialidad no encontrada');
    }

    response.status(200).json({ data: especialidad });
  });

  // ESPECIALIDADES ADMINISTRACION

  router.get('/admin/especialidades', authenticate, authorize, async (request, response) => {
    const query = parseCatalogoListQuery(
      request.query,
      'especialidades',
      true,
    );

    const result = await catalogos.listEspecialidades(query, true);

    response.status(200).json(result);
  });

  router.get('/admin/especialidades/:id', authenticate, authorize, async (request, response) => {
    const especialidad = await catalogos.getEspecialidad(
      parseCatalogoId(request.params.id),
      true,
    );

    if (!especialidad) {
      throw new HttpError(404, 'NOT_FOUND', 'Especialidad no encontrada');
    }

    response.status(200).json({ data: especialidad });
  });

  router.post('/admin/especialidades', authenticate, authorize, async (request, response) => {
    const especialidad = await catalogos.createEspecialidad(
      parseEspecialidadCreate(request.body),
    );

    response.location(`/api/v1/admin/especialidades/${especialidad.id}`);
    response.status(201).json({ data: especialidad });
  });

  router.patch('/admin/especialidades/:id', authenticate, authorize, async (request, response) => {
    const especialidad = await catalogos.updateEspecialidad(
      parseCatalogoId(request.params.id),
      parseEspecialidadUpdate(request.body),
    );

    if (!especialidad) {
      throw new HttpError(404, 'NOT_FOUND', 'Especialidad no encontrada');
    }

    response.status(200).json({ data: especialidad });
  });

  router.delete('/admin/especialidades/:id', authenticate, authorize, async (request, response) => {
    const removed = await catalogos.removeEspecialidad(
      parseCatalogoId(request.params.id),
    );

    if (!removed) {
      throw new HttpError(404, 'NOT_FOUND', 'Especialidad no encontrada');
    }

    response.status(204).end();
  });

  return router;
}