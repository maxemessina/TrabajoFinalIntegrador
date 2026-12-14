import assert from 'node:assert/strict'
import { test } from 'node:test'
import { strFromU8, unzipSync } from 'fflate'
import type { Catalogo, FiltrosProfesionales, Profesional } from '../src/api/profesionales.ts'
import {
    crearLibroProfesionales,
    recolectarProfesionalesParaExportar,
} from '../src/directorio/exportarProfesionales.ts'

const profesional = (id: string): Profesional => ({
    id,
    nombre: `Nombre ${id}`,
    apellido: 'Pérez',
    zona_id: 'zona-1',
    matricula: `MAT-${id}`,
    descripcion: 'Descripción pública',
    direccion_atencion: 'Calle 123',
    foto_url: null,
    contacto_publico: null,
    zona_horaria: 'America/Argentina/Buenos_Aires',
    duracion_consulta_min: 30,
    especialidad_ids: ['esp-1'],
    trabajos: [],
})

const zonas: Catalogo[] = [{ id: 'zona-1', nombre: 'Zona Centro', activa: true }]
const especialidades: Catalogo[] = [{ id: 'esp-1', nombre: 'Clínica', activa: true }]

test('la exportación conserva los filtros y reúne todas las páginas', async () => {
    const filtros: FiltrosProfesionales = {
        q: 'Pérez', zona_id: 'zona-1', especialidad_id: 'esp-1', order: 'desc', sortBy: 'apellido',
    }
    const llamadas: Array<FiltrosProfesionales> = []
    const resultado = await recolectarProfesionalesParaExportar(filtros, async consulta => {
        if (!consulta) {
            throw new Error('No se recibió la consulta esperada')
        }

        llamadas.push(consulta)
        const data = consulta.page === 1
            ? Array.from({ length: 100 }, (_, index) => profesional(String(index + 1)))
            : [profesional('101')]
        return {
            data,
            meta: { page: consulta.page!, limit: consulta.limit!, total: 101, totalPages: 2 },
        }
    })

    assert.equal(resultado.length, 101)
    assert.equal(llamadas.length, 2)
    for (const llamada of llamadas) {
        assert.equal(llamada.q, 'Pérez')
        assert.equal(llamada.zona_id, 'zona-1')
        assert.equal(llamada.especialidad_id, 'esp-1')
        assert.equal(llamada.order, 'desc')
        assert.equal(llamada.sortBy, 'apellido')
        assert.equal(llamada.limit, 10)
    }
    assert.deepEqual(llamadas.map(llamada => llamada.page), [1, 2])
})

test('el XLSX incluye todos los profesionales y los nombres de zona y especialidad', async () => {
    const blob = await crearLibroProfesionales([profesional('1')], zonas, especialidades)
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    const workbook = strFromU8(files['xl/workbook.xml'])
    const strings = strFromU8(files['xl/sharedStrings.xml'])
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml'])

    assert.match(workbook, /name="Profesionales"/)
    assert.match(strings, /Nombre 1/)
    assert.match(strings, /Zona Centro/)
    assert.match(strings, /Clínica/)
    assert.match(strings, /No informado/)
    assert.match(sheet, /<c r="B2"><v>1<\/v><\/c>/)
})

test('el XLSX informa correctamente cuando no hay profesionales', async () => {
    const blob = await crearLibroProfesionales([], zonas, especialidades)
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml'])
    assert.match(sheet, /<c r="B2"><v>0<\/v><\/c>/)
})
