
import { HttpError } from '../http-error.ts';

const sortFields = ['id', 'dia_semana', 'hora_inicio', 'vigente_desde'] as const;

export type HorarioListQuery = {
  activo?: boolean;
  dia_semana?: number;
  page: number;
  limit: number;
  sortBy: typeof sortFields[number];
  order: 'asc' | 'desc';
};

export type HorarioInput = {
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
  vigente_desde: string;
  vigente_hasta?: string | null;
  activo?: boolean;
};

function invalid(field: string, message: string): never {
  throw new HttpError(
    400,
    'VALIDATION_ERROR',
    'Los datos enviados no son válidos',
    [{ field, message }],
  );
}

function objectValue(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos');
  }
  return value as Record<string, unknown>;
}

function dateIsValid(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value;
}

function parseTime(value: unknown, field: string): string {
  if (typeof value !== 'string' ||
      !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) {
    return invalid(field, 'Debe tener formato HH:mm o HH:mm:ss');
  }
  return value.length === 5 ? `${value}:00` : value;
}

function parseDate(value: unknown, field: string): string {
  if (typeof value !== 'string' || !dateIsValid(value)) {
    return invalid(field, 'Debe ser una fecha válida con formato YYYY-MM-DD');
  }
  return value;
}

function parseBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    return invalid(field, 'Debe ser un valor booleano');
  }
  return value;
}

export function parseHorarioInput(value: unknown, partial = false): HorarioInput {
  const body = objectValue(value);
  const allowed = [
    'dia_semana',
    'hora_inicio',
    'hora_fin',
    'vigente_desde',
    'vigente_hasta',
    'activo',
  ];

  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Los datos enviados no son válidos',
      unknown.map((field) => ({ field, message: 'Campo desconocido' })),
    );
  }

  if (partial && Object.keys(body).length === 0) {
    return invalid('body', 'Debe enviar al menos un campo');
  }

  const result: HorarioInput = {} as HorarioInput;

  if (!partial || body.dia_semana !== undefined) {
    if (!Number.isInteger(body.dia_semana) ||
        Number(body.dia_semana) < 1 ||
        Number(body.dia_semana) > 7) {
      invalid('dia_semana', 'Debe ser un número entre 1 (lunes) y 7 (domingo)');
    }
    result.dia_semana = body.dia_semana as number;
  }

  if (!partial || body.hora_inicio !== undefined) {
    result.hora_inicio = parseTime(body.hora_inicio, 'hora_inicio');
  }

  if (!partial || body.hora_fin !== undefined) {
    result.hora_fin = parseTime(body.hora_fin, 'hora_fin');
  }

  if (!partial || body.vigente_desde !== undefined) {
    result.vigente_desde = parseDate(body.vigente_desde, 'vigente_desde');
  }

  if (body.vigente_hasta !== undefined) {
    result.vigente_hasta = body.vigente_hasta === null
      ? null
      : parseDate(body.vigente_hasta, 'vigente_hasta');
  }

if (body.activo !== undefined) {
  result.activo = parseBoolean(body.activo, 'activo');
} else if (!partial) {
  result.activo = true;
}

  const start = result.hora_inicio;
  const end = result.hora_fin;
  if (start && end && start >= end) {
    invalid('hora_fin', 'Debe ser posterior a hora_inicio');
  }

  const from = result.vigente_desde;
  const until = result.vigente_hasta;
  if (from && until && until < from) {
    invalid('vigente_hasta', 'No puede ser anterior a vigente_desde');
  }

  return result;
}

export function parseHorarioId(value: unknown): string {
  if (typeof value !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    return invalid('horario_id', 'Debe ser un UUID válido');
  }
  return value;
}

export function parseHorarioListQuery(value: unknown): HorarioListQuery {
  const query = objectValue(value);
  const allowed = ['activo', 'dia_semana', 'page', 'limit', 'sortBy', 'order'];
  const unknown = Object.keys(query).filter((key) => !allowed.includes(key));

  if (unknown.length) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Los parámetros de consulta no son válidos',
      unknown.map((field) => ({ field, message: 'Parámetro desconocido' })),
    );
  }

  const result: HorarioListQuery = {
    page: 1,
    limit: 10,
    sortBy: 'dia_semana',
    order: 'asc',
  };

  if (query.activo !== undefined) {
    if (query.activo !== 'true' && query.activo !== 'false') {
      invalid('activo', 'Debe ser true o false');
    }
    result.activo = query.activo === 'true';
  }

  if (query.dia_semana !== undefined) {
    if (typeof query.dia_semana !== 'string' ||
        !/^[1-7]$/.test(query.dia_semana)) {
      invalid('dia_semana', 'Debe ser un número entre 1 y 7');
    }
    result.dia_semana = Number(query.dia_semana);
  }

  if (query.page !== undefined) {
    if (typeof query.page !== 'string' || !/^[1-9]\d*$/.test(query.page)) {
      invalid('page', 'Debe ser un entero positivo');
    }
    result.page = Number(query.page);
  }

  if (query.limit !== undefined) {
    if (typeof query.limit !== 'string' ||
        !/^[1-9]\d*$/.test(query.limit) ||
        Number(query.limit) > 100) {
      invalid('limit', 'Debe ser un entero positivo no mayor a 100');
    }
    result.limit = Number(query.limit);
  }

  if (query.sortBy !== undefined) {
    if (typeof query.sortBy !== 'string' ||
        !sortFields.includes(query.sortBy as typeof sortFields[number])) {
      invalid('sortBy', `Debe ser uno de: ${sortFields.join(', ')}`);
    }
    result.sortBy = query.sortBy as typeof sortFields[number];
  }

  if (query.order !== undefined) {
    if (query.order !== 'asc' && query.order !== 'desc') {
      invalid('order', 'Debe ser asc o desc');
    }
    result.order = query.order;
  }

  return result;
}

const bloqueoSortFields = ['id', 'inicio', 'fin'] as const;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type BloqueoListQuery = {
  desde?: string;
  hasta?: string;
  page: number;
  limit: number;
  sortBy: typeof bloqueoSortFields[number];
  order: 'asc' | 'desc';
};

export type BloqueoInput = {
  inicio: string;
  fin: string;
  motivo?: string | null;
};

function parseInstant(value: unknown, field: string): string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    Number.isNaN(Date.parse(value))
  ) {
    return invalid(field, 'Debe ser un instante ISO 8601 con zona horaria');
  }

  return value;
}

export function parseBloqueoId(value: unknown): string {
  if (typeof value !== 'string' || !uuidPattern.test(value)) {
    return invalid('bloqueo_id', 'Debe ser un UUID válido');
  }
  return value;
}

export function parseBloqueoInput(value: unknown, partial = false): BloqueoInput {
  const body = objectValue(value);
  const allowed = ['inicio', 'fin', 'motivo'];

  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Los datos enviados no son válidos',
      unknown.map((field) => ({ field, message: 'Campo desconocido' })),
    );
  }

  if (partial && Object.keys(body).length === 0) {
    return invalid('body', 'Debe enviar al menos un campo');
  }

  const result: BloqueoInput = {} as BloqueoInput;

  if (!partial || body.inicio !== undefined) {
    result.inicio = parseInstant(body.inicio, 'inicio');
  }

  if (!partial || body.fin !== undefined) {
    result.fin = parseInstant(body.fin, 'fin');
  }

  if (body.motivo !== undefined) {
    if (body.motivo !== null &&
        (typeof body.motivo !== 'string' || body.motivo.length > 255)) {
      return invalid('motivo', 'Debe ser texto de hasta 255 caracteres o null');
    }
    result.motivo = body.motivo as string | null;
  }

  if (result.inicio && result.fin &&
      new Date(result.inicio).getTime() >= new Date(result.fin).getTime()) {
    invalid('fin', 'Debe ser posterior a inicio');
  }

  return result;
}

export function parseBloqueoListQuery(value: unknown): BloqueoListQuery {
  const query = objectValue(value);
  const allowed = ['desde', 'hasta', 'page', 'limit', 'sortBy', 'order'];

  const unknown = Object.keys(query).filter((key) => !allowed.includes(key));
  if (unknown.length) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Los parámetros de consulta no son válidos',
      unknown.map((field) => ({ field, message: 'Parámetro desconocido' })),
    );
  }

  const result: BloqueoListQuery = {
    page: 1,
    limit: 10,
    sortBy: 'inicio',
    order: 'asc',
  };

  if (query.desde !== undefined) {
    result.desde = parseInstant(query.desde, 'desde');
  }

  if (query.hasta !== undefined) {
    result.hasta = parseInstant(query.hasta, 'hasta');
  }

  if (result.desde && result.hasta &&
      new Date(result.desde).getTime() >= new Date(result.hasta).getTime()) {
    invalid('hasta', 'Debe ser posterior a desde');
  }

  if (query.page !== undefined) {
    if (typeof query.page !== 'string' || !/^[1-9]\d*$/.test(query.page)) {
      invalid('page', 'Debe ser un entero positivo');
    }
    result.page = Number(query.page);
  }

  if (query.limit !== undefined) {
    if (typeof query.limit !== 'string' ||
        !/^[1-9]\d*$/.test(query.limit) ||
        Number(query.limit) > 100) {
      invalid('limit', 'Debe ser un entero positivo no mayor a 100');
    }
    result.limit = Number(query.limit);
  }

  if (query.sortBy !== undefined) {
    if (typeof query.sortBy !== 'string' ||
        !bloqueoSortFields.includes(query.sortBy as typeof bloqueoSortFields[number])) {
      invalid('sortBy', `Debe ser uno de: ${bloqueoSortFields.join(', ')}`);
    }
    result.sortBy = query.sortBy as typeof bloqueoSortFields[number];
  }

  if (query.order !== undefined) {
    if (query.order !== 'asc' && query.order !== 'desc') {
      invalid('order', 'Debe ser asc o desc');
    }
    result.order = query.order;
  }

  return result;
}

export type DisponibilidadQuery = {
  desde: string;
  hasta: string;
  page: number;
  limit: number;
  sortBy: 'inicio';
  order: 'asc';
};

export function parseDisponibilidadQuery(
  value: unknown,
): DisponibilidadQuery {
  const query = objectValue(value);
  const allowed = ['desde', 'hasta', 'page', 'limit', 'sortBy', 'order'];
  const unknown = Object.keys(query).filter((key) => !allowed.includes(key));

  if (unknown.length) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Los parámetros de consulta no son válidos',
      unknown.map((field) => ({
        field,
        message: 'Parámetro desconocido',
      })),
    );
  }

  const desde = parseDate(query.desde, 'desde');
  const hasta = parseDate(query.hasta, 'hasta');

  if (desde > hasta) {
    invalid('hasta', 'Debe ser igual o posterior a desde');
  }

  const start = new Date(`${desde}T00:00:00Z`);
  const end = new Date(`${hasta}T00:00:00Z`);
  const days = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;

  if (days > 31) {
    invalid('hasta', 'El período máximo permitido es de 31 días');
  }

  const result: DisponibilidadQuery = {
    desde,
    hasta,
    page: 1,
    limit: 10,
    sortBy: 'inicio',
    order: 'asc',
  };

  if (query.page !== undefined) {
    if (typeof query.page !== 'string' || !/^[1-9]\d*$/.test(query.page)) {
      invalid('page', 'Debe ser un entero positivo');
    }
    result.page = Number(query.page);
  }

  if (query.limit !== undefined) {
    if (
      typeof query.limit !== 'string' ||
      !/^[1-9]\d*$/.test(query.limit) ||
      Number(query.limit) > 100
    ) {
      invalid('limit', 'Debe ser un entero positivo no mayor a 100');
    }
    result.limit = Number(query.limit);
  }

  if (query.sortBy !== undefined && query.sortBy !== 'inicio') {
    invalid('sortBy', 'La disponibilidad solo se ordena por inicio');
  }

  if (query.order !== undefined && query.order !== 'asc') {
    invalid('order', 'La disponibilidad solo admite orden ascendente');
  }

  return result;
}
