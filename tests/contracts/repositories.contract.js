import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { ConversationState } from '../../src/features/conversation/domain/conversation-state.js';
import { OrderDraft } from '../../src/features/orders/domain/order.js';
import { InsufficientStockError, DomainError } from '../../src/shared/domain/errors.js';
import { ProductRepositoryPort } from '../../src/features/catalog/application/ports/outbound/product-repository.port.js';
import { OrderRepositoryPort } from '../../src/features/orders/application/ports/outbound/order-repository.port.js';
import { CustomerRepositoryPort } from '../../src/features/customers/application/ports/outbound/customer-repository.port.js';
import { ConversationRepositoryPort } from '../../src/features/conversation/application/ports/outbound/conversation-repository.port.js';
import { MessageRepositoryPort } from '../../src/features/conversation/application/ports/outbound/message-repository.port.js';
import { ProcessedEventRepositoryPort } from '../../src/features/channels/messenger/application/ports/outbound/processed-event-repository.port.js';
import { PendingQuestionRepositoryPort } from '../../src/features/knowledge/application/ports/outbound/pending-question-repository.port.js';
import { FaqRepositoryPort } from '../../src/features/knowledge/application/ports/outbound/faq-repository.port.js';
import { BusinessCalendarPort } from '../../src/shared/application/ports/outbound/business-calendar.port.js';

const contact = { fullName: 'Ana Pérez', phone: '987654321', address: 'Av. Lima 123, Lima' };

export function repositoryContracts(name, createWorld) {
  describe(`${name} repositories contract`, () => {
    let world;

    beforeEach(async () => {
      world = await createWorld();
    });

    afterEach(async () => {
      await world.close();
    });

    it('implements every outbound port', () => {
      ProductRepositoryPort.assert(world.products);
      OrderRepositoryPort.assert(world.orders);
      CustomerRepositoryPort.assert(world.customers);
      ConversationRepositoryPort.assert(world.conversations);
      MessageRepositoryPort.assert(world.messages);
      ProcessedEventRepositoryPort.assert(world.processedEvents);
      PendingQuestionRepositoryPort.assert(world.pendingQuestions);
      FaqRepositoryPort.assert(world.faqs);
      BusinessCalendarPort.assert(world.calendar);
    });

    describe('ProductRepository', () => {
      it('lists the active catalog with prices in cents', async () => {
        const products = await world.products.listActive();
        assert.equal(products.length, 10);
        assert.deepEqual(
          { id: products[0].id, sku: products[0].sku, priceCents: products[0].priceCents, stock: products[0].stock, unit: products[0].unit },
          { id: 1, sku: 'CEM-PORT-I-42', priceCents: 2850, stock: 10, unit: 'bolsa' }
        );
        assert.match(products[0].contentHash, /^[0-9a-f]{64}$/);
      });

      it('checks availability merging repeated products and flagging unknown ones', async () => {
        const lines = await world.products.checkAvailability([
          { productId: 1, quantity: 2 },
          { productId: 9, quantity: 3 },
          { productId: 1, quantity: 1 },
          { productId: 999, quantity: 1 }
        ]);
        assert.deepEqual(lines.map(({ productId, requested, stock, found, available, missing }) => ({ productId, requested, stock, found, available, missing })), [
          { productId: 1, requested: 3, stock: 10, found: true, available: true, missing: 0 },
          { productId: 9, requested: 3, stock: 1, found: true, available: false, missing: 2 },
          { productId: 999, requested: 1, stock: 0, found: false, available: false, missing: 1 }
        ]);
        assert.equal(lines[1].priceCents, 1150);
      });

      it('searches products by text', async () => {
        const [first] = await world.products.search('cemento para estructuras', 3);
        assert.equal(first.sku, 'CEM-PORT-I-42');
      });
    });

    describe('CustomerRepository', () => {
      it('upserts by channel without duplicating', async () => {
        const first = await world.customers.upsertByChannel('messenger', 'psid-1');
        const second = await world.customers.upsertByChannel('messenger', 'psid-1');
        const other = await world.customers.upsertByChannel('api', 'psid-1');
        assert.equal(first.id, second.id);
        assert.notEqual(first.id, other.id);
        assert.deepEqual(first.contact, { fullName: null, phone: null, address: null });
      });

      it('updates contact details keeping the ones not provided', async () => {
        const customer = await world.customers.upsertByChannel('api', 'contact');
        await world.customers.updateContact(customer.id, { fullName: 'Ana Pérez', phone: '987654321', address: null });
        const updated = await world.customers.updateContact(customer.id, { fullName: null, phone: null, address: 'Av. Lima 123' });
        assert.deepEqual(updated.contact, { fullName: 'Ana Pérez', phone: '987654321', address: 'Av. Lima 123' });
      });

      it('reports first contact until the assistant answers', async () => {
        const customer = await world.customers.upsertByChannel('api', 'first');
        const conversation = await world.conversations.getOrCreate(customer.id);
        assert.equal(await world.customers.isFirstContact(customer.id), true);
        await world.messages.append(conversation.id, { role: 'user', content: 'hola' });
        assert.equal(await world.customers.isFirstContact(customer.id), true);
        await world.messages.append(conversation.id, { role: 'assistant', content: 'Hola, ¿en qué puedo ayudarte hoy?' });
        assert.equal(await world.customers.isFirstContact(customer.id), false);
      });
    });

    describe('ConversationRepository', () => {
      it('gets or creates one conversation per customer with an empty state', async () => {
        const customer = await world.customers.upsertByChannel('api', 'conv');
        const first = await world.conversations.getOrCreate(customer.id);
        const second = await world.conversations.getOrCreate(customer.id);
        assert.equal(first.id, second.id);
        assert.ok(first.state instanceof ConversationState);
        assert.equal(first.state.draft.isEmpty, true);
      });

      it('persists the state round trip', async () => {
        const customer = await world.customers.upsertByChannel('api', 'state');
        const conversation = await world.conversations.getOrCreate(customer.id);
        const draft = OrderDraft.empty().addItem({ productId: 1, sku: 'CEM-PORT-I-42', name: 'Cemento', unit: 'bolsa', unitPriceCents: 2850, quantity: 2 });
        await world.conversations.saveState(conversation.id, conversation.state.withDraft(draft).withContact({ fullName: 'Ana Pérez' }));
        const reloaded = await world.conversations.getOrCreate(customer.id);
        assert.equal(reloaded.state.draft.totalCents, 5700);
        assert.equal(reloaded.state.contact.fullName, 'Ana Pérez');
        assert.deepEqual(reloaded.state.missingContactFields(), ['phone', 'address']);
      });

      it('serializes work on the same conversation', async () => {
        const customer = await world.customers.upsertByChannel('api', 'lock');
        const conversation = await world.conversations.getOrCreate(customer.id);
        const events = [];
        const job = (label, delay) => world.conversations.withLock(conversation.id, async () => {
          events.push(`${label}:start`);
          await sleep(delay);
          events.push(`${label}:end`);
          return label;
        });
        const results = await Promise.all([job('a', 80), sleep(10).then(() => job('b', 5))]);
        assert.deepEqual(results, ['a', 'b']);
        assert.deepEqual(events, ['a:start', 'a:end', 'b:start', 'b:end']);
      });

      it('releases the lock when the work fails', async () => {
        const customer = await world.customers.upsertByChannel('api', 'lock-error');
        const conversation = await world.conversations.getOrCreate(customer.id);
        await assert.rejects(world.conversations.withLock(conversation.id, async () => {
          throw new Error('fallo simulado');
        }), /fallo simulado/);
        assert.equal(await world.conversations.withLock(conversation.id, async () => 'free', { timeoutSeconds: 1 }), 'free');
      });
    });

    describe('MessageRepository', () => {
      it('appends messages and returns the most recent ones in chronological order', async () => {
        const customer = await world.customers.upsertByChannel('api', 'history');
        const conversation = await world.conversations.getOrCreate(customer.id);
        await world.messages.append(conversation.id, { role: 'user', content: 'uno' });
        await world.messages.append(conversation.id, { role: 'tool', content: '{"ok":true}', toolName: 'search_knowledge', toolPayload: { query: 'horario' } });
        await world.messages.append(conversation.id, { role: 'assistant', content: 'tres', tokens: 12 });
        const recent = await world.messages.recent(conversation.id, 2);
        assert.deepEqual(recent.map((message) => message.content), ['{"ok":true}', 'tres']);
        assert.deepEqual(recent[0].toolPayload, { query: 'horario' });
        assert.equal(recent[0].toolName, 'search_knowledge');
        assert.ok(recent[1].createdAt instanceof Date);
        const byCustomer = await world.messages.listByCustomer('api', 'history', 10);
        assert.equal(byCustomer.length, 3);
        assert.deepEqual(await world.messages.listByCustomer('api', 'nobody', 10), []);
      });
    });

    describe('OrderRepository', () => {
      it('creates an order, freezes prices and discounts stock', async () => {
        const customer = await world.customers.upsertByChannel('api', 'buyer');
        const order = await world.orders.create({ customerId: customer.id, contact, items: [{ productId: 1, quantity: 2 }, { productId: 10, quantity: 1 }] });
        assert.match(order.code, /^PED-\d{6}-[0-9A-F]{4}$/);
        assert.equal(order.status, 'confirmed');
        assert.equal(order.totalCents, 6490);
        assert.deepEqual(order.items.map(({ productId, quantity, unitPriceCents, subtotalCents }) => ({ productId, quantity, unitPriceCents, subtotalCents })), [
          { productId: 1, quantity: 2, unitPriceCents: 2850, subtotalCents: 5700 },
          { productId: 10, quantity: 1, unitPriceCents: 790, subtotalCents: 790 }
        ]);
        const [cement] = await world.products.checkAvailability([{ productId: 1, quantity: 1 }]);
        assert.equal(cement.stock, 8);
        const found = await world.orders.findByCode(order.code);
        assert.equal(found.id, order.id);
        assert.equal(found.contact.phone, '987654321');
        assert.equal(await world.orders.findByCode('PED-000000-0000'), null);
        const [latest] = await world.orders.listByCustomer(customer.id, 5);
        assert.equal(latest.code, order.code);
      });

      it('rejects an order without stock and leaves stock untouched', async () => {
        const customer = await world.customers.upsertByChannel('api', 'greedy');
        await assert.rejects(
          world.orders.create({ customerId: customer.id, contact, items: [{ productId: 2, quantity: 1 }, { productId: 9, quantity: 5 }] }),
          (error) => {
            assert.ok(error instanceof InsufficientStockError);
            const gloves = error.details.lines.find((line) => line.productId === 9);
            assert.equal(gloves.missing, 4);
            return true;
          }
        );
        const [rebar] = await world.products.checkAvailability([{ productId: 2, quantity: 1 }]);
        assert.equal(rebar.stock, 10);
      });

      it('rejects orders without contact details', async () => {
        const customer = await world.customers.upsertByChannel('api', 'anonymous');
        await assert.rejects(
          world.orders.create({ customerId: customer.id, contact: { ...contact, phone: null }, items: [{ productId: 1, quantity: 1 }] }),
          (error) => error instanceof DomainError && error.code === 'MISSING_CUSTOMER_DETAILS'
        );
      });
    });

    describe('ProcessedEventRepository', () => {
      it('marks an event as processed only once', async () => {
        assert.equal(await world.processedEvents.markProcessed('mid.contract'), true);
        assert.equal(await world.processedEvents.markProcessed('mid.contract'), false);
      });
    });

    describe('PendingQuestionRepository', () => {
      it('stores unanswered questions and lists them by status', async () => {
        const customer = await world.customers.upsertByChannel('messenger', 'curious');
        const conversation = await world.conversations.getOrCreate(customer.id);
        const pending = await world.pendingQuestions.add(conversation.id, '  ¿Cuál es el RUC?  ');
        assert.equal(pending.status, 'pending');
        assert.equal(pending.question, '¿Cuál es el RUC?');
        assert.equal(pending.customerId, customer.id);
        const [listed] = await world.pendingQuestions.list({ status: 'pending', limit: 10 });
        assert.equal(listed.id, pending.id);
        assert.equal(listed.externalId, 'curious');
        assert.deepEqual(await world.pendingQuestions.list({ status: 'answered', limit: 10 }), []);
      });
    });

    describe('FaqRepository', () => {
      it('lists the 11 FAQs and searches them by text', async () => {
        const faqs = await world.faqs.listActive();
        assert.equal(faqs.length, 11);
        assert.match(faqs[0].contentHash, /^[0-9a-f]{64}$/);
        const [first] = await world.faqs.search('domingos feriados', 3);
        assert.match(first.question, /domingos/);
      });
    });

    describe('BusinessCalendar', () => {
      it('knows opening hours, Sundays and holidays', async () => {
        assert.deepEqual(await world.calendar.status('2026-12-14 10:00:00'), { isOpen: true, nextOpening: '2026-12-14 10:00:00' });
        assert.deepEqual(await world.calendar.status('2026-12-14 18:00:00'), { isOpen: false, nextOpening: '2026-12-15 08:00:00' });
        assert.deepEqual(await world.calendar.status('2026-12-13 10:00:00'), { isOpen: false, nextOpening: '2026-12-14 08:00:00' });
        assert.deepEqual(await world.calendar.status('2026-12-07 19:00:00'), { isOpen: false, nextOpening: '2026-12-10 08:00:00' });
        assert.deepEqual(await world.calendar.status('2026-12-14 06:30:00'), { isOpen: false, nextOpening: '2026-12-14 08:00:00' });
      });
    });
  });
}
