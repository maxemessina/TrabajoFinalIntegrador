import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMockEmailService, createResendEmailService, EmailDeliveryError } from '../../src/services/email.service.ts';

test('el correo mock no registra destinatario ni token', async (context) => {
  const log = context.mock.method(console, 'info', () => {});
  const service = createMockEmailService();
  await service.sendPasswordReset({
    recipient: 'privado@example.invalid',
    token: 'token-secreto-de-prueba',
    expiresAt: new Date(),
  });

  assert.equal(log.mock.callCount(), 0);
});

test('Resend recibe el código de recuperación en el cuerpo y un enlace sin token', async () => {
  let request: { url: string; init: RequestInit | undefined } | undefined;
  const fakeFetch: typeof fetch = async (url, init) => {
    request = { url: String(url), init };
    return Response.json({ id: 'mensaje-ficticio' });
  };
  const service = createResendEmailService({
    apiKey: 'clave-ficticia', from: 'portal@example.invalid', frontendOrigin: 'https://portal.example.invalid',
  }, fakeFetch);
  await service.sendPasswordReset({
    recipient: 'paciente@example.invalid', token: 'codigo-ficticio', expiresAt: new Date(),
  });
  assert.ok(request);
  assert.equal(request.url, 'https://api.resend.com/emails');
  assert.equal(request.init?.method, 'POST');
  assert.deepEqual(request.init?.headers, {
    Authorization: 'Bearer clave-ficticia', 'Content-Type': 'application/json',
  });
  const body: unknown = JSON.parse(String(request.init?.body));
  assert.ok(body && typeof body === 'object' && 'text' in body && 'to' in body && 'from' in body);
  assert.equal(body.from, 'portal@example.invalid');
  assert.deepEqual(body.to, ['paciente@example.invalid']);
  assert.ok(typeof body.text === 'string');
  assert.match(body.text, /https:\/\/portal\.example\.invalid\/restablecer/);
  assert.match(body.text, /codigo-ficticio/);
  assert.doesNotMatch(body.text, /restablecer[?#]/);
});

test('Resend informa errores de transporte o respuesta sin exponer datos del proveedor', async () => {
  const replies: Array<typeof fetch> = [
    async () => { throw new Error('clave-ficticia token-ficticio'); },
    async () => new Response('clave-ficticia token-ficticio', { status: 500 }),
    async () => new Response('no es JSON', { status: 200 }),
    async () => Response.json({ id: '' }),
  ];
  for (const fetchImpl of replies) {
    const service = createResendEmailService({
      apiKey: 'clave-ficticia', from: 'portal@example.invalid', frontendOrigin: 'http://localhost:5175',
    }, fetchImpl);
    await assert.rejects(service.sendPasswordReset({
      recipient: 'paciente@example.invalid', token: 'token-ficticio', expiresAt: new Date(),
    }), (error: unknown) => error instanceof EmailDeliveryError &&
      !/clave-ficticia|token-ficticio|paciente@example/.test(error.message));
  }
  assert.throws(() => createResendEmailService({
    apiKey: 'ficticia', from: 'portal@example.invalid', frontendOrigin: 'http://portal.example.invalid',
  }), /HTTPS/);
});
