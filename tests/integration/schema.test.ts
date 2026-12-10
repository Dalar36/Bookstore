import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {createTestDb, type TestDb} from '../fixtures/db';

// T1 — schema constraint tests (specs/002-purchase/tasks.md). They run against the real
// migrations in a fresh local D1 and also check the two assumptions the specs rely on:
// foreign keys are enforced and a failed D1 batch rolls back every earlier statement.

let t: TestDb;
beforeAll(async () => { t = await createTestDb(); }, 180_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => {
  await t.reset();
  await t.run("INSERT INTO categories (id, name) VALUES (1, 'Databases')");
  await t.run("INSERT INTO customers (id, demo_code, display_name) VALUES (1, 'demo-a', 'Demo Customer A'), (2, 'demo-b', 'Demo Customer B')");
  await t.run("INSERT INTO books (id, category_id, title, author, description, price_cents, stock) VALUES " +
    "(1, 1, 'Database Fundamentals', 'Alex Example', NULL, 2500, 5), (2, 1, 'Practical Database Indexing', 'Mira Sample', NULL, 3200, 1)");
});

async function rejects(p: Promise<unknown>, pattern: RegExp) {
  let error: unknown;
  try { await p; } catch (e) { error = e; }
  expect(error, 'the statement must be rejected').toBeDefined();
  const e = error as {message?: string; cause?: {message?: string}};
  expect(String(e?.message ?? error) + ' ' + String(e?.cause?.message ?? '')).toMatch(pattern);
}
const KEY_A = '11111111-1111-4111-8111-111111111111';
const KEY_B = '22222222-2222-4222-8222-222222222222';
const stock = async (id: number) => (await t.rows<{stock: number}>('SELECT stock FROM books WHERE id = ?', id))[0]?.stock;
const counts = async () => ({
  orders: await t.count('orders'), items: await t.count('order_items'), events: await t.count('order_events'),
});
// Mirrors specs/002-purchase/plan.md (positional placeholders).
const purchase = (customerId: number, bookId: number, qty: number, key: string, eventType = 'order.created') => [
  t.db.prepare('INSERT INTO orders (customer_id, request_key) VALUES (?, ?)').bind(customerId, key),
  t.db.prepare('UPDATE books SET stock = stock - ? WHERE id = ?').bind(qty, bookId),
  t.db.prepare('INSERT INTO order_items (order_id, book_id, quantity, unit_price_cents) ' +
    'SELECT o.id, ?, ?, (SELECT price_cents FROM books WHERE id = ?) FROM orders o WHERE o.request_key = ?').bind(bookId, qty, bookId, key),
  t.db.prepare('INSERT INTO order_events (order_id, event_type) SELECT id, ? FROM orders WHERE request_key = ?').bind(eventType, key),
];
const newOrder = async (key = KEY_A) => {
  await t.run('INSERT INTO orders (customer_id, request_key) VALUES (1, ?)', key);
  return (await t.rows<{id: number}>('SELECT id FROM orders WHERE request_key = ?', key))[0]!.id;
};

describe('foreign keys', () => {
  it('are enabled', async () => {
    const r = await t.db.prepare('PRAGMA foreign_keys').first<{foreign_keys: number}>();
    expect(r?.foreign_keys).toBe(1);
  });
  it('reject a book with an unknown category', async () => {
    await rejects(t.run("INSERT INTO books (category_id, title, author, price_cents, stock) VALUES (99, 'T', 'A', 100, 1)"), /FOREIGN KEY constraint failed/i);
    expect(await t.rows('SELECT id FROM books WHERE category_id = 99')).toHaveLength(0);
  });
  it('reject an order with an unknown customer', async () => {
    await rejects(t.run('INSERT INTO orders (customer_id, request_key) VALUES (999, ?)', KEY_A), /FOREIGN KEY constraint failed/i);
    expect(await t.count('orders')).toBe(0);
  });
  it('reject an order item with an unknown order', async () => {
    await rejects(t.run('INSERT INTO order_items (order_id, book_id, quantity, unit_price_cents) VALUES (999, 1, 1, 2500)'), /FOREIGN KEY constraint failed/i);
    expect(await t.count('order_items')).toBe(0);
  });
  it('reject an order item with an unknown book', async () => {
    const id = await newOrder();
    await rejects(t.run('INSERT INTO order_items (order_id, book_id, quantity, unit_price_cents) VALUES (?, 999, 1, 100)', id), /FOREIGN KEY constraint failed/i);
    expect(await t.count('order_items')).toBe(0);
  });
  it('reject an event for an unknown order', async () => {
    await rejects(t.run("INSERT INTO order_events (order_id, event_type) VALUES (999, 'order.created')"), /FOREIGN KEY constraint failed/i);
    expect(await t.count('order_events')).toBe(0);
  });
});

describe('column constraints', () => {
  it('reject negative stock on insert', async () => {
    await rejects(t.run("INSERT INTO books (id, category_id, title, author, price_cents, stock) VALUES (50, 1, 'T', 'A', 100, -1)"), /CHECK constraint failed/i);
    expect(await t.rows('SELECT id FROM books WHERE id = 50')).toHaveLength(0);
  });
  it('reject negative stock on update and leave the row unchanged', async () => {
    await rejects(t.run('UPDATE books SET stock = -1 WHERE id = 1'), /CHECK constraint failed/i);
    expect(await stock(1)).toBe(5);
  });
  it('reject a negative price', async () => {
    await rejects(t.run("INSERT INTO books (id, category_id, title, author, price_cents, stock) VALUES (51, 1, 'T', 'A', -1, 1)"), /CHECK constraint failed/i);
  });
  it('reject blank title, author and category name', async () => {
    await rejects(t.run("INSERT INTO books (id, category_id, title, author, price_cents, stock) VALUES (52, 1, '   ', 'A', 1, 1)"), /CHECK constraint failed/i);
    await rejects(t.run("INSERT INTO books (id, category_id, title, author, price_cents, stock) VALUES (53, 1, 'T', '', 1, 1)"), /CHECK constraint failed/i);
    await rejects(t.run("INSERT INTO categories (id, name) VALUES (9, ' ')"), /CHECK constraint failed/i);
  });
  it('reject a duplicate category name and a duplicate demo code', async () => {
    await rejects(t.run("INSERT INTO categories (id, name) VALUES (2, 'Databases')"), /UNIQUE constraint failed: categories\.name/i);
    await rejects(t.run("INSERT INTO customers (id, demo_code, display_name) VALUES (3, 'demo-a', 'X')"), /UNIQUE constraint failed: customers\.demo_code/i);
  });
  it('reject a duplicate request key', async () => {
    await newOrder(KEY_A);
    await rejects(t.run('INSERT INTO orders (customer_id, request_key) VALUES (2, ?)', KEY_A), /UNIQUE constraint failed: orders\.request_key/i);
    expect(await t.count('orders')).toBe(1);
  });
  it('reject quantity 0 and -1 and a NULL unit price', async () => {
    const id = await newOrder();
    for (const q of [0, -1]) {
      await rejects(t.run('INSERT INTO order_items (order_id, book_id, quantity, unit_price_cents) VALUES (?, 1, ?, 100)', id, q), /CHECK constraint failed/i);
    }
    await rejects(t.run('INSERT INTO order_items (order_id, book_id, quantity, unit_price_cents) VALUES (?, 1, 1, NULL)', id), /NOT NULL constraint failed: order_items\.unit_price_cents/i);
    expect(await t.count('order_items')).toBe(0);
  });
  it('reject a duplicate (order_id, book_id)', async () => {
    const id = await newOrder();
    await t.run('INSERT INTO order_items (order_id, book_id, quantity, unit_price_cents) VALUES (?, 1, 1, 2500)', id);
    await rejects(t.run('INSERT INTO order_items (order_id, book_id, quantity, unit_price_cents) VALUES (?, 1, 2, 2500)', id), /UNIQUE constraint failed: order_items\.order_id, order_items\.book_id/i);
    expect(await t.count('order_items')).toBe(1);
  });
  it('reject a duplicate order.created event and any other event type', async () => {
    const id = await newOrder();
    await t.run("INSERT INTO order_events (order_id, event_type) VALUES (?, 'order.created')", id);
    await rejects(t.run("INSERT INTO order_events (order_id, event_type) VALUES (?, 'order.created')", id), /UNIQUE constraint failed: order_events\.order_id, order_events\.event_type/i);
    await rejects(t.run("INSERT INTO order_events (order_id, event_type) VALUES (?, 'order.shipped')", id), /CHECK constraint failed/i);
    expect(await t.count('order_events')).toBe(1);
  });
  it('store outbox timestamps as NULL by default', async () => {
    const id = await newOrder();
    await t.run("INSERT INTO order_events (order_id, event_type) VALUES (?, 'order.created')", id);
    const [e] = await t.rows<{published_at: string | null; processed_at: string | null}>('SELECT published_at, processed_at FROM order_events');
    expect(e).toEqual({published_at: null, processed_at: null});
  });
});

describe('D1 batch atomicity (purchase statements)', () => {
  it('commits all four statements together on success', async () => {
    await t.db.batch(purchase(1, 1, 1, KEY_A));
    expect(await counts()).toEqual({orders: 1, items: 1, events: 1});
    expect(await stock(1)).toBe(4);
    const [item] = await t.rows<{quantity: number; unit_price_cents: number}>('SELECT quantity, unit_price_cents FROM order_items');
    expect(item).toEqual({quantity: 1, unit_price_cents: 2500});
  });
  it('rolls back the earlier statements when the LAST statement fails', async () => {
    await rejects(t.db.batch(purchase(1, 1, 1, KEY_A, 'order.shipped')), /CHECK constraint failed/i);
    expect(await counts()).toEqual({orders: 0, items: 0, events: 0});
    expect(await stock(1)).toBe(5);
  });
  it('rolls back the order when the stock CHECK fails (qty greater than stock)', async () => {
    await rejects(t.db.batch(purchase(1, 2, 2, KEY_A)), /CHECK constraint failed/i);
    expect(await counts()).toEqual({orders: 0, items: 0, events: 0});
    expect(await stock(2)).toBe(1);
  });
  it('rolls back a duplicate request key and leaves stock decremented only once', async () => {
    await t.db.batch(purchase(1, 1, 1, KEY_A));
    await rejects(t.db.batch(purchase(1, 1, 1, KEY_A)), /UNIQUE constraint failed: orders\.request_key/i);
    expect(await counts()).toEqual({orders: 1, items: 1, events: 1});
    expect(await stock(1)).toBe(4);
  });
  it('rolls back an unknown customer through the foreign key', async () => {
    await rejects(t.db.batch(purchase(999, 1, 1, KEY_A)), /FOREIGN KEY constraint failed/i);
    expect(await counts()).toEqual({orders: 0, items: 0, events: 0});
    expect(await stock(1)).toBe(5);
  });
  it('rolls back an unknown book through the NOT NULL price snapshot', async () => {
    await rejects(t.db.batch(purchase(1, 999, 1, KEY_A)), /NOT NULL constraint failed: order_items\.unit_price_cents/i);
    expect(await counts()).toEqual({orders: 0, items: 0, events: 0});
    expect(await stock(1)).toBe(5);
  });
});
