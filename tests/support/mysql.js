import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { loadConfig } from '../../src/main/config.js';
import { MigrationRunner } from '../../src/shared/adapters/outbound/mysql/migration-runner.js';

export const silentLogger = { info() {}, warn() {}, error() {}, debug() {}, fatal() {}, child() { return silentLogger; } };

export function testConfig() {
  return loadConfig(['mysql', 'migrations']);
}

export function rootConnectionOptions() {
  const { mysql: db, migrations } = testConfig();
  return { host: db.host, port: db.port, user: migrations.user, password: migrations.password, allowPublicKeyRetrieval: db.allowPublicKeyRetrieval };
}

export async function dropDatabase(name) {
  const connection = await mysql.createConnection(rootConnectionOptions());
  try {
    await connection.query(`DROP DATABASE IF EXISTS \`${name}\``);
  } finally {
    await connection.end();
  }
}

export async function resetDatabase() {
  const { mysql: db } = testConfig();
  await dropDatabase(db.database);
  const runner = new MigrationRunner({
    connectionOptions: rootConnectionOptions(),
    database: db.database,
    baseDir: fileURLToPath(new URL('../../db/mysql/', import.meta.url)),
    logger: silentLogger
  });
  await runner.migrate();
  await runner.ensureAppUser({ user: db.user, password: db.password });
  return db;
}

export async function rootQuery(sql, params = []) {
  const { mysql: db } = testConfig();
  const connection = await mysql.createConnection({ ...rootConnectionOptions(), database: db.database });
  try {
    const [rows] = await connection.query(sql, params);
    return rows;
  } finally {
    await connection.end();
  }
}
