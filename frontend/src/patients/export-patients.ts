import { ApiError } from '../api/client.ts'
import type { createPatientsApi, Patient, PatientListQuery } from '../api/patients.ts'

type PatientsReader = Pick<ReturnType<typeof createPatientsApi>, 'list'>

export async function collectPatientsForExport(
  api: PatientsReader, token: string, query: PatientListQuery, expectedTotal: number, signal?: AbortSignal,
): Promise<Patient[]> {
  const patients: Patient[] = []
  const ids = new Set<string>()
  const limit = 100
  let page = 1
  let totalPages = 1

  while (page <= totalPages) {
    const result = await api.list(token, { ...query, page, limit }, signal)
    const expectedCount = Math.min(limit, Math.max(0, expectedTotal - (page - 1) * limit))
    if (result.meta.page !== page || result.meta.limit !== limit || result.meta.total !== expectedTotal ||
      result.data.length !== expectedCount) {
      throw new ApiError('Los resultados cambiaron durante la exportación. Volvé a aplicar los filtros e intentá nuevamente.', 'EXPORT_RESULTS_CHANGED')
    }
    for (const patient of result.data) {
      if (ids.has(patient.id)) {
        throw new ApiError('La API devolvió pacientes repetidos. Volvé a aplicar los filtros e intentá nuevamente.', 'INVALID_RESPONSE')
      }
      ids.add(patient.id)
      patients.push(patient)
    }
    totalPages = result.meta.totalPages
    page++
  }
  return patients
}

export async function buildPatientWorkbook(patients: Patient[], query: PatientListQuery): Promise<Blob> {
  const { default: writeExcelFile } = await import('write-excel-file/universal')
  const active = query.activo === 'true' ? 'Activos' : query.activo === 'false' ? 'Inactivos' : 'Todos'
  return writeExcelFile([
    ['Pacientes'],
    ['Búsqueda', query.q || 'Todas'],
    ['Estado', active],
    ['Orden', `${query.sortBy} (${query.order})`],
    ['Total de pacientes', patients.length],
    [],
    ['ID paciente', 'ID usuario', 'Nombre', 'Apellido', 'Fecha de nacimiento', 'Estado', 'Creado', 'Actualizado'],
    ...patients.map((patient) => [
      patient.id, patient.usuario_id, patient.nombre, patient.apellido, patient.fecha_nacimiento,
      patient.activo ? 'Activo' : 'Inactivo', patient.creado_en, patient.actualizado_en,
    ]),
  ], {
    sheet: 'Pacientes',
    columns: [{ width: 38 }, { width: 38 }, { width: 24 }, { width: 24 }, { width: 22 }, { width: 14 }, { width: 28 }, { width: 28 }],
  }).toBlob()
}
