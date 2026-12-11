import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { patientsApi } from '../../src/api/patients'
import { ApiError } from '../../src/api/client'
import { PatientList } from '../../src/patients/PatientList'

const signOut = vi.hoisted(() => vi.fn())
vi.mock('../../src/api/patients', () => ({ patientsApi: { list: vi.fn() } }))
vi.mock('../../src/auth/session-context', () => ({
  useSession: () => ({
    session: { token: 'token-demo', user: { roles: ['administrador'] } },
    signOut,
  }),
}))

const list = vi.mocked(patientsApi.list)
const patient = {
  id: '1', usuario_id: 'u1', nombre: 'Ana', apellido: 'Prueba', fecha_nacimiento: null,
  activo: true, creado_en: '2026-01-01', actualizado_en: '2026-01-01',
}

async function showList() {
  render(<MemoryRouter><PatientList /></MemoryRouter>)
  await act(async () => {})
}

describe('búsqueda de pacientes', () => {
  beforeEach(() => {
    signOut.mockReset()
    list.mockReset()
    list.mockImplementation(async (_token, query) => ({
      data: [patient], meta: { page: query.page, limit: query.limit, total: 25, totalPages: 3 },
    }))
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('espera 300 ms desde el último cambio, vuelve a la primera página y conserva filtros', async () => {
    await showList()
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'true' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }))
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    await act(async () => {})
    expect(list.mock.lastCall?.[1]).toMatchObject({ page: 2, activo: 'true' })

    fireEvent.change(screen.getByLabelText('Buscar por nombre o apellido'), { target: { value: 'An' } })
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 100)) })
    fireEvent.change(screen.getByLabelText('Buscar por nombre o apellido'), { target: { value: ' Ana ' } })
    expect((screen.getByRole('button', { name: 'Exportar XLSX' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Siguiente' }) as HTMLButtonElement).disabled).toBe(true)
    const callsBefore = list.mock.calls.length
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 200)) })
    expect(list).toHaveBeenCalledTimes(callsBefore)
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 200)) })
    expect(list).toHaveBeenCalledTimes(callsBefore + 1)
    expect(list.mock.lastCall?.[1]).toMatchObject({ q: 'Ana', activo: 'true', page: 1 })
    expect((screen.getByRole('button', { name: 'Exportar XLSX' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('aplica inmediatamente al enviar y cancela el temporizador pendiente', async () => {
    await showList()
    fireEvent.change(screen.getByLabelText('Buscar por nombre o apellido'), { target: { value: 'Prueba' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }))
    await act(async () => {})
    expect(list.mock.lastCall?.[1]).toMatchObject({ q: 'Prueba', page: 1 })
    const callsBefore = list.mock.calls.length
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)) })
    expect(list).toHaveBeenCalledTimes(callsBefore)
  })

  it('cancela solicitudes anteriores y descarta sus respuestas tardías', async () => {
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof patientsApi.list>>>()
    list.mockImplementationOnce(async (_token, query) => ({
      data: [patient], meta: { page: query.page, limit: query.limit, total: 25, totalPages: 3 },
    }))
    list.mockImplementationOnce(() => pending.promise)
    await showList()
    const search = screen.getByLabelText('Buscar por nombre o apellido')
    fireEvent.change(search, { target: { value: 'Ana' } })
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)) })
    const oldSignal = list.mock.lastCall?.[2]
    expect(oldSignal?.aborted).toBe(false)
    fireEvent.change(search, { target: { value: 'Luis' } })
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)) })
    expect(oldSignal?.aborted).toBe(true)
    expect(list.mock.lastCall?.[1].q).toBe('Luis')
    await act(async () => {
      pending.resolve({
        data: [{ ...patient, nombre: 'Respuesta obsoleta' }],
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      })
    })
    expect(screen.queryByText(/Respuesta obsoleta/)).toBeNull()
    expect(screen.getByText('Prueba, Ana')).toBeTruthy()
  })

  it('cancela la búsqueda pendiente al desmontar', async () => {
    await showList()
    fireEvent.change(screen.getByLabelText('Buscar por nombre o apellido'), { target: { value: 'Ana' } })
    const callsBefore = list.mock.calls.length
    cleanup()
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 350)) })
    expect(list).toHaveBeenCalledTimes(callsBefore)
  })

  it('informa un error 403 y permite reintentar', async () => {
    list.mockRejectedValueOnce(new ApiError('No tenés permiso.', 'FORBIDDEN', 403))
    await showList()
    expect(screen.getByRole('alert').textContent).toContain('No tenés permiso.')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar' })) })
    expect(screen.getByText('Prueba, Ana')).toBeTruthy()
  })

  it('cierra la sesión si la API responde 401', async () => {
    list.mockRejectedValueOnce(new ApiError('Sesión vencida', 'UNAUTHENTICATED', 401))
    await showList()
    expect(signOut).toHaveBeenCalledWith('La sesión no es válida o venció. Iniciá sesión nuevamente.')
  })

  it('imprime todas las páginas filtradas, no solamente la página visible', async () => {
    const all = Array.from({ length: 103 }, (_, index) => ({
      ...patient, id: `id-${index}`, nombre: `Paciente ${String(index).padStart(3, '0')}`,
    }))
    list.mockImplementation(async (_token, query) => ({
      data: all.slice((query.page - 1) * query.limit, query.page * query.limit),
      meta: { page: query.page, limit: query.limit, total: all.length, totalPages: Math.ceil(all.length / query.limit) },
    }))
    const iframe = document.createElement('iframe')
    document.body.appendChild(iframe)
    const popup = iframe.contentWindow
    if (!popup) throw new Error('No se pudo crear la ventana de impresión de prueba')
    vi.spyOn(window, 'open').mockReturnValue(popup)
    vi.spyOn(popup, 'focus').mockImplementation(() => {})
    const print = vi.spyOn(popup, 'print').mockImplementation(() => {})
    await showList()
    fireEvent.change(screen.getByLabelText('Buscar por nombre o apellido'), { target: { value: 'Paciente' } })
    fireEvent.change(screen.getByLabelText('Estado'), { target: { value: 'true' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Imprimir / Guardar PDF' })) })
    const exportCalls = list.mock.calls.filter(([, query]) => query.limit === 100)
    expect(exportCalls.map(([, query]) => [query.page, query.q, query.activo])).toEqual([
      [1, 'Paciente', 'true'], [2, 'Paciente', 'true'],
    ])
    expect(popup.document.querySelectorAll('tbody tr')).toHaveLength(103)
    expect(popup.document.body.textContent).toContain('Paciente 000')
    expect(popup.document.body.textContent).toContain('Paciente 102')
    expect(print).toHaveBeenCalledOnce()
    iframe.remove()
  })
})
