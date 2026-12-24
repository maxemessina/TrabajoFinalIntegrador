import type { Transaction } from 'sequelize';
import type { ApplicationModels } from './auth.service.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export function appointmentNotificationSchedule(start: Date, now: Date) {
  const reminderAt = new Date(start.getTime() - DAY_MS);
  const reminder = reminderAt.getTime() > now.getTime() ? reminderAt : null;
  return {
    confirmation: now,
    reminder,
    professional: reminder ?? now,
  };
}

export function createNotificacionService(models: ApplicationModels) {
  const { Notificacion } = models;

  return {
    async scheduleAppointment(
      turno: { id: string; version: number; inicio: Date },
      transaction: Transaction,
    ) {
      const schedule = appointmentNotificationSchedule(turno.inicio, new Date());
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
        { ...common, tipo: 'resumen_profesional', programada_para: schedule.professional },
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
