import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { HttpError } from '../http-error.ts';
import {
  parseProfesionalCreate, parseProfesionalId, parseProfesionalListQuery, parseProfesionalUpdate,
  parseTrabajoCreate, parseTrabajoId, parseTrabajoUpdate,
} from '../schemas/profesional.schema.ts';
import { authorizeMock } from './auth.ts';
import type { MockAccount, MockState } from './auth.ts';
import type { createMockCatalogState } from './catalogos.ts';

type MockTrabajo = ReturnType<typeof parseTrabajoCreate> & {
  id: string;
  profesional_id: string;
  creado_en: Date;
  actualizado_en: Date;
};
export type MockProfesional = ReturnType<typeof parseProfesionalCreate> & {
  id: string;
  creado_en: Date;
  actualizado_en: Date;
  trabajos: MockTrabajo[];
};

export function createMockProfesionalesState(): MockProfesional[] {
  const now = new Date();
  return [{
    id: '99999999-9999-4999-8999-999999999999',
    usuario_id: '22222222-2222-4222-8222-222222222222',
    zona_id: '55555555-5555-4555-8555-555555555555',
    especialidad_ids: ['77777777-7777-4777-8777-777777777777'],
    matricula: 'DEMO-123', descripcion: 'Perfil ficticio de demostración',
    direccion_atencion: 'Dirección ficticia', foto_url: null, contacto_publico: null,
    zona_horaria: 'America/Argentina/Buenos_Aires', duracion_consulta_min: 30,
    visible: true, creado_en: now, actualizado_en: now, trabajos: [],
  }];
}

export function isMockProfessionalEligible(
  profesional: MockProfesional, state: MockState, catalogos: ReturnType<typeof createMockCatalogState>,
) {
  const account = state.accounts.find((item) => item.user.id === profesional.usuario_id);
  if (!account) throw new Error('El profesional no tiene un usuario asociado');
  return profesional.visible && account.user.estado === 'activo' &&
    catalogos.zonas.some((zona) => zona.id === profesional.zona_id && zona.activa) &&
    profesional.especialidad_ids.some((id) =>
      catalogos.especialidades.some((especialidad) => especialidad.id === id && especialidad.activa));
}

export function createMockProfesionalesRouter(
  state: MockState,
  catalogos: ReturnType<typeof createMockCatalogState>,
  profesionales: MockProfesional[],
) {
  const router = Router();

  function accountFor(profesional: MockProfesional): MockAccount {
    const account = state.accounts.find((item) => item.user.id === profesional.usuario_id);
    if (!account) throw new Error('El profesional no tiene un usuario asociado');
    return account;
  }

  function activeSpecialties(profesional: MockProfesional) {
    return profesional.especialidad_ids.filter((id) =>
      catalogos.especialidades.some((especialidad) => especialidad.id === id && especialidad.activa));
  }

  function eligible(profesional: MockProfesional) {
    return isMockProfessionalEligible(profesional, state, catalogos);
  }

  function validate(profesional: MockProfesional) {
    const zona = catalogos.zonas.find((item) => item.id === profesional.zona_id);
    if (!zona) throw new HttpError(404, 'NOT_FOUND', 'Zona no encontrada');
    if (profesional.especialidad_ids.some((id) => !catalogos.especialidades.some((item) => item.id === id))) {
      throw new HttpError(404, 'NOT_FOUND', 'Una o más especialidades no existen');
    }
    if (profesional.visible && !eligible(profesional)) {
      throw new HttpError(409, 'CONFLICT', 'El profesional no cumple las condiciones de publicación');
    }
    if (profesionales.some((item) => item.id !== profesional.id && item.matricula === profesional.matricula)) {
      throw new HttpError(409, 'CONFLICT', 'Ya existe un profesional con ese usuario o matrícula');
    }
  }

  function resource(profesional: MockProfesional, admin: boolean) {
    const user = accountFor(profesional).user;
    return {
      id: profesional.id, nombre: user.nombre, apellido: user.apellido,
      zona_id: profesional.zona_id, matricula: profesional.matricula, descripcion: profesional.descripcion,
      direccion_atencion: profesional.direccion_atencion, foto_url: profesional.foto_url,
      contacto_publico: profesional.contacto_publico, zona_horaria: profesional.zona_horaria,
      duracion_consulta_min: profesional.duracion_consulta_min,
      especialidad_ids: [...(admin ? profesional.especialidad_ids : activeSpecialties(profesional))].sort(),
      trabajos: profesional.trabajos.filter((trabajo) => admin || trabajo.visible)
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((trabajo) => ({
          id: trabajo.id, titulo: trabajo.titulo, descripcion: trabajo.descripcion, imagen_url: trabajo.imagen_url,
          ...(admin ? {
            profesional_id: trabajo.profesional_id, visible: trabajo.visible,
            creado_en: trabajo.creado_en, actualizado_en: trabajo.actualizado_en,
          } : {}),
        })),
      ...(admin ? {
        usuario_id: profesional.usuario_id, visible: profesional.visible,
        creado_en: profesional.creado_en, actualizado_en: profesional.actualizado_en,
      } : {}),
    };
  }

  function find(id: string) {
    return profesionales.find((item) => item.id === id.toLowerCase());
  }

  router.get('/profesionales/me', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);

    const profesional = profesionales.find(
      (item) => item.usuario_id === account.user.id,
    );

    if (!profesional) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Perfil profesional no encontrado',
      );
    }

    response.status(200).json({
      data: resource(profesional, false),
    });
  });

  for (const admin of [false, true]) {
    const path = admin ? '/admin/profesionales' : '/profesionales';
    router.get(path, (request, response) => {
      if (admin) authorizeMock(state, request, ['administrador']);
      const query = parseProfesionalListQuery(request.query, admin);
      const search = query.q?.toLowerCase();
      const filtered = profesionales.filter((item) => {
        const user = accountFor(item).user;
        return (admin ? query.visible === undefined || item.visible === query.visible : eligible(item)) &&
          (!search || user.nombre.toLowerCase().includes(search) || user.apellido.toLowerCase().includes(search)) &&
          (query.zona_id === undefined || item.zona_id === query.zona_id.toLowerCase()) &&
          (query.especialidad_id === undefined || (admin ? item.especialidad_ids : activeSpecialties(item))
            .includes(query.especialidad_id.toLowerCase()));
      });
      const direction = query.order === 'asc' ? 1 : -1;
      filtered.sort((a, b) => {
        const value = (item: MockProfesional) => query.sortBy === 'nombre' || query.sortBy === 'apellido'
          ? accountFor(item).user[query.sortBy] : item[query.sortBy];
        return direction * (value(a).localeCompare(value(b)) || a.id.localeCompare(b.id));
      });
      const total = filtered.length;
      response.json({
        data: filtered.slice((query.page - 1) * query.limit, query.page * query.limit).map((item) => resource(item, admin)),
        meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
      });
    });

    router.get(`${path}/:id`, (request, response) => {
      if (admin) authorizeMock(state, request, ['administrador']);
      const profesional = find(parseProfesionalId(request.params.id));
      if (!profesional || (!admin && !eligible(profesional))) {
        throw new HttpError(404, 'NOT_FOUND', 'Profesional no encontrado');
      }
      response.json({ data: resource(profesional, admin) });
    });
  }

  router.post('/admin/profesionales', (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const input = parseProfesionalCreate(request.body);
    const account = state.accounts.find((item) => item.user.id === input.usuario_id.toLowerCase());
    if (!account) throw new HttpError(404, 'NOT_FOUND', 'Usuario no encontrado');
    if (account.user.estado !== 'activo') throw new HttpError(409, 'CONFLICT', 'El usuario debe estar activo');
    if (profesionales.some((item) => item.usuario_id === account.user.id)) {
      throw new HttpError(409, 'CONFLICT', 'El usuario ya tiene un perfil profesional');
    }
    const now = new Date();
    const profesional: MockProfesional = {
      ...input, usuario_id: account.user.id, zona_id: input.zona_id.toLowerCase(),
      id: randomUUID(), creado_en: now, actualizado_en: now, trabajos: [],
    };
    validate(profesional);
    profesionales.push(profesional);
    if (!account.user.roles.includes('profesional')) {
      account.user = { ...account.user, roles: [...account.user.roles, 'profesional'] };
    }
    response.location(`/api/v1/admin/profesionales/${profesional.id}`).status(201).json({ data: resource(profesional, true) });
  });

  router.patch('/admin/profesionales/:id', (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const id = parseProfesionalId(request.params.id);
    const input = parseProfesionalUpdate(request.body);
    const profesional = find(id);
    if (!profesional) throw new HttpError(404, 'NOT_FOUND', 'Profesional no encontrado');
    const updated = {
      ...profesional, ...input,
      zona_id: input.zona_id?.toLowerCase() ?? profesional.zona_id,
    };
    validate(updated);
    Object.assign(profesional, updated, { actualizado_en: new Date() });
    response.json({ data: resource(profesional, true) });
  });

  router.delete('/admin/profesionales/:id', (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const profesional = find(parseProfesionalId(request.params.id));
    if (!profesional) throw new HttpError(404, 'NOT_FOUND', 'Profesional no encontrado');
    if (profesional.visible) Object.assign(profesional, { visible: false, actualizado_en: new Date() });
    response.status(204).end();
  });

  const trabajosPath = '/admin/profesionales/:id/trabajos';
  router.post(trabajosPath, (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const id = parseProfesionalId(request.params.id);
    const input = parseTrabajoCreate(request.body);
    const profesional = find(id);
    if (!profesional) throw new HttpError(404, 'NOT_FOUND', 'Profesional no encontrado');
    const now = new Date();
    const trabajo: MockTrabajo = {
      ...input, id: randomUUID(), profesional_id: profesional.id, creado_en: now, actualizado_en: now,
    };
    profesional.trabajos.push(trabajo);
    response.location(`/api/v1/admin/profesionales/${profesional.id}/trabajos/${trabajo.id}`)
      .status(201).json({ data: trabajo });
  });

  function findTrabajo(profesionalId: unknown, trabajoId: unknown) {
    const profesional = find(parseProfesionalId(profesionalId));
    const id = parseTrabajoId(trabajoId).toLowerCase();
    return profesional?.trabajos.find((item) => item.id === id);
  }

  router.get(`${trabajosPath}/:trabajoId`, (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const trabajo = findTrabajo(request.params.id, request.params.trabajoId);
    if (!trabajo) throw new HttpError(404, 'NOT_FOUND', 'Trabajo no encontrado');
    response.json({ data: trabajo });
  });

  router.patch(`${trabajosPath}/:trabajoId`, (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const profesionalId = parseProfesionalId(request.params.id);
    const trabajoId = parseTrabajoId(request.params.trabajoId);
    const input = parseTrabajoUpdate(request.body);
    const trabajo = findTrabajo(profesionalId, trabajoId);
    if (!trabajo) throw new HttpError(404, 'NOT_FOUND', 'Trabajo no encontrado');
    Object.assign(trabajo, input, { actualizado_en: new Date() });
    response.json({ data: trabajo });
  });

  router.delete(`${trabajosPath}/:trabajoId`, (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const trabajo = findTrabajo(request.params.id, request.params.trabajoId);
    if (!trabajo) throw new HttpError(404, 'NOT_FOUND', 'Trabajo no encontrado');
    if (trabajo.visible) Object.assign(trabajo, { visible: false, actualizado_en: new Date() });
    response.status(204).end();
  });

  return router;
}
