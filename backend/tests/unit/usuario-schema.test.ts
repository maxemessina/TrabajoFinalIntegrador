import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  parseUsuarioId,
  parseUsuarioCreate,
  parseUsuarioUpdate,
  parseUsuarioRoles,
  parseUsuarioListQuery,
} from '../../src/schemas/usuario.schema.ts';

const validUser = {
  nombre: 'Juan',
  apellido: 'Prueba',
  email: 'juan@example.invalid',
  password: 'PruebaSegura2026!',
  roles: ['paciente'],
};

test('valida el identificador UUID del usuario', () => {
  const id = randomUUID();

  assert.equal(parseUsuarioId(id), id);
  assert.throws(() => parseUsuarioId('123'));
  assert.throws(() => parseUsuarioId(null));
});

test('permite crear un usuario paciente', () => {
  const result = parseUsuarioCreate(validUser);

  assert.equal(result.nombre, 'Juan');
  assert.equal(result.apellido, 'Prueba');
  assert.equal(result.email, 'juan@example.invalid');
  assert.deepEqual(result.roles, ['paciente']);
});

test('permite crear un usuario administrador', () => {
  const result = parseUsuarioCreate({
    ...validUser,
    roles: ['administrador'],
  });

  assert.deepEqual(result.roles, ['administrador']);
});

test('rechaza datos invalidos al crear usuarios', () => {
  assert.throws(() =>
    parseUsuarioCreate({
      ...validUser,
      email: 'email-invalido',
    }),
  );

  assert.throws(() =>
    parseUsuarioCreate({
      ...validUser,
      nombre: '',
    }),
  );

  assert.throws(() =>
    parseUsuarioCreate({
      ...validUser,
      campoDesconocido: true,
    }),
  );
});

test('rechaza roles invalidos duplicados o vacios en el alta', () => {
  for (const roles of [
    [],
    ['superadmin'],
    ['paciente', 'paciente'],
  ]) {
    assert.throws(() =>
      parseUsuarioCreate({
        ...validUser,
        roles,
      }),
    );
  }
});

test('no permite crear el rol profesional sin su perfil', () => {
  assert.throws(() =>
    parseUsuarioCreate({
      ...validUser,
      roles: ['profesional'],
    }),
  );
});

test('permite modificar parcialmente un usuario', () => {
  const result = parseUsuarioUpdate({
    nombre: 'Pedro',
    estado: 'inactivo',
  });

  assert.equal(result.nombre, 'Pedro');
  assert.equal(result.estado, 'inactivo');
});

test('rechaza modificaciones invalidas', () => {
  assert.throws(() => parseUsuarioUpdate({}));

  assert.throws(() =>
    parseUsuarioUpdate({ estado: 'eliminado' }),
  );

  assert.throws(() =>
    parseUsuarioUpdate({ password_hash: 'hash' }),
  );
});

test('permite modificar los roles de un usuario', () => {
  assert.deepEqual(
    parseUsuarioRoles({
      roles: ['paciente', 'profesional'],
    }),
    {
      roles: ['paciente', 'profesional'],
    },
  );
});

test('rechaza roles desconocidos o duplicados', () => {
  assert.throws(() =>
    parseUsuarioRoles({ roles: ['invitado'] }),
  );

  assert.throws(() =>
    parseUsuarioRoles({
      roles: ['administrador', 'administrador'],
    }),
  );
});

test('el listado aplica los valores predeterminados', () => {
  assert.deepEqual(parseUsuarioListQuery({}), {
    page: 1,
    limit: 10,
    sortBy: 'apellido',
    order: 'asc',
  });
});

test('permite combinar busqueda filtros y paginacion', () => {
  const result = parseUsuarioListQuery({
    q: '  Juan  ',
    estado: 'activo',
    rol: 'paciente',
    page: '2',
    limit: '5',
    sortBy: 'nombre',
    order: 'desc',
  });

  assert.deepEqual(result, {
    q: 'Juan',
    estado: 'activo',
    rol: 'paciente',
    page: 2,
    limit: 5,
    sortBy: 'nombre',
    order: 'desc',
  });
});

test('rechaza parametros de listado invalidos', () => {
  for (const query of [
    { limit: '101' },
    { page: '0' },
    { page: '1.5' },
    { rol: 'invitado' },
    { estado: 'eliminado' },
    { sortBy: 'password_hash' },
    { order: 'incorrecto' },
    { q: '   ' },
    { campo: 'desconocido' },
  ]) {
    assert.throws(() => parseUsuarioListQuery(query));
  }
});