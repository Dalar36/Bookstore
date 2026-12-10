// Events inbox, daily sales and outbox drain (specs/003-events-lite). Plain functions over D1; no Queue, no cron.
// Db is a structural subset of D1Database so tests and a future Queue consumer can pass either.
export type Stmt = {
  bind(...values: (string | number | null)[]): Stmt;
  run(): Promise<unknown>;
  all<T = Record<string, unknown>>(): Promise<{results: T[]}>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
};
export type Db = {prepare(sql: string): Stmt; batch(statements: Stmt[]): Promise<unknown[]>};
export type HandleResult = 'processed' | 'duplicate' | 'not_found';
export type OutboxEvent = {id: number; orderId: number; eventType: string; createdAt: string};
export type DrainResult = {attempted: number; published: number; failed: number};

// Inbox pattern: the inbox insert, the aggregate upsert and processed_at are ONE batch. A duplicate fails the
// primary key of processed_events and rolls the whole batch back, so sales_daily can never be counted twice.
export async function handleOrderCreated(db: Db, eventId: number): Promise<HandleResult> {
  try {
    await db.batch([
      db.prepare('INSERT INTO processed_events (event_id) VALUES (?)').bind(eventId),
      db.prepare(
        'INSERT INTO sales_daily (sales_date, book_id, units_sold, revenue_cents) ' +
        'SELECT date(o.created_at), i.book_id, i.quantity, i.quantity * i.unit_price_cents ' +
        'FROM order_events e JOIN orders o ON o.id = e.order_id JOIN order_items i ON i.order_id = o.id ' +
        "WHERE e.id = ? AND e.event_type = 'order.created' " +
        'ON CONFLICT(sales_date, book_id) DO UPDATE SET ' +
        'units_sold = units_sold + excluded.units_sold, revenue_cents = revenue_cents + excluded.revenue_cents').bind(eventId),
      db.prepare('UPDATE order_events SET processed_at = CURRENT_TIMESTAMP WHERE id = ? AND processed_at IS NULL').bind(eventId),
    ]);
    return 'processed';
  } catch (err) {
    // Parameterized reads only; the error text is never parsed.
    const done = await db.prepare('SELECT 1 AS x FROM processed_events WHERE event_id = ?').bind(eventId).first();
    if (done) return 'duplicate';
    const event = await db.prepare('SELECT 1 AS x FROM order_events WHERE id = ?').bind(eventId).first();
    if (!event) return 'not_found';
    throw err;
  }
}

export async function listUnpublishedEvents(db: Db, limit = 50): Promise<OutboxEvent[]> {
  const {results} = await db.prepare(
    'SELECT id, order_id AS orderId, event_type AS eventType, created_at AS createdAt ' +
    'FROM order_events WHERE published_at IS NULL ORDER BY id LIMIT ?').bind(limit).all<OutboxEvent>();
  return results;
}

// At-least-once: publish first, mark second. A failed publish leaves the event unpublished and the drain continues.
export async function drainOutbox(db: Db, publish: (event: OutboxEvent) => Promise<void>, limit = 50): Promise<DrainResult> {
  const events = await listUnpublishedEvents(db, limit);
  const result: DrainResult = {attempted: events.length, published: 0, failed: 0};
  for (const event of events) {
    try {
      await publish(event);
    } catch {
      result.failed++;
      continue;
    }
    await db.prepare('UPDATE order_events SET published_at = CURRENT_TIMESTAMP WHERE id = ? AND published_at IS NULL').bind(event.id).run();
    result.published++;
  }
  return result;
}
