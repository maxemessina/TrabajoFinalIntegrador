import { Router } from 'express';
import { HttpError } from '../http-error.ts';
import { parseDisponibilidadQuery } from '../schemas/agenda.schema.ts';
import type { ApplicationModels } from '../services/auth.service.ts';
import { createDisponibilidadService } from '../services/disponibilidad.service.ts';

type Dependencies = {
  models: ApplicationModels;
};

const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function createDisponibilidadRouter({ models }: Dependencies) {
  const router = Router();
  const disponibilidad = createDisponibilidadService(models);

  router.get('/profesionales/:id/disponibilidad', async (request, response) => {
    const profesionalId = request.params.id;

    if (!uuidRegex.test(profesionalId)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'El ID del profesional no es válido', [
        { field: 'id', message: 'Debe ser un UUID válido' },
      ]);
    }

    const query = parseDisponibilidadQuery(request.query);
    const result = await disponibilidad.list(profesionalId, query);

    response.status(200).json(result);
  });

  return router;
}

export function createUnavailableDisponibilidadRouter() {
  const router = Router();

  router.get('/profesionales/:id/disponibilidad', (_request, _response, next) => {
    next(new HttpError(
      503,
      'SERVICE_UNAVAILABLE',
      'La API de disponibilidad no está disponible temporalmente',
    ));
  });

  return router;
}