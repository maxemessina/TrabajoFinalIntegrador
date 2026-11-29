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

const schema = `usuarios_test_${randomUUID().replaceAll('-', '')}`;

const databaseOptions = {
  logging: false,
  dialectOptions: {
    options: `-c search_path=${schema},public`,
  },
};

const adminDatabase = new Sequelize(databaseUrl, {
  logging: false,
});

const database = new Sequelize(databaseUrl, databaseOptions);
const authDatabase = new Sequelize(databaseUrl, databaseOptions);

const {
  Usuario,
  Rol,
  UsuarioRol,
  Paciente,
  Profesional,
  Zona,
  Turno,
} = defineModels(database);

const jwtSecret = randomUUID() + randomUUID();
const accessTokens = createAccessTokenService(jwtSecret);

let server: Server;
let baseUrl: string;
let schemaCreated = false;

let adminId: string;
let adminToken: string;
let patientToken: string;

async function createUser(
  apellido = 'Prueba',
  roles: Array<'administrador' | 'paciente' | 'profesional'> = [],
) {
  const user = await Usuario.create({
    nombre: 'Usuario',
    apellido,
    email: `${randomUUID()}@example.invalid`,
    password_hash: 'hash-ficticio',
    estado: 'activo',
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
    ['administrador'],
  );

  const patient = await createUser(
    'Paciente',
    ['paciente'],
  );

  await Paciente.create({
    usuario_id: patient.id,
    fecha_nacimiento: null,
  });

  adminId = admin.id;
  adminToken = await accessTokens.issue(admin.id);
  patientToken = await accessTokens.issue(patient.id);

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

function userBody(apellido = 'Prueba') {
  return {
    nombre: 'Juan',
    apellido,
    email: `${randomUUID()}@example.invalid`,
    password: 'PruebaSegura2026!',
    roles: ['paciente'],
  };
}

// AUTENTICACION Y PERMISOS

test('las rutas administrativas requieren autenticacion', async () => {
  const response = await request('/usuarios');

  assert.equal(response.status, 401);
});

test('un paciente no puede administrar usuarios', async () => {
  const response = await request(
    '/usuarios',
    'GET',
    patientToken,
  );

  assert.equal(response.status, 403);

  const created = await request(
    '/usuarios',
    'POST',
    patientToken,
    userBody(),
  );

  assert.equal(created.status, 403);
});

// ALTA DE USUARIOS

test('crea usuarios pacientes con perfil y rol asociado', async () => {
  const body = userBody();

  const response = await request(
    '/usuarios',
    'POST',
    adminToken,
    body,
  );

  assert.equal(response.status, 201);

  const { data } = await response.json();

  assert.equal(data.email, body.email);
  assert.equal(data.estado, 'activo');
  assert.deepEqual(data.roles, ['paciente']);

  assert.equal(
    response.headers.get('location'),
    `/api/v1/usuarios/${data.id}`,
  );

  const stored = await Usuario.findByPk(data.id);

  assert.ok(stored);
  assert.notEqual(stored.password_hash, body.password);

  const patient = await Paciente.findOne({
    where: { usuario_id: data.id },
  });

  assert.ok(patient);

  assert.equal('password' in data, false);
  assert.equal('password_hash' in data, false);
});

// DUPLICADOS

test('rechaza usuarios con email duplicado', async () => {
  const body = userBody();

  const first = await request(
    '/usuarios',
    'POST',
    adminToken,
    body,
  );

  assert.equal(first.status, 201);

  const repeated = await request(
    '/usuarios',
    'POST',
    adminToken,
    body,
  );

  assert.equal(repeated.status, 409);
});

// VALIDACIONES

test('rechaza datos invalidos de usuarios', async () => {
  const response = await request(
    '/usuarios',
    'POST',
    adminToken,
    {
      ...userBody(),
      email: 'invalido',
    },
  );

  assert.equal(response.status, 400);
});

test('rechaza identificadores invalidos o inexistentes', async () => {
  const invalid = await request(
    '/usuarios/123',
    'GET',
    adminToken,
  );

  assert.equal(invalid.status, 400);

  const missing = await request(
    `/usuarios/${randomUUID()}`,
    'GET',
    adminToken,
  );

  assert.equal(missing.status, 404);
});

// DETALLE

test('consulta un usuario sin exponer su contrasena', async () => {
  const user = await createUser(
    'Detalle',
    ['paciente'],
  );

  const response = await request(
    `/usuarios/${user.id}`,
    'GET',
    adminToken,
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.id, user.id);
  assert.equal(data.email, user.email);
  assert.equal('password_hash' in data, false);
  assert.deepEqual(data.roles, ['paciente']);
});

// MODIFICACION

test('modifica los datos de un usuario', async () => {
  const user = await createUser(
    'Modificar',
    ['paciente'],
  );

  const response = await request(
    `/usuarios/${user.id}`,
    'PATCH',
    adminToken,
    {
      nombre: 'Pedro',
      telefono: '2915551234',
    },
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.nombre, 'Pedro');
  assert.equal(data.telefono, '2915551234');
});

// FILTROS Y PAGINACION

test('combina filtros busqueda ordenamiento y paginacion', async () => {
  for (const apellido of [
    'Filtro Alpha',
    'Filtro Beta',
    'Filtro Gamma',
  ]) {
    await createUser(apellido, ['paciente']);
  }

  const params = new URLSearchParams({
    q: 'Filtro',
    estado: 'activo',
    rol: 'paciente',
    page: '1',
    limit: '2',
    sortBy: 'apellido',
    order: 'asc',
  });

  const response = await request(
    `/usuarios?${params}`,
    'GET',
    adminToken,
  );

  assert.equal(response.status, 200);

  const result = await response.json();

  assert.equal(result.meta.total, 3);
  assert.equal(result.meta.totalPages, 2);
  assert.equal(result.data.length, 2);
  assert.equal(result.data[0].apellido, 'Filtro Alpha');
  assert.equal(result.data[1].apellido, 'Filtro Beta');
});

test('rechaza parametros de listado invalidos', async () => {
  const response = await request(
    '/usuarios?limit=150',
    'GET',
    adminToken,
  );

  assert.equal(response.status, 400);
});

// ROLES

test('permite asignar rol paciente y crear su perfil', async () => {
  const user = await createUser();

  const response = await request(
    `/usuarios/${user.id}/roles`,
    'PUT',
    adminToken,
    { roles: ['paciente'] },
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.deepEqual(data.roles, ['paciente']);

  const patient = await Paciente.findOne({
    where: { usuario_id: user.id },
  });

  assert.ok(patient);
});

test('impide asignar rol profesional sin perfil', async () => {
  const user = await createUser(
    'SinPerfil',
    ['paciente'],
  );

  const response = await request(
    `/usuarios/${user.id}/roles`,
    'PUT',
    adminToken,
    {
      roles: ['paciente', 'profesional'],
    },
  );

  assert.equal(response.status, 409);
});

test('impide dejar un usuario activo sin roles', async () => {
  const user = await createUser(
    'SinRoles',
    ['paciente'],
  );

  const response = await request(
    `/usuarios/${user.id}/roles`,
    'PUT',
    adminToken,
    { roles: [] },
  );

  assert.equal(response.status, 409);
});

// BAJA LOGICA

test('desactiva usuarios conservando sus perfiles', async () => {
  const user = await createUser(
    'Desactivar',
    ['paciente'],
  );

  const patient = await Paciente.create({
    usuario_id: user.id,
    fecha_nacimiento: null,
  });

  const response = await request(
    `/usuarios/${user.id}`,
    'DELETE',
    adminToken,
  );

  assert.equal(response.status, 204);

  const stored = await Usuario.findByPk(user.id);

  assert.equal(stored?.estado, 'inactivo');

  const storedPatient = await Paciente.findByPk(patient.id);

  assert.ok(storedPatient);

  const repeated = await request(
    `/usuarios/${user.id}`,
    'DELETE',
    adminToken,
  );

  assert.equal(repeated.status, 204);
});

// PROTECCION DEL ADMINISTRADOR

test('impide desactivar al ultimo administrador activo', async () => {
  const response = await request(
    `/usuarios/${adminId}`,
    'DELETE',
    adminToken,
  );

  assert.equal(response.status, 409);
});

test('impide retirar el rol del ultimo administrador activo', async () => {
  const response = await request(
    `/usuarios/${adminId}/roles`,
    'PUT',
    adminToken,
    { roles: ['paciente'] },
  );

  assert.equal(response.status, 409);
});

// TURNOS PENDIENTES

test('impide desactivar pacientes con turnos reservados pendientes', async () => {
  const patientUser = await createUser(
    'TurnoPaciente',
    ['paciente'],
  );

  const patient = await Paciente.create({
    usuario_id: patientUser.id,
    fecha_nacimiento: null,
  });

  const professionalUser = await createUser(
    'TurnoProfesional',
    ['profesional'],
  );

  const zone = await Zona.create({
    nombre: `Zona ${randomUUID()}`,
    provincia: 'Buenos Aires',
    activa: true,
  });

  const professional = await Profesional.create({
    usuario_id: professionalUser.id,
    zona_id: zone.id,
    matricula: randomUUID(),
    descripcion: null,
    direccion_atencion: 'Direccion ficticia',
    foto_url: null,
    contacto_publico: null,
    duracion_consulta_min: 30,
    visible: false,
  });

  const inicio = new Date(Date.now() + 86400000);
  const fin = new Date(inicio.getTime() + 1800000);

  await Turno.create({
    paciente_id: patient.id,
    profesional_id: professional.id,
    inicio,
    fin,
    estado: 'reservado',
    cancelado_en: null,
  });

  const response = await request(
    `/usuarios/${patientUser.id}`,
    'DELETE',
    adminToken,
  );

  assert.equal(response.status, 409);

  const professionalResponse = await request(
    `/usuarios/${professionalUser.id}`,
    'DELETE',
    adminToken,
  );

  assert.equal(professionalResponse.status, 409);

  const stored = await Usuario.findByPk(patientUser.id);

  assert.equal(stored?.estado, 'activo');
});

// CONCURRENCIA

test('dos desactivaciones simultaneas conservan un administrador activo', async () => {
  const secondAdmin = await createUser(
    'SegundoAdministrador',
    ['administrador'],
  );

  const secondToken = await accessTokens.issue(secondAdmin.id);

  const responses = await Promise.all([
    request(
      `/usuarios/${adminId}`,
      'DELETE',
      adminToken,
    ),
    request(
      `/usuarios/${secondAdmin.id}`,
      'DELETE',
      secondToken,
    ),
  ]);

  assert.deepEqual(
    responses.map((response) => response.status).sort(),
    [204, 409],
  );

  const first = await Usuario.findByPk(adminId);
  const second = await Usuario.findByPk(secondAdmin.id);

  assert.equal(
    [first, second].filter(
      (user) => user?.estado === 'activo',
    ).length,
    1,
  );
});