
import moment from 'moment-timezone';
import { Op, Transaction, where as sequelizeWhere, cast, col } from 'sequelize';
import type { Order } from 'sequelize';
import { HttpError } from '../http-error.ts';
import type { AuthIdentity } from '../middleware/auth.ts';
import type {
  TurnoCreateInput,
  TurnoListQuery,
  TurnoRescheduleInput,
  TurnoStateInput,
} from '../schemas/turno.schema.ts';
import type { ApplicationModels } from './auth.service.ts';
import { createNotificacionService } from './notificacion.service.ts';

const DATE_FORMAT = 'YYYY-MM-DD';
const TIME_FORMAT = 'HH:mm:ss';
const DATE_TIME_FORMAT = `${DATE_FORMAT} ${TIME_FORMAT}`;

function conflict(message: string): never {
  throw new HttpError(409, 'CONFLICT', message);
}

function localToUtc(value: string, zone: string): number | null {
  const zoneData = moment.tz.zone(zone);
  if (!zoneData) return null;

  const wallTime = moment.utc(value, DATE_TIME_FORMAT, true);
  if (!wallTime.isValid()) return null;

  const wallTimestamp = wallTime.valueOf();
  const offsets = new Set<number>();

  for (let minutes = -36 * 60; minutes <= 36 * 60; minutes += 15) {
    offsets.add(zoneData.utcOffset(wallTimestamp + minutes * 60_000));
  }

  const candidates = new Set<number>();

  for (const offset of offsets) {
    const candidate = wallTimestamp + offset * 60_000;

    if (moment.tz(candidate, zone).format(DATE_TIME_FORMAT) === value) {
      candidates.add(candidate);
    }
  }

  return candidates.size === 1 ? [...candidates][0] ?? null : null;
}

function timeToSeconds(value: string): number {
  const [hours = 0, minutes = 0, seconds = 0] =
    value.split(':').map(Number);

  return hours * 3600 + minutes * 60 + seconds;
}

function overlaps(
  start: number,
  end: number,
  otherStart: number,
  otherEnd: number,
): boolean {
  return start < otherEnd && end > otherStart;
}

export function createTurnoService(models: ApplicationModels) {
  const notifications = createNotificacionService(models);
  const {
    Profesional,
    Paciente,
    Usuario,
    Rol,
    UsuarioRol,
    Zona,
    Especialidad,
    HorarioAtencion,
    BloqueoAgenda,
    Turno,
  } = models;

  async function getPatient(userId: string, transaction: Transaction) {
    const user = await Usuario.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!user || user.estado !== 'activo') {
      throw new HttpError(403, 'FORBIDDEN', 'Se requiere una cuenta de paciente activa');
    }
    const patient = await Paciente.findOne({
      where: { usuario_id: userId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const patientRole = await Rol.findOne({ where: { codigo: 'paciente' }, transaction });
    const assignment = patientRole && await UsuarioRol.findOne({
      where: { usuario_id: userId, rol_id: patientRole.id }, transaction,
    });
    if (!patient || !assignment) {
      throw new HttpError(403, 'FORBIDDEN', 'Se requiere una cuenta de paciente activa');
    }

    return patient;
  }

  async function getProfessionalForUpdate(
    professionalId: string,
    transaction: Transaction,
  ) {
    const professional = await Profesional.findOne({
      where: { id: professionalId },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!professional) {
      throw new HttpError(404, 'NOT_FOUND', 'Profesional no encontrado');
    }

    return professional;
  }

  async function getEligibleProfessional(
    professionalId: string,
    transaction: Transaction,
  ) {
    const professional = await Profesional.findOne({
      where: { id: professionalId, visible: true },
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
      transaction,
    });

    if (!professional) {
      throw new HttpError(404, 'NOT_FOUND', 'Profesional no encontrado o no disponible');
    }

    if (!moment.tz.zone(professional.zona_horaria)) {
      throw new HttpError(503, 'SERVICE_UNAVAILABLE', 'La zona horaria del profesional no es válida');
    }

    if (
      !Number.isInteger(professional.duracion_consulta_min) ||
      professional.duracion_consulta_min <= 0
    ) {
      throw new HttpError(503, 'SERVICE_UNAVAILABLE', 'La duración de consulta configurada no es válida');
    }

    return professional;
  }

  async function validateAvailableSlot(
    professionalId: string,
    start: Date,
    transaction: Transaction,
    excludedTurnoId?: string,
  ) {
    const professional = await getEligibleProfessional(professionalId, transaction);
    const startMs = start.getTime();
    const durationMs = professional.duracion_consulta_min * 60_000;
    const endMs = startMs + durationMs;

    if (startMs <= Date.now()) {
      conflict('La franja seleccionada ya comenzó o no está en el futuro');
    }

    const localStart = moment.tz(startMs, professional.zona_horaria);
    const localEnd = moment.tz(endMs, professional.zona_horaria);

    // La franja debe pertenecer al mismo día local y respetar
    // exactamente la duración configurada para la consulta.
    if (!localStart.isValid() || !localEnd.isValid() ||
        localStart.format(DATE_FORMAT) !== localEnd.format(DATE_FORMAT) ||
        localEnd.diff(localStart) !== durationMs) {
      conflict('La franja no corresponde a un horario de atención válido');
    }

    const date = localStart.format(DATE_FORMAT);
    const weekday = localStart.isoWeekday();
    const startSeconds = timeToSeconds(localStart.format(TIME_FORMAT));
    const endSeconds = timeToSeconds(localEnd.format(TIME_FORMAT));

    const schedules = await HorarioAtencion.findAll({
      where: {
        profesional_id: professionalId,
        activo: true,
        dia_semana: weekday,
        vigente_desde: { [Op.lte]: date },
        [Op.or]: [
          { vigente_hasta: null },
          { vigente_hasta: { [Op.gte]: date } },
        ],
      },
      transaction,
    });

    const matchingSchedule = schedules.some((schedule) => {
      const scheduleStart = timeToSeconds(schedule.hora_inicio);
      const scheduleEnd = timeToSeconds(schedule.hora_fin);

      const exactStart = localToUtc(
        `${date} ${schedule.hora_inicio}`,
        professional.zona_horaria,
      );

      const exactEnd = localToUtc(
        `${date} ${schedule.hora_fin}`,
        professional.zona_horaria,
      );

      return exactStart !== null &&
        exactEnd !== null &&
        exactStart <= startMs &&
        exactEnd >= endMs &&
        startSeconds >= scheduleStart &&
        endSeconds <= scheduleEnd &&
        (startSeconds - scheduleStart) %
          (professional.duracion_consulta_min * 60) === 0;
    });

    if (!matchingSchedule) {
      conflict('La franja seleccionada no coincide con un horario de atención disponible');
    }

    const [blocks, appointments] = await Promise.all([
      BloqueoAgenda.findAll({
        where: {
          profesional_id: professionalId,
          inicio: { [Op.lt]: new Date(endMs) },
          fin: { [Op.gt]: start },
        },
        transaction,
      }),
      Turno.findAll({
        where: {
          profesional_id: professionalId,
          estado: 'reservado',
          ...(excludedTurnoId ? { id: { [Op.ne]: excludedTurnoId } } : {}),
          inicio: { [Op.lt]: new Date(endMs) },
          fin: { [Op.gt]: start },
        },
        transaction,
      }),
    ]);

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

    if (occupied.some((item) =>
      overlaps(startMs, endMs, item.start, item.end),
    )) {
      conflict('La franja seleccionada ya no está disponible');
    }

    return {
      fin: new Date(endMs),
      zona_horaria: professional.zona_horaria,
    };
  }

  async function getTurnoForIdentity(
    turnoId: string,
    identity: AuthIdentity,
    transaction?: Transaction,
    lock = false,
  ) {
    const patient = identity.roles.includes('paciente')
      ? await Paciente.findOne({ where: { usuario_id: identity.userId }, ...(transaction ? { transaction } : {}) })
      : null;
    const professional = identity.roles.includes('profesional')
      ? await Profesional.findOne({ where: { usuario_id: identity.userId }, ...(transaction ? { transaction } : {}) })
      : null;

    const conditions = [];

    if (patient) conditions.push({ paciente_id: patient.id });
    if (professional) conditions.push({ profesional_id: professional.id });

    if (conditions.length === 0) {
      throw new HttpError(403, 'FORBIDDEN', 'No tiene acceso a turnos');
    }

    const turno = await Turno.findOne({
      where: {
        id: turnoId,
        [Op.or]: conditions,
      },
      ...(transaction ? { transaction } : {}),
      ...(transaction && lock ? { lock: transaction.LOCK.UPDATE } : {}),
    });

    if (!turno) {
      throw new HttpError(404, 'NOT_FOUND', 'Turno no encontrado');
    }

    return { turno, patient, professional };
  }

  function serialize(turno: InstanceType<typeof Turno>) {
    return {
      id: turno.id,
      paciente_id: turno.paciente_id,
      profesional_id: turno.profesional_id,
      inicio: turno.inicio.toISOString(),
      fin: turno.fin.toISOString(),
      estado: turno.estado,
      version: turno.version,
      cancelado_en: turno.cancelado_en?.toISOString() ?? null,
      creado_en: turno.creado_en.toISOString(),
      actualizado_en: turno.actualizado_en.toISOString(),
    };
  }

  async function updateState(
    turnoId: string,
    identity: AuthIdentity,
    input: TurnoStateInput,
  ) {
    const initial = await getTurnoForIdentity(turnoId, identity);

    return models.Turno.sequelize!.transaction(async (transaction) => {
      // Siempre se bloquea primero al profesional.
      await getProfessionalForUpdate(initial.turno.profesional_id, transaction);

      const { turno, patient, professional } = await getTurnoForIdentity(
        turnoId,
        identity,
        transaction,
        true,
      );

      if (turno.version !== input.version) {
        conflict('El turno fue modificado; vuelva a consultarlo');
      }

      if (turno.estado !== 'reservado') {
        conflict('Solo se puede modificar un turno reservado');
      }

      if (input.estado === 'atendido' || input.estado === 'ausente') {
        if (!professional || turno.profesional_id !== professional.id) {
          throw new HttpError(403, 'FORBIDDEN', 'Solo el profesional puede realizar esta operación');
        }

        if (turno.inicio.getTime() > Date.now()) {
          conflict('Solo se puede marcar atendido o ausente una vez iniciado el turno');
        }
      } else if (input.estado === 'cancelado') {
        if (!patient && !professional) {
          throw new HttpError(403, 'FORBIDDEN', 'No tiene permiso para cancelar este turno');
        }
      }

      turno.estado = input.estado;
      turno.cancelado_en = input.estado === 'cancelado' ? new Date() : null;
      turno.version += 1;

      await turno.save({ transaction });
      await turno.reload({ transaction });
      await notifications.cancelPending(turno.id, transaction);

      return serialize(turno);
    });
  }

  return {
    async create(identity: AuthIdentity, input: TurnoCreateInput) {
      return models.Turno.sequelize!.transaction(async (transaction) => {
        const patient = await getPatient(identity.userId, transaction);

        await getProfessionalForUpdate(input.profesional_id, transaction);

        const start = new Date(input.inicio);
        const slot = await validateAvailableSlot(
          input.profesional_id,
          start,
          transaction,
        );

        const turno = await Turno.create({
          paciente_id: patient.id,
          profesional_id: input.profesional_id,
          inicio: start,
          fin: slot.fin,
          estado: 'reservado',
          version: 1,
          cancelado_en: null,
        }, { transaction });

        await notifications.scheduleAppointment(turno, transaction);
        return serialize(turno);
      });
    },

    async list(identity: AuthIdentity, query: TurnoListQuery) {
      const patient = identity.roles.includes('paciente')
        ? await Paciente.findOne({ where: { usuario_id: identity.userId } })
        : null;
      const professional = identity.roles.includes('profesional')
        ? await Profesional.findOne({ where: { usuario_id: identity.userId } })
        : null;

      const conditions = [];

      if (patient) {
        conditions.push({ paciente_id: patient.id });
      }

      if (professional) {
        conditions.push({ profesional_id: professional.id });
      }

      if (conditions.length === 0) {
        throw new HttpError(403, 'FORBIDDEN', 'No tiene acceso a turnos');
      }

      const where: Record<string | symbol, unknown> = {
        [Op.or]: conditions,
      };

            if (query.desde || query.hasta) {
        where.inicio = {
          ...(query.desde ? { [Op.gte]: new Date(query.desde) } : {}),
          ...(query.hasta ? { [Op.lt]: new Date(query.hasta) } : {}),
        };
      }

      if (query.estado) where.estado = query.estado;

      if (query.q) {
        where[Op.and] = [
          {
            [Op.or]: [
              sequelizeWhere(cast(col('id'), 'text'), {
                [Op.iLike]: `%${query.q}%`,
              }),
              sequelizeWhere(cast(col('paciente_id'), 'text'), {
                [Op.iLike]: `%${query.q}%`,
              }),
            ],
          },
        ];
      }
      // Los filtros por ID nunca amplían el acceso: se combinan
      // con la condición de pertenencia al paciente/profesional.
      if (query.paciente_id) {
        where.paciente_id = query.paciente_id;
      }

      if (query.profesional_id) {
        where.profesional_id = query.profesional_id;
      }

      const order: Order = [[query.sortBy, query.order]];
      if (query.sortBy !== 'id') order.push(['id', query.order]);
      const result = await Turno.findAndCountAll({
        where,
        order,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });

      return {
        data: result.rows.map(serialize),
        meta: {
          page: query.page,
          limit: query.limit,
          total: result.count,
          totalPages: result.count === 0
            ? 0
            : Math.ceil(result.count / query.limit),
        },
      };
    },

    async getById(turnoId: string, identity: AuthIdentity) {
      const { turno } = await getTurnoForIdentity(turnoId, identity);
      return serialize(turno);
    },

    async reschedule(
      turnoId: string,
      identity: AuthIdentity,
      input: TurnoRescheduleInput,
    ) {
      const initial = await getTurnoForIdentity(turnoId, identity);

      return models.Turno.sequelize!.transaction(async (transaction) => {
        await getProfessionalForUpdate(initial.turno.profesional_id, transaction);

        const { turno } = await getTurnoForIdentity(
          turnoId,
          identity,
          transaction,
          true,
        );

        if (turno.version !== input.version) {
          conflict('El turno fue modificado; vuelva a consultarlo');
        }

        if (turno.estado !== 'reservado') {
          conflict('Solo se puede reprogramar un turno reservado');
        }

        const start = new Date(input.inicio);
        const slot = await validateAvailableSlot(
          turno.profesional_id,
          start,
          transaction,
          turno.id,
        );

        turno.inicio = start;
        turno.fin = slot.fin;
        turno.version += 1;

        await turno.save({ transaction });
        await turno.reload({ transaction });
        await notifications.cancelPending(turno.id, transaction);
        await notifications.scheduleAppointment(turno, transaction);

        return serialize(turno);
      });
    },

    async changeState(
      turnoId: string,
      identity: AuthIdentity,
      input: TurnoStateInput,
    ) {
      return updateState(turnoId, identity, input);
    },

    async cancel(
      turnoId: string,
      identity: AuthIdentity,
      version: number,
    ) {
      return updateState(turnoId, identity, {
        estado: 'cancelado',
        version,
      });
    },
  };
}
