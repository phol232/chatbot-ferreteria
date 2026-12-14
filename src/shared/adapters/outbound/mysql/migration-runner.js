import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import mysql from 'mysql2/promise';

const VERSIONED = /^V(\d{4,})__([a-z0-9_]+)\.sql$/;
const ROUTINE_FILE = /^([a-z0-9_]+)\.sql$/;
const ROUTINE = /^\s*CREATE\s+(PROCEDURE|FUNCTION)\s+`?([A-Za-z0-9_]+)`?/i;
const LOCK_NAME = 'schema_migrations';
const ROUTINE_FOLDERS = [
  { folder: 'functions', kind: 'FUNCTION', prefix: 'fn_' },
  { folder: 'procedures', kind: 'PROCEDURE', prefix: 'sp_' }
];

export class MigrationError extends Error {}

export const STATE_LABELS = Object.freeze({
  applied: 'aplicada',
  pending: 'pendiente',
  changed: 'modificada',
  failed: 'fallida',
  'checksum-mismatch': 'checksum distinto',
  removed: 'eliminada'
});

function checksum(content) {
  return createHash('sha256').update(content.replace(/\r\n/g, '\n')).digest('hex');
}

async function listSql(dir) {
  const entries = await readdir(dir).catch(() => []);
  return entries.filter((name) => name.endsWith('.sql')).sort();
}

async function loadVersioned(baseDir) {
  const dir = join(baseDir, 'migrations');
  const scripts = [];
  for (const file of await listSql(dir)) {
    const match = VERSIONED.exec(file);
    if (!match) throw new MigrationError(`Nombre de migración versionada inválido: ${file} (se espera V0001__nombre.sql)`);
    const content = await readFile(join(dir, file), 'utf8');
    scripts.push({ type: 'V', script: `migrations/${file}`, version: Number(match[1]), name: match[2], content, checksum: checksum(content) });
  }
  scripts.sort((a, b) => a.version - b.version);
  for (let index = 1; index < scripts.length; index += 1) {
    if (scripts[index].version === scripts[index - 1].version) {
      throw new MigrationError(`La versión de migración ${scripts[index].version} está duplicada`);
    }
  }
  return scripts;
}

async function loadRoutines(baseDir) {
  const scripts = [];
  for (const { folder, kind, prefix } of ROUTINE_FOLDERS) {
    const dir = join(baseDir, 'schema', folder);
    for (const file of await listSql(dir)) {
      const match = ROUTINE_FILE.exec(file);
      if (!match || !match[1].startsWith(prefix)) {
        throw new MigrationError(`Nombre de archivo inválido: schema/${folder}/${file} (se espera ${prefix}<nombre>.sql)`);
      }
      const content = await readFile(join(dir, file), 'utf8');
      const routine = ROUTINE.exec(content);
      if (!routine) throw new MigrationError(`schema/${folder}/${file} debe contener exactamente un CREATE ${kind}`);
      if (routine[1].toUpperCase() !== kind) throw new MigrationError(`schema/${folder}/${file} define un ${routine[1].toUpperCase()} y se esperaba un ${kind}`);
      if (routine[2] !== match[1]) throw new MigrationError(`schema/${folder}/${file} define ${routine[2]} y se esperaba ${match[1]}`);
      scripts.push({ type: 'R', script: `schema/${folder}/${file}`, version: null, name: match[1], kind, content, checksum: checksum(content) });
    }
  }
  return scripts;
}

export async function loadScripts(baseDir) {
  return { versioned: await loadVersioned(baseDir), routines: await loadRoutines(baseDir) };
}

function routineFromScript(script) {
  const folder = ROUTINE_FOLDERS.find(({ folder }) => script.startsWith(`schema/${folder}/`));
  if (!folder) return null;
  return { kind: folder.kind, name: script.slice(`schema/${folder.folder}/`.length, -'.sql'.length) };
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
      action ENUM('apply','drop') NOT NULL DEFAULT 'apply',
      checksum CHAR(64) NOT NULL,
      applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      execution_ms INT UNSIGNED NOT NULL DEFAULT 0,
      success TINYINT(1) NOT NULL,
      UNIQUE KEY uq_schema_migrations_script_checksum (script, checksum, action),
      KEY ix_schema_migrations_script (script, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    return connection;
  }

  async #withLock(work) {
    const connection = await this.#connect();
    try {
      const [[{ acquired }]] = await connection.query('SELECT GET_LOCK(?, ?) AS acquired', [LOCK_NAME, this.lockTimeoutSeconds]);
      if (acquired !== 1) throw new MigrationError('No se pudo obtener el bloqueo de migraciones');
      try {
        return await work(connection);
      } finally {
        await connection.query('SELECT RELEASE_LOCK(?)', [LOCK_NAME]);
      }
    } finally {
      await connection.end();
    }
  }

  async #history(connection) {
    const [rows] = await connection.query('SELECT script, type, action, checksum, success, applied_at FROM schema_migrations ORDER BY id');
    const byScript = new Map();
    for (const row of rows) {
      const entry = byScript.get(row.script) ?? { rows: [], lastSuccess: null };
      entry.rows.push(row);
      if (row.success === 1) entry.lastSuccess = row;
      byScript.set(row.script, entry);
    }
    return byScript;
  }

  #versionedState(script, entry) {
    const successful = entry?.rows.filter((row) => row.success === 1) ?? [];
    if (successful.some((row) => row.checksum === script.checksum)) return 'applied';
    if (successful.length > 0) return 'checksum-mismatch';
    if (entry) return 'failed';
    return 'pending';
  }

  #routineState(script, entry) {
    const last = entry?.lastSuccess;
    if (!last || last.action === 'drop') return entry?.rows.length ? 'failed' : 'pending';
    return last.checksum === script.checksum ? 'applied' : 'changed';
  }

  #removedRoutines(routines, history) {
    const present = new Set(routines.map((script) => script.script));
    const removed = [];
    for (const [script, entry] of history) {
      if (entry.rows[0].type !== 'R' || present.has(script)) continue;
      if (entry.lastSuccess?.action !== 'apply') continue;
      const routine = routineFromScript(script);
      if (routine) removed.push({ type: 'R', script, version: null, ...routine, checksum: checksum(''), drop: true });
    }
    return removed;
  }

  async status() {
    const { versioned, routines } = await loadScripts(this.baseDir);
    return this.#withLock(async (connection) => {
      const history = await this.#history(connection);
      return [
        ...versioned.map((script) => ({ type: 'V', script: script.script, state: this.#versionedState(script, history.get(script.script)) })),
        ...routines.map((script) => ({ type: 'R', script: script.script, state: this.#routineState(script, history.get(script.script)) })),
        ...this.#removedRoutines(routines, history).map((script) => ({ type: 'R', script: script.script, state: 'removed' }))
      ].map((entry) => ({ tipo: entry.type, archivo: entry.script, estado: STATE_LABELS[entry.state] }));
    });
  }

  async history(script) {
    return this.#withLock(async (connection) => {
      const [rows] = await connection.query(
        'SELECT script, type, action, checksum, success, execution_ms, applied_at FROM schema_migrations WHERE ? IS NULL OR script = ? ORDER BY id',
        [script ?? null, script ?? null]
      );
      return rows;
    });
  }

  async migrate() {
    const { versioned, routines } = await loadScripts(this.baseDir);
    return this.#withLock(async (connection) => {
      const history = await this.#history(connection);
      const mismatched = versioned.filter((script) => this.#versionedState(script, history.get(script.script)) === 'checksum-mismatch');
      if (mismatched.length > 0) {
        throw new MigrationError(`El checksum no coincide en la migración ya aplicada ${mismatched.map((script) => script.script).join(', ')}. Las migraciones versionadas son inmutables: crea una nueva.`);
      }
      const pending = [
        ...versioned.filter((script) => this.#versionedState(script, history.get(script.script)) !== 'applied'),
        ...routines.filter((script) => this.#routineState(script, history.get(script.script)) !== 'applied'),
        ...this.#removedRoutines(routines, history)
      ];
      for (const script of pending) {
        await this.#apply(connection, script);
      }
      this.logger.info({ applied: pending.map((script) => script.script) }, `${pending.length} cambio(s) aplicado(s), 0 pendientes`);
      return pending.map((script) => script.script);
    });
  }

  async #apply(connection, script) {
    if (!script.drop && script.content.trim() === '') throw new MigrationError(`${script.script} está vacío`);
    const started = performance.now();
    try {
      if (script.type === 'R') {
        await connection.query(`DROP ${script.kind} IF EXISTS \`${script.name}\``);
      }
      if (!script.drop) {
        await connection.query(script.content);
      }
      await this.#record(connection, script, 1, performance.now() - started);
      this.logger.info({ script: script.script, action: script.drop ? 'drop' : 'apply' }, 'cambio de esquema aplicado');
    } catch (error) {
      await this.#record(connection, script, 0, performance.now() - started);
      throw new MigrationError(`Falló la migración ${script.script}: ${error.message}`, { cause: error });
    }
  }

  async #record(connection, script, success, elapsed) {
    await connection.query(
      `INSERT INTO schema_migrations (version, script, type, action, checksum, execution_ms, success)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id), execution_ms = VALUES(execution_ms),
         success = VALUES(success), applied_at = CURRENT_TIMESTAMP(3)`,
      [script.version, script.script, script.type, script.drop ? 'drop' : 'apply', script.checksum, Math.round(elapsed), success]
    );
  }

  async ensureAppUser({ user, password, host = '%' }) {
    const connection = await this.#connect();
    try {
      await connection.query('CREATE USER IF NOT EXISTS ?@? IDENTIFIED BY ?', [user, host, password]);
      await connection.query('ALTER USER ?@? IDENTIFIED BY ?', [user, host, password]);
      await connection.query(`GRANT EXECUTE ON \`${this.database}\`.* TO ?@?`, [user, host]);
      this.logger.info({ user, grants: ['EXECUTE'] }, 'usuario de base de datos de la aplicación verificado');
    } finally {
      await connection.end();
    }
  }

  static async createVersioned(baseDir, name) {
    const slug = String(name ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!slug) throw new MigrationError('Falta el nombre de la migración: pnpm migrate:new <nombre>');
    const versioned = await loadVersioned(baseDir);
    const next = (versioned.at(-1)?.version ?? 0) + 1;
    const file = join(baseDir, 'migrations', `V${String(next).padStart(4, '0')}__${slug}.sql`);
    await writeFile(file, '', { flag: 'wx' });
    return file;
  }
}
