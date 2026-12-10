// Shared outcome detector for AC-ORDER-03 and the negative control NC-1.
import type {TestDb} from '../fixtures/db';

export type Outcome = {stock: number; sold: number; orders: number; items: number; events: number; orphanOrders: number; successes: number};

export async function readOutcome(t: TestDb, bookId: number, successes: number): Promise<Outcome> {
  const one = async (sql: string, ...v: (string | number)[]) => ((await t.rows<{n: number | null}>(sql, ...v))[0]?.n ?? 0);
  return {
    stock: await one('SELECT stock AS n FROM books WHERE id = ?', bookId),
    sold: await one('SELECT COALESCE(SUM(quantity), 0) AS n FROM order_items WHERE book_id = ?', bookId),
    orders: await t.count('orders'), items: await t.count('order_items'), events: await t.count('order_events'),
    orphanOrders: await one('SELECT COUNT(*) AS n FROM orders o WHERE NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id) OR NOT EXISTS (SELECT 1 FROM order_events e WHERE e.order_id = o.id)'),
    successes,
  };
}

// The detector: returns the list of violated invariants (empty = the outcome is correct).
export function violations(o: Outcome, initialStock: number): string[] {
  const v: string[] = [];
  if (o.stock < 0) v.push('negative stock');
  if (o.successes > initialStock) v.push('oversold: ' + o.successes + ' successes for stock ' + initialStock);
  if (initialStock - o.sold !== o.stock) v.push('stock not conserved');
  if (o.orphanOrders > 0) v.push('orphan order');
  if (o.orders !== o.items || o.orders !== o.events) v.push('orders/items/events differ');
  return v;
}
