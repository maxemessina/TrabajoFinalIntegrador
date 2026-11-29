import { HttpError } from '../http-error.ts';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function invalid(field: string, message: string): never {
  throw new HttpError(
    400,
    'VALIDATION_ERROR',
    'Los datos enviados no son válidos',
    [{ field, message }],
  );
}

function uuidField(value: unknown, field: string): string {
  if (typeof value !== 'string' || !uuidPattern.test(value)) {
    return invalid(field, 'Debe ser un UUID válido');
  }

  return value;
}

export function parseProfesionalId(value: unknown): string {
  return uuidField(value, 'id');
}

export function parseTrabajoId(value: unknown): string {
  return uuidField(value, 'trabajo_id');
}

function objectBody(
  value: unknown,
  allowed: readonly string[],
): Record<string, unknown> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value)
  ) {
    return invalid('body', 'Debe ser un objeto válido');
  }

  const body = value as Record<string, unknown>;

  for (const field of Object.keys(body)) {
    if (!allowed.includes(field)) {
      return invalid(field, 'Campo desconocido');
    }
  }

  return body;
}

function textField(
  value: unknown,
  field: string,
  maximum?: number,
): string {
  if (typeof value !== 'string') {
    return invalid(field, 'Debe ser un texto');
  }

  const text = value.trim();

  if (!text) {
    return invalid(field, 'No puede estar vacío');
  }

  if (maximum !== undefined && text.length > maximum) {
    return invalid(field, `No puede superar ${maximum} caracteres`);
  }

  return text;
}

function nullableText(
  value: unknown,
  field: string,
  maximum?: number,
): string | null {
  if (value === null) {
    return null;
  }

  return textField(value, field, maximum);
}

function booleanField(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    return invalid(field, 'Debe ser un booleano');
  }

  return value;
}

function durationField(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value <= 0 ||
    value > 2147483647
  ) {
    return invalid(
      'duracion_consulta_min',
      'Debe ser un entero positivo válido',
    );
  }

  return value;
}

function timezoneField(value: unknown): string {
  const timezone = textField(value, 'zona_horaria', 64);

  try {
    new Intl.DateTimeFormat('es-AR', {
      timeZone: timezone,
    });
  } catch {
    return invalid(
      'zona_horaria',
      'Debe ser una zona horaria IANA válida',
    );
  }

  if (/^[+-]/.test(timezone)) {
    return invalid(
      'zona_horaria',
      'Debe ser una zona horaria IANA válida',
    );
  }

  return timezone;
}

function especialidadesField(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return invalid(
      'especialidad_ids',
      'Debe ser un arreglo de UUID',
    );
  }

  const ids = value.map((id) =>
    uuidField(id, 'especialidad_ids').toLowerCase(),
  );

  if (new Set(ids).size !== ids.length) {
    return invalid(
      'especialidad_ids',
      'No puede contener especialidades duplicadas',
    );
  }

  return ids;
}

const editableFields = [
  'zona_id',
  'matricula',
  'descripcion',
  'direccion_atencion',
  'foto_url',
  'contacto_publico',
  'zona_horaria',
  'duracion_consulta_min',
  'especialidad_ids',
  'visible',
] as const;

export function parseProfesionalCreate(value: unknown) {
  const body = objectBody(value, [
    'usuario_id',
    ...editableFields,
  ]);

  return {
    usuario_id: uuidField(body.usuario_id, 'usuario_id'),
    zona_id: uuidField(body.zona_id, 'zona_id'),
    matricula: textField(body.matricula, 'matricula', 100),
    direccion_atencion: textField(
      body.direccion_atencion,
      'direccion_atencion',
      255,
    ),
    descripcion: body.descripcion === undefined
      ? null
      : nullableText(body.descripcion, 'descripcion'),
    foto_url: body.foto_url === undefined
      ? null
      : nullableText(body.foto_url, 'foto_url'),
    contacto_publico: body.contacto_publico === undefined
      ? null
      : nullableText(body.contacto_publico, 'contacto_publico', 255),
    zona_horaria: body.zona_horaria === undefined
      ? 'America/Argentina/Buenos_Aires'
      : timezoneField(body.zona_horaria),
    duracion_consulta_min: durationField(
      body.duracion_consulta_min,
    ),
    especialidad_ids: especialidadesField(
      body.especialidad_ids,
    ),
    visible: body.visible === undefined
      ? false
      : booleanField(body.visible, 'visible'),
  };
}

export function parseProfesionalUpdate(value: unknown) {
  const body = objectBody(value, editableFields);

  return {
    ...(body.zona_id !== undefined
      ? { zona_id: uuidField(body.zona_id, 'zona_id') }
      : {}),
    ...(body.matricula !== undefined
      ? { matricula: textField(body.matricula, 'matricula', 100) }
      : {}),
    ...(body.descripcion !== undefined
      ? { descripcion: nullableText(body.descripcion, 'descripcion') }
      : {}),
    ...(body.direccion_atencion !== undefined
      ? {
        direccion_atencion: textField(
          body.direccion_atencion,
          'direccion_atencion',
          255,
        ),
      }
      : {}),
    ...(body.foto_url !== undefined
      ? { foto_url: nullableText(body.foto_url, 'foto_url') }
      : {}),
    ...(body.contacto_publico !== undefined
      ? {
        contacto_publico: nullableText(
          body.contacto_publico,
          'contacto_publico',
          255,
        ),
      }
      : {}),
    ...(body.zona_horaria !== undefined
      ? { zona_horaria: timezoneField(body.zona_horaria) }
      : {}),
    ...(body.duracion_consulta_min !== undefined
      ? {
        duracion_consulta_min: durationField(
          body.duracion_consulta_min,
        ),
      }
      : {}),
    ...(body.especialidad_ids !== undefined
      ? {
        especialidad_ids: especialidadesField(
          body.especialidad_ids,
        ),
      }
      : {}),
    ...(body.visible !== undefined
      ? { visible: booleanField(body.visible, 'visible') }
      : {}),
  };
}

const trabajoFields = [
  'titulo',
  'descripcion',
  'imagen_url',
  'visible',
] as const;

export function parseTrabajoCreate(value: unknown) {
  const body = objectBody(value, trabajoFields);

  return {
    titulo: textField(body.titulo, 'titulo', 150),
    descripcion: body.descripcion === undefined
      ? null
      : nullableText(body.descripcion, 'descripcion'),
    imagen_url: body.imagen_url === undefined
      ? null
      : nullableText(body.imagen_url, 'imagen_url'),
    visible: body.visible === undefined
      ? false
      : booleanField(body.visible, 'visible'),
  };
}

export function parseTrabajoUpdate(value: unknown) {
  const body = objectBody(value, trabajoFields);

  return {
    ...(body.titulo !== undefined
      ? { titulo: textField(body.titulo, 'titulo', 150) }
      : {}),
    ...(body.descripcion !== undefined
      ? { descripcion: nullableText(body.descripcion, 'descripcion') }
      : {}),
    ...(body.imagen_url !== undefined
      ? { imagen_url: nullableText(body.imagen_url, 'imagen_url') }
      : {}),
    ...(body.visible !== undefined
      ? { visible: booleanField(body.visible, 'visible') }
      : {}),
  };
}

export type ProfesionalListQuery = {
  q?: string;
  zona_id?: string;
  especialidad_id?: string;
  visible?: boolean;
  page: number;
  limit: number;
  sortBy: 'id' | 'nombre' | 'apellido' | 'matricula';
  order: 'asc' | 'desc';
};

function queryString(
  query: Record<string, unknown>,
  field: string,
): string | undefined {
  const value = query[field];

  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    return invalid(field, 'Debe especificarse una sola vez como texto');
  }

  return value;
}

function positiveInteger(
  value: string | undefined,
  field: string,
  fallback: number,
  maximum?: number,
): number {
  if (value === undefined) {
    return fallback;
  }

  if (!/^[1-9]\d*$/.test(value)) {
    return invalid(field, 'Debe ser un entero positivo');
  }

  const number = Number(value);

  if (
    !Number.isSafeInteger(number) ||
    (maximum !== undefined && number > maximum)
  ) {
    return invalid(field, 'Está fuera del rango permitido');
  }

  return number;
}

export function parseProfesionalListQuery(
  value: unknown,
  esAdmin: boolean,
): ProfesionalListQuery {
  const allowed = [
    'q',
    'zona_id',
    'especialidad_id',
    'page',
    'limit',
    'sortBy',
    'order',
  ];

  if (esAdmin) {
    allowed.push('visible');
  }

  const query = objectBody(value, allowed);

  const rawSearch = queryString(query, 'q');
  const rawZona = queryString(query, 'zona_id');
  const rawEspecialidad = queryString(query, 'especialidad_id');
  const rawVisible = queryString(query, 'visible');
  const rawSortBy = queryString(query, 'sortBy');
  const rawOrder = queryString(query, 'order');

  if (
    rawVisible !== undefined &&
    rawVisible !== 'true' &&
    rawVisible !== 'false'
  ) {
    return invalid('visible', 'Debe ser true o false');
  }

  const sortFields = [
    'id',
    'nombre',
    'apellido',
    'matricula',
  ];

  if (
    rawSortBy !== undefined &&
    !sortFields.includes(rawSortBy)
  ) {
    return invalid('sortBy', 'Campo de ordenamiento inválido');
  }

  if (
    rawOrder !== undefined &&
    rawOrder !== 'asc' &&
    rawOrder !== 'desc'
  ) {
    return invalid('order', 'Debe ser asc o desc');
  }

  const page = positiveInteger(
    queryString(query, 'page'),
    'page',
    1,
  );

  const limit = positiveInteger(
    queryString(query, 'limit'),
    'limit',
    10,
    100,
  );

  if ((page - 1) * limit > Number.MAX_SAFE_INTEGER) {
    return invalid('page', 'Está fuera del rango permitido');
  }

  return {
    ...(rawSearch !== undefined
      ? { q: textField(rawSearch, 'q', 100) }
      : {}),
    ...(rawZona !== undefined
      ? { zona_id: uuidField(rawZona, 'zona_id') }
      : {}),
    ...(rawEspecialidad !== undefined
      ? {
        especialidad_id: uuidField(
          rawEspecialidad,
          'especialidad_id',
        ),
      }
      : {}),
    ...(rawVisible !== undefined
      ? { visible: rawVisible === 'true' }
      : {}),
    page,
    limit,
    sortBy: (rawSortBy ?? 'apellido') as ProfesionalListQuery['sortBy'],
    order: rawOrder ?? 'asc',
  };
}