import { Router } from 'express';
import type { RequestHandler } from 'express';

import { HttpError } from '../http-error.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';

import type {
  ApplicationModels,
  AuthService,
} from '../services/auth.service.ts';

import { createUsuarioService } from '../services/usuario.service.ts';

import {
  parseUsuarioId,
  parseUsuarioCreate,
  parseUsuarioUpdate,
  parseUsuarioRoles,
  parseUsuarioListQuery,
} from '../schemas/usuario.schema.ts';

export type UsuarioRouteDependencies = {
  models: ApplicationModels;
  authService: AuthService;
};

const unavailable: RequestHandler = (_request, _response, next) => {
  next(new HttpError(
    503,
    'SERVICE_UNAVAILABLE',
    'La API de usuarios no está disponible temporalmente',
  ));
};

export function createUnavailableUsuariosRouter() {
  const router = Router();

  router.get('/usuarios', unavailable);
  router.get('/usuarios/:id', unavailable);
  router.post('/usuarios', unavailable);
  router.patch('/usuarios/:id', unavailable);
  router.put('/usuarios/:id/roles', unavailable);
  router.delete('/usuarios/:id', unavailable);

  return router;
}

export function createUsuariosRouter(
  dependencies: UsuarioRouteDependencies,
) {
  const router = Router();

  const usuarios = createUsuarioService(dependencies.models);

  const authenticate = requireAuth(dependencies.authService);
  const authorize = requireRoles('administrador');

  // LISTADO DE USUARIOS

  router.get('/usuarios', authenticate, authorize, async (request, response) => {
    const query = parseUsuarioListQuery(request.query);

    const result = await usuarios.list(query);

    response.status(200).json(result);
  });

  // DETALLE DE USUARIO

  router.get('/usuarios/:id', authenticate, authorize, async (request, response) => {
    const usuario = await usuarios.get(
      parseUsuarioId(request.params.id),
    );

    if (!usuario) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Usuario no encontrado',
      );
    }

    response.status(200).json({ data: usuario });
  });

  // ALTA DE USUARIO

  router.post('/usuarios', authenticate, authorize, async (request, response) => {
    const usuario = await usuarios.create(
      parseUsuarioCreate(request.body),
    );

    response.location(`/api/v1/usuarios/${usuario.id}`);

    response.status(201).json({ data: usuario });
  });

  // MODIFICACION DE USUARIO

  router.patch('/usuarios/:id', authenticate, authorize, async (request, response) => {
    const usuario = await usuarios.update(
      parseUsuarioId(request.params.id),
      parseUsuarioUpdate(request.body),
    );

    if (!usuario) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Usuario no encontrado',
      );
    }

    response.status(200).json({ data: usuario });
  });

  // MODIFICACION DE ROLES

  router.put('/usuarios/:id/roles', authenticate, authorize, async (request, response) => {
    const usuario = await usuarios.updateRoles(
      parseUsuarioId(request.params.id),
      parseUsuarioRoles(request.body),
    );

    if (!usuario) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Usuario no encontrado',
      );
    }

    response.status(200).json({ data: usuario });
  });

  // BAJA LOGICA

  router.delete('/usuarios/:id', authenticate, authorize, async (request, response) => {
    const removed = await usuarios.remove(
      parseUsuarioId(request.params.id),
    );

    if (!removed) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Usuario no encontrado',
      );
    }

    response.status(204).end();
  });

  return router;
}