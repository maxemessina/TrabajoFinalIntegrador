import type { Transaction } from 'sequelize';
import type { ApplicationModels } from './auth.service.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export function patientNotificationSchedule(start: Date, now: Date) {
  const reminder = new Date(start.getTime() - DAY_MS);
  return {
    confirmation: now,
    reminder: reminder.getTime() > now.getTime() ? reminder : null,
  };
}

export function createNotificacionService(models: ApplicationModels) {
  const { Notificacion } = models;

  return {
    async schedulePatient(
      turno: { id: string; version: number; inicio: Date },
      transaction: Transaction,
    ) {
      const schedule = patientNotificationSchedule(turno.inicio, new Date());
      const common = {
        turno_id: turno.id,
        turno_version: turno.version,
        estado: 'pendiente' as const,
        enviada_en: null,
        ultimo_error: null,
      };
      await Notificacion.bulkCreate([
        { ...common, tipo: 'confirmacion_paciente', programada_para: schedule.confirmation },
        ...(schedule.reminder
          ? [{ ...common, tipo: 'recordatorio_paciente' as const, programada_para: schedule.reminder }]
          : []),
      ], { transaction });
    },

    async cancelPending(turnoId: string, transaction: Transaction) {
      await Notificacion.update(
        { estado: 'cancelada' },
        { where: { turno_id: turnoId, estado: 'pendiente' }, transaction },
      );
    },
  };
}
