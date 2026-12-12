import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { Login } from '../../src/auth/Login'

const signIn = vi.hoisted(() => vi.fn())
vi.mock('../../src/auth/session-context', () => ({
  useSession: () => ({ session: null, notice: '', signIn }),
}))

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  signIn.mockReset()
})

it('conecta el widget real con Google simulado, incluso con StrictMode', async () => {
  vi.stubEnv('VITE_API_MODE', 'database')
  vi.stubEnv('VITE_RECAPTCHA_ENABLED', 'true')
  vi.stubEnv('VITE_RECAPTCHA_SITE_KEY', 'clave-publica-ficticia')
  const callbacks: Array<(token: string) => void> = []
  const reset = vi.fn()
  const renderWidget = vi.fn((_element: HTMLElement, options: { sitekey: string; callback: (token: string) => void }) => {
    expect(options.sitekey).toBe('clave-publica-ficticia')
    callbacks.push(options.callback)
    return callbacks.length - 1
  })
  vi.stubGlobal('grecaptcha', { render: renderWidget, reset })
  signIn.mockRejectedValue(new Error('Error ficticio'))
  await act(async () => {
    render(<StrictMode><MemoryRouter><Login /></MemoryRouter></StrictMode>)
  })
  expect(renderWidget).toHaveBeenCalled()
  expect(screen.queryByText('Cargando verificación de seguridad…')).toBeNull()
  expect(screen.queryByText(/No se pudo cargar la verificación/)).toBeNull()
  fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'ana@ejemplo.invalid' } })
  fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave-ficticia' } })
  const callback = callbacks.at(-1)
  expect(callback).toBeDefined()
  act(() => { callback?.('captcha-ficticio') })
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ingresar' })) })
  expect(signIn).toHaveBeenCalledWith('ana@ejemplo.invalid', 'clave-ficticia', 'captcha-ficticio')
  expect(reset).toHaveBeenCalled()
  expect((screen.getByRole('button', { name: 'Ingresar' }) as HTMLButtonElement).disabled).toBe(true)
})
