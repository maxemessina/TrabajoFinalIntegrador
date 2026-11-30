import moment from 'moment-timezone';
import { Op } from 'sequelize';
import { HttpError } from '../http-error.ts';
import type { DisponibilidadQuery } from '../schemas/agenda.schema.ts';
import type { ApplicationModels } from './auth.service.ts';

type Franja = {
  inicio: string;
  fin: string;
  zona_horaria: string;
};

const DATE_FORMAT = 'YYYY-MM-DD';
const TIME_FORMAT = 'HH:mm:ss';
const DATE_TIME_FORMAT = `${DATE_FORMAT} ${TIME_FORMAT}`;

function localDateTime(date: string, time: string): string {
  return `${date} ${time}`;
}

/**
 * Convierte una fecha/hora local en un instante UTC.
 *
 * Devuelve null si la hora no existe o es ambigua en esa zona horaria.
 * Esto evita ofrecer franjas inválidas durante cambios de horario.
 */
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
  const possibleOffsets = new Set<number>();

  // Reunimos los offsets cercanos a la fecha para detectar cambios horarios.
  for (let minutes = -36 * 60; minutes <= 36 * 60; minutes += 15) {
    possibleOffsets.add(zoneData.utcOffset(wallTimestamp + minutes * 60_000));
  }

  const candidates = new Set<number>();

  for (const offset of possibleOffsets) {
    // Moment expresa el offset como minutos entre UTC y hora local.
    const candidate = wallTimestamp + offset * 60_000;
    const roundTrip = moment.tz(candidate, zone).format(DATE_TIME_FORMAT);

    if (roundTrip === value) {
      candidates.add(candidate);
    }
  }

  // Cero candidatos: hora inexistente. Dos: hora ambigua.
  if (candidates.size !== 1) {
    return null;
  }

  return [...candidates][0] ?? null;
}

function overlaps(
  start: number,
  end: number,
  otherStart: number,
  otherEnd: number,
): boolean {
  return start < otherEnd && end > otherStart;
}

function timeToSeconds(value: string): number {
  const [hours = 0, minutes = 0, seconds = 0] = value.split(':').map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

type AvailabilitySchedule = {
  dia_semana: number; hora_inicio: string; hora_fin: string;
  vigente_desde: string; vigente_hasta: string | null;
};
type OccupiedInterval = { inicio: Date; fin: Date };

export function calculateAvailability(
  schedules: AvailabilitySchedule[], blocks: OccupiedInterval[], appointments: OccupiedInterval[],
  zone: string, durationMinutes: number, query: DisponibilidadQuery, now = Date.now(),
) {
  const durationMs = durationMinutes * 60_000;
  const occupied = [
    ...blocks.map((item) => ({
      start: item.inicio.getTime(),
      end: item.fin.getTime(),
    })),
    ...appointments.map((item) => ({
      start: item.inicio.getTime(),
      end: item.fin.getTime(),
    })),
  ];

  const available: Franja[] = [];

  const firstDate = moment.utc(query.desde, DATE_FORMAT);
  const lastDate = moment.utc(query.hasta, DATE_FORMAT);

  for (
    const day = firstDate.clone();
    day.isSameOrBefore(lastDate, 'day');
    day.add(1, 'day')
  ) {
    const date = day.format(DATE_FORMAT);
    const weekday = day.isoWeekday();

    const dailySchedules = schedules.filter((schedule) => {
      return schedule.dia_semana === weekday &&
        schedule.vigente_desde <= date &&
        (schedule.vigente_hasta === null ||
          schedule.vigente_hasta >= date);
    });

    for (const schedule of dailySchedules) {
      const startSeconds = timeToSeconds(schedule.hora_inicio);
      const endSeconds = timeToSeconds(schedule.hora_fin);

      // Las franjas se generan desde el inicio de la regla,
      // avanzando exactamente la duración de consulta.
      for (
        let slotStart = startSeconds;
        slotStart + durationMinutes * 60 <= endSeconds;
        slotStart += durationMinutes * 60
      ) {
        const slotEnd = slotStart + durationMinutes * 60;

        const startTime = [
          String(Math.floor(slotStart / 3600)).padStart(2, '0'),
          String(Math.floor((slotStart % 3600) / 60)).padStart(2, '0'),
          String(slotStart % 60).padStart(2, '0'),
        ].join(':');

        const endTime = [
          String(Math.floor(slotEnd / 3600)).padStart(2, '0'),
          String(Math.floor((slotEnd % 3600) / 60)).padStart(2, '0'),
          String(slotEnd % 60).padStart(2, '0'),
        ].join(':');

        const start = localToUtc(localDateTime(date, startTime), zone);
        const end = localToUtc(localDateTime(date, endTime), zone);

        // Se descartan horas inexistentes o ambiguas.
        if (start === null || end === null) {
          continue;
        }

        // La duración real debe coincidir con la configurada.
        if (end - start !== durationMs) {
          continue;
        }

        // No ofrecer franjas que ya comenzaron.
        if (start <= now) {
          continue;
        }

        const isOccupied = occupied.some((item) =>
          overlaps(start, end, item.start, item.end),
        );

        if (isOccupied) {
          continue;
        }

        available.push({
          inicio: new Date(start).toISOString(),
          fin: new Date(end).toISOString(),
          zona_horaria: zone,
        });
      }
    }
  }

  available.sort((a, b) => {
    const difference =
      new Date(a.inicio).getTime() - new Date(b.inicio).getTime();

    if (difference !== 0) {
      return difference;
    }

    return new Date(a.fin).getTime() - new Date(b.fin).getTime();
  });

  const total = available.length;
  const offset = (query.page - 1) * query.limit;

  return {
    data: available.slice(offset, offset + query.limit),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
    },
  };
}

export function createDisponibilidadService(models: ApplicationModels) {
  const {
    Profesional,
    Usuario,
    Zona,
    Especialidad,
    HorarioAtencion,
    BloqueoAgenda,
    Turno,
  } = models;

  return {
    async list(profesionalId: string, query: DisponibilidadQuery) {
      const professional = await Profesional.findOne({
        where: {
          id: profesionalId,
          visible: true,
        },
        include: [
          {
            model: Usuario,
            as: 'usuario',
            attributes: ['id', 'estado'],
            required: true,
            where: { estado: 'activo' },
          },
          {
            model: Zona,
            as: 'zona',
            attributes: ['id', 'activa'],
            required: true,
            where: { activa: true },
          },
          {
            model: Especialidad,
            as: 'especialidades',
            attributes: ['id', 'activa'],
            through: { attributes: [] },
            required: true,
            where: { activa: true },
          },
        ],
      });

      if (!professional) {
        throw new HttpError(404, 'NOT_FOUND', 'Profesional no encontrado');
      }

      const zone = professional.zona_horaria;

      if (!moment.tz.zone(zone)) {
        throw new HttpError(
          503,
          'SERVICE_UNAVAILABLE',
          'La zona horaria del profesional no es válida',
        );
      }

      const durationMinutes = professional.duracion_consulta_min;

      if (!Number.isInteger(durationMinutes) || durationMinutes <= 0) {
        throw new HttpError(
          503,
          'SERVICE_UNAVAILABLE',
          'La duración de consulta configurada no es válida',
        );
      }

      const schedules = await HorarioAtencion.findAll({
        where: {
          profesional_id: profesionalId,
          activo: true,
          vigente_desde: { [Op.lte]: query.hasta },
          [Op.or]: [
            { vigente_hasta: null },
            { vigente_hasta: { [Op.gte]: query.desde } },
          ],
        },
        order: [
          ['dia_semana', 'ASC'],
          ['hora_inicio', 'ASC'],
          ['id', 'ASC'],
        ],
      });

      if (schedules.length === 0) {
        return {
          data: [],
          meta: {
            page: query.page,
            limit: query.limit,
            total: 0,
            totalPages: 0,
          },
        };
      }

      // Margen amplio para cubrir los offsets posibles de las zonas IANA.
      const rangeStart = moment.utc(query.desde, DATE_FORMAT).startOf('day')
        .subtract(1, 'day').toDate();

      const rangeEnd = moment.utc(query.hasta, DATE_FORMAT).endOf('day')
        .add(1, 'day').toDate();

      const [blocks, appointments] = await Promise.all([
        BloqueoAgenda.findAll({
          where: {
            profesional_id: profesionalId,
            inicio: { [Op.lt]: rangeEnd },
            fin: { [Op.gt]: rangeStart },
          },
          attributes: ['inicio', 'fin'],
        }),
        Turno.findAll({
          where: {
            profesional_id: profesionalId,
            estado: 'reservado',
            inicio: { [Op.lt]: rangeEnd },
            fin: { [Op.gt]: rangeStart },
          },
          attributes: ['inicio', 'fin'],
        }),
      ]);

      return calculateAvailability(schedules, blocks, appointments, zone, durationMinutes, query);
    },
  };
}