import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {openTestDb, type TestDb} from '../fixtures/db';
import {counts, newKey, resetFixture, setStock, stockOf} from '../fixtures/data';

// T4 — AC-ORDER-04 idempotency against the real local Worker (WRITES_ENABLED=true) and its D1.
const need = (name: string) => { const v = process.env[name]; if (!v) throw new Error(name + ' is not set; run npm run test:integration'); return v; };
const base = need('TEST_WRITES_BASE_URL');
let t: TestDb;
beforeAll(async () => { t = await openTestDb(need('TEST_CONFIG_WRITES'), need('TEST_STATE_WRITES')); }, 120_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => { await resetFixture(t); });

const post = (body: unknown) => fetch(base + '/api/orders', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
const valid = (over: Record<string, unknown> = {}) => ({customerId: 1, bookId: 1, qty: 1, requestKey: newKey(), ...over});
type Err = {error: {code: string; message: string}};

describe('AC-ORDER-04 same key and same payload', () => {
  it('returns 201 then 200 with an identical receipt; one order; stock decremented once', async () => {
    const body = valid();
    const first = await post(body);
    expect(first.status).toBe(201);
    const receipt = await first.json();
    const second = await post(body);
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual(receipt);
    expect(await counts(t)).toEqual({orders: 1, items: 1, events: 1});
    expect(await stockOf(t, 1)).toBe(4);
  });
  it('treats an upper-case copy of the same UUID as the same key', async () => {
    const key = newKey();
    expect((await post(valid({requestKey: key}))).status).toBe(201);
    const again = await post(valid({requestKey: key.toUpperCase()}));
    expect(again.status).toBe(200);
    expect((await counts(t)).orders).toBe(1);
  });
  it('replays the STORED price after the catalog price changes', async () => {
    const body = valid();
    const receipt = await (await post(body)).json();
    await t.run('UPDATE books SET price_cents = 9999 WHERE id = 1');
    const replay = await post(body);
    expect(replay.status).toBe(200);
    const again = await replay.json();
    expect(again).toEqual(receipt);
    expect(again).toMatchObject({unitPriceCents: 2500, totalCents: 2500});
  });
  it('still replays with 200 when stock is now 0 (the last copy was this order)', async () => {
    const body = valid({bookId: 2});
    expect((await post(body)).status).toBe(201);
    expect(await stockOf(t, 2)).toBe(0);
    const replay = await post(body);
    expect(replay.status).toBe(200);
    expect(await stockOf(t, 2)).toBe(0);
    expect(await counts(t)).toEqual({orders: 1, items: 1, events: 1});
  });
  it('replay writes nothing: no second event and no stock change', async () => {
    const body = valid({qty: 2});
    await post(body);
    const before = {c: await counts(t), s: await stockOf(t, 1)};
    for (let i = 0; i < 3; i++) expect((await post(body)).status).toBe(200);
    expect({c: await counts(t), s: await stockOf(t, 1)}).toEqual(before);
  });
});

describe('AC-ORDER-04 same key, different payload', () => {
  it.each([
    ['qty', {qty: 2}], ['book', {bookId: 2}], ['customer', {customerId: 2}],
  ])('a changed %s returns 409 IDEMPOTENCY_CONFLICT and changes nothing', async (_name, change) => {
    const key = newKey();
    expect((await post(valid({requestKey: key}))).status).toBe(201);
    const before = {c: await counts(t), s1: await stockOf(t, 1), s2: await stockOf(t, 2)};
    const r = await post(valid({requestKey: key, ...change}));
    expect(r.status).toBe(409);
    expect(((await r.json()) as Err).error.code).toBe('IDEMPOTENCY_CONFLICT');
    expect({c: await counts(t), s1: await stockOf(t, 1), s2: await stockOf(t, 2)}).toEqual(before);
  });
  it('uses a different code from INSUFFICIENT_STOCK', async () => {
    const key = newKey();
    await post(valid({requestKey: key}));
    const conflict = ((await (await post(valid({requestKey: key, qty: 3}))).json()) as Err).error.code;
    const soldOut = ((await (await post(valid({bookId: 3}))).json()) as Err).error.code;
    expect(conflict).toBe('IDEMPOTENCY_CONFLICT');
    expect(soldOut).toBe('INSUFFICIENT_STOCK');
    expect(conflict).not.toBe(soldOut);
  });
});

describe('AC-ORDER-04 parallel requests with the same key and payload', () => {
  it('give one 201 and one 200 with the same receipt, one order, stock decremented once', async () => {
    const body = valid();
    const [a, b] = await Promise.all([post(body), post(body)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(await a.json()).toEqual(await b.json());
    expect(await counts(t)).toEqual({orders: 1, items: 1, events: 1});
    expect(await stockOf(t, 1)).toBe(4);
  });
  it('on the last copy: one 201 and one 200, never a 409', async () => {
    await setStock(t, 1, 1);
    const body = valid();
    const [a, b] = await Promise.all([post(body), post(body)]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(await stockOf(t, 1)).toBe(0);
    expect((await counts(t)).orders).toBe(1);
  });
});
