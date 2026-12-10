# 005 — plan.md

**Status:** APPROVED by the student on 2026-12-10 (proposal approved in Telegram, message 57). Nothing below is implemented when this file is written.

## Planned file changes
| Path | Change |
|---|---|
| migrations/0004_fts.sql | new: `books_fts`, three triggers, backfill (F2) |
| src/services/fts-query.ts | new: `buildFtsQuery`, `MAX_FTS_TOKENS` (F3) |
| src/services/catalog.ts | add `searchBooksFts` (F4) |
| src/routes/catalog.ts | `handleSearch` reads `mode` (F4) |
| tests/unit/fts-query.test.ts, tests/integration/fts-schema.test.ts, tests/integration/fts-search.test.ts | new |
| specs/001-catalog-search/data-model.md, docs/traceability.md, docs/converge-report.md | kept in sync (F5) |

No change to `wrangler.jsonc`, `package.json`, `package-lock.json`, the React client or purchase code.

## Design notes
- **External content.** The index stores no copy of the text; `books` stays the single source. Delete and update triggers pass the OLD values with the `'delete'` command, which is required for external-content tables.
- **Scoped update trigger.** `AFTER UPDATE OF title, author` means purchases (stock updates) never touch the index.
- **Query builder.** Quoting each run makes operators literal text. Prefix stars give search-as-you-type behavior. AND keeps results narrow.
- **Join.** `SELECT … FROM books_fts JOIN books b ON b.id = books_fts.rowid WHERE books_fts MATCH ? ORDER BY bm25(books_fts), b.id LIMIT 10`; columns are qualified because `title` and `author` exist in both tables.
- **Shadow tables.** FTS5 creates `books_fts_data`, `_idx`, `_content` (unused for external content), `_docsize`, `_config`. Tests count `books_fts_docsize` rows as the number of indexed documents.

## Risks
Local D1 may not ship FTS5 (F1 probes this; if it fails the block stops). `bm25` ties depend on the engine, so tests assert sets, plus id order only for equal scores. The remote D1 FTS5 behavior is not tested here (student step).
