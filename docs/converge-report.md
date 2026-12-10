# Converge report (T13, 2026-12-10)

Scope: compare specs, migrations, Worker, tests (and the React client) as they are now, and list mismatches, unmet items and the honest red-phase history. No new code or tests were written for this report. Results below come from real runs only.

## Run basis
Node v22.23.5, local wrangler and vitest only, no `--remote`, no commits, `package-lock.json` unchanged. `typecheck` exit 0; unit 3 files passed; UI 1 file passed; integration **20 files, 211 tests**: the run recorded at 15:05 gave 210 passed and 1 failed (`harness.test.ts > both answer /api/health`, 24 s, while a leftover run still used the machine); the stand-alone re-run at about 15:06 gave 20 files passed, exit 0 (count not printed).

After T11 and X6: `typecheck` exit 0, `build` exit 0, `test:ui` 5 files and 21 tests passed (fake fetch). `test:integration` was not re-run for that change and no `src/` route or migration file changed. The student then checked the pages in a local browser; the screenshots are in `evidence/browser/` (I listed the files but did not open them).

## What lines up
| Layer | State |
|---|---|
| Schema | `migrations/0001_initial.sql` (six Core A tables), `0002_events_lite.sql` (`processed_events`, `sales_daily`), `0003_textbook_extension.sql` (`courses`, `course_books`) match the data-model files; constraint tests prove CHECK, UNIQUE, composite PKs, foreign keys and batch rollback on the local D1 |
| Worker | `POST /api/orders`, `GET /api/categories`, `/api/books`, `/api/books/:id`, `/api/books/search`, `/api/courses`, `/api/courses/:id/books` are implemented and covered by integration tests |
| 001 and 002 | every AC listed in the specs has a passing test except AC-UI-04 and 05 (purchase form, not built); AC-UI-01 to 03 are Partial: UI tests with a fake fetch plus the student's local browser check |
| 003 | handler, list and drain pass at function level |
| 004 | seed, JOIN endpoint, 404 and empty cases, failure tests pass |
| React | catalog grouped by category, keyword search, book detail and the course-textbook view (Required/Recommended badges) are implemented in `client/components/`; 21 fake-fetch UI tests (loaded, loading, empty, error) pass; the student checked the pages in a local browser (`evidence/browser/`). The purchase form (T12) is not implemented |
| FTS5 (spec 005) | `migrations/0004_fts.sql` (virtual table, three triggers, backfill), `src/services/fts-query.ts`, `searchBooksFts` and `mode=fts` on `/api/books/search`; AC-FTS-01 to 09 pass in the 22-file run; LIKE stays the default and its tests are unchanged. The React search still uses the default mode |

## Mismatches found
1. **tasks.md status lines:** `specs/001-catalog-search/tasks.md` and `specs/002-purchase/tasks.md` still say "PROPOSED - NOT APPROVED" and their AC maps still say "Not run", although T0 to T10 were executed on your chat approvals. Only the 003 and 004 files were marked DONE as asked.
2. **001 tasks.md T10 is stale:** it still describes the pre-CHG-002 "100 vs 101 characters" test. The 001 `spec.md` and `plan.md` were updated for CHG-002; `tasks.md` was not.
3. **Placeholders:** 002 `plan.md` shows numbered placeholders (`?1` to `?4`); the code uses positional `?`. Behavior is the same.
4. **Table count:** README, the 001 data-model title and the course plan speak of a six-table Core A schema. The migrations now create ten tables (6 + 2 + 2). The 001 data-model lists `processed_events` and `sales_daily` under "Not in this model" and has a note only for the two 004 tables; there is no equivalent note for the 003 tables.
5. **003 is not wired into the Worker:** `src/services/events.ts` is imported only by tests. There is no route, Queue binding or cron trigger. The AC-EVT results are function-level, run in the test process through the local D1 binding, not inside the Worker runtime.
6. **Configuration:** `wrangler.jsonc` has only the `DB` binding with the placeholder database id. No Queue, Vectorize, AI or cron configuration exists, and migrations 0002 and 0003 were applied only to local test databases (no remote apply, by rule).
7. **Worker stubs:** `/api/books/semantic`, `/api/orders/:id/status` and `/api/recommendations` still return 501.
8. **React:** the purchase form (T12) does not exist, so AC-UI-04 and 05 are Not run, and AC-UI-06 and 07 (Core B UI) are Not run. `client/api.ts` still declares typed stubs for purchase, order status, semantic search and recommendations that no component uses. AC-UI-01 to 03 and the course-textbook view are Partial: they rest on fake-fetch UI tests and the student's browser check, not on an automated end-to-end test, and I have not opened the screenshots.
9. **Documented but not directly tested:** repeated `q` parameters ("first value wins", 001 edge case); non-ASCII case folding limitation (only the byte limit and no-500 were tested for Cyrillic and emoji); the claim in 002 FR-ORDER-09 that server-side error logs omit request keys and payloads (implemented, but no test reads the logs); the 500 `INTERNAL_ERROR` path.
10. **Harness sensitivity:** the integration tests use the default 20 s timeout. Under load (two overlapping runs) one health-check test took 24 s and failed once; it passed when run alone. Worth a larger timeout or a lighter harness if the suite is run on a busy machine.
11. **AC naming:** the official table has AC-EXT-01 to 03 only; the specs add AC-EXT-04 to 06, AC-CAT-01 to 03 and AC-EVT-L-01 to 10. The traceability file lists them in a separate table, and the 003 spec has the mapping to the official AC-EVT-01 to 05.
12. **CHG-002** (50-byte LIKE pattern limit) is implemented and recorded in the specs, but `docs/changes.md` has no CHG-002 row from me (student-owned); that file currently contains a stray line about CHG-002 that is not a table row.
13. **Process hygiene:** overlapping test runs from interrupted turns left stale temp directories and, for a while, extra processes; nothing was killed by me. Stale temp directories are gitignored.
14. **UI search cap:** the search box stops at 48 characters (the D1 pattern limit), while the API rule is the byte length of the escaped pattern. Non-ASCII or wildcard queries can still be rejected with 400, and the page then shows the server's message. The 001 spec does not describe a client-side cap.
15. **FTS5 and D1 export:** `wrangler d1 export` cannot export a database that contains a virtual table, so a remote backup needs a Time Travel restore point (recorded in spec 005). The remote D1 FTS5 behavior is assumed equal to the local build and is untested.
16. **Table count:** the migrations now create ten tables plus the `books_fts` virtual table and its shadow tables; README and the 001 data-model title still say six tables (the 001 data-model has notes for the 003 tables only through the "Not in this model" list).

## Unmet (recorded, not implemented)
- AC-SEARCH-06 / CHG-001 (whitespace trimming). FTS5 (UNMET-001) is no longer unmet: implemented by spec 005 (see below).
- Core B: Cloudflare Queue producer and consumer, retry and dead-letter handling, Vectorize, embeddings, semantic search, grounded RAG and their ACs (AC-SEM, AC-RAG).
- Queue and cron parts of AC-EVT-01, 03 and 04 (UNMET-002, UNMET-003), and AC-EVT-05 (order status, UNMET-004).
- The 500 `INTERNAL_ERROR` path (never exercised).
- React: the purchase form (T12) and AC-UI-04 and 05; AC-UI-06 and 07 (Core B UI). AC-UI-01 to 03 and the course-textbook view are Partial (UI tests plus the student's browser check), not unmet.
- AC-SEC-01, deployment, the Time Travel restore point and the search evaluation document.

## Honest red-phase notes
- **T1:** red 22 failed ("no such table"); fixed a persistence-path error in my helper before green.
- **T2:** tests and runner were written together; no separate red run.
- **T3, T4, T8, T9:** red captured (T3 unit module not found and 36 purchase failures; T4 11 failed; T8 4 failed; T9 8 failed with 501).
- **T5 outbox and T6 guard/envelope:** the tests passed on the first run; no code change was needed, so there was no red phase. T7 concurrency tests were written with the implementation in place; the negative control (NC-1) is the detection check, not a red phase.
- **T10 search:** the red phase was captured **only for the unit test** (module not found). The integration red was not captured; the endpoint was a 501 stub at that time.
- **CHG-002 (50-byte limit):** unit red captured (2 failed). My first integration red run broke on my own test edit, so the 400 behaviour has **no clean integration red**.
- **E1:** red 14 failed ("no such table: processed_events"). **E2 to E7:** red only against a stub that throws "not implemented" (17 failed); E4 and E5 were red only because of the stub, not as independent behaviour proofs.
- **X1 to X5:** one clean red capture ("no such table: courses / course_books"); two earlier launches overlapped and their output was lost.
- **T11 and X6 (React):** red captured with the new tests: 4 suites failed to resolve the missing components and 3 `app.test.tsx` tests failed. The first green attempt had 2 failures (the detail page rendered price and stock in one text node, and one test query was ambiguous), both fixed in the component markup and the test; nothing was skipped. The UI tests use a fake fetch, so they do not exercise the real Worker.
- **B1 FTS5 (spec 005):** red captured: `typecheck` exit 2 (missing `fts-query` module), `test:unit` 1 failed suite (3 passed), `test:integration` 2 failed files and 20 passed. The first red launch was orphaned and its output lost; the red evidence comes from a second launch that wrote to a log file. The F1 probe test cannot be shown separately in the red run because its file failed as a whole; it passes in the green run. Green: `typecheck` 0, unit 4 files, UI 5 files, build 0, integration 22 files, lockfile unchanged.
- **Limits of the concurrency evidence:** AC-ORDER-03 and AC-EVT-L-10 run in one test process; D1 serialises writes, so safety rests on the constraints (CHECK, UNIQUE, primary key). NC-1 shows the detector catches unsafe code but runs outside the Worker.
