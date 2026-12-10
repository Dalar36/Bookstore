# Traceability matrix

Add extension ACs according to the approved spec. Do not mark PASS until executed.
Filled on 2026-12-10 (T13) from real runs only. Anything not listed as run is **Not run**.

## Run basis
Environment: Node v22.23.5, local wrangler/vitest only, no `--remote`, no commits, `package-lock.json` diff empty.
Final runs (2026-12-10, stand-alone): `typecheck` exit 0; `test:unit` 3 files, 38 tests passed; `test:ui` 1 file, 2 tests passed; `test:integration` 20 files, 211 tests passed (164.55 s), recorded in evidence/tests/t0-x5-integration.txt. An earlier run that overlapped a leftover test process had one health-check timeout (harness.test.ts); the stand-alone re-run is the evidence.
After T11 and X6 (2026-12-10): `test:ui` 5 files, 21 tests passed with a fake fetch (catalog, search, detail, courses, app); `typecheck` exit 0; `build` exit 0. `test:integration` was not re-run for that change and no `src/` route or migration file changed. The student then checked the pages in a local browser; the screenshots are in `evidence/browser/` (`OnlineBookstore1.png`, `OnlineBookstore2.png`). I listed those files but did not open them.

After B1 (FTS5, 2026-12-10): `typecheck` exit 0; `test:unit` 4 files passed; `test:ui` 5 files; `build` exit 0; `test:integration` **22 files passed, exit 0**; `package-lock.json` unchanged. Rows marked "22-file run" refer to this run.

## Matrix (official ACs)
| AC | Spec | Migration / SQL | Worker / UI | Test / evidence | Last actual result |
|---|---|---|---|---|---|
| AC-SEARCH-01 | 001 spec.md | sql/seed.sql | src/routes/catalog.ts, src/services/catalog.ts | tests/integration/search.test.ts | Pass (20-file run) |
| AC-SEARCH-02 | 001 spec.md | sql/seed.sql | same | tests/integration/search.test.ts | Pass (20-file run) |
| AC-SEARCH-03 | 001 spec.md | sql/seed.sql | same | tests/integration/search.test.ts (literal % _ \) | Pass (20-file run) |
| AC-SEARCH-04 | 001 spec.md | sql/seed.sql | same | tests/integration/search.test.ts (11 fixture books, cap 10) | Pass (20-file run) |
| AC-SEARCH-05 | 001 spec.md |  | same | tests/integration/search.test.ts | Pass (20-file run) |
| AC-SEARCH-06 | not specified (CHG-001 reserved) |  | not implemented | none | Not run |
| AC-ORDER-01 | 002 spec.md | migrations/0001_initial.sql | src/services/purchase.ts, src/routes/orders.ts | tests/integration/purchase.test.ts, schema.test.ts | Pass (20-file run) |
| AC-ORDER-02 | 002 spec.md | 0001 (CHECK stock >= 0) | same | purchase.test.ts, schema.test.ts | Pass (20-file run) |
| AC-ORDER-03 | 002 spec.md | 0001 | same | tests/concurrency/purchase-concurrency.test.ts, negative-control.test.ts | Pass: 20 of 20 trials; NC-1 V1 20/20 oversold-detected, V2 20/20 orphan orders, 0 negative stock |
| AC-ORDER-04 | 002 spec.md | 0001 (UNIQUE request_key) | same | tests/integration/idempotency.test.ts | Pass (20-file run) |
| AC-ORDER-05 | 002 spec.md | 0001 (order_events) | same (event in the batch) | tests/integration/outbox.test.ts | Pass (20-file run) |
| AC-ORDER-06 | 002 spec.md | 0001 | same | purchase.test.ts | Pass (20-file run) |
| AC-ORDER-07 | 002 spec.md | 0001 | src/services/validate-purchase.ts | tests/unit/validate-purchase.test.ts, purchase.test.ts | Pass (20-file run) |
| AC-ORDER-08 | 002 spec.md |  | src/index.ts write guard | tests/integration/guard-envelope.test.ts | Pass (20-file run) |
| AC-ORDER-09 | 002 spec.md |  | src/http.ts, src/routes/orders.ts | tests/integration/guard-envelope.test.ts | Pass for 400/403/404/409; the 500 INTERNAL_ERROR path was never exercised |
| AC-UI-01 | 001 spec.md |  | client/components/BookCatalog.tsx, client/App.tsx | tests/ui/catalog.test.tsx, tests/ui/app.test.tsx; student browser check (evidence/browser/) | Partial: UI tests passed (21 tests in 5 files, fake fetch) and the student checked the page in a local browser (screenshots in evidence/browser/, not opened by me); no automated end-to-end test |
| AC-UI-02 | 001 spec.md |  | client/components/KeywordSearch.tsx, client/api.ts | tests/ui/search.test.tsx; student browser check (evidence/browser/) | Partial: UI tests passed (21 tests in 5 files, fake fetch) and the student checked the page in a local browser (screenshots in evidence/browser/, not opened by me); no automated end-to-end test |
| AC-UI-03 | 001 spec.md |  | client/components/BookDetail.tsx, StatusMessage.tsx and the loading/empty/error states of the other components | tests/ui/detail.test.tsx, catalog.test.tsx, search.test.tsx; student browser check (evidence/browser/) | Partial: UI tests passed (21 tests in 5 files, fake fetch) and the student checked the page in a local browser (screenshots in evidence/browser/, not opened by me); no automated end-to-end test |
| AC-UI-04 | 002 spec.md |  | purchase form not implemented (T12 skipped) | none | Not run |
| AC-UI-05 | 002 spec.md |  | purchase form not implemented (T12 skipped) | none | Not run |
| AC-UI-06 | not specified |  | React not implemented | none | Not run |
| AC-UI-07 | not specified |  | React not implemented | none | Not run |
| AC-EVT-01 | 003 spec.md (mapping table) | migrations/0002_events_lite.sql | src/services/events.ts (not wired into the Worker) | events-drain.test.ts (AC-EVT-L-01, 02) | Partial: local list and drain with an injected publisher pass; Queue delivery Not run (unmet) |
| AC-EVT-02 | 003 spec.md | 0002 | src/services/events.ts | events-handler.test.ts, events-parallel.test.ts (L-05, 06, 07, 10) | Pass at function level; duplicate delivery simulated by calling the handler twice |
| AC-EVT-03 | 003 spec.md | 0002 | src/services/events.ts | events-drain.test.ts, events-atomicity.test.ts (L-03, 08) | Partial: publish and consume failure retries pass; Queue retry Not run (unmet) |
| AC-EVT-04 | 003 spec.md | 0002 | src/services/events.ts | events-drain.test.ts (L-02, 04) | Partial: drain function and empty drain pass; scheduled (cron) drain Not run (unmet) |
| AC-EVT-05 | not specified |  | route returns 501 (todo) | none | Not run |
| AC-SEM-01 |  |  | not implemented | none | Not run |
| AC-SEM-02 |  |  | not implemented | none | Not run |
| AC-RAG-01 |  |  | not implemented | none | Not run |
| AC-RAG-02 |  |  | not implemented | none | Not run |
| AC-RAG-03 |  |  | not implemented | none | Not run |
| AC-SEC-01 |  |  | not implemented | none | Not run |
| AC-EXT-01 | 004 spec.md | migrations/0003_textbook_extension.sql, sql/seed-textbooks.sql | src/routes/courses.ts, src/services/courses.ts | tests/integration/courses-api.test.ts | Pass (20-file run) |
| AC-EXT-02 | 004 spec.md | 0003, seed-textbooks.sql | same | courses-api.test.ts | Pass (20-file run) |
| AC-EXT-03 | 004 spec.md | 0003 | same | courses-api.test.ts | Pass (20-file run) |

## Additional ACs defined in the approved specs
| AC | Spec | Migration / SQL | Worker / UI | Test / evidence | Last actual result |
|---|---|---|---|---|---|
| AC-CAT-01 | 001 spec.md | sql/seed.sql | src/routes/catalog.ts | tests/integration/catalog.test.ts | Pass (20-file run) |
| AC-CAT-02 | 001 spec.md |  | same | catalog.test.ts | Pass (20-file run) |
| AC-CAT-03 (amended by CHG-002) | 001 spec.md |  | src/routes/catalog.ts, src/services/escape-like.ts | search.test.ts (boundary sweep 1..110), tests/unit/escape-like.test.ts | Pass (no 500; 200 up to 48 ASCII characters, 400 from 49) |
| AC-EXT-04 | 004 spec.md | 0003 |  | tests/integration/courses-schema.test.ts | Pass (20-file run) |
| AC-EXT-05 | 004 spec.md | 0003 | src/services/courses.ts | courses-api.test.ts | Pass (20-file run) |
| AC-EXT-06 | 004 spec.md |  | src/index.ts | courses-api.test.ts | Pass (20-file run) |
| AC-EVT-L-01 to L-10 | 003 spec.md | 0002 | src/services/events.ts | events-*.test.ts | Pass (20-file run) |
| Course-textbook view (X6; the 004 spec defines no AC id for it) | 004 spec.md | 0003, sql/seed-textbooks.sql | client/components/CourseTextbooks.tsx, client/App.tsx | tests/ui/courses.test.tsx, tests/ui/app.test.tsx (fake fetch); student browser check (evidence/browser/) | Covered by UI tests (loaded, loading, empty, error; Required/Recommended badges) and the student's local browser check; same limits as AC-UI-01 to 03 (screenshots not opened by me, no end-to-end test) |
| AC-FTS-01 (backfill, one document per book) | 005 spec.md | migrations/0004_fts.sql |  | tests/integration/fts-schema.test.ts | Pass (22-file run) |
| AC-FTS-02 (insert sync) | 005 spec.md | 0004 |  | fts-schema.test.ts | Pass (22-file run) |
| AC-FTS-03 (update sync) | 005 spec.md | 0004 |  | fts-schema.test.ts | Pass (22-file run) |
| AC-FTS-04 (delete sync) | 005 spec.md | 0004 |  | fts-schema.test.ts | Pass (22-file run) |
| AC-FTS-05 (other columns untouched) | 005 spec.md | 0004 |  | fts-schema.test.ts | Pass (22-file run) |
| AC-FTS-06 (hostile input never 500) | 005 spec.md |  | src/routes/catalog.ts, src/services/fts-query.ts | tests/integration/fts-search.test.ts | Pass (22-file run) |
| AC-FTS-07 (results, mode switch, differences from LIKE) | 005 spec.md |  | src/services/catalog.ts (searchBooksFts) | fts-search.test.ts (independent reference) | Pass (22-file run) |
| AC-FTS-08 (rebuild) | 005 spec.md | 0004 |  | fts-schema.test.ts | Pass (22-file run) |
| AC-FTS-09 (query builder) | 005 spec.md |  | src/services/fts-query.ts | tests/unit/fts-query.test.ts | Pass (4-file unit run) |

## Recorded as unmet or not run
FTS5 (UNMET-001) is **resolved** by spec 005 (see AC-FTS rows). Remaining: Core B Queue, Vectorize and RAG; Queue and cron parts of AC-EVT-01, 03 and 04 (UNMET-002, UNMET-003); AC-EVT-05 (UNMET-004); the 500 INTERNAL_ERROR path; the purchase form (T12) and AC-UI-04 to 07 (AC-UI-01 to 03 are Partial, see the matrix); AC-SEARCH-06 and CHG-001; AC-SEM, AC-RAG, AC-SEC-01. Deployment and the Time Travel restore point were not done; browser evidence exists only as the student's screenshots in evidence/browser/ (not opened by me).
