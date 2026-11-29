import moment from 'moment-timezone';

export type Intervalo = {
  inicio: number;
  fin: number;
};

export type ReglaHorario = {
  dia_semana: number;
  hora_inicio: string;
  hora_fin: string;
  vigente_desde: string;
  vigente_hasta: string | null;
  activo: boolean;
};

const DATE_FORMAT = 'YYYY-MM-DD';
const DATE_TIME_FORMAT = 'YYYY-MM-DD HH:mm:ss';

// CONVERSION DE HORARIOS LOCALES A UTC

function localToUtc(value: string, zone: string): number | null {
  const zoneData = moment.tz.zone(zone);

  if (!zoneData) {
    return null;
  }

  const wallTime = moment.utc(value, DATE_TIME_FORMAT, true);

  if (!wallTime.isValid()) {
    return null;
  }

  const wallTimestamp = wallTime.valueOf();
  const possibleOffsets = new Set(zoneData.offsets);
  const candidates = new Set<number>();

  for (const offset of possibleOffsets) {
    const candidate = wallTimestamp + offset * 60_000;

    const roundTrip = moment.tz(candidate, zone)
      .format(DATE_TIME_FORMAT);

    if (roundTrip === value) {
      candidates.add(candidate);
    }
  }

  if (candidates.size !== 1) {
    return null;
  }

  return [...candidates][0] ?? null;
}

// CONVERSION DE HORAS A SEGUNDOS

function timeToSeconds(value: string): number {
  const [hours = 0, minutes = 0, seconds = 0] =
    value.split(':').map(Number);

  return hours * 3600 + minutes * 60 + seconds;
}

function secondsToTime(value: number): string {
  return [
    String(Math.floor(value / 3600)).padStart(2, '0'),
    String(Math.floor((value % 3600) / 60)).padStart(2, '0'),
    String(value % 60).padStart(2, '0'),
  ].join(':');
}

// UNION DE INTERVALOS SUPERPUESTOS

export function unirIntervalos(
  intervalos: Intervalo[],
): Intervalo[] {
  const ordenados = intervalos
    .filter((intervalo) => intervalo.inicio < intervalo.fin)
    .map((intervalo) => ({ ...intervalo }))
    .sort((a, b) => a.inicio - b.inicio);

  const resultado: Intervalo[] = [];

  for (const intervalo of ordenados) {
    const ultimo = resultado.at(-1);

    if (!ultimo || intervalo.inicio > ultimo.fin) {
      resultado.push(intervalo);
    } else {
      ultimo.fin = Math.max(ultimo.fin, intervalo.fin);
    }
  }

  return resultado;
}

// INTERSECCION ENTRE DOS CONJUNTOS DE INTERVALOS

export function intersectarIntervalos(
  primeros: Intervalo[],
  segundos: Intervalo[],
): Intervalo[] {
  const a = unirIntervalos(primeros);
  const b = unirIntervalos(segundos);

  const resultado: Intervalo[] = [];

  let i = 0;
  let j = 0;

  while (i < a.length && j < b.length) {
    const primero = a[i];
    const segundo = b[j];

    if (!primero || !segundo) {
      break;
    }

    const inicio = Math.max(
      primero.inicio,
      segundo.inicio,
    );

    const fin = Math.min(
      primero.fin,
      segundo.fin,
    );

    if (inicio < fin) {
      resultado.push({ inicio, fin });
    }

    if (primero.fin <= segundo.fin) {
      i++;
    } else {
      j++;
    }
  }

  return resultado;
}

// RESTA DE BLOQUEOS DE LA CAPACIDAD DISPONIBLE

export function restarIntervalos(
  intervalos: Intervalo[],
  bloqueos: Intervalo[],
): Intervalo[] {
  const capacidad = unirIntervalos(intervalos);
  const bloqueosUnidos = unirIntervalos(bloqueos);

  const resultado: Intervalo[] = [];

  for (const intervalo of capacidad) {
    let cursor = intervalo.inicio;

    for (const bloqueo of bloqueosUnidos) {
      if (bloqueo.fin <= cursor) {
        continue;
      }

      if (bloqueo.inicio >= intervalo.fin) {
        break;
      }

      if (bloqueo.inicio > cursor) {
        resultado.push({
          inicio: cursor,
          fin: Math.min(
            bloqueo.inicio,
            intervalo.fin,
          ),
        });
      }

      cursor = Math.max(cursor, bloqueo.fin);

      if (cursor >= intervalo.fin) {
        break;
      }
    }

    if (cursor < intervalo.fin) {
      resultado.push({
        inicio: cursor,
        fin: intervalo.fin,
      });
    }
  }

  return resultado;
}

// DURACION TOTAL EN SEGUNDOS

export function calcularSegundos(
  intervalos: Intervalo[],
): number {
  return unirIntervalos(intervalos).reduce(
    (total, intervalo) =>
      total + (intervalo.fin - intervalo.inicio) / 1000,
    0,
  );
}

// GENERACION DE FRANJAS SEGUN LAS REGLAS DE AGENDA

export function generarFranjas(
  horarios: ReglaHorario[],
  desde: Date,
  hasta: Date,
  zonaHoraria: string,
  duracionMinutos: number,
): Intervalo[] {
  if (!moment.tz.zone(zonaHoraria)) {
    throw new Error('Zona horaria invalida');
  }

  if (
    !Number.isInteger(duracionMinutos) ||
    duracionMinutos <= 0
  ) {
    throw new Error('Duracion de consulta invalida');
  }

  const inicioPeriodo = desde.getTime();
  const finPeriodo = hasta.getTime();

  const duracionSegundos = duracionMinutos * 60;
  const duracionMs = duracionMinutos * 60_000;

  const primeraFecha = moment.utc(
    moment.tz(inicioPeriodo, zonaHoraria).format(DATE_FORMAT),
    DATE_FORMAT,
    true,
  );

  const ultimaFecha = moment.utc(
    moment.tz(finPeriodo - 1, zonaHoraria).format(DATE_FORMAT),
    DATE_FORMAT,
    true,
  );

  const franjas: Intervalo[] = [];

  for (
    const dia = primeraFecha.clone();
    dia.isSameOrBefore(ultimaFecha, 'day');
    dia.add(1, 'day')
  ) {
    const fecha = dia.format(DATE_FORMAT);
    const diaSemana = dia.isoWeekday();

    const horariosDelDia = horarios.filter((horario) =>
      horario.activo &&
      horario.dia_semana === diaSemana &&
      horario.vigente_desde <= fecha &&
      (
        horario.vigente_hasta === null ||
        horario.vigente_hasta >= fecha
      ),
    );

    for (const horario of horariosDelDia) {
      const inicio = timeToSeconds(horario.hora_inicio);
      const fin = timeToSeconds(horario.hora_fin);

      for (
        let inicioFranja = inicio;
        inicioFranja + duracionSegundos <= fin;
        inicioFranja += duracionSegundos
      ) {
        const finFranja = inicioFranja + duracionSegundos;

        const inicioUtc = localToUtc(
          `${fecha} ${secondsToTime(inicioFranja)}`,
          zonaHoraria,
        );

        const finUtc = localToUtc(
          `${fecha} ${secondsToTime(finFranja)}`,
          zonaHoraria,
        );

        if (inicioUtc === null || finUtc === null) {
          continue;
        }

        if (finUtc - inicioUtc !== duracionMs) {
          continue;
        }

        const inicioRecortado = Math.max(
          inicioUtc,
          inicioPeriodo,
        );

        const finRecortado = Math.min(
          finUtc,
          finPeriodo,
        );

        if (inicioRecortado < finRecortado) {
          franjas.push({
            inicio: inicioRecortado,
            fin: finRecortado,
          });
        }
      }
    }
  }

  return unirIntervalos(franjas);
}