# 005 — tasks.md

**Status: DONE (2026-12-10).** Approved with the Phase 1 proposal (message 57); executed tests-first; real results are in the Results section.
Command policy: local only, Node 22 first on PATH, one test run at a time, no remote or Cloudflare commands, no commits, `package-lock.json` untouched. Every task is tests-first.

## F1 — Probe FTS5 in the local D1
- **Test first:** in `tests/integration/fts-schema.test.ts`, a test creates, queries and drops a throwaway FTS5 table in the local D1.
- **Stop rule:** if it fails, the block stops and is reported.

## F2 — Migration 0004 and sync tests
- **ACs:** AC-FTS-01, 02, 03, 04, 05, 08.
- **Test first:** `tests/integration/fts-schema.test.ts`.
- **Files:** `migrations/0004_fts.sql`.

## F3 — Query builder (pure)
- **ACs:** AC-FTS-09, supports AC-FTS-06.
- **Test first:** `tests/unit/fts-query.test.ts`.
- **Files:** `src/services/fts-query.ts`.

## F4 — Route `mode=fts`
- **ACs:** AC-FTS-06, AC-FTS-07.
- **Test first:** `tests/integration/fts-search.test.ts` (default worker, real seed, independent reference).
- **Files:** `src/services/catalog.ts`, `src/routes/catalog.ts`.

## F5 — Regression and docs
- Full `test:integration` once; `typecheck`, `test:unit`, `test:ui`, `build`.
- Update 001 data-model (FTS5 line), traceability and the converge report. Record the D1 export limitation.

## Results (2026-12-10)
Environment: Node v22.23.5, local wrangler and vitest only, no `--remote`, no commits, `package-lock.json` diff empty before and after.
Final run: `typecheck` exit 0; `test:unit` 4 files passed; `test:ui` 5 files passed; `build` exit 0 (`app.js` 190.6 kB); `test:integration` **22 files passed, exit 0** (test count not printed by the runner summary).

| Task | Red phase (what really happened) | Green |
|---|---|---|
| F1 probe | the probe test lives in `fts-schema.test.ts`; the red run could not show it separately (the file failed as a whole on the missing table); it passes in the green run, so FTS5 is available in the local D1 | pass |
| F2 migration and sync | red: `fts-schema.test.ts` failed (missing `books_fts`) | pass after `migrations/0004_fts.sql` |
| F3 query builder | red: `typecheck` exit 2 (`Cannot find module '../../src/services/fts-query'`) and `test:unit` 1 failed suite, 3 passed | pass after `src/services/fts-query.ts` |
| F4 route | red: `fts-search.test.ts` failed; integration summary was 2 failed files, 20 passed | pass after `searchBooksFts` and the `mode` parameter |
| F5 regression and docs | full `test:integration` green (22 files); specs, traceability and converge report updated | done |

Process note: the first red launch was orphaned and its output lost; the red evidence above comes from a second launch that wrote to a log file. Recorded plan: `EXPLAIN QUERY PLAN` for the FTS statement is `["SCAN books_fts VIRTUAL TABLE INDEX 0:M2","SEARCH b USING INTEGER PRIMARY KEY (rowid=?)","USE TEMP B-TREE FOR ORDER BY"]`.
Not tested: the remote D1 FTS5 build and `wrangler d1 export` behavior (student step); the React search still uses the default mode.

## AC → test map
| AC | Test file | Result |
|---|---|---|
| AC-FTS-01, 02, 03, 04, 05, 08 | tests/integration/fts-schema.test.ts | Pass (22-file run) |
| AC-FTS-06, 07 | tests/integration/fts-search.test.ts | Pass (22-file run) |
| AC-FTS-09 | tests/unit/fts-query.test.ts | Pass (4-file unit run) |
