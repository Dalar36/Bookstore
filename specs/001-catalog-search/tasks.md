# 001 — Catalog and Search: tasks.md

**Status: PROPOSED — NOT APPROVED. No code, migration, seed or test file is written until the student approves tasks.md.**
This file owns **T8–T11**. Shared foundation (T0–T2), purchase (T3–T7, T12) and the closing task (T13) live in specs/002-purchase/tasks.md. The command policy, stop rules and schedule there apply here.

**Global order (integrity first):** T0 → T1 → T2 → T3 → T4 → T5 → T6 → T7 → T8 → T9 → T10 → T11 → T12 → T13. If time runs short, cut UI (T12, then T11) before any integrity task.

Every task is tests-first: write the test, run it and see it fail for the right reason, implement, run it green, report the real output.

## T8 — Seed
- **Depends on:** T1, T2.
- **Supports:** all catalog ACs; evidence JOIN / GROUP BY.
- **Test first:** `tests/integration/seed.test.ts` — apply the seed twice: counts are 4 categories, 2 customers, 12 books; mutate one book's stock, re-seed, stock is unchanged; a JOIN of books and categories returns 12 rows with category names; GROUP BY category counts equal 6/2/2/2.
- **Files:** `sql/seed.sql` (replace placeholder).
- **Local commands:** `npm run test:integration`; `npx wrangler d1 execute DB --local --file sql/seed.sql` and the two Lab 1 query commands (local only).
- **Done when:** the test is green and the JOIN / GROUP BY output is reported.

## T9 — Catalog routes
- **Depends on:** T8.
- **ACs:** AC-CAT-01, AC-CAT-02.
- **Test first:** `tests/integration/catalog.test.ts` — categories equal direct SQL; books count equals `COUNT(*)`, ordered by id, integer fields, `description` omitted for a NULL-description fixture row; `/api/books/1` equals its row; `999999`, `0`, `abc` return 404 `NOT_FOUND` in the envelope.
- **Files:** `src/services/catalog.ts`, `src/routes/catalog.ts`, `src/index.ts`.
- **Done when:** green, plus `npm run typecheck`.

## T10 — Search
- **Depends on:** T9.
- **ACs:** AC-SEARCH-01…05, AC-CAT-03.
- **Test first:** `tests/unit/escape-like.test.ts` (escape order, `%`, `_`, `\`); `tests/integration/search.test.ts` — AC-SEARCH-01…05 against direct SQL, literal-wildcard cases (a test-only fixture book titled `100% Safe_Query` is matched by `q=%` alone), ≥11-match fixture for the cap, 100 vs 101 characters, no-500 cases (Unicode, quotes, whitespace-only).
- **Files:** `src/services/catalog.ts` (`searchBooks`, `escapeLike`), `src/routes/catalog.ts`, `src/index.ts`.
- **Evidence:** `EXPLAIN QUERY PLAN` for the search statement, run locally and reported (no index claim).
- **Done when:** green. UNMET-001 (FTS5) and AC-SEARCH-06 stay recorded as not implemented.

## T11 — React catalog, search, detail
- **Depends on:** T10.
- **ACs:** AC-UI-01, AC-UI-02, AC-UI-03.
- **Test first:** `tests/ui/catalog.test.tsx`, `tests/ui/search.test.tsx` (fake fetch): loading, error, empty and loaded states; grouping by category; one encoded search request; submit lock; "No match"; detail view and its 404 state; a `<script>` title rendered as text; no filtering of the loaded list.
- **Files:** `client/components/{BookCatalog,BookCard,KeywordSearch,BookDetail}.tsx`, `client/App.tsx`, `client/api.ts` (response shape checks), `public/styles.css` (minimal).
- **Local commands:** `npm run test:ui`, `npm run typecheck`, `npm run build`.
- **Student action:** browser check with `npm run dev` (needs a local `.dev.vars` copied from `.dev.vars.example`, gitignored); compare the displayed IDs with direct SQL and keep the network/DOM evidence. The agent does not claim AC-UI-01…03 as passed from UI tests alone.

## AC → test map (001)
| AC | Test file(s) | Result |
|---|---|---|
| AC-SEARCH-01…05 | tests/integration/search.test.ts | Not run |
| AC-CAT-01, 02 | tests/integration/catalog.test.ts | Not run |
| AC-CAT-03 | tests/integration/search.test.ts | Not run |
| AC-UI-01…03 | tests/ui/catalog.test.tsx, search.test.tsx + student browser evidence | Not run |
