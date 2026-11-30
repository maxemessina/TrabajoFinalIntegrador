export type PasswordResetEmail = {
  recipient: string;
  token: string;
  expiresAt: Date;
};

export type EmailService = {
  sendPasswordReset(message: PasswordResetEmail): Promise<void>;
};

export type AppointmentEmail = {
  recipient: string;
  tipo: 'confirmacion_paciente' | 'recordatorio_paciente';
  inicio: Date;
  idempotencyKey: string;
};

export type AppointmentEmailSender = {
  sendAppointment(message: AppointmentEmail): Promise<void>;
};

export function createMockEmailService(): EmailService {
  return {
    sendPasswordReset: async () => Promise.resolve(),
  };
}
