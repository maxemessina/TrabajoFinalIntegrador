

import moment from 'moment-timezone';
import { Op } from 'sequelize';
import type { Transaction } from 'sequelize';
import { HttpError } from '../http-error.ts';
import type { ApplicationModels } from './auth.service.ts';
import type { AuthIdentity } from '../middleware/auth.ts';
import type {
  HorarioInput,
  HorarioListQuery,
} from '../schemas/agenda.schema.ts';

export function createHorarioService(models: ApplicationModels) {
  const { Profesional, HorarioAtencion, Turno } = models;
  const database = Profesional.sequelize;

  if (!database) {
    throw new Error(
      'El modelo de profesionales no tiene una conexión Sequelize',
    );
  }

  async function getOwnedProfessional(
    profesionalId: string,
    identity: AuthIdentity,
    transaction?: Transaction,
    lock = false,
  ) {
    const profesional = await Profesional.findOne({
      where: {
        id: profesionalId,
        usuario_id: identity.userId,
      },
      ...(transaction ? { transaction } : {}),
      ...(lock && transaction
        ? { lock: transaction.LOCK.UPDATE }
        : {}),
    });

    if (!profesional) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Profesional no encontrado',
      );
    }

    return profesional;
  }

  async function getOwnedSchedule(
    horarioId: string,
    identity: AuthIdentity,
    transaction?: Transaction,
  ) {
    const horario = await HorarioAtencion.findByPk(horarioId, {
      ...(transaction ? { transaction } : {}),
      include: [
        {
          model: Profesional,
          as: 'profesional',
          where: { usuario_id: identity.userId },
          required: true,
        },
      ],
    });

    if (!horario) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Horario no encontrado',
      );
    }

    return horario;
  }

  async function ensureNoReservedAppointments(
    profesionalId: string,
    zonaHoraria: string,
    horario: {
      dia_semana: number;
      hora_inicio: string;
      hora_fin: string;
      vigente_desde: string;
      vigente_hasta: string | null;
    },
    transaction: Transaction,
  ) {
    if (!moment.tz.zone(zonaHoraria)) {
      throw new HttpError(503, 'SERVICE_UNAVAILABLE', 'La zona horaria del profesional no es válida');
    }
    const reservedAppointments = await Turno.findAll({
      where: {
        profesional_id: profesionalId,
        estado: 'reservado',
        inicio: {
          [Op.gte]: moment.tz(horario.vigente_desde, zonaHoraria).startOf('day').toDate(),
          ...(horario.vigente_hasta
            ? { [Op.lt]: moment.tz(horario.vigente_hasta, zonaHoraria).add(1, 'day').startOf('day').toDate() }
            : {}),
        },
      },
      attributes: ['inicio', 'fin'],
      transaction,
    });

    for (const turno of reservedAppointments) {
      const inicio = moment.tz(turno.inicio, zonaHoraria);
      const fin = moment.tz(turno.fin, zonaHoraria);
      if (inicio.isoWeekday() !== horario.dia_semana) {
        continue;
      }

      const horaInicio = inicio.format('HH:mm:ss');
      const horaFin = fin.format('YYYY-MM-DD') !== inicio.format('YYYY-MM-DD')
        ? '24:00:00'
        : fin.format('HH:mm:ss');

      if (
        horaInicio < horario.hora_fin &&
        horaFin > horario.hora_inicio
      ) {
        throw new HttpError(
          409,
          'CONFLICT',
          'El cambio de horario afecta un turno reservado',
        );
      }
    }
  }

  async function ensureNoScheduleOverlap(
    profesionalId: string,
    horarioId: string | undefined,
    changes: {
      dia_semana: number;
      hora_inicio: string;
      hora_fin: string;
      vigente_desde: string;
      vigente_hasta: string | null;
    },
    transaction: Transaction,
  ) {
    const overlap = await HorarioAtencion.findOne({
      where: {
        ...(horarioId ? { id: { [Op.ne]: horarioId } } : {}),
        profesional_id: profesionalId,
        dia_semana: changes.dia_semana,
        activo: true,
        vigente_desde: {
          [Op.lte]: changes.vigente_hasta ?? '9999-12-31',
        },
        [Op.or]: [
          { vigente_hasta: null },
          { vigente_hasta: { [Op.gte]: changes.vigente_desde } },
        ],
        hora_inicio: { [Op.lt]: changes.hora_fin },
        hora_fin: { [Op.gt]: changes.hora_inicio },
      },
      transaction,
    });

    if (overlap) {
      throw new HttpError(
        409,
        'CONFLICT',
        'El horario se superpone con otro horario activo',
      );
    }
  }

  return {
    async list(
      profesionalId: string,
      identity: AuthIdentity,
      query: HorarioListQuery,
    ) {
      await getOwnedProfessional(profesionalId, identity);

      const where: {
        profesional_id: string;
        activo?: boolean;
        dia_semana?: number;
      } = {
        profesional_id: profesionalId,
      };

      if (query.activo !== undefined) {
        where.activo = query.activo;
      }

      if (query.dia_semana !== undefined) {
        where.dia_semana = query.dia_semana;
      }

      const { rows, count } = await HorarioAtencion.findAndCountAll({
        where,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
        order: [
          [
            query.sortBy,
            query.order.toUpperCase() as 'ASC' | 'DESC',
          ],
        ],
      });

      return {
        data: rows,
        meta: {
          page: query.page,
          limit: query.limit,
          total: count,
          totalPages: count === 0
            ? 0
            : Math.ceil(count / query.limit),
        },
      };
    },

    async create(
      profesionalId: string,
      identity: AuthIdentity,
      input: HorarioInput,
    ) {
      return database.transaction(async (transaction) => {
        await getOwnedProfessional(
          profesionalId,
          identity,
          transaction,
          true,
        );

        const changes = {
          dia_semana: input.dia_semana,
          hora_inicio: input.hora_inicio,
          hora_fin: input.hora_fin,
          vigente_desde: input.vigente_desde,
          vigente_hasta: input.vigente_hasta ?? null,
        };

        if (input.activo ?? true) {
          await ensureNoScheduleOverlap(
            profesionalId,
            undefined,
            changes,
            transaction,
          );
        }

        return HorarioAtencion.create(
          {
            profesional_id: profesionalId,
            ...changes,
            activo: input.activo ?? true,
          },
          { transaction },
        );
      });
    },

    async get(
      horarioId: string,
      identity: AuthIdentity,
    ) {
      return getOwnedSchedule(horarioId, identity);
    },

    async update(
      horarioId: string,
      identity: AuthIdentity,
      input: Partial<HorarioInput>,
    ) {
      return database.transaction(async (transaction) => {
        const horario = await getOwnedSchedule(
          horarioId,
          identity,
          transaction,
        );

        const profesional = await getOwnedProfessional(
          horario.profesional_id,
          identity,
          transaction,
          true,
        );

        const horarioActual = await HorarioAtencion.findByPk(
          horarioId,
          {
            transaction,
            lock: transaction.LOCK.UPDATE,
          },
        );

        if (!horarioActual) {
          throw new HttpError(
            404,
            'NOT_FOUND',
            'Horario no encontrado',
          );
        }

        const changes = {
          dia_semana: input.dia_semana ?? horarioActual.dia_semana,
          hora_inicio: input.hora_inicio ?? horarioActual.hora_inicio,
          hora_fin: input.hora_fin ?? horarioActual.hora_fin,
          vigente_desde:
            input.vigente_desde ?? horarioActual.vigente_desde,
          vigente_hasta:
            input.vigente_hasta !== undefined
              ? input.vigente_hasta
              : horarioActual.vigente_hasta,
        };

        if (
          changes.hora_inicio >= changes.hora_fin ||
          (
            changes.vigente_hasta &&
            changes.vigente_hasta < changes.vigente_desde
          )
        ) {
          throw new HttpError(
            400,
            'VALIDATION_ERROR',
            'El rango del horario no es válido',
          );
        }

        const nuevoActivo = input.activo ?? horarioActual.activo;

        const afectaAgenda =
          horarioActual.activo &&
          (
            !nuevoActivo ||
            changes.dia_semana !== horarioActual.dia_semana ||
            changes.hora_inicio !== horarioActual.hora_inicio ||
            changes.hora_fin !== horarioActual.hora_fin ||
            changes.vigente_desde !== horarioActual.vigente_desde ||
            changes.vigente_hasta !== horarioActual.vigente_hasta
          );

        if (afectaAgenda) {
          await ensureNoReservedAppointments(
            horarioActual.profesional_id,
            profesional.zona_horaria,
            {
              dia_semana: horarioActual.dia_semana,
              hora_inicio: horarioActual.hora_inicio,
              hora_fin: horarioActual.hora_fin,
              vigente_desde: horarioActual.vigente_desde,
              vigente_hasta: horarioActual.vigente_hasta,
            },
            transaction,
          );
        }

        if (nuevoActivo) {
          await ensureNoScheduleOverlap(
            horarioActual.profesional_id,
            horarioId,
            changes,
            transaction,
          );
        }

        await horarioActual.update(
          {
            ...changes,
            activo: nuevoActivo,
          },
          { transaction },
        );

        return horarioActual;
      });
    },

    async remove(
      horarioId: string,
      identity: AuthIdentity,
    ) {
      return database.transaction(async (transaction) => {
        const horario = await getOwnedSchedule(
          horarioId,
          identity,
          transaction,
        );

        const profesional = await getOwnedProfessional(
          horario.profesional_id,
          identity,
          transaction,
          true,
        );

        const horarioActual = await HorarioAtencion.findByPk(
          horarioId,
          {
            transaction,
            lock: transaction.LOCK.UPDATE,
          },
        );

        if (!horarioActual) {
          throw new HttpError(
            404,
            'NOT_FOUND',
            'Horario no encontrado',
          );
        }

        await ensureNoReservedAppointments(
          horarioActual.profesional_id,
          profesional.zona_horaria,
          {
            dia_semana: horarioActual.dia_semana,
            hora_inicio: horarioActual.hora_inicio,
            hora_fin: horarioActual.hora_fin,
            vigente_desde: horarioActual.vigente_desde,
            vigente_hasta: horarioActual.vigente_hasta,
          },
          transaction,
        );

        await horarioActual.update(
          { activo: false },
          { transaction },
        );

        return horarioActual;
      });
    },
  };
}
