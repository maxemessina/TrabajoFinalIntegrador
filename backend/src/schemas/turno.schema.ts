
import { HttpError } from '../http-error.ts';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ISO_INSTANT_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export type TurnoEstado = 'reservado' | 'cancelado' | 'atendido' | 'ausente';

export type TurnoCreateInput = {
  profesional_id: string;
  inicio: string;
};

export type TurnoRescheduleInput = {
  inicio: string;
  version: number;
};

export type TurnoStateInput = {
  estado: TurnoEstado;
  version: number;
};

export type TurnoListQuery = {
  desde?: string;
  hasta?: string;
  estado?: TurnoEstado;
  q?: string;
  paciente_id?: string;
  profesional_id?: string;
  page: number;
  limit: number;
  sortBy: 'id' | 'inicio' | 'estado' | 'creado_en';
  order: 'asc' | 'desc';
};

function validationError(field: string, message: string): never {
  throw new HttpError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
    { field, message },
  ]);
}

function parseObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    validationError('body', 'Debe enviar un objeto válido');
  }
  return value as Record<string, unknown>;
}

function rejectUnknownFields(
  value: Record<string, unknown>,
  allowed: string[],
): void {
  for (const field of Object.keys(value)) {
    if (!allowed.includes(field)) {
      validationError(field, 'El campo no está permitido');
    }
  }
}

export function parseTurnoId(value: unknown): string {
  if (typeof value !== 'string' || !UUID_REGEX.test(value)) {
    validationError('id', 'Debe ser un UUID válido');
  }
  return value;
}

function parseInstant(value: unknown, field: string): string {
  if (
    typeof value !== 'string' ||
    !ISO_INSTANT_REGEX.test(value) ||
    !Number.isFinite(Date.parse(value))
  ) {
    validationError(field, 'Debe ser una fecha y hora ISO 8601 con zona horaria');
  }

  return new Date(value).toISOString();
}

function parseVersion(value: unknown): number {
  const version = typeof value === 'number' ? value : Number(value);

  if (!Number.isInteger(version) || version < 1) {
    validationError('version', 'Debe ser un entero positivo');
  }

  return version;
}

export function parseTurnoCreateInput(value: unknown): TurnoCreateInput {
  const body = parseObject(value);
  rejectUnknownFields(body, ['profesional_id', 'inicio']);

  if (typeof body.profesional_id !== 'string' ||
      !UUID_REGEX.test(body.profesional_id)) {
    validationError('profesional_id', 'Debe ser un UUID válido');
  }

  return {
    profesional_id: body.profesional_id,
    inicio: parseInstant(body.inicio, 'inicio'),
  };
}

export function parseTurnoRescheduleInput(value: unknown): TurnoRescheduleInput {
  const body = parseObject(value);
  rejectUnknownFields(body, ['inicio', 'version']);

  return {
    inicio: parseInstant(body.inicio, 'inicio'),
    version: parseVersion(body.version),
  };
}

export function parseTurnoStateInput(value: unknown): TurnoStateInput {
  const body = parseObject(value);
  rejectUnknownFields(body, ['estado', 'version']);

  const allowedStates: TurnoEstado[] = [
    'cancelado',
    'atendido',
    'ausente',
  ];

  if (
    typeof body.estado !== 'string' ||
    !allowedStates.includes(body.estado as TurnoEstado)
  ) {
    validationError('estado', 'Debe ser cancelado, atendido o ausente');
  }

  return {
    estado: body.estado as TurnoEstado,
    version: parseVersion(body.version),
  };
}

export function parseTurnoListQuery(value: unknown): TurnoListQuery {
  const query = parseObject(value);
  rejectUnknownFields(query, [
    'desde',
    'hasta',
    'estado',
    'q',
    'paciente_id',
    'profesional_id',
    'page',
    'limit',
    'sortBy',
    'order',
  ]);

  const desde = query.desde === undefined
    ? undefined
    : parseInstant(query.desde, 'desde');

  const hasta = query.hasta === undefined
    ? undefined
    : parseInstant(query.hasta, 'hasta');

  if (desde && hasta && Date.parse(desde) >= Date.parse(hasta)) {
    validationError('hasta', 'Debe ser posterior a desde');
  }

  let estado: TurnoEstado | undefined;

  if (query.estado !== undefined) {
    if (
      typeof query.estado !== 'string' ||
      !['reservado', 'cancelado', 'atendido', 'ausente'].includes(query.estado)
    ) {
      validationError('estado', 'El estado no es válido');
    }
    estado = query.estado as TurnoEstado;
  }
    let q: string | undefined;

  if (query.q !== undefined) {
    if (typeof query.q !== 'string' || query.q.length > 100) {
      validationError('q', 'Debe ser un texto de hasta 100 caracteres');
    }

    q = query.q.trim();
  }

  function optionalUuid(field: 'paciente_id' | 'profesional_id') {
    const item = query[field];

    if (item === undefined) return undefined;

    if (typeof item !== 'string' || !UUID_REGEX.test(item)) {
      validationError(field, 'Debe ser un UUID válido');
    }

    return item;
  }

  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 10 : Number(query.limit);

  if (!Number.isInteger(page) || page < 1) {
    validationError('page', 'Debe ser un entero positivo');
  }

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    validationError('limit', 'Debe ser un entero entre 1 y 100');
  }

  const sortBy = query.sortBy ?? 'inicio';
  const order = query.order ?? 'asc';

  if (!['id', 'inicio', 'estado', 'creado_en'].includes(String(sortBy))) {
    validationError('sortBy', 'El criterio de orden no es válido');
  }

  if (order !== 'asc' && order !== 'desc') {
    validationError('order', 'Debe ser asc o desc');
  }

const pacienteId = optionalUuid('paciente_id');
const profesionalId = optionalUuid('profesional_id');

  return {
  ...(desde ? { desde } : {}),
  ...(hasta ? { hasta } : {}),
  ...(estado ? { estado } : {}),
  ...(q ? { q } : {}),
  ...(pacienteId ? { paciente_id: pacienteId } : {}),
  ...(profesionalId ? { profesional_id: profesionalId } : {}),
  page,
  limit,
  sortBy: sortBy as TurnoListQuery['sortBy'],
  order,
};
}

export function parseVersionQuery(value: unknown): number {
  return parseVersion(value);
}
