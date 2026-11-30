import type { ProfileChanges, User } from '../api/auth'

export function passwordError(password: string, confirmation: string): string | null {
  const length = [...password].length
  if (length < 10 || length > 128) return 'La contraseña debe tener entre 10 y 128 caracteres.'
  if (password !== confirmation) return 'Las contraseñas no coinciden.'
  return null
}

export function profileChanges(user: User, values: { nombre: string; apellido: string; telefono: string }): ProfileChanges {
  const nombre = values.nombre.trim()
  const apellido = values.apellido.trim()
  const telefono = values.telefono.trim() || null
  return {
    ...(nombre !== user.nombre ? { nombre } : {}),
    ...(apellido !== user.apellido ? { apellido } : {}),
    ...(telefono !== (user.telefono || null) ? { telefono } : {}),
  }
}
