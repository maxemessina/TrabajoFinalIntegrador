import assert from 'node:assert/strict'
import { test } from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import { ApiError } from '../src/api/client.ts'
import type { Patient, PatientListQuery } from '../src/api/patients.ts'
import { buildPatientWorkbook, collectPatientsForExport } from '../src/patients/export-patients.ts'

const query: PatientListQuery = { q: 'Ñúñez', activo: 'true', sortBy: 'nombre', order: 'desc', page: 2, limit: 10 }
const patient: Patient = {
  id: 'id-1', usuario_id: 'user-1', nombre: '=1+1', apellido: 'Ñúñez',
  fecha_nacimiento: null, activo: true, creado_en: '2026-01-01T00:00:00Z', actualizado_en: '2026-01-01T00:00:00Z',
}

test('el XLSX contiene filtros y datos Unicode como texto, no como fórmula', async () => {
  const blob = await buildPatientWorkbook([patient], query)
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
  const workbook = strFromU8(files['xl/workbook.xml'])
  const sheet = strFromU8(files['xl/worksheets/sheet1.xml'])
  const strings = strFromU8(files['xl/sharedStrings.xml'])
  assert.match(workbook, /name="Pacientes"/)
  assert.match(strings, /Ñúñez/)
  assert.match(strings, /nombre \(desc\)/)
  assert.match(strings, /<t>=1\+1<\/t>/)
  assert.match(sheet, /<c r="C8" t="s">/)
  assert.doesNotMatch(sheet, /<f[ >]/)
  assert.match(sheet, /<c r="B5"><v>1<\/v><\/c>/)
  assert.equal((sheet.match(/<row /g) ?? []).length, 8)
  const emptyFiles = unzipSync(new Uint8Array(await (await buildPatientWorkbook([], query)).arrayBuffer()))
  const emptySheet = strFromU8(emptyFiles['xl/worksheets/sheet1.xml'])
  assert.match(emptySheet, /<c r="B5"><v>0<\/v><\/c>/)
  assert.equal((emptySheet.match(/<row /g) ?? []).length, 7)
})

test('la exportación rechaza resultados cambiados o pacientes duplicados', async () => {
  const changed = {
    async list() { return { data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 0 } } },
  }
  await assert.rejects(collectPatientsForExport(changed, 'token', query, 1), (error) =>
    error instanceof ApiError && error.code === 'EXPORT_RESULTS_CHANGED')
  const duplicated = {
    async list() { return { data: [patient, patient], meta: { page: 1, limit: 100, total: 2, totalPages: 1 } } },
  }
  await assert.rejects(collectPatientsForExport(duplicated, 'token', query, 2), (error) =>
    error instanceof ApiError && error.code === 'INVALID_RESPONSE')
  assert.deepEqual(await collectPatientsForExport(changed, 'token', query, 0), [])
})
