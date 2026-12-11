import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { patientsApi } from '../../src/api/patients'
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
    list.mockReset()
    list.mockImplementation(async (_token, query) => ({
      data: [patient], meta: { page: query.page, limit: query.limit, total: 25, totalPages: 3 },
    }))
  })

  afterEach(() => {
    cleanup()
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
})
