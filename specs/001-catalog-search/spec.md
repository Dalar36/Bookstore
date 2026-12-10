# 001 — Catalog and Search (spec.md)

**Feature:** specs/001-catalog-search (course Lab 1 feature; Spec Kit not initialised, spec written directly following skills/bookstore-sdd)
**Status:** APPROVED by the student on 2026-12-10 (Telegram). Scope was first approved on 2026-12-08 with the changes below. tasks.md: only T0–T3 are approved (2026-12-10); no other task starts without approval.
**Constitution:** only the draft exists (docs/constitution-draft.md); not approved.
**Sibling spec:** specs/002-purchase (shares migration 0001 and the test harness).

## Approval record (2026-12-08)
- Core A only, minimal verified slice. Defaults approved for: max qty 10 (002), UUID request key (002), unknown/zero/non-numeric book id is 404, search whitespace left unspecified (CHG-001 later), two demo customers.
- AC-CAT-01 to AC-CAT-03 approved as additions to the course ACs.
- Search must use `LIKE ? ESCAPE '\'`.
- FTS5 skipped and recorded as unmet (see Unmet).
- Allowed files for this step: spec.md, plan.md, data-model.md, tasks.md for 001 and 002 only.

## Scope
Read-only catalog and keyword search over D1, served by the Worker and shown in React. D1 is authoritative for every title, price and stock value; React never supplies them.

## Out of scope / Unmet
- **UNMET-001: FTS5** (course Lab 2 Step 3, `0002_fts.sql`). Not implemented in 001, whose search is `LIKE` only. **Resolved later by spec 005** (migration `0004_fts.sql`, opt-in `mode=fts`; `LIKE` stays the default). Status of the resolution: docs/traceability.md.
- AC-SEARCH-06 / CHG-001 (whitespace trimming). Unspecified; implement only if time remains and the student approves a CHG.
- Pagination, API category filter, sorting options, admin/CRUD routes, semantic search, recommendations, extension 004, Durable Objects, remote deployment.

## Book JSON (API)
`{id, categoryId, title, author, priceCents, stock, description?}` where `id`, `categoryId`, `priceCents` and `stock` are integers; `description` is **omitted** when the database value is NULL (matches client/types.ts).

## User stories
- **US-1:** As a customer, I browse the catalog grouped by category and see each book's price and stock from the database.
- **US-2:** As a customer, I search by a title or author keyword and get at most 10 matching books.
- **US-3:** As a customer, I open a book's detail page.

## Functional requirements
- **FR-CAT-01:** `GET /api/categories` returns 200 `{"categories":[{"id","name"}]}` ordered by `id`.
- **FR-CAT-02:** `GET /api/books` returns 200 `{"books":[Book]}` with every book ordered by `id`. No pagination in Core A (12 seeded books).
- **FR-CAT-03:** `GET /api/books/:id` returns 200 with one Book, or 404 `NOT_FOUND` when the id does not exist, is 0, or is not a positive integer.
- **FR-SEARCH-01:** `GET /api/books/search?q=` is routed before `/api/books/:id`.
- **FR-SEARCH-02:** SQL uses `title LIKE ? ESCAPE '\' OR author LIKE ? ESCAPE '\'`. The bound pattern is `'%' + escaped(q) + '%'`, where escaping replaces `\` with `\\` first, then `%` with `\%` and `_` with `\_`. No value is ever concatenated into SQL.
- **FR-SEARCH-03:** Only `title` and `author` are matched (not description). A book appears at most once.
- **FR-SEARCH-04:** Case folding is whatever SQLite `LIKE` provides: ASCII letters are case-insensitive; non-ASCII letters are **not** folded. Documented limitation (seed data is English).
- **FR-SEARCH-05:** Results are ordered `title, id` (default binary collation) and limited to 10.
- **FR-SEARCH-06 (amended by CHG-002):** `q` must be present and non-empty, at most 100 characters (JavaScript string length), **and** the UTF-8 byte length of the bound pattern `'%' + escaped(q) + '%'` must be at most 50 bytes (Cloudflare D1 rejects longer LIKE patterns with "LIKE or GLOB pattern too complex"). Otherwise 400 `INVALID_INPUT`; no input may return 500. In practice `q` can be at most 48 ASCII characters; each `%`, `_` or `\` counts twice and non-ASCII characters count by their UTF-8 bytes. `q` is not trimmed; behavior for whitespace-only `q` is unspecified (reserved for CHG-001) except that it must not return 500.
- **FR-SEARCH-07:** No match returns 200 `{"books":[]}`.
- **FR-UI-01:** The catalog loads from `/api/books` and `/api/categories` on mount, grouped under category headings in category id order. No hard-coded books outside UI tests.
- **FR-UI-02:** The search form is controlled and submit-only, locks while pending, and calls `/api/books/search`. Client-side filtering of loaded books is not search.
- **FR-UI-03:** Loading, empty, error and detail states are visible, announced with `role="status"` / `role="alert"`. All text is rendered through React escaping.
- **FR-ERR-01:** Every non-2xx API response uses `{"error":{"code","message"}}` and never exposes SQL, stack traces or D1 internals.

## Acceptance criteria
Seed expectation (sql/books.sample.json): `database` matches titles of ids 10, 1, 2 only, in that order (`Database Design Workbook`, `Database Fundamentals`, `Practical Database Indexing`). Tests compare against **direct SQL** on the same database and also assert this ID list for the seed.

| AC | Pass condition | Verification |
|---|---|---|
| AC-SEARCH-01 | `q=database` returns 200; IDs equal direct-SQL IDs (seed: [10,1,2]); an author keyword (`q=alex`, seed ids [1,8]) also matches | integration |
| AC-SEARCH-02 | `q=DATABASE` and `q=dAtAbAsE` return exactly the same ID list as `q=database` | integration |
| AC-SEARCH-03 | an unmatched query (`q=zzzxqj`) returns 200 `{"books":[]}`; `q=%`, `q=_` and `q=\` match only rows that literally contain that character (seed: none, so `[]`), never "everything" | integration |
| AC-SEARCH-04 | with at least 11 matching books in a test fixture, exactly 10 are returned and equal `SELECT … ORDER BY title, id LIMIT 10` | integration |
| AC-SEARCH-05 | missing `q` and `q=` return 400 `INVALID_INPUT` in the error envelope | integration |
| AC-CAT-01 | `/api/categories` returns exactly the rows of `SELECT id,name FROM categories ORDER BY id`; `/api/books` returns exactly `SELECT COUNT(*) FROM books` books ordered by id, with integer `priceCents`/`stock` and `description` omitted when NULL | integration |
| AC-CAT-02 | `/api/books/1` returns 200 equal to the database row; ids `999999`, `0` and `abc` return 404 `NOT_FOUND` envelope | integration |
| AC-CAT-03 (amended by CHG-002) | a `q` whose bound pattern is at most 50 bytes returns 200; the first `q` whose pattern exceeds 50 bytes (49 ASCII characters; 25 Cyrillic characters; 13 emoji; 25 wildcard characters) and any `q` of 101 or more characters return 400 `INVALID_INPUT`; a sweep of lengths 1..110 never returns 500 | integration |
| AC-UI-01 | the catalog renders N books where N equals the API/SQL count, showing id-matching title, price and stock, grouped by category | UI test (fake fetch) + manual browser by the student |
| AC-UI-02 | submitting the form sends one request to `/api/books/search?q=…` (encoded) and renders exactly the returned books; the submit is locked while pending | UI test + manual browser: displayed IDs equal direct SQL |
| AC-UI-03 | loading, empty ("No match"), error and book-detail states render; a title containing `<script>` is shown as text | UI test + manual browser |

## Edge cases to test (non-exhaustive)
Unicode and multi-byte `q` must not 500 (no case-fold claim); `q` containing `'` or `--` is treated as data; repeated `q` parameters use the first value (documented, not an AC); a very long `q` is rejected before touching D1. The 50-byte pattern limit is the platform constraint behind CHG-002.

## Traceability
Rows for the ACs above are filled in docs/traceability.md only after real runs (T13). Today every AC is **Not run**.
