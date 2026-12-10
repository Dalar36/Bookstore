import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {createTestDb, type FreshDb} from '../fixtures/db';
import {buy, resetFixture, setStock} from '../fixtures/data';
import {handleOrderCreated} from '../../src/services/events';

// E5 — AC-EVT-L-10: two parallel handlers for one event, 20 trials on fresh fixtures.
let t: FreshDb;
beforeAll(async () => { t = await createTestDb(); }, 180_000);
afterAll(async () => { await t?.close(); }, 60_000);

describe('AC-EVT-L-10 parallel duplicate handling', () => {
  it('gives one processed and one duplicate and counts the sale once in every trial', async () => {
    let good = 0;
    const problems: string[] = [];
    for (let i = 0; i < 20; i++) {
      await resetFixture(t);
      await setStock(t, 1, 100);
      const {eventId} = await buy(t, {qty: 2, createdAt: '2026-12-01 09:00:00'});
      const results = await Promise.all([handleOrderCreated(t.db, eventId), handleOrderCreated(t.db, eventId)]);
      const sorted = [...results].sort();
      const rows = await t.rows<{units_sold: number; revenue_cents: number}>('SELECT units_sold, revenue_cents FROM sales_daily');
      const ok = JSON.stringify(sorted) === '["duplicate","processed"]' && rows.length === 1 && rows[0]!.units_sold === 2 && rows[0]!.revenue_cents === 5000 && (await t.count('processed_events')) === 1;
      if (ok) good++; else problems.push('trial ' + i + ': ' + JSON.stringify(sorted) + ' rows ' + JSON.stringify(rows));
    }
    console.log('EVT parallel trials=20 correct=' + good);
    expect(problems).toEqual([]);
    expect(good).toBe(20);
  }, 240_000);
});
