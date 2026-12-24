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
  throw new Error(
    'TEST_DATABASE_URL debe apuntar a una base exclusiva para pruebas',
  );
}

const databaseUrl = readDatabaseUrl({
  DATABASE_URL: process.env.TEST_DATABASE_URL,
});

const schema = `profesionales_test_${randomUUID().replaceAll('-', '')}`;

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

const {
  Usuario,
  Rol,
  UsuarioRol,
  Zona,
  Especialidad,
  Profesional,
  ProfesionalEspecialidad,
  TrabajoProfesional,
} = models;

const jwtSecret = randomUUID() + randomUUID();
const accessTokens = createAccessTokenService(jwtSecret);

let server: Server;
let baseUrl: string;
let schemaCreated = false;

let adminToken: string;
let patientToken: string;
let zonaId: string;
let especialidadId: string;
let segundaEspecialidadId: string;

async function createUser(
  apellido = 'Prueba',
  active = true,
  roles: Array<'administrador' | 'paciente' | 'profesional'> = [],
) {
  const user = await Usuario.create({
    nombre: 'Usuario',
    apellido,
    email: `${randomUUID()}@example.invalid`,
    password_hash: 'hash-ficticio',
    estado: active ? 'activo' : 'inactivo',
  });

  for (const codigo of roles) {
    const role = await Rol.findOne({
      where: { codigo },
    });

    assert.ok(role);

    await UsuarioRol.create({
      usuario_id: user.id,
      rol_id: role.id,
    });
  }

  return user;
}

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

  const admin = await createUser(
    'Administrador',
    true,
    ['administrador'],
  );

  const patient = await createUser(
    'Paciente',
    true,
    ['paciente'],
  );

  adminToken = await accessTokens.issue(admin.id);
  patientToken = await accessTokens.issue(patient.id);

  const zona = await Zona.create({
    nombre: 'Bahia Blanca',
    provincia: 'Buenos Aires',
    activa: true,
  });

  const especialidad = await Especialidad.create({
    nombre: 'Cardiologia',
    activa: true,
  });

  const segundaEspecialidad = await Especialidad.create({
    nombre: 'Clinica Medica',
    activa: true,
  });

  zonaId = zona.id;
  especialidadId = especialidad.id;
  segundaEspecialidadId = segundaEspecialidad.id;

  const app = createApp(
    { corsOrigin: 'http://localhost:5173' },
    { database: authDatabase, jwtSecret },
  );

  server = await new Promise<Server>((resolve, reject) => {
    const listener = app.listen(
      0,
      '127.0.0.1',
      () => resolve(listener),
    );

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
        server.close((error) =>
          error ? reject(error) : resolve(),
        ),
      );
    }

    await Promise.all([
      database.close(),
      authDatabase.close(),
    ]);

    if (schemaCreated) {
      await adminDatabase.query(
        `DROP SCHEMA "${schema}" CASCADE`,
      );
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
      ...(token
        ? { Authorization: `Bearer ${token}` }
        : {}),
      ...(body !== undefined
        ? { 'Content-Type': 'application/json' }
        : {}),
    },
    ...(body !== undefined
      ? { body: JSON.stringify(body) }
      : {}),
  });
}

function profesionalBody(usuarioId: string) {
  return {
    usuario_id: usuarioId,
    zona_id: zonaId,
    matricula: `MP-${randomUUID()}`,
    direccion_atencion: 'Direccion ficticia',
    duracion_consulta_min: 30,
    especialidad_ids: [especialidadId],
    visible: true,
  };
}

async function createProfessional(
  apellido = 'Profesional',
) {
  const user = await createUser(apellido);

  const response = await request(
    '/admin/profesionales',
    'POST',
    adminToken,
    profesionalBody(user.id),
  );

  assert.equal(response.status, 201);

  const { data } = await response.json();

  return { user, profesional: data };
}

// AUTENTICACION Y PERMISOS

test('las rutas administrativas requieren autenticacion', async () => {
  const response = await request('/admin/profesionales');

  assert.equal(response.status, 401);
});

test('un paciente no puede administrar profesionales', async () => {
  const user = await createUser();

  const list = await request(
    '/admin/profesionales',
    'GET',
    patientToken,
  );

  assert.equal(list.status, 403);

  const created = await request(
    '/admin/profesionales',
    'POST',
    patientToken,
    profesionalBody(user.id),
  );

  assert.equal(created.status, 403);
});

test('GET /profesionales/me devuelve el perfil del profesional autenticado y respeta los roles', async () => {
  // Sin autenticación
  const unauthorized = await request('/profesionales/me');
  assert.equal(unauthorized.status, 401);

  // Un paciente no puede acceder
  const forbiddenPatient = await request(
    '/profesionales/me',
    'GET',
    patientToken,
  );
  assert.equal(forbiddenPatient.status, 403);

  // Un administrador tampoco puede acceder
  const forbiddenAdmin = await request(
    '/profesionales/me',
    'GET',
    adminToken,
  );
  assert.equal(forbiddenAdmin.status, 403);

  // Creamos un profesional y generamos su token
  const { user, profesional } = await createProfessional('Me');
  const professionalToken = await accessTokens.issue(user.id);

  const response = await request(
    '/profesionales/me',
    'GET',
    professionalToken,
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.id, profesional.id);
  assert.equal(data.nombre, 'Usuario');
  assert.equal(data.apellido, 'Me');
  assert.equal('usuario_id' in data, false);
});

// ALTA Y ASIGNACION DE ROL

test('el administrador crea un profesional y asigna su rol', async () => {
  const user = await createUser('Alta');

  const response = await request(
    '/admin/profesionales',
    'POST',
    adminToken,
    profesionalBody(user.id),
  );

  assert.equal(response.status, 201);

  const { data } = await response.json();

  assert.equal(data.usuario_id, user.id);
  assert.equal(data.visible, true);

  assert.equal(
    response.headers.get('location'),
    `/api/v1/admin/profesionales/${data.id}`,
  );

  const role = await Rol.findOne({
    where: { codigo: 'profesional' },
  });

  assert.ok(role);

  const assignment = await UsuarioRol.findOne({
    where: {
      usuario_id: user.id,
      rol_id: role.id,
    },
  });

  assert.ok(assignment);

  const relation = await ProfesionalEspecialidad.findOne({
    where: {
      profesional_id: data.id,
      especialidad_id: especialidadId,
    },
  });

  assert.ok(relation);
});

// DUPLICADOS

test('rechaza perfiles y matriculas duplicadas', async () => {
  const firstUser = await createUser();
  const secondUser = await createUser();

  const body = profesionalBody(firstUser.id);

  const first = await request(
    '/admin/profesionales',
    'POST',
    adminToken,
    body,
  );

  assert.equal(first.status, 201);

  const repeatedUser = await request(
    '/admin/profesionales',
    'POST',
    adminToken,
    profesionalBody(firstUser.id),
  );

  assert.equal(repeatedUser.status, 409);

  const repeatedMatricula = await request(
    '/admin/profesionales',
    'POST',
    adminToken,
    {
      ...body,
      usuario_id: secondUser.id,
    },
  );

  assert.equal(repeatedMatricula.status, 409);

  const profile = await Profesional.findOne({
    where: { usuario_id: secondUser.id },
  });

  assert.equal(profile, null);

  const role = await Rol.findOne({
    where: { codigo: 'profesional' },
  });

  assert.ok(role);

  const assignment = await UsuarioRol.findOne({
    where: {
      usuario_id: secondUser.id,
      rol_id: role.id,
    },
  });

  assert.equal(assignment, null);
});

// USUARIOS INACTIVOS

test('rechaza el alta de un profesional con usuario inactivo', async () => {
  const user = await createUser('Inactivo', false);

  const response = await request(
    '/admin/profesionales',
    'POST',
    adminToken,
    profesionalBody(user.id),
  );

  assert.equal(response.status, 409);
});

// REFERENCIAS INEXISTENTES

test('rechaza zonas y especialidades inexistentes', async () => {
  const user = await createUser();

  const invalidZone = await request(
    '/admin/profesionales',
    'POST',
    adminToken,
    {
      ...profesionalBody(user.id),
      zona_id: randomUUID(),
    },
  );

  assert.equal(invalidZone.status, 404);

  const invalidSpecialty = await request(
    '/admin/profesionales',
    'POST',
    adminToken,
    {
      ...profesionalBody(user.id),
      especialidad_ids: [randomUUID()],
    },
  );

  assert.equal(invalidSpecialty.status, 404);
});

test('rechaza datos invalidos de profesionales', async () => {
  const user = await createUser();

  const response = await request(
    '/admin/profesionales',
    'POST',
    adminToken,
    {
      ...profesionalBody(user.id),
      duracion_consulta_min: 0,
    },
  );

  assert.equal(response.status, 400);
});

// MODIFICACION

test('permite modificar un perfil y reemplazar sus especialidades', async () => {
  const { profesional } = await createProfessional();

  const response = await request(
    `/admin/profesionales/${profesional.id}`,
    'PATCH',
    adminToken,
    {
      descripcion: 'Perfil actualizado',
      duracion_consulta_min: 45,
      especialidad_ids: [segundaEspecialidadId],
    },
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.descripcion, 'Perfil actualizado');
  assert.equal(data.duracion_consulta_min, 45);

  assert.deepEqual(
    data.especialidad_ids,
    [segundaEspecialidadId],
  );

  const relations = await ProfesionalEspecialidad.findAll({
    where: { profesional_id: profesional.id },
  });

  assert.equal(relations.length, 1);
  assert.equal(
    relations[0]?.especialidad_id,
    segundaEspecialidadId,
  );
});

// BAJA LOGICA

test('la baja oculta el perfil sin eliminar usuario ni rol', async () => {
  const { user, profesional } = await createProfessional();

  const removed = await request(
    `/admin/profesionales/${profesional.id}`,
    'DELETE',
    adminToken,
  );

  assert.equal(removed.status, 204);

  const publicDetail = await request(
    `/profesionales/${profesional.id}`,
  );

  assert.equal(publicDetail.status, 404);

  const adminDetail = await request(
    `/admin/profesionales/${profesional.id}`,
    'GET',
    adminToken,
  );

  assert.equal(adminDetail.status, 200);

  const { data } = await adminDetail.json();

  assert.equal(data.visible, false);

  const storedUser = await Usuario.findByPk(user.id);

  assert.equal(storedUser?.estado, 'activo');

  const role = await Rol.findOne({
    where: { codigo: 'profesional' },
  });

  assert.ok(role);

  const assignment = await UsuarioRol.findOne({
    where: {
      usuario_id: user.id,
      rol_id: role.id,
    },
  });

  assert.ok(assignment);

  const repeated = await request(
    `/admin/profesionales/${profesional.id}`,
    'DELETE',
    adminToken,
  );

  assert.equal(repeated.status, 204);
});

// PRIVACIDAD

test('el detalle publico no expone datos privados', async () => {
  const { profesional } = await createProfessional();

  const response = await request(
    `/profesionales/${profesional.id}`,
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.id, profesional.id);

  for (const field of [
    'usuario_id',
    'email',
    'telefono',
    'password_hash',
  ]) {
    assert.equal(field in data, false);
  }
});

// VISIBILIDAD

test('impide publicar perfiles sin especialidades activas', async () => {
  const user = await createUser();

  const response = await request(
    '/admin/profesionales',
    'POST',
    adminToken,
    {
      ...profesionalBody(user.id),
      especialidad_ids: [],
      visible: true,
    },
  );

  assert.equal(response.status, 409);
});

test('el directorio oculta perfiles con usuario inactivo', async () => {
  const { user, profesional } = await createProfessional();

  await user.update({ estado: 'inactivo' });

  const response = await request(
    `/profesionales/${profesional.id}`,
  );

  assert.equal(response.status, 404);
});

test('el directorio oculta perfiles con zona inactiva', async () => {
  const user = await createUser();

  const zona = await Zona.create({
    nombre: `Zona ${randomUUID()}`,
    provincia: 'Buenos Aires',
    activa: true,
  });

  const created = await request(
    '/admin/profesionales',
    'POST',
    adminToken,
    {
      ...profesionalBody(user.id),
      zona_id: zona.id,
    },
  );

  assert.equal(created.status, 201);

  const { data } = await created.json();

  await zona.update({ activa: false });

  const response = await request(
    `/profesionales/${data.id}`,
  );

  assert.equal(response.status, 404);
});

test('el directorio oculta perfiles sin especialidades activas', async () => {
  const user = await createUser();

  const specialty = await Especialidad.create({
    nombre: `Especialidad ${randomUUID()}`,
    activa: true,
  });

  const created = await request(
    '/admin/profesionales',
    'POST',
    adminToken,
    {
      ...profesionalBody(user.id),
      especialidad_ids: [specialty.id],
    },
  );

  assert.equal(created.status, 201);

  const { data } = await created.json();

  await specialty.update({ activa: false });

  const response = await request(
    `/profesionales/${data.id}`,
  );

  assert.equal(response.status, 404);
});

// FILTROS Y PAGINACION

test('el listado combina busqueda filtros orden y paginacion', async () => {
  for (const surname of [
    'Filtro Alpha',
    'Filtro Beta',
    'Filtro Gamma',
  ]) {
    await createProfessional(surname);
  }

  const params = new URLSearchParams({
    q: 'Filtro',
    zona_id: zonaId,
    especialidad_id: especialidadId,
    page: '1',
    limit: '2',
    sortBy: 'apellido',
    order: 'asc',
  });

  const response = await request(
    `/profesionales?${params}`,
  );

  assert.equal(response.status, 200);

  const result = await response.json();

  assert.equal(result.data.length, 2);
  assert.equal(result.meta.total, 3);
  assert.equal(result.meta.totalPages, 2);

  assert.equal(result.data[0].apellido, 'Filtro Alpha');
  assert.equal(result.data[1].apellido, 'Filtro Beta');
});

// TRABAJOS DE PROFESIONALES

test('el administrador gestiona trabajos y el publico solo ve los visibles', async () => {
  const { profesional } = await createProfessional();

  const path = `/admin/profesionales/${profesional.id}/trabajos`;

  const created = await request(
    path,
    'POST',
    adminToken,
    {
      titulo: 'Trabajo profesional',
      descripcion: 'Descripcion ficticia',
      visible: true,
    },
  );

  assert.equal(created.status, 201);

  const { data: trabajo } = await created.json();

  assert.equal(
    created.headers.get('location'),
    `/api/v1${path}/${trabajo.id}`,
  );

  const hidden = await request(
    path,
    'POST',
    adminToken,
    { titulo: 'Trabajo oculto' },
  );

  assert.equal(hidden.status, 201);

  const publicDetail = await request(
    `/profesionales/${profesional.id}`,
  );

  assert.equal(publicDetail.status, 200);

  const { data: publicData } = await publicDetail.json();

  assert.equal(publicData.trabajos.length, 1);
  assert.equal(publicData.trabajos[0].id, trabajo.id);

  const adminDetail = await request(
    `${path}/${trabajo.id}`,
    'GET',
    adminToken,
  );

  assert.equal(adminDetail.status, 200);

  const updated = await request(
    `${path}/${trabajo.id}`,
    'PATCH',
    adminToken,
    { titulo: 'Trabajo actualizado' },
  );

  assert.equal(updated.status, 200);

  const { data: edited } = await updated.json();

  assert.equal(edited.titulo, 'Trabajo actualizado');
  assert.equal(typeof edited.actualizado_en, 'string');
  assert.ok(Number.isFinite(Date.parse(edited.actualizado_en)));

  const removed = await request(
    `${path}/${trabajo.id}`,
    'DELETE',
    adminToken,
  );

  assert.equal(removed.status, 204);

  const stored = await TrabajoProfesional.findByPk(
    trabajo.id,
  );

  assert.equal(stored?.visible, false);

  const repeated = await request(
    `${path}/${trabajo.id}`,
    'DELETE',
    adminToken,
  );

  assert.equal(repeated.status, 204);

  const finalDetail = await request(
    `/profesionales/${profesional.id}`,
  );

  assert.equal(finalDetail.status, 200);

  const { data: finalData } = await finalDetail.json();

  assert.equal(finalData.trabajos.length, 0);
});

test('un trabajo no puede consultarse desde otro profesional', async () => {
  const first = await createProfessional();
  const second = await createProfessional();

  const created = await request(
    `/admin/profesionales/${first.profesional.id}/trabajos`,
    'POST',
    adminToken,
    { titulo: 'Trabajo de otro profesional' },
  );

  assert.equal(created.status, 201);

  const { data } = await created.json();

  const response = await request(
    `/admin/profesionales/${second.profesional.id}/trabajos/${data.id}`,
    'GET',
    adminToken,
  );

  assert.equal(response.status, 404);
});