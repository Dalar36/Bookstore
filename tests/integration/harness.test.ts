import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {openTestDb, type TestDb} from '../fixtures/db';

const CORE_TABLES = ['categories', 'books', 'customers', 'orders', 'order_items', 'order_events'] as const;
import {counts, resetFixture, setStock, stockOf} from '../fixtures/data';

// T2 — the two local Workers and their fixtures (specs/002-purchase/tasks.md).
const need = (name: string) => { const v = process.env[name]; if (!v) throw new Error(name + ' is not set; run npm run test:integration'); return v; };
const urlDefault = need('TEST_BASE_URL');
const urlWrites = need('TEST_WRITES_BASE_URL');
let dbDefault: TestDb;
let dbWrites: TestDb;
beforeAll(async () => {
  dbDefault = await openTestDb(need('TEST_CONFIG_DEFAULT'), need('TEST_STATE_DEFAULT'));
  dbWrites = await openTestDb(need('TEST_CONFIG_WRITES'), need('TEST_STATE_WRITES'));
}, 120_000);
afterAll(async () => { await dbDefault?.close(); await dbWrites?.close(); }, 60_000);

const post = (base: string, body: unknown) => fetch(base + '/api/orders', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});

describe('two local workers', () => {
  it('both answer /api/health', async () => {
    for (const base of [urlDefault, urlWrites]) {
      const r = await fetch(base + '/api/health');
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({status: 'ok', d1: 1});
    }
  });
  it('the default worker (WRITES_ENABLED=false) rejects POST /api/orders with 403 WRITES_DISABLED', async () => {
    const r = await post(urlDefault, {});
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({error: {code: 'WRITES_DISABLED'}});
  });
  it('the writes worker (WRITES_ENABLED=true) passes the write guard', async () => {
    const r = await post(urlWrites, {});
    expect(r.status).not.toBe(403);
  });
});

describe('migrated local state and fixture reset', () => {
  for (const [name, get] of [['default', () => dbDefault], ['writes', () => dbWrites]] as const) {
    it(name + ' state has all six tables', async () => {
      const names = (await get().rows<{name: string}>("SELECT name FROM sqlite_master WHERE type = 'table'")).map(r => r.name);
      for (const t of CORE_TABLES) expect(names).toContain(t);
    });
    it(name + ' reset restores the exact fixture after a mutation', async () => {
      const t = get();
      await resetFixture(t);
      expect(await stockOf(t, 1)).toBe(5);
      await setStock(t, 1, 0);
      await t.run("INSERT INTO orders (customer_id, request_key) VALUES (1, '99999999-9999-4999-8999-999999999999')");
      expect((await counts(t)).orders).toBe(1);
      await resetFixture(t);
      expect(await counts(t)).toEqual({orders: 0, items: 0, events: 0});
      expect([await stockOf(t, 1), await stockOf(t, 2), await stockOf(t, 3)]).toEqual([5, 1, 0]);
      expect(await t.count('customers')).toBe(2);
    });
  }
});
