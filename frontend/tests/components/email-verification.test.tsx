import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Register } from '../../src/auth/Register'
import { VerifyEmail } from '../../src/auth/VerifyEmail'
import { ApiError } from '../../src/api/client'

const mocks = vi.hoisted(() => ({ register: vi.fn(), verify: vi.fn(), resend: vi.fn(), reset: vi.fn() }))
vi.mock('../../src/api/auth', () => ({
  register: mocks.register, verifyEmail: mocks.verify, resendVerification: mocks.resend,
}))
vi.mock('react-google-recaptcha', async () => {
  const React = await import('react')
  const Captcha = React.forwardRef<{ reset: () => void }, { onChange: (token: string | null) => void }>(
    (props, ref) => {
      React.useImperativeHandle(ref, () => ({ reset: mocks.reset }))
      return <button type="button" onClick={() => props.onChange('captcha-ficticio')}>Completar CAPTCHA</button>
    },
  )
  return { default: Captcha }
})

beforeEach(() => {
  vi.stubEnv('VITE_API_MODE', 'database')
  vi.stubEnv('VITE_RECAPTCHA_ENABLED', 'true')
  vi.stubEnv('VITE_RECAPTCHA_SITE_KEY', 'clave-publica')
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

it('informa el fallo de envío de registro y ofrece verificar o solicitar otro código', async () => {
  mocks.register.mockResolvedValue({ verificacion: { correo_aceptado: false } })
  render(<MemoryRouter><Register /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana' } })
  fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Ejemplo' } })
  fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'ana@ejemplo.invalid' } })
  fireEvent.change(screen.getByLabelText('Contraseña', { exact: true }), { target: { value: 'clave-ficticia' } })
  fireEvent.change(screen.getByLabelText('Confirmar contraseña'), { target: { value: 'clave-ficticia' } })
  fireEvent.click(screen.getByRole('button', { name: 'Completar CAPTCHA' }))
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' })) })
  expect(screen.getByRole('status').textContent).toContain('No se pudo enviar')
  expect(screen.getByRole('link', { name: 'Ingresar código o solicitar otro' }).getAttribute('href')).toBe('/verificar-correo')
})

it('exige CAPTCHA para reenviar y lo reinicia incluso si falla la petición', async () => {
  mocks.resend.mockRejectedValue(new ApiError('No disponible', 'SERVICE_UNAVAILABLE', 503))
  render(<MemoryRouter initialEntries={[{ pathname: '/verificar-correo', state: { email: 'ana@ejemplo.invalid' } }]}><VerifyEmail /></MemoryRouter>)
  const button = screen.getByRole('button', { name: 'Solicitar código' }) as HTMLButtonElement
  expect(button.disabled).toBe(true)
  fireEvent.click(screen.getByRole('button', { name: 'Completar CAPTCHA' }))
  await act(async () => { fireEvent.click(button) })
  expect(mocks.resend).toHaveBeenCalledWith('ana@ejemplo.invalid', 'captcha-ficticio')
  expect(mocks.reset).toHaveBeenCalledOnce()
  expect(button.disabled).toBe(true)
  expect(screen.getByRole('alert').textContent).toContain('No disponible')
})

it('permite corregir un código rechazado y confirma la verificación', async () => {
  mocks.verify.mockRejectedValueOnce(new ApiError('Código inválido o expirado', 'VALIDATION_ERROR', 400))
    .mockResolvedValueOnce('Correo verificado.')
  render(<MemoryRouter initialEntries={[{ pathname: '/verificar-correo', state: { profesional: 'profesional-demo' } }]}><VerifyEmail /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Código de verificación'), { target: { value: 'codigo-ficticio' } })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Verificar correo' })) })
  expect(screen.getByRole('alert').textContent).toContain('inválido o expirado')
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Verificar correo' })) })
  expect(mocks.verify).toHaveBeenCalledWith('codigo-ficticio')
  expect(screen.getByRole('status').textContent).toBe('Correo verificado.')
  expect(screen.getByRole('link', { name: 'Ir a iniciar sesión' }).getAttribute('href')).toBe('/login?profesional=profesional-demo')
})
