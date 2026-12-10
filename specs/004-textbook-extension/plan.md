# 004 — plan.md

**Status:** APPROVED by the student on 2026-12-10 (Telegram). Nothing below is implemented yet.

## Planned file changes
| Path | Change |
|---|---|
| migrations/0003_textbook_extension.sql | new: `courses`, `course_books` (X1) |
| sql/seed-textbooks.sql | new: idempotent seed of 4 courses and 13 course-book rows (X2) |
| src/services/courses.ts | new: `listCourses`, `getCourseBooks` |
| src/routes/courses.ts | new: handlers and 404 mapping |
| src/index.ts | replace the `todo(3)` stub for `GET /api/courses/:id/books`; add `GET /api/courses` |
| tests/integration/courses-schema.test.ts, courses-seed.test.ts, courses-api.test.ts | new |
| tests/fixtures/db.ts | `TABLES` already lists `course_books` and `courses` (before `books`) |
| specs/001-catalog-search/data-model.md | short note about the two new tables (done with this spec) |

## Design notes
- The junction has a **composite primary key** `(course_id, book_id)`, so a pair cannot repeat; it carries the `requirement` attribute, which belongs to the pair and to neither side alone.
- A secondary index `idx_course_books_book` supports the reverse lookup and the foreign key to books.
- Ordering uses `CASE requirement WHEN 'required' THEN 0 ELSE 1 END, title, id`.
- Reuse `toBook` from `src/services/catalog.ts` so the book shape is identical to the catalog.
- Route id parsing reuses the rule from `getBook` (positive safe integer, else 404).

## Risks
The index must stay behind the generic `/api/*` fallback order in `src/index.ts`; the id route is a different path from `/api/books/:id`, so there is no shadowing.
