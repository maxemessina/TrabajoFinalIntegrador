import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../../src/http-error.ts';

import {
  parseCatalogoId,
  parseZonaCreate,
  parseZonaUpdate,
  parseEspecialidadCreate,
  parseEspecialidadUpdate,
  parseCatalogoListQuery,
} from '../../src/schemas/catalogo.schema.ts';

test('valida el identificador UUID del catalogo', () => {
  const id = '11111111-1111-4111-8111-111111111111';

  assert.equal(parseCatalogoId(id), id);

  assert.throws(() => parseCatalogoId('invalido'),
    (error: unknown) =>
      error instanceof HttpError && error.status === 400);
});

test('permite crear una zona activa por defecto', () => {
  assert.deepEqual(
    parseZonaCreate({
      nombre: 'Bahia Blanca',
      provincia: 'Buenos Aires',
    }),
    {
      nombre: 'Bahia Blanca',
      provincia: 'Buenos Aires',
      activa: true,
    },
  );
});

test('rechaza datos invalidos al crear una zona', () => {
  for (const body of [
    {},
    { nombre: 'Bahia Blanca' },
    { nombre: '', provincia: 'Buenos Aires' },
    { nombre: 'Bahia Blanca', provincia: '' },
    { nombre: 'x'.repeat(101), provincia: 'Buenos Aires' },
    { nombre: 'Bahia Blanca', provincia: 'Buenos Aires', activa: 'true' },
  ]) {
    assert.throws(() => parseZonaCreate(body),
      (error: unknown) =>
        error instanceof HttpError && error.status === 400);
  }
});

test('permite modificar y desactivar una zona', () => {
  assert.deepEqual(
    parseZonaUpdate({ activa: false }),
    { activa: false },
  );
});

test('permite crear una especialidad activa por defecto', () => {
  assert.deepEqual(
    parseEspecialidadCreate({ nombre: 'Cardiologia' }),
    { nombre: 'Cardiologia', activa: true },
  );
});

test('rechaza datos invalidos de especialidades', () => {
  for (const body of [
    {},
    { nombre: '' },
    { nombre: 123 },
    { nombre: 'x'.repeat(101) },
    { nombre: 'Cardiologia', provincia: 'Buenos Aires' },
  ]) {
    assert.throws(() => parseEspecialidadCreate(body),
      (error: unknown) =>
        error instanceof HttpError && error.status === 400);
  }
});

test('permite modificar una especialidad', () => {
  assert.deepEqual(
    parseEspecialidadUpdate({ nombre: 'Pediatria' }),
    { nombre: 'Pediatria' },
  );
});

test('el listado aplica los valores predeterminados', () => {
  assert.deepEqual(
    parseCatalogoListQuery({}, 'zonas', false),
    {
      page: 1,
      limit: 10,
      sortBy: 'nombre',
      order: 'asc',
    },
  );
});

test('permite combinar filtros administrativos', () => {
  assert.deepEqual(
    parseCatalogoListQuery({
      q: ' Bahia ',
      provincia: 'Buenos Aires',
      activa: 'false',
      page: '2',
      limit: '20',
      sortBy: 'provincia',
      order: 'desc',
    }, 'zonas', true),
    {
      q: 'Bahia',
      provincia: 'Buenos Aires',
      activa: false,
      page: 2,
      limit: 20,
      sortBy: 'provincia',
      order: 'desc',
    },
  );
});

test('rechaza parametros de consulta invalidos', () => {
  for (const query of [
    { page: '0' },
    { page: '1.5' },
    { limit: '101' },
    { limit: '0' },
    { q: ' ' },
    { sortBy: 'email' },
    { order: 'otro' },
    { desconocido: 'valor' },
    { activa: 'false' },
  ]) {
    assert.throws(
      () => parseCatalogoListQuery(query, 'zonas', false),
      (error: unknown) =>
        error instanceof HttpError && error.status === 400,
    );
  }
});

test('especialidades no permite filtrar por provincia', () => {
  assert.throws(
    () => parseCatalogoListQuery(
      { provincia: 'Buenos Aires' },
      'especialidades',
      false,
    ),
    (error: unknown) =>
      error instanceof HttpError && error.status === 400,
  );
});