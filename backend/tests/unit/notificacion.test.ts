import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appointmentNotificationSchedule } from '../../src/services/notificacion.service.ts';

test('el recordatorio y el aviso profesional respetan el límite exacto de 24 horas', () => {
  const now = new Date('2026-01-01T12:00:00Z');
  const later = appointmentNotificationSchedule(new Date('2026-01-02T12:00:01Z'), now);
  assert.equal(later.confirmation.toISOString(), now.toISOString());
  assert.equal(later.reminder?.toISOString(), '2026-01-01T12:00:01.000Z');
  assert.equal(later.professional.toISOString(), '2026-01-01T12:00:01.000Z');
  for (const start of ['2026-01-02T12:00:00Z', '2026-01-01T13:00:00Z']) {
    const schedule = appointmentNotificationSchedule(new Date(start), now);
    assert.equal(schedule.reminder, null);
    assert.equal(schedule.professional.toISOString(), now.toISOString());
  }
});
