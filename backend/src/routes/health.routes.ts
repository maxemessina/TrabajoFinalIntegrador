import { Router } from 'express';

export function createHealthRouter(mode: 'database' | 'mock') {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.status(200).json({
      data: {
        status: 'ok',
        mode,
      },
    });
  });

  return router;
}