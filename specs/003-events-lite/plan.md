# 003-lite — plan.md

**Status:** APPROVED by the student on 2026-12-10 (Telegram). Nothing below is implemented yet.

## Planned file changes
| Path | Change |
|---|---|
| migrations/0002_events_lite.sql | new: `processed_events`, `sales_daily` (E1) |
| src/services/events.ts | new: `handleOrderCreated`, `listUnpublishedEvents`, `drainOutbox`; uses a small structural `Db` type (no `D1Database`) so tests can import it |
| tests/fixtures/data.ts | add a `buy` helper that creates an order, item and event through the same SQL as the purchase batch and can set `orders.created_at` |
| tests/fixtures/db.ts | already lists the new tables in `TABLES` (reset is tolerant of missing tables) |
| tests/integration/events-schema.test.ts, events-handler.test.ts, events-atomicity.test.ts, events-parallel.test.ts, events-drain.test.ts | new |

No change to wrangler.jsonc, package.json, package-lock.json, routes or the Worker bindings.

## Design notes
- **Inbox plus effect in one batch.** The primary key on `processed_events.event_id` makes a duplicate fail statement 1 and roll back statements 2 and 3, so the aggregate can never be double-counted.
- **Upsert.** `INSERT … SELECT … WHERE e.id = ? ON CONFLICT(sales_date, book_id) DO UPDATE SET units_sold = units_sold + excluded.units_sold, …`. The `SELECT` has a `WHERE` clause, which SQLite requires to avoid a parsing ambiguity with `ON CONFLICT`.
- **Atomicity proof.** The test creates a trigger on `sales_daily` that raises ABORT, runs the real handler, checks nothing was recorded, drops the trigger and retries.
- **Concurrency.** Two handlers started with `Promise.all` on the same event; D1 serialises the writes, so exactly one batch commits. Same caveat as AC-ORDER-03: this is the platform's guarantee, and the unique key is what makes it safe.
- **Drain.** At-least-once: publish first, mark second. A crash between the two re-publishes that event later, which the idempotent handler tolerates.
- **Injected publisher.** Tests pass a recording function. A real Queue producer would replace it later (UNMET-002).

## Risks
Local tests exercise the functions in the test process, not through a Worker route or Queue; the Cloudflare Queue semantics are not tested. Date logic uses SQLite `date()` in UTC.
