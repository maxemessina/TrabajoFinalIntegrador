
import { useEffect, useState } from 'react'
import type { User, Role } from '../api/auth'
import { listarUsuarios, obtenerUsuario, crearUsuario, editarUsuario, eliminarUsuario, reactivarUsuario, modificarRoles } from '../api/adminUsuarios'
import type { AltaUsuario, DatosUsuario, FiltrosUsuarios } from '../api/adminUsuarios'
import { useSession } from '../auth/session-context'
import { FormularioUsuario } from './FormularioUsuario'
import { exportarUsuariosPDF, exportarUsuariosXLSX } from './exportarAdministracion'

const rolesDisponibles: Role[] = [
    'paciente',
    'profesional',
    'administrador'
]

export function GestionUsuarios() {
    const { session } = useSession()
    const token = session?.token ?? ''
    const autorizado = session?.user.roles.includes('administrador') ?? false

    const [usuarios, setUsuarios] = useState<User[]>([])
    const [busqueda, setBusqueda] = useState('')
    const [busquedaDebounced, setBusquedaDebounced] = useState('')
    const [estado, setEstado] = useState<FiltrosUsuarios['estado']>()
    const [rol, setRol] = useState<Role>()
    const [orden, setOrden] = useState<'asc' | 'desc'>('asc')
    const [sortBy, setSortBy] = useState<FiltrosUsuarios['sortBy']>('apellido')
    const [pagina, setPagina] = useState(1)
    const [total, setTotal] = useState(0)
    const [totalPaginas, setTotalPaginas] = useState(1)
    const [cargando, setCargando] = useState(true)
    const [procesando, setProcesando] = useState(false)
    const [error, setError] = useState('')
    const [mensaje, setMensaje] = useState('')
    const [actualizacion, setActualizacion] = useState(0)

    const [formulario, setFormulario] = useState<'crear' | 'editar' | null>(null)
    const [seleccionado, setSeleccionado] = useState<User | null>(null)
    const [editandoRoles, setEditandoRoles] = useState(false)
    const [rolesSeleccionados, setRolesSeleccionados] = useState<Role[]>([])

    useEffect(() => {
        const temporizador = window.setTimeout(() => {
            setBusquedaDebounced(busqueda)
        }, 300)

        return () => window.clearTimeout(temporizador)
    }, [busqueda])

    useEffect(() => {
        if (!autorizado || !token) return

        const controller = new AbortController()

        async function cargar() {
            setCargando(true)
            setError('')

            try {
                const respuesta = await listarUsuarios({
                    q: busquedaDebounced.trim() || undefined,
                    estado,
                    rol,
                    page: pagina,
                    limit: 10,
                    sortBy,
                    order: orden
                }, token, controller.signal)

                if (!respuesta) {
                    throw new Error('No se recibieron los usuarios.')
                }

                if (!controller.signal.aborted) {
                    setUsuarios(respuesta.data)
                    setTotal(respuesta.meta.total)
                    setTotalPaginas(Math.max(1, respuesta.meta.totalPages))
                }
            } catch (error) {
                if (!controller.signal.aborted) {
                    setUsuarios([])
                    setTotal(0)
                    setTotalPaginas(1)
                    setError(error instanceof Error
                        ? error.message
                        : 'No se pudieron cargar los usuarios.')
                }
            } finally {
                if (!controller.signal.aborted) {
                    setCargando(false)
                }
            }
        }

        void cargar()

        return () => controller.abort()
    }, [token, autorizado, busquedaDebounced, estado, rol, pagina, sortBy, orden, actualizacion])

    function actualizarListado(texto: string) {
        setMensaje(texto)
        setError('')
        setActualizacion(valor => valor + 1)
    }

    function cerrarFormulario() {
        setFormulario(null)
        setSeleccionado(null)
    }

    async function consultarDetalle(usuario: User, editar = false) {
        setProcesando(true)
        setError('')
        setMensaje('')

        try {
            const respuesta = await obtenerUsuario(usuario.id, token)

            if (!respuesta) {
                throw new Error('No se encontró el usuario.')
            }

            setSeleccionado(respuesta.data)
            setEditandoRoles(false)
            setFormulario(editar ? 'editar' : null)
        } catch (error) {
            setError(error instanceof Error
                ? error.message
                : 'No se pudo consultar el usuario.')
        } finally {
            setProcesando(false)
        }
    }

    async function guardarNuevo(datos: AltaUsuario) {
        const respuesta = await crearUsuario(datos, token)

        if (!respuesta) {
            throw new Error('No se pudo confirmar el alta.')
        }

        cerrarFormulario()
        setPagina(1)
        actualizarListado('Usuario creado correctamente.')
    }

    async function guardarEdicion(datos: DatosUsuario) {
        if (!seleccionado) return

        const respuesta = await editarUsuario(seleccionado.id, datos, token)

        if (!respuesta) {
            throw new Error('No se pudo confirmar la modificación.')
        }

        cerrarFormulario()
        actualizarListado('Usuario actualizado correctamente.')
    }

    async function cambiarEstado(usuario: User) {
        const activar = usuario.estado === 'inactivo'
        const accion = activar ? 'reactivar' : 'desactivar'

        if (!window.confirm(
            `¿Confirmás ${accion} a ${usuario.nombre} ${usuario.apellido}?`
        )) return

        setProcesando(true)
        setError('')
        setMensaje('')

        try {
            if (activar) {
                const respuesta = await reactivarUsuario(usuario.id, token)

                if (!respuesta) {
                    throw new Error('No se pudo confirmar la reactivación.')
                }
            } else {
                await eliminarUsuario(usuario.id, token)
            }

            setSeleccionado(null)
            setFormulario(null)
            setEditandoRoles(false)
            setPagina(1)

            actualizarListado(activar
                ? 'Usuario reactivado correctamente.'
                : 'Usuario desactivado correctamente.')
        } catch (error) {
            setError(error instanceof Error
                ? error.message
                : 'No se pudo modificar el estado.')
        } finally {
            setProcesando(false)
        }
    }

    async function abrirRoles(usuario: User) {
        setProcesando(true)
        setError('')
        setMensaje('')

        try {
            const respuesta = await obtenerUsuario(usuario.id, token)

            if (!respuesta) {
                throw new Error('No se encontró el usuario.')
            }

            setSeleccionado(respuesta.data)
            setRolesSeleccionados([...respuesta.data.roles])
            setFormulario(null)
            setEditandoRoles(true)
        } catch (error) {
            setError(error instanceof Error
                ? error.message
                : 'No se pudieron consultar los roles.')
        } finally {
            setProcesando(false)
        }
    }

    function cambiarRol(valor: Role) {
        setRolesSeleccionados(actuales =>
            actuales.includes(valor)
                ? actuales.filter(actual => actual !== valor)
                : [...actuales, valor]
        )
    }

    async function guardarRoles() {
        if (!seleccionado) return

        if (seleccionado.estado === 'activo' && rolesSeleccionados.length === 0) {
            setError('Un usuario activo debe conservar al menos un rol.')
            return
        }

        if (!window.confirm('¿Confirmás la modificación de roles?')) return

        setProcesando(true)
        setError('')

        try {
            const respuesta = await modificarRoles(
                seleccionado.id,
                rolesSeleccionados,
                token
            )

            if (!respuesta) {
                throw new Error('No se pudo confirmar la modificación.')
            }

            setSeleccionado(null)
            setEditandoRoles(false)
            actualizarListado('Roles actualizados correctamente.')
        } catch (error) {
            setError(error instanceof Error
                ? error.message
                : 'No se pudieron modificar los roles.')
        } finally {
            setProcesando(false)
        }
    }

    function limpiarFiltros() {
        setBusqueda('')
        setEstado(undefined)
        setRol(undefined)
        setSortBy('apellido')
        setOrden('asc')
        setPagina(1)
    }

    async function exportarUsuarios(formato: 'pdf' | 'xlsx') {
        setError('')
        setMensaje('')

        try {
            const filtros: FiltrosUsuarios = {
                q: busquedaDebounced.trim() || undefined,
                estado,
                rol,
                sortBy,
                order: orden
            }

            if (formato === 'pdf') {
                await exportarUsuariosPDF(filtros, token)
            } else {
                await exportarUsuariosXLSX(filtros, token)
            }

            setMensaje('Reporte de usuarios generado correctamente.')
        } catch (error) {
            setError(error instanceof Error
                ? error.message
                : 'No se pudo generar el reporte.')
        }
    }

    if (!autorizado) {
        return (
            <section>
                <h1>Acceso restringido</h1>
                <p>Solo los administradores pueden gestionar usuarios.</p>
            </section>
        )
    }

    return (
        <section>
            <h1>Gestión de usuarios</h1>
            <p>Administrá las cuentas y los roles del portal.</p>

            {error && <p role="alert">{error}</p>}
            {mensaje && <p role="status">{mensaje}</p>}

            <button
                disabled={procesando}
                onClick={() => {
                    setSeleccionado(null)
                    setEditandoRoles(false)
                    setFormulario('crear')
                    setError('')
                    setMensaje('')
                }}
            >
                + Nuevo usuario
            </button>

            {formulario && (
                <FormularioUsuario
                    key={seleccionado?.id ?? 'nuevo'}
                    usuario={formulario === 'editar'
                        ? seleccionado ?? undefined
                        : undefined}
                    onCrear={guardarNuevo}
                    onEditar={guardarEdicion}
                    onCancelar={cerrarFormulario}
                />
            )}

            {seleccionado && !formulario && !editandoRoles && (
                <section className="admin-formulario">
                    <h2>Detalle del usuario</h2>

                    <p><strong>ID:</strong> {seleccionado.id}</p>
                    <p><strong>Nombre:</strong> {seleccionado.nombre} {seleccionado.apellido}</p>
                    <p><strong>Email:</strong> {seleccionado.email}</p>
                    <p><strong>Teléfono:</strong> {seleccionado.telefono ?? 'Sin informar'}</p>
                    <p><strong>Estado:</strong> {seleccionado.estado}</p>
                    <p><strong>Roles:</strong> {seleccionado.roles.join(', ') || 'Sin roles'}</p>
                    <p>
                        <strong>Fecha de alta:</strong>{' '}
                        {new Date(seleccionado.creado_en).toLocaleDateString('es-AR')}
                    </p>

                    <button onClick={() => setSeleccionado(null)}>
                        Cerrar
                    </button>
                </section>
            )}

            {seleccionado && editandoRoles && (
                <section className="admin-formulario">
                    <h2>Modificar roles</h2>
                    <p>{seleccionado.nombre} {seleccionado.apellido}</p>

                    {rolesDisponibles.map(valor => (
                        <label key={valor} className="admin-checkbox">
                            <input
                                type="checkbox"
                                checked={rolesSeleccionados.includes(valor)}
                                onChange={() => cambiarRol(valor)}
                                disabled={procesando}
                            />
                            {valor}
                        </label>
                    ))}

                    <p>El rol profesional requiere un perfil profesional asociado.</p>

                    <button onClick={guardarRoles} disabled={procesando}>
                        Guardar roles
                    </button>

                    <button
                        disabled={procesando}
                        onClick={() => {
                            setEditandoRoles(false)
                            setSeleccionado(null)
                        }}
                    >
                        Cancelar
                    </button>
                </section>
            )}

            <div className="usuarios-filtros">
                <label>
                    Buscar
                    <input
                        type="search"
                        placeholder="Nombre, apellido o email"
                        value={busqueda}
                        maxLength={100}
                        onChange={event => {
                            setBusqueda(event.target.value)
                            setPagina(1)
                        }}
                    />
                </label>

                <label>
                    Estado
                    <select
                        value={estado ?? ''}
                        onChange={event => {
                            setEstado(
                                (event.target.value || undefined) as FiltrosUsuarios['estado']
                            )
                            setPagina(1)
                        }}
                    >
                        <option value="">Todos</option>
                        <option value="activo">Activos</option>
                        <option value="inactivo">Inactivos</option>
                    </select>
                </label>

                <label>
                    Rol
                    <select
                        value={rol ?? ''}
                        onChange={event => {
                            setRol((event.target.value || undefined) as Role | undefined)
                            setPagina(1)
                        }}
                    >
                        <option value="">Todos</option>
                        {rolesDisponibles.map(valor => (
                            <option key={valor} value={valor}>
                                {valor}
                            </option>
                        ))}
                    </select>
                </label>

                <label>
                    Ordenar por
                    <select
                        value={sortBy}
                        onChange={event => {
                            setSortBy(event.target.value as FiltrosUsuarios['sortBy'])
                            setPagina(1)
                        }}
                    >
                        <option value="apellido">Apellido</option>
                        <option value="nombre">Nombre</option>
                        <option value="email">Email</option>
                        <option value="creado_en">Fecha de alta</option>
                    </select>
                </label>

                <label>
                    Orden
                    <select
                        value={orden}
                        onChange={event => {
                            setOrden(event.target.value as 'asc' | 'desc')
                            setPagina(1)
                        }}
                    >
                        <option value="asc">Ascendente</option>
                        <option value="desc">Descendente</option>
                    </select>
                </label>

                <button onClick={limpiarFiltros}>
                    Limpiar filtros
                </button>

                <button
                    disabled={cargando || procesando}
                    onClick={() => void exportarUsuarios('pdf')}
                >
                    Exportar PDF
                </button>

                <button
                    disabled={cargando || procesando}
                    onClick={() => void exportarUsuarios('xlsx')}
                >
                    Exportar Excel
                </button>
            </div>

            {cargando ? (
                <p role="status">Cargando usuarios...</p>
            ) : (
                <>
                    <p>Total de usuarios: {total}</p>

                    {usuarios.length === 0 ? (
                        <p>No hay usuarios para mostrar.</p>
                    ) : (
                        <div className="usuarios-tabla-contenedor">
                            <table className="usuarios-tabla">
                                <thead>
                                    <tr>
                                        <th>Nombre y apellido</th>
                                        <th>Email</th>
                                        <th>Roles</th>
                                        <th>Estado</th>
                                        <th>Acciones</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {usuarios.map(usuario => (
                                        <tr key={usuario.id}>
                                            <td>{usuario.nombre} {usuario.apellido}</td>
                                            <td>{usuario.email}</td>
                                            <td>{usuario.roles.join(', ') || 'Sin roles'}</td>
                                            <td>{usuario.estado}</td>
                                            <td>
                                                <div className="usuarios-acciones">
                                                    <button disabled={procesando} onClick={() => consultarDetalle(usuario)}>
                                                        Ver
                                                    </button>
                                                    <button disabled={procesando} onClick={() => consultarDetalle(usuario, true)}>
                                                        Editar
                                                    </button>
                                                    <button disabled={procesando} onClick={() => abrirRoles(usuario)}>
                                                        Roles
                                                    </button>
                                                    <button disabled={procesando} onClick={() => cambiarEstado(usuario)}>
                                                        {usuario.estado === 'activo'
                                                            ? 'Desactivar'
                                                            : 'Reactivar'}
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    <div className="usuarios-paginacion">
                        <button
                            aria-label="Página anterior"
                            disabled={pagina <= 1}
                            onClick={() => setPagina(valor => valor - 1)}
                        >
                            ❮
                        </button>

                        <span>Página {pagina} de {totalPaginas}</span>

                        <button
                            aria-label="Página siguiente"
                            disabled={pagina >= totalPaginas}
                            onClick={() => setPagina(valor => valor + 1)}
                        >
                            ❯
                        </button>
                    </div>
                </>
            )}
        </section>
    )
}
