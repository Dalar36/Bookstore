import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {createTestDb, type FreshDb} from '../fixtures/db';
import {buy, resetFixture, setStock} from '../fixtures/data';

// E1 — constraint tests for migration 0002 (specs/003-events-lite). Real migrations, fresh local D1.
let t: FreshDb;
let eventId: number;
beforeAll(async () => { t = await createTestDb(); }, 180_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => {
  await resetFixture(t);
  await setStock(t, 1, 100);
  eventId = (await buy(t)).eventId;
});

async function rejects(p: Promise<unknown>, pattern: RegExp) {
  let error: unknown;
  try { await p; } catch (e) { error = e; }
  expect(error, 'the statement must be rejected').toBeDefined();
  const e = error as {message?: string; cause?: {message?: string}};
  expect(String(e?.message ?? error) + ' ' + String(e?.cause?.message ?? '')).toMatch(pattern);
}
const sale = (date: string, book: number, units: number, revenue: number) =>
  t.run('INSERT INTO sales_daily (sales_date, book_id, units_sold, revenue_cents) VALUES (?, ?, ?, ?)', date, book, units, revenue);

describe('processed_events', () => {
  it('accepts one row per event and rejects a duplicate event id', async () => {
    await t.run('INSERT INTO processed_events (event_id) VALUES (?)', eventId);
    await rejects(t.run('INSERT INTO processed_events (event_id) VALUES (?)', eventId), /UNIQUE constraint failed: processed_events\.event_id/i);
    expect(await t.count('processed_events')).toBe(1);
  });
  it('rejects an unknown event id (foreign key)', async () => {
    await rejects(t.run('INSERT INTO processed_events (event_id) VALUES (999999)'), /FOREIGN KEY constraint failed/i);
    expect(await t.count('processed_events')).toBe(0);
  });
  it('stores processed_at automatically', async () => {
    await t.run('INSERT INTO processed_events (event_id) VALUES (?)', eventId);
    const [r] = await t.rows<{processed_at: string}>('SELECT processed_at FROM processed_events');
    expect(r!.processed_at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });
});

describe('sales_daily', () => {
  it('accepts a valid row and rejects a duplicate (sales_date, book_id)', async () => {
    await sale('2026-12-01', 1, 2, 5000);
    await rejects(sale('2026-12-01', 1, 1, 2500), /UNIQUE constraint failed: sales_daily\.sales_date, sales_daily\.book_id/i);
    await sale('2026-12-02', 1, 1, 2500);
    await sale('2026-12-01', 2, 1, 3200);
    expect(await t.count('sales_daily')).toBe(3);
  });
  it.each([['2026-1-1'], ['yesterday'], ['2026/12/01'], ['20261201'], ['2026-12-01T00:00:00'], ['']])('rejects the malformed date %s', async (d) => {
    await rejects(sale(d, 1, 1, 100), /CHECK constraint failed/i);
    expect(await t.count('sales_daily')).toBe(0);
  });
  it('rejects negative units and negative revenue', async () => {
    await rejects(sale('2026-12-01', 1, -1, 100), /CHECK constraint failed/i);
    await rejects(sale('2026-12-01', 1, 1, -1), /CHECK constraint failed/i);
    expect(await t.count('sales_daily')).toBe(0);
  });
  it('rejects an unknown book id (foreign key)', async () => {
    await rejects(sale('2026-12-01', 999, 1, 100), /FOREIGN KEY constraint failed/i);
    expect(await t.count('sales_daily')).toBe(0);
  });
});

describe('batch atomicity at the SQL level', () => {
  it('a failing second statement leaves no processed_events row', async () => {
    await rejects(t.db.batch([
      t.db.prepare('INSERT INTO processed_events (event_id) VALUES (?)').bind(eventId),
      t.db.prepare('INSERT INTO sales_daily (sales_date, book_id, units_sold, revenue_cents) VALUES (?, ?, ?, ?)').bind('2026-12-01', 1, -5, 100),
    ]), /CHECK constraint failed/i);
    expect(await t.count('processed_events')).toBe(0);
    expect(await t.count('sales_daily')).toBe(0);
  });
  it('reset() clears the new tables before their parents', async () => {
    await t.run('INSERT INTO processed_events (event_id) VALUES (?)', eventId);
    await sale('2026-12-01', 1, 1, 100);
    await t.reset();
    expect(await t.count('processed_events')).toBe(0);
    expect(await t.count('sales_daily')).toBe(0);
    expect(await t.count('books')).toBe(0);
  });
});
