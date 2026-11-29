
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../../src/http-error.ts';
import {
  parseHorarioId,
  parseHorarioInput,
  parseHorarioListQuery,
} from '../../src/schemas/agenda.schema.ts';

const horarioValido = {
  dia_semana: 1,
  hora_inicio: '09:00:00',
  hora_fin: '12:00:00',
  vigente_desde: '2026-11-23',
  vigente_hasta: null,
};

test('el alta acepta un horario válido y aplica activo=true por defecto', () => {
  assert.deepEqual(parseHorarioInput(horarioValido), {
    ...horarioValido,
    activo: true,
  });
});

test('el alta permite una fecha final y activo explícito', () => {
  assert.deepEqual(parseHorarioInput({
    ...horarioValido,
    vigente_hasta: '2026-12-31',
    activo: false,
  }), {
    ...horarioValido,
    vigente_hasta: '2026-12-31',
    activo: false,
  });
});

test('el alta rechaza horarios inválidos', () => {
  const casos = [
    { ...horarioValido, dia_semana: 0 },
    { ...horarioValido, dia_semana: 8 },
    { ...horarioValido, hora_inicio: '25:00:00' },
    { ...horarioValido, hora_fin: '12:60:00' },
    { ...horarioValido, hora_inicio: '12:00' },
    { ...horarioValido, hora_inicio: '12:00:00', hora_fin: '12:00:00' },
    { ...horarioValido, hora_inicio: '13:00:00', hora_fin: '12:00:00' },
    { ...horarioValido, vigente_desde: '2026-02-30' },
    { ...horarioValido, vigente_hasta: '2026-11-22' },
    { ...horarioValido, activo: 'true' },
    { ...horarioValido, profesional_id: '11111111-1111-4111-8111-111111111111' },
  ];

  for (const body of casos) {
    assert.throws(
      () => parseHorarioInput(body),
      (error: unknown) => error instanceof HttpError && error.status === 400,
    );
  }
});

test('el PATCH permite enviar solo los campos que se modifican', () => {
  assert.deepEqual(
    parseHorarioInput({ hora_inicio: '10:00:00' }, true),
    { hora_inicio: '10:00:00' },
  );
});

test('el PATCH rechaza un cuerpo vacío', () => {
  assert.throws(
    () => parseHorarioInput({}, true),
    (error: unknown) => error instanceof HttpError && error.status === 400,
  );
});

test('el identificador de horario debe tener formato UUID', () => {
  const id = '99999999-9999-4999-8999-999999999999';

  assert.equal(parseHorarioId(id), id);

  assert.throws(
    () => parseHorarioId('no-es-un-uuid'),
    (error: unknown) => error instanceof HttpError && error.status === 400,
  );
});

test('el listado aplica valores predeterminados y normaliza filtros', () => {
  assert.deepEqual(parseHorarioListQuery({}), {
    page: 1,
    limit: 10,
    sortBy: 'dia_semana',
    order: 'asc',
  });

  assert.deepEqual(parseHorarioListQuery({
    activo: 'false',
    dia_semana: '3',
    page: '2',
    limit: '20',
    sortBy: 'hora_inicio',
    order: 'desc',
  }), {
    activo: false,
    dia_semana: 3,
    page: 2,
    limit: 20,
    sortBy: 'hora_inicio',
    order: 'desc',
  });
});

test('el listado rechaza filtros y parámetros inválidos', () => {
  const casos = [
    { desconocido: 'x' },
    { activo: '1' },
    { dia_semana: '8' },
    { page: '0' },
    { page: '1.5' },
    { limit: '101' },
    { sortBy: 'email' },
    { order: 'DESC' },
  ];

  for (const query of casos) {
    assert.throws(
      () => parseHorarioListQuery(query),
      (error: unknown) => error instanceof HttpError && error.status === 400,
    );
  }
});
