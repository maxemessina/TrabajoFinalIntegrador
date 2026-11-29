import type { ApplicationModels } from './auth.service.ts';

import type {
  parseTrabajoCreate,
  parseTrabajoUpdate,
} from '../schemas/profesional.schema.ts';

export function createTrabajoProfesionalService(models: ApplicationModels) {
  const { Profesional, TrabajoProfesional } = models;

  return {
    async get(profesionalId: string, trabajoId: string) {
      return TrabajoProfesional.findOne({
        where: {
          id: trabajoId,
          profesional_id: profesionalId,
        },
      });
    },

    async create(
      profesionalId: string,
      input: ReturnType<typeof parseTrabajoCreate>,
    ) {
      const profesional = await Profesional.findByPk(profesionalId);

      if (!profesional) {
        return null;
      }

      return TrabajoProfesional.create({
        profesional_id: profesionalId,
        ...input,
      });
    },

    async update(
      profesionalId: string,
      trabajoId: string,
      input: ReturnType<typeof parseTrabajoUpdate>,
    ) {
      const trabajo = await TrabajoProfesional.findOne({
        where: {
          id: trabajoId,
          profesional_id: profesionalId,
        },
      });

      if (!trabajo) {
        return null;
      }

      return trabajo.update(input);
    },

    async remove(
      profesionalId: string,
      trabajoId: string,
    ): Promise<boolean> {
      const trabajo = await TrabajoProfesional.findOne({
        where: {
          id: trabajoId,
          profesional_id: profesionalId,
        },
      });

      if (!trabajo) {
        return false;
      }

      await trabajo.update({ visible: false });

      return true;
    },
  };
}