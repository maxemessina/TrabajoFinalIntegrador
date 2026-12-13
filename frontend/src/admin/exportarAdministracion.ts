
import writeExcelFile from 'write-excel-file/browser'
import type { User } from '../api/auth.ts'
import { listarUsuarios, type FiltrosUsuarios } from '../api/adminUsuarios.ts'
import { listarCatalogos, type TipoCatalogo } from '../api/adminCatalogos.ts'
import type { Catalogo } from '../api/profesionales.ts'
import { abrirVentanaImpresion, imprimirTabla } from '../reports/print.ts'

type FiltrosExportacionUsuarios = Omit<FiltrosUsuarios, 'page' | 'limit'>

function formatearFecha(fecha: string) {
    const valor = new Date(fecha)
    return Number.isNaN(valor.getTime())
        ? fecha
        : valor.toLocaleDateString('es-AR')
}

function datosUsuario(usuario: User): string[] {
    return [
        usuario.nombre,
        usuario.apellido,
        usuario.email,
        usuario.telefono ?? 'No informado',
        usuario.estado,
        usuario.roles.join(', '),
        formatearFecha(usuario.creado_en)
    ]
}

export async function recolectarUsuarios(
    filtros: FiltrosExportacionUsuarios,
    token: string,
    obtenerPagina: typeof listarUsuarios = listarUsuarios
) {
    const resultados: User[] = []
    let pagina = 1

    while (true) {
        const respuesta = await obtenerPagina(
            { ...filtros, page: pagina, limit: 10 },
            token
        )

        if (!respuesta) {
            throw new Error('No se pudo obtener el listado de usuarios.')
        }

        resultados.push(...respuesta.data)

        if (pagina >= respuesta.meta.totalPages) break

        pagina++
    }

    return resultados
}

export async function recolectarCatalogos(
    tipo: TipoCatalogo,
    token: string,
    busqueda = '',
    estado = '',
    orden = 'asc',
    obtenerPagina: typeof listarCatalogos = listarCatalogos
) {
    const resultados: Catalogo[] = []
    let pagina = 1

    while (true) {
        const respuesta = await obtenerPagina(
            tipo,
            token,
            pagina,
            busqueda,
            estado,
            orden
        )

        if (!respuesta) {
            throw new Error('No se pudo obtener el listado de catálogos.')
        }

        resultados.push(...respuesta.data)

        if (pagina >= respuesta.meta.totalPages) break

        pagina++
    }

    return resultados
}

function datosCatalogo(catalogo: Catalogo, tipo: TipoCatalogo) {
    return tipo === 'zonas'
        ? [
            catalogo.nombre,
            catalogo.provincia ?? 'No informada',
            catalogo.activa ? 'Activa' : 'Inactiva'
        ]
        : [
            catalogo.nombre,
            catalogo.activa ? 'Activa' : 'Inactiva'
        ]
}

export async function exportarUsuariosPDF(
    filtros: FiltrosExportacionUsuarios,
    token: string
) {
    const usuarios = await recolectarUsuarios(filtros, token)
    const ventana = abrirVentanaImpresion('Usuarios - Portal de Salud')

    imprimirTabla(
        ventana,
        'Usuarios - Portal de Salud',
        ['Nombre', 'Apellido', 'Email', 'Teléfono', 'Estado', 'Roles', 'Fecha de creación'],
        usuarios.map(datosUsuario)
    )
}

export async function exportarUsuariosXLSX(
    filtros: FiltrosExportacionUsuarios,
    token: string
) {
    const usuarios = await recolectarUsuarios(filtros, token)

    const filas = [
        ['Nombre', 'Apellido', 'Email', 'Teléfono', 'Estado', 'Roles', 'Fecha de creación'],
        ...usuarios.map(datosUsuario)
    ]

    await writeExcelFile(
        filas.map((fila, indice) =>
            fila.map(valor => ({
                value: valor,
                ...(indice === 0
                    ? {
                        fontWeight: 'bold' as const,
                        backgroundColor: '#0F766E',
                        textColor: '#FFFFFF'
                    }
                    : {})
            }))
        ),
        {
            columns: [
                { width: 20 },
                { width: 20 },
                { width: 32 },
                { width: 18 },
                { width: 14 },
                { width: 25 },
                { width: 20 }
            ]
        }
    ).toFile('usuarios-portal-salud.xlsx')
}

export async function exportarCatalogosPDF(
    tipo: TipoCatalogo,
    token: string,
    busqueda = '',
    estado = '',
    orden = 'asc'
) {
    const catalogos = await recolectarCatalogos(
        tipo, token, busqueda, estado, orden
    )

    const columnas = tipo === 'zonas'
        ? ['Nombre', 'Provincia', 'Estado']
        : ['Nombre', 'Estado']

    const ventana = abrirVentanaImpresion(`${tipo} - Portal de Salud`)

    imprimirTabla(
        ventana,
        `${tipo === 'zonas' ? 'Zonas' : 'Especialidades'} - Portal de Salud`,
        columnas,
        catalogos.map(catalogo => datosCatalogo(catalogo, tipo))
    )
}

export async function exportarCatalogosXLSX(
    tipo: TipoCatalogo,
    token: string,
    busqueda = '',
    estado = '',
    orden = 'asc'
) {
    const catalogos = await recolectarCatalogos(
        tipo, token, busqueda, estado, orden
    )

    const columnas = tipo === 'zonas'
        ? ['Nombre', 'Provincia', 'Estado']
        : ['Nombre', 'Estado']

    const filas = [
        columnas,
        ...catalogos.map(catalogo => datosCatalogo(catalogo, tipo))
    ]

    await writeExcelFile(
        filas.map((fila, indice) =>
            fila.map(valor => ({
                value: valor,
                ...(indice === 0
                    ? {
                        fontWeight: 'bold' as const,
                        backgroundColor: '#0F766E',
                        textColor: '#FFFFFF'
                    }
                    : {})
            }))
        ),
        {
            columns: columnas.map(() => ({ width: 25 }))
        }
    ).toFile(`${tipo}-portal-salud.xlsx`)
}
