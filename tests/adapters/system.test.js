import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SystemClock } from '../../src/shared/adapters/outbound/lima.clock.js';
import { createPinoLogger } from '../../src/shared/adapters/outbound/pino.logger.js';
import { createContainer } from '../../src/composition/container.js';
import { loadConfig } from '../../src/main/config.js';
import { ClockPort } from '../../src/shared/application/ports/outbound/clock.port.js';

describe('SystemClock', () => {
  it('convierte la hora UTC a la hora de Lima', () => {
    const clock = ClockPort.assert(new SystemClock());
    assert.deepEqual(clock.businessLocal(new Date('2026-12-14T02:30:00Z')), { dateTime: '2026-12-13 21:30:00', date: '2026-12-13', time: '21:30' });
  });
});

describe('Logger', () => {
  it('oculta tokens y datos personales', () => {
    const lines = [];
    const logger = createPinoLogger({ destination: { write: (line) => lines.push(line) } });
    logger.info({ contact: { phone: '987654321', address: 'Av. Lima 1', fullName: 'Ana' }, meta: { accessToken: 'secreto' } }, 'prueba');
    assert.doesNotMatch(lines[0], /987654321|Av\. Lima|secreto|Ana"/);
    assert.match(lines[0], /\[redacted\]/);
  });
});

describe('createContainer', () => {
  it('arma la aplicación con los drivers configurados y comprueba las dependencias', async () => {
    const container = createContainer(loadConfig(), { logger: createPinoLogger({ level: 'silent' }) });
    try {
      assert.ok(container.channelSender);
      assert.equal(typeof container.processIncomingMessage.execute, 'function');
      await container.readiness.mysql();
      await container.readiness.qdrant();
    } finally {
      await container.close();
    }
  });

  it('toma del entorno el tamaño de cada pool', () => {
    const { mysql } = loadConfig(['mysql'], { ...process.env, MYSQL_POOL_SIZE: '7', MYSQL_LOCK_POOL_SIZE: '45' });
    assert.deepEqual([mysql.poolSize, mysql.lockPoolSize], [7, 45]);
  });

  it('rechaza un driver desconocido', () => {
    const config = loadConfig();
    assert.throws(() => createContainer({ ...config, mysql: { ...config.mysql, driver: 'oracle' } }, { logger: createPinoLogger({ level: 'silent' }) }), /Driver de base de datos no soportado/);
  });
});
