// Deterministic fixture rows shared by the integration tests (specs/002-purchase/data-model.md).
import type {TestDb} from './db';

export const KEYS = {
  a: '11111111-1111-4111-8111-111111111111',
  b: '22222222-2222-4222-8222-222222222222',
  c: '33333333-3333-4333-8333-333333333333',
} as const;
export const newKey = () => crypto.randomUUID();

// categories(1); customers 1 and 2; books 1 (stock 5), 2 (stock 1), 3 (stock 0).
export async function resetFixture(t: TestDb): Promise<void> {
  await t.reset();
  await t.run("INSERT INTO categories (id, name) VALUES (1, 'Databases')");
  await t.run("INSERT INTO customers (id, demo_code, display_name) VALUES (1, 'demo-a', 'Demo Customer A'), (2, 'demo-b', 'Demo Customer B')");
  await t.run('INSERT INTO books (id, category_id, title, author, description, price_cents, stock) VALUES ' +
    "(1, 1, 'Database Fundamentals', 'Alex Example', 'Relational models and beginner SQL', 2500, 5), " +
    "(2, 1, 'Practical Database Indexing', 'Mira Sample', NULL, 3200, 1), " +
    "(3, 1, 'Transactions and Data Integrity', 'Sam Demo', NULL, 2900, 0)");
}
export const stockOf = async (t: TestDb, id: number) =>
  (await t.rows<{stock: number}>('SELECT stock FROM books WHERE id = ?', id))[0]?.stock;
export const counts = async (t: TestDb) => ({
  orders: await t.count('orders'), items: await t.count('order_items'), events: await t.count('order_events'),
});
export const setStock = async (t: TestDb, id: number, stock: number) => { await t.run('UPDATE books SET stock = ? WHERE id = ?', stock, id); };

// Creates one order, item and order.created event with the same four statements as the purchase batch (spec 002).
// createdAt ('YYYY-MM-DD HH:MM:SS') overrides orders.created_at so tests can build multi-day data.
export async function buy(t: TestDb, o: {customerId?: number; bookId?: number; qty?: number; key?: string; createdAt?: string} = {}): Promise<{orderId: number; eventId: number}> {
  const customerId = o.customerId ?? 1, bookId = o.bookId ?? 1, qty = o.qty ?? 1, key = o.key ?? crypto.randomUUID();
  await t.db.batch([
    t.db.prepare('INSERT INTO orders (customer_id, request_key) VALUES (?, ?)').bind(customerId, key),
    t.db.prepare('UPDATE books SET stock = stock - ? WHERE id = ?').bind(qty, bookId),
    t.db.prepare('INSERT INTO order_items (order_id, book_id, quantity, unit_price_cents) SELECT o.id, ?, ?, (SELECT price_cents FROM books WHERE id = ?) FROM orders o WHERE o.request_key = ?').bind(bookId, qty, bookId, key),
    t.db.prepare("INSERT INTO order_events (order_id, event_type) SELECT id, 'order.created' FROM orders WHERE request_key = ?").bind(key),
  ]);
  const order = (await t.rows<{id: number}>('SELECT id FROM orders WHERE request_key = ?', key))[0]!;
  if (o.createdAt) await t.run('UPDATE orders SET created_at = ? WHERE id = ?', o.createdAt, order.id);
  const event = (await t.rows<{id: number}>('SELECT id FROM order_events WHERE order_id = ?', order.id))[0]!;
  return {orderId: order.id, eventId: event.id};
}
