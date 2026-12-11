import { DataTypes, literal } from 'sequelize';
import type { QueryInterface, Transaction } from 'sequelize';

export async function createVerificacionEmail(queryInterface: QueryInterface, transaction: Transaction): Promise<void> {
  await queryInterface.sequelize.query(
    'ALTER TABLE usuarios ADD COLUMN email_verificado boolean NOT NULL DEFAULT true',
    { transaction },
  );
  await queryInterface.createTable('tokens_verificacion_email', {
    id: { type: DataTypes.UUID, allowNull: false, primaryKey: true, defaultValue: literal('gen_random_uuid()') },
    usuario_id: {
      type: DataTypes.UUID, allowNull: false,
      references: { model: 'usuarios', key: 'id' }, onDelete: 'RESTRICT', onUpdate: 'RESTRICT',
    },
    token_hash: { type: DataTypes.STRING(255), allowNull: false, unique: true },
    expira_en: { type: DataTypes.DATE, allowNull: false },
    usado_en: { type: DataTypes.DATE, allowNull: true },
    creado_en: { type: DataTypes.DATE, allowNull: false, defaultValue: literal('CURRENT_TIMESTAMP') },
    actualizado_en: { type: DataTypes.DATE, allowNull: false, defaultValue: literal('CURRENT_TIMESTAMP') },
  }, { transaction });
  await queryInterface.addIndex('tokens_verificacion_email', ['usuario_id'], {
    name: 'tokens_verificacion_email_usuario_id_idx', transaction,
  });
}
