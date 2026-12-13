import { randomUUID } from 'node:crypto';
import moment from 'moment-timezone';
import { Router } from 'express';
import { HttpError } from '../http-error.ts';
import { parseDisponibilidadQuery } from '../schemas/agenda.schema.ts';
import {
  parseTurnoCreateInput, parseTurnoId, parseTurnoListQuery, parseTurnoRescheduleInput,
  parseTurnoStateInput, parseVersionQuery,
} from '../schemas/turno.schema.ts';
import type { TurnoEstado } from '../schemas/turno.schema.ts';
import { calculateAvailability } from '../services/disponibilidad.service.ts';
import { authorizeMock } from './auth.ts';
import type { MockAccount, MockState } from './auth.ts';
import type { MockAgendaState } from './agenda.ts';
import type { createMockCatalogState } from './catalogos.ts';
import { isMockProfessionalEligible } from './profesionales.ts';
import type { MockProfesional } from './profesionales.ts';
import type { CodigoRol } from '../models/Rol.ts';

export type MockTurno = {
  id: string;
  paciente_id: string;
  profesional_id: string;
  inicio: Date;
  fin: Date;
  estado: TurnoEstado;
  version: number;
  cancelado_en: Date | null;
  creado_en: Date;
  actualizado_en: Date;
};

export function ensureNoMockPendingAppointments(
  account: MockAccount, roles: CodigoRol[], profesionales: MockProfesional[], turnos: MockTurno[],
) {
  const professionalId = profesionales.find((item) => item.usuario_id === account.user.id)?.id;
  for (const role of ['paciente', 'profesional'] as const) {
    if (!roles.includes(role)) continue;
    if (turnos.some((turno) => turno.estado === 'reservado' && turno.fin.getTime() > Date.now() &&
      (role === 'paciente'
        ? turno.paciente_id === account.patient?.id
        : turno.profesional_id === professionalId))) {
      throw new HttpError(409, 'CONFLICT', `El ${role} tiene turnos reservados pendientes`);
    }
  }
}

export const demoTurnoId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

export function createMockTurnosState(): MockTurno[] {
  const inicio = new Date('2026-11-30T12:00:00.000Z');
  const fin = new Date('2026-11-30T12:30:00.000Z');
  return [{
    id: demoTurnoId, paciente_id: '44444444-4444-4444-8444-444444444444',
    profesional_id: '99999999-9999-4999-8999-999999999999',
    inicio, fin, estado: 'atendido', version: 2, cancelado_en: null,
    creado_en: inicio, actualizado_en: fin,
  }];
}

export function createMockTurnosRouter(
  state: MockState,
  catalogos: ReturnType<typeof createMockCatalogState>,
  profesionales: MockProfesional[],
  agenda: MockAgendaState,
  turnos: MockTurno[],
) {
  const router = Router();

  function eligible(id: string) {
    const profesional = profesionales.find((item) => item.id === id.toLowerCase());
    if (!profesional || !isMockProfessionalEligible(profesional, state, catalogos)) {
      throw new HttpError(404, 'NOT_FOUND', 'Profesional no encontrado o no disponible');
    }
    if (!moment.tz.zone(profesional.zona_horaria) ||
        !Number.isInteger(profesional.duracion_consulta_min) || profesional.duracion_consulta_min <= 0) {
      throw new HttpError(503, 'SERVICE_UNAVAILABLE', 'La configuración del profesional no es válida');
    }
    return profesional;
  }

  function availability(profesional: MockProfesional, query: ReturnType<typeof parseDisponibilidadQuery>, excludedId?: string) {
    return calculateAvailability(
      agenda.horarios.filter((item) => item.profesional_id === profesional.id && item.activo),
      agenda.bloqueos.filter((item) => item.profesional_id === profesional.id),
      turnos.filter((item) => item.profesional_id === profesional.id && item.estado === 'reservado' && item.id !== excludedId),
      profesional.zona_horaria, profesional.duracion_consulta_min, query,
    );
  }

  function slot(id: string, inicio: string, excludedId?: string) {
    const profesional = eligible(id);
    const date = moment.tz(inicio, profesional.zona_horaria).format('YYYY-MM-DD');
    const query = { desde: date, hasta: date, page: 1, limit: 1440, sortBy: 'inicio' as const, order: 'asc' as const };
    const match = availability(profesional, query, excludedId).data.find((item) => item.inicio === inicio);
    if (!match) throw new HttpError(409, 'CONFLICT', 'La franja seleccionada no está disponible');
    return new Date(match.fin);
  }

  function ownIds(account: MockAccount) {
    const patientId = account.user.roles.includes('paciente') ? account.patient?.id : undefined;
    const professionalId = account.user.roles.includes('profesional')
      ? profesionales.find((item) => item.usuario_id === account.user.id)?.id : undefined;
    if (!patientId && !professionalId) throw new HttpError(403, 'FORBIDDEN', 'No tiene acceso a turnos');
    return { patientId, professionalId };
  }

  function owned(id: string, account: MockAccount) {
    const { patientId, professionalId } = ownIds(account);
    const turno = turnos.find((item) => item.id === id.toLowerCase() &&
      (item.paciente_id === patientId || item.profesional_id === professionalId));
    if (!turno) throw new HttpError(404, 'NOT_FOUND', 'Turno no encontrado');
    return turno;
  }

  function checkVersion(turno: MockTurno, version: number) {
    if (turno.version !== version) throw new HttpError(409, 'CONFLICT', 'El turno fue modificado; vuelva a consultarlo');
    if (turno.estado !== 'reservado') throw new HttpError(409, 'CONFLICT', 'Solo se puede modificar un turno reservado');
  }

  router.get('/profesionales/:id/disponibilidad', (request, response) => {
    const id = parseTurnoId(request.params.id);
    const query = parseDisponibilidadQuery(request.query);
    response.json(availability(eligible(id), query));
  });

  router.get('/turnos', (request, response) => {
    const account = authorizeMock(state, request, ['paciente', 'profesional']);
    const query = parseTurnoListQuery(request.query);
    const { patientId, professionalId } = ownIds(account);
    const filtered = turnos.filter((item) =>
      (item.paciente_id === patientId || item.profesional_id === professionalId) &&
      (!query.desde || item.inicio.getTime() >= Date.parse(query.desde)) &&
      (!query.hasta || item.inicio.getTime() < Date.parse(query.hasta)) &&
      (!query.estado || item.estado === query.estado) &&
      (!query.paciente_id || item.paciente_id === query.paciente_id.toLowerCase()) &&
      (!query.profesional_id || item.profesional_id === query.profesional_id.toLowerCase()));
    const direction = query.order === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      const left = a[query.sortBy];
      const right = b[query.sortBy];
      const compare = left instanceof Date && right instanceof Date
        ? left.getTime() - right.getTime() : String(left).localeCompare(String(right));
      return direction * (compare || a.id.localeCompare(b.id));
    });
    const total = filtered.length;
    response.json({
      data: filtered.slice((query.page - 1) * query.limit, query.page * query.limit),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    });
  });

  router.get('/turnos/:id', (request, response) => {
    const account = authorizeMock(state, request, ['paciente', 'profesional']);
    response.json({ data: owned(parseTurnoId(request.params.id), account) });
  });

  router.post('/turnos', (request, response) => {
    const account = authorizeMock(state, request, ['paciente']);
    const input = parseTurnoCreateInput(request.body);
    if (!account.patient) throw new HttpError(403, 'FORBIDDEN', 'Se requiere una cuenta de paciente activa');
    const fin = slot(input.profesional_id, input.inicio);
    const now = new Date();
    const turno: MockTurno = {
      id: randomUUID(), paciente_id: account.patient.id, profesional_id: input.profesional_id.toLowerCase(),
      inicio: new Date(input.inicio), fin, estado: 'reservado', version: 1, cancelado_en: null,
      creado_en: now, actualizado_en: now,
    };
    turnos.push(turno);
    response.location(`/api/v1/turnos/${turno.id}`).status(201).json({ data: turno });
  });

  router.patch('/turnos/:id', (request, response) => {
    const account = authorizeMock(state, request, ['paciente', 'profesional']);
    const id = parseTurnoId(request.params.id);
    const input = parseTurnoRescheduleInput(request.body);
    const turno = owned(id, account);
    checkVersion(turno, input.version);
    const fin = slot(turno.profesional_id, input.inicio, turno.id);
    Object.assign(turno, { inicio: new Date(input.inicio), fin, version: turno.version + 1, actualizado_en: new Date() });
    response.json({ data: turno });
  });

  function changeState(turno: MockTurno, account: MockAccount, estado: TurnoEstado, version: number) {
    checkVersion(turno, version);
    if (estado === 'atendido' || estado === 'ausente') {
      const { professionalId } = ownIds(account);
      if (professionalId !== turno.profesional_id) {
        throw new HttpError(403, 'FORBIDDEN', 'Solo el profesional puede realizar esta operación');
      }
      if (turno.inicio.getTime() > Date.now()) {
        throw new HttpError(409, 'CONFLICT', 'Solo se puede marcar atendido o ausente una vez iniciado el turno');
      }
    }
    Object.assign(turno, {
      estado, version: turno.version + 1, cancelado_en: estado === 'cancelado' ? new Date() : null, actualizado_en: new Date(),
    });
    return turno;
  }

  router.patch('/turnos/:id/estado', (request, response) => {
    const account = authorizeMock(state, request, ['paciente', 'profesional']);
    const id = parseTurnoId(request.params.id);
    const input = parseTurnoStateInput(request.body);
    response.json({ data: changeState(owned(id, account), account, input.estado, input.version) });
  });

  router.delete('/turnos/:id', (request, response) => {
    const account = authorizeMock(state, request, ['paciente', 'profesional']);
    const id = parseTurnoId(request.params.id);
    const version = parseVersionQuery(request.query.version);
    response.json({ data: changeState(owned(id, account), account, 'cancelado', version) });
  });

  return router;
}
