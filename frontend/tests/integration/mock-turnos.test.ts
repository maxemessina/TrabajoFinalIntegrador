import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import type { Server } from 'node:http'
import { createApp } from '../../../backend/src/app.ts'
import { createApiClient, ApiError } from '../../src/api/client.ts'
import { createAuthApi } from '../../src/api/auth.ts'
import { buildTurnosWorkbook, collectTurnosForExport } from '../../src/features/turnos/export-turnos.ts'
import { createTurnosApi } from '../../src/features/turnos/turnos.ts'

const PROFESIONAL_DEMO_ID = '99999999-9999-4999-8999-999999999999'
let server: Server
let turnos: ReturnType<typeof createTurnosApi>
let auth: ReturnType<typeof createAuthApi>
let base: string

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
  base = `http://127.0.0.1:${address.port}/api/v1`
  const client = createApiClient(base)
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

test('se consulta y reserva la disponibilidad del profesional elegido', async () => {
  const admin = await auth.login('admin@ejemplo.invalid', 'Demo123456')
  const registered = await auth.register({
    nombre: 'Segunda', apellido: 'Profesional',
    email: 'otra-profesional@ejemplo.invalid', password: 'ClaveFicticia1',
  })
  const publicResponse = await fetch(`${base}/profesionales/${PROFESIONAL_DEMO_ID}`)
  assert.equal(publicResponse.status, 200)
  const demo = (await publicResponse.json()).data
  const createdResponse = await fetch(`${base}/admin/profesionales`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${admin.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      usuario_id: registered.usuario.id, zona_id: demo.zona_id, matricula: 'DEMO-OTRA',
      direccion_atencion: 'Dirección ficticia', duracion_consulta_min: 30,
      especialidad_ids: demo.especialidad_ids, visible: true,
    }),
  })
  assert.equal(createdResponse.status, 201)
  const professional = (await createdResponse.json()).data
  const account = await auth.login(registered.usuario.email, 'ClaveFicticia1')
  const schedule = await fetch(`${base}/profesionales/${professional.id}/horarios`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${account.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      dia_semana: 1, hora_inicio: '14:00:00', hora_fin: '15:00:00', vigente_desde: '2020-01-01',
    }),
  })
  assert.equal(schedule.status, 201)
  const day = proximoLunes()
  const slots = await turnos.getDisponibilidad(professional.id, day, day)
  assert.equal(slots.length, 2)
  assert.equal(slots[0]?.inicio, `${day}T17:00:00.000Z`)
  const demoSlots = await turnos.getDisponibilidad(PROFESIONAL_DEMO_ID, day, day)
  assert.ok(demoSlots.every(slot => slot.inicio !== slots[0]?.inicio))
  const patient = await auth.login('paciente@ejemplo.invalid', 'Demo123456')
  const firstSlot = slots[0]
  if (!firstSlot) throw new Error('No hay franjas disponibles para el profesional elegido')
  const booked = await turnos.crearTurno(patient.access_token, professional.id, firstSlot.inicio)
  assert.equal(booked.profesional_id, professional.id)
})

test('una cuenta multirrol separa sus reservas personales de su agenda profesional', async () => {
  const admin = await auth.login('admin@ejemplo.invalid', 'Demo123456')
  const professional = await auth.login('profesional@ejemplo.invalid', 'Demo123456')
  const headers = { Authorization: `Bearer ${professional.access_token}` }
  const meResponse = await fetch(`${base}/me`, { headers })
  assert.equal(meResponse.status, 200)
  const user = (await meResponse.json()).data
  const rolesResponse = await fetch(`${base}/usuarios/${user.id}/roles`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${admin.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ roles: ['paciente', 'profesional'] }),
  })
  assert.equal(rolesResponse.status, 200)
  const patientsResponse = await fetch(`${base}/pacientes?page=1&limit=100`, { headers })
  assert.equal(patientsResponse.status, 200)
  const patients = (await patientsResponse.json()).data as { id: string; usuario_id: string }[]
  const ownPatient = patients.find(patient => patient.usuario_id === user.id)
  assert.ok(ownPatient)
  const professionalsResponse = await fetch(`${base}/profesionales?page=1&limit=100`)
  const professionals = (await professionalsResponse.json()).data as { id: string; matricula: string }[]
  const other = professionals.find(item => item.matricula === 'DEMO-OTRA')
  assert.ok(other)
  const slots = await turnos.getDisponibilidad(other.id, proximoLunes(), proximoLunes())
  const slot = slots[0]
  assert.ok(slot)
  const own = await turnos.crearTurno(professional.access_token, other.id, slot.inicio)
  const personal = await turnos.getTurnos(professional.access_token, { paciente_id: ownPatient.id })
  assert.ok(personal.data.some(item => item.id === own.id))
  assert.ok(personal.data.every(item => item.paciente_id === ownPatient.id))
  const agenda = await turnos.getTurnos(professional.access_token, { profesional_id: PROFESIONAL_DEMO_ID })
  assert.ok(agenda.data.some(item => item.paciente_id !== ownPatient.id))
  assert.ok(agenda.data.every(item => item.profesional_id === PROFESIONAL_DEMO_ID))
  assert.ok(agenda.data.every(item => item.id !== own.id))
})
