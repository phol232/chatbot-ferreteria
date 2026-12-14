import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import mysql from 'mysql2/promise';
import { MigrationRunner, MigrationError } from '../../../src/shared/adapters/outbound/mysql/migration-runner.js';
import { dropDatabase, rootConnectionOptions, silentLogger } from '../../support/mysql.js';

const database = 'ferreteria_runner_test';

async function scratch() {
  const dir = await mkdtemp(join(tmpdir(), 'migrations-'));
  await mkdir(join(dir, 'migrations'));
  await mkdir(join(dir, 'schema', 'functions'), { recursive: true });
  await mkdir(join(dir, 'schema', 'procedures'), { recursive: true });
  return dir;
}

function runnerFor(baseDir) {
  return new MigrationRunner({ connectionOptions: rootConnectionOptions(), database, baseDir, logger: silentLogger });
}

async function query(sql) {
  const connection = await mysql.createConnection({ ...rootConnectionOptions(), database });
  try {
    const [rows] = await connection.query(sql);
    return rows;
  } finally {
    await connection.end();
  }
}

describe('MigrationRunner', () => {
  let dir;
  const fn = (body) => `CREATE FUNCTION fn_items_count() RETURNS INT READS SQL DATA RETURN (${body})`;

  before(async () => {
    await dropDatabase(database);
    dir = await scratch();
    await writeFile(join(dir, 'migrations', 'V0002__seed.sql'), "INSERT INTO items (name) VALUES ('b');");
    await writeFile(join(dir, 'migrations', 'V0001__baseline.sql'), 'CREATE TABLE items (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(10));');
    await writeFile(join(dir, 'schema', 'functions', 'fn_items_count.sql'), fn('SELECT COUNT(*) FROM items'));
    await writeFile(join(dir, 'schema', 'procedures', 'sp_items_list.sql'), 'CREATE PROCEDURE sp_items_list() SELECT id, name FROM items ORDER BY id');
  });

  after(async () => {
    await dropDatabase(database);
    await rm(dir, { recursive: true, force: true });
  });

  it('applies migrations in order, then functions, then procedures', async () => {
    assert.deepEqual(await runnerFor(dir).migrate(), [
      'migrations/V0001__baseline.sql',
      'migrations/V0002__seed.sql',
      'schema/functions/fn_items_count.sql',
      'schema/procedures/sp_items_list.sql'
    ]);
    const [{ total }] = await query('SELECT fn_items_count() AS total');
    assert.equal(total, 1);
  });

  it('is idempotent on a second run', async () => {
    assert.deepEqual(await runnerFor(dir).migrate(), []);
  });

  it('adds a column with a new migration and updates the routine that uses it in the same run', async () => {
    await writeFile(join(dir, 'migrations', 'V0003__add_items_price.sql'), 'ALTER TABLE items ADD COLUMN price DECIMAL(10,2) NOT NULL DEFAULT 5;');
    await writeFile(join(dir, 'schema', 'procedures', 'sp_items_list.sql'), 'CREATE PROCEDURE sp_items_list() SELECT id, name, price FROM items ORDER BY id');
    assert.deepEqual(await runnerFor(dir).migrate(), ['migrations/V0003__add_items_price.sql', 'schema/procedures/sp_items_list.sql']);
    const [rows] = await query('CALL sp_items_list()');
    assert.equal(rows[0].price, '5.00');
  });

  it('keeps every applied version of a routine in the history', async () => {
    await writeFile(join(dir, 'schema', 'functions', 'fn_items_count.sql'), fn('SELECT COUNT(*) * 10 FROM items'));
    assert.deepEqual(await runnerFor(dir).migrate(), ['schema/functions/fn_items_count.sql']);
    const [{ total }] = await query('SELECT fn_items_count() AS total');
    assert.equal(total, 10);
    const history = await runnerFor(dir).history('schema/functions/fn_items_count.sql');
    assert.equal(history.length, 2);
    assert.notEqual(history[0].checksum, history[1].checksum);
  });

  it('drops a routine whose file was removed', async () => {
    await rm(join(dir, 'schema', 'functions', 'fn_items_count.sql'));
    assert.deepEqual(await runnerFor(dir).migrate(), ['schema/functions/fn_items_count.sql']);
    await assert.rejects(query('SELECT fn_items_count()'), /does not exist/);
    assert.deepEqual(await runnerFor(dir).migrate(), []);
  });

  it('aborts when an applied versioned migration was modified', async () => {
    await writeFile(join(dir, 'migrations', 'V0002__seed.sql'), "INSERT INTO items (name) VALUES ('changed');");
    await assert.rejects(runnerFor(dir).migrate(), (error) => error instanceof MigrationError && /El checksum no coincide/.test(error.message));
    await writeFile(join(dir, 'migrations', 'V0002__seed.sql'), "INSERT INTO items (name) VALUES ('b');");
  });

  it('records a failed migration, stops, and retries it once fixed', async () => {
    await writeFile(join(dir, 'migrations', 'V0004__broken.sql'), 'CREATE TABLE broken (;');
    await assert.rejects(runnerFor(dir).migrate(), /Falló la migración migrations\/V0004__broken.sql/);
    const status = await runnerFor(dir).status();
    assert.equal(status.find((entry) => entry.archivo === 'migrations/V0004__broken.sql').estado, 'fallida');
    await writeFile(join(dir, 'migrations', 'V0004__broken.sql'), 'CREATE TABLE broken (id INT PRIMARY KEY);');
    assert.deepEqual(await runnerFor(dir).migrate(), ['migrations/V0004__broken.sql']);
  });

  it('creates the next versioned file name', async () => {
    const file = await MigrationRunner.createVersioned(dir, 'Add Orders Index');
    assert.match(file, /V0005__add_orders_index\.sql$/);
  });

  it('rejects routines in the wrong folder or with a mismatched name', async () => {
    const other = await scratch();
    await writeFile(join(other, 'schema', 'procedures', 'sp_a.sql'), 'CREATE PROCEDURE sp_b() SELECT 1');
    await assert.rejects(runnerFor(other).migrate(), /define sp_b y se esperaba sp_a/);
    await rm(join(other, 'schema', 'procedures', 'sp_a.sql'));
    await writeFile(join(other, 'schema', 'functions', 'fn_a.sql'), 'CREATE PROCEDURE fn_a() SELECT 1');
    await assert.rejects(runnerFor(other).migrate(), /se esperaba un FUNCTION/);
    await rm(other, { recursive: true, force: true });
  });
});
