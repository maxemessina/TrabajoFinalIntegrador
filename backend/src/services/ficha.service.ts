import { Op, UniqueConstraintError } from 'sequelize';
import type { AuthIdentity } from '../middleware/auth.ts';
import type { FichaListQuery, NotaListQuery } from '../schemas/ficha.schema.ts';
import { HttpError } from '../http-error.ts';
import type { ApplicationModels } from './auth.service.ts';

export function createFichaService(models: ApplicationModels) {
  const { FichaClinica, NotaClinica, Paciente, Profesional, Turno } = models;
  const database = FichaClinica.sequelize;
  if (!database) throw new Error('No hay conexión de base de datos');

  async function professionalId(identity: AuthIdentity): Promise<string> {
    const professional = await Profesional.findOne({
      where: { usuario_id: identity.userId },
      attributes: ['id'],
    });
    if (!professional) throw new HttpError(403, 'FORBIDDEN', 'No tiene un perfil profesional');
    return professional.id;
  }

  async function ownedFicha(id: string, profesionalId: string) {
    const ficha = await FichaClinica.findOne({
      where: { id, profesional_id: profesionalId },
    });
    if (!ficha) throw new HttpError(404, 'NOT_FOUND', 'Ficha clínica no encontrada');
    return ficha;
  }

  function serializeNote(note: InstanceType<typeof NotaClinica>) {
    return {
      id: note.id,
      ficha_id: note.ficha_id,
      turno_id: note.turno_id,
      contenido: note.contenido,
      creado_en: note.creado_en,
      actualizado_en: note.actualizado_en,
    };
  }

  return {
    async list(query: FichaListQuery, identity: AuthIdentity) {
      const profesionalId = await professionalId(identity);
      const result = await FichaClinica.findAndCountAll({
        where: {
          profesional_id: profesionalId,
          ...(query.paciente_id ? { paciente_id: query.paciente_id } : {}),
        },
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
        order: [[query.sortBy, query.order.toUpperCase()], ['id', query.order.toUpperCase()]],
      });
      return {
        data: result.rows,
        meta: {
          page: query.page,
          limit: query.limit,
          total: result.count,
          totalPages: result.count === 0 ? 0 : Math.ceil(result.count / query.limit),
        },
      };
    },

    async create(pacienteId: string, identity: AuthIdentity) {
      const profesionalId = await professionalId(identity);
      const patient = await Paciente.findByPk(pacienteId);
      if (!patient) throw new HttpError(404, 'NOT_FOUND', 'Paciente no encontrado');

      const attended = await Turno.findOne({
        where: { paciente_id: pacienteId, profesional_id: profesionalId, estado: 'atendido' },
        attributes: ['id'],
      });
      if (!attended) {
        throw new HttpError(409, 'CONFLICT', 'Debe existir un turno atendido entre el paciente y el profesional');
      }

      try {
        const ficha = await FichaClinica.create({
          paciente_id: pacienteId,
          profesional_id: profesionalId,
        });
        return ficha;
      } catch (error: unknown) {
        if (error instanceof UniqueConstraintError) {
          throw new HttpError(409, 'CONFLICT', 'Ya existe una ficha para este paciente');
        }
        throw error;
      }
    },

    async get(id: string, identity: AuthIdentity) {
      const profesionalId = await professionalId(identity);
      return ownedFicha(id, profesionalId);
    },

    async listNotes(id: string, query: NotaListQuery, identity: AuthIdentity) {
      const profesionalId = await professionalId(identity);
      await ownedFicha(id, profesionalId);
      const where: Record<string, unknown> = { ficha_id: id, profesional_id: profesionalId };
      if (query.desde || query.hasta) {
        where.creado_en = {
          ...(query.desde ? { [Op.gte]: query.desde } : {}),
          ...(query.hasta ? { [Op.lt]: query.hasta } : {}),
        };
      }
      const result = await NotaClinica.findAndCountAll({
        where,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
        order: [[query.sortBy, query.order.toUpperCase()], ['id', query.order.toUpperCase()]],
      });
      return {
        data: result.rows.map(serializeNote),
        meta: {
          page: query.page,
          limit: query.limit,
          total: result.count,
          totalPages: result.count === 0 ? 0 : Math.ceil(result.count / query.limit),
        },
      };
    },

    async createNote(
      id: string,
      input: { contenido: string; turno_id?: string },
      identity: AuthIdentity,
    ) {
      const profesionalId = await professionalId(identity);
      const ficha = await ownedFicha(id, profesionalId);

      if (input.turno_id) {
        const turno = await Turno.findOne({
          where: {
            id: input.turno_id,
            paciente_id: ficha.paciente_id,
            profesional_id: profesionalId,
            estado: 'atendido',
          },
        });
        if (!turno) {
          throw new HttpError(400, 'VALIDATION_ERROR', 'El turno debe estar atendido y pertenecer al paciente y profesional de la ficha', [
            { field: 'turno_id', message: 'Turno no válido para esta ficha' },
          ]);
        }
      }

      const note = await NotaClinica.create({
        ficha_id: ficha.id,
        paciente_id: ficha.paciente_id,
        profesional_id: profesionalId,
        turno_id: input.turno_id ?? null,
        contenido: input.contenido,
      });
      return serializeNote(note);
    },

    async getNote(id: string, notaId: string, identity: AuthIdentity) {
      const profesionalId = await professionalId(identity);
      await ownedFicha(id, profesionalId);
      const nota = await NotaClinica.findOne({
        where: { id: notaId, ficha_id: id, profesional_id: profesionalId },
      });
      if (!nota) throw new HttpError(404, 'NOT_FOUND', 'Nota clínica no encontrada');
      return serializeNote(nota);
    },
  };
}