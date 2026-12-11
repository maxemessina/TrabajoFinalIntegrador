export type PasswordResetEmail = {
  recipient: string;
  token: string;
  expiresAt: Date;
};

export type EmailService = {
  sendPasswordReset(message: PasswordResetEmail): Promise<void>;
};

export class EmailDeliveryError extends Error {
  constructor() {
    super('No se pudo enviar el correo de identidad');
    this.name = 'EmailDeliveryError';
  }
}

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

export function createResendEmailService(
  config: { apiKey: string; from: string; frontendOrigin: string },
  fetchImpl: typeof fetch = fetch,
): EmailService {
  const origin = new URL(config.frontendOrigin);
  if (origin.origin !== config.frontendOrigin ||
      (origin.protocol !== 'https:' &&
       !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname)))) {
    throw new Error('El origen del frontend para correo debe usar HTTPS o localhost');
  }
  return {
    async sendPasswordReset({ recipient, token }) {
      const resetUrl = new URL('/restablecer', origin).toString();
      let response: Response;
      try {
        response = await fetchImpl('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: config.from,
            to: [recipient],
            subject: 'Restablecimiento de contraseña',
            text: `Solicitaste restablecer tu contraseña. Abrí ${resetUrl} e ingresá este código:\n\n${token}\n\nEl código vence en 30 minutos y puede usarse una sola vez. Si no solicitaste el cambio, ignorá este correo.`,
          }),
          signal: AbortSignal.timeout(5000),
          redirect: 'error',
        });
      } catch {
        throw new EmailDeliveryError();
      }
      if (!response.ok) throw new EmailDeliveryError();
      let result: unknown;
      try {
        result = await response.json();
      } catch {
        throw new EmailDeliveryError();
      }
      if (typeof result !== 'object' || result === null || !('id' in result) ||
          typeof result.id !== 'string' || !result.id.trim()) {
        throw new EmailDeliveryError();
      }
    },
  };
}
