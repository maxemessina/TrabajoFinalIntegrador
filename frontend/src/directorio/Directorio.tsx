
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { obtenerProfesionales } from '../api/profesionales'
import { obtenerTodasLasZonas, obtenerTodasLasEspecialidades } from '../api/catalogos'
import type { Profesional, Catalogo, Paginacion } from '../api/profesionales'
import { exportarProfesionales, exportarProfesionalesXlsx } from './exportarProfesionales'
import { ReservarTurnoLink } from './ReservarTurnoLink'
import { downloadFile } from '../reports/download'

export function Directorio() {
    const [profesionales, setProfesionales] = useState<Profesional[]>([])
    const [zonas, setZonas] = useState<Catalogo[]>([])
    const [especialidades, setEspecialidades] = useState<Catalogo[]>([])

    const [busqueda, setBusqueda] = useState('')
    const [busquedaDebounced, setBusquedaDebounced] = useState('')
    const [zona, setZona] = useState('')
    const [especialidad, setEspecialidad] = useState('')
    const [orden, setOrden] = useState<'asc' | 'desc'>('asc')
    const [pagina, setPagina] = useState(1)
    const [meta, setMeta] = useState<Paginacion>({page: 1, limit: 10, total: 0, totalPages: 0})
    const [cargando, setCargando] = useState(true)
    const [error, setError] = useState('')
    const [errorCatalogos, setErrorCatalogos] = useState('')
    const [exportando, setExportando] = useState(false)
    const [errorExportacion, setErrorExportacion] = useState('')

    useEffect(() => {
        const controller = new AbortController()

        Promise.all([
            obtenerTodasLasZonas(controller.signal),
            obtenerTodasLasEspecialidades(controller.signal)
        ])
            .then(([zonasResultado, especialidadesResultado]) => {
                if (controller.signal.aborted) return
                setZonas(zonasResultado)
                setEspecialidades(especialidadesResultado)
            })
            .catch(() => {
                if (!controller.signal.aborted) {
                    setErrorCatalogos('No se pudieron cargar los filtros.')
                }
            })

        return () => controller.abort()
    }, [])

    useEffect(() => {
        const timeout = setTimeout(() => {
            setBusquedaDebounced(busqueda)
        }, 300)

        return () => clearTimeout(timeout)
    }, [busqueda])

    useEffect(() => {
        const controller = new AbortController()

        obtenerProfesionales({
            q: busquedaDebounced.trim(),
            zona_id: zona,
            especialidad_id: especialidad,
            page: pagina,
            limit: 10,
            sortBy: 'apellido',
            order: orden
        }, controller.signal)
            .then(resultado => {
                if (controller.signal.aborted) return

                setProfesionales(resultado?.data ?? [])

                if (resultado) {
                    setMeta(resultado.meta)
                }
            })
            .catch(error => {
                if (!controller.signal.aborted) {
                    setError(
                        error instanceof Error
                            ? error.message
                            : 'No se pudieron cargar los profesionales.'
                    )
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setCargando(false)
                }
            })

        return () => controller.abort()
    }, [busquedaDebounced, zona, especialidad, pagina, orden])

    function prepararConsulta() {
        setCargando(true)
        setError('')
        setErrorExportacion('')
    }

    function limpiarFiltros() {
        if (!busqueda && !zona && !especialidad &&
            pagina === 1 && orden === 'asc') return

        prepararConsulta()
        setBusqueda('')
        setZona('')
        setEspecialidad('')
        setOrden('asc')
        setPagina(1)
    }

    async function exportarPDF() {
        setExportando(true)
        setErrorExportacion('')

        try {
            await exportarProfesionales({
                q: busqueda.trim(),
                zona_id: zona,
                especialidad_id: especialidad,
                sortBy: 'apellido',
                order: orden
            }, zonas, especialidades)
        } catch (error) {
            setErrorExportacion(
                error instanceof Error
                    ? error.message
                    : 'No se pudo exportar el listado.'
            )
        } finally {
            setExportando(false)
        }
    }

    async function exportarXLSX() {
        setExportando(true)
        setErrorExportacion('')
        try {
            const archivo = await exportarProfesionalesXlsx({
                q: busqueda.trim(), zona_id: zona, especialidad_id: especialidad,
                sortBy: 'apellido', order: orden
            }, zonas, especialidades)
            downloadFile(archivo, 'profesionales.xlsx')
        } catch (error) {
            setErrorExportacion(error instanceof Error ? error.message : 'No se pudo exportar el listado.')
        } finally {
            setExportando(false)
        }
    }

    return (
        <section className="content">
            <h1>Directorio de profesionales</h1>

            <p>
                Encontrá profesionales de la salud según tu ubicación y especialidad.
            </p>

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
                            <option key={z.id} value={z.id}>
                                {z.nombre}
                            </option>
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
                            <option key={e.id} value={e.id}>
                                {e.nombre}
                            </option>
                        ))}
                    </select>
                </label>

                <label>
                    Ordenar por apellido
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

                <button type="button" onClick={limpiarFiltros}>
                    Limpiar filtros
                </button>
            </div>

            {errorCatalogos && (
                <p role="alert">{errorCatalogos}</p>
            )}

            {cargando && (
                <p role="status">Cargando profesionales...</p>
            )}

            {error && <p role="alert">{error}</p>}

            {!cargando && !error && (
                <>
                    <div className="directorio-resultados">
                        <p>Profesionales encontrados: {meta.total}</p>

                        <button
                            type="button"
                            onClick={exportarPDF}
                            disabled={
                                exportando ||
                                meta.total === 0 ||
                                !!errorCatalogos
                            }
                        >
                            {exportando ? 'Preparando...' : 'Imprimir / Guardar PDF'}
                        </button>
                        <button type="button" onClick={() => void exportarXLSX()}
                            disabled={exportando || meta.total === 0 || !!errorCatalogos}>
                            {exportando ? 'Preparando...' : 'Exportar XLSX'}
                        </button>
                    </div>

                    <p>Para guardar el archivo, elegí «Guardar como PDF» en el diálogo de impresión. Permití ventanas emergentes para este sitio.</p>

                    {errorExportacion && (
                        <p role="alert">{errorExportacion}</p>
                    )}

                    {profesionales.length === 0 && (
                        <p>No se encontraron profesionales.</p>
                    )}

                    <div className="directorio-listado">
                        {profesionales.map(p => (
                            <article key={p.id} className="profesional-card">

                                {p.foto_url && (
                                    <img
                                        src={p.foto_url}
                                        alt={`${p.nombre} ${p.apellido}`}
                                    />
                                )}

                                <h2>{p.nombre} {p.apellido}</h2>

                                <p>Matrícula: {p.matricula}</p>

                                <p>
                                    Zona: {zonas.find(z => z.id === p.zona_id)?.nombre
                                        ?? 'No informada'}
                                </p>

                                <p>
                                    Especialidades: {p.especialidad_ids.map(id =>
                                        especialidades.find(e => e.id === id)?.nombre
                                        ?? 'No informada'
                                    ).join(', ')}
                                </p>

                                <p>{p.descripcion}</p>

                                <Link to={`/profesionales/${p.id}`}>
                                    Ver perfil
                                </Link>
                                {' '}
                                <ReservarTurnoLink id={p.id} nombre={`${p.nombre} ${p.apellido}`} />
                            </article>
                        ))}
                    </div>

                    {meta.totalPages > 0 && (
                        <div className="directorio-paginacion">
                            <button
                                type="button"
                                disabled={pagina <= 1}
                                aria-label="Página anterior"
                                onClick={() => {
                                    prepararConsulta()
                                    setPagina(pagina - 1)
                                }}
                            >
                                ❮
                            </button>

                            <span>Página {pagina} de {meta.totalPages}</span>

                            <button
                                type="button"
                                disabled={pagina >= meta.totalPages}
                                aria-label="Página siguiente"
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
