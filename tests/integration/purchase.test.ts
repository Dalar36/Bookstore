import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {openTestDb, type TestDb} from '../fixtures/db';
import {counts, newKey, resetFixture, setStock, stockOf} from '../fixtures/data';

// T3 — AC-ORDER-01, 02, 06, 07 against the real local Worker (WRITES_ENABLED=true) and its D1.
const need = (name: string) => { const v = process.env[name]; if (!v) throw new Error(name + ' is not set; run npm run test:integration'); return v; };
const base = need('TEST_WRITES_BASE_URL');
let t: TestDb;
beforeAll(async () => { t = await openTestDb(need('TEST_CONFIG_WRITES'), need('TEST_STATE_WRITES')); }, 120_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => { await resetFixture(t); });

const postRaw = (body: string) => fetch(base + '/api/orders', {method: 'POST', headers: {'Content-Type': 'application/json'}, body});
const post = (body: unknown) => postRaw(JSON.stringify(body));
const valid = (over: Record<string, unknown> = {}) => ({customerId: 1, bookId: 1, qty: 1, requestKey: newKey(), ...over});
type Err = {error: {code: string; message: string}};
const snapshot = async () => ({
  ...(await counts(t)),
  stocks: [await stockOf(t, 1), await stockOf(t, 2), await stockOf(t, 3)],
});
const invariants = async () => {
  expect((await t.rows<{m: number | null}>('SELECT MIN(stock) AS m FROM books'))[0]!.m).toBeGreaterThanOrEqual(0); // INV-1
  const bad = await t.rows(
    'SELECT o.id FROM orders o WHERE (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id) <> 1 ' +
    'OR (SELECT COUNT(*) FROM order_events e WHERE e.order_id = o.id) <> 1');
  expect(bad).toEqual([]); // INV-3
  const orphans = await t.rows('SELECT order_id FROM order_items WHERE order_id NOT IN (SELECT id FROM orders) UNION SELECT order_id FROM order_events WHERE order_id NOT IN (SELECT id FROM orders)');
  expect(orphans).toEqual([]);
};

describe('AC-ORDER-01 successful purchase', () => {
  it('returns 201 and a receipt at the D1 price, decrements stock, writes one order and one item', async () => {
    const key = newKey();
    const r = await post(valid({requestKey: key, priceCents: 1, unitPriceCents: 1, totalCents: 1, stock: 999}));
    expect(r.status).toBe(201);
    const receipt = await r.json() as Record<string, number>;
    expect(Object.keys(receipt).sort()).toEqual(['bookId', 'orderId', 'qty', 'totalCents', 'unitPriceCents']);
    expect(receipt).toMatchObject({bookId: 1, qty: 1, unitPriceCents: 2500, totalCents: 2500});
    expect(Number.isInteger(receipt.orderId)).toBe(true);
    expect(await stockOf(t, 1)).toBe(4);
    expect((await counts(t)).orders).toBe(1);
    expect((await counts(t)).items).toBe(1);
    const [item] = await t.rows<{order_id: number; quantity: number; unit_price_cents: number}>(
      'SELECT i.order_id, i.quantity, i.unit_price_cents FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.request_key = ?', key);
    expect(item).toEqual({order_id: receipt.orderId, quantity: 1, unit_price_cents: 2500});
    await invariants();
  });
  it('computes the total from quantity and the stored price (qty 2) and keeps stock conserved (INV-2)', async () => {
    const r = await post(valid({qty: 2}));
    expect(r.status).toBe(201);
    expect(await r.json()).toMatchObject({qty: 2, unitPriceCents: 2500, totalCents: 5000});
    const r2 = await post(valid({qty: 1, customerId: 2}));
    expect(r2.status).toBe(201);
    const sold = (await t.rows<{n: number}>('SELECT SUM(quantity) AS n FROM order_items'))[0]!.n;
    expect(5 - sold).toBe(await stockOf(t, 1));
    await invariants();
  });
  it('accepts the maximum quantity (10)', async () => {
    await setStock(t, 1, 20);
    const r = await post(valid({qty: 10}));
    expect(r.status).toBe(201);
    expect(await stockOf(t, 1)).toBe(10);
  });
  it('can buy the last copy (stock 1 becomes 0, never negative)', async () => {
    const r = await post(valid({bookId: 2}));
    expect(r.status).toBe(201);
    expect(await stockOf(t, 2)).toBe(0);
    await invariants();
  });
});

describe('AC-ORDER-02 insufficient stock', () => {
  it('stock 0 returns 409 INSUFFICIENT_STOCK and changes nothing', async () => {
    const before = await snapshot();
    const r = await post(valid({bookId: 3}));
    expect(r.status).toBe(409);
    expect(((await r.json()) as Err).error.code).toBe('INSUFFICIENT_STOCK');
    expect(await snapshot()).toEqual(before);
  });
  it('qty greater than stock returns 409 INSUFFICIENT_STOCK and changes nothing', async () => {
    const before = await snapshot();
    const r = await post(valid({bookId: 2, qty: 2}));
    expect(r.status).toBe(409);
    expect(((await r.json()) as Err).error.code).toBe('INSUFFICIENT_STOCK');
    expect(await snapshot()).toEqual(before);
    expect(await stockOf(t, 2)).toBe(1);
  });
});

const invalidBodies: [string, Record<string, unknown>][] = [
  ['qty 0', {qty: 0}], ['qty -1', {qty: -1}], ['qty 1.5', {qty: 1.5}], ['qty "2"', {qty: '2'}], ['qty 11', {qty: 11}],
  ['qty null', {qty: null}], ['qty missing', {qty: undefined}],
  ['customerId 0', {customerId: 0}], ['customerId -1', {customerId: -1}], ['customerId 1.5', {customerId: 1.5}],
  ['customerId "1"', {customerId: '1'}], ['customerId missing', {customerId: undefined}],
  ['bookId 0', {bookId: 0}], ['bookId -1', {bookId: -1}], ['bookId 1.5', {bookId: 1.5}],
  ['bookId "1"', {bookId: '1'}], ['bookId missing', {bookId: undefined}],
  ['requestKey missing', {requestKey: undefined}], ['requestKey not a uuid', {requestKey: 'not-a-uuid'}],
  ['requestKey too long', {requestKey: newKey() + '0'}], ['requestKey number', {requestKey: 123}],
];
const invalidRaw: [string, string][] = [['not JSON', '{nope'], ['empty body', ''], ['array', '[]'], ['null', 'null'], ['number', '42']];
const unknownIds: [string, Record<string, unknown>, number, string][] = [
  ['unknown customer', {customerId: 99999}, 404, 'CUSTOMER_NOT_FOUND'],
  ['unknown book', {bookId: 99999}, 404, 'BOOK_NOT_FOUND'],
  ['unknown book and customer', {bookId: 99999, customerId: 99999}, 404, 'BOOK_NOT_FOUND'],
];

describe('AC-ORDER-07 invalid input and unknown ids are rejected without mutation', () => {
  it.each(invalidBodies)('400 INVALID_INPUT for %s', async (_name, over) => {
    const before = await snapshot();
    const r = await post(valid(over));
    expect(r.status).toBe(400);
    expect(((await r.json()) as Err).error.code).toBe('INVALID_INPUT');
    expect(await snapshot()).toEqual(before);
  });
  it.each(invalidRaw)('400 INVALID_INPUT for a %s body', async (_name, raw) => {
    const before = await snapshot();
    const r = await postRaw(raw);
    expect(r.status).toBe(400);
    expect(((await r.json()) as Err).error.code).toBe('INVALID_INPUT');
    expect(await snapshot()).toEqual(before);
  });
  it.each(unknownIds)('%s returns 404 with the right code', async (_name, over, status, code) => {
    const before = await snapshot();
    const r = await post(valid(over));
    expect(r.status).toBe(status);
    expect(((await r.json()) as Err).error.code).toBe(code);
    expect(await snapshot()).toEqual(before);
  });
});

describe('AC-ORDER-06 every rejected case leaves all four tables and stock unchanged', () => {
  it('holds across stock, validation and unknown-id rejections in sequence (and after one real purchase)', async () => {
    expect((await post(valid({qty: 2}))).status).toBe(201);
    const before = await snapshot();
    expect(before.orders).toBe(1);
    const attempts: unknown[] = [
      valid({bookId: 3}), valid({bookId: 2, qty: 2}), valid({qty: 0}), valid({qty: 11}), valid({customerId: 99999}),
      valid({bookId: 99999}), valid({requestKey: 'nope'}), valid({qty: 1.5}),
    ];
    for (const a of attempts) {
      const r = await post(a);
      expect([400, 404, 409]).toContain(r.status);
      expect(await snapshot()).toEqual(before);
    }
    await invariants();
  });
});
