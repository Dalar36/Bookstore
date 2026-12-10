import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {openTestDb, type TestDb} from '../fixtures/db';
import {counts, newKey, resetFixture, stockOf} from '../fixtures/data';

// T6 — AC-ORDER-08 (write guard) and AC-ORDER-09 (error envelope, no leaks).
const need = (name: string) => { const v = process.env[name]; if (!v) throw new Error(name + ' is not set; run npm run test:integration'); return v; };
const baseOff = need('TEST_BASE_URL');          // WRITES_ENABLED=false
const baseOn = need('TEST_WRITES_BASE_URL');    // WRITES_ENABLED=true
let off: TestDb;
let on: TestDb;
beforeAll(async () => {
  off = await openTestDb(need('TEST_CONFIG_DEFAULT'), need('TEST_STATE_DEFAULT'));
  on = await openTestDb(need('TEST_CONFIG_WRITES'), need('TEST_STATE_WRITES'));
}, 120_000);
afterAll(async () => { await off?.close(); await on?.close(); }, 60_000);
beforeEach(async () => { await resetFixture(off); await resetFixture(on); });

const post = (base: string, body: unknown, raw = false) => fetch(base + '/api/orders', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: raw ? String(body) : JSON.stringify(body)});
const valid = (over: Record<string, unknown> = {}) => ({customerId: 1, bookId: 1, qty: 1, requestKey: newKey(), ...over});
const LEAK = /SQLITE|D1_ERROR|constraint|CHECK|UNIQUE|FOREIGN|NOT NULL|\.sql|\sat\s.+:\d+|stack/i;

describe('AC-ORDER-08 write guard', () => {
  it('WRITES_ENABLED=false returns 403 WRITES_DISABLED, writes nothing and leaves stock unchanged', async () => {
    const r = await post(baseOff, valid());
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({error: {code: 'WRITES_DISABLED'}});
    expect(await counts(off)).toEqual({orders: 0, items: 0, events: 0});
    expect([await stockOf(off, 1), await stockOf(off, 2), await stockOf(off, 3)]).toEqual([5, 1, 0]);
  });
  it('the guard runs before validation: an invalid body is also 403, not 400', async () => {
    const r = await post(baseOff, {qty: 0});
    expect(r.status).toBe(403);
    expect(((await r.json()) as {error: {code: string}}).error.code).toBe('WRITES_DISABLED');
  });
  it('the guard covers other mutating methods too', async () => {
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const r = await fetch(baseOff + '/api/orders', {method});
      expect(r.status).toBe(403);
    }
  });
});

describe('AC-ORDER-09 error envelope', () => {
  const key = newKey();
  const cases: [string, () => Promise<Response>, number, string][] = [
    ['invalid qty', () => post(baseOn, valid({qty: 0})), 400, 'INVALID_INPUT'],
    ['invalid JSON', () => post(baseOn, '{nope', true), 400, 'INVALID_INPUT'],
    ['unknown customer', () => post(baseOn, valid({customerId: 99999})), 404, 'CUSTOMER_NOT_FOUND'],
    ['unknown book', () => post(baseOn, valid({bookId: 99999})), 404, 'BOOK_NOT_FOUND'],
    ['sold out', () => post(baseOn, valid({bookId: 3})), 409, 'INSUFFICIENT_STOCK'],
    ['qty above stock', () => post(baseOn, valid({bookId: 2, qty: 2})), 409, 'INSUFFICIENT_STOCK'],
    ['writes disabled', () => post(baseOff, valid()), 403, 'WRITES_DISABLED'],
    ['unknown api route', () => fetch(baseOn + '/api/does-not-exist'), 404, 'NOT_FOUND'],
  ];
  it.each(cases)('%s has the exact envelope, the expected code and no internals', async (_name, send, status, code) => {
    const r = await send();
    expect(r.status).toBe(status);
    expect(r.headers.get('content-type') ?? '').toMatch(/application\/json/);
    const text = await r.text();
    const body = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['error']);
    const err = body.error as Record<string, unknown>;
    expect(Object.keys(err).sort()).toEqual(['code', 'message']);
    expect(err.code).toBe(code);
    expect(typeof err.message).toBe('string');
    expect(text).not.toMatch(LEAK);
  });
  it('the key conflict envelope also has the exact shape and no internals; its code differs from the stock conflict', async () => {
    expect((await post(baseOn, valid({requestKey: key}))).status).toBe(201);
    const r = await post(baseOn, valid({requestKey: key, qty: 3}));
    expect(r.status).toBe(409);
    const text = await r.text();
    const body = JSON.parse(text) as {error: {code: string; message: string}};
    expect(Object.keys(body)).toEqual(['error']);
    expect(Object.keys(body.error).sort()).toEqual(['code', 'message']);
    expect(body.error.code).toBe('IDEMPOTENCY_CONFLICT');
    expect(text).not.toMatch(LEAK);
    const sold = (await (await post(baseOn, valid({bookId: 3}))).json()) as {error: {code: string}};
    expect(sold.error.code).toBe('INSUFFICIENT_STOCK');
    expect(sold.error.code).not.toBe(body.error.code);
  });
});
