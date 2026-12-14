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
  await mkdir(join(dir, 'routines'));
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

  before(async () => {
    await dropDatabase(database);
    dir = await scratch();
    await writeFile(join(dir, 'migrations', 'V0002__second.sql'), 'INSERT INTO items (name) VALUES (\'b\');');
    await writeFile(join(dir, 'migrations', 'V0001__first.sql'), 'CREATE TABLE items (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(10));');
    await writeFile(join(dir, 'routines', 'R__fn_items_count.sql'), 'CREATE FUNCTION fn_items_count() RETURNS INT READS SQL DATA RETURN (SELECT COUNT(*) FROM items)');
  });

  after(async () => {
    await dropDatabase(database);
    await rm(dir, { recursive: true, force: true });
  });

  it('applies versioned migrations in order and then routines', async () => {
    const applied = await runnerFor(dir).migrate();
    assert.deepEqual(applied, ['V0001__first.sql', 'V0002__second.sql', 'R__fn_items_count.sql']);
    const [{ total }] = await query('SELECT fn_items_count() AS total');
    assert.equal(total, 1);
  });

  it('is idempotent on a second run', async () => {
    assert.deepEqual(await runnerFor(dir).migrate(), []);
  });

  it('reapplies a repeatable routine when its checksum changes', async () => {
    await writeFile(join(dir, 'routines', 'R__fn_items_count.sql'), 'CREATE FUNCTION fn_items_count() RETURNS INT READS SQL DATA RETURN (SELECT COUNT(*) * 10 FROM items)');
    assert.deepEqual(await runnerFor(dir).migrate(), ['R__fn_items_count.sql']);
    const [{ total }] = await query('SELECT fn_items_count() AS total');
    assert.equal(total, 10);
  });

  it('aborts when an applied versioned migration was modified', async () => {
    await writeFile(join(dir, 'migrations', 'V0002__second.sql'), 'INSERT INTO items (name) VALUES (\'changed\');');
    await assert.rejects(runnerFor(dir).migrate(), (error) => error instanceof MigrationError && /Checksum mismatch/.test(error.message));
    await writeFile(join(dir, 'migrations', 'V0002__second.sql'), 'INSERT INTO items (name) VALUES (\'b\');');
  });

  it('records a failed migration and stops', async () => {
    await writeFile(join(dir, 'migrations', 'V0003__broken.sql'), 'CREATE TABLE broken (;');
    await assert.rejects(runnerFor(dir).migrate(), /V0003__broken.sql failed/);
    const [row] = await query("SELECT success FROM schema_migrations WHERE script = 'V0003__broken.sql'");
    assert.equal(row.success, 0);
    const status = await runnerFor(dir).status();
    assert.equal(status.find((entry) => entry.script === 'V0003__broken.sql').state, 'failed');
  });

  it('retries a failed migration once it is fixed', async () => {
    await writeFile(join(dir, 'migrations', 'V0003__broken.sql'), 'CREATE TABLE broken (id INT PRIMARY KEY);');
    assert.deepEqual(await runnerFor(dir).migrate(), ['V0003__broken.sql']);
  });

  it('creates the next versioned file name', async () => {
    const file = await MigrationRunner.createVersioned(dir, 'Add Orders Index');
    assert.match(file, /V0004__add_orders_index\.sql$/);
  });

  it('rejects routine files whose name does not match the routine', async () => {
    const other = await scratch();
    await writeFile(join(other, 'routines', 'R__sp_a.sql'), 'CREATE PROCEDURE sp_b() SELECT 1');
    await assert.rejects(runnerFor(other).migrate(), /defines sp_b, expected sp_a/);
    await rm(other, { recursive: true, force: true });
  });
});
