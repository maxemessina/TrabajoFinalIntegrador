import { HttpError } from '../http-error.ts';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function invalid(field: string, message: string): never {
  throw new HttpError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
    { field, message },
  ]);
}

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return invalid('body', 'Debe enviar un objeto válido');
  }
  return value as Record<string, unknown>;
}

function checkUnknown(value: Record<string, unknown>, allowed: string[]) {
  const unknown = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unknown.length) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos',
      unknown.map((field) => ({ field, message: 'Campo desconocido' })));
  }
}

export function parseFichaId(value: unknown): string {
  if (typeof value !== 'string' || !uuidPattern.test(value)) {
    return invalid('id', 'Debe ser un UUID válido');
  }
  return value;
}

export function parseFichaCreate(value: unknown): { paciente_id: string } {
  const body = object(value);
  checkUnknown(body, ['paciente_id']);
  if (typeof body.paciente_id !== 'string' || !uuidPattern.test(body.paciente_id)) {
    return invalid('paciente_id', 'Debe ser un UUID válido');
  }
  return { paciente_id: body.paciente_id };
}

export type FichaListQuery = {
  paciente_id?: string;
  page: number;
  limit: number;
  sortBy: 'id' | 'creado_en';
  order: 'asc' | 'desc';
};

export type NotaListQuery = {
  desde?: Date;
  hasta?: Date;
  page: number;
  limit: number;
  sortBy: 'id' | 'creado_en';
  order: 'asc' | 'desc';
};

function queryObject(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return invalid('query', 'Los parámetros no son válidos');
  }
  return value as Record<string, unknown>;
}

function queryString(query: Record<string, unknown>, field: string): string | undefined {
  const value = query[field];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return invalid(field, 'Debe especificarse una sola vez como texto');
  return value;
}

function pagination(query: Record<string, unknown>) {
  const parse = (field: string, fallback: number, maximum?: number) => {
    const raw = queryString(query, field);
    if (raw === undefined) return fallback;
    if (!/^[1-9]\d*$/.test(raw)) return invalid(field, 'Debe ser un entero positivo');
    const number = Number(raw);
    if (!Number.isSafeInteger(number) || (maximum !== undefined && number > maximum)) {
      return invalid(field, 'Está fuera del rango permitido');
    }
    return number;
  };
  const page = parse('page', 1);
  const limit = parse('limit', 10, 100);
  if ((page - 1) * limit > Number.MAX_SAFE_INTEGER) return invalid('page', 'Está fuera del rango permitido');
  return { page, limit };
}

function sorting(query: Record<string, unknown>): {
  sortBy: 'id' | 'creado_en';
  order: 'asc' | 'desc';
} {
  const rawSortBy = queryString(query, 'sortBy') ?? 'creado_en';
  const rawOrder = queryString(query, 'order') ?? 'desc';

  if (rawSortBy !== 'id' && rawSortBy !== 'creado_en') {
    return invalid('sortBy', 'Debe ser id o creado_en');
  }

  if (rawOrder !== 'asc' && rawOrder !== 'desc') {
    return invalid('order', 'Debe ser asc o desc');
  }

  return { sortBy: rawSortBy, order: rawOrder };
}

export function parseFichaListQuery(value: unknown): FichaListQuery {
  const query = queryObject(value);
  checkUnknown(query, ['paciente_id', 'page', 'limit', 'sortBy', 'order']);
  const pacienteId = queryString(query, 'paciente_id');
  if (pacienteId !== undefined && !uuidPattern.test(pacienteId)) {
    return invalid('paciente_id', 'Debe ser un UUID válido');
  }
  return {
    ...(pacienteId ? { paciente_id: pacienteId } : {}),
    ...pagination(query),
    ...sorting(query),
  };
}

export function parseNotaListQuery(value: unknown): NotaListQuery {
  const query = queryObject(value);
  checkUnknown(query, ['desde', 'hasta', 'page', 'limit', 'sortBy', 'order']);
  const desdeRaw = queryString(query, 'desde');
  const hastaRaw = queryString(query, 'hasta');
  const desde = desdeRaw ? new Date(desdeRaw) : undefined;
  const hasta = hastaRaw ? new Date(hastaRaw) : undefined;
  if (desdeRaw && Number.isNaN(desde!.getTime())) return invalid('desde', 'Debe ser una fecha válida');
  if (hastaRaw && Number.isNaN(hasta!.getTime())) return invalid('hasta', 'Debe ser una fecha válida');
  if (desde && hasta && desde > hasta) return invalid('hasta', 'Debe ser posterior o igual a desde');
  return {
    ...(desde ? { desde } : {}),
    ...(hasta ? { hasta } : {}),
    ...pagination(query),
    ...sorting(query),
  };
}

export function parseNotaCreate(value: unknown): { contenido: string; turno_id?: string } {
  const body = object(value);
  checkUnknown(body, ['contenido', 'turno_id']);
  if (typeof body.contenido !== 'string' || !body.contenido.trim() || body.contenido.trim().length > 10000) {
    return invalid('contenido', 'Debe contener entre 1 y 10000 caracteres');
  }
  if (body.turno_id !== undefined && (typeof body.turno_id !== 'string' || !uuidPattern.test(body.turno_id))) {
    return invalid('turno_id', 'Debe ser un UUID válido');
  }
  return {
    contenido: body.contenido.trim(),
    ...(typeof body.turno_id === 'string' ? { turno_id: body.turno_id } : {}),
  };
}