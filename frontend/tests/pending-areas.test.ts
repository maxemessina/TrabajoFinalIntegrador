import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getPendingAreas } from '../src/navigation/pending-areas.ts'

const titles = (roles: Parameters<typeof getPendingAreas>[0]) => getPendingAreas(roles).map((area) => area.title)

test('visitante solo ve el área pública pendiente', () => {
  assert.deepEqual(titles([]), ['Directorio de profesionales'])
})

test('administrador no hereda agenda clínica ni turnos propios', () => {
  const areas = titles(['administrador'])
  assert.ok(areas.includes('Administración y reportes'))
  assert.ok(!areas.includes('Exportación de pacientes'))
  assert.ok(!areas.includes('Mis turnos'))
  assert.ok(!areas.includes('Agenda e historial'))
})

test('paciente y profesional solo ven sus áreas correspondientes', () => {
  const patient = titles(['paciente'])
  const professional = titles(['profesional'])
  assert.ok(!patient.includes('Exportación de pacientes'))
  assert.ok(!patient.includes('Mis turnos'))
  assert.ok(!patient.includes('Agenda e historial'))
  assert.ok(!professional.includes('Mis turnos'))
  assert.ok(!professional.includes('Agenda e historial'))
  assert.ok(!professional.includes('Exportación de pacientes'))
  assert.ok(!professional.includes('Administración y reportes'))
})

test('roles combinados muestran la unión de áreas sin duplicados', () => {
  const areas = titles(['paciente', 'profesional', 'administrador'])
  assert.ok(!areas.includes('Exportación de pacientes'))
  assert.ok(!areas.includes('Mis turnos'))
  assert.ok(!areas.includes('Agenda e historial'))
  assert.ok(areas.includes('Administración y reportes'))
  assert.equal(areas.length, new Set(areas).size)
})
