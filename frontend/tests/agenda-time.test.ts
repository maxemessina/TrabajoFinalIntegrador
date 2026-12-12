import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fechaHoraEnBuenosAires, formatearFechaHora, tramoBloqueo } from '../src/features/agenda/agenda-time.ts'

test('interpreta y muestra la medianoche en horario de Buenos Aires', () => {
  const inicio = fechaHoraEnBuenosAires('2026-11-30T00:00')
  assert.equal(new Date(inicio).toISOString(), '2026-11-30T03:00:00.000Z')
  assert.match(formatearFechaHora(new Date(inicio).toISOString()), /00:00/)
})

test('un bloqueo continuo se recorta a cada día y excluye el límite final', () => {
  const inicio = '2026-11-30T12:00:00-03:00'
  const fin = '2026-12-02T12:00:00-03:00'
  assert.deepEqual(tramoBloqueo(inicio, fin, '2026-11-30'), { desde: '12:00', hasta: '24:00' })
  assert.deepEqual(tramoBloqueo(inicio, fin, '2026-12-01'), { desde: '00:00', hasta: '24:00' })
  assert.deepEqual(tramoBloqueo(inicio, fin, '2026-12-02'), { desde: '00:00', hasta: '12:00' })
  assert.equal(tramoBloqueo(inicio, fin, '2026-12-03'), null)
  assert.equal(tramoBloqueo(inicio, '2026-12-02T00:00:00-03:00', '2026-12-02'), null)
})

test('no se representan bloqueos con fechas o intervalos inválidos', () => {
  assert.throws(() => tramoBloqueo('inválido', '2026-12-02T12:00:00-03:00', '2026-12-01'))
  assert.throws(() => tramoBloqueo('2026-12-02T12:00:00-03:00', '2026-12-02T12:00:00-03:00', '2026-12-02'))
})
