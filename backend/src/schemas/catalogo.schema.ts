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

export function parseCatalogoId(value: unknown): string {
  if (typeof value !== 'string' || !uuidPattern.test(value)) {
    return invalid('id', 'Debe ser un UUID válido');
  }

  return value;
}

function catalogoBody(
  value: unknown,
  allowed: readonly string[],
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpError(
      400,
      'VALIDATION_ERROR',
      'Los datos enviados no son válidos',
    );
  }

  const body = value as Record<string, unknown>;

  for (const field of Object.keys(body)) {
    if (!allowed.includes(field)) {
      return invalid(field, 'Campo desconocido');
    }
  }

  return body;
}

function textField(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    return invalid(field, 'Debe ser un texto');
  }

  const text = value.trim();

  if (text.length < 1 || text.length > 100) {
    return invalid(field, 'Debe tener entre 1 y 100 caracteres');
  }

  return text;
}

function activeField(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    return invalid('activa', 'Debe ser un booleano');
  }

  return value;
}

export function parseZonaCreate(value: unknown) {
  const body = catalogoBody(value, ['nombre', 'provincia', 'activa']);

  return {
    nombre: textField(body.nombre, 'nombre'),
    provincia: textField(body.provincia, 'provincia'),
    activa: body.activa === undefined
      ? true
      : activeField(body.activa),
  };
}

export function parseZonaUpdate(value: unknown) {
  const body = catalogoBody(value, ['nombre', 'provincia', 'activa']);

  return {
    ...(body.nombre !== undefined
      ? { nombre: textField(body.nombre, 'nombre') }
      : {}),
    ...(body.provincia !== undefined
      ? { provincia: textField(body.provincia, 'provincia') }
      : {}),
    ...(body.activa !== undefined
      ? { activa: activeField(body.activa) }
      : {}),
  };
}

export function parseEspecialidadCreate(value: unknown) {
  const body = catalogoBody(value, ['nombre', 'activa']);

  return {
    nombre: textField(body.nombre, 'nombre'),
    activa: body.activa === undefined
      ? true
      : activeField(body.activa),
  };
}

export function parseEspecialidadUpdate(value: unknown) {
  const body = catalogoBody(value, ['nombre', 'activa']);

  return {
    ...(body.nombre !== undefined
      ? { nombre: textField(body.nombre, 'nombre') }
      : {}),
    ...(body.activa !== undefined
      ? { activa: activeField(body.activa) }
      : {}),
  };
}

export type CatalogoListQuery = {
  q?: string;
  provincia?: string;
  activa?: boolean;
  page: number;
  limit: number;
  sortBy: 'id' | 'nombre' | 'provincia';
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

export function parseCatalogoListQuery(
  value: unknown,
  entidad: 'zonas' | 'especialidades',
  esAdmin: boolean,
): CatalogoListQuery {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return invalid('query', 'Los parámetros de consulta no son válidos');
  }

  const query = value as Record<string, unknown>;

  const allowed = ['q', 'page', 'limit', 'sortBy', 'order'];

  if (entidad === 'zonas') {
    allowed.push('provincia');
  }

  if (esAdmin) {
    allowed.push('activa');
  }

  for (const field of Object.keys(query)) {
    if (!allowed.includes(field)) {
      return invalid(field, 'Parámetro desconocido');
    }
  }

  const rawSearch = queryString(query, 'q');
  const rawProvincia = queryString(query, 'provincia');
  const rawActive = queryString(query, 'activa');
  const rawSortBy = queryString(query, 'sortBy');
  const rawOrder = queryString(query, 'order');

  const search = rawSearch === undefined
    ? undefined
    : textField(rawSearch, 'q');

  const provincia = rawProvincia === undefined
    ? undefined
    : textField(rawProvincia, 'provincia');

  if (
    rawActive !== undefined &&
    rawActive !== 'true' &&
    rawActive !== 'false'
  ) {
    return invalid('activa', 'Debe ser true o false');
  }

  const sortFields = entidad === 'zonas'
    ? ['id', 'nombre', 'provincia']
    : ['id', 'nombre'];

  if (rawSortBy !== undefined && !sortFields.includes(rawSortBy)) {
    return invalid('sortBy', `Debe ser uno de: ${sortFields.join(', ')}`);
  }

  if (rawOrder !== undefined && rawOrder !== 'asc' && rawOrder !== 'desc') {
    return invalid('order', 'Debe ser asc o desc');
  }

  const page = positiveInteger(queryString(query, 'page'), 'page', 1);
  const limit = positiveInteger(queryString(query, 'limit'), 'limit', 10, 100);

  if ((page - 1) * limit > Number.MAX_SAFE_INTEGER) {
    return invalid('page', 'Está fuera del rango permitido');
  }

  return {
    ...(search !== undefined ? { q: search } : {}),
    ...(provincia !== undefined ? { provincia } : {}),
    ...(rawActive !== undefined ? { activa: rawActive === 'true' } : {}),
    page,
    limit,
    sortBy: (rawSortBy ?? 'nombre') as CatalogoListQuery['sortBy'],
    order: rawOrder ?? 'asc',
  };
}