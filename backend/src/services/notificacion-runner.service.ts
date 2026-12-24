import type { createNotificacionWorker } from './notificacion-worker.service.ts';

type NotificationWorker = Pick<ReturnType<typeof createNotificacionWorker>, 'processNext'>;

export function startNotificationRunner(worker: NotificationWorker, intervalMs = 30_000) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: Promise<void>;

  async function run() {
    try {
      for (let count = 0; count < 25 && !stopped; count++) {
        const result = await worker.processNext();
        if (result === 'empty') break;
        if (result === 'failed' || result === 'exhausted') {
          console.error('Falló el envío de una notificación; consulte la cola.');
        }
      }
    } catch {
      console.error('No se pudo procesar la cola de notificaciones.');
    } finally {
      if (!stopped) timer = setTimeout(() => { active = run(); }, intervalMs);
    }
  }

  active = run();
  return async () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    await active;
  };
}
