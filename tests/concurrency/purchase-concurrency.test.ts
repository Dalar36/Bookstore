import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {openTestDb, type TestDb} from '../fixtures/db';
import {newKey, resetFixture} from '../fixtures/data';
import {readOutcome, violations} from './outcome';

// T7 — AC-ORDER-03: two parallel purchases of the last copy, 20 trials, each on a freshly reset fixture.
const need = (name: string) => { const v = process.env[name]; if (!v) throw new Error(name + ' is not set; run npm run test:integration'); return v; };
const base = need('TEST_WRITES_BASE_URL');
let t: TestDb;
beforeAll(async () => { t = await openTestDb(need('TEST_CONFIG_WRITES'), need('TEST_STATE_WRITES')); }, 120_000);
afterAll(async () => { await t?.close(); }, 60_000);

const post = (body: unknown) => fetch(base + '/api/orders', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
const TRIALS = 20;

describe('AC-ORDER-03 concurrent purchase of the last copy', () => {
  it('over ' + TRIALS + ' trials exactly one request wins every time', async () => {
    let good = 0;
    const problems: string[] = [];
    for (let i = 0; i < TRIALS; i++) {
      await resetFixture(t); // book 2 has stock 1
      const [a, b] = await Promise.all([
        post({customerId: 1, bookId: 2, qty: 1, requestKey: newKey()}),
        post({customerId: 2, bookId: 2, qty: 1, requestKey: newKey()}),
      ]);
      const statuses = [a.status, b.status].sort();
      const codes = [await a.json(), await b.json()] as Array<{error?: {code: string}}>;
      const o = await readOutcome(t, 2, statuses.filter(s => s === 201).length);
      const v = violations(o, 1);
      const ok = JSON.stringify(statuses) === '[201,409]' && o.stock === 0 && o.orders === 1 && o.items === 1 && o.events === 1 &&
        v.length === 0 && codes.some(c => c.error?.code === 'INSUFFICIENT_STOCK');
      if (ok) good++; else problems.push('trial ' + i + ': statuses ' + JSON.stringify(statuses) + ' outcome ' + JSON.stringify(o) + ' ' + v.join(','));
    }
    console.log('AC03 trials=' + TRIALS + ' correct=' + good);
    expect(problems).toEqual([]);
    expect(good).toBe(TRIALS);
  }, 240_000);
});
