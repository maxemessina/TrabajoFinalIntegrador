import { obtenerZonas, obtenerEspecialidades } from './profesionales'
import type { Catalogo } from './profesionales'

async function obtenerCatalogoCompleto(
    consultar: typeof obtenerZonas | typeof obtenerEspecialidades,
    signal?: AbortSignal
): Promise<Catalogo[]> {
    const resultado = await consultar(1, signal)

    if (!resultado) {
        throw new Error('No se pudo cargar el catálogo.')
    }

    const elementos = [...resultado.data]

    for (let pagina = 2; pagina <= resultado.meta.totalPages; pagina++) {
        const siguiente = await consultar(pagina, signal)

        if (!siguiente) {
            throw new Error('No se pudo completar el catálogo.')
        }

        elementos.push(...siguiente.data)
    }

    return elementos
}

export function obtenerTodasLasZonas(signal?: AbortSignal) {
    return obtenerCatalogoCompleto(obtenerZonas, signal)
}

export function obtenerTodasLasEspecialidades(signal?: AbortSignal) {
    return obtenerCatalogoCompleto(obtenerEspecialidades, signal)
}