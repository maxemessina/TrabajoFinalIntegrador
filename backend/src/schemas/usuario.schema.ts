import { HttpError } from '../http-error.ts';
import {
  parseRegistration,
  parseProfileUpdate,
} from './auth.schema.ts';

const roles = [
  'paciente',
  'profesional',
  'administrador',
] as const;

const sortFields = [
  'id',
  'nombre',
  'apellido',
  'email',
  'creado_en',
] as const;

type Rol = typeof roles[number];
type Estado = 'activo' | 'inactivo';
type SortField = typeof sortFields[number];

export type UsuarioListQuery = {
  q?: string;
  estado?: Estado;
  rol?: Rol;
  page: number;
  limit: number;
  sortBy: SortField;
  order: 'asc' | 'desc';
};

function invalid(field: string, message: string): never {
  throw new HttpError(
    400,
    'VALIDATION_ERROR',
    'Los datos enviados no son válidos',
    [{ field, message }],
  );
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

function estadoField(value: unknown): Estado {
  if (value !== 'activo' && value !== 'inactivo') {
    return invalid('estado', 'Debe ser activo o inactivo');
  }

  return value;
}

function rolesField(
  value: unknown,
  creating = false,
): Rol[] {
  if (!Array.isArray(value)) {
    return invalid('roles', 'Debe ser un arreglo');
  }

  if (creating && value.length === 0) {
    return invalid('roles', 'Debe indicar al menos un rol');
  }

  const result: Rol[] = [];

  for (const role of value) {
    if (
      typeof role !== 'string' ||
      !roles.includes(role as Rol)
    ) {
      return invalid('roles', 'Rol inválido');
    }

    if (creating && role === 'profesional') {
      return invalid(
        'roles',
        'El rol profesional requiere un perfil profesional',
      );
    }

    if (result.includes(role as Rol)) {
      return invalid('roles', 'No se permiten roles duplicados');
    }

    result.push(role as Rol);
  }

  return result;
}

// VALIDACION DEL ID

export function parseUsuarioId(value: unknown): string {
  const pattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  if (typeof value !== 'string' || !pattern.test(value)) {
    return invalid('id', 'Debe ser un UUID válido');
  }

  return value;
}

// ALTA DE USUARIOS

export function parseUsuarioCreate(value: unknown) {
  const body = objectBody(value, [
    'nombre',
    'apellido',
    'email',
    'password',
    'telefono',
    'fecha_nacimiento',
    'roles',
  ]);

  const { roles: rawRoles, ...profile } = body;

  const assignedRoles = rolesField(rawRoles, true);

  if (
    Object.hasOwn(profile, 'fecha_nacimiento') &&
    !assignedRoles.includes('paciente')
  ) {
    return invalid(
      'fecha_nacimiento',
      'Solo se admite para usuarios con rol paciente',
    );
  }

  return {
    ...parseRegistration(profile),
    roles: assignedRoles,
  };
}

// MODIFICACION DE USUARIOS

export function parseUsuarioUpdate(value: unknown) {
  const body = objectBody(value, [
    'nombre',
    'apellido',
    'telefono',
    'estado',
  ]);

  if (Object.keys(body).length === 0) {
    return invalid('body', 'Debe proporcionar algún campo');
  }

  const { estado, ...profile } = body;

  const changes =
    Object.keys(profile).length > 0
      ? parseProfileUpdate(profile)
      : {};

  return {
    ...changes,
    ...(estado !== undefined
      ? { estado: estadoField(estado) }
      : {}),
  };
}

// MODIFICACION DE ROLES

export function parseUsuarioRoles(value: unknown) {
  const body = objectBody(value, ['roles']);

  return {
    roles: rolesField(body.roles),
  };
}

// VALIDACION DE PARAMETROS

function queryString(
  query: Record<string, unknown>,
  field: string,
): string | undefined {
  const value = query[field];

  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    return invalid(
      field,
      'Debe especificarse una sola vez como texto',
    );
  }

  return value;
}

function positiveInteger(
  value: string | undefined,
  field: string,
  fallback: number,
  maximum = Number.MAX_SAFE_INTEGER,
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
    number > maximum
  ) {
    return invalid(field, 'Está fuera del rango permitido');
  }

  return number;
}

// BUSQUEDA, FILTROS Y PAGINACION

export function parseUsuarioListQuery(
  value: unknown,
): UsuarioListQuery {
  const query = objectBody(value, [
    'q',
    'estado',
    'rol',
    'page',
    'limit',
    'sortBy',
    'order',
  ]);

  const rawSearch = queryString(query, 'q');
  const search = rawSearch?.trim();

  if (
    rawSearch !== undefined &&
    (!search || search.length > 100)
  ) {
    return invalid(
      'q',
      'Debe tener entre 1 y 100 caracteres',
    );
  }

  const estado = queryString(query, 'estado');
  const rol = queryString(query, 'rol');
  const sortBy = queryString(query, 'sortBy');
  const order = queryString(query, 'order');

  if (
    rol !== undefined &&
    !roles.includes(rol as Rol)
  ) {
    return invalid('rol', 'Rol inválido');
  }

  if (
    sortBy !== undefined &&
    !sortFields.includes(sortBy as SortField)
  ) {
    return invalid(
      'sortBy',
      'Campo de ordenamiento inválido',
    );
  }

  if (
    order !== undefined &&
    order !== 'asc' &&
    order !== 'desc'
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

  if (!Number.isSafeInteger((page - 1) * limit)) {
    return invalid('page', 'Está fuera del rango permitido');
  }

  return {
    ...(search !== undefined ? { q: search } : {}),
    ...(estado !== undefined
      ? { estado: estadoField(estado) }
      : {}),
    ...(rol !== undefined ? { rol: rol as Rol } : {}),
    page,
    limit,
    sortBy: (sortBy as SortField | undefined) ?? 'apellido',
    order: (order as 'asc' | 'desc' | undefined) ?? 'asc',
  };
}