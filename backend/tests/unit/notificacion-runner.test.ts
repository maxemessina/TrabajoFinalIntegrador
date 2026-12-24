import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startNotificationRunner } from '../../src/services/notificacion-runner.service.ts';

test('el consumidor continúa tras vaciar la cola y no procesa en paralelo', async () => {
  let calls = 0;
  let inFlight = 0;
  let maxInFlight = 0;
  let completed: (() => void) | undefined;
  const resumed = new Promise<void>((resolve) => { completed = resolve; });
  const stop = startNotificationRunner({
    async processNext() {
      inFlight++;
      maxInFlight = Math.max(inFlight, maxInFlight);
      calls++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight--;
      if (calls === 3) completed?.();
      return calls === 1 ? 'sent' : 'empty';
    },
  }, 10);
  await resumed;
  await stop();
  assert.equal(calls, 3);
  assert.equal(maxInFlight, 1);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(calls, 3);
});

test('un error inesperado se informa sin datos y no detiene los siguientes ciclos', async (context) => {
  const log = context.mock.method(console, 'error', () => {});
  let calls = 0;
  let resumed: (() => void) | undefined;
  const secondCycle = new Promise<void>((resolve) => { resumed = resolve; });
  const stop = startNotificationRunner({
    async processNext() {
      calls++;
      if (calls === 1) throw new Error('dato privado del proveedor');
      resumed?.();
      return 'empty';
    },
  }, 10);
  await secondCycle;
  await stop();
  assert.equal(log.mock.callCount(), 1);
  assert.doesNotMatch(String(log.mock.calls[0]?.arguments[0]), /dato privado/);
});
