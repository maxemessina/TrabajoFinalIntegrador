import moment from 'moment-timezone';
import { Router } from 'express';
import { HttpError } from '../http-error.ts';
import { parseMetricaQuery } from '../schemas/metrica.schema.ts';
import { calcularOcupacion } from '../services/metrica.service.ts';
import { generarFranjas } from '../utils/intervalos-agenda.ts';
import { authorizeMock } from './auth.ts';
import type { MockState } from './auth.ts';
import type { MockProfesional } from './profesionales.ts';
import type { MockAgendaState } from './agenda.ts';
import type { MockTurno } from './turnos.ts';

const visitas = [
  { ocurrido_en: new Date('2020-01-06T12:00:00Z'), profesional_id: null, tipo: 'inicio' },
  { ocurrido_en: new Date('2020-01-06T12:10:00Z'), profesional_id: '99999999-9999-4999-8999-999999999999', tipo: 'perfil' },
];

export function createMockMetricasRouter(
  state: MockState, profesionales: MockProfesional[], agenda: MockAgendaState, turnos: MockTurno[],
) {
  const router = Router();

  for (const tipo of ['ausentismo', 'ocupacion', 'trafico'] as const) {
    router.get(`/admin/metricas/${tipo}`, (request, response) => {
      authorizeMock(state, request, ['administrador']);
      const query = parseMetricaQuery(request.query);
      const id = query.profesional_id?.toLowerCase();
      if (id && !profesionales.some((item) => item.id === id)) {
        throw new HttpError(404, 'NOT_FOUND', 'Profesional no encontrado');
      }
      const periodo = {
        desde: query.desde.toISOString(), hasta: query.hasta.toISOString(),
        profesional_id: id ?? null,
      };
      if (tipo === 'ausentismo') {
        const selected = turnos.filter((item) => (!id || item.profesional_id === id) &&
          item.inicio >= query.desde && item.inicio < query.hasta);
        const atendidos = selected.filter((item) => item.estado === 'atendido').length;
        const ausentes = selected.filter((item) => item.estado === 'ausente').length;
        response.json({ data: { ...periodo, atendidos, ausentes, tasa: atendidos + ausentes ? ausentes / (atendidos + ausentes) : null } });
        return;
      }
      if (tipo === 'trafico') {
        const selected = visitas.filter((item) => (!id || item.profesional_id === id) &&
          item.ocurrido_en >= query.desde && item.ocurrido_en < query.hasta);
        response.json({ data: {
          ...periodo, visita_inicio: selected.filter((item) => item.tipo === 'inicio').length,
          visita_perfil: selected.filter((item) => item.tipo === 'perfil').length,
        } });
        return;
      }
      let disponibles = 0;
      let ocupados = 0;
      for (const profesional of profesionales.filter((item) => !id || item.id === id)) {
        if (!moment.tz.zone(profesional.zona_horaria) ||
            !Number.isInteger(profesional.duracion_consulta_min) || profesional.duracion_consulta_min <= 0) {
          throw new HttpError(503, 'SERVICE_UNAVAILABLE', 'La configuracion de agenda no es valida');
        }
        const horarios = agenda.horarios.filter((item) => item.profesional_id === profesional.id && item.activo);
        if (!horarios.length) continue;
        const franjas = generarFranjas(horarios, query.desde, query.hasta, profesional.zona_horaria, profesional.duracion_consulta_min);
        const bloques = agenda.bloqueos.filter((item) => item.profesional_id === profesional.id);
        const reservas = turnos.filter((item) => item.profesional_id === profesional.id &&
          ['reservado', 'atendido', 'ausente'].includes(item.estado));
        const resultado = calcularOcupacion(franjas, bloques, reservas);
        disponibles += resultado.disponibles;
        ocupados += resultado.ocupados;
      }
      response.json({ data: {
        ...periodo, segundos_disponibles: disponibles, segundos_ocupados: ocupados,
        tasa: disponibles ? ocupados / disponibles : null, metodologia: 'agenda_actual',
      } });
    });
  }
  return router;
}
