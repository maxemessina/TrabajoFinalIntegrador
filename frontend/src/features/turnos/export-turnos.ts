import { ApiError } from '../../api/client.ts'
import type { createTurnosApi } from './turnos.ts'
import type { Turno, TurnoFilters } from './turnos.ts'
import { imprimirTabla } from '../../reports/print.ts'

type TurnosReader = Pick<ReturnType<typeof createTurnosApi>, 'getTurnos'>

export async function collectTurnosForExport(
  api: TurnosReader,
  token: string,
  filters: TurnoFilters,
  expectedTotal: number,
  signal?: AbortSignal,
): Promise<Turno[]> {
  const turnos: Turno[] = []
  const ids = new Set<string>()
  const limit = 100
  let page = 1
  let totalPages = 1

  while (page <= totalPages) {
    const result = await api.getTurnos(token, { ...filters, page, limit }, signal)
    const expectedCount = Math.min(limit, Math.max(0, expectedTotal - (page - 1) * limit))
    if (result.meta.page !== page || result.meta.limit !== limit ||
      result.meta.total !== expectedTotal || result.meta.totalPages !== Math.ceil(expectedTotal / limit) ||
      result.data.length !== expectedCount) {
      throw new ApiError(
        'Los turnos cambiaron durante la exportación. Volvé a aplicar los filtros e intentá nuevamente.',
        'EXPORT_RESULTS_CHANGED',
      )
    }
    for (const turno of result.data) {
      if (ids.has(turno.id)) {
        throw new ApiError('La API devolvió turnos repetidos.', 'INVALID_RESPONSE')
      }
      ids.add(turno.id)
      turnos.push(turno)
    }
    totalPages = result.meta.totalPages
    page++
  }

  return turnos
}

export async function buildTurnosWorkbook(turnos: Turno[], titulo: string): Promise<Blob> {
  const { default: writeExcelFile } = await import('write-excel-file/universal')
  return writeExcelFile([
    [titulo],
    ['Total de turnos', turnos.length],
    [],
    ['ID turno', 'ID paciente', 'ID profesional', 'Inicio', 'Fin', 'Estado', 'Versión'],
    ...turnos.map((turno) => [
      turno.id,
      turno.paciente_id,
      turno.profesional_id,
      turno.inicio,
      turno.fin,
      turno.estado,
      turno.version,
    ]),
  ], {
    sheet: 'Turnos',
    columns: [{ width: 38 }, { width: 38 }, { width: 38 }, { width: 28 }, { width: 28 }, { width: 16 }, { width: 12 }],
  }).toBlob()
}

export function imprimirTurnos(ventana: Window, turnos: Turno[], titulo: string) {
  const fecha = new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires',
  })
  imprimirTabla(ventana, titulo,
    ['Turno', 'Paciente', 'Profesional', 'Inicio', 'Fin', 'Estado', 'Versión'],
    turnos.map(turno => [
      turno.id, turno.paciente_id, turno.profesional_id,
      fecha.format(new Date(turno.inicio)), fecha.format(new Date(turno.fin)),
      turno.estado, String(turno.version),
    ]))
}
