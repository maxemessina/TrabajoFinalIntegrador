import { Op, QueryTypes, literal } from 'sequelize';
import type { ApplicationModels } from './auth.service.ts';

const MAX_ATTEMPTS = 3;

export type NotificationClaim = {
  id: string;
  turnoId: string;
  turnoVersion: number;
  tipo: 'confirmacion_paciente' | 'recordatorio_paciente';
  attempt: number;
};

export type ClaimResult =
  | { status: 'empty' | 'changed' | 'cancelled' | 'exhausted' }
  | { status: 'claimed'; claim: NotificationClaim };

export function createNotificacionColaService(models: ApplicationModels) {
  const { Notificacion, Turno } = models;
  const database = Turno.sequelize;
  if (!database) throw new Error('El modelo de turnos no tiene conexión Sequelize');

  return {
    async claimNext(): Promise<ClaimResult> {
      return database.transaction(async (transaction) => {
        const candidates = await database.query<{ id: string; turno_id: string }>(`
          SELECT n.id, n.turno_id
          FROM turnos t
          JOIN notificaciones n ON n.turno_id = t.id
          WHERE n.tipo IN ('confirmacion_paciente', 'recordatorio_paciente')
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
        if (notification.tipo !== 'confirmacion_paciente' && notification.tipo !== 'recordatorio_paciente') {
          throw new Error('Tipo de notificación no admitido por esta cola');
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
