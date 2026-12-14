
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { User } from '../src/api/auth.ts'
import type { Catalogo } from '../src/api/profesionales.ts'
import {
    recolectarUsuarios,
    recolectarCatalogos,
} from '../src/admin/exportarAdministracion.ts'

const usuario = (id: string): User => ({
    id,
    nombre: `Nombre ${id}`,
    apellido: 'Pérez',
    email: `usuario${id}@test.com`,
    telefono: null,
    estado: 'activo',
    roles: ['administrador'],
    creado_en: '2026-12-13T10:00:00.000Z',
    actualizado_en: '2026-12-13T10:00:00.000Z',
})

const zona = (id: string): Catalogo => ({
    id,
    nombre: `Zona ${id}`,
    provincia: 'Buenos Aires',
    activa: true,
})

test('la exportación de usuarios conserva filtros y reúne todas las páginas', async () => {
    const llamadas: Array<{ page?: number; limit?: number; q?: string; estado?: string; rol?: string; order?: string }> = []

    const resultado = await recolectarUsuarios(
        { q: 'Pérez', estado: 'activo', rol: 'administrador', order: 'desc' },
        'token-prueba',
        async (filtros, token) => {
            assert.equal(token, 'token-prueba')
            llamadas.push(filtros)

            const data = filtros.page === 1
                ? Array.from({ length: 10 }, (_, i) => usuario(String(i + 1)))
                : [usuario('11')]

            return {
                data,
                meta: {
                    page: filtros.page!,
                    limit: filtros.limit!,
                    total: 11,
                    totalPages: 2,
                },
            }
        }
    )

    assert.equal(resultado.length, 11)
    assert.deepEqual(llamadas.map(llamada => llamada.page), [1, 2])

    for (const llamada of llamadas) {
        assert.equal(llamada.q, 'Pérez')
        assert.equal(llamada.estado, 'activo')
        assert.equal(llamada.rol, 'administrador')
        assert.equal(llamada.order, 'desc')
        assert.equal(llamada.limit, 10)
    }

    assert.equal('password' in resultado[0], false)
    assert.equal('password_hash' in resultado[0], false)
})

test('la exportación de zonas conserva filtros y reúne todas las páginas', async () => {
    const llamadas: Array<{ pagina: number | undefined; busqueda: string | undefined; estado: string | undefined; orden: string | undefined }> = []

    const resultado = await recolectarCatalogos(
        'zonas',
        'token-prueba',
        'Centro',
        'true',
        'desc',
        async (tipo, token, pagina, busqueda, estado, orden) => {
            assert.equal(tipo, 'zonas')
            assert.equal(token, 'token-prueba')

            llamadas.push({ pagina, busqueda, estado, orden })

            return {
                data: pagina === 1
                    ? Array.from({ length: 10 }, (_, i) => zona(String(i + 1)))
                    : [zona('11')],
                meta: {
                    page: pagina ?? 1,
                    limit: 10,
                    total: 11,
                    totalPages: 2,
                },
            }
        }
    )

    assert.equal(resultado.length, 11)
    assert.deepEqual(llamadas.map(llamada => llamada.pagina), [1, 2])

    for (const llamada of llamadas) {
        assert.equal(llamada.busqueda, 'Centro')
        assert.equal(llamada.estado, 'true')
        assert.equal(llamada.orden, 'desc')
    }
})

test('la exportación de especialidades reúne todas las páginas', async () => {
    const resultado = await recolectarCatalogos(
        'especialidades',
        'token-prueba',
        '',
        '',
        'asc',
        async (tipo, _token, pagina) => ({
            data: [zona(tipo === 'especialidades' ? 'Cardiología' : 'Otra')],
            meta: {
                page: pagina ?? 1,
                limit: 10,
                total: 1,
                totalPages: 1,
            },
        })
    )

    assert.equal(resultado.length, 1)
    assert.equal(resultado[0].nombre, 'Zona Cardiología')
})

test('la exportación informa cuando falla la consulta de usuarios', async () => {
    await assert.rejects(
        recolectarUsuarios(
            {},
            'token-prueba',
            async () => null
        ),
        /No se pudo obtener el listado de usuarios/
    )
})

test('la exportación informa cuando falla la consulta de catálogos', async () => {
    await assert.rejects(
        recolectarCatalogos(
            'zonas',
            'token-prueba',
            '',
            '',
            'asc',
            async () => null
        ),
        /No se pudo obtener el listado de catálogos/
    )
})
