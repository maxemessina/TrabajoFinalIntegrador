import { Op, literal, UniqueConstraintError } from 'sequelize';
import type { Order, WhereOptions, Transaction } from 'sequelize';
import { HttpError } from '../http-error.ts';

import type {
  ProfesionalListQuery,
  parseProfesionalCreate,
  parseProfesionalUpdate,
} from '../schemas/profesional.schema.ts';

import type { ApplicationModels } from './auth.service.ts';

export function createProfesionalService(models: ApplicationModels) {
  const {
    Profesional,
    Usuario,
    ProfesionalEspecialidad,
    Especialidad,
    TrabajoProfesional,
    Zona,
    Rol,
    UsuarioRol,
  } = models;

  const database = Profesional.sequelize;

  if (!database) {
    throw new Error('El modelo de profesionales no tiene una conexión Sequelize');
  }

  const escapeValue = database.escape.bind(database);

  // FILTROS Y BUSQUEDA

  function especialidadExists(id?: string, soloActivas = false) {
    return literal(`EXISTS (
      SELECT 1
      FROM profesional_especialidades AS pe
      INNER JOIN especialidades AS e
        ON e.id = pe.especialidad_id
      WHERE pe.profesional_id = "Profesional"."id"
      ${id ? `AND e.id = ${escapeValue(id)}` : ''}
      ${soloActivas ? 'AND e.activa = true' : ''}
    )`);
  }

  function profesionalWhere(
    query: Partial<ProfesionalListQuery>,
    esAdmin: boolean,
  ): WhereOptions {
    const filters: WhereOptions[] = [];

    if (!esAdmin) {
      filters.push({ visible: true });

      filters.push(literal(`EXISTS (
        SELECT 1 FROM zonas AS z
        WHERE z.id = "Profesional"."zona_id"
        AND z.activa = true
      )`));

      filters.push(especialidadExists(undefined, true));
    } else if (query.visible !== undefined) {
      filters.push({ visible: query.visible });
    }

    if (query.zona_id !== undefined) {
      filters.push({ zona_id: query.zona_id });
    }

    if (query.especialidad_id !== undefined) {
      filters.push(
        especialidadExists(query.especialidad_id, !esAdmin),
      );
    }

    return filters.length > 0
      ? { [Op.and]: filters }
      : {};
  }

  function usuarioWhere(
    query: Partial<ProfesionalListQuery>,
    esAdmin: boolean,
  ): WhereOptions {
    const filters: WhereOptions[] = [];

    if (!esAdmin) {
      filters.push({ estado: 'activo' });
    }

    if (query.q !== undefined) {
      const escaped = query.q.replace(/[\\%_]/g, '\\$&');

      filters.push({
        [Op.or]: [
          { nombre: { [Op.iLike]: `%${escaped}%` } },
          { apellido: { [Op.iLike]: `%${escaped}%` } },
        ],
      });
    }

    return filters.length > 0
      ? { [Op.and]: filters }
      : {};
  }

  function includeUsuario(
    query: Partial<ProfesionalListQuery>,
    esAdmin: boolean,
  ) {
    return {
      model: Usuario,
      as: 'usuario',
      attributes: ['nombre', 'apellido', 'estado'],
      required: true,
      where: usuarioWhere(query, esAdmin),
    };
  }

  // ORDENAMIENTO

  function orderBy(query: ProfesionalListQuery): Order {
    const direction = query.order.toUpperCase() as 'ASC' | 'DESC';

    const order: Order = [];

    if (
      query.sortBy === 'nombre' ||
      query.sortBy === 'apellido'
    ) {
      order.push([
        { model: Usuario, as: 'usuario' },
        query.sortBy,
        direction,
      ]);
    } else {
      order.push([query.sortBy, direction]);
    }

    if (query.sortBy !== 'id') {
      order.push(['id', direction]);
    }

    return order;
  }

  // CONSTRUCCION DE RESPUESTAS PUBLICAS Y ADMINISTRATIVAS

  async function toResource(
    profesional: InstanceType<ApplicationModels['Profesional']>,
    esAdmin: boolean,
    transaction?: Transaction,
  ) {
    const usuario = profesional.get('usuario') as
      InstanceType<ApplicationModels['Usuario']> | undefined;

    if (!usuario) {
      throw new Error('El profesional no tiene un usuario asociado');
    }

    const relaciones = await ProfesionalEspecialidad.findAll({
      where: { profesional_id: profesional.id },
      ...(transaction !== undefined ? { transaction } : {}),
    });

    const especialidades = await Especialidad.findAll({
      where: {
        id: {
          [Op.in]: relaciones.map(
            (relacion) => relacion.especialidad_id,
          ),
        },
        ...(!esAdmin ? { activa: true } : {}),
      },
      order: [['id', 'ASC']],
      ...(transaction !== undefined ? { transaction } : {}),
    });

    const trabajos = await TrabajoProfesional.findAll({
      where: {
        profesional_id: profesional.id,
        ...(!esAdmin ? { visible: true } : {}),
      },
      order: [['id', 'ASC']],
      ...(transaction !== undefined ? { transaction } : {}),
    });

    return {
      id: profesional.id,
      nombre: usuario.nombre,
      apellido: usuario.apellido,
      zona_id: profesional.zona_id,
      matricula: profesional.matricula,
      descripcion: profesional.descripcion,
      direccion_atencion: profesional.direccion_atencion,
      foto_url: profesional.foto_url,
      contacto_publico: profesional.contacto_publico,
      zona_horaria: profesional.zona_horaria,
      duracion_consulta_min: profesional.duracion_consulta_min,

      especialidad_ids: especialidades.map(
        (especialidad) => especialidad.id,
      ),

      trabajos: trabajos.map((trabajo) => ({
        id: trabajo.id,
        titulo: trabajo.titulo,
        descripcion: trabajo.descripcion,
        imagen_url: trabajo.imagen_url,

        ...(esAdmin
          ? {
            profesional_id: trabajo.profesional_id,
            visible: trabajo.visible,
            creado_en: trabajo.creado_en,
            actualizado_en: trabajo.actualizado_en,
          }
          : {}),
      })),

      ...(esAdmin
        ? {
          usuario_id: profesional.usuario_id,
          visible: profesional.visible,
          creado_en: profesional.creado_en,
          actualizado_en: profesional.actualizado_en,
        }
        : {}),
    };
  }

  // DETALLE DEL PROFESIONAL

  async function get(
    id: string,
    esAdmin: boolean,
    transaction?: Transaction,
  ) {
    const profesional = await Profesional.findOne({
      where: {
        [Op.and]: [
          { id },
          profesionalWhere({}, esAdmin),
        ],
      },
      include: [includeUsuario({}, esAdmin)],
      ...(transaction !== undefined ? { transaction } : {}),
    });

    return profesional
      ? toResource(profesional, esAdmin, transaction)
      : null;
  }

  // VALIDACIONES DE CATALOGOS
    async function getByUserId(
    usuarioId: string,
    transaction?: Transaction,
  ) {
    const profesional = await Profesional.findOne({
      where: { usuario_id: usuarioId },
      include: [includeUsuario({}, true)],
      ...(transaction !== undefined ? { transaction } : {}),
    });

    return profesional
      ? toResource(profesional, false, transaction)
      : null;
  }

  async function validateCatalogos(
    zonaId: string,
    especialidadIds: string[],
    transaction: Transaction,
  ) {
    const zona = await Zona.findByPk(zonaId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!zona) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Zona no encontrada',
      );
    }

    const especialidades = await Especialidad.findAll({
      where: {
        id: { [Op.in]: especialidadIds },
      },
      order: [['id', 'ASC']],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (especialidades.length !== especialidadIds.length) {
      throw new HttpError(
        404,
        'NOT_FOUND',
        'Una o más especialidades no existen',
      );
    }

    return {
      zonaActiva: zona.activa,
      especialidadActiva: especialidades.some(
        (especialidad) => especialidad.activa,
      ),
    };
  }

  // CONDICIONES DE PUBLICACION

  function validatePublication(
    visible: boolean,
    usuarioActivo: boolean,
    zonaActiva: boolean,
    especialidadActiva: boolean,
  ) {
    if (
      visible &&
      (!usuarioActivo || !zonaActiva || !especialidadActiva)
    ) {
      throw new HttpError(
        409,
        'CONFLICT',
        'El profesional no cumple las condiciones de publicación',
      );
    }
  }

  // RELACION ENTRE PROFESIONALES Y ESPECIALIDADES

  async function replaceEspecialidades(
    profesionalId: string,
    especialidadIds: string[],
    transaction: Transaction,
  ) {
    await ProfesionalEspecialidad.destroy({
      where: { profesional_id: profesionalId },
      transaction,
    });

    if (especialidadIds.length > 0) {
      await ProfesionalEspecialidad.bulkCreate(
        especialidadIds.map((especialidadId) => ({
          profesional_id: profesionalId,
          especialidad_id: especialidadId,
        })),
        { transaction },
      );
    }
  }

  // MANEJO DE ERRORES

  function handleProfesionalError(error: unknown): never {
    if (error instanceof UniqueConstraintError) {
      throw new HttpError(
        409,
        'CONFLICT',
        'Ya existe un profesional con ese usuario o matrícula',
      );
    }

    throw error;
  }

  return {

    // LISTADO DE PROFESIONALES

    async list(query: ProfesionalListQuery, esAdmin: boolean) {
      const result = await Profesional.findAndCountAll({
        where: profesionalWhere(query, esAdmin),
        include: [includeUsuario(query, esAdmin)],
        distinct: true,
        order: orderBy(query),
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });

      return {
        data: await Promise.all(
          result.rows.map(
            (profesional) => toResource(profesional, esAdmin),
          ),
        ),
        meta: {
          page: query.page,
          limit: query.limit,
          total: result.count,
          totalPages: Math.ceil(result.count / query.limit),
        },
      };
    },

    get,
    getByUserId,

    // ALTA DE PROFESIONALES

    async create(
      input: ReturnType<typeof parseProfesionalCreate>,
    ) {
      try {
        return await database.transaction(async (transaction) => {
          const { especialidad_ids, ...profile } = input;

          const usuario = await Usuario.findByPk(
            profile.usuario_id,
            {
              transaction,
              lock: transaction.LOCK.UPDATE,
            },
          );

          if (!usuario) {
            throw new HttpError(
              404,
              'NOT_FOUND',
              'Usuario no encontrado',
            );
          }

          if (usuario.estado !== 'activo') {
            throw new HttpError(
              409,
              'CONFLICT',
              'El usuario debe estar activo',
            );
          }

          const existing = await Profesional.findOne({
            where: { usuario_id: usuario.id },
            transaction,
          });

          if (existing) {
            throw new HttpError(
              409,
              'CONFLICT',
              'El usuario ya tiene un perfil profesional',
            );
          }

          const role = await Rol.findOne({
            where: { codigo: 'profesional' },
            transaction,
          });

          if (!role) {
            throw new HttpError(
              503,
              'SERVICE_UNAVAILABLE',
              'El alta de profesionales no está disponible',
            );
          }

          const catalogos = await validateCatalogos(
            profile.zona_id,
            especialidad_ids,
            transaction,
          );

          validatePublication(
            profile.visible,
            usuario.estado === 'activo',
            catalogos.zonaActiva,
            catalogos.especialidadActiva,
          );

          const profesional = await Profesional.create(
            profile,
            { transaction },
          );

          await replaceEspecialidades(
            profesional.id,
            especialidad_ids,
            transaction,
          );

          const assignment = await UsuarioRol.findOne({
            where: {
              usuario_id: usuario.id,
              rol_id: role.id,
            },
            transaction,
          });

          if (!assignment) {
            await UsuarioRol.create({
              usuario_id: usuario.id,
              rol_id: role.id,
            }, { transaction });
          }

          return get(profesional.id, true, transaction);
        });
      } catch (error) {
        return handleProfesionalError(error);
      }
    },

    // MODIFICACION DE PROFESIONALES

    async update(
      id: string,
      input: ReturnType<typeof parseProfesionalUpdate>,
    ) {
      try {
        return await database.transaction(async (transaction) => {
          const existing = await Profesional.findByPk(id, {
            transaction,
          });

          if (!existing) {
            return null;
          }

          const usuario = await Usuario.findByPk(
            existing.usuario_id,
            {
              transaction,
              lock: transaction.LOCK.UPDATE,
            },
          );

          if (!usuario) {
            throw new Error(
              'El profesional no tiene un usuario asociado',
            );
          }

          const profesional = await Profesional.findByPk(id, {
            transaction,
            lock: transaction.LOCK.UPDATE,
          });

          if (!profesional) {
            return null;
          }

          const { especialidad_ids, ...changes } = input;

          const relaciones = await ProfesionalEspecialidad.findAll({
            where: { profesional_id: id },
            transaction,
          });

          const ids = especialidad_ids ??
            relaciones.map(
              (relacion) => relacion.especialidad_id,
            );

          const catalogos = await validateCatalogos(
            changes.zona_id ?? profesional.zona_id,
            ids,
            transaction,
          );

          validatePublication(
            changes.visible ?? profesional.visible,
            usuario.estado === 'activo',
            catalogos.zonaActiva,
            catalogos.especialidadActiva,
          );

          await profesional.update(changes, { transaction });

          if (especialidad_ids !== undefined) {
            await replaceEspecialidades(
              id,
              especialidad_ids,
              transaction,
            );
          }

          return get(id, true, transaction);
        });
      } catch (error) {
        return handleProfesionalError(error);
      }
    },

    // BAJA LOGICA DE PROFESIONALES

    async remove(id: string): Promise<boolean> {
      return database.transaction(async (transaction) => {
        const existing = await Profesional.findByPk(id, {
          transaction,
        });

        if (!existing) {
          return false;
        }

        const usuario = await Usuario.findByPk(
          existing.usuario_id,
          {
            transaction,
            lock: transaction.LOCK.UPDATE,
          },
        );

        if (!usuario) {
          throw new Error(
            'El profesional no tiene un usuario asociado',
          );
        }

        const profesional = await Profesional.findByPk(id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        if (!profesional) {
          return false;
        }

        await profesional.update(
          { visible: false },
          { transaction },
        );

        return true;
      });
    },
  };
}