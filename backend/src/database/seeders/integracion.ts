import { QueryTypes } from 'sequelize';
import type { Sequelize, Transaction } from 'sequelize';
import { defineModels } from '../../models/index.ts';
import { hashPassword } from '../../services/password.service.ts';

const seedName = 'integracion_v1';

export async function seedIntegracion(database: Sequelize, transaction: Transaction, password: string): Promise<boolean> {
  await database.query('SELECT pg_advisory_xact_lock(1346851657, 5)', { transaction });
  await database.query(
    'CREATE TABLE IF NOT EXISTS schema_seeds (nombre varchar(255) PRIMARY KEY, ejecutada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP)',
    { transaction },
  );
  const applied = await database.query<{ nombre: string }>(
    'SELECT nombre FROM schema_seeds WHERE nombre = :nombre',
    { replacements: { nombre: seedName }, type: QueryTypes.SELECT, transaction },
  );
  if (applied.length > 0) return false;

  const {
    Usuario, Rol, UsuarioRol, Paciente, Zona, Especialidad, Profesional, ProfesionalEspecialidad,
    TrabajoProfesional, HorarioAtencion, Turno, FichaClinica, NotaClinica,
  } = defineModels(database);
  const roles = await Rol.findAll({ where: { codigo: ['paciente', 'profesional', 'administrador'] }, transaction });
  const roleIds = new Map(roles.map((role) => [role.codigo, role.id]));
  const patientRole = roleIds.get('paciente');
  const professionalRole = roleIds.get('profesional');
  const adminRole = roleIds.get('administrador');
  if (!patientRole || !professionalRole || !adminRole) {
    throw new Error('Faltan los roles del sistema; aplicá las migraciones antes de cargar datos de integración');
  }

  const users = [];
  for (const [nombre, email, rol] of [
    ['Paciente', 'integracion.paciente@ejemplo.invalid', patientRole],
    ['Administracion', 'integracion.admin@ejemplo.invalid', adminRole],
    ['Profesional Uno', 'integracion.profesional1@ejemplo.invalid', professionalRole],
    ['Profesional Dos', 'integracion.profesional2@ejemplo.invalid', professionalRole],
  ] as const) {
    const user = await Usuario.create({
      nombre, apellido: 'Integracion', email, password_hash: await hashPassword(password),
    }, { transaction });
    await UsuarioRol.create({ usuario_id: user.id, rol_id: rol }, { transaction });
    users.push(user);
  }
  const [patientUser, , firstProfessional, secondProfessional] = users;
  if (!patientUser || !firstProfessional || !secondProfessional) throw new Error('Faltan usuarios de integración');

  const patient = await Paciente.create({ usuario_id: patientUser.id, fecha_nacimiento: '1990-01-01' }, { transaction });
  const zone = await Zona.create({ nombre: 'Zona integracion', provincia: 'Provincia ficticia' }, { transaction });
  const specialty = await Especialidad.create({ nombre: 'Especialidad integracion' }, { transaction });
  for (const [index, user] of [firstProfessional, secondProfessional].entries()) {
    const professional = await Profesional.create({
      usuario_id: user.id, zona_id: zone.id, matricula: `INTEGRACION-000${index + 1}`,
      direccion_atencion: 'Direccion ficticia', duracion_consulta_min: 30, visible: true,
    }, { transaction });
    await ProfesionalEspecialidad.create({ profesional_id: professional.id, especialidad_id: specialty.id }, { transaction });
    await TrabajoProfesional.create({
      profesional_id: professional.id, titulo: 'Trabajo de integracion',
      descripcion: 'Contenido ficticio.', visible: true,
    }, { transaction });
    for (let day = 1; day <= 5; day++) {
      await HorarioAtencion.create({
        profesional_id: professional.id, dia_semana: day, hora_inicio: '09:00', hora_fin: '12:00',
        vigente_desde: '2025-01-01',
      }, { transaction });
    }
    const titulares = { paciente_id: patient.id, profesional_id: professional.id };
    const appointment = await Turno.create({
      ...titulares, inicio: new Date('2025-11-03T12:00:00Z'),
      fin: new Date('2025-11-03T12:30:00Z'), estado: 'atendido',
    }, { transaction });
    const record = await FichaClinica.create(titulares, { transaction });
    await NotaClinica.create({
      ...titulares, ficha_id: record.id, turno_id: appointment.id,
      contenido: 'Nota ficticia de integracion.',
    }, { transaction });
  }
  await database.query('INSERT INTO schema_seeds (nombre) VALUES (:nombre)', {
    replacements: { nombre: seedName }, transaction,
  });
  return true;
}
