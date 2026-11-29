import { Op, UniqueConstraintError } from 'sequelize';
import type { Order, WhereOptions } from 'sequelize';
import { HttpError } from '../http-error.ts';
import type { CatalogoListQuery } from '../schemas/catalogo.schema.ts';
import type { ApplicationModels } from './auth.service.ts';

function catalogoWhere(
  query: CatalogoListQuery,
  esAdmin: boolean,
): WhereOptions {
  const filters: WhereOptions[] = [];

  if (!esAdmin) {
    filters.push({ activa: true });
  } else if (query.activa !== undefined) {
    filters.push({ activa: query.activa });
  }

  if (query.q !== undefined) {
    const escaped = query.q.replace(/[\\%_]/g, '\\$&');

    filters.push({
      nombre: { [Op.iLike]: `%${escaped}%` },
    });
  }

  if (query.provincia !== undefined) {
    filters.push({ provincia: query.provincia });
  }

  return { [Op.and]: filters };
}

function orderBy(query: CatalogoListQuery): Order {
  const direction = query.order.toUpperCase() as 'ASC' | 'DESC';

  const order: Order = [[query.sortBy, direction]];

  if (query.sortBy !== 'id') {
    order.push(['id', direction]);
  }

  return order;
}

function paginated<T>(
  result: { rows: T[]; count: number },
  query: CatalogoListQuery,
) {
  return {
    data: result.rows,
    meta: {
      page: query.page,
      limit: query.limit,
      total: result.count,
      totalPages: Math.ceil(result.count / query.limit),
    },
  };
}

function handleCatalogoError(error: unknown): never {
  if (error instanceof UniqueConstraintError) {
    throw new HttpError(
      409,
      'CONFLICT',
      'Ya existe un catálogo con esos datos',
    );
  }

  throw error;
}

export function createCatalogoService(models: ApplicationModels) {
  const { Zona, Especialidad } = models;

  return {
    // ZONAS

    async listZonas(query: CatalogoListQuery, esAdmin: boolean) {
      const result = await Zona.findAndCountAll({
        where: catalogoWhere(query, esAdmin),
        order: orderBy(query),
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });

      return paginated(result, query);
    },

    async getZona(id: string, esAdmin: boolean) {
      return Zona.findOne({
        where: {
          id,
          ...(!esAdmin ? { activa: true } : {}),
        },
      });
    },

    async createZona(input: {
      nombre: string;
      provincia: string;
      activa: boolean;
    }) {
      try {
        return await Zona.create(input);
      } catch (error) {
        return handleCatalogoError(error);
      }
    },

    async updateZona(id: string, input: {
      nombre?: string;
      provincia?: string;
      activa?: boolean;
    }) {
      const zona = await Zona.findByPk(id);

      if (!zona) {
        return null;
      }

      try {
        return await zona.update(input);
      } catch (error) {
        return handleCatalogoError(error);
      }
    },

    async removeZona(id: string): Promise<boolean> {
      const zona = await Zona.findByPk(id);

      if (!zona) {
        return false;
      }

      await zona.update({ activa: false });

      return true;
    },

    // ESPECIALIDADES

    async listEspecialidades(
      query: CatalogoListQuery,
      esAdmin: boolean,
    ) {
      const result = await Especialidad.findAndCountAll({
        where: catalogoWhere(query, esAdmin),
        order: orderBy(query),
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });

      return paginated(result, query);
    },

    async getEspecialidad(id: string, esAdmin: boolean) {
      return Especialidad.findOne({
        where: {
          id,
          ...(!esAdmin ? { activa: true } : {}),
        },
      });
    },

    async createEspecialidad(input: {
      nombre: string;
      activa: boolean;
    }) {
      try {
        return await Especialidad.create(input);
      } catch (error) {
        return handleCatalogoError(error);
      }
    },

    async updateEspecialidad(id: string, input: {
      nombre?: string;
      activa?: boolean;
    }) {
      const especialidad = await Especialidad.findByPk(id);

      if (!especialidad) {
        return null;
      }

      try {
        return await especialidad.update(input);
      } catch (error) {
        return handleCatalogoError(error);
      }
    },

    async removeEspecialidad(id: string): Promise<boolean> {
      const especialidad = await Especialidad.findByPk(id);

      if (!especialidad) {
        return false;
      }

      await especialidad.update({ activa: false });

      return true;
    },
  };
}
