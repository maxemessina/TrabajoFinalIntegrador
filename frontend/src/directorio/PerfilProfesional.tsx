
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { obtenerProfesional } from '../api/profesionales'
import { obtenerTodasLasZonas, obtenerTodasLasEspecialidades } from '../api/catalogos'
import type { Profesional, Catalogo } from '../api/profesionales'
import { ReservarTurnoLink } from './ReservarTurnoLink'

export function PerfilProfesional() {
    const { id } = useParams<{ id: string }>()

    const [profesional, setProfesional] = useState<Profesional | null>(null)
    const [zonas, setZonas] = useState<Catalogo[]>([])
    const [especialidades, setEspecialidades] = useState<Catalogo[]>([])
    const [cargando, setCargando] = useState(true)
    const [error, setError] = useState('')

    useEffect(() => {
        const controller = new AbortController()

        if (!id) return

        Promise.all([
            obtenerProfesional(id, controller.signal),
            obtenerTodasLasZonas(controller.signal),
            obtenerTodasLasEspecialidades(controller.signal)
        ])
            .then(([perfil, zonas, especialidades]) => {
                if (controller.signal.aborted) return

                setProfesional(perfil?.data ?? null)
                setZonas(zonas)
                setEspecialidades(especialidades)
                setError('')
            })
            .catch(error => {
                if (!controller.signal.aborted) {
                    setError(
                        error instanceof Error
                            ? error.message
                            : 'No se pudo cargar el perfil.'
                    )
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setCargando(false)
                }
            })

        return () => controller.abort()
    }, [id])

    if (!id) {
        return <p role="alert">Profesional no identificado.</p>
    }

    return (
        <section className="content perfil-profesional">
            <Link to="/profesionales">
                Volver al directorio
            </Link>

            {cargando && (
                <p role="status">Cargando perfil...</p>
            )}

            {error && <p role="alert">{error}</p>}

            {!cargando && !error && !profesional && (
                <p>No se encontró el profesional.</p>
            )}

            {!cargando && !error && profesional && (
                <>
                    {profesional.foto_url && (
                        <img
                            src={profesional.foto_url}
                            alt={`${profesional.nombre} ${profesional.apellido}`}
                            className="perfil-foto"
                        />
                    )}

                    <h1>
                        {profesional.nombre} {profesional.apellido}
                    </h1>
                    <ReservarTurnoLink id={profesional.id} nombre={`${profesional.nombre} ${profesional.apellido}`} />

                    <p>
                        {profesional.descripcion ?? 'Sin descripción.'}
                    </p>

                    <dl>
                        <dt>Matrícula</dt>
                        <dd>{profesional.matricula}</dd>

                        <dt>Zona</dt>
                        <dd>
                            {zonas.find(z => z.id === profesional.zona_id)?.nombre
                                ?? 'No informada'}
                        </dd>

                        <dt>Especialidades</dt>
                        <dd>
                            {profesional.especialidad_ids.map(id =>
                                especialidades.find(e => e.id === id)?.nombre
                                    ?? 'No informada'
                            ).join(', ')}
                        </dd>

                        <dt>Dirección de atención</dt>
                        <dd>{profesional.direccion_atencion}</dd>

                        <dt>Duración de la consulta</dt>
                        <dd>{profesional.duracion_consulta_min} minutos</dd>

                        <dt>Zona horaria</dt>
                        <dd>{profesional.zona_horaria}</dd>

                        {profesional.contacto_publico && (
                            <>
                                <dt>Contacto público</dt>
                                <dd>{profesional.contacto_publico}</dd>
                            </>
                        )}
                    </dl>

                    <h2>Trabajos profesionales</h2>

                    {profesional.trabajos.length === 0 && (
                        <p>No hay trabajos publicados.</p>
                    )}

                    <div className="trabajos-listado">
                        {profesional.trabajos.map(trabajo => (
                            <article key={trabajo.id}>
                                {trabajo.imagen_url && (
                                    <img
                                        src={trabajo.imagen_url}
                                        alt={trabajo.titulo}
                                    />
                                )}

                                <h3>{trabajo.titulo}</h3>
                                <p>{trabajo.descripcion}</p>
                            </article>
                        ))}
                    </div>
                </>
            )}
        </section>
    )
}
