import {describe, expect, it} from 'vitest';
import {MAX_QTY, parsePurchase} from '../../src/services/validate-purchase';

const KEY = '11111111-1111-4111-8111-111111111111';
const ok = (over: Record<string, unknown> = {}) => ({customerId: 1, bookId: 2, qty: 3, requestKey: KEY, ...over});

describe('parsePurchase (FR-ORDER-02)', () => {
  it('accepts a valid body and returns exactly the four fields', () => {
    expect(parsePurchase({...ok(), priceCents: 1, unitPriceCents: 1, stock: 999})).toEqual({ok: true, value: ok()});
  });
  it('accepts qty at both boundaries (1 and ' + MAX_QTY + ') and an upper-case UUID', () => {
    expect(parsePurchase(ok({qty: 1})).ok).toBe(true);
    expect(parsePurchase(ok({qty: MAX_QTY})).ok).toBe(true);
    expect(parsePurchase(ok({requestKey: KEY.toUpperCase()})).ok).toBe(true);
  });
  it.each([
    ['qty 0', {qty: 0}], ['qty -1', {qty: -1}], ['qty 1.5', {qty: 1.5}], ['qty "2"', {qty: '2'}],
    ['qty above max', {qty: MAX_QTY + 1}], ['qty null', {qty: null}], ['qty missing', {qty: undefined}], ['qty NaN', {qty: NaN}],
    ['customerId 0', {customerId: 0}], ['customerId -1', {customerId: -1}], ['customerId 1.5', {customerId: 1.5}],
    ['customerId "1"', {customerId: '1'}], ['customerId missing', {customerId: undefined}],
    ['customerId unsafe', {customerId: Number.MAX_SAFE_INTEGER + 1}],
    ['bookId 0', {bookId: 0}], ['bookId -1', {bookId: -1}], ['bookId 1.5', {bookId: 1.5}],
    ['bookId "1"', {bookId: '1'}], ['bookId missing', {bookId: undefined}],
    ['requestKey missing', {requestKey: undefined}], ['requestKey not a uuid', {requestKey: 'not-a-uuid'}],
    ['requestKey too long', {requestKey: KEY + '0'}], ['requestKey number', {requestKey: 123}],
    ['requestKey wrong shape', {requestKey: '11111111111111111111111111111111'}],
  ])('rejects %s', (_name, over) => {
    const r = parsePurchase(ok(over));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message.length).toBeGreaterThan(0);
  });
  it.each([['null', null], ['array', []], ['string', 'x'], ['number', 42], ['undefined', undefined]])('rejects a %s body', (_n, body) => {
    expect(parsePurchase(body).ok).toBe(false);
  });
});
