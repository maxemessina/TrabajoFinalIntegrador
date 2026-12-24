import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HttpError } from '../../src/http-error.ts';
import { createRecaptchaVerifier } from '../../src/services/recaptcha.service.ts';

test('verifica el token con Google y exige el hostname configurado', async () => {
  const fetchStub: typeof fetch = async (url, options) => {
    assert.equal(url, 'https://www.google.com/recaptcha/api/siteverify');
    assert.equal(options?.method, 'POST');
    assert.equal(options?.redirect, 'error');
    assert.ok(options?.signal);
    assert.ok(options?.body instanceof URLSearchParams);
    assert.equal(options.body.get('secret'), 'secreto-ficticio');
    assert.equal(options.body.get('response'), 'token-ficticio');
    return Response.json({ success: true, hostname: 'LOCALHOST' });
  };
  await createRecaptchaVerifier('secreto-ficticio', 'localhost', fetchStub).verify('token-ficticio');
  const otherHost: typeof fetch = async () => Response.json({ success: true, hostname: 'otro.example' });
  await assert.rejects(createRecaptchaVerifier('secreto-ficticio', 'localhost', otherHost).verify('token-ficticio'),
    (error) => error instanceof HttpError && error.status === 400);
});

test('rechaza tokens inválidos, expirados o ya utilizados', async () => {
  for (const code of ['invalid-input-response', 'missing-input-response', 'timeout-or-duplicate']) {
    const fetchStub: typeof fetch = async () => Response.json({ success: false, 'error-codes': [code] });
    await assert.rejects(createRecaptchaVerifier('secreto-ficticio', 'localhost', fetchStub).verify('token-ficticio'),
      (error) => error instanceof HttpError && error.status === 400 && error.code === 'VALIDATION_ERROR');
  }
});

test('fallos y respuestas inválidas del proveedor no filtran secretos ni simulan éxito', async (context) => {
  const log = context.mock.method(console, 'error', () => {});
  const fetches: Array<typeof fetch> = [
    async () => { throw new Error('secreto-ficticio token-ficticio'); },
    async () => new Response('', { status: 500 }),
    async () => new Response('no es JSON'),
    async () => Response.json({ success: false, 'error-codes': ['invalid-input-secret'] }),
    async () => Response.json({ success: false }),
    async () => Response.json({ success: true }),
  ];
  for (const fetchStub of fetches) {
    await assert.rejects(createRecaptchaVerifier('secreto-ficticio', 'localhost', fetchStub).verify('token-ficticio'),
      (error) => error instanceof HttpError && error.status === 503 &&
        !error.message.includes('secreto-ficticio') && !error.message.includes('token-ficticio'));
  }
  assert.equal(log.mock.callCount(), fetches.length);
  for (const call of log.mock.calls) {
    assert.doesNotMatch(call.arguments.join(' '), /secreto-ficticio|token-ficticio/);
  }
});
