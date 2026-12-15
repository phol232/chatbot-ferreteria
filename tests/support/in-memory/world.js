import { createHash, randomBytes } from 'node:crypto';
import { createProduct } from '../../../src/features/catalog/domain/product.js';
import { createAvailabilityLine } from '../../../src/features/catalog/domain/availability.js';
import { createPlacedOrder } from '../../../src/features/orders/domain/order.js';
import { createCustomer } from '../../../src/features/customers/domain/customer.js';
import { ConversationState } from '../../../src/features/conversation/domain/conversation-state.js';
import { ConcurrencyError, DomainError, InsufficientStockError, NotFoundError } from '../../../src/shared/domain/errors.js';
import { toCents } from '../../../src/shared/domain/money.js';
import { FAQS, HOLIDAYS, PRODUCTS } from '../fixtures/catalog.js';

const sha256 = (...parts) => createHash('sha256').update(parts.join('\n')).digest('hex');
const tokens = (text) => text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').split(/[^a-z0-9]+/).filter((token) => token.length >= 3);

function textScore(query, text) {
  const words = new Set(tokens(text));
  return tokens(query).filter((token) => words.has(token)).length;
}

function mergeRequested(items) {
  const merged = new Map();
  for (const { productId, quantity } of items) {
    merged.set(Number(productId), (merged.get(Number(productId)) ?? 0) + quantity);
  }
  return merged;
}

class Store {
  constructor() {
    this.products = PRODUCTS.map((product) => ({ ...product, priceCents: toCents(product.price), active: true }));
    this.faqs = FAQS.map((faq) => ({ ...faq, active: true }));
    this.holidays = new Set(HOLIDAYS);
    this.customers = [];
    this.conversations = [];
    this.messages = [];
    this.orders = [];
    this.inboundEvents = [];
    this.notifications = [];
    this.paymentProofs = [];
    this.returns = [];
    this.pendingQuestions = [];
    this.sequence = 0;
  }

  nextId() {
    this.sequence += 1;
    return this.sequence;
  }
}

export class InMemoryProductRepository {
  constructor(store) {
    this.store = store;
  }

  toProduct(row) {
    return createProduct({ ...row, contentHash: sha256(row.name, row.description, row.unit) });
  }

  async listActive() {
    return this.store.products.filter((row) => row.active).map((row) => this.toProduct(row));
  }

  async checkAvailability(items) {
    return [...mergeRequested(items)].map(([productId, requested]) => {
      const row = this.store.products.find((product) => product.id === productId && product.active);
      return createAvailabilityLine({ productId, sku: row?.sku ?? null, name: row?.name ?? null, unit: row?.unit ?? null, priceCents: row?.priceCents ?? null, requested, stock: row?.stock ?? 0, found: Boolean(row) });
    });
  }

  async search(query, limit = 5) {
    return this.store.products
      .filter((row) => row.active)
      .map((row) => ({ row, score: textScore(query, `${row.name} ${row.description}`) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || a.row.id - b.row.id)
      .slice(0, limit)
      .map(({ row, score }) => ({ ...this.toProduct(row), score }));
  }
}

export class InMemoryOrderRepository {
  constructor(store, products) {
    this.store = store;
    this.products = products;
  }

  #find(code, customerId = null) {
    const order = this.store.orders.find((row) => row.code === code && (customerId === null || row.customerId === customerId));
    if (!order) throw new NotFoundError('el pedido');
    return order;
  }

  #restock(order) {
    for (const item of order.items) this.store.products.find((product) => product.id === item.productId).stock += item.quantity;
  }

  #place(order) {
    const owner = this.store.customers.find((row) => row.id === order.customerId);
    return createPlacedOrder({ ...order, recipient: owner ? { channel: owner.channel, externalId: owner.externalId } : null });
  }

  async create({ customerId, conversationId, draftId = null, contact, items, expectedTotalCents = null, notifications = [] }) {
    const existing = draftId && this.store.orders.find((row) => row.draftId === draftId && row.customerId === customerId);
    if (existing) return this.#place(existing);
    if (!contact?.fullName || !contact?.phone || !contact?.address) {
      throw new DomainError('MISSING_CUSTOMER_DETAILS', 'Se requieren el nombre completo, el celular y la dirección de entrega');
    }
    if (!Array.isArray(items) || items.length === 0 || items.some((item) => !(item.quantity > 0))) {
      throw new DomainError('INVALID_ITEMS', 'Los productos del pedido no son válidos');
    }
    const lines = await this.products.checkAvailability(items);
    if (!lines.every((line) => line.available)) throw new InsufficientStockError(lines);
    const total = lines.reduce((sum, line) => sum + line.priceCents * line.requested, 0);
    if (expectedTotalCents !== null && total !== expectedTotalCents) throw new DomainError('PRICE_CHANGED', 'Los precios cambiaron desde el resumen');
    for (const line of lines) {
      this.store.products.find((product) => product.id === line.productId).stock -= line.requested;
    }
    const orderItems = lines.map((line) => ({
      productId: line.productId,
      sku: line.sku,
      name: line.name,
      unit: line.unit,
      quantity: line.requested,
      unitPriceCents: line.priceCents,
      subtotalCents: line.priceCents * line.requested
    }));
    const order = {
      id: this.store.nextId(),
      code: `PED-${new Date().toISOString().slice(2, 10).replaceAll('-', '')}-${randomBytes(2).toString('hex').toUpperCase()}`,
      customerId,
      draftId,
      ...contact,
      status: 'pending_payment',
      updatedAt: Date.now(),
      deliveredAt: null,
      totalCents: orderItems.reduce((total, item) => total + item.subtotalCents, 0),
      createdAt: new Date(),
      items: orderItems.sort((a, b) => a.productId - b.productId)
    };
    this.store.orders.push(order);
    const conversation = this.store.conversations.find((row) => row.id === conversationId && row.customerId === customerId);
    if (conversation) conversation.state = { ...conversation.state, draft: { items: [] }, draftId: null, lastOrderCode: order.code };
    for (const item of notifications) {
      this.store.notifications.push({ id: this.store.nextId(), ...item, subject: item.subject?.replaceAll('{{code}}', order.code) ?? null, body: item.body.replaceAll('{{code}}', order.code), status: 'pending', attempts: 0, nextAttemptAt: 0 });
    }
    return this.#place(order);
  }

  async findByCode(code) {
    const order = this.store.orders.find((row) => row.code === code);
    return order ? this.#place(order) : null;
  }

  async listByCustomer(customerId, limit = 10) {
    return this.store.orders
      .filter((row) => row.customerId === customerId)
      .toReversed()
      .slice(0, limit)
      .map((row) => this.#place(row));
  }

  async cancel({ code, customerId = null }) {
    const order = this.#find(code, customerId);
    if (order.status === 'delivered' || (customerId !== null && ['payment_review', 'confirmed'].includes(order.status))) {
      throw new DomainError('ORDER_NOT_CANCELLABLE', 'El pedido ya no se puede cancelar desde el chat');
    }
    if (order.status !== 'cancelled') {
      this.#restock(order);
      order.status = 'cancelled';
    }
    return { code, status: order.status };
  }

  async markDelivered(code) {
    const order = this.#find(code);
    if (order.status === 'confirmed') Object.assign(order, { status: 'delivered', deliveredAt: new Date() });
    if (order.status !== 'delivered') throw new DomainError('ORDER_NOT_CONFIRMED', 'Solo se puede entregar un pedido con el pago confirmado');
    return { code, status: order.status };
  }

  async expireUnpaid(hours) {
    const stale = this.store.orders.filter((row) => row.status === 'pending_payment' && row.updatedAt < Date.now() - hours * 3_600_000);
    for (const order of stale) {
      this.#restock(order);
      order.status = 'cancelled';
    }
    return stale.length;
  }

  async submitPaymentProof({ customerId = null, orderCode = null, proof, notifications = [] }) {
    const reused = this.store.paymentProofs.find((row) => row.sha256 === proof.sha256);
    let order;
    if (reused) {
      order = this.store.orders.find((row) => row.id === reused.orderId && (customerId === null || row.customerId === customerId) && row.status !== 'pending_payment');
      if (!order) throw new DomainError('PROOF_ALREADY_USED', 'Esa captura ya fue registrada en otro pedido');
    } else {
      const open = this.store.orders
        .filter((row) => (customerId === null || row.customerId === customerId) && (orderCode === null || row.code === orderCode) && ['pending_payment', 'payment_review'].includes(row.status))
        .toReversed();
      order = open.find((row) => row.status === 'pending_payment') ?? open[0];
      if (!order) throw new DomainError('NO_PENDING_ORDER', 'No hay un pedido pendiente de pago');
      this.store.paymentProofs.push({ orderId: order.id, ...proof, status: 'pending', rejectionReason: null, createdAt: new Date(), reviewedAt: null });
      order.status = 'confirmed';
      for (const item of notifications) this.store.notifications.push({ id: this.store.nextId(), ...item, status: 'pending', attempts: 0, nextAttemptAt: 0 });
    }
    return { code: order.code, status: order.status, totalCents: order.totalCents };
  }

  async latestPaymentProof(code) {
    const order = this.store.orders.find((row) => row.code === code);
    const proof = order && this.store.paymentProofs.filter((row) => row.orderId === order.id).at(-1);
    if (!proof) return null;
    return { orderCode: code, mimeType: proof.mimeType, imageBase64: proof.base64, status: proof.status, rejectionReason: proof.rejectionReason, createdAt: proof.createdAt, reviewedAt: proof.reviewedAt };
  }

  async reviewPayment({ code, approved, reason = null, notifications = [] }) {
    const order = this.#find(code);
    const pendingProof = this.store.paymentProofs.some((row) => row.orderId === order.id && row.status === 'pending');
    if (!['payment_review', 'confirmed'].includes(order.status) || !pendingProof) throw new DomainError('ORDER_NOT_IN_REVIEW', 'El pedido no tiene una captura de pago pendiente de revisión');
    for (const proof of this.store.paymentProofs.filter((row) => row.orderId === order.id && row.status === 'pending')) {
      Object.assign(proof, { status: approved ? 'approved' : 'rejected', rejectionReason: approved ? null : reason, reviewedAt: new Date() });
    }
    Object.assign(order, { status: approved ? 'confirmed' : 'pending_payment', updatedAt: Date.now() });
    for (const item of notifications) this.store.notifications.push({ id: this.store.nextId(), ...item, status: 'pending', attempts: 0, nextAttemptAt: 0 });
    return { code, status: order.status };
  }
}

export class InMemoryCustomerRepository {
  constructor(store) {
    this.store = store;
  }

  async upsertByChannel(channel, externalId) {
    let row = this.store.customers.find((customer) => customer.channel === channel && customer.externalId === externalId);
    if (!row) {
      row = { id: this.store.nextId(), channel, externalId, fullName: null, phone: null, address: null };
      this.store.customers.push(row);
    }
    return createCustomer(row);
  }

  async updateContact(customerId, contact) {
    const row = this.store.customers.find((customer) => customer.id === customerId);
    if (!row) throw new NotFoundError('el cliente');
    for (const field of ['fullName', 'phone', 'address']) {
      if (contact[field]) row[field] = contact[field];
    }
    return createCustomer(row);
  }

  async isFirstContact(customerId) {
    const conversationIds = this.store.conversations.filter((row) => row.customerId === customerId).map((row) => row.id);
    return !this.store.messages.some((message) => conversationIds.includes(message.conversationId) && message.role === 'assistant');
  }
}

export class InMemoryConversationRepository {
  constructor(store) {
    this.store = store;
    this.locks = new Map();
  }

  async getOrCreate(customerId) {
    let row = this.store.conversations.find((conversation) => conversation.customerId === customerId);
    if (!row) {
      row = { id: this.store.nextId(), customerId, state: ConversationState.empty().toJSON() };
      this.store.conversations.push(row);
    }
    return { id: row.id, customerId: row.customerId, state: ConversationState.fromJSON(structuredClone(row.state)) };
  }

  async saveState(conversationId, state) {
    const row = this.store.conversations.find((conversation) => conversation.id === conversationId);
    if (!row) throw new NotFoundError('la conversación');
    row.state = structuredClone(state.toJSON());
  }

  async withLock(conversationId, work, { timeoutSeconds = 30 } = {}) {
    const previous = this.locks.get(conversationId) ?? Promise.resolve();
    let release;
    const current = new Promise((resolve) => {
      release = resolve;
    });
    const chained = previous.then(() => current);
    this.locks.set(conversationId, chained);
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new ConcurrencyError()), timeoutSeconds * 1000);
    });
    try {
      await Promise.race([previous, timeout]);
    } catch (error) {
      release();
      throw error;
    } finally {
      clearTimeout(timer);
    }
    try {
      return await work();
    } finally {
      release();
      if (this.locks.get(conversationId) === chained) this.locks.delete(conversationId);
    }
  }
}

export class InMemoryMessageRepository {
  constructor(store) {
    this.store = store;
  }

  async append(conversationId, { role, content, toolName = null, toolPayload = null, tokens = null }) {
    const message = { id: this.store.nextId(), conversationId, role, content: content ?? '', toolName, toolPayload: toolPayload === null ? null : structuredClone(toolPayload), tokens, createdAt: new Date() };
    this.store.messages.push(message);
    return { ...message };
  }

  async recent(conversationId, limit) {
    return this.store.messages
      .filter((message) => message.conversationId === conversationId)
      .slice(-limit)
      .map((message) => ({ ...message }));
  }

  async listByCustomer(channel, externalId, limit) {
    const customer = this.store.customers.find((row) => row.channel === channel && row.externalId === externalId);
    if (!customer) return [];
    const conversation = this.store.conversations.find((row) => row.customerId === customer.id);
    return conversation ? this.recent(conversation.id, limit) : [];
  }
}

export class InMemoryInboundEventRepository {
  constructor(store) {
    this.store = store;
  }

  async enqueue({ eventId, senderId, kind, text = '', attachmentUrl = null }) {
    if (this.store.inboundEvents.some((row) => row.eventId === eventId)) return false;
    this.store.inboundEvents.push({ id: this.store.nextId(), eventId, senderId, kind, text, attachmentUrl, reply: null, status: 'received', attempts: 0, nextAttemptAt: 0 });
    return true;
  }

  async claim({ leaseSeconds }) {
    const pending = this.store.inboundEvents.filter((row) => row.status === 'received');
    const event = pending.find((row) => row.nextAttemptAt <= Date.now() && pending.find((other) => other.senderId === row.senderId) === row);
    if (!event) return null;
    event.attempts += 1;
    event.nextAttemptAt = Date.now() + leaseSeconds * 1000;
    return { ...event };
  }

  async saveReply(id, reply) {
    this.store.inboundEvents.find((row) => row.id === id).reply = reply;
  }

  async complete(id) {
    this.store.inboundEvents.find((row) => row.id === id).status = 'done';
  }

  async fail(id, { retrySeconds, maxAttempts }) {
    const event = this.store.inboundEvents.find((row) => row.id === id);
    event.status = event.attempts >= maxAttempts ? 'failed' : 'received';
    event.nextAttemptAt = Date.now() + retrySeconds * 1000;
  }
}

export class InMemoryNotificationRepository {
  constructor(store) {
    this.store = store;
  }

  async enqueue(item) {
    const queued = this.store.notifications.some((row) => row.status === 'pending' && row.channel === item.channel && row.recipient === item.recipient && row.subject === item.subject);
    if (!queued) this.store.notifications.push({ id: this.store.nextId(), ...item, status: 'pending', attempts: 0, nextAttemptAt: 0 });
  }

  async claim({ channels, leaseSeconds }) {
    const item = this.store.notifications.find((row) => row.status === 'pending' && row.nextAttemptAt <= Date.now() && channels.includes(row.channel));
    if (!item) return null;
    item.attempts += 1;
    item.nextAttemptAt = Date.now() + leaseSeconds * 1000;
    return { ...item };
  }

  async complete(id) {
    this.store.notifications.find((row) => row.id === id).status = 'sent';
  }

  async fail(id, { retrySeconds, maxAttempts }) {
    const item = this.store.notifications.find((row) => row.id === id);
    item.status = item.attempts >= maxAttempts ? 'failed' : 'pending';
    item.nextAttemptAt = Date.now() + retrySeconds * 1000;
  }
}

export class InMemoryReturnRepository {
  constructor(store) {
    this.store = store;
  }

  #approved(orderId, productId) {
    return this.store.returns
      .filter((row) => row.orderId === orderId && row.status === 'approved')
      .flatMap((row) => row.items)
      .filter((item) => item.productId === productId)
      .reduce((total, item) => total + item.quantity, 0);
  }

  async request({ customerId, orderCode, items, reason, windowDays }) {
    const order = this.store.orders.find((row) => row.code === orderCode && row.customerId === customerId);
    if (!order) throw new NotFoundError('el pedido');
    if (order.status !== 'delivered') throw new DomainError('ORDER_NOT_DELIVERED', 'Solo se pueden devolver productos de un pedido entregado');
    if (order.deliveredAt.getTime() < Date.now() - windowDays * 86_400_000) throw new DomainError('RETURN_WINDOW_EXPIRED', 'El plazo para devolver ese pedido ya venció');
    if (this.store.returns.some((row) => row.orderId === order.id && row.status === 'requested')) throw new DomainError('RETURN_ALREADY_OPEN', 'Ya hay una devolución en revisión para ese pedido');
    const wanted = items.length > 0
      ? [...mergeRequested(items)].map(([productId, quantity]) => ({ productId, quantity }))
      : order.items.map((item) => ({ productId: item.productId, quantity: item.quantity - this.#approved(order.id, item.productId) })).filter((item) => item.quantity > 0);
    const invalid = wanted.some((item) => {
      const line = order.items.find((candidate) => candidate.productId === item.productId);
      return !line || item.quantity > line.quantity - this.#approved(order.id, item.productId);
    });
    if (invalid || wanted.length === 0) throw new DomainError('INVALID_RETURN_ITEMS', 'Los productos o cantidades a devolver no coinciden con el pedido');
    const code = `DEV-${new Date().toISOString().slice(2, 10).replaceAll('-', '')}-${randomBytes(2).toString('hex').toUpperCase()}`;
    const named = wanted.map((item) => ({ ...item, name: order.items.find((line) => line.productId === item.productId).name })).sort((a, b) => a.productId - b.productId);
    this.store.returns.push({ code, orderId: order.id, orderCode, customerId, reason, status: 'requested', note: null, restocked: false, createdAt: new Date(), resolvedAt: null, items: named });
    return { code, status: 'requested' };
  }

  #view({ customerId, ...row }) {
    const customer = this.store.customers.find((candidate) => candidate.id === customerId);
    return { ...row, channel: customer.channel, externalId: customer.externalId };
  }

  async list({ status = null, limit = 50 } = {}) {
    return this.store.returns.filter((row) => status === null || row.status === status).toReversed().slice(0, limit).map((row) => this.#view(row));
  }

  async findByCode(code) {
    const row = this.store.returns.find((candidate) => candidate.code === code);
    return row ? this.#view(row) : null;
  }

  async resolve({ code, approved, note, restock, notifications }) {
    const row = this.store.returns.find((candidate) => candidate.code === code);
    if (!row) throw new NotFoundError('la devolución');
    if (row.status !== 'requested') throw new DomainError('RETURN_ALREADY_RESOLVED', 'La devolución ya fue resuelta');
    if (approved && restock) {
      for (const item of row.items) this.store.products.find((product) => product.id === item.productId).stock += item.quantity;
    }
    Object.assign(row, { status: approved ? 'approved' : 'rejected', note, restocked: approved && restock, resolvedAt: new Date() });
    for (const item of notifications) this.store.notifications.push({ id: this.store.nextId(), ...item, status: 'pending', attempts: 0, nextAttemptAt: 0 });
    return { code, status: row.status };
  }
}

export class InMemoryPendingQuestionRepository {
  constructor(store) {
    this.store = store;
  }

  async add(conversationId, question) {
    const conversation = this.store.conversations.find((row) => row.id === conversationId);
    if (!conversation) throw new NotFoundError('la conversación');
    const row = { id: this.store.nextId(), conversationId, customerId: conversation.customerId, question: question.trim(), status: 'pending', answer: null, createdAt: new Date(), answeredAt: null };
    this.store.pendingQuestions.push(row);
    return { ...row };
  }

  async list({ status = null, limit = 50 } = {}) {
    return this.store.pendingQuestions
      .filter((row) => status === null || row.status === status)
      .toReversed()
      .slice(0, limit)
      .map((row) => {
        const customer = this.store.customers.find((candidate) => candidate.id === row.customerId);
        return { ...row, channel: customer.channel, externalId: customer.externalId };
      });
  }
}

export class InMemoryFaqRepository {
  constructor(store) {
    this.store = store;
  }

  toFaq(row) {
    return Object.freeze({ id: row.id, category: row.category, question: row.question, answer: row.answer, contentHash: sha256(row.category, row.question, row.answer) });
  }

  async listActive() {
    return this.store.faqs.filter((row) => row.active).map((row) => this.toFaq(row));
  }

  async search(query, limit = 3) {
    return this.store.faqs
      .filter((row) => row.active)
      .map((row) => ({ row, score: textScore(query, `${row.question} ${row.answer}`) }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || a.row.id - b.row.id)
      .slice(0, limit)
      .map(({ row, score }) => ({ ...this.toFaq(row), score }));
  }
}

export class InMemoryBusinessCalendar {
  constructor(store, { opensAt = '08:00:00', closesAt = '18:00:00' } = {}) {
    this.store = store;
    this.opensAt = opensAt;
    this.closesAt = closesAt;
  }

  isBusinessDay(date) {
    return new Date(`${date}T00:00:00Z`).getUTCDay() !== 0 && !this.store.holidays.has(date);
  }

  async status(localDateTime) {
    const [date, time] = localDateTime.split(' ');
    const isOpen = this.isBusinessDay(date) && time >= this.opensAt && time < this.closesAt;
    if (isOpen) return { isOpen, nextOpening: localDateTime };
    let day = new Date(`${date}T00:00:00Z`);
    if (time >= this.opensAt) day = new Date(day.getTime() + 86_400_000);
    for (let guard = 0; guard < 31 && !this.isBusinessDay(day.toISOString().slice(0, 10)); guard += 1) {
      day = new Date(day.getTime() + 86_400_000);
    }
    return { isOpen, nextOpening: `${day.toISOString().slice(0, 10)} ${this.opensAt}` };
  }
}

export function createInMemoryWorld() {
  const store = new Store();
  const products = new InMemoryProductRepository(store);
  return {
    store,
    products,
    orders: new InMemoryOrderRepository(store, products),
    customers: new InMemoryCustomerRepository(store),
    conversations: new InMemoryConversationRepository(store),
    messages: new InMemoryMessageRepository(store),
    inboundEvents: new InMemoryInboundEventRepository(store),
    returns: new InMemoryReturnRepository(store),
    notifications: new InMemoryNotificationRepository(store),
    pendingQuestions: new InMemoryPendingQuestionRepository(store),
    faqs: new InMemoryFaqRepository(store),
    calendar: new InMemoryBusinessCalendar(store),
    async close() {}
  };
}
