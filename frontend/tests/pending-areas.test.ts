
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getPendingAreas } from '../src/navigation/pending-areas.ts'

const titles = (roles: Parameters<typeof getPendingAreas>[0]) =>
    getPendingAreas(roles).map(area => area.title)

test('el visitante no tiene áreas públicas pendientes', () => {
    assert.deepEqual(titles([]), [])
})

test('el directorio ya no aparece como pendiente', () => {
    const areas = titles([])

    assert.ok(!areas.includes('Directorio de profesionales'))
})

test('administración y reportes ya no aparecen como pendientes', () => {
    const areas = titles(['administrador'])

    assert.ok(!areas.includes('Administración y reportes'))
})

test('el administrador no tiene módulos pendientes del prototipo', () => {
    const areas = titles(['administrador'])

    assert.deepEqual(areas, [])
})

test('el paciente no tiene módulos pendientes del prototipo', () => {
    const areas = titles(['paciente'])

    assert.deepEqual(areas, [])
})

test('el profesional no tiene módulos pendientes del prototipo', () => {
    const areas = titles(['profesional'])

    assert.deepEqual(areas, [])
})

test('la exportación de pacientes ya no aparece como pendiente', () => {
    const areas = titles(['paciente', 'profesional', 'administrador'])

    assert.ok(!areas.includes('Exportación de pacientes'))
})

test('los roles combinados no tienen áreas pendientes ni duplicadas', () => {
    const areas = titles(['paciente', 'profesional', 'administrador'])

    assert.deepEqual(areas, [])
    assert.equal(areas.length, new Set(areas).size)
})
