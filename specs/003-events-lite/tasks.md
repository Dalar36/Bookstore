# 003-lite — tasks.md

**Status: PROPOSED — NOT APPROVED.** The student approved the spec set on 2026-12-10 and asked for tasks E1–E7 to be executed in the same message; this file stays PROPOSED until the student says otherwise.
Command policy, stop rules and evidence rules are those of specs/002-purchase/tasks.md (local only, Node 22 first on PATH, one test run at a time, no broad process kills, no commits, package-lock.json untouched).
Every task is tests-first: write the test, see it fail for the right reason, implement, see it pass, report the real output.

## E1 — Migration 0002 and constraint tests
- **ACs supported:** the schema layer under all AC-EVT-L.
- **Test first:** `tests/integration/events-schema.test.ts` — duplicate `processed_events.event_id` rejected; unknown event id rejected (foreign key); duplicate (sales_date, book_id) rejected; malformed `sales_date` rejected; negative `units_sold` and `revenue_cents` rejected; unknown `book_id` rejected; a batch whose second statement violates a constraint leaves no `processed_events` row.
- **Files:** `migrations/0002_events_lite.sql`.

## E2 — Handler and aggregate
- **ACs:** AC-EVT-L-06, AC-EVT-L-07.
- **Test first:** `tests/integration/events-handler.test.ts` — same-day aggregation (1, 2, 1 at 2500 gives 4 / 10000); different book and different day get their own rows; stored price survives a later price change; `order_events.processed_at` is set; the rebuild check over a mixed multi-day, multi-book set handled in shuffled order.
- **Files:** `src/services/events.ts` (`handleOrderCreated`), `tests/fixtures/data.ts` (`buy` helper).

## E3 — Idempotency and unknown event
- **ACs:** AC-EVT-L-05, AC-EVT-L-09.
- **Test first:** in `events-handler.test.ts` — second call returns `'duplicate'` and changes nothing; one inbox row; unknown id returns `'not_found'` and writes nothing.
- **Files:** `src/services/events.ts` (diagnosis).

## E4 — Atomicity and consumer retry
- **ACs:** AC-EVT-L-08.
- **Test first:** `tests/integration/events-atomicity.test.ts` — a trigger that raises ABORT on `sales_daily` inserts; the handler throws; no inbox row, no aggregate, `processed_at` NULL; drop the trigger; retry returns `'processed'` and the aggregate is correct.
- **Files:** none expected beyond E2/E3 (report honestly if already green).

## E5 — Parallel duplicate handling
- **ACs:** AC-EVT-L-10.
- **Test first:** `tests/integration/events-parallel.test.ts` — 20 trials, each on a fresh fixture: two parallel handlers for one event give [`'duplicate'`, `'processed'`] and one counted sale.
- **Files:** none expected.

## E6 — List unpublished events
- **ACs:** AC-EVT-L-01.
- **Test first:** `tests/integration/events-drain.test.ts` — N purchases give N events in id order; published events are excluded; rejected purchases add none; `limit` respected.
- **Files:** `src/services/events.ts` (`listUnpublishedEvents`).

## E7 — Drain
- **ACs:** AC-EVT-L-02, AC-EVT-L-03, AC-EVT-L-04.
- **Test first:** in `events-drain.test.ts` — working publisher called once per event with the stable id and all marked; second drain finds none; failing publisher for one event leaves it unpublished and the next drain retries only it; an empty drain calls nothing and every table is unchanged (row values compared before and after).
- **Files:** `src/services/events.ts` (`drainOutbox`).

## AC → test map
| AC | Test file | Result |
|---|---|---|
| AC-EVT-L-01 | events-drain.test.ts | Not run |
| AC-EVT-L-02, 03, 04 | events-drain.test.ts | Not run |
| AC-EVT-L-05, 09 | events-handler.test.ts | Not run |
| AC-EVT-L-06, 07 | events-handler.test.ts | Not run |
| AC-EVT-L-08 | events-atomicity.test.ts | Not run |
| AC-EVT-L-10 | events-parallel.test.ts | Not run |
| schema layer | events-schema.test.ts | Not run |
