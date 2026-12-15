import { createHash, randomUUID } from 'node:crypto';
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
import { InboundEventRepositoryPort } from '../../src/features/channels/messenger/application/ports/outbound/inbound-event-repository.port.js';
import { ReturnRepositoryPort } from '../../src/features/returns/application/ports/outbound/return-repository.port.js';
import { NotificationRepositoryPort } from '../../src/features/notifications/application/ports/outbound/notification-repository.port.js';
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
      InboundEventRepositoryPort.assert(world.inboundEvents);
      ReturnRepositoryPort.assert(world.returns);
      NotificationRepositoryPort.assert(world.notifications);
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
        assert.equal(reloaded.state.draftId, (await world.conversations.getOrCreate(customer.id)).state.draftId);
        assert.match(reloaded.state.draftId, /^[0-9a-f-]{36}$/);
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
        assert.equal(order.status, 'pending_payment');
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

    describe('InboundEventRepository', () => {
      it('encola una vez, respeta el orden por cliente y reintenta', async () => {
        const inbox = world.inboundEvents;
        const event = (eventId, senderId) => ({ eventId, senderId, kind: 'text', text: eventId });
        assert.equal(await inbox.enqueue(event('mid.a1', 'a')), true);
        assert.equal(await inbox.enqueue(event('mid.a1', 'a')), false);
        await inbox.enqueue(event('mid.a2', 'a'));
        await inbox.enqueue(event('mid.b1', 'b'));
        const first = await inbox.claim({ leaseSeconds: 60 });
        const second = await inbox.claim({ leaseSeconds: 60 });
        assert.deepEqual([first.eventId, second.eventId], ['mid.a1', 'mid.b1']);
        assert.equal(await inbox.claim({ leaseSeconds: 60 }), null);
        await inbox.saveReply(first.id, 'respuesta guardada');
        await inbox.fail(first.id, { error: 'sin red', retrySeconds: 0, maxAttempts: 5 });
        const retried = await inbox.claim({ leaseSeconds: 60 });
        assert.deepEqual([retried.eventId, retried.reply, retried.attempts], ['mid.a1', 'respuesta guardada', 2]);
        await inbox.complete(retried.id);
        await inbox.complete(second.id);
        const next = await inbox.claim({ leaseSeconds: 60 });
        assert.equal(next.eventId, 'mid.a2');
        await inbox.complete(next.id);
      });
    });

    describe('Ciclo del pedido', () => {
      const proof = (seed) => ({ mimeType: 'image/png', base64: Buffer.from(seed).toString('base64'), sha256: createHash('sha256').update(seed).digest('hex') });
      const stockOf = async (productId) => (await world.products.checkAvailability([{ productId, quantity: 1 }]))[0].stock;
      const place = async (externalId, extra = {}) => {
        const customer = await world.customers.upsertByChannel('messenger', externalId);
        const conversation = await world.conversations.getOrCreate(customer.id);
        const order = await world.orders.create({ customerId: customer.id, conversationId: conversation.id, contact, items: [{ productId: 2, quantity: 2 }], ...extra });
        return { customer, conversation, order };
      };

      it('no duplica el pedido al repetir el mismo borrador y encola los avisos con el código', async () => {
        const draftId = randomUUID();
        const before = await stockOf(2);
        const notifications = [{ channel: 'messenger', recipient: 'psid-idempotent', subject: null, body: 'Código {{code}}' }];
        const { customer, conversation, order } = await place('idempotent', { draftId, notifications });
        const again = await world.orders.create({ customerId: customer.id, conversationId: conversation.id, draftId, contact, items: [{ productId: 2, quantity: 2 }], notifications });
        assert.equal(again.code, order.code);
        assert.equal(await stockOf(2), before - 2);
        assert.equal((await world.conversations.getOrCreate(customer.id)).state.lastOrderCode, order.code);
        const sent = await world.notifications.claim({ channels: ['messenger'], leaseSeconds: 60 });
        assert.deepEqual([sent.recipient, sent.body], ['psid-idempotent', `Código ${order.code}`]);
        await world.notifications.complete(sent.id);
        assert.equal(await world.notifications.claim({ channels: ['messenger'], leaseSeconds: 60 }), null);
        await world.orders.cancel({ code: order.code, customerId: customer.id });
      });

      it('rechaza el pedido si el total cambió desde el resumen', async () => {
        const before = await stockOf(2);
        await assert.rejects(place('stale-price', { expectedTotalCents: 1 }), (error) => error.code === 'PRICE_CHANGED');
        assert.equal(await stockOf(2), before);
      });

      it('cancela una sola vez y repone el stock', async () => {
        const before = await stockOf(2);
        const { customer, order } = await place('canceller');
        await world.orders.cancel({ code: order.code, customerId: customer.id });
        await world.orders.cancel({ code: order.code, customerId: customer.id });
        assert.equal(await stockOf(2), before);
        await assert.rejects(world.orders.cancel({ code: order.code, customerId: customer.id + 999 }), (error) => error.code === 'NOT_FOUND');
      });

      it('registra con la captura, admite revisión posterior, entrega y devolución', async () => {
        const before = await stockOf(2);
        const { customer, order } = await place('lifecycle');
        await assert.rejects(world.orders.markDelivered(order.code), (error) => error.code === 'ORDER_NOT_CONFIRMED');
        const submitted = await world.orders.submitPaymentProof({ customerId: customer.id, proof: proof('voucher-1') });
        assert.deepEqual([submitted.code, submitted.status], [order.code, 'confirmed']);
        assert.equal((await world.orders.submitPaymentProof({ customerId: customer.id, proof: proof('voucher-1') })).code, order.code);
        assert.equal((await world.orders.latestPaymentProof(order.code)).imageBase64, proof('voucher-1').base64);
        await assert.rejects(world.orders.cancel({ code: order.code, customerId: customer.id }), (error) => error.code === 'ORDER_NOT_CANCELLABLE');
        assert.equal((await world.orders.reviewPayment({ code: order.code, approved: false, reason: 'ilegible' })).status, 'pending_payment');
        await assert.rejects(world.orders.submitPaymentProof({ customerId: customer.id, proof: proof('voucher-1') }), (error) => error.code === 'PROOF_ALREADY_USED');
        await world.orders.submitPaymentProof({ customerId: customer.id, proof: proof('voucher-2') });
        assert.equal((await world.orders.reviewPayment({ code: order.code, approved: true })).status, 'confirmed');
        await assert.rejects(world.orders.reviewPayment({ code: order.code, approved: true }), (error) => error.code === 'ORDER_NOT_IN_REVIEW');

        const ask = (items = []) => world.returns.request({ customerId: customer.id, orderCode: order.code, items, reason: 'llegó dañado', windowDays: 7 });
        await assert.rejects(ask(), (error) => error.code === 'ORDER_NOT_DELIVERED');
        await world.orders.markDelivered(order.code);
        await assert.rejects(ask([{ productId: 2, quantity: 3 }]), (error) => error.code === 'INVALID_RETURN_ITEMS');
        const request = await ask([{ productId: 2, quantity: 1 }]);
        assert.match(request.code, /^DEV-\d{6}-[0-9A-F]{4}$/);
        await assert.rejects(ask(), (error) => error.code === 'RETURN_ALREADY_OPEN');
        const listed = await world.returns.findByCode(request.code);
        assert.deepEqual([listed.orderCode, listed.externalId, listed.items[0].quantity], [order.code, 'lifecycle', 1]);
        await world.returns.resolve({ code: request.code, approved: true, note: null, restock: true, notifications: [] });
        assert.equal(await stockOf(2), before - 1);
        await assert.rejects(world.returns.resolve({ code: request.code, approved: true, note: null, restock: true, notifications: [] }), (error) => error.code === 'RETURN_ALREADY_RESOLVED');
        await assert.rejects(ask([{ productId: 2, quantity: 2 }]), (error) => error.code === 'INVALID_RETURN_ITEMS');
      });

      it('no vence pedidos recientes', async () => {
        const { customer, order } = await place('fresh');
        assert.equal(await world.orders.expireUnpaid(24), 0);
        await world.orders.cancel({ code: order.code, customerId: customer.id });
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
