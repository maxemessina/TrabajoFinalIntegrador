import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Server } from 'node:http'
import { createApp } from '../../../backend/src/app.ts'
import { createApiClient, ApiError } from '../../src/api/client.ts'
import { createAuthApi } from '../../src/api/auth.ts'
import { buildTurnosPdf, buildTurnosWorkbook, collectTurnosForExport } from '../../src/features/turnos/export-turnos.ts'
import { createTurnosApi } from '../../src/features/turnos/turnos.ts'

const PROFESIONAL_DEMO_ID = '99999999-9999-4999-8999-999999999999'
let server: Server
let turnos: ReturnType<typeof createTurnosApi>
let auth: ReturnType<typeof createAuthApi>

function proximoLunes() {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const parte = (tipo: string) => Number(partes.find((item) => item.type === tipo)?.value)
  const fecha = new Date(Date.UTC(parte('year'), parte('month') - 1, parte('day')))
  const diferencia = (8 - fecha.getUTCDay()) % 7 || 7
  fecha.setUTCDate(fecha.getUTCDate() + diferencia)
  return fecha.toISOString().slice(0, 10)
}

before(async () => {
  const listener = createApp({ corsOrigin: 'http://localhost:5173' }, undefined, 'mock')
    .listen(0, '127.0.0.1')
  server = await new Promise<Server>((resolve, reject) => {
    listener.once('listening', () => resolve(listener))
    listener.once('error', reject)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('El servidor mock no tiene puerto TCP')
  const client = createApiClient(`http://127.0.0.1:${address.port}/api/v1`)
  auth = createAuthApi(client)
  turnos = createTurnosApi(client)
})

after(async () => {
  if (server) await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve())
  })
})

test('el cliente reserva, consulta, reprograma, cancela y exporta turnos mock', async () => {
  const registered = await auth.register({
    nombre: 'Turnos', apellido: 'Frontend',
    email: 'turnos-frontend@ejemplo.invalid', password: 'ClaveFicticia1',
  })
  const patient = await auth.login(registered.usuario.email, 'ClaveFicticia1')
  const professional = await auth.login('profesional@ejemplo.invalid', 'Demo123456')
  const day = proximoLunes()
  const disponibilidad = await turnos.getDisponibilidad(PROFESIONAL_DEMO_ID, day, day)
  assert.ok(disponibilidad.length > 2)
  const firstSlot = disponibilidad[0]
  const secondSlot = disponibilidad[1]
  const thirdSlot = disponibilidad[2]
  if (!firstSlot || !secondSlot || !thirdSlot) throw new Error('No hay suficientes franjas disponibles')

  const created = await turnos.crearTurno(patient.access_token, PROFESIONAL_DEMO_ID, firstSlot.inicio)
  assert.equal(created.estado, 'reservado')
  assert.equal(created.version, 1)
  assert.equal((await turnos.getTurno(professional.access_token, created.id)).id, created.id)

  const endDate = new Date(`${day}T00:00:00-03:00`)
  endDate.setUTCDate(endDate.getUTCDate() + 1)
  const filters = {
    desde: `${day}T00:00:00-03:00`,
    hasta: endDate.toISOString(),
    estado: 'reservado' as const,
    sortBy: 'inicio' as const,
    order: 'asc' as const,
  }
  const visible = await turnos.getTurnos(patient.access_token, filters)
  assert.equal(visible.meta.total, 1)
  const exported = await collectTurnosForExport(turnos, patient.access_token, filters, visible.meta.total)
  assert.deepEqual(exported.map((turno) => turno.id), [created.id])
  assert.ok((await buildTurnosWorkbook(exported, 'Agenda')).size > 0)
  const pdf = await buildTurnosPdf(exported, 'Agenda')
  assert.match(new TextDecoder().decode(await pdf.arrayBuffer()), /^%PDF-/)

  const secondCreated = await turnos.crearTurno(patient.access_token, PROFESIONAL_DEMO_ID, thirdSlot.inicio)
  const firstPage = await turnos.getTurnos(patient.access_token, { ...filters, page: 1, limit: 1 })
  const secondPage = await turnos.getTurnos(patient.access_token, { ...filters, page: 2, limit: 1 })
  assert.equal(firstPage.meta.total, 2)
  assert.equal(firstPage.meta.totalPages, 2)
  assert.deepEqual(firstPage.data.map((turno) => turno.id), [created.id])
  assert.deepEqual(secondPage.data.map((turno) => turno.id), [secondCreated.id])
  assert.ok(firstPage.data[0]!.inicio < secondPage.data[0]!.inicio)
  await turnos.cancelarTurno(patient.access_token, secondCreated)
  const moved = await turnos.reprogramarTurno(patient.access_token, created, secondSlot.inicio)
  assert.equal(moved.version, 2)
  assert.equal(moved.inicio, secondSlot.inicio)
  await assert.rejects(
    turnos.reprogramarTurno(patient.access_token, created, thirdSlot.inicio),
    (error) => error instanceof ApiError && error.status === 409,
  )

  const canceled = await turnos.cancelarTurno(patient.access_token, moved)
  assert.equal(canceled.estado, 'cancelado')
  assert.equal(canceled.version, 3)
})
