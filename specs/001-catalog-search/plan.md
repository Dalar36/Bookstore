# 001 — Catalog and Search: plan.md

**Status:** APPROVED by the student on 2026-12-10 (Telegram). Nothing below is implemented.

## Approach
Plain Worker handlers over parameterized D1 queries, typed React components over a typed API helper. No framework added; no new dependencies.

## Planned file changes
| Path | Change |
|---|---|
| migrations/0001_initial.sql | new; six tables (see data-model.md; built in T1, shared with 002) |
| sql/seed.sql | replace placeholder; idempotent seed from sql/books.sample.json (T8) |
| src/services/catalog.ts | new: `listCategories`, `listBooks`, `getBook`, `searchBooks`, `escapeLike` |
| src/routes/catalog.ts | new: validation and response mapping |
| src/index.ts | replace the four `todo(1)` stubs for catalog/search/detail; keep `todo` for semantic, status, recommendations |
| client/api.ts | add runtime shape checks at the API boundary (existing TODO) |
| client/components/ | new: BookCatalog, BookCard, KeywordSearch, BookDetail (StatusMessage exists) |
| client/App.tsx | replace the module placeholders with the real catalog/search/detail |
| public/styles.css | minimal additions only |
| tests/unit/escape-like.test.ts | new |
| tests/integration/catalog.test.ts, search.test.ts, seed.test.ts | new |
| tests/ui/catalog.test.tsx, search.test.tsx | new |

No change to wrangler.jsonc, package.json or package-lock.json.

## Query design
```sql
SELECT id, category_id AS categoryId, title, author, price_cents AS priceCents, stock, description
FROM books
WHERE title LIKE ? ESCAPE '\' OR author LIKE ? ESCAPE '\'
ORDER BY title, id
LIMIT 10;
```
Both placeholders receive the same bound pattern. List and detail queries are plain `SELECT` with `ORDER BY id` / `WHERE id = ?`. A leading-wildcard `LIKE` cannot use a B-tree index; T10 records `EXPLAIN QUERY PLAN` and does not claim index use.

## Validation order (search)
1. `q` absent or empty: 400. 2. `q` longer than 100 characters: 400. 3. UTF-8 byte length of `'%' + escaped(q) + '%'` over 50 (D1 LIKE limit, CHG-002): 400. 4. Escape, bind, query. Mapping happens in the route; the service only runs SQL.

## Router
Exact paths (`/api/books/search`, `/api/books/semantic`) are matched before `/api/books/:id`. The detail route accepts `^/api/books/\d+$` and returns 404 for 0 and for ids that are not safe integers; non-numeric ids fall through to the existing JSON 404.

## React design
- State per view: `loading | error | empty | loaded`, using StatusMessage.
- Catalog: fetch books and categories on mount with an AbortController; group by `categoryId` using category names from the API.
- KeywordSearch: submit-only, disabled while pending, calls `searchBooks`; "Clear" returns to the catalog.
- BookDetail: fetches `/api/books/:id` on selection; shows 404 as an error state.
- No raw HTML rendering; no price or stock computed in the browser.

## Testing strategy
- Unit: `escapeLike` (backslash first, then % and _).
- Integration: real local Worker + migrated, fixture-reset local D1; every expected list is compared with **direct SQL** on the same database.
- UI: Vitest + Testing Library with fake fetch (UI tests may use hard-coded books).
- Browser: the student runs `npm run dev` and records network/DOM evidence; the agent never reports it as done.

## Risks and limitations
- ASCII-only case folding (FR-SEARCH-04). - No FTS5 (UNMET-001): substring semantics only. - Full-table scan on search (12 rows; documented, not optimised). - Author is a plain column (no authors table), see data-model.md.
