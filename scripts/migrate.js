import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { loadConfig } from '../src/main/config.js';
import { MigrationRunner } from '../src/shared/adapters/outbound/mysql/migration-runner.js';
import { createPinoLogger } from '../src/shared/adapters/outbound/pino.logger.js';

const [command = 'up', ...args] = process.argv.slice(2);
const logger = createPinoLogger({ level: process.env.LOG_LEVEL ?? 'info', name: 'migrate' });

async function main() {
  if (command === 'new') {
    const config = loadConfig(['mysql'], { MYSQL_HOST: 'unused', MYSQL_DATABASE: 'unused', MYSQL_USER: 'unused', MYSQL_PASSWORD: 'unused', ...process.env });
    const file = await MigrationRunner.createVersioned(join(fileURLToPath(new URL('../db/', import.meta.url)), config.mysql.driver), args.join('_'));
    logger.info({ file }, 'migration created');
    return;
  }
  const { mysql, migrations } = loadConfig(['mysql', 'migrations']);
  const runner = new MigrationRunner({
    connectionOptions: { host: mysql.host, port: mysql.port, user: migrations.user, password: migrations.password, allowPublicKeyRetrieval: mysql.allowPublicKeyRetrieval },
    database: mysql.database,
    baseDir: fileURLToPath(new URL(`../db/${mysql.driver}/`, import.meta.url)),
    logger
  });
  if (command === 'status') {
    const rows = await runner.status();
    console.table(rows);
    return;
  }
  if (command === 'up') {
    await runner.migrate();
    if (mysql.user !== migrations.user) {
      await runner.ensureAppUser({ user: mysql.user, password: mysql.password });
    }
    return;
  }
  throw new Error(`Unknown command "${command}". Use up, status or new <name>.`);
}

main().catch((error) => {
  logger.fatal({ err: error }, 'migration failed');
  process.exitCode = 1;
});
