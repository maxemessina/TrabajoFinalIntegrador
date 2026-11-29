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

const schema = `metricas_test_${randomUUID().replaceAll('-', '')}`;

const databaseOptions = {
  logging: false,
  dialectOptions: {
    options: `-c search_path=${schema},public`,
  },
};

const adminDatabase = new Sequelize(databaseUrl, {
  logging: false,
});

const database = new Sequelize(
  databaseUrl,
  databaseOptions,
);

const authDatabase = new Sequelize(
  databaseUrl,
  databaseOptions,
);

const {
  Usuario,
  Rol,
  UsuarioRol,
  Paciente,
  Profesional,
  Zona,
  HorarioAtencion,
  BloqueoAgenda,
  Turno,
} = defineModels(database);

const jwtSecret = randomUUID() + randomUUID();
const accessTokens = createAccessTokenService(jwtSecret);

let server: Server;
let baseUrl: string;
let schemaCreated = false;

let adminToken: string;
let patientToken: string;
let profesionalId: string;
let segundoProfesionalId: string;

const periodo = new URLSearchParams({
  desde: '2026-11-02T08:00:00-03:00',
  hasta: '2026-11-02T12:00:00-03:00',
});

async function createUser(
  roleCode: 'administrador' | 'paciente' | 'profesional',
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

async function createProfessional(zonaId: string) {
  const user = await createUser('profesional');

  return Profesional.create({
    usuario_id: user.id,
    zona_id: zonaId,
    matricula: randomUUID(),
    descripcion: null,
    direccion_atencion: 'Direccion ficticia',
    foto_url: null,
    contacto_publico: null,
    zona_horaria: 'America/Argentina/Buenos_Aires',
    duracion_consulta_min: 30,
    visible: false,
  });
}

before(async () => {
  await runMigrations(adminDatabase);

  await adminDatabase.query(
    `CREATE SCHEMA "${schema}"`,
  );

  schemaCreated = true;

  await adminDatabase.query(
    `CREATE TABLE "${schema}".schema_migrations (
      nombre varchar(255) PRIMARY KEY,
      ejecutada_en timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
  );

  await runMigrations(database);

  const admin = await createUser('administrador');
  const patientUser = await createUser('paciente');

  adminToken = await accessTokens.issue(admin.id);
  patientToken = await accessTokens.issue(patientUser.id);

  const patient = await Paciente.create({
    usuario_id: patientUser.id,
    fecha_nacimiento: null,
  });

  const zona = await Zona.create({
    nombre: 'Bahia Blanca',
    provincia: 'Buenos Aires',
    activa: true,
  });

  const profesional = await createProfessional(zona.id);

  const segundoProfesional = await createProfessional(
    zona.id,
  );

  profesionalId = profesional.id;
  segundoProfesionalId = segundoProfesional.id;

  await HorarioAtencion.create({
    profesional_id: profesionalId,
    dia_semana: 1,
    hora_inicio: '08:00:00',
    hora_fin: '12:00:00',
    vigente_desde: '2026-11-01',
    vigente_hasta: null,
    activo: true,
  });

  await BloqueoAgenda.create({
    profesional_id: profesionalId,
    inicio: new Date('2026-11-02T10:00:00-03:00'),
    fin: new Date('2026-11-02T11:00:00-03:00'),
    motivo: null,
  });

  await Turno.create({
    profesional_id: profesionalId,
    paciente_id: patient.id,
    inicio: new Date('2026-11-02T08:00:00-03:00'),
    fin: new Date('2026-11-02T08:30:00-03:00'),
    estado: 'atendido',
    cancelado_en: null,
  });

  await Turno.create({
    profesional_id: profesionalId,
    paciente_id: patient.id,
    inicio: new Date('2026-11-02T08:30:00-03:00'),
    fin: new Date('2026-11-02T09:00:00-03:00'),
    estado: 'ausente',
    cancelado_en: null,
  });

  await Turno.create({
    profesional_id: profesionalId,
    paciente_id: patient.id,
    inicio: new Date('2026-11-02T09:00:00-03:00'),
    fin: new Date('2026-11-02T09:30:00-03:00'),
    estado: 'reservado',
    cancelado_en: null,
  });

  await Turno.create({
    profesional_id: profesionalId,
    paciente_id: patient.id,
    inicio: new Date('2026-11-02T09:30:00-03:00'),
    fin: new Date('2026-11-02T10:00:00-03:00'),
    estado: 'cancelado',
    cancelado_en: new Date('2026-11-01T12:00:00Z'),
  });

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
  token?: string,
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    headers: {
      ...(token
        ? { Authorization: `Bearer ${token}` }
        : {}),
    },
  });
}

function filtroProfesional(id: string): string {
  const params = new URLSearchParams(periodo);

  params.set('profesional_id', id);

  return params.toString();
}

// AUTENTICACION Y PERMISOS

test('las metricas requieren autenticacion', async () => {
  for (const metrica of [
    'ausentismo',
    'ocupacion',
    'trafico',
  ]) {
    const response = await request(
      `/admin/metricas/${metrica}?${periodo}`,
    );

    assert.equal(response.status, 401);
  }
});

test('un paciente no puede consultar metricas', async () => {
  for (const metrica of [
    'ausentismo',
    'ocupacion',
    'trafico',
  ]) {
    const response = await request(
      `/admin/metricas/${metrica}?${periodo}`,
      patientToken,
    );

    assert.equal(response.status, 403);
  }
});

// VALIDACIONES

test('las metricas requieren un periodo valido', async () => {
  const response = await request(
    '/admin/metricas/ausentismo',
    adminToken,
  );

  assert.equal(response.status, 400);
});

test('rechaza profesionales inexistentes', async () => {
  const response = await request(
    `/admin/metricas/ausentismo?${filtroProfesional(randomUUID())}`,
    adminToken,
  );

  assert.equal(response.status, 404);
});

// AUSENTISMO

test('calcula la tasa de ausentismo excluyendo cancelados y reservados', async () => {
  const response = await request(
    `/admin/metricas/ausentismo?${periodo}`,
    adminToken,
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.atendidos, 1);
  assert.equal(data.ausentes, 1);
  assert.equal(data.tasa, 0.5);
  assert.equal(data.profesional_id, null);
});

test('filtra el ausentismo por profesional', async () => {
  const response = await request(
    `/admin/metricas/ausentismo?${filtroProfesional(profesionalId)}`,
    adminToken,
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.profesional_id, profesionalId);
  assert.equal(data.atendidos, 1);
  assert.equal(data.ausentes, 1);
  assert.equal(data.tasa, 0.5);
});

test('el ausentismo devuelve null cuando no hay turnos finalizados', async () => {
  const response = await request(
    `/admin/metricas/ausentismo?${filtroProfesional(segundoProfesionalId)}`,
    adminToken,
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.atendidos, 0);
  assert.equal(data.ausentes, 0);
  assert.equal(data.tasa, null);
});

test('el ausentismo excluye el limite superior del periodo', async () => {
  const params = new URLSearchParams({
    desde: '2026-11-02T08:00:00-03:00',
    hasta: '2026-11-02T08:30:00-03:00',
    profesional_id: profesionalId,
  });

  const response = await request(
    `/admin/metricas/ausentismo?${params}`,
    adminToken,
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.atendidos, 1);
  assert.equal(data.ausentes, 0);
  assert.equal(data.tasa, 0);
});

// OCUPACION

test('calcula ocupacion descontando bloqueos y turnos cancelados', async () => {
  const response = await request(
    `/admin/metricas/ocupacion?${periodo}`,
    adminToken,
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.segundos_disponibles, 10800);
  assert.equal(data.segundos_ocupados, 5400);
  assert.equal(data.tasa, 0.5);
  assert.equal(data.metodologia, 'agenda_actual');
});

test('filtra la ocupacion por profesional', async () => {
  const response = await request(
    `/admin/metricas/ocupacion?${filtroProfesional(profesionalId)}`,
    adminToken,
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.profesional_id, profesionalId);
  assert.equal(data.segundos_disponibles, 10800);
  assert.equal(data.segundos_ocupados, 5400);
  assert.equal(data.tasa, 0.5);
});

test('la ocupacion devuelve null cuando no hay capacidad disponible', async () => {
  const response = await request(
    `/admin/metricas/ocupacion?${filtroProfesional(segundoProfesionalId)}`,
    adminToken,
  );

  assert.equal(response.status, 200);

  const { data } = await response.json();

  assert.equal(data.segundos_disponibles, 0);
  assert.equal(data.segundos_ocupados, 0);
  assert.equal(data.tasa, null);
});

// TRAFICO

test('el trafico devuelve 503 mientras la captura esta deshabilitada', async () => {
  const response = await request(
    `/admin/metricas/trafico?${periodo}`,
    adminToken,
  );

  assert.equal(response.status, 503);

  const result = await response.json();

  assert.equal(
    result.error.code,
    'SERVICE_UNAVAILABLE',
  );
});