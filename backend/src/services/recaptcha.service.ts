import { HttpError } from '../http-error.ts';

export type CaptchaVerifier = {
  verify(token: string): Promise<void>;
};

function unavailable(): never {
  console.error('No se pudo verificar reCAPTCHA con el proveedor');
  throw new HttpError(503, 'SERVICE_UNAVAILABLE', 'La verificación de seguridad no está disponible temporalmente');
}

function invalid(): never {
  throw new HttpError(400, 'VALIDATION_ERROR', 'La verificación de seguridad no es válida o expiró', [
    { field: 'captcha_token', message: 'Completá nuevamente la verificación de seguridad' },
  ]);
}

export function createRecaptchaVerifier(
  secret: string,
  expectedHostname: string,
  fetchImpl: typeof fetch = fetch,
): CaptchaVerifier {
  return {
    async verify(token: string) {
      let response: Response;
      try {
        response = await fetchImpl('https://www.google.com/recaptcha/api/siteverify', {
          method: 'POST',
          body: new URLSearchParams({ secret, response: token }),
          signal: AbortSignal.timeout(5000),
          redirect: 'error',
        });
      } catch {
        return unavailable();
      }
      if (!response.ok) return unavailable();

      let data: unknown;
      try {
        data = await response.json();
      } catch {
        return unavailable();
      }
      if (typeof data !== 'object' || data === null || !('success' in data)) return unavailable();
      if (data.success === true) {
        if (!('hostname' in data) || typeof data.hostname !== 'string') return unavailable();
        if (data.hostname.toLowerCase() !== expectedHostname) return invalid();
        return;
      }
      if (data.success !== false || !('error-codes' in data) || !Array.isArray(data['error-codes']) ||
          data['error-codes'].length === 0 || !data['error-codes'].every((code: unknown) =>
            typeof code === 'string' && ['missing-input-response', 'invalid-input-response', 'timeout-or-duplicate'].includes(code))) {
        return unavailable();
      }
      return invalid();
    },
  };
}
