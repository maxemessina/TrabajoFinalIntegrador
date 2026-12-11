import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../src/api/client'
import { Login } from '../../src/auth/Login'
import { Register } from '../../src/auth/Register'
import { readRecaptchaSettings } from '../../src/auth/recaptcha'

const mocks = vi.hoisted(() => ({ signIn: vi.fn(), register: vi.fn(), reset: vi.fn() }))
vi.mock('../../src/auth/session-context', () => ({
  useSession: () => ({ session: null, notice: '', signIn: mocks.signIn }),
}))
vi.mock('../../src/api/auth', () => ({ register: mocks.register }))
vi.mock('react-google-recaptcha', async () => {
  const React = await import('react')
  const FakeCaptcha = React.forwardRef<{
    reset: () => void
    getWidgetId: () => number
  }, {
    onChange: (token: string | null) => void
    onExpired: () => void
    onErrored: () => void
    asyncScriptOnLoad: () => void
  }>((props, ref) => {
    React.useImperativeHandle(ref, () => ({ reset: mocks.reset, getWidgetId: () => 1 }))
    return (
      <div>
        <button type="button" onClick={props.asyncScriptOnLoad}>Cargar CAPTCHA</button>
        <button type="button" onClick={() => props.onChange('captcha-ficticio')}>Completar CAPTCHA</button>
        <button type="button" onClick={props.onExpired}>Expirar CAPTCHA</button>
        <button type="button" onClick={props.onErrored}>Error CAPTCHA</button>
      </div>
    )
  })
  return { default: FakeCaptcha }
})

function renderPage(page: React.ReactNode) {
  return render(<MemoryRouter>{page}</MemoryRouter>)
}

describe('reCAPTCHA en identidad', () => {
  beforeEach(() => {
    mocks.signIn.mockReset()
    mocks.register.mockReset()
    mocks.reset.mockReset()
    vi.stubEnv('VITE_API_MODE', 'database')
    vi.stubEnv('VITE_RECAPTCHA_ENABLED', 'true')
    vi.stubEnv('VITE_RECAPTCHA_SITE_KEY', 'clave-publica-ficticia')
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it('conserva el prototipo sin CAPTCHA cuando está desactivado', async () => {
    vi.stubEnv('VITE_API_MODE', 'mock')
    vi.stubEnv('VITE_RECAPTCHA_ENABLED', 'false')
    mocks.signIn.mockResolvedValue(undefined)
    renderPage(<Login />)
    expect(screen.queryByText('Completar CAPTCHA')).toBeNull()
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'ana@ejemplo.invalid' } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave-ficticia' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ingresar' })) })
    expect(mocks.signIn).toHaveBeenCalledWith('ana@ejemplo.invalid', 'clave-ficticia', undefined)
  })

  it('bloquea configuraciones incompletas sin simular éxito', () => {
    vi.stubEnv('VITE_RECAPTCHA_SITE_KEY', '')
    renderPage(<Login />)
    expect(screen.getByRole('alert').textContent).toContain('clave pública')
    expect((screen.getByRole('button', { name: 'Ingresar' }) as HTMLButtonElement).disabled).toBe(true)
    expect(mocks.signIn).not.toHaveBeenCalled()
    expect(readRecaptchaSettings({ VITE_API_MODE: 'mock', VITE_RECAPTCHA_ENABLED: 'true' })).toMatchObject({ enabled: true, error: expect.any(String) })
    expect(readRecaptchaSettings({ VITE_RECAPTCHA_ENABLED: '' })).toMatchObject({ enabled: true, error: expect.any(String) })
  })

  it('requiere CAPTCHA para login y lo reinicia después de un error del servidor', async () => {
    mocks.signIn.mockRejectedValue(new ApiError('Credenciales inválidas', 'UNAUTHENTICATED', 401))
    renderPage(<Login />)
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'ana@ejemplo.invalid' } })
    fireEvent.change(screen.getByLabelText('Contraseña'), { target: { value: 'clave-ficticia' } })
    expect((screen.getByRole('button', { name: 'Ingresar' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Cargar CAPTCHA' }))
    fireEvent.click(screen.getByRole('button', { name: 'Completar CAPTCHA' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ingresar' })) })
    expect(mocks.signIn).toHaveBeenCalledWith('ana@ejemplo.invalid', 'clave-ficticia', 'captcha-ficticio')
    expect(mocks.reset).toHaveBeenCalledOnce()
    expect(screen.getByRole('alert').textContent).toContain('Credenciales inválidas')
    expect((screen.getByRole('button', { name: 'Ingresar' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('envía CAPTCHA en registro y exige uno nuevo tras fallar', async () => {
    mocks.register.mockRejectedValue(new ApiError('No se pudo registrar', 'SERVICE_UNAVAILABLE', 503))
    renderPage(<Register />)
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Ana' } })
    fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Ejemplo' } })
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'ana@ejemplo.invalid' } })
    fireEvent.change(screen.getByLabelText('Contraseña', { exact: true }), { target: { value: 'clave-ficticia' } })
    fireEvent.change(screen.getByLabelText('Confirmar contraseña'), { target: { value: 'clave-ficticia' } })
    const submit = screen.getByRole('button', { name: 'Crear cuenta' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Completar CAPTCHA' }))
    await act(async () => { fireEvent.click(submit) })
    expect(mocks.register).toHaveBeenCalledWith(expect.objectContaining({ captcha_token: 'captcha-ficticio' }))
    expect(mocks.reset).toHaveBeenCalledOnce()
    expect(submit.disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('No se pudo registrar')
  })

  it('deshabilita el envío cuando el desafío expira o falla', () => {
    renderPage(<Login />)
    fireEvent.click(screen.getByRole('button', { name: 'Completar CAPTCHA' }))
    fireEvent.click(screen.getByRole('button', { name: 'Expirar CAPTCHA' }))
    expect((screen.getByRole('button', { name: 'Ingresar' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Completar CAPTCHA' }))
    fireEvent.click(screen.getByRole('button', { name: 'Error CAPTCHA' }))
    expect(screen.getByRole('alert').textContent).toContain('No se pudo cargar')
    expect((screen.getByRole('button', { name: 'Ingresar' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('informa si el script del desafío no termina de cargar', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    renderPage(<Login />)
    act(() => { vi.advanceTimersByTime(10000) })
    expect(screen.getByRole('alert').textContent).toContain('No se pudo cargar')
    expect((screen.getByRole('button', { name: 'Ingresar' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
