import { HttpError } from '../http-error.ts';
import { parseProfesionalId } from './profesional.schema.ts';

export type MetricaQuery = {
  desde: Date;
  hasta: Date;
  profesional_id?: string;
};

function invalid(field: string, message: string): never {
  throw new HttpError(
    400,
    'VALIDATION_ERROR',
    'Los datos enviados no son válidos',
    [{ field, message }],
  );
}

function parseInstant(value: unknown, field: string): Date {
  if (typeof value !== 'string') {
    return invalid(field, 'Debe indicar una fecha con zona horaria');
  }

  const pattern =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

  if (!pattern.test(value)) {
    return invalid(field, 'Debe ser un instante ISO 8601 con offset');
  }

  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const hours = Number(value.slice(11, 13));
  const minutes = Number(value.slice(14, 16));
  const seconds = Number(value.slice(17, 19));

  const calendar = new Date(0);
  calendar.setUTCFullYear(year, month - 1, day);

  if (
    calendar.getUTCFullYear() !== year ||
    calendar.getUTCMonth() !== month - 1 ||
    calendar.getUTCDate() !== day ||
    hours > 23 ||
    minutes > 59 ||
    seconds > 59
  ) {
    return invalid(field, 'La fecha no es válida');
  }

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return invalid(field, 'La fecha no es válida');
  }

  return date;
}

export function parseMetricaQuery(
  value: unknown,
): MetricaQuery {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    return invalid('query', 'Parámetros inválidos');
  }

  const query = value as Record<string, unknown>;

  const allowed = [
    'desde',
    'hasta',
    'profesional_id',
  ];

  for (const field of Object.keys(query)) {
    if (!allowed.includes(field)) {
      return invalid(field, 'Campo desconocido');
    }
  }

  const desde = parseInstant(query.desde, 'desde');
  const hasta = parseInstant(query.hasta, 'hasta');

  if (desde.getTime() >= hasta.getTime()) {
    return invalid(
      'hasta',
      'Debe ser posterior a desde',
    );
  }

  return {
    desde,
    hasta,
    ...(query.profesional_id !== undefined
      ? {
        profesional_id: parseProfesionalId(
          query.profesional_id,
        ),
      }
      : {}),
  };
}