import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canViewPatientList } from '../src/navigation/patient-access.ts'

test('solo profesionales y administradores pueden acceder al listado de pacientes', () => {
    assert.equal(canViewPatientList([]), false)
    assert.equal(canViewPatientList(['paciente']), false)
    assert.equal(canViewPatientList(['profesional']), true)
    assert.equal(canViewPatientList(['administrador']), true)
    assert.equal(canViewPatientList(['paciente', 'profesional']), true)
    assert.equal(canViewPatientList(['paciente', 'administrador']), true)
})
