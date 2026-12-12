import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { ResetPassword } from '../../src/auth/Recovery'

const reset = vi.hoisted(() => vi.fn())
vi.mock('../../src/api/auth', () => ({ resetPassword: reset }))

afterEach(() => {
  cleanup()
  reset.mockReset()
})

it('permite ingresar el código recibido y restablecer la contraseña', async () => {
  reset.mockResolvedValue('Contraseña actualizada.')
  render(<MemoryRouter><ResetPassword /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Código de recuperación'), { target: { value: 'codigo-ficticio' } })
  fireEvent.change(screen.getByLabelText('Nueva contraseña'), { target: { value: 'nueva-clave-ficticia' } })
  fireEvent.change(screen.getByLabelText('Confirmar contraseña'), { target: { value: 'nueva-clave-ficticia' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Restablecer contraseña' })) })
  expect(reset).toHaveBeenCalledWith('codigo-ficticio', 'nueva-clave-ficticia')
  expect(screen.getByRole('status').textContent).toBe('Contraseña actualizada.')
})
