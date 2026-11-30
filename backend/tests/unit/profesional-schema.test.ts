import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../../src/http-error.ts';

import {
  parseProfesionalId,
  parseProfesionalCreate,
  parseProfesionalUpdate,
  parseProfesionalListQuery,
  parseTrabajoId,
  parseTrabajoCreate,
  parseTrabajoUpdate,
} from '../../src/schemas/profesional.schema.ts';

const usuarioId = '11111111-1111-4111-8111-111111111111';
const zonaId = '22222222-2222-4222-8222-222222222222';
const especialidadId = '33333333-3333-4333-8333-333333333333';

const profesional = {
  usuario_id: usuarioId,
  zona_id: zonaId,
  matricula: 'MP-12345',
  direccion_atencion: 'Avenida Colon 100',
  duracion_consulta_min: 30,
  especialidad_ids: [especialidadId],
};

function isValidationError(error: unknown): boolean {
  return error instanceof HttpError && error.status === 400;
}

test('valida los identificadores de profesionales y trabajos', () => {
  assert.equal(parseProfesionalId(usuarioId), usuarioId);
  assert.equal(parseTrabajoId(usuarioId), usuarioId);

  assert.throws(
    () => parseProfesionalId('invalido'),
    isValidationError,
  );

  assert.throws(
    () => parseTrabajoId('123'),
    isValidationError,
  );
});

test('permite crear un profesional con valores predeterminados', () => {
  const result = parseProfesionalCreate(profesional);

  assert.equal(result.visible, false);
  assert.equal(result.descripcion, null);
  assert.equal(result.foto_url, null);
  assert.equal(result.contacto_publico, null);
  assert.equal(
    result.zona_horaria,
    'America/Argentina/Buenos_Aires',
  );

  assert.deepEqual(
    result.especialidad_ids,
    [especialidadId],
  );
});

test('rechaza datos invalidos de profesionales', () => {
  for (const changes of [
    { usuario_id: 'invalido' },
    { zona_id: 'invalido' },
    { matricula: '' },
    { matricula: 'x'.repeat(101) },
    { direccion_atencion: '' },
    { direccion_atencion: 'x'.repeat(256) },
    { duracion_consulta_min: 0 },
    { duracion_consulta_min: -10 },
    { duracion_consulta_min: 1.5 },
    { duracion_consulta_min: '30' },
    { visible: 'true' },
    { campo_desconocido: true },
  ]) {
    assert.throws(
      () => parseProfesionalCreate({
        ...profesional,
        ...changes,
      }),
      isValidationError,
    );
  }
});

test('rechaza especialidades duplicadas o invalidas', () => {
  for (const especialidad_ids of [
    [especialidadId, especialidadId],
    ['invalido'],
    especialidadId,
  ]) {
    assert.throws(
      () => parseProfesionalCreate({
        ...profesional,
        especialidad_ids,
      }),
      isValidationError,
    );
  }
});

test('valida la zona horaria IANA', () => {
  const result = parseProfesionalCreate({
    ...profesional,
    zona_horaria: 'America/Montevideo',
  });

  assert.equal(result.zona_horaria, 'America/Montevideo');

  assert.throws(
    () => parseProfesionalCreate({
      ...profesional,
      zona_horaria: 'zona-inexistente',
    }),
    isValidationError,
  );
});

test('permite modificar parcialmente un profesional', () => {
  assert.deepEqual(
    parseProfesionalUpdate({
      visible: true,
      duracion_consulta_min: 45,
    }),
    {
      visible: true,
      duracion_consulta_min: 45,
    },
  );
});

test('no permite cambiar el usuario asociado al profesional', () => {
  assert.throws(
    () => parseProfesionalUpdate({
      usuario_id: usuarioId,
    }),
    isValidationError,
  );
});

test('el listado aplica paginacion y orden predeterminados', () => {
  assert.deepEqual(
    parseProfesionalListQuery({}, false),
    {
      page: 1,
      limit: 10,
      sortBy: 'apellido',
      order: 'asc',
    },
  );
});

test('permite combinar filtros administrativos', () => {
  assert.deepEqual(
    parseProfesionalListQuery({
      q: ' Garcia ',
      zona_id: zonaId,
      especialidad_id: especialidadId,
      visible: 'false',
      page: '2',
      limit: '20',
      sortBy: 'matricula',
      order: 'desc',
    }, true),
    {
      q: 'Garcia',
      zona_id: zonaId,
      especialidad_id: especialidadId,
      visible: false,
      page: 2,
      limit: 20,
      sortBy: 'matricula',
      order: 'desc',
    },
  );
});

test('rechaza parametros invalidos en el listado publico', () => {
  for (const query of [
    { visible: 'true' },
    { page: '0' },
    { limit: '101' },
    { sortBy: 'email' },
    { order: 'otro' },
    { zona_id: 'invalido' },
    { especialidad_id: 'invalido' },
    { q: ' ' },
    { desconocido: 'valor' },
  ]) {
    assert.throws(
      () => parseProfesionalListQuery(query, false),
      isValidationError,
    );
  }
});

test('permite crear trabajos ocultos por defecto', () => {
  assert.deepEqual(
    parseTrabajoCreate({
      titulo: 'Publicacion profesional',
    }),
    {
      titulo: 'Publicacion profesional',
      descripcion: null,
      imagen_url: null,
      visible: false,
    },
  );
});

test('rechaza trabajos con datos invalidos', () => {
  for (const body of [
    {},
    { titulo: '' },
    { titulo: 'x'.repeat(151) },
    { titulo: 'Trabajo', visible: 'true' },
  ]) {
    assert.throws(
      () => parseTrabajoCreate(body),
      isValidationError,
    );
  }
});

test('permite modificar y ocultar un trabajo', () => {
  assert.deepEqual(
    parseTrabajoUpdate({
      titulo: 'Trabajo actualizado',
      visible: false,
    }),
    {
      titulo: 'Trabajo actualizado',
      visible: false,
    },
  );
});