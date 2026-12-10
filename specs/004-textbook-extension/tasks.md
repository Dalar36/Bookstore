# 004 — tasks.md

**Status: PROPOSED — NOT APPROVED.** The student approved the spec set on 2026-12-10 and asked for tasks X1–X5 to be executed after E1–E7 in the same message; this file stays PROPOSED until the student says otherwise. **X6 (React course selector) is NOT approved and must not be started.**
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

## AC → test map
| AC | Test file | Result |
|---|---|---|
| AC-EXT-01 | courses-api.test.ts | Not run |
| AC-EXT-02, 05, 06 | courses-api.test.ts | Not run |
| AC-EXT-03 | courses-api.test.ts | Not run |
| AC-EXT-04 | courses-schema.test.ts | Not run |
| seed | courses-seed.test.ts | Not run |
