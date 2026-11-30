import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { HttpError } from '../http-error.ts';
import {
  parseBloqueoId, parseBloqueoInput, parseBloqueoListQuery,
  parseHorarioId, parseHorarioInput, parseHorarioListQuery,
} from '../schemas/agenda.schema.ts';
import { authorizeMock } from './auth.ts';
import type { MockAccount, MockState } from './auth.ts';
import type { MockProfesional } from './profesionales.ts';

export type MockHorario = {
  id: string;
  profesional_id: string;
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
  vigente_desde: string;
  vigente_hasta: string | null;
  activo: boolean;
  creado_en: Date;
  actualizado_en: Date;
};
export type MockBloqueo = {
  id: string;
  profesional_id: string;
  inicio: Date;
  fin: Date;
  motivo: string | null;
  creado_en: Date;
  actualizado_en: Date;
};

export function createMockAgendaState() {
  const now = new Date();
  const horarios: MockHorario[] = [1, 2, 3, 4, 5].map((dia_semana) => ({
    id: randomUUID(), profesional_id: '99999999-9999-4999-8999-999999999999',
    dia_semana, hora_inicio: '09:00:00', hora_fin: '13:00:00',
    vigente_desde: '2020-01-01', vigente_hasta: null, activo: true, creado_en: now, actualizado_en: now,
  }));
  const bloqueos: MockBloqueo[] = [];
  return { horarios, bloqueos };
}

export type MockAgendaState = ReturnType<typeof createMockAgendaState>;

export function createMockAgendaRouter(state: MockState, profesionales: MockProfesional[], agenda: MockAgendaState) {
  const router = Router();

  function ownedProfessional(id: string, account: MockAccount) {
    const profesional = profesionales.find((item) => item.id === id.toLowerCase() && item.usuario_id === account.user.id);
    if (!profesional) throw new HttpError(404, 'NOT_FOUND', 'Profesional no encontrado');
    return profesional;
  }

  function ownedHorario(id: string, account: MockAccount) {
    const horario = agenda.horarios.find((item) => item.id === id.toLowerCase());
    if (!horario || !profesionales.some((item) => item.id === horario.profesional_id && item.usuario_id === account.user.id)) {
      throw new HttpError(404, 'NOT_FOUND', 'Horario no encontrado');
    }
    return horario;
  }

  function ownedBloqueo(id: string, account: MockAccount) {
    const bloqueo = agenda.bloqueos.find((item) => item.id === id.toLowerCase());
    if (!bloqueo || !profesionales.some((item) => item.id === bloqueo.profesional_id && item.usuario_id === account.user.id)) {
      throw new HttpError(404, 'NOT_FOUND', 'Bloqueo no encontrado');
    }
    return bloqueo;
  }

  function validateHorario(horario: MockHorario) {
    if (horario.hora_inicio >= horario.hora_fin ||
        (horario.vigente_hasta !== null && horario.vigente_hasta < horario.vigente_desde)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'El rango del horario no es válido');
    }
    if (horario.activo && agenda.horarios.some((other) =>
      other.id !== horario.id && other.profesional_id === horario.profesional_id &&
      other.activo && other.dia_semana === horario.dia_semana &&
      other.vigente_desde <= (horario.vigente_hasta ?? '9999-12-31') &&
      (other.vigente_hasta === null || other.vigente_hasta >= horario.vigente_desde) &&
      other.hora_inicio < horario.hora_fin && other.hora_fin > horario.hora_inicio)) {
      throw new HttpError(409, 'CONFLICT', 'El horario se superpone con otro horario activo');
    }
  }

  router.get('/profesionales/:id/horarios', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const id = parseHorarioId(request.params.id);
    const query = parseHorarioListQuery(request.query);
    const profesional = ownedProfessional(id, account);
    const filtered = agenda.horarios.filter((item) => item.profesional_id === profesional.id &&
      (query.activo === undefined || item.activo === query.activo) &&
      (query.dia_semana === undefined || item.dia_semana === query.dia_semana));
    const direction = query.order === 'asc' ? 1 : -1;
    filtered.sort((a, b) => direction * (
      query.sortBy === 'dia_semana'
        ? a.dia_semana - b.dia_semana || a.id.localeCompare(b.id)
        : String(a[query.sortBy]).localeCompare(String(b[query.sortBy])) || a.id.localeCompare(b.id)
    ));
    const total = filtered.length;
    response.json({
      data: filtered.slice((query.page - 1) * query.limit, query.page * query.limit),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    });
  });

  router.post('/profesionales/:id/horarios', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const id = parseHorarioId(request.params.id);
    const input = parseHorarioInput(request.body);
    const profesional = ownedProfessional(id, account);
    const now = new Date();
    const horario: MockHorario = {
      ...input, vigente_hasta: input.vigente_hasta ?? null, activo: input.activo ?? true,
      id: randomUUID(), profesional_id: profesional.id, creado_en: now, actualizado_en: now,
    };
    validateHorario(horario);
    agenda.horarios.push(horario);
    response.location(`/api/v1/horarios/${horario.id}`).status(201).json({ data: horario });
  });

  router.get('/horarios/:id', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    response.json({ data: ownedHorario(parseHorarioId(request.params.id), account) });
  });

  router.patch('/horarios/:id', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const id = parseHorarioId(request.params.id);
    const input = parseHorarioInput(request.body, true);
    const horario = ownedHorario(id, account);
    const updated = { ...horario, ...input };
    validateHorario(updated);
    Object.assign(horario, updated, { actualizado_en: new Date() });
    response.json({ data: horario });
  });

  router.delete('/horarios/:id', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const horario = ownedHorario(parseHorarioId(request.params.id), account);
    if (horario.activo) Object.assign(horario, { activo: false, actualizado_en: new Date() });
    response.status(204).end();
  });

  router.get('/profesionales/:id/bloqueos', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const id = parseBloqueoId(request.params.id);
    const query = parseBloqueoListQuery(request.query);
    const profesional = ownedProfessional(id, account);
    const filtered = agenda.bloqueos.filter((item) => item.profesional_id === profesional.id &&
      (!query.desde || item.fin.getTime() > Date.parse(query.desde)) &&
      (!query.hasta || item.inicio.getTime() < Date.parse(query.hasta)));
    const direction = query.order === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      const compare = query.sortBy === 'id' ? a.id.localeCompare(b.id) :
        a[query.sortBy].getTime() - b[query.sortBy].getTime();
      return direction * compare || a.id.localeCompare(b.id);
    });
    const total = filtered.length;
    response.json({
      data: filtered.slice((query.page - 1) * query.limit, query.page * query.limit),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    });
  });

  router.post('/profesionales/:id/bloqueos', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const id = parseBloqueoId(request.params.id);
    const input = parseBloqueoInput(request.body);
    const profesional = ownedProfessional(id, account);
    const now = new Date();
    const bloqueo: MockBloqueo = {
      id: randomUUID(), profesional_id: profesional.id, inicio: new Date(input.inicio), fin: new Date(input.fin),
      motivo: input.motivo ?? null, creado_en: now, actualizado_en: now,
    };
    agenda.bloqueos.push(bloqueo);
    response.location(`/api/v1/bloqueos/${bloqueo.id}`).status(201).json({ data: bloqueo });
  });

  router.get('/bloqueos/:id', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    response.json({ data: ownedBloqueo(parseBloqueoId(request.params.id), account) });
  });

  router.patch('/bloqueos/:id', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const id = parseBloqueoId(request.params.id);
    const input = parseBloqueoInput(request.body, true);
    const bloqueo = ownedBloqueo(id, account);
    const inicio = input.inicio === undefined ? bloqueo.inicio : new Date(input.inicio);
    const fin = input.fin === undefined ? bloqueo.fin : new Date(input.fin);
    if (inicio.getTime() >= fin.getTime()) throw new HttpError(400, 'VALIDATION_ERROR', 'El rango del bloqueo no es válido');
    Object.assign(bloqueo, { inicio, fin, motivo: input.motivo === undefined ? bloqueo.motivo : input.motivo, actualizado_en: new Date() });
    response.json({ data: bloqueo });
  });

  router.delete('/bloqueos/:id', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const bloqueo = ownedBloqueo(parseBloqueoId(request.params.id), account);
    agenda.bloqueos.splice(agenda.bloqueos.indexOf(bloqueo), 1);
    response.status(204).end();
  });

  return router;
}
