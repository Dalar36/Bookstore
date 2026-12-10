# 003-lite — Events inbox, daily sales and outbox drain (spec.md)

**Feature:** specs/003-events-lite (local subset of course Lab 3; Spec Kit not used)
**Status:** APPROVED by the student on 2026-12-10 (Telegram). Proposed 2026-12-10 and approved with changes (AC renaming and mapping, empty-drain and rebuild checks). **tasks.md stays PROPOSED until the student says otherwise.**
**Depends on:** specs/001-catalog-search/data-model.md (schema) and specs/002-purchase (writes the `order_events` outbox rows).

## Scope
Plain functions over D1, no Cloudflare Queue, no cron, no remote resource, no new HTTP route:
- an idempotent event handler (`handleOrderCreated`) that records the event in an inbox (`processed_events`) and updates the `sales_daily` aggregate **in one D1 batch**;
- a list of unpublished outbox events and a drain function that publishes them through an **injected** publisher and marks them published.
Tests call the functions through the local D1 binding (the same way the concurrency tests do). A later Queue consumer or cron handler could call the same functions.

## Unmet (recorded, not implemented)
- **UNMET-002:** Cloudflare Queue producer/consumer, retry and dead-letter handling; the Queue half of AC-EVT-01 and AC-EVT-03.
- **UNMET-003:** the scheduled (cron) drain half of AC-EVT-04.
- **UNMET-004:** AC-EVT-05 (request-key-scoped order status endpoint).
- Still unmet from before: Vectorize and RAG (FTS5 was added by spec 005; the extension UI by X6).

## Mapping to the official course ACs
| Official AC (docs/course-plan.md) | Covered by | Coverage |
|---|---|---|
| AC-EVT-01 every committed event is eventually published, referencing its stable event id; duplicates allowed | AC-EVT-L-01, L-02 | partial: injected publisher instead of a Queue |
| AC-EVT-02 same event delivered twice changes processed state and `sales_daily` once; aggregate equals the sum of committed `order_items` | AC-EVT-L-05, L-06, L-07, L-10 | full for the handler; delivery is simulated by calling the handler twice |
| AC-EVT-03 failed publication or consumption can be retried without losing the event | AC-EVT-L-03 (publication), L-08 (consumption) | partial: no platform retry |
| AC-EVT-04 unpublished events are re-sent by the scheduled drain; an empty drain changes nothing | AC-EVT-L-02, L-04 | partial: drain function only, no cron |
| AC-EVT-05 order status needs the matching `X-Request-Key` | none | **unmet** (UNMET-004) |

## Definitions
- **Event:** a row of `order_events` (`event_type = 'order.created'`).
- **Handled:** an event whose id is in `processed_events`.
- **Published:** `order_events.published_at` is not NULL (set only by the drain after the injected publisher succeeds).
- **Aggregate row:** one `sales_daily` row per (UTC date of `orders.created_at`, `book_id`).

## Functional requirements
- **FR-EVT-01:** `handleOrderCreated(db, eventId)` returns `'processed'`, `'duplicate'` or `'not_found'`, or throws for any other failure.
- **FR-EVT-02:** the handler runs one D1 batch of three statements: (1) `INSERT INTO processed_events (event_id) VALUES (?)`; (2) an upsert into `sales_daily` computed from `order_events` JOIN `orders` JOIN `order_items` for that event, adding `quantity` and `quantity * unit_price_cents` to any existing row; (3) `UPDATE order_events SET processed_at = CURRENT_TIMESTAMP WHERE id = ? AND processed_at IS NULL`.
- **FR-EVT-03:** if the batch fails, the handler reads (parameterized) whether `processed_events` already contains the id (→ `'duplicate'`), whether the event exists (no → `'not_found'`), and otherwise rethrows. Error text is never parsed.
- **FR-EVT-04:** the date is the UTC date of `orders.created_at`; the amounts use the stored `unit_price_cents`, never the current catalog price.
- **FR-EVT-05:** `listUnpublishedEvents(db, limit = 50)` returns `{id, orderId, eventType, createdAt}` for events with `published_at IS NULL`, ordered by `id`, at most `limit`.
- **FR-EVT-06:** `drainOutbox(db, publish, limit = 50)` lists unpublished events and, for each, awaits `publish({id, orderId, eventType})`; only after it resolves does it set `published_at = CURRENT_TIMESTAMP WHERE id = ? AND published_at IS NULL`. A rejected publish leaves that event unpublished and the drain continues. It returns `{attempted, published, failed}`. With nothing pending it calls `publish` zero times and writes nothing.
- **FR-EVT-07:** `sales_daily` is a rebuildable projection: after all events are handled it must equal `SELECT date(o.created_at), i.book_id, SUM(i.quantity), SUM(i.quantity * i.unit_price_cents) FROM orders o JOIN order_items i ON i.order_id = o.id GROUP BY 1, 2`.

## Acceptance criteria
| AC | Pass condition | Maps to |
|---|---|---|
| AC-EVT-L-01 | after N successful purchases the list returns exactly their N events in id order with `published_at` NULL; rejected purchases add none; `limit` is respected | EVT-01 (partial) |
| AC-EVT-L-02 | a drain with a working publisher calls it once per event with the stable event id, sets `published_at` on all, and a second drain finds none and calls nothing | EVT-01, EVT-04 (partial) |
| AC-EVT-L-03 | if the publisher rejects for event k, k stays unpublished (no row lost), the others are published, `failed` counts k, and the next drain retries only k | EVT-03 (publication) |
| AC-EVT-L-04 | a drain with no unpublished events leaves every table byte-for-byte unchanged (row counts and values) and never calls the publisher | EVT-04 |
| AC-EVT-L-05 | handling the same event twice: first `'processed'`, second `'duplicate'`; `processed_events` has one row; `sales_daily` after the second call equals after the first | EVT-02 |
| AC-EVT-L-06 | three same-day orders for one book (quantities 1, 2, 1 at 2500) give one row with `units_sold` 4 and `revenue_cents` 10000; another book or another day gets its own row; a later price change does not alter them | EVT-02 |
| AC-EVT-L-07 | rebuild check: after all events of a mixed multi-day, multi-book set are handled (in any order), `sales_daily` equals the FR-EVT-07 aggregate exactly | EVT-02 |
| AC-EVT-L-08 | consumption failure and retry: with a forced failure of the aggregate statement the handler throws and there is no `processed_events` row, no `sales_daily` change and `processed_at` stays NULL; after the fault is removed a retry returns `'processed'` | EVT-03 (consumption), EVT-02 mechanism |
| AC-EVT-L-09 | an unknown event id returns `'not_found'` and writes nothing | — |
| AC-EVT-L-10 | two parallel handlers for the same event give one `'processed'` and one `'duplicate'` and count the sale once, over 20 trials | EVT-02 |

## Edge cases
An event whose order was handled out of creation order; an order created at 23:59:59 and one at 00:00:00 (different UTC days); a handler call for an event already handled before the process restarted (inbox persists).

## Traceability
All rows start as **Not run** in docs/traceability.md. The Queue-dependent parts are recorded as unmet, not as passing.
