export function passwordError(password: string, confirmation: string): string | null {
  const length = [...password].length
  if (length < 10 || length > 128) return 'La contraseña debe tener entre 10 y 128 caracteres.'
  if (password !== confirmation) return 'Las contraseñas no coinciden.'
  return null
}
