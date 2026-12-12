
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSession } from '../auth/session-context'
import { obtenerAusentismo, obtenerOcupacion, obtenerTrafico, obtenerProfesionalesMetricas } from '../api/metricas'
import type { Ausentismo, Ocupacion, Trafico, ProfesionalFiltro, FiltrosMetricas } from '../api/metricas'
import { exportarMetricasXLSX } from './exportarMetricas'

function fechaInput(fecha: Date) {
    const anio = fecha.getFullYear()
    const mes = String(fecha.getMonth() + 1).padStart(2, '0')
    const dia = String(fecha.getDate()).padStart(2, '0')

    return `${anio}-${mes}-${dia}`
}

function inicioDelMes() {
    const fecha = new Date()
    fecha.setDate(1)

    return fechaInput(fecha)
}

function porcentaje(tasa: number | null) {
    return tasa === null
        ? 'Sin datos'
        : `${(tasa * 100).toFixed(1)}%`
}

function horas(segundos: number) {
    return (segundos / 3600).toFixed(2)
}

function mensajeError(error: unknown) {
    return error instanceof Error
        ? error.message
        : 'No se pudo completar la operación.'
}

export function DashboardAdmin() {
    const { session } = useSession()
    const token = session?.token ?? ''
    const autorizado = session?.user.roles.includes('administrador') ?? false

    const [desde, setDesde] = useState(inicioDelMes)
    const [hasta, setHasta] = useState(() => fechaInput(new Date()))
    const [profesionalId, setProfesionalId] = useState('')
    const [profesionales, setProfesionales] = useState<ProfesionalFiltro[]>([])
    const [cargandoProfesionales, setCargandoProfesionales] = useState(true)
    const [errorProfesionales, setErrorProfesionales] = useState('')

    const [ocupacion, setOcupacion] = useState<Ocupacion | null>(null)
    const [ausentismo, setAusentismo] = useState<Ausentismo | null>(null)
    const [trafico, setTrafico] = useState<Trafico | null>(null)

    const [cargando, setCargando] = useState(false)
    const [consultado, setConsultado] = useState(false)
    const [error, setError] = useState('')
    const [erroresReportes, setErroresReportes] = useState<string[]>([])
    const [periodo, setPeriodo] = useState('')
    const [profesionalConsultado, setProfesionalConsultado] = useState('')

    const [exportando, setExportando] = useState(false)
    const [errorExportacion, setErrorExportacion] = useState('')

    useEffect(() => {
        if (!autorizado || !token) return

        const controller = new AbortController()

        async function cargarProfesionales() {
            try {
                setCargandoProfesionales(true)
                setErrorProfesionales('')

                const datos = await obtenerProfesionalesMetricas(
                    token,
                    controller.signal
                )

                if (!controller.signal.aborted) {
                    setProfesionales(datos)
                }
            } catch (error) {
                if (!controller.signal.aborted) {
                    setErrorProfesionales(mensajeError(error))
                }
            } finally {
                if (!controller.signal.aborted) {
                    setCargandoProfesionales(false)
                }
            }
        }

        void cargarProfesionales()

        return () => controller.abort()
    }, [autorizado, token])

    async function consultar(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setError('')
        setErrorExportacion('')

        if (cargando || exportando) return

        if (!desde || !hasta) {
            setError('Seleccioná las fechas del período.')
            return
        }

        if (desde > hasta) {
            setError('La fecha final no puede ser anterior a la inicial.')
            return
        }

        const fechaDesde = new Date(`${desde}T00:00:00`)
        const fechaHasta = new Date(`${hasta}T00:00:00`)

        fechaHasta.setDate(fechaHasta.getDate() + 1)

        if (!Number.isFinite(fechaDesde.getTime()) ||
            !Number.isFinite(fechaHasta.getTime())) {
            setError('Las fechas ingresadas no son válidas.')
            return
        }

        const filtros: FiltrosMetricas = {
            desde: fechaDesde.toISOString(),
            hasta: fechaHasta.toISOString()
        }

        if (profesionalId) {
            filtros.profesional_id = profesionalId
        }

        const profesional = profesionales.find(
            item => item.id === profesionalId
        )

        setCargando(true)
        setConsultado(false)
        setErroresReportes([])
        setOcupacion(null)
        setAusentismo(null)
        setTrafico(null)

        setPeriodo(
            `${fechaDesde.toLocaleDateString('es-AR')} al ${new Date(`${hasta}T00:00:00`).toLocaleDateString('es-AR')}`
        )

        setProfesionalConsultado(
            profesional
                ? `${profesional.nombre} ${profesional.apellido}`
                : 'Todos los profesionales'
        )

        try {
            const resultados = await Promise.allSettled([
                obtenerOcupacion(filtros, token),
                obtenerAusentismo(filtros, token),
                obtenerTrafico(filtros, token)
            ])

            const [resultadoOcupacion, resultadoAusentismo, resultadoTrafico] = resultados
            const errores: string[] = []

            if (
                resultadoOcupacion.status === 'fulfilled' &&
                resultadoOcupacion.value
            ) {
                setOcupacion(resultadoOcupacion.value.data)
            } else {
                errores.push(
                    'Ocupación: ' + (
                        resultadoOcupacion.status === 'rejected'
                            ? mensajeError(resultadoOcupacion.reason)
                            : 'Respuesta vacía.'
                    )
                )
            }

            if (
                resultadoAusentismo.status === 'fulfilled' &&
                resultadoAusentismo.value
            ) {
                setAusentismo(resultadoAusentismo.value.data)
            } else {
                errores.push(
                    'Ausentismo: ' + (
                        resultadoAusentismo.status === 'rejected'
                            ? mensajeError(resultadoAusentismo.reason)
                            : 'Respuesta vacía.'
                    )
                )
            }

            if (
                resultadoTrafico.status === 'fulfilled' &&
                resultadoTrafico.value
            ) {
                setTrafico(resultadoTrafico.value.data)
            } else {
                errores.push(
                    'Tráfico: ' + (
                        resultadoTrafico.status === 'rejected'
                            ? mensajeError(resultadoTrafico.reason)
                            : 'Respuesta vacía.'
                    )
                )
            }

            setErroresReportes(errores)
            setConsultado(true)
        } finally {
            setCargando(false)
        }
    }

    function limpiarFiltros() {
        setDesde(inicioDelMes())
        setHasta(fechaInput(new Date()))
        setProfesionalId('')
        setOcupacion(null)
        setAusentismo(null)
        setTrafico(null)
        setConsultado(false)
        setError('')
        setErroresReportes([])
        setErrorExportacion('')
        setPeriodo('')
        setProfesionalConsultado('')
    }

    function exportarPDF() {
        window.print()
    }

    async function exportarExcel() {
        if (exportando || cargando) return

        setExportando(true)
        setErrorExportacion('')

        try {
            await exportarMetricasXLSX({
                periodo,
                profesional: profesionalConsultado,
                ocupacion,
                ausentismo,
                trafico
            })
        } catch (error) {
            setErrorExportacion(mensajeError(error))
        } finally {
            setExportando(false)
        }
    }

    if (!autorizado) {
        return (
            <section>
                <h1>Acceso restringido</h1>
                <p>
                    Solo los administradores pueden consultar las métricas.
                </p>
            </section>
        )
    }

    const totalVisitas = trafico
        ? trafico.visita_inicio + trafico.visita_perfil
        : 0

    return (
        <section className="dashboard-admin">
            <h1>Dashboard administrativo</h1>

            <p>
                Consultá las estadísticas y los indicadores del portal.
            </p>

            <form
                className="usuarios-filtros dashboard-filtros"
                onSubmit={consultar}
            >
                <label>
                    Desde
                    <input
                        type="date"
                        value={desde}
                        onChange={event => setDesde(event.target.value)}
                        disabled={cargando || exportando}
                        required
                    />
                </label>

                <label>
                    Hasta
                    <input
                        type="date"
                        value={hasta}
                        onChange={event => setHasta(event.target.value)}
                        disabled={cargando || exportando}
                        required
                    />
                </label>

                <label>
                    Profesional
                    <select
                        value={profesionalId}
                        onChange={event => setProfesionalId(event.target.value)}
                        disabled={cargando || cargandoProfesionales || exportando}
                    >
                        <option value="">
                            Todos los profesionales
                        </option>

                        {profesionales.map(profesional => (
                            <option
                                key={profesional.id}
                                value={profesional.id}
                            >
                                {profesional.nombre} {profesional.apellido}
                            </option>
                        ))}
                    </select>
                </label>

                <button
                    type="submit"
                    disabled={cargando || exportando}
                >
                    {cargando ? 'Consultando...' : 'Consultar métricas'}
                </button>

                <button
                    type="button"
                    onClick={limpiarFiltros}
                    disabled={cargando || exportando}
                >
                    Limpiar filtros
                </button>
            </form>

            {error && (
                <p role="alert">{error}</p>
            )}

            {errorProfesionales && (
                <p role="alert">
                    No se pudieron cargar los profesionales: {errorProfesionales}
                </p>
            )}

            {cargando && (
                <p role="status">
                    Cargando estadísticas...
                </p>
            )}

            {!consultado && !cargando && (
                <p>
                    Seleccioná un período para consultar las estadísticas.
                </p>
            )}

            {consultado && !cargando && (
                <div className="dashboard-resultados">
                    <h2>Resultados del período</h2>

                    <p>
                        <strong>Período:</strong> {periodo}
                    </p>

                    <p>
                        <strong>Profesional:</strong> {profesionalConsultado}
                    </p>

                    {erroresReportes.map(mensaje => (
                        <p key={mensaje} role="alert">
                            {mensaje}
                        </p>
                    ))}

                    <div className="dashboard-grid">
                        <article className="metrica-card">
                            <h2>Ocupación</h2>

                            {ocupacion ? (
                                <>
                                    <strong className="metrica-valor">
                                        {porcentaje(ocupacion.tasa)}
                                    </strong>

                                    {ocupacion.tasa !== null && (
                                        <progress
                                            value={ocupacion.tasa}
                                            max={1}
                                            aria-label="Tasa de ocupación"
                                        />
                                    )}

                                    <p>
                                        Horas disponibles: {horas(ocupacion.segundos_disponibles)}
                                    </p>

                                    <p>
                                        Horas ocupadas: {horas(ocupacion.segundos_ocupados)}
                                    </p>

                                    <small>
                                        Fórmula: tiempo ocupado / tiempo disponible × 100.
                                        Metodología basada en la agenda actual.
                                    </small>
                                </>
                            ) : (
                                <p>Reporte no disponible.</p>
                            )}
                        </article>

                        <article className="metrica-card">
                            <h2>Ausentismo</h2>

                            {ausentismo ? (
                                <>
                                    <strong className="metrica-valor">
                                        {porcentaje(ausentismo.tasa)}
                                    </strong>

                                    {ausentismo.tasa !== null && (
                                        <progress
                                            value={ausentismo.tasa}
                                            max={1}
                                            aria-label="Tasa de ausentismo"
                                        />
                                    )}

                                    <p>
                                        Turnos atendidos: {ausentismo.atendidos}
                                    </p>

                                    <p>
                                        Turnos ausentes: {ausentismo.ausentes}
                                    </p>

                                    <small>
                                        Fórmula: ausentes / (atendidos + ausentes) × 100.
                                    </small>
                                </>
                            ) : (
                                <p>Reporte no disponible.</p>
                            )}
                        </article>

                        <article className="metrica-card metrica-trafico">
                            <h2>Tráfico del portal</h2>

                            {trafico ? (
                                <>
                                    <strong className="metrica-valor">
                                        {totalVisitas} visitas
                                    </strong>

                                    {totalVisitas === 0 ? (
                                        <p>
                                            No se registran visitas en el período seleccionado.
                                        </p>
                                    ) : (
                                        <div className="trafico-grafico">
                                            <label>
                                                Visitas al inicio: {trafico.visita_inicio}

                                                <progress
                                                    value={trafico.visita_inicio}
                                                    max={totalVisitas}
                                                />
                                            </label>

                                            <label>
                                                Visitas a perfiles: {trafico.visita_perfil}

                                                <progress
                                                    value={trafico.visita_perfil}
                                                    max={totalVisitas}
                                                />
                                            </label>
                                        </div>
                                    )}

                                    <small>
                                        Se contabilizan eventos de visita, no visitantes únicos.
                                        En el modo prototipo se utilizan datos simulados.
                                    </small>
                                </>
                            ) : (
                                <p>Reporte no disponible.</p>
                            )}
                        </article>
                    </div>

                    {errorExportacion && (
                        <p role="alert">
                            {errorExportacion}
                        </p>
                    )}

                    {(ocupacion || ausentismo || trafico) && (
                        <div className="dashboard-exportacion">
                            <p>Para guardar el archivo, elegí «Guardar como PDF» en el diálogo de impresión.</p>
                            <button
                                type="button"
                                onClick={exportarPDF}
                                disabled={exportando}
                            >
                                Imprimir / Guardar PDF
                            </button>

                            <button
                                type="button"
                                onClick={exportarExcel}
                                disabled={exportando}
                            >
                                {exportando ? 'Exportando...' : 'Exportar XLSX'}
                            </button>
                        </div>
                    )}
                </div>
            )}
        </section>
    )
}
