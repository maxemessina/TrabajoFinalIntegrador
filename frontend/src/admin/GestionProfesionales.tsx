
import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useSession } from '../auth/session-context'
import { listarProfesionalesAdmin, obtenerProfesionalAdmin, crearProfesional, editarProfesional, eliminarProfesional, obtenerUsuariosDisponibles } from '../api/adminProfesionales'
import { listarCatalogos } from '../api/adminCatalogos'
import { FormularioProfesional } from './FormularioProfesional'
import { GestionTrabajos } from './GestionTrabajos'
import type { ProfesionalAdmin, DatosProfesional, UsuarioDisponible } from '../api/adminProfesionales'
import type { TipoCatalogo } from '../api/adminCatalogos'
import type { Catalogo } from '../api/profesionales'

async function cargarCatalogos(tipo: TipoCatalogo, token: string, signal?: AbortSignal) {
    const elementos: Catalogo[] = []
    let pagina = 1
    let totalPaginas: number

    do {
        const resultado = await listarCatalogos(tipo, token, pagina, '', '', 'asc', signal)

        if (!resultado) {
            throw new Error('No se pudo cargar el catálogo.')
        }

        elementos.push(...resultado.data)
        totalPaginas = resultado.meta.totalPages
        pagina++
    } while (pagina <= totalPaginas)

    return elementos
}

export function GestionProfesionales() {
    const { session } = useSession()
    const token = session?.token ?? ''
    const administrador = session?.user.roles.includes('administrador') ?? false

    const [profesionales, setProfesionales] = useState<ProfesionalAdmin[]>([])
    const [usuarios, setUsuarios] = useState<UsuarioDisponible[]>([])
    const [busqueda, setBusqueda] = useState('')
    const [busquedaDebounced, setBusquedaDebounced] = useState('')
    const [especialidades, setEspecialidades] = useState<Catalogo[]>([])
    const [zona, setZona] = useState('')
    const [zonas, setZonas] = useState<Catalogo[]>([])
    const [especialidad, setEspecialidad] = useState('')
    const [visibilidad, setVisibilidad] = useState('')
    const [orden, setOrden] = useState<'asc' | 'desc'>('asc')
    const [pagina, setPagina] = useState(1)
    const [total, setTotal] = useState(0)
    const [totalPaginas, setTotalPaginas] = useState(0)
    const [revision, setRevision] = useState(0)

    const [editando, setEditando] = useState<ProfesionalAdmin | null>(null)
    const [mostrarFormulario, setMostrarFormulario] = useState(false)
    const [trabajosId, setTrabajosId] = useState<string | null>(null)

    const [cargando, setCargando] = useState(true)
    const [guardando, setGuardando] = useState(false)
    const [cargandoCatalogos, setCargandoCatalogos] = useState(true)
    const [errorCatalogos, setErrorCatalogos] = useState('')
    const [error, setError] = useState('')
    const [mensaje, setMensaje] = useState('')

    useEffect(() => {
        if (!administrador || !token) return

        const controller = new AbortController()

        Promise.all([
            cargarCatalogos('zonas', token, controller.signal),
            cargarCatalogos('especialidades', token, controller.signal)
        ])
            .then(([zonas, especialidades]) => {
                if (controller.signal.aborted) return

                setZonas(zonas)
                setEspecialidades(especialidades)
            })
            .catch(error => {
                if (!controller.signal.aborted) {
                    setErrorCatalogos(error instanceof Error ? error.message : 'Error al cargar catálogos.')
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setCargandoCatalogos(false)
                }
            })

        return () => controller.abort()
    }, [administrador, token])

    useEffect(() => {
        const timeout = setTimeout(() => {
            setBusquedaDebounced(busqueda)
        }, 300)

        return () => clearTimeout(timeout)
    }, [busqueda])

    useEffect(() => {
        if (!administrador || !token) return

        const controller = new AbortController()

        listarProfesionalesAdmin({
            q: busquedaDebounced.trim(),
            zona_id: zona,
            especialidad_id: especialidad,
            visible: visibilidad,
            page: pagina,
            limit: 10,
            sortBy: 'apellido',
            order: orden
        }, token, controller.signal)
            .then(resultado => {
                if (controller.signal.aborted) return

                if (resultado) {
                    setProfesionales(resultado.data)
                    setTotal(resultado.meta.total)
                    setTotalPaginas(resultado.meta.totalPages)
                }
            })
            .catch(error => {
                if (!controller.signal.aborted) {
                    setError(error instanceof Error ? error.message : 'Error al cargar profesionales.')
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setCargando(false)
                }
            })

        return () => controller.abort()
    }, [administrador, token, busquedaDebounced, zona, especialidad, visibilidad, pagina, orden, revision])
    function prepararConsulta() {
        setCargando(true)
        setError('')
    }

    function actualizar() {
        prepararConsulta()
        setPagina(1)
        setRevision(valor => valor + 1)
    }

    async function nuevo() {
        setGuardando(true)
        setError('')
        setMensaje('')
        setMostrarFormulario(false)
        setTrabajosId(null)

        try {
            const disponibles = await obtenerUsuariosDisponibles(token)
            const ocupados = new Set<string>()

            let paginaActual = 1
            let cantidadPaginas: number

            do {
                const resultado = await listarProfesionalesAdmin({
                    page: paginaActual,
                    limit: 10
                }, token)

                if (!resultado) {
                    throw new Error('No se pudieron consultar los perfiles existentes.')
                }

                resultado.data.forEach(p => ocupados.add(p.usuario_id))
                cantidadPaginas = resultado.meta.totalPages
                paginaActual++
            } while (paginaActual <= cantidadPaginas)

            const libres = disponibles.filter(usuario => !ocupados.has(usuario.id))

            if (libres.length === 0) {
                throw new Error('No hay usuarios activos sin perfil profesional.')
            }

            setUsuarios(libres)
            setEditando(null)
            setMostrarFormulario(true)
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Error al cargar usuarios.')
        } finally {
            setGuardando(false)
        }
    }

    async function editar(id: string) {
        setGuardando(true)
        setError('')
        setMensaje('')
        setMostrarFormulario(false)
        setTrabajosId(null)

        try {
            const resultado = await obtenerProfesionalAdmin(id, token)

            if (!resultado) {
                throw new Error('Profesional no encontrado.')
            }

            setEditando(resultado.data)
            setMostrarFormulario(true)
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Error al consultar.')
        } finally {
            setGuardando(false)
        }
    }

    async function guardar(datos: DatosProfesional, usuarioId: string) {
        if (!window.confirm('¿Confirmás guardar el perfil profesional?')) return

        setGuardando(true)
        setError('')
        setMensaje('')

        try {
            if (editando) {
                await editarProfesional(editando.id, datos, token)
            } else {
                await crearProfesional({
                    ...datos,
                    usuario_id: usuarioId
                }, token)
            }

            setMensaje('Profesional guardado correctamente.')
            setMostrarFormulario(false)
            actualizar()
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Error al guardar.')
        } finally {
            setGuardando(false)
        }
    }

    async function ocultar(id: string) {
        if (!window.confirm('¿Confirmás ocultar este perfil del directorio?')) return

        setGuardando(true)
        setError('')
        setMensaje('')

        try {
            await eliminarProfesional(id, token)
            setMensaje('Perfil ocultado correctamente.')
            setMostrarFormulario(false)
            setTrabajosId(null)
            actualizar()
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Error al ocultar.')
        } finally {
            setGuardando(false)
        }
    }

    if (!session) {
        return <Navigate to="/login" replace />
    }

    if (!administrador) {
        return (
            <section className="content">
                <h1>Acceso restringido</h1>
                <p role="alert">No tenés permisos de administrador.</p>
            </section>
        )
    }

    return (
        <section className="content">
            <h1>Gestión de profesionales</h1>

            <div className="directorio-filtros">
                <label>
                    Buscar profesional
                    <input
                        type="search"
                        placeholder="Nombre o apellido"
                        value={busqueda}
                        onChange={e => {
                            prepararConsulta()
                            setBusqueda(e.target.value)
                            setPagina(1)
                        }}
                    />
                </label>

                <label>
                    Zona
                    <select
                        value={zona}
                        onChange={e => {
                            prepararConsulta()
                            setZona(e.target.value)
                            setPagina(1)
                        }}
                    >
                        <option value="">Todas las zonas</option>

                        {zonas.map(z => (
                            <option key={z.id} value={z.id}>{z.nombre}</option>
                        ))}
                    </select>
                </label>

                <label>
                    Especialidad
                    <select
                        value={especialidad}
                        onChange={e => {
                            prepararConsulta()
                            setEspecialidad(e.target.value)
                            setPagina(1)
                        }}
                    >
                        <option value="">Todas las especialidades</option>

                        {especialidades.map(e => (
                            <option key={e.id} value={e.id}>{e.nombre}</option>
                        ))}
                    </select>
                </label>

                <label>
                    Visibilidad
                    <select
                        value={visibilidad}
                        onChange={e => {
                            prepararConsulta()
                            setVisibilidad(e.target.value)
                            setPagina(1)
                        }}
                    >
                        <option value="">Todos</option>
                        <option value="true">Visibles</option>
                        <option value="false">Ocultos</option>
                    </select>
                </label>

                <label>
                    Orden por apellido
                    <select
                        value={orden}
                        onChange={e => {
                            prepararConsulta()
                            setOrden(e.target.value as 'asc' | 'desc')
                            setPagina(1)
                        }}
                    >
                        <option value="asc">A - Z</option>
                        <option value="desc">Z - A</option>
                    </select>
                </label>

                <button
                    type="button"
                    onClick={nuevo}
                    disabled={guardando || cargandoCatalogos || !!errorCatalogos}
                >
                    Nuevo profesional
                </button>
            </div>

            {errorCatalogos && <p role="alert">{errorCatalogos}</p>}
            {error && <p role="alert">{error}</p>}
            {mensaje && <p role="status">{mensaje}</p>}

            {mostrarFormulario && (
                <FormularioProfesional
                    key={editando?.id ?? 'nuevo'}
                    profesional={editando}
                    usuarios={usuarios}
                    zonas={zonas}
                    especialidades={especialidades}
                    guardando={guardando}
                    onGuardar={guardar}
                    onCancelar={() => setMostrarFormulario(false)}
                />
            )}

            {trabajosId && (
                <GestionTrabajos
                    key={trabajosId}
                    profesionalId={trabajosId}
                    token={token}
                    onCerrar={() => setTrabajosId(null)}
                />
            )}

            {cargando ? (
                <p role="status">Cargando profesionales...</p>
            ) : (
                <>
                    <p>Total de profesionales: {total}</p>

                    {profesionales.length === 0 ? (
                        <p>No se encontraron profesionales.</p>
                    ) : (
                        <div className="admin-tabla-contenedor">
                            <table className="admin-tabla">
                                <thead>
                                    <tr>
                                        <th>Profesional</th>
                                        <th>Matrícula</th>
                                        <th>Zona</th>
                                        <th>Visibilidad</th>
                                        <th>Acciones</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {profesionales.map(p => (
                                        <tr key={p.id}>
                                            <td>{p.nombre} {p.apellido}</td>
                                            <td>{p.matricula}</td>

                                            <td>
                                                {zonas.find(z => z.id === p.zona_id)?.nombre ?? 'No informada'}
                                            </td>

                                            <td>{p.visible ? 'Visible' : 'Oculto'}</td>

                                            <td>
                                                <div className="admin-acciones">
                                                    <button
                                                        type="button"
                                                        disabled={guardando || cargandoCatalogos || !!errorCatalogos}
                                                        onClick={() => editar(p.id)}
                                                    >
                                                        Editar
                                                    </button>

                                                    <button
                                                        type="button"
                                                        disabled={guardando}
                                                        onClick={() => {
                                                            setMostrarFormulario(false)
                                                            setTrabajosId(p.id)
                                                        }}
                                                    >
                                                        Trabajos
                                                    </button>

                                                    <button
                                                        type="button"
                                                        disabled={guardando || !p.visible}
                                                        onClick={() => ocultar(p.id)}
                                                    >
                                                        Ocultar
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {totalPaginas > 0 && (
                        <div className="directorio-paginacion">
                            <button
                                type="button"
                                aria-label="Página anterior"
                                disabled={pagina <= 1}
                                onClick={() => {
                                    prepararConsulta()
                                    setPagina(pagina - 1)
                                }}
                            >
                                ❮
                            </button>

                            <span>Página {pagina} de {totalPaginas}</span>

                            <button
                                type="button"
                                aria-label="Página siguiente"
                                disabled={pagina >= totalPaginas}
                                onClick={() => {
                                    prepararConsulta()
                                    setPagina(pagina + 1)
                                }}
                            >
                                ❯
                            </button>
                        </div>
                    )}
                </>
            )}
        </section>
    )
}
