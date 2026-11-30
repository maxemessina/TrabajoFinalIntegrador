
import writeExcelFile from 'write-excel-file/browser'
import type { Ocupacion, Ausentismo, Trafico } from '../api/metricas'

type DatosExportacion = {
    periodo: string
    profesional: string
    ocupacion: Ocupacion | null
    ausentismo: Ausentismo | null
    trafico: Trafico | null
}

export async function exportarMetricasXLSX(datos: DatosExportacion) {
    const filas: (string | number)[][] = [
        ['PORTAL DE SALUD - REPORTE ADMINISTRATIVO'],
        ['Período', datos.periodo],
        ['Profesional', datos.profesional],
        [],
        ['Reporte', 'Indicador', 'Resultado']
    ]

    if (datos.ocupacion) {
        filas.push(
            [
                'Ocupación',
                'Horas disponibles',
                datos.ocupacion.segundos_disponibles / 3600
            ],
            [
                'Ocupación',
                'Horas ocupadas',
                datos.ocupacion.segundos_ocupados / 3600
            ],
            [
                'Ocupación',
                'Porcentaje de ocupación',
                datos.ocupacion.tasa === null
                    ? 'Sin datos'
                    : `${(datos.ocupacion.tasa * 100).toFixed(2)}%`
            ],
            [
                'Ocupación',
                'Metodología',
                'Agenda actual'
            ]
        )
    } else {
        filas.push(['Ocupación', 'Reporte no disponible'])
    }

    if (datos.ausentismo) {
        filas.push(
            [
                'Ausentismo',
                'Turnos atendidos',
                datos.ausentismo.atendidos
            ],
            [
                'Ausentismo',
                'Turnos ausentes',
                datos.ausentismo.ausentes
            ],
            [
                'Ausentismo',
                'Porcentaje de ausentismo',
                datos.ausentismo.tasa === null
                    ? 'Sin datos'
                    : `${(datos.ausentismo.tasa * 100).toFixed(2)}%`
            ]
        )
    } else {
        filas.push(['Ausentismo', 'Reporte no disponible'])
    }

    if (datos.trafico) {
        filas.push(
            [
                'Tráfico',
                'Visitas al inicio',
                datos.trafico.visita_inicio
            ],
            [
                'Tráfico',
                'Visitas a perfiles',
                datos.trafico.visita_perfil
            ],
            [
                'Tráfico',
                'Total de visitas',
                datos.trafico.visita_inicio +
                    datos.trafico.visita_perfil
            ]
        )
    } else {
        filas.push(['Tráfico', 'Reporte no disponible'])
    }

    filas.push(
        [],
        ['METODOLOGÍA'],
        ['Ocupación', 'Tiempo ocupado / tiempo disponible x 100'],
        ['Ausentismo', 'Ausentes / (atendidos + ausentes) x 100'],
        ['Tráfico', 'Eventos de visita, no visitantes únicos']
    )

    const celdas = filas.map((fila, indice) =>
        fila.map(valor => ({
            value: valor,
            ...(indice === 0 || indice === 4
                ? {
                    fontWeight: 'bold' as const,
                    backgroundColor: '#0F766E',
                    textColor: '#FFFFFF'
                }
                : {})
        }))
    )

    await writeExcelFile(celdas, {
        columns: [
            { width: 30 },
            { width: 55 },
            { width: 25 }
        ]
    }).toFile('reporte-portal-salud.xlsx')
}
