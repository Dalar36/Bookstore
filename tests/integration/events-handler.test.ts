import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {createTestDb, type FreshDb} from '../fixtures/db';
import {buy, resetFixture, setStock} from '../fixtures/data';
import {handleOrderCreated} from '../../src/services/events';

// E2 + E3 — AC-EVT-L-05, 06, 07, 09 (specs/003-events-lite). The real handler runs against a fresh migrated local D1.
let t: FreshDb;
beforeAll(async () => { t = await createTestDb(); }, 180_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => {
  await resetFixture(t);
  await setStock(t, 1, 1000);
  await setStock(t, 2, 1000);
});

type Sale = {sales_date: string; book_id: number; units_sold: number; revenue_cents: number};
const sales = () => t.rows<Sale>('SELECT sales_date, book_id, units_sold, revenue_cents FROM sales_daily ORDER BY sales_date, book_id');
const rebuilt = () => t.rows<Sale>(
  'SELECT date(o.created_at) AS sales_date, i.book_id AS book_id, SUM(i.quantity) AS units_sold, SUM(i.quantity * i.unit_price_cents) AS revenue_cents ' +
  'FROM orders o JOIN order_items i ON i.order_id = o.id GROUP BY 1, 2 ORDER BY 1, 2');

describe('AC-EVT-L-06 aggregate correctness', () => {
  it('three same-day orders of one book (1, 2, 1 at 2500) give one row: 4 units, 10000 cents', async () => {
    const ids = [
      (await buy(t, {qty: 1, createdAt: '2026-12-01 09:00:00'})).eventId,
      (await buy(t, {qty: 2, createdAt: '2026-12-01 15:30:00'})).eventId,
      (await buy(t, {qty: 1, createdAt: '2026-12-01 23:59:59'})).eventId,
    ];
    for (const id of ids) expect(await handleOrderCreated(t.db, id)).toBe('processed');
    expect(await sales()).toEqual([{sales_date: '2026-12-01', book_id: 1, units_sold: 4, revenue_cents: 10000}]);
  });
  it('another book and another UTC day get their own rows (23:59:59 and 00:00:00 differ)', async () => {
    const ids = [
      (await buy(t, {bookId: 1, qty: 1, createdAt: '2026-12-01 23:59:59'})).eventId,
      (await buy(t, {bookId: 1, qty: 1, createdAt: '2026-12-02 00:00:00'})).eventId,
      (await buy(t, {bookId: 2, qty: 3, createdAt: '2026-12-01 10:00:00'})).eventId,
    ];
    for (const id of ids) await handleOrderCreated(t.db, id);
    expect(await sales()).toEqual([
      {sales_date: '2026-12-01', book_id: 1, units_sold: 1, revenue_cents: 2500},
      {sales_date: '2026-12-01', book_id: 2, units_sold: 3, revenue_cents: 9600},
      {sales_date: '2026-12-02', book_id: 1, units_sold: 1, revenue_cents: 2500},
    ]);
  });
  it('uses the stored order price, not the current catalog price', async () => {
    const {eventId} = await buy(t, {qty: 2, createdAt: '2026-12-01 09:00:00'});
    await t.run('UPDATE books SET price_cents = 9999 WHERE id = 1');
    await handleOrderCreated(t.db, eventId);
    expect((await sales())[0]).toMatchObject({units_sold: 2, revenue_cents: 5000});
  });
  it('marks order_events.processed_at and records the inbox row', async () => {
    const {eventId} = await buy(t);
    expect((await t.rows<{processed_at: string | null}>('SELECT processed_at FROM order_events WHERE id = ?', eventId))[0]!.processed_at).toBeNull();
    await handleOrderCreated(t.db, eventId);
    expect((await t.rows<{processed_at: string | null}>('SELECT processed_at FROM order_events WHERE id = ?', eventId))[0]!.processed_at).not.toBeNull();
    expect(await t.rows('SELECT event_id FROM processed_events')).toEqual([{event_id: eventId}]);
  });
});

describe('AC-EVT-L-07 rebuild check', () => {
  it('sales_daily equals the aggregate computed from orders and order_items after all events are handled (shuffled order)', async () => {
    const days = ['2026-12-01 08:00:00', '2026-12-01 20:00:00', '2026-12-02 00:00:00', '2026-12-02 12:00:00', '2026-12-03 23:59:59'];
    const ids: number[] = [];
    let n = 0;
    for (const createdAt of days) for (const bookId of [1, 2]) ids.push((await buy(t, {bookId, qty: (n++ % 3) + 1, customerId: (n % 2) + 1, createdAt})).eventId);
    expect(ids).toHaveLength(10);
    const shuffled = [...ids].reverse().map((id, i, a) => (i % 2 === 0 ? id : a[a.length - 1 - i]!)).concat([]);
    const order = Array.from(new Set([...shuffled, ...ids]));
    for (const id of order) await handleOrderCreated(t.db, id);
    const got = await sales();
    const want = await rebuilt();
    console.log('EVT rebuild rows=' + got.length + ' events=' + ids.length);
    expect(got.length).toBeGreaterThan(0);
    expect(got).toEqual(want);
    expect(await t.count('processed_events')).toBe(ids.length);
  });
});

describe('AC-EVT-L-05 idempotent handling and AC-EVT-L-09 unknown event', () => {
  it('handling the same event twice changes sales_daily once', async () => {
    const {eventId} = await buy(t, {qty: 2, createdAt: '2026-12-01 09:00:00'});
    expect(await handleOrderCreated(t.db, eventId)).toBe('processed');
    const afterFirst = await sales();
    const processedAt = (await t.rows<{processed_at: string}>('SELECT processed_at FROM order_events WHERE id = ?', eventId))[0]!.processed_at;
    expect(await handleOrderCreated(t.db, eventId)).toBe('duplicate');
    expect(await handleOrderCreated(t.db, eventId)).toBe('duplicate');
    expect(await sales()).toEqual(afterFirst);
    expect(afterFirst).toEqual([{sales_date: '2026-12-01', book_id: 1, units_sold: 2, revenue_cents: 5000}]);
    expect(await t.count('processed_events')).toBe(1);
    expect((await t.rows<{processed_at: string}>('SELECT processed_at FROM order_events WHERE id = ?', eventId))[0]!.processed_at).toBe(processedAt);
  });
  it('an unknown event id returns not_found and writes nothing', async () => {
    await buy(t);
    expect(await handleOrderCreated(t.db, 999999)).toBe('not_found');
    expect(await t.count('processed_events')).toBe(0);
    expect(await t.count('sales_daily')).toBe(0);
  });
});
