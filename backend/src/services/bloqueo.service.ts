
import { Op } from 'sequelize';
import type { Transaction } from 'sequelize';
import { HttpError } from '../http-error.ts';
import type { AuthIdentity } from '../middleware/auth.ts';
import type {
  BloqueoInput,
  BloqueoListQuery,
} from '../schemas/agenda.schema.ts';
import type { ApplicationModels } from './auth.service.ts';

export function createBloqueoService(models: ApplicationModels) {
  const { Profesional, BloqueoAgenda, Turno } = models;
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

  async function getOwnedBlock(
    bloqueoId: string,
    identity: AuthIdentity,
    transaction?: Transaction,
  ) {
    const bloqueo = await BloqueoAgenda.findByPk(bloqueoId, {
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

    if (!bloqueo) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Bloqueo no encontrado',
      );
    }

    return bloqueo;
  }

  async function ensureNoReservedAppointments(
    profesionalId: string,
    inicio: Date,
    fin: Date,
    transaction: Transaction,
  ) {
    const turno = await Turno.findOne({
      where: {
        profesional_id: profesionalId,
        estado: 'reservado',
        inicio: { [Op.lt]: fin },
        fin: { [Op.gt]: inicio },
      },
      transaction,
      attributes: ['id'],
    });

    if (turno) {
      throw new HttpError(
        409,
        'CONFLICT',
        'El bloqueo afecta un turno reservado',
      );
    }
  }

  return {
    async list(
      profesionalId: string,
      identity: AuthIdentity,
      query: BloqueoListQuery,
    ) {
      await getOwnedProfessional(profesionalId, identity);

      const where: {
        profesional_id: string;
        inicio?: object;
        fin?: object;
      } = {
        profesional_id: profesionalId,
      };

      if (query.desde) {
        where.fin = {
          [Op.gt]: new Date(query.desde),
        };
      }

      if (query.hasta) {
        where.inicio = {
          [Op.lt]: new Date(query.hasta),
        };
      }

      const { rows, count } = await BloqueoAgenda.findAndCountAll({
        where,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
        order: [
          [
            query.sortBy,
            query.order.toUpperCase() as 'ASC' | 'DESC',
          ],
          ['id', 'ASC'],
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
      input: BloqueoInput,
    ) {
      return database.transaction(async (transaction) => {
        // Primero bloqueamos al profesional.
        await getOwnedProfessional(
          profesionalId,
          identity,
          transaction,
          true,
        );

        const inicio = new Date(input.inicio);
        const fin = new Date(input.fin);

        await ensureNoReservedAppointments(
          profesionalId,
          inicio,
          fin,
          transaction,
        );

        return BloqueoAgenda.create(
          {
            profesional_id: profesionalId,
            inicio,
            fin,
            motivo: input.motivo ?? null,
          },
          { transaction },
        );
      });
    },

    async get(
      bloqueoId: string,
      identity: AuthIdentity,
    ) {
      return getOwnedBlock(bloqueoId, identity);
    },

    async update(
      bloqueoId: string,
      identity: AuthIdentity,
      input: Partial<BloqueoInput>,
    ) {
      return database.transaction(async (transaction) => {
        // Obtenemos el bloqueo para identificar a su profesional.
        const bloqueo = await getOwnedBlock(
          bloqueoId,
          identity,
          transaction,
        );

        // Primero bloqueamos al profesional.
        await getOwnedProfessional(
          bloqueo.profesional_id,
          identity,
          transaction,
          true,
        );

        // Después bloqueamos el registro del bloqueo.
        const bloqueoActual = await BloqueoAgenda.findByPk(
          bloqueoId,
          {
            transaction,
            lock: transaction.LOCK.UPDATE,
          },
        );

        if (!bloqueoActual) {
          throw new HttpError(
            404,
            'NOT_FOUND',
            'Bloqueo no encontrado',
          );
        }

        const cambiaRango =
          input.inicio !== undefined ||
          input.fin !== undefined;

        const inicio = input.inicio
          ? new Date(input.inicio)
          : bloqueoActual.inicio;

        const fin = input.fin
          ? new Date(input.fin)
          : bloqueoActual.fin;

        // Solo verificamos turnos si se modifica el rango.
        if (cambiaRango) {
          await ensureNoReservedAppointments(
            bloqueoActual.profesional_id,
            inicio,
            fin,
            transaction,
          );
        }

        await bloqueoActual.update(
          {
            inicio,
            fin,
            ...(input.motivo !== undefined
              ? { motivo: input.motivo }
              : {}),
          },
          { transaction },
        );

        return bloqueoActual;
      });
    },

    async remove(
      bloqueoId: string,
      identity: AuthIdentity,
    ) {
      return database.transaction(async (transaction) => {
        // Identificamos al profesional sin bloquear todavía
        // el registro del bloqueo.
        const bloqueo = await getOwnedBlock(
          bloqueoId,
          identity,
          transaction,
        );

        // Primero bloqueamos al profesional.
        await getOwnedProfessional(
          bloqueo.profesional_id,
          identity,
          transaction,
          true,
        );

        // Después bloqueamos el registro del bloqueo.
        const bloqueoActual = await BloqueoAgenda.findByPk(
          bloqueoId,
          {
            transaction,
            lock: transaction.LOCK.UPDATE,
          },
        );

        if (!bloqueoActual) {
          throw new HttpError(
            404,
            'NOT_FOUND',
            'Bloqueo no encontrado',
          );
        }

        await bloqueoActual.destroy({ transaction });
      });
    },
  };
}
