import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import mysql from 'mysql2/promise';

const VERSIONED = /^V(\d{4,})__([a-z0-9_]+)\.sql$/;
const REPEATABLE = /^R__([a-z0-9_]+)\.sql$/;
const ROUTINE = /^\s*CREATE\s+(PROCEDURE|FUNCTION)\s+`?([A-Za-z0-9_]+)`?/i;
const LOCK_NAME = 'schema_migrations';

export class MigrationError extends Error {}

function checksum(content) {
  return createHash('sha256').update(content.replace(/\r\n/g, '\n')).digest('hex');
}

async function listSql(dir) {
  const entries = await readdir(dir).catch(() => []);
  return entries.filter((name) => name.endsWith('.sql')).sort();
}

export async function loadScripts(baseDir) {
  const migrationsDir = join(baseDir, 'migrations');
  const routinesDir = join(baseDir, 'routines');
  const versioned = [];
  for (const file of await listSql(migrationsDir)) {
    const match = VERSIONED.exec(file);
    if (!match) throw new MigrationError(`Invalid versioned migration name: ${file}`);
    const content = await readFile(join(migrationsDir, file), 'utf8');
    versioned.push({ type: 'V', script: file, version: Number(match[1]), name: match[2], content, checksum: checksum(content) });
  }
  versioned.sort((a, b) => a.version - b.version);
  for (let index = 1; index < versioned.length; index += 1) {
    if (versioned[index].version === versioned[index - 1].version) {
      throw new MigrationError(`Duplicated migration version ${versioned[index].version}`);
    }
  }
  const repeatable = [];
  for (const file of await listSql(routinesDir)) {
    const match = REPEATABLE.exec(file);
    if (!match) throw new MigrationError(`Invalid repeatable migration name: ${file}`);
    const content = await readFile(join(routinesDir, file), 'utf8');
    const routine = ROUTINE.exec(content);
    if (!routine) throw new MigrationError(`${file} must contain exactly one CREATE PROCEDURE or CREATE FUNCTION`);
    if (routine[2] !== match[1]) throw new MigrationError(`${file} defines ${routine[2]}, expected ${match[1]}`);
    repeatable.push({ type: 'R', script: file, version: null, name: match[1], kind: routine[1].toUpperCase(), content, checksum: checksum(content) });
  }
  return { versioned, repeatable };
}

export class MigrationRunner {
  constructor({ connectionOptions, database, baseDir, logger, lockTimeoutSeconds = 60 }) {
    this.connectionOptions = connectionOptions;
    this.database = database;
    this.baseDir = baseDir;
    this.logger = logger;
    this.lockTimeoutSeconds = lockTimeoutSeconds;
  }

  async #connect() {
    const bootstrap = await mysql.createConnection({ ...this.connectionOptions, multipleStatements: false });
    await bootstrap.query(`CREATE DATABASE IF NOT EXISTS \`${this.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`);
    await bootstrap.end();
    const connection = await mysql.createConnection({
      ...this.connectionOptions,
      database: this.database,
      multipleStatements: true,
      timezone: 'Z'
    });
    await connection.query("SET time_zone = '+00:00'");
    await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      version INT UNSIGNED NULL,
      script VARCHAR(255) NOT NULL,
      type ENUM('V','R') NOT NULL,
      checksum CHAR(64) NOT NULL,
      applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      execution_ms INT UNSIGNED NOT NULL DEFAULT 0,
      success TINYINT(1) NOT NULL,
      UNIQUE KEY uq_schema_migrations_script (script)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    return connection;
  }

  async #withLock(work) {
    const connection = await this.#connect();
    try {
      const [[{ acquired }]] = await connection.query('SELECT GET_LOCK(?, ?) AS acquired', [LOCK_NAME, this.lockTimeoutSeconds]);
      if (acquired !== 1) throw new MigrationError('Could not acquire the migration lock');
      try {
        return await work(connection);
      } finally {
        await connection.query('SELECT RELEASE_LOCK(?)', [LOCK_NAME]);
      }
    } finally {
      await connection.end();
    }
  }

  async #applied(connection) {
    const [rows] = await connection.query('SELECT script, type, checksum, success FROM schema_migrations');
    return new Map(rows.map((row) => [row.script, row]));
  }

  async status() {
    const { versioned, repeatable } = await loadScripts(this.baseDir);
    return this.#withLock(async (connection) => {
      const applied = await this.#applied(connection);
      return [...versioned, ...repeatable].map((script) => {
        const row = applied.get(script.script);
        let state = 'pending';
        if (row && row.success === 1) {
          if (row.checksum === script.checksum) state = 'applied';
          else state = script.type === 'V' ? 'checksum-mismatch' : 'outdated';
        } else if (row) {
          state = 'failed';
        }
        return { type: script.type, script: script.script, state };
      });
    });
  }

  async migrate() {
    const { versioned, repeatable } = await loadScripts(this.baseDir);
    return this.#withLock(async (connection) => {
      const applied = await this.#applied(connection);
      for (const script of versioned) {
        const row = applied.get(script.script);
        if (row && row.success === 1 && row.checksum !== script.checksum) {
          throw new MigrationError(`Checksum mismatch for applied migration ${script.script}. Versioned migrations are immutable: create a new one.`);
        }
      }
      const pending = [
        ...versioned.filter((script) => applied.get(script.script)?.success !== 1),
        ...repeatable.filter((script) => {
          const row = applied.get(script.script);
          return !row || row.success !== 1 || row.checksum !== script.checksum;
        })
      ];
      for (const script of pending) {
        await this.#apply(connection, script);
      }
      this.logger.info({ applied: pending.map((script) => script.script), pending: 0 }, `${pending.length} migration(s) applied, 0 pending`);
      return pending.map((script) => script.script);
    });
  }

  async #apply(connection, script) {
    if (script.content.trim() === '') throw new MigrationError(`${script.script} is empty`);
    const started = performance.now();
    try {
      if (script.type === 'R') {
        await connection.query(`DROP ${script.kind} IF EXISTS \`${script.name}\``);
      }
      await connection.query(script.content);
      await this.#record(connection, script, 1, performance.now() - started);
      this.logger.info({ script: script.script }, 'migration applied');
    } catch (error) {
      await this.#record(connection, script, 0, performance.now() - started);
      throw new MigrationError(`Migration ${script.script} failed: ${error.message}`, { cause: error });
    }
  }

  async #record(connection, script, success, elapsed) {
    await connection.query(
      `INSERT INTO schema_migrations (version, script, type, checksum, execution_ms, success)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE checksum = VALUES(checksum), execution_ms = VALUES(execution_ms),
         success = VALUES(success), applied_at = CURRENT_TIMESTAMP(3)`,
      [script.version, script.script, script.type, script.checksum, Math.round(elapsed), success]
    );
  }

  async ensureAppUser({ user, password, host = '%' }) {
    const connection = await this.#connect();
    try {
      await connection.query('CREATE USER IF NOT EXISTS ?@? IDENTIFIED BY ?', [user, host, password]);
      await connection.query('ALTER USER ?@? IDENTIFIED BY ?', [user, host, password]);
      await connection.query(`GRANT EXECUTE ON \`${this.database}\`.* TO ?@?`, [user, host]);
      this.logger.info({ user, grants: ['EXECUTE'] }, 'application database user ensured');
    } finally {
      await connection.end();
    }
  }

  static async createVersioned(baseDir, name) {
    const slug = String(name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!slug) throw new MigrationError('A migration name is required: pnpm migrate:new <name>');
    const { versioned } = await loadScripts(baseDir);
    const next = (versioned.at(-1)?.version ?? 0) + 1;
    const file = join(baseDir, 'migrations', `V${String(next).padStart(4, '0')}__${slug}.sql`);
    await writeFile(file, '', { flag: 'wx' });
    return file;
  }
}
