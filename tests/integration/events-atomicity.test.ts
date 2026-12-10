import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {createTestDb, type FreshDb} from '../fixtures/db';
import {buy, resetFixture, setStock} from '../fixtures/data';
import {handleOrderCreated} from '../../src/services/events';

// E4 — AC-EVT-L-08: consumer failure leaves nothing behind and a retry succeeds.
let t: FreshDb;
beforeAll(async () => { t = await createTestDb(); }, 180_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => {
  await t.run('DROP TRIGGER IF EXISTS fail_sales');
  await resetFixture(t);
  await setStock(t, 1, 1000);
});

describe('AC-EVT-L-08 atomicity and retry', () => {
  it('a failing aggregate statement rolls back the inbox row and processed_at; the retry succeeds', async () => {
    const {eventId} = await buy(t, {qty: 2, createdAt: '2026-12-01 09:00:00'});
    await t.run("CREATE TRIGGER fail_sales BEFORE INSERT ON sales_daily BEGIN SELECT RAISE(ABORT, 'forced failure'); END");
    await expect(handleOrderCreated(t.db, eventId)).rejects.toThrow();
    expect(await t.count('processed_events')).toBe(0);
    expect(await t.count('sales_daily')).toBe(0);
    expect((await t.rows<{processed_at: string | null}>('SELECT processed_at FROM order_events WHERE id = ?', eventId))[0]!.processed_at).toBeNull();
    await t.run('DROP TRIGGER fail_sales');
    expect(await handleOrderCreated(t.db, eventId)).toBe('processed');
    expect(await t.rows('SELECT sales_date, book_id, units_sold, revenue_cents FROM sales_daily')).toEqual([{sales_date: '2026-12-01', book_id: 1, units_sold: 2, revenue_cents: 5000}]);
    expect(await t.count('processed_events')).toBe(1);
  });
  it('a failure on an existing aggregate row (update path) also rolls back the whole batch', async () => {
    const a = await buy(t, {qty: 1, createdAt: '2026-12-01 09:00:00'});
    const b = await buy(t, {qty: 3, createdAt: '2026-12-01 10:00:00'});
    await handleOrderCreated(t.db, a.eventId);
    await t.run("CREATE TRIGGER fail_sales BEFORE INSERT ON sales_daily BEGIN SELECT RAISE(ABORT, 'forced failure'); END");
    await expect(handleOrderCreated(t.db, b.eventId)).rejects.toThrow();
    expect(await t.rows('SELECT units_sold FROM sales_daily')).toEqual([{units_sold: 1}]);
    expect(await t.count('processed_events')).toBe(1);
    await t.run('DROP TRIGGER fail_sales');
    expect(await handleOrderCreated(t.db, b.eventId)).toBe('processed');
    expect(await t.rows('SELECT units_sold FROM sales_daily')).toEqual([{units_sold: 4}]);
  });
});
