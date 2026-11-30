import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { HttpError } from '../http-error.ts';
import type { CodigoRol } from '../models/Rol.ts';
import {
  parsePacienteCreate, parsePacienteId, parsePacienteListQuery, parsePacienteUpdate,
} from '../schemas/paciente.schema.ts';
import type { PacienteResource } from '../services/paciente.service.ts';
import type { MockAccount, MockState } from './auth.ts';
import { authorizeMock } from './auth.ts';
import type { MockProfesional } from './profesionales.ts';
import type { MockTurno } from './turnos.ts';

function resource(account: MockAccount): PacienteResource {
  const patient = account.patient;
  if (!patient) throw new Error('La cuenta no tiene perfil de paciente');
  return {
    ...patient,
    nombre: account.user.nombre,
    apellido: account.user.apellido,
    activo: account.user.estado === 'activo' && account.user.roles.includes('paciente'),
  };
}

export function createMockPacientesRouter(state: MockState, profesionales: MockProfesional[], turnos: MockTurno[]) {
  const router = Router();
  const readers: CodigoRol[] = ['paciente', 'profesional', 'administrador'];
  const canRead = (actor: MockAccount, target: MockAccount) =>
    actor.user.roles.includes('administrador') ||
    (actor.user.roles.includes('paciente') && actor === target) ||
    (actor.user.roles.includes('profesional') && profesionales.some((profesional) =>
      profesional.usuario_id === actor.user.id && turnos.some((turno) =>
        turno.profesional_id === profesional.id && turno.paciente_id === target.patient?.id &&
        ['reservado', 'atendido', 'ausente'].includes(turno.estado))));

  router.get('/pacientes', (request, response) => {
    const actor = authorizeMock(state, request, readers);
    const query = parsePacienteListQuery(request.query);
    const search = query.q?.toLocaleLowerCase();
    const patients = state.accounts
      .filter((account) => account.patient && canRead(actor, account))
      .map(resource)
      .filter((patient) =>
        (query.activo === undefined || patient.activo === query.activo) &&
        (!search || patient.nombre.toLocaleLowerCase().includes(search) || patient.apellido.toLocaleLowerCase().includes(search)));
    const direction = query.order === 'asc' ? 1 : -1;
    patients.sort((a, b) => {
      const left = a[query.sortBy];
      const right = b[query.sortBy];
      if (left === null) return right === null ? direction * a.id.localeCompare(b.id) : 1;
      if (right === null) return -1;
      const compare = left instanceof Date && right instanceof Date
        ? left.getTime() - right.getTime()
        : String(left).localeCompare(String(right));
      return direction * (compare || a.id.localeCompare(b.id));
    });
    const total = patients.length;
    response.json({
      data: patients.slice((query.page - 1) * query.limit, query.page * query.limit),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    });
  });

  router.get('/pacientes/:id', (request, response) => {
    const actor = authorizeMock(state, request, readers);
    const id = parsePacienteId(request.params.id);
    const target = state.accounts.find((account) => account.patient?.id === id && canRead(actor, account));
    if (!target) throw new HttpError(404, 'NOT_FOUND', 'Paciente no encontrado');
    response.json({ data: resource(target) });
  });

  router.post('/pacientes', (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const input = parsePacienteCreate(request.body);
    const target = state.accounts.find((account) => account.user.id === input.usuario_id);
    if (!target) throw new HttpError(404, 'NOT_FOUND', 'Usuario no encontrado');
    if (target.user.estado !== 'activo') throw new HttpError(409, 'CONFLICT', 'El usuario debe estar activo');
    if (target.user.roles.includes('paciente')) throw new HttpError(409, 'CONFLICT', 'El usuario ya tiene el rol paciente');
    const created = !target.patient;
    if (!target.patient) {
      const now = new Date();
      target.patient = {
        id: randomUUID(), usuario_id: target.user.id, fecha_nacimiento: input.fecha_nacimiento ?? null,
        creado_en: now, actualizado_en: now,
      };
    } else if (input.fecha_nacimiento !== undefined) {
      target.patient.fecha_nacimiento = input.fecha_nacimiento;
      target.patient.actualizado_en = new Date();
    }
    target.user = { ...target.user, roles: [...target.user.roles, 'paciente'] };
    if (created) response.location(`/api/v1/pacientes/${target.patient.id}`);
    response.status(created ? 201 : 200).json({ data: resource(target) });
  });

  router.patch('/pacientes/:id', (request, response) => {
    const actor = authorizeMock(state, request, ['paciente', 'administrador']);
    const id = parsePacienteId(request.params.id);
    const input = parsePacienteUpdate(request.body);
    const target = state.accounts.find((account) =>
      account.patient?.id === id && (actor.user.roles.includes('administrador') || actor === account));
    if (!target?.patient) throw new HttpError(404, 'NOT_FOUND', 'Paciente no encontrado');
    target.patient.fecha_nacimiento = input.fecha_nacimiento;
    target.patient.actualizado_en = new Date();
    response.json({ data: resource(target) });
  });

  router.delete('/pacientes/:id', (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const id = parsePacienteId(request.params.id);
    const target = state.accounts.find((account) => account.patient?.id === id);
    if (!target) throw new HttpError(404, 'NOT_FOUND', 'Paciente no encontrado');
    if (target.user.roles.includes('paciente')) {
      if (turnos.some((turno) => turno.paciente_id === target.patient?.id &&
        turno.estado === 'reservado' && turno.fin.getTime() > Date.now())) {
        throw new HttpError(409, 'CONFLICT', 'El paciente tiene turnos reservados pendientes');
      }
      const roles = target.user.roles.filter((role) => role !== 'paciente');
      target.user = {
        ...target.user, roles,
        ...(roles.length === 0 ? { estado: 'inactivo', actualizado_en: new Date() } : {}),
      };
    }
    response.status(204).end();
  });

  return router;
}
