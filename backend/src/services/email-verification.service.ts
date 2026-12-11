import { createHash, randomBytes } from 'node:crypto';
import type { Sequelize, Transaction } from 'sequelize';
import { HttpError } from '../http-error.ts';
import { defineModels } from '../models/index.ts';
import type { ApplicationModels } from './auth.service.ts';

const lifetimeMilliseconds = 30 * 60 * 1000;

function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function invalid(): never {
  throw new HttpError(400, 'VALIDATION_ERROR', 'El código de verificación no es válido o expiró');
}

export function createEmailVerificationService(
  database: Sequelize,
  models: ApplicationModels = defineModels(database),
) {
  const { Usuario, TokenVerificacionEmail } = models;

  async function issueLocked(user: InstanceType<typeof Usuario>, transaction: Transaction) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + lifetimeMilliseconds);
    await TokenVerificacionEmail.update({ usado_en: new Date() }, {
      where: { usuario_id: user.id, usado_en: null }, transaction,
    });
    await TokenVerificacionEmail.create({
      usuario_id: user.id, token_hash: hashToken(token), expira_en: expiresAt, usado_en: null,
    }, { transaction });
    return { recipient: user.email, token, expiresAt };
  }

  async function issueForId(userId: string, transaction: Transaction) {
    const user = await Usuario.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!user || user.estado !== 'activo' || user.email_verificado) {
      throw new HttpError(409, 'CONFLICT', 'La cuenta no admite un código de verificación');
    }
    return issueLocked(user, transaction);
  }

  return {
    issue(userId: string, transaction?: Transaction) {
      return transaction
        ? issueForId(userId, transaction)
        : database.transaction((current) => issueForId(userId, current));
    },
    issueForEmail(email: string) {
      return database.transaction(async (transaction) => {
        const user = await Usuario.findOne({
          where: { email: email.trim().toLowerCase(), estado: 'activo', email_verificado: false },
          transaction, lock: transaction.LOCK.UPDATE,
        });
        return user ? issueLocked(user, transaction) : null;
      });
    },
    async verify(token: string): Promise<void> {
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return invalid();
      const tokenHash = hashToken(token);
      await database.transaction(async (transaction) => {
        const candidate = await TokenVerificacionEmail.findOne({ where: { token_hash: tokenHash }, transaction });
        if (!candidate) return invalid();
        // Emisión y consumo bloquean primero al usuario para evitar interbloqueos.
        const user = await Usuario.findByPk(candidate.usuario_id, { transaction, lock: transaction.LOCK.UPDATE });
        const record = await TokenVerificacionEmail.findOne({
          where: { token_hash: tokenHash }, transaction, lock: transaction.LOCK.UPDATE,
        });
        if (!user || user.estado !== 'activo' || user.email_verificado || !record ||
            record.usado_en || record.expira_en.getTime() <= Date.now()) return invalid();
        await user.update({ email_verificado: true }, { transaction });
        await TokenVerificacionEmail.update({ usado_en: new Date() }, {
          where: { usuario_id: user.id, usado_en: null }, transaction,
        });
      });
    },
  };
}
