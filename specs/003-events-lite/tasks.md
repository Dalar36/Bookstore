# 003-lite — tasks.md

**Status: DONE (T13, 2026-12-10).** E1–E7 were executed tests-first on the student's instruction of 2026-12-10; real results are in the Results section below. Not part of this scope and still unmet: the Cloudflare Queue and cron parts of AC-EVT-01/03/04 and AC-EVT-05.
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

## Results (T13, 2026-12-10)
Environment: Node v22.23.5, local wrangler/vitest only, no `--remote`, no commits, `package-lock.json` diff empty.
Final runs (2026-12-10): `typecheck` exit 0; `test:unit` 3 files passed; `test:ui` 1 file passed; `test:integration` **20 files, 211 tests**: the run recorded at 15:05 gave 210 passed and 1 failed (`harness.test.ts > both answer /api/health`, 24 s, while a leftover run was still using the machine); the stand-alone re-run at about 15:06 gave **20 files passed, exit 0** (its test count was not printed).

| Task | Red phase (what really happened) | Green |
|---|---|---|
| E1 | `events-schema.test.ts`: 14 failed, `no such table: processed_events` | pass after `migrations/0002_events_lite.sql` |
| E2, E3, E6, E7 | 17 tests failed against a stub that throws "not implemented" (handler 7, drain 7, atomicity 2, parallel 1) | pass after `src/services/events.ts` |
| E4, E5 | red only because of the stub, not as independent behaviour proofs | pass |

Observed numbers: rebuild check `rows=6 events=10` equal to the aggregate from `orders`/`order_items`; parallel duplicate handling 20 of 20 trials correct; forced aggregate failure leaves no inbox row on both the insert and the update path and the retry succeeds; a failed publish keeps only that event unpublished and the next drain retries only it; an empty drain leaves every table unchanged.

Caveats: the functions run in the test process through the local D1 binding, not inside the Worker; `src/services/events.ts` is not imported by `src/index.ts` (no route, no Queue, no cron). The Queue and cron parts of AC-EVT-01, 03 and 04 and all of AC-EVT-05 are **unmet**.

## AC → test map
| AC | Test file | Result |
|---|---|---|
| AC-EVT-L-01 | events-drain.test.ts | Pass (20-file run) |
| AC-EVT-L-02, 03, 04 | events-drain.test.ts | Pass (20-file run) |
| AC-EVT-L-05, 09 | events-handler.test.ts | Pass (20-file run) |
| AC-EVT-L-06, 07 | events-handler.test.ts | Pass (20-file run) |
| AC-EVT-L-08 | events-atomicity.test.ts | Pass (20-file run) |
| AC-EVT-L-10 | events-parallel.test.ts | Pass (20-file run) |
| schema layer | events-schema.test.ts | Pass (20-file run) |
