
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { obtenerProfesionalAdmin, crearTrabajo, obtenerTrabajo, editarTrabajo, eliminarTrabajo } from '../api/adminProfesionales'
import type { TrabajoAdmin, DatosTrabajo } from '../api/adminProfesionales'

type Props = {
    profesionalId: string
    token: string
    onCerrar: () => void
}

export function GestionTrabajos({ profesionalId, token, onCerrar }: Props) {
    const [trabajos, setTrabajos] = useState<TrabajoAdmin[]>([])
    const [revision, setRevision] = useState(0)
    const [editando, setEditando] = useState<string | null>(null)
    const [mostrarFormulario, setMostrarFormulario] = useState(false)
    const [titulo, setTitulo] = useState('')
    const [descripcion, setDescripcion] = useState('')
    const [imagen, setImagen] = useState('')
    const [visible, setVisible] = useState(false)
    const [cargando, setCargando] = useState(true)
    const [guardando, setGuardando] = useState(false)
    const [error, setError] = useState('')
    const [mensaje, setMensaje] = useState('')

    useEffect(() => {
        let activo = true

        obtenerProfesionalAdmin(profesionalId, token)
            .then(resultado => {
                if (activo && resultado) {
                    setTrabajos(resultado.data.trabajos)
                }
            })
            .catch(error => {
                if (activo) {
                    setError(error instanceof Error ? error.message : 'Error al cargar trabajos.')
                }
            })
            .finally(() => {
                if (activo) setCargando(false)
            })

        return () => {
            activo = false
        }
    }, [profesionalId, token, revision])

    function actualizar() {
        setCargando(true)
        setRevision(valor => valor + 1)
    }

    function nuevo() {
        setEditando(null)
        setTitulo('')
        setDescripcion('')
        setImagen('')
        setVisible(false)
        setError('')
        setMensaje('')
        setMostrarFormulario(true)
    }

    async function editar(id: string) {
        setGuardando(true)
        setError('')
        setMensaje('')

        try {
            const resultado = await obtenerTrabajo(profesionalId, id, token)

            if (!resultado) {
                throw new Error('Trabajo no encontrado.')
            }

            setEditando(id)
            setTitulo(resultado.data.titulo)
            setDescripcion(resultado.data.descripcion ?? '')
            setImagen(resultado.data.imagen_url ?? '')
            setVisible(resultado.data.visible)
            setMostrarFormulario(true)
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Error al consultar.')
        } finally {
            setGuardando(false)
        }
    }

    async function guardar(e: FormEvent<HTMLFormElement>) {
        e.preventDefault()
        setError('')
        setMensaje('')

        if (!titulo.trim()) {
            setError('El título es obligatorio.')
            return
        }

        if (!window.confirm('¿Confirmás guardar el trabajo?')) return

        const datos: DatosTrabajo = {
            titulo: titulo.trim(),
            descripcion: descripcion.trim() || null,
            imagen_url: imagen.trim() || null,
            visible
        }

        setGuardando(true)

        try {
            if (editando) {
                await editarTrabajo(profesionalId, editando, datos, token)
            } else {
                await crearTrabajo(profesionalId, datos, token)
            }

            setMensaje('Trabajo guardado correctamente.')
            setMostrarFormulario(false)
            actualizar()
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Error al guardar.')
        } finally {
            setGuardando(false)
        }
    }

    async function ocultar(id: string) {
        if (!window.confirm('¿Confirmás ocultar este trabajo?')) return

        setGuardando(true)
        setError('')
        setMensaje('')

        try {
            await eliminarTrabajo(profesionalId, id, token)
            setMensaje('Trabajo ocultado correctamente.')
            setMostrarFormulario(false)
            actualizar()
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Error al ocultar.')
        } finally {
            setGuardando(false)
        }
    }

    return (
        <section className="admin-formulario">
            <h2>Trabajos profesionales</h2>

            <div className="admin-acciones">
                <button type="button" onClick={nuevo} disabled={guardando}>
                    Nuevo trabajo
                </button>

                <button type="button" onClick={onCerrar} disabled={guardando}>
                    Volver
                </button>
            </div>

            {error && <p role="alert">{error}</p>}
            {mensaje && <p role="status">{mensaje}</p>}

            {mostrarFormulario && (
                <form className="admin-formulario" onSubmit={guardar}>
                    <h3>{editando ? 'Editar trabajo' : 'Nuevo trabajo'}</h3>

                    <label>
                        Título
                        <input
                            value={titulo}
                            onChange={e => setTitulo(e.target.value)}
                            required
                        />
                    </label>

                    <label>
                        Descripción
                        <textarea
                            value={descripcion}
                            onChange={e => setDescripcion(e.target.value)}
                            rows={4}
                        />
                    </label>

                    <label>
                        URL de imagen
                        <input
                            type="url"
                            value={imagen}
                            onChange={e => setImagen(e.target.value)}
                        />
                    </label>

                    <label className="admin-checkbox">
                        <input
                            type="checkbox"
                            checked={visible}
                            onChange={e => setVisible(e.target.checked)}
                        />
                        Trabajo visible
                    </label>

                    <div className="admin-acciones">
                        <button type="submit" disabled={guardando}>
                            Guardar
                        </button>

                        <button
                            type="button"
                            onClick={() => setMostrarFormulario(false)}
                            disabled={guardando}
                        >
                            Cancelar
                        </button>
                    </div>
                </form>
            )}

            {cargando && <p role="status">Cargando trabajos...</p>}

            {!cargando && trabajos.length === 0 && (
                <p>No hay trabajos registrados.</p>
            )}

            {!cargando && (
                <div className="trabajos-listado">
                    {trabajos.map(trabajo => (
                        <article key={trabajo.id}>
                            <h3>{trabajo.titulo}</h3>

                            {trabajo.imagen_url && (
                                <img src={trabajo.imagen_url} alt={trabajo.titulo} />
                            )}

                            <p>{trabajo.descripcion}</p>
                            <p>{trabajo.visible ? 'Visible' : 'Oculto'}</p>

                            <div className="admin-acciones">
                                <button
                                    type="button"
                                    onClick={() => editar(trabajo.id)}
                                    disabled={guardando}
                                >
                                    Editar
                                </button>

                                <button
                                    type="button"
                                    onClick={() => ocultar(trabajo.id)}
                                    disabled={guardando || !trabajo.visible}
                                >
                                    Ocultar
                                </button>
                            </div>
                        </article>
                    ))}
                </div>
            )}
        </section>
    )
}
