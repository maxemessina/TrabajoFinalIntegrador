import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../src/api/client'
import { patientsApi } from '../../src/api/patients'
import { PatientDetail } from '../../src/patients/PatientDetail'

const auth = vi.hoisted(() => ({
  roles: ['administrador'],
  userId: 'admin-id',
  signOut: vi.fn(),
  updateUser: vi.fn(),
}))
vi.mock('../../src/api/patients', () => ({
  patientsApi: { get: vi.fn(), updateBirthDate: vi.fn(), remove: vi.fn() },
}))
vi.mock('../../src/auth/session-context', () => ({
  useSession: () => ({
    session: { token: 'token-demo', user: { id: auth.userId, roles: auth.roles } },
    signOut: auth.signOut,
    updateUser: auth.updateUser,
  }),
}))

const patient = {
  id: 'patient-id', usuario_id: 'user-id', nombre: 'Ana', apellido: 'Prueba',
  fecha_nacimiento: '1990-01-02', activo: true,
  creado_en: '2026-01-01', actualizado_en: '2026-01-01',
}
const get = vi.mocked(patientsApi.get)
const updateBirthDate = vi.mocked(patientsApi.updateBirthDate)
const remove = vi.mocked(patientsApi.remove)

async function showDetail() {
  render(
    <MemoryRouter initialEntries={['/pacientes/patient-id']}>
      <Routes><Route path="/pacientes/:id" element={<PatientDetail />} /></Routes>
    </MemoryRouter>,
  )
  await act(async () => {})
}

describe('detalle de paciente', () => {
  beforeEach(() => {
    auth.roles = ['administrador']
    auth.userId = 'admin-id'
    auth.signOut.mockReset()
    auth.updateUser.mockReset()
    get.mockReset().mockResolvedValue(patient)
    updateBirthDate.mockReset()
    remove.mockReset()
  })

  afterEach(cleanup)

  it('valida cambios y muestra errores del servidor al editar la fecha', async () => {
    await showDetail()
    fireEvent.click(screen.getByRole('button', { name: 'Editar fecha de nacimiento' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar fecha' }))
    expect(screen.getByRole('alert').textContent).toContain('No hay cambios para guardar')
    expect(updateBirthDate).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Fecha de nacimiento (opcional)'), { target: { value: '1991-04-03' } })
    updateBirthDate.mockRejectedValueOnce(new ApiError('Fecha inválida', 'VALIDATION_ERROR', 400))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar fecha' })) })
    expect(screen.getByRole('alert').textContent).toContain('Fecha inválida')
    updateBirthDate.mockResolvedValueOnce({ ...patient, fecha_nacimiento: '1991-04-03' })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar fecha' })) })
    expect(updateBirthDate).toHaveBeenLastCalledWith('token-demo', 'patient-id', '1991-04-03', expect.any(AbortSignal))
    expect(screen.getByText('1991-04-03')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Fecha de nacimiento actualizada')
  })

  it('exige confirmación y conserva el perfil ante un conflicto de baja', async () => {
    await showDetail()
    fireEvent.click(screen.getByRole('button', { name: 'Dar de baja paciente' }))
    expect(remove).not.toHaveBeenCalled()
    remove.mockRejectedValueOnce(new ApiError('Tiene turnos pendientes', 'CONFLICT', 409))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar baja' })) })
    expect(screen.getByRole('alert').textContent).toContain('Tiene turnos pendientes')
    expect(screen.getByText('Activo')).toBeTruthy()
    remove.mockResolvedValueOnce(undefined)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirmar baja' })) })
    expect(screen.getByText('Inactivo')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Perfil de paciente dado de baja')
  })

  it('no ofrece edición ni baja al profesional que consulta un paciente', async () => {
    auth.roles = ['profesional']
    await showDetail()
    expect(screen.getByText('Ana')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Editar nombre' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Editar fecha de nacimiento' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Dar de baja paciente' })).toBeNull()
  })
})
