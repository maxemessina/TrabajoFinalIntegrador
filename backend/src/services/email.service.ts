export type IdentityEmail = {
  recipient: string;
  token: string;
  expiresAt: Date;
};

export type PasswordResetEmail = IdentityEmail;

export type EmailService = {
  sendPasswordReset(message: PasswordResetEmail): Promise<void>;
};

export type EmailVerificationSender = {
  sendEmailVerification(message: IdentityEmail): Promise<void>;
};

export class EmailDeliveryError extends Error {
  constructor() {
    super('No se pudo enviar el correo');
    this.name = 'EmailDeliveryError';
  }
}

export type AppointmentEmail = {
  recipient: string;
  tipo: 'confirmacion_paciente' | 'recordatorio_paciente' | 'resumen_profesional';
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
): EmailService & EmailVerificationSender & AppointmentEmailSender {
  const origin = new URL(config.frontendOrigin);
  if (origin.origin !== config.frontendOrigin ||
      (origin.protocol !== 'https:' &&
       !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname)))) {
    throw new Error('El origen del frontend para correo debe usar HTTPS o localhost');
  }
  async function send(recipient: string, subject: string, text: string, idempotencyKey?: string): Promise<void> {
    let response: Response;
    try {
      response = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: JSON.stringify({ from: config.from, to: [recipient], subject, text }),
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
  }

  return {
    async sendPasswordReset({ recipient, token }) {
      const resetUrl = new URL('/restablecer', origin).toString();
      await send(recipient, 'Restablecimiento de contraseña',
        `Solicitaste restablecer tu contraseña. Abrí ${resetUrl} e ingresá este código:\n\n${token}\n\nEl código vence en 30 minutos y puede usarse una sola vez. Si no solicitaste el cambio, ignorá este correo.`);
    },
    async sendEmailVerification({ recipient, token }) {
      const verificationUrl = new URL('/verificar-correo', origin).toString();
      await send(recipient, 'Verificación de correo',
        `Solicitaste crear una cuenta. Abrí ${verificationUrl} e ingresá este código:\n\n${token}\n\nEl código vence en 30 minutos y puede usarse una sola vez. Si no solicitaste el registro, ignorá este correo.`);
    },
    async sendAppointment({ recipient, tipo, inicio, idempotencyKey }) {
      if (tipo === 'resumen_profesional') {
        const agendaUrl = new URL('/agenda', origin).toString();
        const historyUrl = new URL('/historial', origin).toString();
        await send(recipient, 'Aviso de agenda profesional',
          `Tenés un turno para el ${inicio.toISOString()} (UTC). Consultá tu agenda en ${agendaUrl} y, si corresponde, el historial disponible en ${historyUrl}.`,
          `turno/${idempotencyKey}`);
        return;
      }
      const appointmentsUrl = new URL('/mis-turnos', origin).toString();
      const subject = tipo === 'confirmacion_paciente' ? 'Confirmación de turno' : 'Recordatorio de turno';
      await send(recipient, subject,
        `Tenés un turno para el ${inicio.toISOString()} (UTC). Consultá su estado y detalles ingresando a ${appointmentsUrl}.`,
        `turno/${idempotencyKey}`);
    },
  };
}
