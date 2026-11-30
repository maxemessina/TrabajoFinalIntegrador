import type { ApplicationModels } from './auth.service.ts';
import type { AppointmentEmailSender } from './email.service.ts';
import { createNotificacionColaService } from './notificacion-cola.service.ts';
import type { NotificationClaim } from './notificacion-cola.service.ts';

export function createNotificacionWorker(models: ApplicationModels, sender: AppointmentEmailSender) {
  const queue = createNotificacionColaService(models);

  async function deliverClaim(claim: NotificationClaim): Promise<'sent' | 'failed' | 'lost' | 'cancelled'> {
    const delivery = await queue.prepareDelivery(claim);
    if (delivery.status !== 'ready') return delivery.status;
    try {
      await sender.sendAppointment(delivery.message);
    } catch {
      return await queue.markFailed(claim) ? 'failed' : 'lost';
    }
    return await queue.markSent(claim) ? 'sent' : 'lost';
  }

  return {
    deliverClaim,
    async processNext() {
      const result = await queue.claimNext();
      return result.status === 'claimed' ? deliverClaim(result.claim) : result.status;
    },
  };
}
