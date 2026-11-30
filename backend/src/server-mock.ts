import { loadEnv, readApiMode } from './config.ts';

loadEnv();
if (readApiMode() !== 'mock') {
  throw new Error('El inicio del prototipo requiere API_MODE=mock');
}

await import('./server.ts');
