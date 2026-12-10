# 002 — Purchase (spec.md)

**Feature:** specs/002-purchase (course Lab 2 Core A, without FTS5)
**Status:** APPROVED by the student on 2026-12-10 (Telegram). Scope was first approved on 2026-12-08 with the changes recorded in specs/001-catalog-search/spec.md. tasks.md: only T0–T3 are approved (2026-12-10); no other task starts without approval.
**Constitution:** draft only, not approved. **Sibling spec:** 001 (schema in its data-model.md).

## Approval record (2026-12-08)
Approved defaults: max quantity 10; request key is a UUID (36 characters); two demo customers (ids 1 and 2). One order buys exactly one book. FTS5 is skipped (UNMET-001, see 001).

## Scope
`POST /api/orders`: an atomic, idempotent simulated purchase that decrements stock, stores the purchase-time price and writes one outbox row, all in one D1 batch; plus the React purchase form and receipt.

## Out of scope
Order status endpoint, Queue publishing and consumer (Core B/003); multi-book checkout; real payments; accounts; Durable Objects; remote deployment. The outbox row is only **written** in Core A; nothing publishes or processes it.

## Definitions
- **Payload identity:** `(customerId, bookId, qty)`. Two requests with the same `requestKey` are the same purchase only if their payload identity is equal.
- **Receipt:** `{orderId, bookId, qty, unitPriceCents, totalCents}` with `totalCents = qty × unitPriceCents`, built from stored rows.
- **Fixture books (seed):** id 1 stock 5, id 2 stock 1, id 3 stock 0. Tests reset their own fixture rows; they never depend on mutated seed state.

## Functional requirements
- **FR-ORDER-01:** `POST /api/orders` with JSON `{customerId, bookId, qty, requestKey}`.
- **FR-ORDER-02 (validation, before any write):** `customerId` and `bookId` are positive safe integers (JSON numbers, not strings); `qty` is an integer from 1 to 10; `requestKey` is a string matching the 36-character UUID format; the body is a JSON object. Otherwise 400 `INVALID_INPUT`.
- **FR-ORDER-03 (write guard first):** when `WRITES_ENABLED` is not exactly `"true"` the response is 403 `WRITES_DISABLED` and D1 is not touched (existing guard in src/index.ts; now covered by tests).
- **FR-ORDER-04 (authority):** the unit price is read from D1 inside the transaction. Any client-supplied price, total or stock field is ignored.
- **FR-ORDER-05 (atomicity):** one `env.DB.batch` of four statements: insert order, decrement stock, insert order item at the D1 price, insert the `order.created` event. No read-then-write pre-check; the CHECK, UNIQUE, FK and NOT NULL constraints enforce integrity inside the transaction.
- **FR-ORDER-06 (success/replay):** a new purchase returns 201 with the receipt. The same key with the same payload returns 200 with the identical stored receipt (not recomputed from the current price) and writes nothing. The same key with a different payload returns 409 `IDEMPOTENCY_CONFLICT`.
- **FR-ORDER-07 (failure diagnosis):** after a failed batch (rolled back), diagnose with parameterized reads in this fixed order, never by parsing D1 error text:
  1. an order with this `requestKey` exists: replay (200) or `IDEMPOTENCY_CONFLICT` (409);
  2. the book does not exist: 404 `BOOK_NOT_FOUND`;
  3. the customer does not exist: 404 `CUSTOMER_NOT_FOUND`;
  4. `stock < qty`: 409 `INSUFFICIENT_STOCK`;
  5. otherwise log server-side and return 500 `INTERNAL_ERROR`.
  Accepted limitation: if stock is replenished between the failure and the diagnostic read, the response is 500 instead of 409.
- **FR-ORDER-08 (outbox):** each successful order has exactly one `order_events` row with `event_type = 'order.created'`, `published_at` NULL and `processed_at` NULL.
- **FR-ORDER-09 (errors):** every non-2xx response uses `{"error":{"code","message"}}`. `INSUFFICIENT_STOCK` and `IDEMPOTENCY_CONFLICT` are distinct codes (both 409). Bodies never contain SQL, stack traces or D1 internals. Server-side error logs omit request keys and payloads.
- **FR-UI-04:** a controlled form (demo customer, quantity 1–10) generates one `crypto.randomUUID()` per purchase intent, shows a pending state, then the receipt and re-fetched stock.
- **FR-UI-05:** the browser decides by `error.code`, not HTTP status alone (see AC-UI-05). Stock shown is always re-fetched from D1, never subtracted locally.

## Invariants (checked by tests with direct SQL)
- **INV-1:** `books.stock >= 0` always.
- **INV-2:** for each fixture book, initial stock − SUM(order_items.quantity) = current stock.
- **INV-3:** every order has exactly one order_item and one order_event; no order_item or order_event without an order.
- **INV-4:** a rejected request changes no row in books, orders, order_items or order_events.

## Acceptance criteria
| AC | Pass condition | Verification |
|---|---|---|
| AC-ORDER-01 | book 1 (stock 5), customer 1, qty 1, fresh key: 201; receipt `unitPriceCents` equals the D1 price and a client-supplied `priceCents:1` is ignored; stock 4; exactly 1 order and 1 item for that key | integration |
| AC-ORDER-02 | book 3 (stock 0), qty 1: 409 `INSUFFICIENT_STOCK`; also qty greater than stock (book 2 stock 1, qty 2); zero rows added, stock unchanged | integration |
| AC-ORDER-03 | stock 1, customers 1 and 2, different keys, two parallel POSTs: statuses sorted are exactly [201, 409]; stock 0; for those keys exactly 1 order, 1 item, 1 event. Repeated for 20 trials, each on a freshly reset fixture. Plus the negative control NC-1 below | concurrency test + recorded counts |
| AC-ORDER-04 | same key and payload twice: 201 then 200 with identical receipts, 1 order, stock decremented once; replay after a price change still returns the **stored** price; replay when stock is now 0 still returns 200; same key with changed qty, book or customer: 409 `IDEMPOTENCY_CONFLICT`; two parallel requests with the same key and payload: one 201 and one 200, 1 order | integration |
| AC-ORDER-05 | each successful order has exactly one `order.created` row with both timestamps NULL; a replay adds none | integration |
| AC-ORDER-06 | after every rejected case (stock, conflict, invalid input, unknown ids, writes disabled) all four tables have unchanged row counts and stock is unchanged | integration |
| AC-ORDER-07 | rejected without mutation: qty 0, −1, 1.5, "2", 11, null, missing; customerId or bookId 0, −1, 1.5, "1", missing; requestKey missing, non-UUID, wrong length; body not JSON, an array or null → 400 `INVALID_INPUT`; unknown customer (99999) → 404 `CUSTOMER_NOT_FOUND`; unknown book (99999) → 404 `BOOK_NOT_FOUND`; both unknown → `BOOK_NOT_FOUND` (diagnosis order) | unit (validation) + integration |
| AC-ORDER-08 | on a Worker whose `WRITES_ENABLED` is `"false"`: valid POST returns 403 `WRITES_DISABLED` envelope; no order/item/event rows; stock unchanged | integration (default-config worker) |
| AC-ORDER-09 | for every error scenario above the body is exactly `{error:{code,message}}` with the expected code; `INSUFFICIENT_STOCK` ≠ `IDEMPOTENCY_CONFLICT`; bodies contain none of `SQLITE`, `D1_ERROR`, `constraint`, `CHECK`, `UNIQUE`, a stack trace | integration |
| AC-UI-04 | a purchase through the form shows the receipt (order id, qty, unit price, total from the API) and a stock value re-fetched from the API | UI test + manual browser by the student |
| AC-UI-05 | `INSUFFICIENT_STOCK` shows a sold-out message and re-fetches stock; a network failure followed by a retry sends the **same** requestKey and payload; `IDEMPOTENCY_CONFLICT` shows a distinct message and starts a new purchase intent; `WRITES_DISABLED` shows "purchases are disabled on this deployment"; after a confirmed success the next purchase uses a new key | UI test + manual browser (two windows) |

### NC-1 Negative control for AC-ORDER-03 (evidence, not a product feature)
D1 serialises writes, so 20/20 on the correct implementation does not prove the test can detect overselling. Required: (V1) a test-only schema **without** `CHECK (stock >= 0)` plus a deliberately unsafe read-then-await-then-write purchase (no batch); run the same two-request trial 20 times and record how many oversell. (V2) restore the CHECK, keep the non-batched code; record whether stock stays non-negative and whether an orphan order row appears. Report the real counts. If V1 never oversells, the test lacks detection power and must be strengthened before it counts as evidence. The unsafe code lives only under tests/ and is never imported by src/.

## Browser state rules
- One key per purchase intent; kept, with the exact payload, across an ambiguous network failure. If the page is reloaded while a purchase is unresolved the key is lost; the UI will not blindly resubmit (documented limitation).
- A pending button is not server-side idempotency; the server guarantee is the UNIQUE key.

## Traceability
All rows stay **Not run** in docs/traceability.md until real runs (T13).
