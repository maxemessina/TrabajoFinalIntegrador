import { Op, fn, literal, UniqueConstraintError } from 'sequelize';
import type { Order, Transaction, WhereOptions } from 'sequelize';

import { HttpError } from '../http-error.ts';
import type { CodigoRol } from '../models/Rol.ts';
import type { ApplicationModels, PublicUser } from './auth.service.ts';
import { hashPassword, PasswordValidationError } from './password.service.ts';

import type {
  UsuarioListQuery,
  parseUsuarioCreate,
  parseUsuarioUpdate,
  parseUsuarioRoles,
} from '../schemas/usuario.schema.ts';

export function createUsuarioService(models: ApplicationModels) {
  const {
    Usuario,
    Rol,
    UsuarioRol,
    Paciente,
    Profesional,
    Turno,
  } = models;

  const database = Usuario.sequelize;

  if (!database) {
    throw new Error('El modelo de usuarios no tiene una conexion Sequelize');
  }

  const escapeValue = database.escape.bind(database);

  // CONSULTA DE ROLES

  async function getRoles(
    usuarioId: string,
    transaction?: Transaction,
  ): Promise<CodigoRol[]> {
    const roles = await Rol.findAll({
      include: [{
        model: Usuario,
        as: 'usuarios',
        where: { id: usuarioId },
        through: { attributes: [] },
      }],
      order: [['codigo', 'ASC']],
      ...(transaction ? { transaction } : {}),
    });

    return roles.map((role) => role.codigo);
  }

  // RESPUESTA SIN CONTRASENAS NI HASHES

  async function toResource(
    usuario: InstanceType<ApplicationModels['Usuario']>,
    transaction?: Transaction,
  ): Promise<PublicUser> {
    return {
      id: usuario.id,
      nombre: usuario.nombre,
      apellido: usuario.apellido,
      email: usuario.email,
      telefono: usuario.telefono,
      estado: usuario.estado,
      roles: await getRoles(usuario.id, transaction),
      creado_en: usuario.creado_en,
      actualizado_en: usuario.actualizado_en,
    };
  }

  // BUSQUEDA Y FILTROS

  function usuarioWhere(query: UsuarioListQuery): WhereOptions {
    const filters: WhereOptions[] = [];

    if (query.q !== undefined) {
      const escaped = query.q.replace(/[\\%_]/g, '\\$&');

      filters.push({
        [Op.or]: [
          { nombre: { [Op.iLike]: `%${escaped}%` } },
          { apellido: { [Op.iLike]: `%${escaped}%` } },
          { email: { [Op.iLike]: `%${escaped}%` } },
        ],
      });
    }

    if (query.estado !== undefined) {
      filters.push({ estado: query.estado });
    }

    if (query.rol !== undefined) {
      filters.push(literal(`EXISTS (
        SELECT 1
        FROM usuario_roles AS ur
        INNER JOIN roles AS r ON r.id = ur.rol_id
        WHERE ur.usuario_id = "Usuario"."id"
        AND r.codigo = ${escapeValue(query.rol)}
      )`));
    }

    return filters.length > 0
      ? { [Op.and]: filters }
      : {};
  }

  // ORDENAMIENTO

  function orderBy(query: UsuarioListQuery): Order {
    const direction = query.order.toUpperCase() as 'ASC' | 'DESC';

    const order: Order = [
      [query.sortBy, direction],
    ];

    if (query.sortBy !== 'id') {
      order.push(['id', direction]);
    }

    return order;
  }

  // DETALLE DEL USUARIO

  async function get(
    id: string,
    transaction?: Transaction,
  ) {
    const usuario = await Usuario.findByPk(id, {
      attributes: { exclude: ['password_hash'] },
      ...(transaction ? { transaction } : {}),
    });

    return usuario
      ? toResource(usuario, transaction)
      : null;
  }

  // BLOQUEO PARA CAMBIOS ADMINISTRATIVOS

  async function lockAdministradores(transaction: Transaction) {
    const role = await Rol.findOne({
      where: { codigo: 'administrador' },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });

    if (!role) {
      throw new HttpError(
        503,
        'SERVICE_UNAVAILABLE',
        'La administracion de usuarios no esta disponible',
      );
    }

    return role;
  }

  // PROTECCION DEL ULTIMO ADMINISTRADOR ACTIVO

  async function validateLastAdmin(
    usuario: InstanceType<ApplicationModels['Usuario']>,
    roles: CodigoRol[],
    transaction: Transaction,
  ) {
    if (
      usuario.estado !== 'activo' ||
      !roles.includes('administrador')
    ) {
      return;
    }

    const count = await Usuario.count({
      where: {
        estado: 'activo',
        id: { [Op.ne]: usuario.id },
        [Op.and]: [
          literal(`EXISTS (
            SELECT 1
            FROM usuario_roles AS ur
            INNER JOIN roles AS r ON r.id = ur.rol_id
            WHERE ur.usuario_id = "Usuario"."id"
            AND r.codigo = 'administrador'
          )`),
        ],
      },
      transaction,
    });

    if (count === 0) {
      throw new HttpError(
        409,
        'CONFLICT',
        'No se puede quitar o desactivar al ultimo administrador activo',
      );
    }
  }

  // COMPROBACION DE TURNOS PENDIENTES

  async function validatePendingAppointments(
    usuarioId: string,
    roles: CodigoRol[],
    transaction: Transaction,
  ) {
    if (roles.includes('paciente')) {
      const paciente = await Paciente.findOne({
        where: { usuario_id: usuarioId },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (paciente) {
        const pending = await Turno.findOne({
          where: {
            paciente_id: paciente.id,
            estado: 'reservado',
            fin: { [Op.gt]: fn('NOW') },
          },
          attributes: ['id'],
          transaction,
        });

        if (pending) {
          throw new HttpError(
            409,
            'CONFLICT',
            'El paciente tiene turnos reservados pendientes',
          );
        }
      }
    }

    if (roles.includes('profesional')) {
      const profesional = await Profesional.findOne({
        where: { usuario_id: usuarioId },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });

      if (profesional) {
        const pending = await Turno.findOne({
          where: {
            profesional_id: profesional.id,
            estado: 'reservado',
            fin: { [Op.gt]: fn('NOW') },
          },
          attributes: ['id'],
          transaction,
        });

        if (pending) {
          throw new HttpError(
            409,
            'CONFLICT',
            'El profesional tiene turnos reservados pendientes',
          );
        }
      }
    }
  }

  // OBTENCION DE LOS ROLES SOLICITADOS

  async function findRoles(
    codes: CodigoRol[],
    transaction: Transaction,
  ) {
    const roles = await Rol.findAll({
      where: {
        codigo: { [Op.in]: codes },
      },
      transaction,
    });

    if (roles.length !== codes.length) {
      throw new HttpError(
        503,
        'SERVICE_UNAVAILABLE',
        'Uno o mas roles no estan disponibles',
      );
    }

    return roles;
  }

  // BAJA LOGICA

  async function deactivate(
    usuario: InstanceType<ApplicationModels['Usuario']>,
    transaction: Transaction,
  ) {
    if (usuario.estado === 'inactivo') {
      return;
    }

    const roles = await getRoles(usuario.id, transaction);

    await validateLastAdmin(usuario, roles, transaction);

    await validatePendingAppointments(
      usuario.id,
      roles,
      transaction,
    );

    await usuario.update(
      { estado: 'inactivo' },
      { transaction },
    );
  }

  return {

    // LISTADO DE USUARIOS

    async list(query: UsuarioListQuery) {
      const result = await Usuario.findAndCountAll({
        attributes: { exclude: ['password_hash'] },
        where: usuarioWhere(query),
        order: orderBy(query),
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });

      return {
        data: await Promise.all(
          result.rows.map((usuario) => toResource(usuario)),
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

    // ALTA DE USUARIOS

    async create(
      input: ReturnType<typeof parseUsuarioCreate>,
    ) {
      let passwordHash: string;

      try {
        passwordHash = await hashPassword(input.password);
      } catch (error) {
        if (error instanceof PasswordValidationError) {
          throw new HttpError(
            400,
            'VALIDATION_ERROR',
            error.message,
            [{ field: 'password', message: error.message }],
          );
        }

        throw error;
      }

      try {
        return await database.transaction(async (transaction) => {
          const roles = await findRoles(
            input.roles,
            transaction,
          );

          const usuario = await Usuario.create({
            nombre: input.nombre,
            apellido: input.apellido,
            email: input.email.trim().toLowerCase(),
            password_hash: passwordHash,
            telefono: input.telefono ?? null,
            estado: 'activo',
          }, { transaction });

          await UsuarioRol.bulkCreate(
            roles.map((role) => ({
              usuario_id: usuario.id,
              rol_id: role.id,
            })),
            { transaction },
          );

          if (input.roles.includes('paciente')) {
            await Paciente.create({
              usuario_id: usuario.id,
              fecha_nacimiento: input.fecha_nacimiento ?? null,
            }, { transaction });
          }

          return toResource(usuario, transaction);
        });
      } catch (error) {
        if (error instanceof UniqueConstraintError) {
          throw new HttpError(
            409,
            'CONFLICT',
            'Ya existe una cuenta con ese email',
          );
        }

        throw error;
      }
    },

    // MODIFICACION DE USUARIOS

    async update(
      id: string,
      input: ReturnType<typeof parseUsuarioUpdate>,
    ) {
      return database.transaction(async (transaction) => {
        await lockAdministradores(transaction);

        const usuario = await Usuario.findByPk(id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        if (!usuario) {
          return null;
        }

        const { estado, ...changes } = input;

        if (estado === 'inactivo') {
          await deactivate(usuario, transaction);
        }

        if (estado === 'activo') {
          await usuario.update(
            { estado: 'activo' },
            { transaction },
          );
        }

        await usuario.update(changes, { transaction });

        return toResource(usuario, transaction);
      });
    },

    // MODIFICACION DE ROLES

    async updateRoles(
      id: string,
      input: ReturnType<typeof parseUsuarioRoles>,
    ) {
      return database.transaction(async (transaction) => {
        await lockAdministradores(transaction);

        const usuario = await Usuario.findByPk(id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        if (!usuario) {
          return null;
        }

        const currentRoles = await getRoles(id, transaction);

        if (
          input.roles.length === 0 &&
          usuario.estado === 'activo'
        ) {
          throw new HttpError(
            409,
            'CONFLICT',
            'Un usuario activo debe conservar al menos un rol',
          );
        }

        const removedRoles = currentRoles.filter(
          (role) => !input.roles.includes(role),
        );

        if (removedRoles.includes('administrador')) {
          await validateLastAdmin(
            usuario,
            currentRoles,
            transaction,
          );
        }

        await validatePendingAppointments(
          usuario.id,
          removedRoles,
          transaction,
        );

        if (input.roles.includes('profesional')) {
          const profesional = await Profesional.findOne({
            where: { usuario_id: id },
            transaction,
            lock: transaction.LOCK.UPDATE,
          });

          if (!profesional) {
            throw new HttpError(
              409,
              'CONFLICT',
              'El rol profesional requiere un perfil profesional',
            );
          }
        }

        if (input.roles.includes('paciente')) {
          const paciente = await Paciente.findOne({
            where: { usuario_id: id },
            transaction,
          });

          if (!paciente) {
            await Paciente.create({
              usuario_id: id,
              fecha_nacimiento: null,
            }, { transaction });
          }
        }

        const roles = await findRoles(
          input.roles,
          transaction,
        );

        await UsuarioRol.destroy({
          where: { usuario_id: id },
          transaction,
        });

        if (roles.length > 0) {
          await UsuarioRol.bulkCreate(
            roles.map((role) => ({
              usuario_id: id,
              rol_id: role.id,
            })),
            { transaction },
          );
        }

        return toResource(usuario, transaction);
      });
    },

    // DESACTIVACION DE USUARIOS

    async remove(id: string): Promise<boolean> {
      return database.transaction(async (transaction) => {
        await lockAdministradores(transaction);

        const usuario = await Usuario.findByPk(id, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });

        if (!usuario) {
          return false;
        }

        await deactivate(usuario, transaction);

        return true;
      });
    },
  };
}