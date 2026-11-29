
import { HttpError } from '../http-error.ts';
import type { ApplicationModels } from './auth.service.ts';
import type { AuthIdentity } from '../middleware/auth.ts';
import type { HorarioListQuery } from '../schemas/agenda.schema.ts';

export function createHorarioService(models: ApplicationModels) {
  const { Profesional, HorarioAtencion } = models;

  async function list(
    profesionalId: string,
    identity: AuthIdentity,
    query: HorarioListQuery,
  ) {
    // Verificamos que el profesional exista y pertenezca
    // al usuario autenticado.
    const profesional = await Profesional.findOne({
      where: {
        id: profesionalId,
        usuario_id: identity.userId,
      },
    });

    if (!profesional) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Profesional no encontrado',
      );
    }

    // Construimos los filtros de búsqueda.
    const where: {
      profesional_id: string;
      activo?: boolean;
      dia_semana?: number;
    } = {
      profesional_id: profesionalId,
    };

    if (query.activo !== undefined) {
      where.activo = query.activo;
    }

    if (query.dia_semana !== undefined) {
      where.dia_semana = query.dia_semana;
    }

    // Calculamos desde qué registro comenzar.
    const offset = (query.page - 1) * query.limit;

    // Consultamos los horarios y obtenemos el total de registros.
    const { rows, count } = await HorarioAtencion.findAndCountAll({
      where,
      limit: query.limit,
      offset,
      order: [
        [
          query.sortBy,
          query.order.toUpperCase() as 'ASC' | 'DESC',
        ],
      ],
    });

    // Devolvemos los resultados y los metadatos de paginación.
    return {
      data: rows,
      meta: {
        page: query.page,
        limit: query.limit,
        total: count,
        totalPages: Math.ceil(count / query.limit),
      },
    };
  }

  return {
    list,
  };
}
