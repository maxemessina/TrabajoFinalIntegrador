import { Op, QueryTypes, literal } from 'sequelize';
import type { ApplicationModels } from './auth.service.ts';
import type { AppointmentEmail } from './email.service.ts';

const MAX_ATTEMPTS = 3;

export type NotificationClaim = {
  id: string;
  turnoId: string;
  turnoVersion: number;
  tipo: AppointmentEmail['tipo'];
  attempt: number;
};

export type ClaimResult =
  | { status: 'empty' | 'changed' | 'cancelled' | 'exhausted' }
  | { status: 'claimed'; claim: NotificationClaim };

export function createNotificacionColaService(models: ApplicationModels) {
  const { Notificacion, Turno, Paciente, Profesional, Usuario, Rol, UsuarioRol } = models;
  const database = Turno.sequelize;
  if (!database) throw new Error('El modelo de turnos no tiene conexión Sequelize');

  return {
    async claimNext(): Promise<ClaimResult> {
      return database.transaction(async (transaction) => {
        const candidates = await database.query<{ id: string; turno_id: string }>(`
          SELECT n.id, n.turno_id
          FROM turnos t
          JOIN notificaciones n ON n.turno_id = t.id
          WHERE n.tipo IN ('confirmacion_paciente', 'recordatorio_paciente', 'resumen_profesional')
            AND ((n.estado = 'pendiente' AND n.programada_para <= CURRENT_TIMESTAMP)
              OR (n.estado = 'enviando' AND n.actualizado_en <= CURRENT_TIMESTAMP - INTERVAL '5 minutes'))
          ORDER BY n.programada_para, n.id
          LIMIT 1
          FOR UPDATE OF t SKIP LOCKED
        `, { type: QueryTypes.SELECT, transaction });
        const candidate = candidates[0];
        if (!candidate) return { status: 'empty' };

        const notification = await Notificacion.findOne({
          where: {
            id: candidate.id,
            [Op.or]: [
              { estado: 'pendiente', programada_para: { [Op.lte]: literal('CURRENT_TIMESTAMP') } },
              { estado: 'enviando', actualizado_en: { [Op.lte]: literal("CURRENT_TIMESTAMP - INTERVAL '5 minutes'") } },
            ],
          },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!notification) return { status: 'changed' };

        const turno = await Turno.findByPk(candidate.turno_id, { transaction });
        if (!turno) throw new Error('La notificación no tiene turno asociado');
        if (turno.estado !== 'reservado' || turno.version !== notification.turno_version) {
          await notification.update({ estado: 'cancelada' }, { transaction });
          return { status: 'cancelled' };
        }
        if (notification.intentos >= MAX_ATTEMPTS) {
          await notification.update({
            estado: 'fallida',
            ultimo_error: 'Se agotaron los intentos de envío',
          }, { transaction });
          return { status: 'exhausted' };
        }
        const attempt = notification.intentos + 1;
        await notification.update({ estado: 'enviando', intentos: attempt }, { transaction });
        return {
          status: 'claimed',
          claim: {
            id: notification.id,
            turnoId: notification.turno_id,
            turnoVersion: notification.turno_version,
            tipo: notification.tipo,
            attempt,
          },
        };
      });
    },

    async prepareDelivery(claim: NotificationClaim): Promise<
      { status: 'lost' | 'cancelled' } | { status: 'ready'; message: AppointmentEmail }
    > {
      return database.transaction(async (transaction) => {
        const turno = await Turno.findByPk(claim.turnoId, { transaction, lock: transaction.LOCK.UPDATE });
        if (!turno) return { status: 'lost' };
        const notification = await Notificacion.findOne({
          where: {
            id: claim.id,
            turno_id: claim.turnoId,
            turno_version: claim.turnoVersion,
            tipo: claim.tipo,
            estado: 'enviando',
            intentos: claim.attempt,
            actualizado_en: { [Op.gt]: literal("clock_timestamp() - INTERVAL '5 minutes'") },
          },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!notification) return { status: 'lost' };
        const [clock] = await database.query<{ now: Date }>('SELECT clock_timestamp() AS now', {
          type: QueryTypes.SELECT, transaction,
        });
        if (!clock) throw new Error('No se pudo obtener la hora de la base de datos');
        if (turno.estado !== 'reservado' || turno.version !== notification.turno_version ||
            turno.inicio.getTime() <= clock.now.getTime()) {
          await notification.update({ estado: 'cancelada' }, { transaction });
          return { status: 'cancelled' };
        }
        const person = claim.tipo === 'resumen_profesional'
          ? await Profesional.findByPk(turno.profesional_id, { attributes: ['usuario_id'], transaction })
          : await Paciente.findByPk(turno.paciente_id, { attributes: ['usuario_id'], transaction });
        if (!person) throw new Error('La notificación no tiene destinatario asociado');
        const user = await Usuario.findByPk(person.usuario_id, {
          attributes: ['email', 'estado'], transaction,
        });
        if (!user) throw new Error('La notificación no tiene usuario asociado');
        if (claim.tipo === 'resumen_profesional') {
          const role = await Rol.findOne({ where: { codigo: 'profesional' }, transaction });
          const assignment = role && await UsuarioRol.findOne({
            where: { usuario_id: person.usuario_id, rol_id: role.id }, transaction,
          });
          if (user.estado !== 'activo' || !assignment) {
            await notification.update({ estado: 'cancelada' }, { transaction });
            return { status: 'cancelled' };
          }
        }
        return {
          status: 'ready',
          message: {
            recipient: user.email,
            tipo: claim.tipo,
            inicio: turno.inicio,
            idempotencyKey: notification.id,
          },
        };
      });
    },

    async markSent(claim: NotificationClaim): Promise<boolean> {
      const rows = await database.query<{ id: string }>(`
        UPDATE notificaciones
        SET estado = 'enviada', enviada_en = CURRENT_TIMESTAMP,
            ultimo_error = NULL, actualizado_en = CURRENT_TIMESTAMP
        WHERE id = $id AND estado = 'enviando' AND intentos = $attempt
        RETURNING id
      `, { bind: { id: claim.id, attempt: claim.attempt }, type: QueryTypes.SELECT });
      return rows.length === 1;
    },

    async markFailed(claim: NotificationClaim): Promise<boolean> {
      const rows = await database.query<{ id: string }>(`
        UPDATE notificaciones
        SET estado = CASE WHEN intentos >= $max THEN 'fallida' ELSE 'pendiente' END,
            programada_para = CASE WHEN intentos >= $max THEN programada_para
              ELSE CURRENT_TIMESTAMP + INTERVAL '5 minutes' END,
            ultimo_error = 'No se pudo enviar la notificación',
            actualizado_en = CURRENT_TIMESTAMP
        WHERE id = $id AND estado = 'enviando' AND intentos = $attempt
        RETURNING id
      `, { bind: { id: claim.id, attempt: claim.attempt, max: MAX_ATTEMPTS }, type: QueryTypes.SELECT });
      return rows.length === 1;
    },
  };
}
