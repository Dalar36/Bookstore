// TEST ONLY. Deliberately UNSAFE purchase (read stock, wait, then write, no transaction) used as the
// negative control NC-1. It must never be imported from src/ (negative-control.test.ts checks this).
import type {TestDb} from '../fixtures/db';

export type UnsafeInput = {customerId: number; bookId: number; qty: number; requestKey: string};

export async function unsafePurchase(t: TestDb, input: UnsafeInput, delayMs: number): Promise<'ok' | 'insufficient' | 'error'> {
  try {
    const book = await t.db.prepare('SELECT stock, price_cents FROM books WHERE id = ?').bind(input.bookId).first<{stock: number; price_cents: number}>();
    if (!book || book.stock < input.qty) return 'insufficient';
    if (delayMs > 0) await new Promise(r => setTimeout(r, delayMs));
    await t.run('INSERT INTO orders (customer_id, request_key) VALUES (?, ?)', input.customerId, input.requestKey);
    await t.run('UPDATE books SET stock = stock - ? WHERE id = ?', input.qty, input.bookId);
    const [order] = await t.rows<{id: number}>('SELECT id FROM orders WHERE request_key = ?', input.requestKey);
    await t.run('INSERT INTO order_items (order_id, book_id, quantity, unit_price_cents) VALUES (?, ?, ?, ?)', order!.id, input.bookId, input.qty, book.price_cents);
    await t.run("INSERT INTO order_events (order_id, event_type) VALUES (?, 'order.created')", order!.id);
    return 'ok';
  } catch {
    return 'error';
  }
}
