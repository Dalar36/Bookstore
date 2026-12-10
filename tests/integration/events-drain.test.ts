import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {createTestDb, type FreshDb} from '../fixtures/db';
import {buy, resetFixture, setStock} from '../fixtures/data';
import {drainOutbox, listUnpublishedEvents, type OutboxEvent} from '../../src/services/events';

// E6 + E7 — AC-EVT-L-01..04 with an injected publisher (no Queue).
let t: FreshDb;
beforeAll(async () => { t = await createTestDb(); }, 180_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => {
  await resetFixture(t);
  await setStock(t, 1, 1000);
});

const publishedAt = async (id: number) => (await t.rows<{published_at: string | null}>('SELECT published_at FROM order_events WHERE id = ?', id))[0]!.published_at;
const snapshot = async () => JSON.stringify({
  events: await t.rows('SELECT * FROM order_events ORDER BY id'), orders: await t.rows('SELECT * FROM orders ORDER BY id'),
  items: await t.rows('SELECT * FROM order_items ORDER BY order_id'), books: await t.rows('SELECT * FROM books ORDER BY id'),
  inbox: await t.rows('SELECT * FROM processed_events'), sales: await t.rows('SELECT * FROM sales_daily'),
});

describe('AC-EVT-L-01 list unpublished events', () => {
  it('returns exactly the events of successful purchases in id order, unpublished only, honoring the limit', async () => {
    const a = await buy(t), b = await buy(t, {customerId: 2}), c = await buy(t);
    const all = await listUnpublishedEvents(t.db);
    expect(all.map(e => e.id)).toEqual([a.eventId, b.eventId, c.eventId]);
    expect(all[0]).toEqual({id: a.eventId, orderId: a.orderId, eventType: 'order.created', createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2} /)});
    await t.run("UPDATE order_events SET published_at = CURRENT_TIMESTAMP WHERE id = ?", b.eventId);
    expect((await listUnpublishedEvents(t.db)).map(e => e.id)).toEqual([a.eventId, c.eventId]);
    expect((await listUnpublishedEvents(t.db, 1)).map(e => e.id)).toEqual([a.eventId]);
  });
  it('a rejected purchase (stock check fails) adds no event', async () => {
    await buy(t);
    await expect(buy(t, {bookId: 3})).rejects.toThrow();
    expect(await listUnpublishedEvents(t.db)).toHaveLength(1);
  });
});

describe('AC-EVT-L-02 drain publishes and marks', () => {
  it('calls the publisher once per event with the stable id, marks all, and a second drain does nothing', async () => {
    const ids = [(await buy(t)).eventId, (await buy(t)).eventId, (await buy(t)).eventId];
    const seen: OutboxEvent[] = [];
    const r = await drainOutbox(t.db, async e => { seen.push(e); });
    expect(r).toEqual({attempted: 3, published: 3, failed: 0});
    expect(seen.map(e => e.id)).toEqual(ids);
    for (const id of ids) expect(await publishedAt(id)).not.toBeNull();
    const again: OutboxEvent[] = [];
    expect(await drainOutbox(t.db, async e => { again.push(e); })).toEqual({attempted: 0, published: 0, failed: 0});
    expect(again).toEqual([]);
  });
  it('marks an event only after the publisher succeeded (publish first, mark second)', async () => {
    const {eventId} = await buy(t);
    let during: string | null | undefined;
    await drainOutbox(t.db, async e => { during = await publishedAt(e.id); });
    expect(during).toBeNull();
    expect(await publishedAt(eventId)).not.toBeNull();
  });
  it('honors the limit', async () => {
    for (let i = 0; i < 3; i++) await buy(t);
    expect(await drainOutbox(t.db, async () => {}, 2)).toEqual({attempted: 2, published: 2, failed: 0});
    expect(await listUnpublishedEvents(t.db)).toHaveLength(1);
  });
});

describe('AC-EVT-L-03 publish failure and retry', () => {
  it('keeps the failed event unpublished, publishes the others and retries only the failed one', async () => {
    const ids = [(await buy(t)).eventId, (await buy(t)).eventId, (await buy(t)).eventId];
    const r = await drainOutbox(t.db, async e => { if (e.id === ids[1]) throw new Error('queue unavailable'); });
    expect(r).toEqual({attempted: 3, published: 2, failed: 1});
    expect(await publishedAt(ids[0]!)).not.toBeNull();
    expect(await publishedAt(ids[1]!)).toBeNull();
    expect(await publishedAt(ids[2]!)).not.toBeNull();
    expect(await t.count('order_events')).toBe(3);
    const retried: number[] = [];
    expect(await drainOutbox(t.db, async e => { retried.push(e.id); })).toEqual({attempted: 1, published: 1, failed: 0});
    expect(retried).toEqual([ids[1]]);
    expect(await publishedAt(ids[1]!)).not.toBeNull();
  });
});

describe('AC-EVT-L-04 empty drain', () => {
  it('with nothing pending changes no table, calls no publisher, and stays a no-op when repeated', async () => {
    expect(await drainOutbox(t.db, async () => { throw new Error('must not be called'); })).toEqual({attempted: 0, published: 0, failed: 0});
    const a = await buy(t);
    await t.run('UPDATE order_events SET published_at = CURRENT_TIMESTAMP WHERE id = ?', a.eventId);
    const before = await snapshot();
    let calls = 0;
    for (let i = 0; i < 3; i++) expect(await drainOutbox(t.db, async () => { calls++; })).toEqual({attempted: 0, published: 0, failed: 0});
    expect(calls).toBe(0);
    expect(await snapshot()).toBe(before);
  });
});
