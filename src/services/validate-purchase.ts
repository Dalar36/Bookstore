// Pure input validation for POST /api/orders (specs/002-purchase FR-ORDER-02). No database types here.
export const MAX_QTY = 10;
export type PurchaseInput = {customerId: number; bookId: number; qty: number; requestKey: string};
export type ParseResult = {ok: true; value: PurchaseInput} | {ok: false; message: string};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const positiveInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;

// Returns exactly the four contract fields. Any other field (for example a client-supplied price) is dropped.
export function parsePurchase(body: unknown): ParseResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return {ok: false, message: 'Request body must be a JSON object.'};
  }
  const b = body as Record<string, unknown>;
  if (!positiveInt(b.customerId)) return {ok: false, message: 'customerId must be a positive integer.'};
  if (!positiveInt(b.bookId)) return {ok: false, message: 'bookId must be a positive integer.'};
  if (!positiveInt(b.qty) || b.qty > MAX_QTY) return {ok: false, message: 'qty must be an integer from 1 to ' + MAX_QTY + '.'};
  if (typeof b.requestKey !== 'string' || !UUID.test(b.requestKey)) return {ok: false, message: 'requestKey must be a UUID.'};
  return {ok: true, value: {customerId: b.customerId, bookId: b.bookId, qty: b.qty, requestKey: b.requestKey.toLowerCase()}};
}
