import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { HttpError } from '../http-error.ts';
import {
  parseCatalogoId, parseCatalogoListQuery, parseEspecialidadCreate, parseEspecialidadUpdate,
  parseZonaCreate, parseZonaUpdate,
} from '../schemas/catalogo.schema.ts';
import { authorizeMock } from './auth.ts';
import type { MockState } from './auth.ts';

type CatalogoKind = 'zonas' | 'especialidades';
export type MockCatalogo = {
  id: string;
  nombre: string;
  provincia?: string;
  activa: boolean;
  creado_en: Date;
  actualizado_en: Date;
};

export function createMockCatalogState(): Record<CatalogoKind, MockCatalogo[]> {
  const now = new Date();
  return {
    zonas: [
      { id: '55555555-5555-4555-8555-555555555555', nombre: 'La Plata', provincia: 'Buenos Aires', activa: true, creado_en: now, actualizado_en: now },
      { id: '66666666-6666-4666-8666-666666666666', nombre: 'Mar del Plata', provincia: 'Buenos Aires', activa: true, creado_en: now, actualizado_en: now },
    ],
    especialidades: [
      { id: '77777777-7777-4777-8777-777777777777', nombre: 'Clínica médica', activa: true, creado_en: now, actualizado_en: now },
      { id: '88888888-8888-4888-8888-888888888888', nombre: 'Pediatría', activa: true, creado_en: now, actualizado_en: now },
    ],
  };
}

export function createMockCatalogosRouter(state: MockState, catalogos: ReturnType<typeof createMockCatalogState>) {
  const router = Router();

  for (const kind of ['zonas', 'especialidades'] as const) {
    const entries = catalogos[kind];
    const label = kind === 'zonas' ? 'Zona' : 'Especialidad';

    function find(id: string, admin: boolean) {
      return entries.find((entry) => entry.id === id.toLowerCase() && (admin || entry.activa));
    }

    function checkUnique(candidate: MockCatalogo) {
      const duplicate = entries.some((entry) => entry.id !== candidate.id &&
        entry.nombre.toLowerCase() === candidate.nombre.toLowerCase() &&
        (kind !== 'zonas' || entry.provincia?.toLowerCase() === candidate.provincia?.toLowerCase()));
      if (duplicate) throw new HttpError(409, 'CONFLICT', 'Ya existe un catálogo con esos datos');
    }

    for (const admin of [false, true]) {
      const path = admin ? `/admin/${kind}` : `/${kind}`;
      router.get(path, (request, response) => {
        if (admin) authorizeMock(state, request, ['administrador']);
        const query = parseCatalogoListQuery(request.query, kind, admin);
        const search = query.q?.toLowerCase();
        const filtered = entries.filter((entry) =>
          (admin ? query.activa === undefined || entry.activa === query.activa : entry.activa) &&
          (!search || entry.nombre.toLowerCase().includes(search)) &&
          (query.provincia === undefined || entry.provincia === query.provincia));
        const direction = query.order === 'asc' ? 1 : -1;
        filtered.sort((a, b) => direction * (
          (a[query.sortBy] ?? '').localeCompare(b[query.sortBy] ?? '') || a.id.localeCompare(b.id)
        ));
        const total = filtered.length;
        response.json({
          data: filtered.slice((query.page - 1) * query.limit, query.page * query.limit),
          meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
        });
      });

      router.get(`${path}/:id`, (request, response) => {
        if (admin) authorizeMock(state, request, ['administrador']);
        const entry = find(parseCatalogoId(request.params.id), admin);
        if (!entry) throw new HttpError(404, 'NOT_FOUND', `${label} no encontrada`);
        response.json({ data: entry });
      });
    }

    router.post(`/admin/${kind}`, (request, response) => {
      authorizeMock(state, request, ['administrador']);
      const input = kind === 'zonas' ? parseZonaCreate(request.body) : parseEspecialidadCreate(request.body);
      const now = new Date();
      const entry: MockCatalogo = { id: randomUUID(), ...input, creado_en: now, actualizado_en: now };
      checkUnique(entry);
      entries.push(entry);
      response.location(`/api/v1/admin/${kind}/${entry.id}`).status(201).json({ data: entry });
    });

    router.patch(`/admin/${kind}/:id`, (request, response) => {
      authorizeMock(state, request, ['administrador']);
      const id = parseCatalogoId(request.params.id);
      const input = kind === 'zonas' ? parseZonaUpdate(request.body) : parseEspecialidadUpdate(request.body);
      const entry = find(id, true);
      if (!entry) throw new HttpError(404, 'NOT_FOUND', `${label} no encontrada`);
      const updated = { ...entry, ...input };
      checkUnique(updated);
      Object.assign(entry, input, { actualizado_en: new Date() });
      response.json({ data: entry });
    });

    router.delete(`/admin/${kind}/:id`, (request, response) => {
      authorizeMock(state, request, ['administrador']);
      const entry = find(parseCatalogoId(request.params.id), true);
      if (!entry) throw new HttpError(404, 'NOT_FOUND', `${label} no encontrada`);
      if (entry.activa) Object.assign(entry, { activa: false, actualizado_en: new Date() });
      response.status(204).end();
    });
  }

  return router;
}
