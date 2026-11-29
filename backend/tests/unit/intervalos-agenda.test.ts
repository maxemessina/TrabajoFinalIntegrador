import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  unirIntervalos,
  intersectarIntervalos,
  restarIntervalos,
  calcularSegundos,
  generarFranjas,
} from '../../src/utils/intervalos-agenda.ts';

import type {
  ReglaHorario,
} from '../../src/utils/intervalos-agenda.ts';

const zona = 'America/Argentina/Buenos_Aires';

const horario: ReglaHorario = {
  dia_semana: 1,
  hora_inicio: '08:00:00',
  hora_fin: '12:00:00',
  vigente_desde: '2026-11-01',
  vigente_hasta: null,
  activo: true,
};

const desde = new Date('2026-11-02T00:00:00-03:00');
const hasta = new Date('2026-11-03T00:00:00-03:00');

test('une intervalos superpuestos', () => {
  const result = unirIntervalos([
    { inicio: 0, fin: 5000 },
    { inicio: 3000, fin: 8000 },
  ]);

  assert.deepEqual(result, [
    { inicio: 0, fin: 8000 },
  ]);
});

test('une intervalos contiguos', () => {
  const result = unirIntervalos([
    { inicio: 0, fin: 5000 },
    { inicio: 5000, fin: 8000 },
  ]);

  assert.deepEqual(result, [
    { inicio: 0, fin: 8000 },
  ]);
});

test('conserva intervalos separados', () => {
  const result = unirIntervalos([
    { inicio: 0, fin: 2000 },
    { inicio: 4000, fin: 6000 },
  ]);

  assert.equal(result.length, 2);
});

test('calcula la interseccion de intervalos', () => {
  const result = intersectarIntervalos(
    [{ inicio: 0, fin: 10000 }],
    [{ inicio: 5000, fin: 15000 }],
  );

  assert.deepEqual(result, [
    { inicio: 5000, fin: 10000 },
  ]);
});

test('devuelve una interseccion vacia sin solapamiento', () => {
  const result = intersectarIntervalos(
    [{ inicio: 0, fin: 5000 }],
    [{ inicio: 6000, fin: 10000 }],
  );

  assert.deepEqual(result, []);
});

test('descuenta bloqueos de la capacidad disponible', () => {
  const result = restarIntervalos(
    [{ inicio: 0, fin: 10000 }],
    [{ inicio: 3000, fin: 6000 }],
  );

  assert.deepEqual(result, [
    { inicio: 0, fin: 3000 },
    { inicio: 6000, fin: 10000 },
  ]);
});

test('no descuenta dos veces bloqueos superpuestos', () => {
  const result = restarIntervalos(
    [{ inicio: 0, fin: 10000 }],
    [
      { inicio: 2000, fin: 6000 },
      { inicio: 4000, fin: 8000 },
    ],
  );

  assert.equal(calcularSegundos(result), 4);
});

test('devuelve capacidad vacia cuando todo esta bloqueado', () => {
  const result = restarIntervalos(
    [{ inicio: 0, fin: 10000 }],
    [{ inicio: 0, fin: 10000 }],
  );

  assert.deepEqual(result, []);
});

test('calcula segundos sin duplicar intervalos', () => {
  const result = calcularSegundos([
    { inicio: 0, fin: 5000 },
    { inicio: 3000, fin: 10000 },
  ]);

  assert.equal(result, 10);
});

test('genera cuatro horas de capacidad segun la agenda', () => {
  const result = generarFranjas(
    [horario],
    desde,
    hasta,
    zona,
    30,
  );

  assert.equal(calcularSegundos(result), 14400);
});

test('respeta la zona horaria del profesional', () => {
  const result = generarFranjas(
    [horario],
    desde,
    hasta,
    zona,
    30,
  );

  assert.deepEqual(result, [
    {
      inicio: Date.parse('2026-11-02T11:00:00Z'),
      fin: Date.parse('2026-11-02T15:00:00Z'),
    },
  ]);
});

test('no genera capacidad con horarios inactivos', () => {
  const result = generarFranjas(
    [{ ...horario, activo: false }],
    desde,
    hasta,
    zona,
    30,
  );

  assert.deepEqual(result, []);
});

test('no genera capacidad fuera de la vigencia', () => {
  const result = generarFranjas(
    [{
      ...horario,
      vigente_desde: '2026-11-10',
    }],
    desde,
    hasta,
    zona,
    30,
  );

  assert.deepEqual(result, []);
});

test('recorta las franjas al periodo solicitado', () => {
  const result = generarFranjas(
    [horario],
    new Date('2026-11-02T09:15:00-03:00'),
    new Date('2026-11-02T10:15:00-03:00'),
    zona,
    30,
  );

  assert.equal(calcularSegundos(result), 3600);
});

test('descarta el tiempo sobrante de una consulta incompleta', () => {
  const result = generarFranjas(
    [{
      ...horario,
      hora_fin: '09:10:00',
    }],
    desde,
    hasta,
    zona,
    30,
  );

  assert.equal(calcularSegundos(result), 3600);
});

test('descarta franjas con horas locales inexistentes', () => {
  const result = generarFranjas(
    [{
      ...horario,
      dia_semana: 7,
      hora_inicio: '02:00:00',
      hora_fin: '03:00:00',
      vigente_desde: '2026-01-01',
    }],
    new Date('2026-03-08T00:00:00-05:00'),
    new Date('2026-03-09T00:00:00-04:00'),
    'America/New_York',
    30,
  );

  assert.deepEqual(result, []);
});

test('descarta franjas con horas locales ambiguas', () => {
  const result = generarFranjas(
    [{
      ...horario,
      dia_semana: 7,
      hora_inicio: '01:00:00',
      hora_fin: '02:00:00',
      vigente_desde: '2026-01-01',
    }],
    new Date('2026-11-01T00:00:00-04:00'),
    new Date('2026-11-02T00:00:00-05:00'),
    'America/New_York',
    30,
  );

  assert.deepEqual(result, []);
});