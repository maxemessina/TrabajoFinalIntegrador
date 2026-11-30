import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getPendingAreas } from '../src/navigation/pending-areas.ts'

const titles = (roles: Parameters<typeof getPendingAreas>[0]) =>
    getPendingAreas(roles).map(area => area.title)

test('el visitante no tiene áreas públicas pendientes', () => {
    assert.deepEqual(titles([]), [])
})

test('el directorio ya no aparece como pendiente', () => {
    const areas = titles(['paciente', 'profesional', 'administrador'])

    assert.ok(!areas.includes('Directorio de profesionales'))
})

test('administración y reportes ya no aparecen como pendientes', () => {
    const areas = titles(['administrador'])

    assert.ok(!areas.includes('Administración y reportes'))
})

test('administrador no hereda agenda clínica ni turnos propios', () => {
    const areas = titles(['administrador'])

    assert.ok(areas.includes('Pacientes'))
    assert.ok(!areas.includes('Mis turnos'))
    assert.ok(!areas.includes('Agenda e historial'))
})

test('paciente y profesional solo ven sus áreas correspondientes', () => {
    const patient = titles(['paciente'])
    const professional = titles(['profesional'])

    assert.ok(patient.includes('Mi perfil de paciente'))
    assert.ok(patient.includes('Mis turnos'))
    assert.ok(!patient.includes('Agenda e historial'))
    assert.ok(professional.includes('Mis turnos'))
    assert.ok(professional.includes('Agenda e historial'))
    assert.ok(!professional.includes('Mi perfil de paciente'))
    assert.ok(!professional.includes('Administración y reportes'))
})

test('roles combinados muestran la unión de áreas sin duplicados', () => {
    const areas = titles(['paciente', 'profesional', 'administrador'])

    assert.ok(areas.includes('Mi perfil de paciente'))
    assert.ok(areas.includes('Mis turnos'))
    assert.ok(areas.includes('Agenda e historial'))
    assert.ok(areas.includes('Pacientes'))
    assert.equal(areas.length, new Set(areas).size)
})