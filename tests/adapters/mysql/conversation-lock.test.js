import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { createMysqlWorld } from '../../support/mysql-world.js';

describe('MySQL conversation lock under load', () => {
  let world;

  before(async () => {
    world = await createMysqlWorld({ poolSize: 2 });
  });

  after(async () => {
    await world.close();
  });

  it('does not deadlock when there are more busy conversations than pooled connections', async () => {
    const conversations = [];
    for (let index = 0; index < 6; index += 1) {
      const customer = await world.customers.upsertByChannel('api', `load-${index}`);
      conversations.push(await world.conversations.getOrCreate(customer.id));
    }
    const work = conversations.map((conversation) => world.conversations.withLock(conversation.id, async () => {
      await sleep(20);
      await world.messages.append(conversation.id, { role: 'user', content: 'hola' });
      return conversation.id;
    }));
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('bloqueo: las conversaciones no terminaron')), 5000);
    });
    try {
      const done = await Promise.race([Promise.all(work), deadline]);
      assert.equal(done.length, 6);
    } finally {
      clearTimeout(timer);
    }
  });
});
