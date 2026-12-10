// Atomic purchase (specs/002-purchase FR-ORDER-04..09). One D1 batch; constraints inside the
// transaction (CHECK stock >= 0, UNIQUE request_key, foreign keys, NOT NULL price snapshot) are the guarantee.
// The diagnosis after a rollback explains the failure; it never parses D1 error text.
import type {ErrorCode} from '../http';
import type {PurchaseInput} from './validate-purchase';

export type Receipt = {orderId: number; bookId: number; qty: number; unitPriceCents: number; totalCents: number};
export type PurchaseFailure = {ok: false; status: 404 | 409 | 500; code: ErrorCode; message: string};
export type PurchaseResult = {ok: true; status: 200 | 201; receipt: Receipt} | PurchaseFailure;

const internal = (): PurchaseFailure => ({ok: false, status: 500, code: 'INTERNAL_ERROR', message: 'The purchase could not be completed.'});

// Receipt built from stored rows, never from the current catalog price.
export async function storedReceipt(db: D1Database, requestKey: string): Promise<Receipt | null> {
  const row = await db.prepare(
    'SELECT o.id AS orderId, i.book_id AS bookId, i.quantity AS qty, i.unit_price_cents AS unitPriceCents ' +
    'FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.request_key = ?').bind(requestKey)
    .first<{orderId: number; bookId: number; qty: number; unitPriceCents: number}>();
  return row ? {...row, totalCents: row.qty * row.unitPriceCents} : null;
}

export async function purchaseBook(db: D1Database, input: PurchaseInput): Promise<PurchaseResult> {
  const {customerId, bookId, qty, requestKey} = input;
  try {
    await db.batch([
      db.prepare('INSERT INTO orders (customer_id, request_key) VALUES (?, ?)').bind(customerId, requestKey),
      db.prepare('UPDATE books SET stock = stock - ? WHERE id = ?').bind(qty, bookId),
      db.prepare('INSERT INTO order_items (order_id, book_id, quantity, unit_price_cents) ' +
        'SELECT o.id, ?, ?, (SELECT price_cents FROM books WHERE id = ?) FROM orders o WHERE o.request_key = ?')
        .bind(bookId, qty, bookId, requestKey),
      db.prepare("INSERT INTO order_events (order_id, event_type) SELECT id, 'order.created' FROM orders WHERE request_key = ?")
        .bind(requestKey),
    ]);
  } catch (err) {
    return diagnose(db, input, err);
  }
  const receipt = await storedReceipt(db, requestKey);
  if (!receipt) { console.error('purchase committed but its receipt could not be read'); return internal(); }
  return {ok: true, status: 201, receipt};
}

// Fixed order, parameterized reads only: 1 key exists (replay or conflict), 2 book, 3 customer, 4 stock, 5 internal error.
async function diagnose(db: D1Database, input: PurchaseInput, err: unknown): Promise<PurchaseResult> {
  const existing = await db.prepare(
    'SELECT o.customer_id AS customerId, i.book_id AS bookId, i.quantity AS qty ' +
    'FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.request_key = ?').bind(input.requestKey)
    .first<{customerId: number; bookId: number; qty: number}>();
  if (existing) {
    if (existing.customerId !== input.customerId || existing.bookId !== input.bookId || existing.qty !== input.qty) {
      return {ok: false, status: 409, code: 'IDEMPOTENCY_CONFLICT', message: 'This request key was already used for a different purchase.'};
    }
    const receipt = await storedReceipt(db, input.requestKey);
    if (receipt) return {ok: true, status: 200, receipt};
  }
  const book = await db.prepare('SELECT stock FROM books WHERE id = ?').bind(input.bookId).first<{stock: number}>();
  if (!book) return {ok: false, status: 404, code: 'BOOK_NOT_FOUND', message: 'Book not found.'};
  const customer = await db.prepare('SELECT 1 AS ok FROM customers WHERE id = ?').bind(input.customerId).first();
  if (!customer) return {ok: false, status: 404, code: 'CUSTOMER_NOT_FOUND', message: 'Customer not found.'};
  if (book.stock < input.qty) {
    return {ok: false, status: 409, code: 'INSUFFICIENT_STOCK', message: 'Only ' + book.stock + ' copies available.'};
  }
  // Server-side only; never includes the request key or payload.
  console.error('purchase failed unexpectedly:', err instanceof Error ? err.message : 'unknown error');
  return internal();
}
