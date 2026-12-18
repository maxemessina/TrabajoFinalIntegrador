
import { useEffect, useState } from 'react'
import { useSession } from '../auth/session-context'
import {
    obtenerAusentismo,
    obtenerOcupacion,
    obtenerEstadoApi,
    obtenerProfesionalesMetricas
} from '../api/metricas'
import type {
    Ausentismo,
    Ocupacion,
    FiltrosMetricas,
    ProfesionalFiltro
} from '../api/metricas'

function fechaInput(fecha: Date) {
    const anio = fecha.getFullYear()
    const mes = String(fecha.getMonth() + 1).padStart(2, '0')
    const dia = String(fecha.getDate()).padStart(2, '0')

    return `${anio}-${mes}-${dia}`
}

function fechaIso(fecha: string, sumarDia = false) {
    const [anio, mes, dia] = fecha.split('-').map(Number)
    const valor = new Date(anio, mes - 1, dia)

    if (sumarDia) {
        valor.setDate(valor.getDate() + 1)
    }

    const offset = -valor.getTimezoneOffset()
    const signo = offset >= 0 ? '+' : '-'
    const horasOffset = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0')
    const minutosOffset = String(Math.abs(offset) % 60).padStart(2, '0')

    return `${fechaInput(valor)}T00:00:00${signo}${horasOffset}:${minutosOffset}`
}

function porcentaje(tasa: number | null) {
    return tasa === null ? 'Sin datos' : `${(tasa * 100).toFixed(1)}%`
}

function horas(segundos: number) {
    return (segundos / 3600).toFixed(2)
}

function mensajeError(error: unknown) {
    return error instanceof Error
        ? error.message
        : 'No se pudieron cargar las métricas.'
}

export function ResumenMetricasHome() {
    const { session } = useSession()
    const token = session?.token ?? ''

    const [ocupacion, setOcupacion] = useState<Ocupacion | null>(null)
    const [ausentismo, setAusentismo] = useState<Ausentismo | null>(null)
    const [profesionales, setProfesionales] = useState<ProfesionalFiltro[]>([])
    const [profesionalId, setProfesionalId] = useState('')
    const [desde, setDesde] = useState(() => {
        const hoy = new Date()
        return fechaInput(new Date(hoy.getFullYear(), hoy.getMonth(), 1))
    })
    const [hasta, setHasta] = useState(() => fechaInput(new Date()))
    const [cargando, setCargando] = useState(false)
    const [consultado, setConsultado] = useState(false)
    const [mensaje, setMensaje] = useState('')
    const [mensajeParcial, setMensajeParcial] = useState('')
    const [modoMock, setModoMock] = useState(false)

    useEffect(() => {
        if (!token || !session?.user.roles.includes('administrador')) return

        const controller = new AbortController()

        async function cargarEstado() {
            try {
                const estado = await obtenerEstadoApi(controller.signal)

                if (controller.signal.aborted) return

                setModoMock(estado.mode !== 'database')
            } catch (error) {
                if (!controller.signal.aborted) {
                    setMensaje(mensajeError(error))
                }
            }
        }

        void cargarEstado()

        return () => controller.abort()
    }, [token, session?.user.roles])

    useEffect(() => {
        if (!token) return

        const controller = new AbortController()

        async function cargarProfesionales() {
            try {
                const resultado = await obtenerProfesionalesMetricas(
                    token,
                    controller.signal
                )

                if (!controller.signal.aborted) {
                    setProfesionales(resultado)
                }
            } catch {
                if (!controller.signal.aborted) {
                    setMensaje('No se pudieron cargar los profesionales.')
                }
            }
        }

        void cargarProfesionales()

        return () => controller.abort()
    }, [token])

    async function consultarMetricas() {
        if (!token) return

        if (!desde || !hasta || desde > hasta) {
            setMensaje('Ingresá un período válido. La fecha Desde no puede ser posterior a Hasta.')
            return
        }

        const controller = new AbortController()

        try {
            setCargando(true)
            setConsultado(false)
            setMensaje('')
            setMensajeParcial('')
            setOcupacion(null)
            setAusentismo(null)

            const estado = await obtenerEstadoApi(controller.signal)

            if (estado.mode !== 'database') {
                setModoMock(true)
                return
            }

            setModoMock(false)

            const filtros: FiltrosMetricas = {
                desde: fechaIso(desde),
                hasta: fechaIso(hasta, true),
                profesional_id: profesionalId || undefined
            }

            const resultados = await Promise.allSettled([
                obtenerOcupacion(filtros, token, controller.signal),
                obtenerAusentismo(filtros, token, controller.signal)
            ])

            const [resultadoOcupacion, resultadoAusentismo] = resultados

            if (resultadoOcupacion.status === 'fulfilled' && resultadoOcupacion.value) {
                setOcupacion(resultadoOcupacion.value.data)
            }

            if (resultadoAusentismo.status === 'fulfilled' && resultadoAusentismo.value) {
                setAusentismo(resultadoAusentismo.value.data)
            }

            if (
                resultadoOcupacion.status === 'rejected' &&
                resultadoAusentismo.status === 'rejected'
            ) {
                throw new Error('No se pudieron obtener las estadísticas.')
            }

            if (
                resultadoOcupacion.status === 'rejected' ||
                resultadoAusentismo.status === 'rejected'
            ) {
                setMensajeParcial('No se pudo obtener una de las métricas. Los indicadores disponibles se muestran igualmente.')
            }

            setConsultado(true)
        } catch (error) {
            setMensaje(mensajeError(error))
        } finally {
            setCargando(false)
        }
    }

    if (!session?.user.roles.includes('administrador')) {
        return null
    }

    return (
        <section className="home-section" aria-labelledby="resumen-metricas-heading">
            <h2 id="resumen-metricas-heading">Resumen de estadísticas</h2>

            <p>Consultá indicadores reales de ocupación y ausentismo para un período.</p>

            <div className="dashboard-filtros">
                <label>
                    Desde
                    <input
                        type="date"
                        value={desde}
                        max={hasta}
                        onChange={(event) => setDesde(event.target.value)}
                        disabled={cargando}
                    />
                </label>

                <label>
                    Hasta
                    <input
                        type="date"
                        value={hasta}
                        min={desde}
                        onChange={(event) => setHasta(event.target.value)}
                        disabled={cargando}
                    />
                </label>

                <label>
                    Profesional
                    <select
                        value={profesionalId}
                        onChange={(event) => setProfesionalId(event.target.value)}
                        disabled={cargando}
                    >
                        <option value="">Todos los profesionales</option>

                        {profesionales.map((profesional) => (
                            <option key={profesional.id} value={profesional.id}>
                                {profesional.nombre} {profesional.apellido}
                            </option>
                        ))}
                    </select>
                </label>
                
                <button
                    type="button"
                    onClick={consultarMetricas}
                    disabled={cargando || !desde || !hasta || desde > hasta}
                >
                    {cargando ? 'Consultando...' : 'Consultar'}
                </button>
            </div>

            {cargando && <p role="status">Cargando estadísticas...</p>}

            {!cargando && modoMock && (
                <p>
                    Las estadísticas no están disponibles porque la API utiliza
                    datos simulados. No se muestran como indicadores reales.
                </p>
            )}

            {!cargando && mensaje && <p role="alert">{mensaje}</p>}

            {!cargando && mensajeParcial && (
                <p role="alert">{mensajeParcial}</p>
            )}

            {!cargando && consultado && !mensaje && (
                <>
                    <p>
                        Período consultado: {desde} al {hasta}.
                    </p>

                    <div className="dashboard-grid">
                        <article className="metrica-card">
                            <h3>Ocupación</h3>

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
                                </>
                            ) : (
                                <p>No hay datos de ocupación disponibles.</p>
                            )}
                        </article>

                        <article className="metrica-card">
                            <h3>Ausentismo</h3>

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

                                    <p>Turnos atendidos: {ausentismo.atendidos}</p>
                                    <p>Turnos ausentes: {ausentismo.ausentes}</p>
                                </>
                            ) : (
                                <p>No hay datos de ausentismo disponibles.</p>
                            )}
                        </article>
                    </div>

                    {ocupacion && ocupacion.tasa !== null && (
                        <section
                            className="home-metricas-grafico"
                            aria-labelledby="grafico-ocupacion-heading"
                        >
                            <h3 id="grafico-ocupacion-heading">
                                Distribución de ocupación
                            </h3>

                            <p>
                                Porcentaje de tiempo ocupado sobre el total de horas
                                disponibles según la agenda actual.
                            </p>

                            <div
                                className="grafico-ocupacion-barra"
                                role="img"
                                aria-label={`Ocupación del ${(ocupacion.tasa * 100).toFixed(1)} por ciento`}
                            >
                                <div
                                    className="grafico-ocupacion-valor"
                                    style={{
                                        width: `${Math.min(100, Math.max(0, ocupacion.tasa * 100))}%`
                                    }}
                                />
                            </div>

                            <div className="grafico-ocupacion-leyenda">
                                <span>
                                    <span className="grafico-ocupacion-indicador" />
                                    Ocupado: {horas(ocupacion.segundos_ocupados)} h
                                </span>

                                <span>
                                    <span className="grafico-ocupacion-indicador disponible" />
                                    Sin ocupar: {horas(
                                        Math.max(
                                            0,
                                            ocupacion.segundos_disponibles -
                                            ocupacion.segundos_ocupados
                                        )
                                    )} h
                                </span>
                            </div>
                        </section>
                    )}
                </>
            )}
        </section>
    )
}
