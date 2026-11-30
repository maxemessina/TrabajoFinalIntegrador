import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { HttpError } from '../http-error.ts';
import {
  parseFichaCreate, parseFichaId, parseFichaListQuery, parseNotaCreate, parseNotaListQuery,
} from '../schemas/ficha.schema.ts';
import { authorizeMock } from './auth.ts';
import type { MockAccount, MockState } from './auth.ts';
import type { MockProfesional } from './profesionales.ts';
import { demoTurnoId } from './turnos.ts';
import type { MockTurno } from './turnos.ts';

type MockFicha = {
  id: string;
  paciente_id: string;
  profesional_id: string;
  creado_en: Date;
  actualizado_en: Date;
};
type MockNota = {
  id: string;
  ficha_id: string;
  turno_id: string | null;
  contenido: string;
  creado_en: Date;
  actualizado_en: Date;
};

function paginate<T extends { id: string; creado_en: Date }>(
  entries: T[],
  query: { page: number; limit: number; sortBy: 'id' | 'creado_en'; order: 'asc' | 'desc' },
) {
  const direction = query.order === 'asc' ? 1 : -1;
  entries.sort((a, b) => direction * (
    (query.sortBy === 'id' ? a.id.localeCompare(b.id) : a.creado_en.getTime() - b.creado_en.getTime()) ||
    a.id.localeCompare(b.id)
  ));
  const total = entries.length;
  return {
    data: entries.slice((query.page - 1) * query.limit, query.page * query.limit),
    meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export function createMockFichasRouter(state: MockState, profesionales: MockProfesional[], turnos: MockTurno[]) {
  const router = Router();
  const demo = turnos.find((turno) => turno.id === demoTurnoId);
  if (!demo) throw new Error('Falta el turno ficticio para la ficha de demostración');
  const fichaDemo: MockFicha = {
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', paciente_id: demo.paciente_id,
    profesional_id: demo.profesional_id, creado_en: demo.fin, actualizado_en: demo.fin,
  };
  const fichas: MockFicha[] = [fichaDemo];
  const notas: MockNota[] = [{
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', ficha_id: fichaDemo.id, turno_id: demo.id,
    contenido: 'Nota ficticia de demostración.', creado_en: demo.fin, actualizado_en: demo.fin,
  }];

  function professionalId(account: MockAccount) {
    const profesional = profesionales.find((item) => item.usuario_id === account.user.id);
    if (!profesional) throw new HttpError(403, 'FORBIDDEN', 'No tiene un perfil profesional');
    return profesional.id;
  }

  function ownedFicha(id: string, profesionalId: string) {
    const ficha = fichas.find((item) => item.id === id.toLowerCase() && item.profesional_id === profesionalId);
    if (!ficha) throw new HttpError(404, 'NOT_FOUND', 'Ficha clínica no encontrada');
    return ficha;
  }

  router.get('/fichas', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const query = parseFichaListQuery(request.query);
    const profesionalId = professionalId(account);
    const filtered = fichas.filter((item) => item.profesional_id === profesionalId &&
      (!query.paciente_id || item.paciente_id === query.paciente_id.toLowerCase()));
    response.json(paginate(filtered, query));
  });

  router.post('/fichas', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const input = parseFichaCreate(request.body);
    const profesionalId = professionalId(account);
    const pacienteId = input.paciente_id.toLowerCase();
    if (!state.accounts.some((item) => item.patient?.id === pacienteId)) {
      throw new HttpError(404, 'NOT_FOUND', 'Paciente no encontrado');
    }
    if (!turnos.some((item) => item.paciente_id === pacienteId && item.profesional_id === profesionalId &&
      item.estado === 'atendido')) {
      throw new HttpError(409, 'CONFLICT', 'Debe existir un turno atendido entre el paciente y el profesional');
    }
    if (fichas.some((item) => item.paciente_id === pacienteId && item.profesional_id === profesionalId)) {
      throw new HttpError(409, 'CONFLICT', 'Ya existe una ficha para este paciente');
    }
    const now = new Date();
    const ficha: MockFicha = {
      id: randomUUID(), paciente_id: pacienteId, profesional_id: profesionalId, creado_en: now, actualizado_en: now,
    };
    fichas.push(ficha);
    response.location(`/api/v1/fichas/${ficha.id}`).status(201).json({ data: ficha });
  });

  router.get('/fichas/:id', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const id = parseFichaId(request.params.id);
    response.json({ data: ownedFicha(id, professionalId(account)) });
  });

  router.get('/fichas/:id/notas', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const id = parseFichaId(request.params.id);
    const query = parseNotaListQuery(request.query);
    const ficha = ownedFicha(id, professionalId(account));
    const filtered = notas.filter((item) => item.ficha_id === ficha.id &&
      (!query.desde || item.creado_en >= query.desde) &&
      (!query.hasta || item.creado_en < query.hasta));
    response.json(paginate(filtered, query));
  });

  router.post('/fichas/:id/notas', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const id = parseFichaId(request.params.id);
    const input = parseNotaCreate(request.body);
    const ficha = ownedFicha(id, professionalId(account));
    const turnoId = input.turno_id?.toLowerCase();
    if (turnoId && !turnos.some((item) => item.id === turnoId && item.paciente_id === ficha.paciente_id &&
      item.profesional_id === ficha.profesional_id && item.estado === 'atendido')) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'El turno debe estar atendido y pertenecer al paciente y profesional de la ficha', [
        { field: 'turno_id', message: 'Turno no válido para esta ficha' },
      ]);
    }
    const now = new Date();
    const nota: MockNota = {
      id: randomUUID(), ficha_id: ficha.id, turno_id: turnoId ?? null,
      contenido: input.contenido, creado_en: now, actualizado_en: now,
    };
    notas.push(nota);
    response.location(`/api/v1/fichas/${ficha.id}/notas/${nota.id}`).status(201).json({ data: nota });
  });

  router.get('/fichas/:id/notas/:notaId', (request, response) => {
    const account = authorizeMock(state, request, ['profesional']);
    const id = parseFichaId(request.params.id);
    const notaId = parseFichaId(request.params.notaId).toLowerCase();
    const ficha = ownedFicha(id, professionalId(account));
    const nota = notas.find((item) => item.id === notaId && item.ficha_id === ficha.id);
    if (!nota) throw new HttpError(404, 'NOT_FOUND', 'Nota clínica no encontrada');
    response.json({ data: nota });
  });

  return router;
}
