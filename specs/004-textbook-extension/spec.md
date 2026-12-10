# 004 — University Textbook Store (spec.md)

**Feature:** specs/004-textbook-extension (individual extension; Spec Kit not used)
**Status:** APPROVED by the student on 2026-12-10 (Telegram). Proposed 2026-12-10 and approved with changes (course name, pairing check, note in the 001 data-model). **tasks.md stays PROPOSED until the student says otherwise.**
**Depends on:** specs/001-catalog-search/data-model.md (books table and the six-table schema). Migration `0003_textbook_extension.sql` (it would be `0002` if 003-lite were not implemented).

## Scope
A read-only many-to-many link between university courses and the books they use, with the requirement level on the link: courses and a junction table `course_books` (composite primary key), seed rows, and two GET endpoints, one of which is a JOIN.

## Out of scope / unmet
Course CRUD or admin routes, purchase-from-course flows, and the React course selector (**X6, optional, not approved**). Core B Queue, Vectorize and RAG remain unmet (FTS5 was added by spec 005).

## User stories
- **US-X1:** As a student, I choose a course and see the books it requires or recommends, with price and stock from the database.
- **US-X2:** As a student, I see required books before recommended ones.

## Functional requirements
- **FR-EXT-01:** `GET /api/courses` returns 200 `{"courses":[{"id","code","title","semester"}]}` ordered by `code`.
- **FR-EXT-02:** `GET /api/courses/:id/books` returns 200 `{"course":{id,code,title,semester},"books":[Book + requirement]}`, where Book is the catalog shape (`id, categoryId, title, author, priceCents, stock, description?`) and `requirement` is `"required"` or `"recommended"`. Order: required first, then recommended, each by `title, id`.
- **FR-EXT-03:** the books come from this JOIN: `FROM course_books cb JOIN books b ON b.id = cb.book_id WHERE cb.course_id = ?`. Price and stock are read live from `books`.
- **FR-EXT-04:** an unknown, zero, negative, non-numeric or unsafe-integer course id returns 404 `NOT_FOUND` in the error envelope. An existing course with no books returns 200 with `"books": []`.
- **FR-EXT-05:** both routes are GET only and work with `WRITES_ENABLED` false. No new mutating route is added.

## Acceptance criteria (student-defined; the course requires at least two normal tests and one failure/boundary test)
| AC | Pass condition |
|---|---|
| AC-EXT-01 | `/api/courses` equals `SELECT id, code, title, semester FROM courses ORDER BY code` (seed: 4 courses) |
| AC-EXT-02 | `/api/courses/1/books` (Database Theory and Application) equals the direct JOIN result: ids [10, 1, 9] required then [2, 3] recommended, each with its `requirement` |
| AC-EXT-03 | course ids `999999`, `0`, `abc`, `-1`, `1.5` and `99999999999999999999` return 404 `NOT_FOUND`; a course inserted without books returns 200 and an empty list |
| AC-EXT-04 (failure tests) | a duplicate (course_id, book_id) pair, an unknown course or book id, and a requirement other than `required`/`recommended` are rejected by the database and leave no row |
| AC-EXT-05 | after a direct SQL change of a book's stock and price the endpoint shows the new values |
| AC-EXT-06 | both routes return 200 on a worker with writes disabled |

## Edge cases
A book that appears in two courses (book 9 in courses 1 and 2) is listed under each with its own requirement for that course; a book appears at most once per course.

## Traceability
All rows start as **Not run**. Browser evidence is not applicable unless X6 is approved.
