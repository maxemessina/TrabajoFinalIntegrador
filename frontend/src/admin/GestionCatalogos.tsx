
import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useSession } from '../auth/session-context'
import { listarCatalogos, obtenerCatalogo, crearCatalogo, editarCatalogo, eliminarCatalogo } from '../api/adminCatalogos'
import type { TipoCatalogo, DatosCatalogo } from '../api/adminCatalogos'
import type { Catalogo } from '../api/profesionales'
import { exportarCatalogosPDF, exportarCatalogosXLSX } from './exportarAdministracion'

export function GestionCatalogos({ tipo }: { tipo: TipoCatalogo }) {
    const { session } = useSession()
    const token = session?.token ?? ''
    const administrador = session?.user.roles.includes('administrador') ?? false

    const esZona = tipo === 'zonas'

    const [elementos, setElementos] = useState<Catalogo[]>([])
    const [busqueda, setBusqueda] = useState('')
    const [busquedaDebounced, setBusquedaDebounced] = useState('')
    const [estado, setEstado] = useState('')
    const [orden, setOrden] = useState('asc')
    const [pagina, setPagina] = useState(1)
    const [total, setTotal] = useState(0)
    const [totalPaginas, setTotalPaginas] = useState(0)
    const [revision, setRevision] = useState(0)

    const [editando, setEditando] = useState<string | null>(null)
    const [mostrarFormulario, setMostrarFormulario] = useState(false)
    const [nombre, setNombre] = useState('')
    const [provincia, setProvincia] = useState('')
    const [activa, setActiva] = useState(true)

    const [cargando, setCargando] = useState(true)
    const [guardando, setGuardando] = useState(false)
    const [error, setError] = useState('')
    const [mensaje, setMensaje] = useState('')

    useEffect(() => {
        const temporizador = window.setTimeout(() => {
            setBusquedaDebounced(busqueda)
        }, 300)

        return () => window.clearTimeout(temporizador)
    }, [busqueda])

    useEffect(() => {
        if (!administrador || !token) return

        const controller = new AbortController()

        listarCatalogos(
            tipo,
            token,
            pagina,
            busquedaDebounced,
            estado,
            orden,
            controller.signal
        )
            .then(resultado => {
                if (controller.signal.aborted) return

                if (resultado) {
                    setElementos(resultado.data)
                    setTotal(resultado.meta.total)
                    setTotalPaginas(resultado.meta.totalPages)
                }
            })
            .catch(error => {
                if (!controller.signal.aborted) {
                    setError(
                        error instanceof Error
                            ? error.message
                            : 'No se pudo cargar el listado.'
                    )
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setCargando(false)
                }
            })

        return () => controller.abort()
    }, [tipo, token, administrador, pagina, busquedaDebounced, estado, orden, revision])

    function prepararConsulta() {
        setCargando(true)
        setError('')
    }

    function actualizarListado() {
        prepararConsulta()
        setPagina(1)
        setRevision(valor => valor + 1)
    }

    async function exportarCatalogo(formato: 'pdf' | 'xlsx') {
        setError('')
        setMensaje('')

        try {
            if (formato === 'pdf') {
                await exportarCatalogosPDF(
                    tipo,
                    token,
                    busquedaDebounced.trim(),
                    estado,
                    orden
                )
            } else {
                await exportarCatalogosXLSX(
                    tipo,
                    token,
                    busquedaDebounced.trim(),
                    estado,
                    orden
                )
            }

            setMensaje('Reporte generado correctamente.')
        } catch (error) {
            setError(
                error instanceof Error
                    ? error.message
                    : 'No se pudo generar el reporte.'
            )
        }
    }

    function nuevo() {
        setEditando(null)
        setNombre('')
        setProvincia('')
        setActiva(true)
        setError('')
        setMensaje('')
        setMostrarFormulario(true)
    }

    async function editar(id: string) {
        setGuardando(true)
        setError('')
        setMensaje('')

        try {
            const resultado = await obtenerCatalogo(tipo, id, token)

            if (!resultado) {
                throw new Error('No se encontró el registro.')
            }

            setEditando(id)
            setNombre(resultado.data.nombre)
            setProvincia(resultado.data.provincia ?? '')
            setActiva(resultado.data.activa)
            setMostrarFormulario(true)
        } catch (error) {
            setError(
                error instanceof Error ? error.message : 'Error al consultar.'
            )
        } finally {
            setGuardando(false)
        }
    }

    async function guardar(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault()
        setError('')
        setMensaje('')

        if (!nombre.trim() || (esZona && !provincia.trim())) {
            setError('Completá todos los campos obligatorios.')
            return
        }

        if (!window.confirm('¿Confirmás guardar los cambios?')) return

        const datos: DatosCatalogo = {
            nombre: nombre.trim(),
            activa
        }

        if (esZona) {
            datos.provincia = provincia.trim()
        }

        setGuardando(true)

        try {
            if (editando) {
                await editarCatalogo(tipo, editando, datos, token)
            } else {
                await crearCatalogo(tipo, datos, token)
            }

            setMensaje('Registro guardado correctamente.')
            setMostrarFormulario(false)
            actualizarListado()
        } catch (error) {
            setError(
                error instanceof Error ? error.message : 'Error al guardar.'
            )
        } finally {
            setGuardando(false)
        }
    }

    async function desactivar(id: string) {
        if (!window.confirm('¿Confirmás desactivar este registro?')) return

        setGuardando(true)
        setError('')
        setMensaje('')

        try {
            await eliminarCatalogo(tipo, id, token)
            setMensaje('Registro desactivado correctamente.')
            setMostrarFormulario(false)
            actualizarListado()
        } catch (error) {
            setError(
                error instanceof Error ? error.message : 'Error al desactivar.'
            )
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
            <h1>Gestión de {tipo}</h1>
            <p>Administrá los catálogos del portal de salud.</p>

            <div className="directorio-filtros">
                <label>
                    Buscar
                    <input
                        type="search"
                        value={busqueda}
                        placeholder="Buscar por nombre"
                        onChange={e => {
                            prepararConsulta()
                            setBusqueda(e.target.value)
                            setPagina(1)
                        }}
                    />
                </label>

                <label>
                    Estado
                    <select
                        value={estado}
                        onChange={e => {
                            prepararConsulta()
                            setEstado(e.target.value)
                            setPagina(1)
                        }}
                    >
                        <option value="">Todos</option>
                        <option value="true">Activos</option>
                        <option value="false">Inactivos</option>
                    </select>
                </label>

                <label>
                    Orden
                    <select
                        value={orden}
                        onChange={e => {
                            prepararConsulta()
                            setOrden(e.target.value)
                            setPagina(1)
                        }}
                    >
                        <option value="asc">A - Z</option>
                        <option value="desc">Z - A</option>
                    </select>
                </label>

                <button type="button" onClick={nuevo} disabled={guardando}>
                    {esZona ? 'Nueva zona' : 'Nueva especialidad'}
                </button>

                <button
                    type="button"
                    disabled={cargando || guardando}
                    onClick={() => void exportarCatalogo('pdf')}
                >
                    Exportar PDF
                </button>

                <button
                    type="button"
                    disabled={cargando || guardando}
                    onClick={() => void exportarCatalogo('xlsx')}
                >
                    Exportar Excel
                </button>
            </div>

            {error && <p role="alert">{error}</p>}
            {mensaje && <p role="status">{mensaje}</p>}

            {mostrarFormulario && (
                <form className="admin-formulario" onSubmit={guardar}>
                    <h2>
                        {editando ? 'Editar registro' : 'Nuevo registro'}
                    </h2>

                    <label>
                        Nombre
                        <input
                            value={nombre}
                            onChange={e => setNombre(e.target.value)}
                            required
                        />
                    </label>

                    {esZona && (
                        <label>
                            Provincia
                            <input
                                value={provincia}
                                onChange={e => setProvincia(e.target.value)}
                                required
                            />
                        </label>
                    )}

                    <label>
                        <input
                            type="checkbox"
                            checked={activa}
                            onChange={e => setActiva(e.target.checked)}
                        />
                        Registro activo
                    </label>

                    <div className="admin-acciones">
                        <button type="submit" disabled={guardando}>
                            {guardando ? 'Guardando...' : 'Guardar'}
                        </button>

                        <button
                            type="button"
                            disabled={guardando}
                            onClick={() => setMostrarFormulario(false)}
                        >
                            Cancelar
                        </button>
                    </div>
                </form>
            )}

            {cargando ? (
                <p role="status">Cargando registros...</p>
            ) : (
                <>
                    <p>Total de registros: {total}</p>

                    {elementos.length === 0 ? (
                        <p>No se encontraron registros.</p>
                    ) : (
                        <div className="admin-tabla-contenedor">
                            <table className="admin-tabla">
                                <thead>
                                    <tr>
                                        <th>Nombre</th>
                                        {esZona && <th>Provincia</th>}
                                        <th>Estado</th>
                                        <th>Acciones</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {elementos.map(elemento => (
                                        <tr key={elemento.id}>
                                            <td>{elemento.nombre}</td>

                                            {esZona && (
                                                <td>{elemento.provincia}</td>
                                            )}

                                            <td>
                                                {elemento.activa ? 'Activo' : 'Inactivo'}
                                            </td>

                                            <td>
                                                <div className="admin-acciones">
                                                    <button
                                                        type="button"
                                                        disabled={guardando}
                                                        onClick={() => editar(elemento.id)}
                                                    >
                                                        Editar
                                                    </button>

                                                    <button
                                                        type="button"
                                                        disabled={!elemento.activa || guardando}
                                                        onClick={() => desactivar(elemento.id)}
                                                    >
                                                        Desactivar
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
