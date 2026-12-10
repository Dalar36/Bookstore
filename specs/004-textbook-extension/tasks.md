# 004 — tasks.md

**Status: DONE (T13, 2026-12-10)** for X1–X5, executed tests-first on the student's instruction of 2026-12-10; real results are in the Results section below. **X6 (React course selector) was NOT approved and was NOT started.**
Command policy, stop rules and evidence rules are those of specs/002-purchase/tasks.md. Every task is tests-first.

## X1 — Migration 0003 and constraint (failure) tests
- **ACs:** AC-EXT-04.
- **Test first:** `tests/integration/courses-schema.test.ts` — duplicate (course_id, book_id) rejected; unknown course id and unknown book id rejected; requirement `'optional'` rejected; duplicate course code rejected; malformed semester rejected; blank code or title rejected; none leaves a row.
- **Files:** `migrations/0003_textbook_extension.sql`.

## X2 — Seed
- **ACs:** supports AC-EXT-01/02.
- **Test first:** `tests/integration/courses-seed.test.ts` — applying `sql/seed-textbooks.sql` (after `sql/seed.sql`) twice with the real local CLI gives 4 courses and 13 rows (8 required, 5 recommended); every row joins to an existing book; book 9 appears in two courses; the file contains only `INSERT … ON CONFLICT … DO NOTHING`.
- **Files:** `sql/seed-textbooks.sql`.

## X3 — JOIN endpoint
- **ACs:** AC-EXT-02, AC-EXT-05, AC-EXT-06.
- **Test first:** `tests/integration/courses-api.test.ts` — `/api/courses/1/books` equals the direct JOIN SQL (ids 10, 1, 9, 2, 3 with requirements); changed stock and price are reflected; the route returns 200 on the writes-disabled worker; the book shape equals the catalog shape.
- **Files:** `src/services/courses.ts`, `src/routes/courses.ts`, `src/index.ts`.

## X4 — Not found and empty course
- **ACs:** AC-EXT-03.
- **Test first:** in `courses-api.test.ts` — ids `999999`, `0`, `abc`, `-1`, `1.5`, `99999999999999999999` return 404 `NOT_FOUND` in the envelope; a course inserted without books returns 200 and an empty list.
- **Files:** `src/services/courses.ts`, `src/routes/courses.ts` (if needed).

## X5 — Course list
- **ACs:** AC-EXT-01.
- **Test first:** in `courses-api.test.ts` — `/api/courses` equals direct SQL ordered by code (4 courses).
- **Files:** `src/services/courses.ts`, `src/routes/courses.ts`, `src/index.ts`.

## Results (T13, 2026-12-10)
Environment: Node v22.23.5, local wrangler/vitest only, no `--remote`, no commits, `package-lock.json` diff empty.
Final runs (2026-12-10): `typecheck` exit 0; `test:unit` 3 files passed; `test:ui` 1 file passed; `test:integration` **20 files, 211 tests**: the run recorded at 15:05 gave 210 passed and 1 failed (`harness.test.ts > both answer /api/health`, 24 s, while a leftover run was still using the machine); the stand-alone re-run at about 15:06 gave **20 files passed, exit 0** (its test count was not printed).

| Task | Red phase (what really happened) | Green |
|---|---|---|
| X1 to X5 (run together) | one clean capture: `typecheck` exit 0 and the three course test files failing with `D1_ERROR: no such table: courses` and `no such table: course_books`. Two earlier red launches overlapped and their output was lost. | pass after `migrations/0003_textbook_extension.sql`, `sql/seed-textbooks.sql`, `src/services/courses.ts`, `src/routes/courses.ts` and the `src/index.ts` wiring |

Observed: the seed loads 4 courses and 13 pairings (8 required, 5 recommended), every book is used, book 9 is used by two courses, re-applying changes nothing; `/api/courses/1/books` (Database Theory and Application) equals the direct JOIN with ids 10, 1, 9 (required) then 2, 3 (recommended); all four courses match their JOINs; ids 999999, 0, abc, -1, 1.5 and 99999999999999999999 return 404 `NOT_FOUND`; an empty course returns 200 with an empty list; duplicate pairs, unknown ids, bad requirement, bad semester and duplicate code are rejected without leaving a row; live stock and price show through; both routes work with writes disabled.

Not done: X6 (React course selector). No AC-UI for the extension was run.

## AC → test map
| AC | Test file | Result |
|---|---|---|
| AC-EXT-01 | courses-api.test.ts | Pass (20-file run) |
| AC-EXT-02, 05, 06 | courses-api.test.ts | Pass (20-file run) |
| AC-EXT-03 | courses-api.test.ts | Pass (20-file run) |
| AC-EXT-04 | courses-schema.test.ts | Pass (20-file run) |
| seed | courses-seed.test.ts | Pass (20-file run) |
