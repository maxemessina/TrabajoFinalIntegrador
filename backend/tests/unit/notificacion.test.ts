import { test } from 'node:test';
import assert from 'node:assert/strict';
import { patientNotificationSchedule } from '../../src/services/notificacion.service.ts';

test('el recordatorio se programa 24 horas antes solo si ese instante es futuro', () => {
  const now = new Date('2026-01-01T12:00:00Z');
  const later = patientNotificationSchedule(new Date('2026-01-02T12:00:01Z'), now);
  assert.equal(later.confirmation.toISOString(), now.toISOString());
  assert.equal(later.reminder?.toISOString(), '2026-01-01T12:00:01.000Z');
  assert.equal(patientNotificationSchedule(new Date('2026-01-02T12:00:00Z'), now).reminder, null);
  assert.equal(patientNotificationSchedule(new Date('2026-01-01T13:00:00Z'), now).reminder, null);
});
