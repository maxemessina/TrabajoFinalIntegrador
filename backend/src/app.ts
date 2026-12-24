
import express from 'express';
import cors from 'cors';
import { createHealthRouter } from './routes/health.routes.ts';
import { notFound, errorHandler } from './middleware/errors.ts';
import type { AppConfig } from './config.ts';
import { createAuthRouter, createUnavailableAuthRouter } from './routes/auth.routes.ts';
import type { AuthRouteDependencies } from './routes/auth.routes.ts';
import { createPacientesRouter, createUnavailablePacientesRouter } from './routes/pacientes.routes.ts';
import { createAuthService } from './services/auth.service.ts';
import { createMockEmailService } from './services/email.service.ts';
import { defineModels } from './models/index.ts';
import type { ApplicationModels } from './services/auth.service.ts';

import { createBloqueoRouter, createUnavailableBloqueoRouter } from './routes/bloqueo.routes.ts';
import { createHorarioRouter, createUnavailableHorarioRouter } from './routes/horario.routes.ts';
import {
  createDisponibilidadRouter,
  createUnavailableDisponibilidadRouter,
} from './routes/disponibilidad.routes.ts';
import {
  createTurnosRouter,
  createUnavailableTurnosRouter,
} from './routes/turnos.routes.ts';
import { createFichasRouter, createUnavailableFichasRouter } from './routes/fichas.routes.ts';

import {
  createCatalogosRouter,
  createUnavailableCatalogosRouter,
} from './routes/catalogos.routes.ts';
import {
  createProfesionalesRouter,
  createUnavailableProfesionalesRouter,
} from './routes/profesionales.routes.ts';
import {
  createUsuariosRouter,
  createUnavailableUsuariosRouter,
} from './routes/usuarios.routes.ts';
import {
  createMetricasRouter,
  createUnavailableMetricasRouter,
} from './routes/metricas.routes.ts';

import { createMockAuthRouter, createMockState } from './mock/auth.ts';
import { createMockPacientesRouter } from './mock/pacientes.ts';
import { createMockCatalogosRouter, createMockCatalogState } from './mock/catalogos.ts';
import { createMockProfesionalesRouter, createMockProfesionalesState } from './mock/profesionales.ts';
import { createMockAgendaRouter, createMockAgendaState } from './mock/agenda.ts';
import { createMockTurnosRouter, createMockTurnosState } from './mock/turnos.ts';
import { createMockFichasRouter } from './mock/fichas.ts';
import { createMockUsuariosRouter } from './mock/usuarios.ts';
import { createMockMetricasRouter } from './mock/metricas.ts';

export function createApp(
  config: Pick<AppConfig, 'corsOrigin'>,
  auth?: AuthRouteDependencies,
  mode: 'database' | 'mock' = 'database',
  models?: ApplicationModels,
) {
  if (mode === 'mock' && auth) throw new Error('El perfil mock no admite conexión a base de datos');
  const app = express();

  app.disable('x-powered-by');
  app.use(cors({
    origin: (origin, callback) => callback(null, !origin || origin === config.corsOrigin),
  }));
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/v1', createHealthRouter(mode));

  if (auth) {
    models ??= defineModels(auth.database);
    const authService = createAuthService(
      auth.database,
      auth.jwtSecret,
      auth.emailService ?? createMockEmailService(),
      models,
      { ...(auth.verificationSender ? { sender: auth.verificationSender } : {}),
        required: auth.requireEmailVerification ?? false },
    );

    app.use('/api/v1', createAuthRouter(auth, authService));
    app.use('/api/v1', createPacientesRouter({ models, authService }));
    app.use('/api/v1', createBloqueoRouter({ models, authService }));
    app.use('/api/v1', createHorarioRouter({ models, authService }));
    app.use('/api/v1', createDisponibilidadRouter({ models }));
    app.use('/api/v1', createTurnosRouter({ models, authService }));
    app.use('/api/v1', createFichasRouter({ models, authService }));
    app.use('/api/v1', createCatalogosRouter({ models, authService }));
    app.use('/api/v1', createProfesionalesRouter({ models, authService }));
    app.use('/api/v1', createUsuariosRouter({ models, authService }));
    app.use('/api/v1', createMetricasRouter({ models, authService }));
  } else {
    if (mode === 'mock') {
      const mockState = createMockState();
      const catalogos = createMockCatalogState();
      const profesionales = createMockProfesionalesState();
      const agenda = createMockAgendaState();
      const turnos = createMockTurnosState();

      app.use('/api/v1', createMockAuthRouter(undefined, mockState));
      app.use('/api/v1', createMockPacientesRouter(mockState, profesionales, turnos));
      app.use('/api/v1', createMockCatalogosRouter(mockState, catalogos));
      app.use('/api/v1', createMockProfesionalesRouter(mockState, catalogos, profesionales));
      app.use('/api/v1', createMockAgendaRouter(mockState, profesionales, agenda, turnos));
      app.use('/api/v1', createMockTurnosRouter(mockState, catalogos, profesionales, agenda, turnos));
      app.use('/api/v1', createMockFichasRouter(mockState, profesionales, turnos));
      app.use('/api/v1', createMockUsuariosRouter(mockState, profesionales, turnos));
      app.use('/api/v1', createMockMetricasRouter(mockState, profesionales, agenda, turnos));
    }

    app.use('/api/v1', createUnavailableAuthRouter());
    app.use('/api/v1', createUnavailablePacientesRouter());
    app.use('/api/v1', createUnavailableBloqueoRouter());
    app.use('/api/v1', createUnavailableHorarioRouter());
    app.use('/api/v1', createUnavailableDisponibilidadRouter());
    app.use('/api/v1', createUnavailableTurnosRouter());
    app.use('/api/v1', createUnavailableFichasRouter());
    app.use('/api/v1', createUnavailableCatalogosRouter());
    app.use('/api/v1', createUnavailableProfesionalesRouter());
    app.use('/api/v1', createUnavailableUsuariosRouter());
    app.use('/api/v1', createUnavailableMetricasRouter());
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
