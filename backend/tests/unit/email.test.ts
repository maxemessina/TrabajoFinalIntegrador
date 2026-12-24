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

test('Resend prepara la verificación de correo sin incluir el código en la URL', async () => {
  let text = '';
  let subject = '';
  const service = createResendEmailService({
    apiKey: 'ficticia', from: 'portal@example.invalid', frontendOrigin: 'https://portal.example.invalid',
  }, async (_url, init) => {
    const body: unknown = JSON.parse(String(init?.body));
    assert.ok(body && typeof body === 'object' && 'text' in body && 'subject' in body);
    assert.ok(typeof body.text === 'string' && typeof body.subject === 'string');
    text = body.text;
    subject = body.subject;
    return Response.json({ id: 'mensaje-ficticio' });
  });
  await service.sendEmailVerification({
    recipient: 'paciente@example.invalid', token: 'codigo-ficticio', expiresAt: new Date(),
  });
  assert.equal(subject, 'Verificación de correo');
  assert.match(text, /https:\/\/portal\.example\.invalid\/verificar-correo/);
  assert.match(text, /codigo-ficticio/);
  assert.doesNotMatch(text, /verificar-correo[?#]/);
});

test('el fallo del proveedor de verificación no expone secretos', async () => {
  const service = createResendEmailService({
    apiKey: 'clave-ficticia', from: 'portal@example.invalid', frontendOrigin: 'https://portal.example.invalid',
  }, async () => new Response('clave-ficticia codigo-ficticio', { status: 500 }));
  await assert.rejects(service.sendEmailVerification({
    recipient: 'paciente@example.invalid', token: 'codigo-ficticio', expiresAt: new Date(),
  }), (error: unknown) => error instanceof EmailDeliveryError &&
    !/clave-ficticia|codigo-ficticio|paciente@example/.test(error.message));
});

test('Resend envía confirmaciones y recordatorios con clave estable y enlace autenticado', async () => {
  const requests: RequestInit[] = [];
  const service = createResendEmailService({
    apiKey: 'clave-ficticia', from: 'portal@example.invalid', frontendOrigin: 'https://portal.example.invalid',
  }, async (_url, init) => {
    assert.ok(init);
    requests.push(init);
    return Response.json({ id: 'mensaje-ficticio' });
  });
  for (const tipo of ['confirmacion_paciente', 'recordatorio_paciente'] as const) {
    await service.sendAppointment({
      recipient: 'paciente@example.invalid', tipo,
      inicio: new Date('2027-01-02T15:00:00.000Z'), idempotencyKey: `id-${tipo}`,
    });
  }
  for (const [index, tipo] of ['confirmacion_paciente', 'recordatorio_paciente'].entries()) {
    const request = requests[index];
    assert.ok(request);
    assert.deepEqual(request.headers, {
      Authorization: 'Bearer clave-ficticia', 'Content-Type': 'application/json',
      'Idempotency-Key': `turno/id-${tipo}`,
    });
    const body = JSON.parse(String(request.body)) as { subject: string; text: string; to: string[] };
    assert.equal(body.subject, index === 0 ? 'Confirmación de turno' : 'Recordatorio de turno');
    assert.deepEqual(body.to, ['paciente@example.invalid']);
    assert.match(body.text, /2027-01-02T15:00:00\.000Z \(UTC\)/);
    assert.match(body.text, /https:\/\/portal\.example\.invalid\/mis-turnos/);
  }
});

test('un fallo de correo de turno no expone la respuesta del proveedor', async () => {
  const service = createResendEmailService({
    apiKey: 'clave-ficticia', from: 'portal@example.invalid', frontendOrigin: 'https://portal.example.invalid',
  }, async () => new Response('clave-ficticia destinatario-privado', { status: 500 }));
  await assert.rejects(service.sendAppointment({
    recipient: 'paciente@example.invalid', tipo: 'confirmacion_paciente',
    inicio: new Date(), idempotencyKey: 'turno-ficticio',
  }), (error: unknown) => error instanceof EmailDeliveryError &&
    !/clave-ficticia|destinatario-privado|paciente@example/.test(error.message));
});

test('el aviso al profesional enlaza a áreas autenticadas sin datos del paciente ni contenido clínico', async () => {
  let request: RequestInit | undefined;
  const service = createResendEmailService({
    apiKey: 'clave-ficticia', from: 'portal@example.invalid', frontendOrigin: 'https://portal.example.invalid',
  }, async (_url, init) => {
    request = init;
    return Response.json({ id: 'mensaje-ficticio' });
  });
  await service.sendAppointment({
    recipient: 'profesional@example.invalid', tipo: 'resumen_profesional',
    inicio: new Date('2027-01-02T15:00:00Z'), idempotencyKey: 'aviso-ficticio',
  });
  assert.ok(request);
  assert.equal(new Headers(request.headers).get('Idempotency-Key'), 'turno/aviso-ficticio');
  const body: unknown = JSON.parse(String(request.body));
  assert.ok(body && typeof body === 'object' && 'subject' in body && 'text' in body && 'to' in body);
  assert.equal(body.subject, 'Aviso de agenda profesional');
  assert.deepEqual(body.to, ['profesional@example.invalid']);
  assert.equal(typeof body.text, 'string');
  assert.match(String(body.text), /https:\/\/portal\.example\.invalid\/agenda/);
  assert.match(String(body.text), /https:\/\/portal\.example\.invalid\/historial/);
  assert.doesNotMatch(String(body.text), /paciente|diagnóstico|nota clínica/i);
});
