
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ResumenMetricasHome } from '../../src/admin/ResumenMetricasHome'

const metricasMocks = vi.hoisted(() => ({
    obtenerEstadoApi: vi.fn(),
    obtenerProfesionalesMetricas: vi.fn(),
    obtenerOcupacion: vi.fn(),
    obtenerAusentismo: vi.fn(),
    roles: ['administrador'] as string[],
}))

vi.mock('../../src/api/metricas', () => ({
    obtenerEstadoApi: metricasMocks.obtenerEstadoApi,
    obtenerProfesionalesMetricas: metricasMocks.obtenerProfesionalesMetricas,
    obtenerOcupacion: metricasMocks.obtenerOcupacion,
    obtenerAusentismo: metricasMocks.obtenerAusentismo,
}))

vi.mock('../../src/auth/session-context', () => ({
    useSession: () => ({
        session: {
            token: 'token-de-prueba',
            user: {
                roles: metricasMocks.roles,
            },
        },
    }),
}))

describe('ResumenMetricasHome', () => {
    beforeEach(() => {
        vi.clearAllMocks()

        metricasMocks.roles = ['administrador']

        metricasMocks.obtenerEstadoApi.mockResolvedValue({
            status: 'ok',
            mode: 'database',
        })

        metricasMocks.obtenerProfesionalesMetricas.mockResolvedValue([])

        metricasMocks.obtenerOcupacion.mockRejectedValue(
            new Error('Error de prueba'),
        )

        metricasMocks.obtenerAusentismo.mockRejectedValue(
            new Error('Error de prueba'),
        )
    })

    afterEach(() => {
        cleanup()
    })

    it('muestra un mensaje de error cuando no se pueden obtener las métricas', async () => {
        render(<ResumenMetricasHome />)

        const botonConsultar = await screen.findByRole('button', {
            name: /consultar/i,
        })

        fireEvent.click(botonConsultar)

        const alerta = await screen.findByRole('alert')

        expect(alerta.textContent).toContain(
            'No se pudieron obtener las estadísticas.',
        )
    })

    it('no muestra el resumen a usuarios que no son administradores', () => {
        metricasMocks.roles = ['paciente']

        const { container } = render(<ResumenMetricasHome />)

        expect(container.firstChild).toBeNull()
    })
    it('muestra las métricas y el gráfico cuando la API devuelve datos', async () => {
        metricasMocks.obtenerOcupacion.mockResolvedValue({
            data: {
                desde: '2026-12-14T00:00:00-03:00',
                hasta: '2026-12-21T00:00:00-03:00',
                profesional_id: null,
                segundos_disponibles: 36000,
                segundos_ocupados: 7200,
                tasa: 0.2,
                metodologia: 'agenda_actual',
            },
        })

        metricasMocks.obtenerAusentismo.mockResolvedValue({
            data: {
                desde: '2026-12-14T00:00:00-03:00',
                hasta: '2026-12-21T00:00:00-03:00',
                profesional_id: null,
                atendidos: 8,
                ausentes: 2,
                tasa: 0.2,
            },
        })

        render(<ResumenMetricasHome />)

        fireEvent.click(
            await screen.findByRole('button', { name: /consultar/i }),
        )

        expect(
            await screen.findByRole('img', {
                name: 'Ocupación del 20.0 por ciento',
            }),
        ).toBeTruthy()

        expect(screen.getAllByText('20.0%')).toHaveLength(2)
        expect(screen.getByText('Horas disponibles: 10.00')).toBeTruthy()
        expect(screen.getByText('Horas ocupadas: 2.00')).toBeTruthy()
        expect(screen.getByText('Turnos atendidos: 8')).toBeTruthy()
        expect(screen.getByText('Turnos ausentes: 2')).toBeTruthy()
    })
})
