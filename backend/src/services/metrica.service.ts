import moment from 'moment-timezone';
import { Op, Transaction } from 'sequelize';
import { HttpError } from '../http-error.ts';

import type { ApplicationModels } from './auth.service.ts';
import type { MetricaQuery } from '../schemas/metrica.schema.ts';

import {
  generarFranjas,
  restarIntervalos,
  intersectarIntervalos,
  calcularSegundos,
} from '../utils/intervalos-agenda.ts';

export function createMetricaService(models: ApplicationModels) {
  const {
    Turno,
    Profesional,
    HorarioAtencion,
    BloqueoAgenda,
  } = models;

  const database = Profesional.sequelize;

  if (!database) {
    throw new Error('No hay una conexion Sequelize disponible');
  }

  // VALIDACION DEL PROFESIONAL

  async function validateProfesional(
    profesionalId?: string,
    transaction?: Transaction,
  ) {
    if (profesionalId === undefined) {
      return;
    }

    const profesional = await Profesional.findByPk(
      profesionalId,
      {
        ...(transaction ? { transaction } : {}),
      },
    );

    if (!profesional) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Profesional no encontrado',
      );
    }
  }

  // DATOS COMUNES DE LAS METRICAS

  function periodo(query: MetricaQuery) {
    return {
      desde: query.desde.toISOString(),
      hasta: query.hasta.toISOString(),
      profesional_id: query.profesional_id ?? null,
    };
  }

  return {

    // METRICA DE AUSENTISMO

    async ausentismo(query: MetricaQuery) {
      await validateProfesional(query.profesional_id);

      const turnos = await Turno.findAll({
        attributes: ['estado'],
        where: {
          inicio: {
            [Op.gte]: query.desde,
            [Op.lt]: query.hasta,
          },
          estado: {
            [Op.in]: ['atendido', 'ausente'],
          },
          ...(query.profesional_id !== undefined
            ? { profesional_id: query.profesional_id }
            : {}),
        },
      });

      const atendidos = turnos.filter(
        (turno) => turno.estado === 'atendido',
      ).length;

      const ausentes = turnos.filter(
        (turno) => turno.estado === 'ausente',
      ).length;

      const total = atendidos + ausentes;

      return {
        ...periodo(query),
        atendidos,
        ausentes,
        tasa: total === 0
          ? null
          : ausentes / total,
      };
    },

    // METRICA DE OCUPACION

    async ocupacion(query: MetricaQuery) {
      return database.transaction(
        {
          isolationLevel:
            Transaction.ISOLATION_LEVELS.REPEATABLE_READ,
        },
        async (transaction) => {
          await validateProfesional(
            query.profesional_id,
            transaction,
          );

          const profesionales = await Profesional.findAll({
            where: {
              ...(query.profesional_id !== undefined
                ? { id: query.profesional_id }
                : {}),
            },
            attributes: [
              'id',
              'zona_horaria',
              'duracion_consulta_min',
            ],
            transaction,
          });

          let segundosDisponibles = 0;
          let segundosOcupados = 0;

          for (const profesional of profesionales) {
            const zona = profesional.zona_horaria;
            const duracion = profesional.duracion_consulta_min;

            if (
              !moment.tz.zone(zona) ||
              !Number.isInteger(duracion) ||
              duracion <= 0
            ) {
              throw new HttpError(
                503,
                'SERVICE_UNAVAILABLE',
                'La configuracion de agenda no es valida',
              );
            }

            const primeraFecha = moment.tz(
              query.desde,
              zona,
            ).format('YYYY-MM-DD');

            const ultimaFecha = moment.tz(
              query.hasta.getTime() - 1,
              zona,
            ).format('YYYY-MM-DD');

            const horarios = await HorarioAtencion.findAll({
              where: {
                profesional_id: profesional.id,
                activo: true,
                vigente_desde: {
                  [Op.lte]: ultimaFecha,
                },
                [Op.or]: [
                  { vigente_hasta: null },
                  {
                    vigente_hasta: {
                      [Op.gte]: primeraFecha,
                    },
                  },
                ],
              },
              transaction,
            });

            if (horarios.length === 0) {
              continue;
            }

            const franjas = generarFranjas(
              horarios,
              query.desde,
              query.hasta,
              zona,
              duracion,
            );

            if (franjas.length === 0) {
              continue;
            }

            const bloqueos = await BloqueoAgenda.findAll({
              where: {
                profesional_id: profesional.id,
                inicio: {
                  [Op.lt]: query.hasta,
                },
                fin: {
                  [Op.gt]: query.desde,
                },
              },
              attributes: ['inicio', 'fin'],
              transaction,
            });

            const turnos = await Turno.findAll({
              where: {
                profesional_id: profesional.id,
                estado: {
                  [Op.in]: [
                    'reservado',
                    'atendido',
                    'ausente',
                  ],
                },
                inicio: {
                  [Op.lt]: query.hasta,
                },
                fin: {
                  [Op.gt]: query.desde,
                },
              },
              attributes: ['inicio', 'fin'],
              transaction,
            });

            const intervalosBloqueados = bloqueos.map(
              (bloqueo) => ({
                inicio: bloqueo.inicio.getTime(),
                fin: bloqueo.fin.getTime(),
              }),
            );

            const intervalosOcupados = turnos.map(
              (turno) => ({
                inicio: turno.inicio.getTime(),
                fin: turno.fin.getTime(),
              }),
            );

            const capacidadDisponible = restarIntervalos(
              franjas,
              intervalosBloqueados,
            );

            const capacidadOcupada = intersectarIntervalos(
              capacidadDisponible,
              intervalosOcupados,
            );

            segundosDisponibles += calcularSegundos(
              capacidadDisponible,
            );

            segundosOcupados += calcularSegundos(
              capacidadOcupada,
            );
          }

          return {
            ...periodo(query),
            segundos_disponibles: segundosDisponibles,
            segundos_ocupados: segundosOcupados,
            tasa: segundosDisponibles === 0
              ? null
              : segundosOcupados / segundosDisponibles,
            metodologia: 'agenda_actual',
          };
        },
      );
    },

    // METRICA DE TRAFICO

    async trafico(query: MetricaQuery): Promise<never> {
      await validateProfesional(query.profesional_id);

      throw new HttpError(
        503,
        'SERVICE_UNAVAILABLE',
        'La captura de visitas se encuentra deshabilitada',
      );
    },
  };
}