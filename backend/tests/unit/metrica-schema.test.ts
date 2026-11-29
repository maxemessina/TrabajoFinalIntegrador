import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  parseMetricaQuery,
} from '../../src/schemas/metrica.schema.ts';

const periodo = {
  desde: '2026-11-01T00:00:00Z',
  hasta: '2026-12-01T00:00:00Z',
};

test('acepta un periodo valido', () => {
  const result = parseMetricaQuery(periodo);

  assert.equal(
    result.desde.toISOString(),
    '2026-11-01T00:00:00.000Z',
  );

  assert.equal(
    result.hasta.toISOString(),
    '2026-12-01T00:00:00.000Z',
  );
});

test('acepta fechas con offset', () => {
  const result = parseMetricaQuery({
    desde: '2026-11-01T00:00:00-03:00',
    hasta: '2026-12-01T00:00:00-03:00',
  });

  assert.equal(
    result.desde.toISOString(),
    '2026-11-01T03:00:00.000Z',
  );
});

test('permite filtrar por profesional', () => {
  const id = randomUUID();

  const result = parseMetricaQuery({
    ...periodo,
    profesional_id: id,
  });

  assert.equal(result.profesional_id, id);
});

test('rechaza un identificador de profesional invalido', () => {
  assert.throws(() =>
    parseMetricaQuery({
      ...periodo,
      profesional_id: '123',
    }),
  );
});

test('requiere ambas fechas', () => {
  assert.throws(() =>
    parseMetricaQuery({
      desde: periodo.desde,
    }),
  );

  assert.throws(() =>
    parseMetricaQuery({
      hasta: periodo.hasta,
    }),
  );
});

test('rechaza fechas sin zona horaria', () => {
  assert.throws(() =>
    parseMetricaQuery({
      ...periodo,
      desde: '2026-11-01T00:00:00',
    }),
  );
});

test('rechaza fechas inexistentes', () => {
  assert.throws(() =>
    parseMetricaQuery({
      ...periodo,
      desde: '2026-11-31T00:00:00Z',
    }),
  );
});

test('rechaza periodos invertidos o vacios', () => {
  assert.throws(() =>
    parseMetricaQuery({
      desde: periodo.hasta,
      hasta: periodo.desde,
    }),
  );

  assert.throws(() =>
    parseMetricaQuery({
      desde: periodo.desde,
      hasta: periodo.desde,
    }),
  );
});

test('rechaza parametros desconocidos', () => {
  assert.throws(() =>
    parseMetricaQuery({
      ...periodo,
      campo: 'desconocido',
    }),
  );
});

test('rechaza parametros repetidos', () => {
  assert.throws(() =>
    parseMetricaQuery({
      ...periodo,
      desde: [periodo.desde, periodo.desde],
    }),
  );
});