import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import { resetDatabase } from '../../support/mysql.js';

let db;

function appOptions() {
  return { host: db.host, port: db.port, user: db.user, password: db.password, database: db.database, allowPublicKeyRetrieval: db.allowPublicKeyRetrieval };
}

async function call(sql, params = []) {
  const connection = await mysql.createConnection({ ...appOptions(), timezone: 'Z' });
  try {
    const [results] = await connection.query(sql, params);
    return results;
  } finally {
    await connection.end();
  }
}

const CREATE_ORDER = 'CALL sp_order_create(?, NULL, NULL, ?, ?, ?, ?, NULL, NULL)';
const orderParams = (customerId, name, items) => [customerId, name, '987654321', 'Av. Lima 123', items];

describe('MySQL routines', () => {
  before(async () => {
    db = await resetDatabase();
  });

  it('seeds the 10 products and 11 FAQs of the exam', async () => {
    const [products] = await call('CALL sp_products_list_active()');
    const [faqs] = await call('CALL sp_faqs_list()');
    assert.equal(products.length, 10);
    assert.equal(faqs.length, 11);
    assert.ok(products.every((product) => product.content_hash.length === 64));
  });

  it('upserts customers and conversations without duplicating them', async () => {
    const [[first]] = await call('CALL sp_customer_upsert(?, ?)', ['api', 'routines-user']);
    const [[second]] = await call('CALL sp_customer_upsert(?, ?)', ['api', 'routines-user']);
    assert.equal(first.id, second.id);
    const [[conversationA]] = await call('CALL sp_conversation_get_or_create(?)', [first.id]);
    const [[conversationB]] = await call('CALL sp_conversation_get_or_create(?)', [first.id]);
    assert.equal(conversationA.id, conversationB.id);
  });

  it('reports first contact until the assistant has answered', async () => {
    const [[customer]] = await call('CALL sp_customer_upsert(?, ?)', ['api', 'first-contact']);
    const [[conversation]] = await call('CALL sp_conversation_get_or_create(?)', [customer.id]);
    const [before] = await call('SELECT fn_is_first_contact(?) AS first', [customer.id]);
    await call('CALL sp_message_insert(?, ?, ?, NULL, NULL, NULL)', [conversation.id, 'user', 'hola']);
    await call('CALL sp_message_insert(?, ?, ?, NULL, NULL, NULL)', [conversation.id, 'assistant', 'Hola, ¿en qué puedo ayudarte hoy?']);
    const [after] = await call('SELECT fn_is_first_contact(?) AS first', [customer.id]);
    assert.equal(before.first, 1);
    assert.equal(after.first, 0);
    const [recent] = await call('CALL sp_messages_recent(?, ?)', [conversation.id, 1]);
    assert.equal(recent.length, 1);
    assert.equal(recent[0].role, 'assistant');
  });

  it('checks availability merging repeated products and flagging unknown ones', async () => {
    const [rows] = await call('CALL sp_product_check_availability(?)', [JSON.stringify([
      { product_id: 1, quantity: 2 },
      { product_id: 9, quantity: 3 },
      { product_id: 1, quantity: 1 },
      { product_id: 999, quantity: 1 }
    ])]);
    assert.deepEqual(rows.map((row) => [row.product_id, row.requested, row.available, row.missing, row.found]), [
      [1, '3', 1, '0', 1],
      [9, '3', 0, '2', 1],
      [999, '1', 0, '1', 0]
    ]);
  });

  it('creates an order, discounts stock and computes the total', async () => {
    const [[customer]] = await call('CALL sp_customer_upsert(?, ?)', ['api', 'buyer']);
    const [[order], items] = await call(CREATE_ORDER, orderParams(customer.id, 'Ana Pérez', JSON.stringify([
      { product_id: 1, quantity: 2 },
      { product_id: 10, quantity: 1 }
    ])));
    assert.match(order.code, /^PED-\d{6}-[0-9A-F]{4}$/);
    assert.equal(order.total, '64.90');
    assert.equal(items.length, 2);
    const [stock] = await call('CALL sp_product_check_availability(?)', [JSON.stringify([{ product_id: 1, quantity: 8 }, { product_id: 1, quantity: 1 }])]);
    assert.equal(stock[0].stock, 8);
    const [[byCode]] = await call('CALL sp_order_get_by_code(?)', [order.code]);
    assert.equal(byCode.id, order.id);
  });

  it('rejects an order with insufficient stock and rolls everything back', async () => {
    const [[customer]] = await call('CALL sp_customer_upsert(?, ?)', ['api', 'greedy']);
    await assert.rejects(
      call(CREATE_ORDER, orderParams(customer.id, 'Luis', JSON.stringify([
        { product_id: 2, quantity: 1 },
        { product_id: 9, quantity: 5 }
      ]))),
      (error) => error.sqlState === '45000' && error.sqlMessage === 'INSUFFICIENT_STOCK'
    );
    const [rows] = await call('CALL sp_product_check_availability(?)', [JSON.stringify([{ product_id: 2, quantity: 1 }])]);
    assert.equal(rows[0].stock, 10);
  });

  it('rejects invalid items and missing customer details', async () => {
    await assert.rejects(call(CREATE_ORDER, orderParams(1, 'A', '[]')), /INVALID_ITEMS/);
    await assert.rejects(call(CREATE_ORDER, orderParams(1, 'A', '[{"product_id":1,"quantity":0}]')), /INVALID_ITEMS/);
    await assert.rejects(call(CREATE_ORDER, orderParams(1, '', '[{"product_id":1,"quantity":1}]')), /MISSING_CUSTOMER_DETAILS/);
  });

  it('encola un evento de Messenger una sola vez', async () => {
    const [[first]] = await call('CALL sp_inbound_enqueue(?, ?, ?, ?, ?)', ['mid.1', 'psid', 'text', 'hola', null]);
    const [[second]] = await call('CALL sp_inbound_enqueue(?, ?, ?, ?, ?)', ['mid.1', 'psid', 'text', 'hola', null]);
    assert.equal(first.inserted, 1);
    assert.equal(second.inserted, 0);
  });

  it('stores and lists pending questions', async () => {
    const [[customer]] = await call('CALL sp_customer_upsert(?, ?)', ['api', 'curious']);
    const [[conversation]] = await call('CALL sp_conversation_get_or_create(?)', [customer.id]);
    const [[pending]] = await call('CALL sp_pending_question_insert(?, ?)', [conversation.id, '¿Cuál es el RUC?']);
    assert.equal(pending.status, 'pending');
    const [list] = await call('CALL sp_pending_questions_list(?, ?)', ['pending', 10]);
    assert.ok(list.some((row) => row.id === pending.id && row.external_id === 'curious'));
  });

  it('knows the business hours, Sundays and Peruvian holidays', async () => {
    const [row] = await call(`SELECT
      fn_is_business_open('2026-12-14 10:00:00') AS monday,
      fn_is_business_open('2026-12-14 18:00:00') AS monday_closing,
      fn_is_business_open('2026-12-13 10:00:00') AS sunday,
      fn_is_business_open('2026-12-25 10:00:00') AS christmas,
      fn_next_business_opening('2026-12-07 19:00:00') AS after_holidays,
      fn_next_business_opening('2026-12-14 06:30:00') AS early_morning,
      fn_next_business_opening('2026-12-14 11:00:00') AS open_now`);
    assert.equal(row.monday, 1);
    assert.equal(row.monday_closing, 0);
    assert.equal(row.sunday, 0);
    assert.equal(row.christmas, 0);
    assert.equal(row.after_holidays.toISOString(), '2026-12-10T08:00:00.000Z');
    assert.equal(row.early_morning.toISOString(), '2026-12-14T08:00:00.000Z');
    assert.equal(row.open_now.toISOString(), '2026-12-14T11:00:00.000Z');
  });

  it('serializes work per conversation with named locks', async () => {
    const options = appOptions();
    const a = await mysql.createConnection(options);
    const b = await mysql.createConnection(options);
    try {
      const [[lockA]] = await a.query('SELECT fn_conversation_lock(?, 1) AS locked', [42]);
      const [[lockB]] = await b.query('SELECT fn_conversation_lock(?, 0) AS locked', [42]);
      await a.query('SELECT fn_conversation_unlock(?)', [42]);
      const [[lockC]] = await b.query('SELECT fn_conversation_lock(?, 0) AS locked', [42]);
      assert.deepEqual([lockA.locked, lockB.locked, lockC.locked], [1, 0, 1]);
    } finally {
      await a.end();
      await b.end();
    }
  });

  it('does not let the application user read tables directly', async () => {
    await assert.rejects(call('SELECT * FROM products'), /command denied/);
  });
});
