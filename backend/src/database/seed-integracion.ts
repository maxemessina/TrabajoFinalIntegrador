import { loadEnv } from '../config.ts';
import { PasswordValidationError } from '../services/password.service.ts';
import { createDatabase, readDatabaseUrl } from './connection.ts';
import { seedIntegracion } from './seeders/integracion.ts';

loadEnv();
if (process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test') {
  throw new Error('El seed de integración requiere NODE_ENV=development o NODE_ENV=test; no usar en producción');
}
const password = process.env.INTEGRATION_DEMO_PASSWORD;
if (!password) {
  throw new Error('INTEGRATION_DEMO_PASSWORD es obligatoria para cargar las cuentas de integración');
}
const database = createDatabase(readDatabaseUrl());

try {
  const inserted = await database.transaction((transaction) => seedIntegracion(database, transaction, password));
  console.log(inserted ? 'Datos de integración cargados' : 'Los datos de integración ya fueron cargados; no se modificaron');
} catch (error: unknown) {
  if (error instanceof PasswordValidationError) {
    console.error(error.message);
  } else {
    const name = error instanceof Error && /^Sequelize[A-Za-z]+Error$/.test(error.name)
      ? error.name
      : 'Error de carga';
    console.error(`No se pudieron cargar los datos de integración (${name}). Revisá las migraciones y posibles conflictos.`);
  }
  process.exitCode = 1;
} finally {
  await database.close();
}
