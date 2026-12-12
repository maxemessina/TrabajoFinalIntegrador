
import { obtenerProfesionales } from '../api/profesionales'
import { collectPages } from '../api/pagination'
import { abrirVentanaImpresion } from '../reports/print'
import type { Catalogo, FiltrosProfesionales} from '../api/profesionales'

export async function exportarProfesionales(
    filtros: FiltrosProfesionales,
    zonas: Catalogo[],
    especialidades: Catalogo[]
) {
    const ventana = abrirVentanaImpresion('Directorio de profesionales')

    try {
        ventana.document.title = 'Directorio de profesionales'
        ventana.document.body.textContent = 'Preparando reporte...'

        const profesionales = await collectPages(async (page, limit) => {
            const resultado = await obtenerProfesionales({ ...filtros, page, limit })
            if (!resultado) throw new Error('No se pudo completar la exportación.')
            return resultado
        })

        const documento = ventana.document

        documento.body.replaceChildren()

        const estilo = documento.createElement('style')

        estilo.textContent = `
            body {
                font-family: Arial, sans-serif;
                padding: 24px;
                color: #17343f;
            }

            h1 {
                color: #095b6d;
            }

            table {
                width: 100%;
                border-collapse: collapse;
                font-size: 12px;
            }

            th, td {
                padding: 10px;
                border: 1px solid #ccc;
                text-align: left;
            }

            th {
                background: #e8f1f3;
            }

            tr {
                break-inside: avoid;
            }

            .perfil-detalle {
                margin-top: 20px;
                overflow-wrap: anywhere;
            }

            .perfil-detalle p, .perfil-detalle li {
                white-space: pre-wrap;
            }
        `

        documento.head.appendChild(estilo)

        const titulo = documento.createElement('h1')
        titulo.textContent = 'Portal Salud - Directorio de profesionales'

        const total = documento.createElement('p')
        total.textContent = `Total de profesionales: ${profesionales.length}`

        const fecha = documento.createElement('p')
        fecha.textContent = `Fecha: ${new Date().toLocaleDateString('es-AR')}`

        const tabla = documento.createElement('table')
        const encabezado = tabla.createTHead().insertRow()

        const columnas = [
            'Nombre y apellido',
            'Matrícula',
            'Zona',
            'Especialidades',
            'Dirección'
        ]

        columnas.forEach(columna => {
            const celda = documento.createElement('th')
            celda.textContent = columna
            encabezado.appendChild(celda)
        })

        const cuerpo = tabla.createTBody()

        profesionales.forEach(p => {
            const fila = cuerpo.insertRow()

            const datos = [
                `${p.nombre} ${p.apellido}`,
                p.matricula,
                zonas.find(z => z.id === p.zona_id)?.nombre
                    ?? 'No informada',
                p.especialidad_ids.map(id =>
                    especialidades.find(e => e.id === id)?.nombre
                        ?? 'No informada'
                ).join(', '),
                p.direccion_atencion
            ]

            datos.forEach(dato => {
                fila.insertCell().textContent = dato
            })
        })

        const detalles = documento.createElement('section')
        const tituloDetalles = documento.createElement('h2')
        tituloDetalles.textContent = 'Información pública de los profesionales'
        detalles.appendChild(tituloDetalles)

        profesionales.forEach(p => {
            const perfil = documento.createElement('article')
            perfil.className = 'perfil-detalle'
            const nombre = documento.createElement('h3')
            nombre.textContent = `${p.nombre} ${p.apellido}`
            const descripcion = documento.createElement('p')
            descripcion.textContent = `Descripción: ${p.descripcion || 'No informada'}`
            const contacto = documento.createElement('p')
            contacto.textContent = `Contacto público: ${p.contacto_publico || 'No informado'}`
            const tituloTrabajos = documento.createElement('h4')
            tituloTrabajos.textContent = 'Trabajos publicados'
            perfil.append(nombre, descripcion, contacto, tituloTrabajos)

            if (p.trabajos.length === 0) {
                const vacio = documento.createElement('p')
                vacio.textContent = 'Sin trabajos publicados.'
                perfil.appendChild(vacio)
            } else {
                const lista = documento.createElement('ul')
                p.trabajos.forEach(trabajo => {
                    const item = documento.createElement('li')
                    item.textContent = trabajo.descripcion
                        ? `${trabajo.titulo}: ${trabajo.descripcion}`
                        : trabajo.titulo
                    lista.appendChild(item)
                })
                perfil.appendChild(lista)
            }
            detalles.appendChild(perfil)
        })

        documento.body.append(titulo, fecha, total, tabla, detalles)

        ventana.focus()
        ventana.print()

    } catch (error) {
        ventana.close()
        throw error
    }
}

export async function exportarProfesionalesXlsx(
    filtros: FiltrosProfesionales,
    zonas: Catalogo[],
    especialidades: Catalogo[],
): Promise<Blob> {
    const profesionales = await collectPages(async (page, limit) => {
        const resultado = await obtenerProfesionales({ ...filtros, page, limit })
        if (!resultado) throw new Error('No se pudo completar la exportación.')
        return resultado
    })
    const { default: writeExcelFile } = await import('write-excel-file/universal')
    return writeExcelFile([
        ['Directorio de profesionales'],
        ['Total de profesionales', profesionales.length],
        [],
        ['Nombre', 'Apellido', 'Matrícula', 'Zona', 'Especialidades', 'Dirección', 'Contacto público'],
        ...profesionales.map(profesional => [
            profesional.nombre,
            profesional.apellido,
            profesional.matricula,
            zonas.find(zona => zona.id === profesional.zona_id)?.nombre ?? 'No informada',
            profesional.especialidad_ids.map(id =>
                especialidades.find(especialidad => especialidad.id === id)?.nombre ?? 'No informada'
            ).join(', '),
            profesional.direccion_atencion,
            profesional.contacto_publico ?? 'No informado',
        ]),
    ], { sheet: 'Profesionales', columns: [
        { width: 22 }, { width: 22 }, { width: 18 }, { width: 22 },
        { width: 30 }, { width: 30 }, { width: 30 },
    ] }).toBlob()
}
