import { Router } from 'express';
import { HttpError } from '../http-error.ts';
import {
  parseUsuarioCreate, parseUsuarioId, parseUsuarioListQuery, parseUsuarioRoles, parseUsuarioUpdate,
} from '../schemas/usuario.schema.ts';
import { authorizeMock, createMockAccount, createMockPatient } from './auth.ts';
import type { MockAccount, MockState } from './auth.ts';
import type { MockProfesional } from './profesionales.ts';
import { ensureNoMockPendingAppointments } from './turnos.ts';
import type { MockTurno } from './turnos.ts';

export function createMockUsuariosRouter(state: MockState, profesionales: MockProfesional[], turnos: MockTurno[]) {
  const router = Router();

  function getAccount(id: string) {
    const account = state.accounts.find((item) => item.user.id === id.toLowerCase());
    if (!account) throw new HttpError(404, 'NOT_FOUND', 'Usuario no encontrado');
    return account;
  }

  function ensureOtherAdmin(account: MockAccount) {
    if (account.user.estado === 'activo' && account.user.roles.includes('administrador') &&
      !state.accounts.some((other) => other !== account && other.user.estado === 'activo' &&
        other.user.roles.includes('administrador'))) {
      throw new HttpError(409, 'CONFLICT', 'No se puede quitar o desactivar al último administrador activo');
    }
  }

  function deactivate(account: MockAccount) {
    if (account.user.estado === 'inactivo') return;
    ensureOtherAdmin(account);
    ensureNoMockPendingAppointments(account, account.user.roles, profesionales, turnos);
    account.user = { ...account.user, estado: 'inactivo', actualizado_en: new Date() };
  }

  router.get('/usuarios', (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const query = parseUsuarioListQuery(request.query);
    const search = query.q?.toLowerCase();
    const users = state.accounts.map((account) => account.user).filter((user) =>
      (!query.estado || user.estado === query.estado) &&
      (!query.rol || user.roles.includes(query.rol)) &&
      (!search || [user.nombre, user.apellido, user.email].some((text) => text.toLowerCase().includes(search))));
    const direction = query.order === 'asc' ? 1 : -1;
    users.sort((a, b) => {
      const left = a[query.sortBy];
      const right = b[query.sortBy];
      const compare = left instanceof Date && right instanceof Date
        ? left.getTime() - right.getTime() : String(left).localeCompare(String(right));
      return direction * (compare || a.id.localeCompare(b.id));
    });
    const total = users.length;
    response.json({
      data: users.slice((query.page - 1) * query.limit, query.page * query.limit),
      meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    });
  });

  router.get('/usuarios/:id', (request, response) => {
    authorizeMock(state, request, ['administrador']);
    response.json({ data: getAccount(parseUsuarioId(request.params.id)).user });
  });

  router.post('/usuarios', (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const input = parseUsuarioCreate(request.body);
    const account = createMockAccount(state, input, input.roles);
    response.location(`/api/v1/usuarios/${account.user.id}`).status(201).json({ data: account.user });
  });

  router.patch('/usuarios/:id', (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const id = parseUsuarioId(request.params.id);
    const input = parseUsuarioUpdate(request.body);
    const account = getAccount(id);
    if (input.estado === 'inactivo') deactivate(account);
    account.user = { ...account.user, ...input, actualizado_en: new Date() };
    response.json({ data: account.user });
  });

  router.put('/usuarios/:id/roles', (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const id = parseUsuarioId(request.params.id);
    const input = parseUsuarioRoles(request.body);
    const account = getAccount(id);
    if (input.roles.length === 0 && account.user.estado === 'activo') {
      throw new HttpError(409, 'CONFLICT', 'Un usuario activo debe conservar al menos un rol');
    }
    const removed = account.user.roles.filter((role) => !input.roles.includes(role));
    if (removed.includes('administrador')) ensureOtherAdmin(account);
    ensureNoMockPendingAppointments(account, removed, profesionales, turnos);
    if (input.roles.includes('profesional') && !profesionales.some((item) => item.usuario_id === account.user.id)) {
      throw new HttpError(409, 'CONFLICT', 'El rol profesional requiere un perfil profesional');
    }
    if (input.roles.includes('paciente') && !account.patient) {
      account.patient = createMockPatient(account.user.id);
    }
    account.user = { ...account.user, roles: [...input.roles].sort() };
    response.json({ data: account.user });
  });

  router.delete('/usuarios/:id', (request, response) => {
    authorizeMock(state, request, ['administrador']);
    const account = getAccount(parseUsuarioId(request.params.id));
    deactivate(account);
    response.status(204).end();
  });

  return router;
}
