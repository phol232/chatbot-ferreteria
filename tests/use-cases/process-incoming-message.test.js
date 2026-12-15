import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { createHarness } from '../support/harness.js';
import { llmResponse, recordingLogger, toolCall } from '../support/fakes.js';
import { GREETING, NO_INFORMATION, TECHNICAL_ISSUE, WELCOME_BACK } from '../../src/features/conversation/domain/phrases.js';
import { MESSAGE_KINDS } from '../../src/features/conversation/domain/message-kind.js';

const user = { channel: 'api', externalId: 'cliente-1' };

function send(app, text, extra = {}) {
  return app.processIncomingMessage.execute({ ...user, text, ...extra });
}

async function storedMessages(world) {
  return world.messages.listByCustomer(user.channel, user.externalId, 100);
}

describe('ProcessIncomingMessage: greeting', () => {
  it('greets with the exact phrase only on the first contact', async () => {
    const { app, llmClient } = await createHarness({ steps: [{ text: GREETING }, { text: '¡Hola! Cuéntame qué necesitas.' }] });
    const first = await send(app, 'hola');
    assert.equal(first.reply, GREETING);
    assert.equal(first.firstContact, true);
    assert.match(llmClient.requests[0].instructions, /Primer contacto con este cliente: sí/);
    const second = await send(app, 'hola otra vez');
    assert.equal(second.firstContact, false);
    assert.doesNotMatch(second.reply, /^Hola, ¿en qué puedo ayudarte hoy\?/);
    assert.match(llmClient.requests[1].instructions, /Primer contacto con este cliente: no/);
  });

  it('prepends the greeting when the model forgets it on the first contact', async () => {
    const { app } = await createHarness({ steps: [{ toolCalls: [toolCall('search_knowledge', { query: '¿Atienden los domingos?' })] }, { text: 'No atendemos domingos ni feriados.' }] });
    const { reply } = await send(app, '¿atienden domingos?');
    assert.equal(reply, `${GREETING}\n\nNo atendemos domingos ni feriados.`);
  });

  it('answers the Messenger Get Started button deterministically', async () => {
    const { app, llmClient } = await createHarness();
    assert.equal((await send(app, '', { kind: MESSAGE_KINDS.GET_STARTED })).reply, GREETING);
    assert.equal((await send(app, '', { kind: MESSAGE_KINDS.GET_STARTED })).reply, WELCOME_BACK);
    assert.equal(llmClient.requests.length, 0);
  });

  it('replies kindly to non text messages', async () => {
    const { app } = await createHarness();
    const { reply } = await send(app, '', { kind: MESSAGE_KINDS.UNSUPPORTED });
    assert.match(reply, /^Hola, ¿en qué puedo ayudarte hoy\?\n\nPor ahora solo puedo leer mensajes de texto/);
  });
});

describe('ProcessIncomingMessage: knowledge', () => {
  it('lets the model decide to search and answers with the FAQ', async () => {
    const { app, llmClient } = await createHarness({
      steps: [{ text: GREETING }, { toolCalls: [toolCall('search_knowledge', { query: '¿Qué métodos de pago aceptan?' })] }, { text: 'Aceptamos transferencias, Yape y Plin.' }]
    });
    await send(app, 'hola');
    const { reply, toolsUsed } = await send(app, '¿cómo puedo pagar?');
    assert.equal(reply, 'Aceptamos transferencias, Yape y Plin.');
    assert.deepEqual(toolsUsed, ['search_knowledge']);
    const [result] = llmClient.lastToolResults();
    assert.equal(result.found, true);
    assert.match(result.results[0].answer, /Yape/);
  });

  it('registers the unanswered question through the tool', async () => {
    const { app, world } = await createHarness({
      steps: [
        { toolCalls: [toolCall('search_knowledge', { query: '¿Cuál es el RUC de la ferretería?' })] },
        { toolCalls: [toolCall('register_unanswered_question', { question: '¿Cuál es el RUC de la ferretería?' })] },
        { text: `${GREETING}\n\n${NO_INFORMATION}` }
      ]
    });
    const { reply } = await send(app, '¿cuál es el RUC?');
    assert.match(reply, /Por ahora no cuento con la información/);
    const pending = await world.pendingQuestions.list({ status: 'pending' });
    assert.deepEqual(pending.map((row) => row.question), ['¿Cuál es el RUC de la ferretería?']);
  });

  it('registers the unanswered question by guard when the model forgets the tool', async () => {
    const { app, world } = await createHarness({ steps: [{ text: GREETING }, { toolCalls: [toolCall('search_knowledge', { query: '¿Tienen estacionamiento?' })] }, { text: NO_INFORMATION }] });
    await send(app, 'hola');
    await send(app, '¿tienen estacionamiento?');
    const pending = await world.pendingQuestions.list({ status: 'pending' });
    assert.deepEqual(pending.map((row) => row.question), ['¿tienen estacionamiento?']);
  });
});

describe('ProcessIncomingMessage: orders', () => {
  it('takes a multi product order across turns and registers it after explicit confirmation', async () => {
    const { app, world, llmClient } = await createHarness({
      steps: [
        { toolCalls: [toolCall('check_product_availability', { items: [{ query: 'cemento', quantity: 2 }, { query: 'foco led', quantity: 3 }] })] },
        { toolCalls: [toolCall('set_order_items', { items: [{ product_id: 1, quantity: 2 }, { product_id: 10, quantity: 3 }] })] },
        { text: `${GREETING}\n\nTu pedido: ... Total: S/ 80.70. ¿Me das tu nombre, celular y dirección?` },
        { toolCalls: [toolCall('save_customer_details', { full_name: 'Ana Pérez', phone: '+51 987 654 321', address: 'Av. Lima 123, Lima' })] },
        { text: 'Resumen final ... ¿Confirmas tu pedido?' },
        { toolCalls: [toolCall('create_order', { confirmed_by_customer: true })] },
        { text: 'Listo, tu pedido quedó registrado.' }
      ]
    });

    await send(app, 'quiero 2 bolsas de cemento y 3 focos led');
    const draft = llmClient.lastToolResult();
    assert.equal(draft.order.total, 'S/ 80.70');
    assert.deepEqual(draft.missingCustomerFields, ['fullName', 'phone', 'address']);

    await send(app, 'Ana Pérez, 987654321, Av. Lima 123, Lima');
    assert.match(llmClient.requests.at(-1).instructions, /celular: 987654321/);

    await send(app, 'sí, confirmo');
    const created = llmClient.lastToolResult();
    assert.equal(created.ok, true);
    assert.equal(created.order.code, undefined);
    assert.match(created.payment.instructions, /captura/);
    assert.equal(created.order.total, 'S/ 80.70');
    assert.equal(created.attention.isOpen, true);

    const order = await world.orders.findByCode(world.store.orders[0].code);
    assert.equal(order.totalCents, 8070);
    assert.deepEqual(order.contact, { fullName: 'Ana Pérez', phone: '987654321', address: 'Av. Lima 123, Lima' });
    const [cement, bulbs] = await world.products.checkAvailability([{ productId: 1, quantity: 1 }, { productId: 10, quantity: 1 }]);
    assert.deepEqual([cement.stock, bulbs.stock], [8, 1]);

    const conversation = await world.conversations.getOrCreate(order.customerId);
    assert.equal(conversation.state.draft.isEmpty, true);
    assert.equal(conversation.state.lastOrderCode, order.code);
    const customer = await world.customers.upsertByChannel(user.channel, user.externalId);
    assert.equal(customer.contact.phone, '987654321');

    const history = await storedMessages(world);
    assert.deepEqual(history.filter((message) => message.role === 'tool').map((message) => message.toolName), [
      'check_product_availability', 'set_order_items', 'save_customer_details', 'create_order'
    ]);
    assert.equal(history.filter((message) => message.role === 'user').length, 3);
  });

  it('refuses to create the order without explicit confirmation', async () => {
    const { app, world, llmClient } = await createHarness({
      steps: [
        { toolCalls: [toolCall('set_order_items', { items: [{ product_id: 1, quantity: 1 }] }), toolCall('save_customer_details', { full_name: 'Luis Rojas', phone: '912345678', address: 'Jr. Cusco 45, Lima' })] },
        { toolCalls: [toolCall('create_order', { confirmed_by_customer: false })] },
        { text: '¿Confirmas tu pedido?' }
      ]
    });
    await send(app, 'mándame 1 cemento, soy Luis Rojas 912345678 Jr. Cusco 45');
    const result = llmClient.lastToolResult();
    assert.equal(result.error.code, 'CONFIRMATION_REQUIRED');
    assert.equal(world.store.orders.length, 0);
  });

  it('reports insufficient stock without touching the draft', async () => {
    const { app, llmClient, world } = await createHarness({
      steps: [{ toolCalls: [toolCall('set_order_items', { items: [{ product_id: 9, quantity: 3 }] })] }, { text: 'Solo queda 1 par.' }]
    });
    await send(app, '3 pares de guantes');
    const [result] = llmClient.lastToolResults();
    assert.equal(result.error.code, 'INSUFFICIENT_STOCK');
    assert.deepEqual(result.error.details.lines.map((line) => [line.productId, line.stock]), [[9, 1]]);
    const conversation = await world.conversations.getOrCreate(1);
    assert.equal(conversation.state.draft.isEmpty, true);
  });

  it('asks to fix an invalid phone number', async () => {
    const { app, llmClient } = await createHarness({
      steps: [{ toolCalls: [toolCall('save_customer_details', { full_name: 'Ana Pérez', phone: '12345', address: null })] }, { text: 'El celular no es válido.' }]
    });
    await send(app, 'Ana Pérez 12345');
    const [result] = llmClient.lastToolResults();
    assert.equal(result.error.code, 'VALIDATION_ERROR');
    assert.ok('phone' in result.error.details);
  });

  it('tells when an order placed out of hours will be attended', async () => {
    const { app, llmClient } = await createHarness({
      now: '2026-12-13 20:00:00',
      steps: [
        { toolCalls: [toolCall('set_order_items', { items: [{ product_id: 7, quantity: 1 }] }), toolCall('save_customer_details', { full_name: 'Ana Pérez', phone: '987654321', address: 'Av. Lima 123' })] },
        { toolCalls: [toolCall('create_order', { confirmed_by_customer: true })] },
        { text: 'Registrado.' }
      ]
    });
    await send(app, 'una cinta métrica, confirmo, Ana Pérez 987654321 Av. Lima 123');
    assert.match(llmClient.requests[0].instructions, /Estado de la tienda en este momento: cerrada \(vuelve a atender el lunes, 14 de diciembre a partir de las 8:00 a\. m\.\)/);
    const result = llmClient.lastToolResult();
    assert.deepEqual(result.attention, { isOpen: false, nextOpening: '2026-12-14 08:00:00', message: 'La tienda está cerrada; tu pedido se preparará el lunes, 14 de diciembre a partir de las 8:00 a. m.' });
  });
});

describe('ProcessIncomingMessage: catálogo y pedidos previos', () => {
  it('entrega los 10 productos con precio y disponibilidad', async () => {
    const { app, llmClient, world } = await createHarness({ steps: [{ toolCalls: [toolCall('list_catalog', {})] }, { text: 'lista' }] });
    world.store.products.find((product) => product.id === 9).stock = 0;
    await send(app, 'dime todos los productos');
    const { products } = llmClient.lastToolResult();
    assert.equal(products.length, 10);
    assert.deepEqual([products[0].price, products[0].inStock, products[8].inStock], ['S/ 28.50', true, false]);
  });

  it('vacía el pedido en curso', async () => {
    const { app, world } = await createHarness({
      steps: [{ toolCalls: [toolCall('set_order_items', { items: [{ product_id: 1, quantity: 1 }] })] }, { text: 'ok' }, { toolCalls: [toolCall('clear_order', {})] }, { text: 'listo' }]
    });
    await send(app, '1 cemento');
    await send(app, 'ya no quiero nada');
    assert.equal((await world.conversations.getOrCreate(1)).state.draft.isEmpty, true);
  });

  it('muestra solo los pedidos del propio cliente', async () => {
    const { app, world, llmClient } = await createHarness({ steps: [{ toolCalls: [toolCall('get_my_orders', {})] }, { text: 'ok' }] });
    const contact = { fullName: 'Ana Pérez', phone: '987654321', address: 'Av. Lima 123' };
    const other = await world.customers.upsertByChannel('api', 'otro');
    await world.orders.create({ customerId: other.id, contact, items: [{ productId: 2, quantity: 1 }] });
    const me = await world.customers.upsertByChannel(user.channel, user.externalId);
    const mine = await world.orders.create({ customerId: me.id, contact, items: [{ productId: 1, quantity: 2 }] });
    await send(app, '¿cómo va mi pedido?');
    const { orders } = llmClient.lastToolResult();
    assert.deepEqual(orders.map((order) => [order.code, order.status, order.total]), [[mine.code, 'en proceso, esperando tu pago', 'S/ 57.00']]);
  });
});

describe('ProcessIncomingMessage: latencia', () => {
  it('registra los tiempos del modelo y de cada herramienta sin exponer el mensaje', async () => {
    const logger = recordingLogger();
    const { app } = await createHarness({ logger, steps: [{ toolCalls: [toolCall('list_catalog', {})], delayMs: 20 }, { text: 'lista' }] });
    const result = await send(app, 'dime todos los productos');
    const entry = logger.entries.find((item) => item.msg === 'mensaje procesado');
    assert.ok(entry.data.totalMs >= entry.data.modelMs && entry.data.modelMs >= 15);
    assert.equal(entry.data.modelCalls, 2);
    assert.deepEqual(entry.data.tools.map((tool) => tool.name), ['list_catalog']);
    assert.doesNotMatch(JSON.stringify(entry.data), /dime todos/);
    assert.equal(result.timings, undefined);
  });
});

describe('ProcessIncomingMessage: resilience and context', () => {
  it('answers with a courtesy message when the model fails', async () => {
    const { app, world } = await createHarness({ steps: [new Error('OpenAI caído')] });
    const result = await send(app, 'hola');
    assert.equal(result.reply, `${GREETING}\n\n${TECHNICAL_ISSUE}`);
    assert.equal(result.fallback, true);
    const history = await storedMessages(world);
    assert.deepEqual(history.map((message) => message.role), ['user', 'assistant']);
  });

  it('sends previous user and assistant turns as history, without tool messages', async () => {
    const { app, llmClient } = await createHarness({
      steps: [{ toolCalls: [toolCall('search_knowledge', { query: 'horario' })] }, { text: `${GREETING}\n\nDe lunes a sábado.` }, { text: 'De nada.' }]
    });
    await send(app, '¿horario?');
    await send(app, 'gracias');
    const { input } = llmClient.requests.at(-1);
    assert.deepEqual(input.map((item) => `${item.role}:${item.content}`), [
      'user:¿horario?',
      `assistant:${GREETING}\n\nDe lunes a sábado.`,
      'user:gracias'
    ]);
  });

  it('processes simultaneous messages of the same customer in order', async () => {
    const order = [];
    const slow = async (request) => {
      order.push(`start:${request.input.at(-1).content}`);
      await sleep(60);
      order.push(`end:${request.input.at(-1).content}`);
      return llmResponse({ text: `ok ${request.input.at(-1).content}` });
    };
    const { app } = await createHarness({ steps: [slow, slow] });
    const results = await Promise.all([send(app, 'uno'), sleep(5).then(() => send(app, 'dos'))]);
    assert.deepEqual(order, ['start:uno', 'end:uno', 'start:dos', 'end:dos']);
    assert.equal(results[0].firstContact, true);
    assert.equal(results[1].firstContact, false);
  });
});
