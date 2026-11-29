import { Router } from 'express';
import type { RequestHandler } from 'express';

import { HttpError } from '../http-error.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';

import type {
  ApplicationModels,
  AuthService,
} from '../services/auth.service.ts';

import { createMetricaService } from '../services/metrica.service.ts';
import { parseMetricaQuery } from '../schemas/metrica.schema.ts';

export type MetricaRouteDependencies = {
  models: ApplicationModels;
  authService: AuthService;
};

const unavailable: RequestHandler = (_request, _response, next) => {
  next(new HttpError(
    503,
    'SERVICE_UNAVAILABLE',
    'La API de metricas no esta disponible temporalmente',
  ));
};

export function createUnavailableMetricasRouter() {
  const router = Router();

  router.get('/admin/metricas/ausentismo', unavailable);
  router.get('/admin/metricas/ocupacion', unavailable);
  router.get('/admin/metricas/trafico', unavailable);

  return router;
}

export function createMetricasRouter(
  dependencies: MetricaRouteDependencies,
) {
  const router = Router();

  const metricas = createMetricaService(dependencies.models);

  const authenticate = requireAuth(dependencies.authService);
  const authorize = requireRoles('administrador');

  // AUSENTISMO

  router.get('/admin/metricas/ausentismo', authenticate, authorize, async (request, response) => {
    const query = parseMetricaQuery(request.query);

    const data = await metricas.ausentismo(query);

    response.status(200).json({ data });
  });

  // OCUPACION

  router.get('/admin/metricas/ocupacion', authenticate, authorize, async (request, response) => {
    const query = parseMetricaQuery(request.query);

    const data = await metricas.ocupacion(query);

    response.status(200).json({ data });
  });

  // TRAFICO

  router.get('/admin/metricas/trafico', authenticate, authorize, async (request) => {
    const query = parseMetricaQuery(request.query);

    await metricas.trafico(query);
  });

  return router;
}