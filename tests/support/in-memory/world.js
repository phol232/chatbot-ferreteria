import { createHash, randomBytes } from 'node:crypto';
import { createProduct } from '../../../src/features/catalog/domain/product.js';
import { createAvailabilityLine } from '../../../src/features/catalog/domain/availability.js';
import { createPlacedOrder } from '../../../src/features/orders/domain/order.js';
import { createCustomer } from '../../../src/features/customers/domain/customer.js';
import { ConversationState } from '../../../src/features/conversation/domain/conversation-state.js';
import { ConcurrencyError, DomainError, InsufficientStockError } from '../../../src/shared/domain/errors.js';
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
    this.processedEvents = new Set();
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

  async create({ customerId, contact, items }) {
    if (!contact?.fullName || !contact?.phone || !contact?.address) {
      throw new DomainError('MISSING_CUSTOMER_DETAILS', 'Full name, phone and address are required');
    }
    if (!Array.isArray(items) || items.length === 0 || items.some((item) => !(item.quantity > 0))) {
      throw new DomainError('INVALID_ITEMS', 'The order items are invalid');
    }
    const lines = await this.products.checkAvailability(items);
    if (!lines.every((line) => line.available)) throw new InsufficientStockError(lines);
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
      ...contact,
      status: 'confirmed',
      totalCents: orderItems.reduce((total, item) => total + item.subtotalCents, 0),
      createdAt: new Date(),
      items: orderItems.sort((a, b) => a.productId - b.productId)
    };
    this.store.orders.push(order);
    return createPlacedOrder(order);
  }

  async findByCode(code) {
    const order = this.store.orders.find((row) => row.code === code);
    return order ? createPlacedOrder(order) : null;
  }

  async listByCustomer(customerId, limit = 10) {
    return this.store.orders
      .filter((row) => row.customerId === customerId)
      .toReversed()
      .slice(0, limit)
      .map((row) => createPlacedOrder(row));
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
    if (!row) throw new DomainError('CUSTOMER_NOT_FOUND', 'Customer not found');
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
    if (!row) throw new DomainError('CONVERSATION_NOT_FOUND', 'Conversation not found');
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

export class InMemoryProcessedEventRepository {
  constructor(store) {
    this.store = store;
  }

  async markProcessed(mid) {
    if (this.store.processedEvents.has(mid)) return false;
    this.store.processedEvents.add(mid);
    return true;
  }
}

export class InMemoryPendingQuestionRepository {
  constructor(store) {
    this.store = store;
  }

  async add(conversationId, question) {
    const conversation = this.store.conversations.find((row) => row.id === conversationId);
    if (!conversation) throw new DomainError('CONVERSATION_NOT_FOUND', 'Conversation not found');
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
    processedEvents: new InMemoryProcessedEventRepository(store),
    pendingQuestions: new InMemoryPendingQuestionRepository(store),
    faqs: new InMemoryFaqRepository(store),
    calendar: new InMemoryBusinessCalendar(store),
    async close() {}
  };
}
