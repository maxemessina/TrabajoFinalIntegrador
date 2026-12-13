const horaArgentina = new Intl.DateTimeFormat('es-AR', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'America/Argentina/Buenos_Aires',
})

const fechaHoraArgentina = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'short',
  timeStyle: 'short',
  hourCycle: 'h23',
  timeZone: 'America/Argentina/Buenos_Aires',
})

export function formatearFechaHora(fecha: string) {
  return fechaHoraArgentina.format(new Date(fecha))
}

export function fechaHoraEnBuenosAires(fecha: string) {
  return Date.parse(`${fecha}:00-03:00`)
}

export function tramoBloqueo(inicio: string, fin: string, fecha: string) {
  const comienzoDia = Date.parse(`${fecha}T00:00:00-03:00`)
  const finDia = comienzoDia + 24 * 60 * 60 * 1000
  const comienzo = Date.parse(inicio)
  const final = Date.parse(fin)
  if (![comienzoDia, comienzo, final].every(Number.isFinite) || comienzo >= final) {
    throw new Error('El bloqueo contiene fechas inválidas.')
  }
  if (comienzo >= finDia || final <= comienzoDia) return null
  return {
    desde: comienzo <= comienzoDia ? '00:00' : horaArgentina.format(new Date(comienzo)),
    hasta: final >= finDia ? '24:00' : horaArgentina.format(new Date(final)),
  }
}
