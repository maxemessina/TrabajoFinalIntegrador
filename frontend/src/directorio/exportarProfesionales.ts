
import { obtenerProfesionales } from '../api/profesionales'
import type { Profesional, Catalogo, FiltrosProfesionales} from '../api/profesionales'

export async function exportarProfesionales(
    filtros: FiltrosProfesionales,
    zonas: Catalogo[],
    especialidades: Catalogo[]
) {
    const ventana = window.open('', '_blank')

    if (!ventana) {
        throw new Error('Permití las ventanas emergentes para exportar.')
    }

    try {
        ventana.document.title = 'Directorio de profesionales'
        ventana.document.body.textContent = 'Preparando reporte...'

        const resultado = await obtenerProfesionales({
            ...filtros,
            page: 1,
            limit: 10
        })

        if (!resultado) {
            throw new Error('No se pudo obtener el listado.')
        }

        const profesionales: Profesional[] = [...resultado.data]

        for (let pagina = 2; pagina <= resultado.meta.totalPages; pagina++) {
            const siguiente = await obtenerProfesionales({
                ...filtros,
                page: pagina,
                limit: 10
            })

            if (!siguiente) {
                throw new Error('No se pudo completar la exportación.')
            }

            profesionales.push(...siguiente.data)
        }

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
