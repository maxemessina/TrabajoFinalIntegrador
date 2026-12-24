import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { Sequelize } from 'sequelize';
import { createApp } from '../../src/app.ts';
import { createAccessTokenService } from '../../src/services/access-token.service.ts';
import { readDatabaseUrl } from '../../src/database/connection.ts';
import { runMigrations } from '../../src/database/migrator.ts';
import { defineModels } from '../../src/models/index.ts';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL debe apuntar a una base exclusiva para pruebas');
}

const databaseUrl = readDatabaseUrl({
  DATABASE_URL: process.env.TEST_DATABASE_URL,
});

const schema = `catalogos_test_${randomUUID().replaceAll('-', '')}`;

const databaseOptions = {
  logging: false,
  dialectOptions: {
    options: `-c search_path=${schema},public`,
  },
};

const adminDatabase = new Sequelize(databaseUrl, { logging: false });
const database = new Sequelize(databaseUrl, databaseOptions);
const authDatabase = new Sequelize(databaseUrl, databaseOptions);

const models = defineModels(database);
const { Usuario, Rol, UsuarioRol } = models;

const jwtSecret = randomUUID() + randomUUID();
const accessTokens = createAccessTokenService(jwtSecret);

let server: Server;
let baseUrl: string;
let schemaCreated = false;
let adminToken: string;
let patientToken: string;

before(async () => {
  await runMigrations(adminDatabase);

  await adminDatabase.query(`CREATE SCHEMA "${schema}"`);
  schemaCreated = true;

  await adminDatabase.query(
    `CREATE TABLE "${schema}".schema_migrations (
      nombre varchar(255) PRIMARY KEY,
      ejecutada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
  );

  await runMigrations(database);

  async function createUser(
    roleCode: 'administrador' | 'paciente',
  ) {
    const user = await Usuario.create({
      nombre: 'Usuario',
      apellido: 'Prueba',
      email: `${randomUUID()}@example.invalid`,
      password_hash: 'hash-ficticio',
      estado: 'activo',
    });

    const role = await Rol.findOne({
      where: { codigo: roleCode },
    });

    assert.ok(role);

    await UsuarioRol.create({
      usuario_id: user.id,
      rol_id: role.id,
    });

    return user;
  }

  const admin = await createUser('administrador');
  const patient = await createUser('paciente');

  adminToken = await accessTokens.issue(admin.id);
  patientToken = await accessTokens.issue(patient.id);

  const app = createApp(
    { corsOrigin: 'http://localhost:5173' },
    { database: authDatabase, jwtSecret },
  );

  server = await new Promise<Server>((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.on('error', reject);
  });

  const address = server.address();

  if (!address || typeof address === 'string') {
    throw new Error('No se pudo obtener el puerto de prueba');
  }

  baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
});

after(async () => {
  try {
    if (server) {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => error ? reject(error) : resolve()),
      );
    }

    await Promise.all([
      database.close(),
      authDatabase.close(),
    ]);

    if (schemaCreated) {
      await adminDatabase.query(`DROP SCHEMA "${schema}" CASCADE`);
    }
  } finally {
    await adminDatabase.close();
  }
});

async function request(
  path: string,
  method = 'GET',
  token?: string,
  body?: unknown,
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined
        ? { 'Content-Type': 'application/json' }
        : {}),
    },
    ...(body !== undefined
      ? { body: JSON.stringify(body) }
      : {}),
  });
}

// PERMISOS

test('las rutas administrativas requieren autenticacion', async () => {
  for (const entidad of ['zonas', 'especialidades']) {
    const response = await request(`/admin/${entidad}`);

    assert.equal(response.status, 401);
  }
});

test('un paciente no puede administrar catalogos', async () => {
  for (const entidad of ['zonas', 'especialidades']) {
    const response = await request(
      `/admin/${entidad}`,
      'GET',
      patientToken,
    );

    assert.equal(response.status, 403);
  }
});

// ZONAS

test('el administrador puede crear consultar editar y desactivar una zona', async () => {
  const created = await request(
    '/admin/zonas',
    'POST',
    adminToken,
    {
      nombre: 'Bahia Blanca',
      provincia: 'Buenos Aires',
    },
  );

  assert.equal(created.status, 201);

  const { data: zona } = await created.json();
  assert.equal(zona.activa, true);
  assert.ok(zona.id);

  assert.equal(
    created.headers.get('location'),
    `/api/v1/admin/zonas/${zona.id}`,
  );

  const detail = await request(`/zonas/${zona.id}`);
  assert.equal(detail.status, 200);

  const updated = await request(
    `/admin/zonas/${zona.id}`,
    'PATCH',
    adminToken,
    { nombre: 'Bahia Blanca Centro' },
  );

  assert.equal(updated.status, 200);

  const { data: edited } = await updated.json();
  assert.equal(edited.nombre, 'Bahia Blanca Centro');
  assert.equal(typeof edited.actualizado_en, 'string');
  assert.ok(Number.isFinite(Date.parse(edited.actualizado_en)));

  const removed = await request(
    `/admin/zonas/${zona.id}`,
    'DELETE',
    adminToken,
  );

  assert.equal(removed.status, 204);

  const publicDetail = await request(`/zonas/${zona.id}`);
  assert.equal(publicDetail.status, 404);

  const adminDetail = await request(
    `/admin/zonas/${zona.id}`,
    'GET',
    adminToken,
  );

  assert.equal(adminDetail.status, 200);

  const { data: inactive } = await adminDetail.json();
  assert.equal(inactive.activa, false);

  const repeated = await request(
    `/admin/zonas/${zona.id}`,
    'DELETE',
    adminToken,
  );

  assert.equal(repeated.status, 204);
});

// ESPECIALIDADES

test('el administrador puede crear consultar editar y desactivar una especialidad', async () => {
  const created = await request(
    '/admin/especialidades',
    'POST',
    adminToken,
    { nombre: 'Cardiologia' },
  );

  assert.equal(created.status, 201);

  const { data: especialidad } = await created.json();
  assert.equal(especialidad.activa, true);

  const detail = await request(
    `/especialidades/${especialidad.id}`,
  );

  assert.equal(detail.status, 200);

  const updated = await request(
    `/admin/especialidades/${especialidad.id}`,
    'PATCH',
    adminToken,
    { nombre: 'Cardiologia Clinica' },
  );

  assert.equal(updated.status, 200);

  const { data: edited } = await updated.json();
  assert.equal(edited.nombre, 'Cardiologia Clinica');
  assert.equal(typeof edited.actualizado_en, 'string');
  assert.ok(Number.isFinite(Date.parse(edited.actualizado_en)));

  const removed = await request(
    `/admin/especialidades/${especialidad.id}`,
    'DELETE',
    adminToken,
  );

  assert.equal(removed.status, 204);

  const publicDetail = await request(
    `/especialidades/${especialidad.id}`,
  );

  assert.equal(publicDetail.status, 404);

  const adminDetail = await request(
    `/admin/especialidades/${especialidad.id}`,
    'GET',
    adminToken,
  );

  assert.equal(adminDetail.status, 200);

  const { data: inactive } = await adminDetail.json();
  assert.equal(inactive.activa, false);
});

// VALIDACIONES

test('rechaza datos invalidos al crear catalogos', async () => {
  const zona = await request(
    '/admin/zonas',
    'POST',
    adminToken,
    { nombre: '' },
  );

  assert.equal(zona.status, 400);

  const especialidad = await request(
    '/admin/especialidades',
    'POST',
    adminToken,
    { nombre: 123 },
  );

  assert.equal(especialidad.status, 400);
});

test('devuelve 404 cuando el catalogo no existe', async () => {
  const id = randomUUID();

  for (const entidad of ['zonas', 'especialidades']) {
    const response = await request(`/${entidad}/${id}`);

    assert.equal(response.status, 404);
  }
});

test('rechaza catalogos duplicados sin distinguir mayusculas', async () => {
  const zona = {
    nombre: 'Rosario',
    provincia: 'Santa Fe',
  };

  const first = await request(
    '/admin/zonas',
    'POST',
    adminToken,
    zona,
  );

  assert.equal(first.status, 201);

  const duplicate = await request(
    '/admin/zonas',
    'POST',
    adminToken,
    { nombre: 'ROSARIO', provincia: 'Santa Fe' },
  );

  assert.equal(duplicate.status, 409);

  const especialidad = await request(
    '/admin/especialidades',
    'POST',
    adminToken,
    { nombre: 'Dermatologia' },
  );

  assert.equal(especialidad.status, 201);

  const repeated = await request(
    '/admin/especialidades',
    'POST',
    adminToken,
    { nombre: 'DERMATOLOGIA' },
  );

  assert.equal(repeated.status, 409);
});

// LISTADOS Y FILTROS

test('el listado combina busqueda filtros orden y paginacion', async () => {
  for (const nombre of ['Prueba Norte', 'Prueba Sur', 'Prueba Centro']) {
    const response = await request(
      '/admin/zonas',
      'POST',
      adminToken,
      { nombre, provincia: 'Buenos Aires' },
    );

    assert.equal(response.status, 201);
  }

  const response = await request(
    '/zonas?q=prueba&provincia=Buenos%20Aires&page=1&limit=2&sortBy=nombre&order=asc',
  );

  assert.equal(response.status, 200);

  const result = await response.json();

  assert.equal(result.data.length, 2);
  assert.equal(result.meta.total, 3);
  assert.equal(result.meta.totalPages, 2);
  assert.equal(result.data[0].nombre, 'Prueba Centro');
  assert.equal(result.data[1].nombre, 'Prueba Norte');
});

test('el listado publico oculta catalogos inactivos', async () => {
  const created = await request(
    '/admin/especialidades',
    'POST',
    adminToken,
    { nombre: 'Neurologia', activa: false },
  );

  assert.equal(created.status, 201);

  const publicList = await request(
    '/especialidades?q=Neurologia',
  );

  const publicResult = await publicList.json();

  assert.equal(publicList.status, 200);
  assert.equal(publicResult.meta.total, 0);

  const adminList = await request(
    '/admin/especialidades?q=Neurologia&activa=false',
    'GET',
    adminToken,
  );

  const adminResult = await adminList.json();

  assert.equal(adminList.status, 200);
  assert.equal(adminResult.meta.total, 1);
  assert.equal(adminResult.data[0].activa, false);
});