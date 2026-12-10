# 002 — Purchase: plan.md

**Status:** APPROVED by the student on 2026-12-10 (Telegram). Nothing below is implemented.

## Planned file changes
| Path | Change |
|---|---|
| migrations/0001_initial.sql | new, shared (T1); DDL in specs/001-catalog-search/data-model.md |
| src/services/purchase.ts | new: validation, batch, failure diagnosis |
| src/routes/orders.ts | new: request parsing and response mapping |
| src/index.ts | replace the `todo(2)` stub for `POST /api/orders` |
| src/http.ts | only if a helper is needed (error codes already exist) |
| scripts/test-integration.mjs | extend: apply migrations, second worker with `WRITES_ENABLED=true` (T2) |
| vitest.integration.config.ts | only if the 20-trial concurrency test needs a larger timeout than 20 s |
| tests/fixtures/db.ts, tests/fixtures/data.ts | new: local D1 helper and fixture reset (T1, T2) |
| tests/fixtures/schema-no-check.sql | new: test-only schema for NC-1 (T7) |
| tests/unit/validate-purchase.test.ts | new |
| tests/integration/schema.test.ts, harness.test.ts, purchase.test.ts, idempotency.test.ts, outbox.test.ts, guard-envelope.test.ts | new |
| tests/concurrency/purchase-concurrency.test.ts, unsafe-purchase.ts | new (T7) |
| client/components/PurchaseForm.tsx, OrderReceipt.tsx; client/App.tsx; client/api.ts | new / changed (T12) |
| tests/ui/purchase.test.tsx | new |
| docs/traceability.md | filled with actual results only (T13) |

No change to wrangler.jsonc, package.json or package-lock.json.

## Atomic batch (statement order matters)
```sql
-- ?1 customer_id, ?2 request_key, ?3 qty, ?4 book_id
INSERT INTO orders (customer_id, request_key) VALUES (?1, ?2);
UPDATE books SET stock = stock - ?3 WHERE id = ?4;
INSERT INTO order_items (order_id, book_id, quantity, unit_price_cents)
  SELECT o.id, ?4, ?3, (SELECT price_cents FROM books WHERE id = ?4)
  FROM orders o WHERE o.request_key = ?2;
INSERT INTO order_events (order_id, event_type)
  SELECT id, 'order.created' FROM orders WHERE request_key = ?2;
```
Why this order and why no pre-check:
- A pre-read of stock is a read-then-write race across requests; the `CHECK (stock >= 0)` inside the transaction is the real guard.
- A zero-row `UPDATE` is not an error, so an unknown book is caught by the NOT NULL `unit_price_cents` (the scalar subquery is NULL) in statement 3, which rolls everything back. This is tested, not assumed.
- Duplicate key fails statement 1 (UNIQUE) before stock is touched.
- Unknown customer fails statement 1 through the foreign key (requires foreign-key enforcement, verified in T1).

## Failure diagnosis (after rollback)
Steps 1–5 from FR-ORDER-07 in fixed order, all parameterized reads. Step 1 (replay/conflict) is added in T4; T3 implements steps 2–5. The diagnosis explains a failure; it is not the integrity guarantee.

## Receipt building
Both 201 and the 200 replay build the receipt from stored rows (`orders` JOIN `order_items`), so a later price change cannot alter a replayed receipt.

## Test strategy
- **Fixtures:** a helper resets exact rows (categories, customers demo-a/b, books with chosen stock) in a local D1 before each test. Mechanism (candidates: wrangler `getPlatformProxy` against the worker's persisted local state, or `wrangler d1 execute --local --persist-to`) is chosen in a short spike in T1 and reported. Both are local only. If neither works, work stops and is reported.
- **Two workers:** default config (writes false) for AC-ORDER-08 and the 403 check; a second with `WRITES_ENABLED=true` for everything else; each has its own migrated state directory.
- **Direct SQL assertions** for every write test (row counts, stock, INV-1…INV-4).
- **Concurrency:** `Promise.all` of two fetches with different keys, 20 trials with fresh fixtures, unique keys per trial.
- **Negative control:** NC-1 V1 and V2 under tests/, never imported by src/ (T7 adds a static check that src/ does not reference it).

## Risks
- D1 serialises writes, so the safe implementation passing 20/20 is expected and is not proof by itself (hence NC-1). - Local wrangler on Windows has not been run in this project (T0 finds out). - Foreign-key enforcement and batch rollback are taken from the course text until T1 proves them. - A 20-trial test may exceed the default 20 s timeout. - The unsafe variant needs its own local D1 binding; T7 decides how, local only.
