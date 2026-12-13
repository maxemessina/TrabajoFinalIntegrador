
import { obtenerProfesionales } from '../api/profesionales.ts'
import { abrirVentanaImpresion } from '../reports/print.ts'
import type { Catalogo, FiltrosProfesionales, Profesional } from '../api/profesionales.ts'

export async function recolectarProfesionalesParaExportar(
    filtros: FiltrosProfesionales,
    obtenerPagina: typeof obtenerProfesionales = obtenerProfesionales,
): Promise<Profesional[]> {
    const profesionales: Profesional[] = []
    const limite = 10
    let pagina = 1

    while (true) {
        const resultado = await obtenerPagina({
            ...filtros,
            page: pagina,
            limit: limite,
        })

        if (!resultado) {
            throw new Error('No se pudo completar la exportación.')
        }

        profesionales.push(...resultado.data)

        if (pagina >= resultado.meta.totalPages) {
            break
        }

        pagina++
    }

    return profesionales
}

export async function crearLibroProfesionales(
    profesionales: Profesional[],
    zonas: Catalogo[],
    especialidades: Catalogo[],
): Promise<Blob> {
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
    ], {
        sheet: 'Profesionales',
        columns: [
            { width: 22 }, { width: 22 }, { width: 18 }, { width: 22 },
            { width: 30 }, { width: 30 }, { width: 30 },
        ],
    }).toBlob()
}

export async function exportarProfesionales(
    filtros: FiltrosProfesionales,
    zonas: Catalogo[],
    especialidades: Catalogo[],
) {
    const ventana = abrirVentanaImpresion('Directorio de profesionales')

    try {
        ventana.document.title = 'Directorio de profesionales'
        ventana.document.body.textContent = 'Preparando reporte...'

        const profesionales = await recolectarProfesionalesParaExportar(filtros)

        const documento = ventana.document
        documento.body.replaceChildren()

        const titulo = documento.createElement('h1')
        titulo.textContent = 'Portal Salud - Directorio de profesionales'

        const total = documento.createElement('p')
        total.textContent = `Total de profesionales: ${profesionales.length}`

        const fecha = documento.createElement('p')
        fecha.textContent = `Fecha: ${new Date().toLocaleDateString('es-AR')}`

        const tabla = documento.createElement('table')
        const encabezado = tabla.createTHead().insertRow()
        const columnas = ['Nombre y apellido', 'Matrícula', 'Zona', 'Especialidades', 'Dirección']

        columnas.forEach(columna => {
            const celda = documento.createElement('th')
            celda.textContent = columna
            encabezado.appendChild(celda)
        })

        const cuerpo = tabla.createTBody()

        profesionales.forEach(profesional => {
            const fila = cuerpo.insertRow()

            const datos = [
                `${profesional.nombre} ${profesional.apellido}`,
                profesional.matricula,
                zonas.find(zona => zona.id === profesional.zona_id)?.nombre ?? 'No informada',
                profesional.especialidad_ids.map(id =>
                    especialidades.find(especialidad => especialidad.id === id)?.nombre ?? 'No informada'
                ).join(', '),
                profesional.direccion_atencion,
            ]

            datos.forEach(dato => {
                fila.insertCell().textContent = dato
            })
        })

        const detalles = documento.createElement('section')
        const tituloDetalles = documento.createElement('h2')
        tituloDetalles.textContent = 'Información pública de los profesionales'
        detalles.appendChild(tituloDetalles)

        profesionales.forEach(profesional => {
            const perfil = documento.createElement('article')
            perfil.className = 'perfil-detalle'

            const nombre = documento.createElement('h3')
            nombre.textContent = `${profesional.nombre} ${profesional.apellido}`

            const descripcion = documento.createElement('p')
            descripcion.textContent = `Descripción: ${profesional.descripcion || 'No informada'}`

            const contacto = documento.createElement('p')
            contacto.textContent = `Contacto público: ${profesional.contacto_publico || 'No informado'}`

            const tituloTrabajos = documento.createElement('h4')
            tituloTrabajos.textContent = 'Trabajos publicados'

            perfil.append(nombre, descripcion, contacto, tituloTrabajos)

            if (profesional.trabajos.length === 0) {
                const vacio = documento.createElement('p')
                vacio.textContent = 'Sin trabajos publicados.'
                perfil.appendChild(vacio)
            } else {
                const lista = documento.createElement('ul')

                profesional.trabajos.forEach(trabajo => {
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
    const profesionales = await recolectarProfesionalesParaExportar(filtros)
    return crearLibroProfesionales(profesionales, zonas, especialidades)
}
