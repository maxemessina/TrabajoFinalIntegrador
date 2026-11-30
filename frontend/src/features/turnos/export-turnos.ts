import { ApiError } from '../../api/client.ts'
import type { createTurnosApi } from './turnos.ts'
import type { Turno, TurnoFilters } from './turnos.ts'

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
      result.meta.total !== expectedTotal || result.data.length !== expectedCount) {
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

export async function buildTurnosPdf(turnos: Turno[], titulo: string): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const margin = 12
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  const contentWidth = pageWidth - margin * 2 - 8
  let y = 34

  function encabezado() {
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(15)
    pdf.text(titulo, margin, 15)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    pdf.text(`Total de turnos: ${turnos.length}`, margin, 22)
    pdf.text(`Generado: ${new Date().toLocaleString('es-AR')}`, margin, 27)
  }

  encabezado()
  turnos.forEach((turno, index) => {
    const lineas = [
      `#${index + 1} | ${turno.estado} | ${new Intl.DateTimeFormat('es-AR', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'America/Argentina/Buenos_Aires',
      }).format(new Date(turno.inicio))}`,
      `Turno: ${turno.id}`,
      `Paciente: ${turno.paciente_id}`,
      `Profesional: ${turno.profesional_id}`,
      `Fin: ${new Intl.DateTimeFormat('es-AR', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'America/Argentina/Buenos_Aires',
      }).format(new Date(turno.fin))} | Version: ${turno.version}`,
    ].flatMap((linea) => pdf.splitTextToSize(linea, contentWidth))
    const alto = lineas.length * 4.5 + 6

    if (y + alto > pageHeight - margin) {
      pdf.addPage()
      encabezado()
      y = 34
    }

    pdf.setDrawColor(210, 220, 225)
    pdf.roundedRect(margin, y - 3, pageWidth - margin * 2, alto, 2, 2)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(9)
    pdf.text(lineas, margin + 4, y)
    y += alto + 3
  })

  return pdf.output('blob')
}

export function downloadFile(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
}
