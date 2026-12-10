import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {openTestDb, type TestDb} from '../fixtures/db';
import {counts, newKey, resetFixture} from '../fixtures/data';

// T5 — AC-ORDER-05: one order.created outbox row per successful order, written in the purchase transaction.
const need = (name: string) => { const v = process.env[name]; if (!v) throw new Error(name + ' is not set; run npm run test:integration'); return v; };
const base = need('TEST_WRITES_BASE_URL');
let t: TestDb;
beforeAll(async () => { t = await openTestDb(need('TEST_CONFIG_WRITES'), need('TEST_STATE_WRITES')); }, 120_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => { await resetFixture(t); });

const post = (body: unknown) => fetch(base + '/api/orders', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
const valid = (over: Record<string, unknown> = {}) => ({customerId: 1, bookId: 1, qty: 1, requestKey: newKey(), ...over});
const events = () => t.rows<{id: number; order_id: number; event_type: string; published_at: string | null; processed_at: string | null}>(
  'SELECT id, order_id, event_type, published_at, processed_at FROM order_events ORDER BY id');

describe('AC-ORDER-05 outbox', () => {
  it('a successful order has exactly one order.created event with NULL published_at and processed_at', async () => {
    const r = await post(valid());
    expect(r.status).toBe(201);
    const receipt = await r.json() as {orderId: number};
    const ev = await events();
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({order_id: receipt.orderId, event_type: 'order.created', published_at: null, processed_at: null});
  });
  it('two successful orders produce two events, one per order', async () => {
    const a = await (await post(valid())).json() as {orderId: number};
    const b = await (await post(valid({customerId: 2}))).json() as {orderId: number};
    const ev = await events();
    expect(ev.map(e => e.order_id).sort()).toEqual([a.orderId, b.orderId].sort());
  });
  it('a replay adds no second event', async () => {
    const body = valid();
    await post(body);
    for (let i = 0; i < 3; i++) expect((await post(body)).status).toBe(200);
    expect(await events()).toHaveLength(1);
  });
  it('rejected purchases (stock, conflict, invalid, unknown ids) add no event', async () => {
    const key = newKey();
    await post(valid({requestKey: key}));
    const before = await events();
    const attempts = [valid({bookId: 3}), valid({requestKey: key, qty: 2}), valid({qty: 0}), valid({customerId: 99999}), valid({bookId: 99999})];
    for (const a of attempts) expect((await post(a)).status).toBeGreaterThanOrEqual(400);
    expect(await events()).toEqual(before);
    expect(await counts(t)).toEqual({orders: 1, items: 1, events: 1});
  });
});
