
import { useState } from 'react'
import type { FormEvent } from 'react'
import type { User, Role } from '../api/auth'
import type { AltaUsuario, DatosUsuario } from '../api/adminUsuarios'

type Props = {
    usuario?: User
    onCrear: (datos: AltaUsuario) => Promise<void>
    onEditar: (datos: DatosUsuario) => Promise<void>
    onCancelar: () => void
}

export function FormularioUsuario({
    usuario,
    onCrear,
    onEditar,
    onCancelar
}: Props) {
    const [nombre, setNombre] = useState(usuario?.nombre ?? '')
    const [apellido, setApellido] = useState(usuario?.apellido ?? '')
    const [email, setEmail] = useState(usuario?.email ?? '')
    const [telefono, setTelefono] = useState(usuario?.telefono ?? '')
    const [password, setPassword] = useState('')
    const [fechaNacimiento, setFechaNacimiento] = useState('')
    const [roles, setRoles] = useState<Role[]>(['paciente'])
    const [guardando, setGuardando] = useState(false)
    const [error, setError] = useState('')

    function cambiarRol(rol: Role) {
        setRoles(actuales =>
            actuales.includes(rol)
                ? actuales.filter(actual => actual !== rol)
                : [...actuales, rol]
        )
    }

    async function guardar(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setError('')

        if (!nombre.trim() || !apellido.trim()) {
            setError('El nombre y el apellido son obligatorios.')
            return
        }

        if (!usuario && roles.length === 0) {
            setError('Seleccioná al menos un rol.')
            return
        }

        setGuardando(true)

        try {
            if (usuario) {
                const cambios: DatosUsuario = {}

                if (nombre.trim() !== usuario.nombre) {
                    cambios.nombre = nombre.trim()
                }

                if (apellido.trim() !== usuario.apellido) {
                    cambios.apellido = apellido.trim()
                }

                if ((telefono.trim() || null) !== usuario.telefono) {
                    cambios.telefono = telefono.trim() || null
                }

                if (Object.keys(cambios).length === 0) {
                    onCancelar()
                    return
                }

                await onEditar(cambios)
            } else {
                const datos: AltaUsuario = {
                    nombre: nombre.trim(),
                    apellido: apellido.trim(),
                    email: email.trim(),
                    password,
                    roles
                }

                if (telefono.trim()) {
                    datos.telefono = telefono.trim()
                }

                if (roles.includes('paciente') && fechaNacimiento) {
                    datos.fecha_nacimiento = fechaNacimiento
                }

                await onCrear(datos)
            }
        } catch (error) {
            setError(
                error instanceof Error
                    ? error.message
                    : 'No se pudo guardar el usuario.'
            )
        } finally {
            setGuardando(false)
        }
    }

    return (
        <form className="admin-formulario" onSubmit={guardar}>
            <h2>{usuario ? 'Editar usuario' : 'Nuevo usuario'}</h2>

            {error && <p role="alert">{error}</p>}

            <fieldset disabled={guardando}>
                <label>
                    Nombre
                    <input
                        value={nombre}
                        onChange={event => setNombre(event.target.value)}
                        required
                    />
                </label>

                <label>
                    Apellido
                    <input
                        value={apellido}
                        onChange={event => setApellido(event.target.value)}
                        required
                    />
                </label>

                <label>
                    Correo electrónico
                    <input
                        type="email"
                        value={email}
                        onChange={event => setEmail(event.target.value)}
                        disabled={!!usuario}
                        required
                    />
                </label>

                <label>
                    Teléfono
                    <input
                        type="tel"
                        value={telefono}
                        onChange={event => setTelefono(event.target.value)}
                    />
                </label>

                {!usuario && (
                    <>
                        <label>
                            Contraseña
                            <input
                                type="password"
                                value={password}
                                onChange={event => setPassword(event.target.value)}
                                autoComplete="new-password"
                                required
                            />
                        </label>

                        <div>
                            <h3>Roles</h3>

                            <label className="admin-checkbox">
                                <input
                                    type="checkbox"
                                    checked={roles.includes('paciente')}
                                    onChange={() => cambiarRol('paciente')}
                                />
                                Paciente
                            </label>

                            <label className="admin-checkbox">
                                <input
                                    type="checkbox"
                                    checked={roles.includes('administrador')}
                                    onChange={() => cambiarRol('administrador')}
                                />
                                Administrador
                            </label>

                            <p>
                                El rol profesional requiere crear
                                previamente un perfil profesional.
                            </p>
                        </div>

                        {roles.includes('paciente') && (
                            <label>
                                Fecha de nacimiento
                                <input
                                    type="date"
                                    value={fechaNacimiento}
                                    onChange={event => setFechaNacimiento(event.target.value)}
                                />
                            </label>
                        )}
                    </>
                )}
            </fieldset>

            <button type="submit" disabled={guardando}>
                {guardando ? 'Guardando...' : 'Guardar'}
            </button>

            <button
                type="button"
                onClick={onCancelar}
                disabled={guardando}
            >
                Cancelar
            </button>
        </form>
    )
}
