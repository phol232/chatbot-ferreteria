import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { MigrationRunner } from '../../../src/shared/adapters/outbound/mysql/migration-runner.js';
import { dropDatabase, rootConnectionOptions, silentLogger } from '../../support/mysql.js';

const fromMigrations = 'ferreteria_drift_migrations';
const fromSchema = 'ferreteria_drift_schema';
const baseDir = fileURLToPath(new URL('../../../db/mysql/', import.meta.url));

const catalogQueries = {
  tables: `SELECT table_name, engine, table_collation
           FROM information_schema.tables WHERE table_schema = ? AND table_name <> 'schema_migrations'
           ORDER BY table_name`,
  columns: `SELECT table_name, column_name, ordinal_position, column_type, is_nullable, column_default, extra, generation_expression, collation_name
            FROM information_schema.columns WHERE table_schema = ? AND table_name <> 'schema_migrations'
            ORDER BY table_name, ordinal_position`,
  indexes: `SELECT table_name, index_name, seq_in_index, column_name, non_unique, index_type
            FROM information_schema.statistics WHERE table_schema = ? AND table_name <> 'schema_migrations'
            ORDER BY table_name, index_name, seq_in_index`,
  foreignKeys: `SELECT k.table_name, k.constraint_name, k.column_name, k.referenced_table_name, k.referenced_column_name, r.update_rule, r.delete_rule
                FROM information_schema.key_column_usage k
                JOIN information_schema.referential_constraints r
                  ON r.constraint_schema = k.constraint_schema AND r.constraint_name = k.constraint_name
                WHERE k.table_schema = ? ORDER BY k.table_name, k.constraint_name, k.ordinal_position`,
  checks: `SELECT tc.table_name, cc.constraint_name, cc.check_clause
           FROM information_schema.check_constraints cc
           JOIN information_schema.table_constraints tc
             ON tc.constraint_schema = cc.constraint_schema AND tc.constraint_name = cc.constraint_name
           WHERE cc.constraint_schema = ? ORDER BY tc.table_name, cc.constraint_name`
};

async function describeDatabase(database) {
  const connection = await mysql.createConnection(rootConnectionOptions());
  try {
    const result = {};
    for (const [name, sql] of Object.entries(catalogQueries)) {
      const [rows] = await connection.query(sql, [database]);
      result[name] = rows.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key.toLowerCase(), value])));
    }
    return result;
  } finally {
    await connection.end();
  }
}

describe('db/mysql/schema/schema.sql', () => {
  before(async () => {
    await dropDatabase(fromMigrations);
    await dropDatabase(fromSchema);
    await new MigrationRunner({ connectionOptions: rootConnectionOptions(), database: fromMigrations, baseDir, logger: silentLogger }).migrate();
    const connection = await mysql.createConnection({ ...rootConnectionOptions(), multipleStatements: true });
    try {
      await connection.query(`CREATE DATABASE \`${fromSchema}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
      await connection.changeUser({ database: fromSchema });
      await connection.query(await readFile(new URL('schema/schema.sql', `file://${baseDir}`), 'utf8'));
    } finally {
      await connection.end();
    }
  });

  after(async () => {
    await dropDatabase(fromMigrations);
    await dropDatabase(fromSchema);
  });

  it('matches the database built from the versioned migrations', async () => {
    const expected = await describeDatabase(fromMigrations);
    const actual = await describeDatabase(fromSchema);
    for (const section of Object.keys(catalogQueries)) {
      assert.deepEqual(actual[section], expected[section], `schema.sql está desactualizado en ${section}: actualízalo junto con la nueva migración`);
    }
  });
});
