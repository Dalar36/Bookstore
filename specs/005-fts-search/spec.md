# 005 — FTS5 catalog search (spec.md)

**Feature:** specs/005-fts-search (course 002-purchase Lab 2 Step 3, FTS5 part; Spec Kit not used)
**Status:** APPROVED by the student on 2026-12-10 (proposal approved in Telegram, message 57). `tasks.md` is approved with it and is marked DONE with real results (2026-12-10).
**Depends on:** 001 (books table, error envelope, LIKE search). Migration `0004_fts.sql` (the course calls it `0002_fts.sql`; 0002 and 0003 are taken by 003-lite and 004).
**Replaces:** UNMET-001 (FTS5 not implemented). **CHG-003 (draft):** add FTS5 search as an opt-in mode and keep LIKE as the default.

## Scope
A full-text index over `books.title` and `books.author`, kept in sync with `books` by triggers, and a second search mode on the existing route: `GET /api/books/search?q=…&mode=fts`. The LIKE search (no `mode` or `mode=like`) is unchanged.

## Out of scope
Indexing `description`; semantic search (007); UI changes (the React search keeps calling the default mode); whitespace trimming (CHG-001, AC-SEARCH-06).

## Functional requirements
- **FR-FTS-01:** an FTS5 virtual table `books_fts` is an external-content index over `books` (columns `title`, `author`; rowid = `books.id`; tokenizer `unicode61 remove_diacritics 2`).
- **FR-FTS-02:** triggers keep it in sync: AFTER INSERT, AFTER DELETE, and AFTER UPDATE OF `title, author`. Updates of other columns (stock, price, category, description) do not touch the index.
- **FR-FTS-03:** the migration backfills the index from `books` (`'rebuild'`), and the index can be rebuilt from `books` at any time.
- **FR-FTS-04:** `mode` is `like` (default) or `fts`. Any other value returns 400 `INVALID_INPUT`.
- **FR-FTS-05:** in `fts` mode `q` is required, non-empty and at most 100 characters (400 `INVALID_INPUT` otherwise). The 50-byte LIKE pattern limit of CHG-002 does not apply.
- **FR-FTS-06:** safe query builder: `q` is split into runs of letters, digits and combining marks; each run becomes a quoted phrase with a prefix star (`"run"*`); at most 8 runs are used; phrases are joined by implicit AND. All other characters, including FTS5 operators and punctuation, are separators and never reach the FTS5 parser unquoted. The result is bound as a parameter.
- **FR-FTS-07:** a `q` with no letter or digit run (for example `%`, `"`, whitespace, emoji) returns 200 `{"books":[]}`.
- **FR-FTS-08:** results are ordered by `bm25` then `books.id`, at most 10, in the catalog book shape (same fields as LIKE search, `description` omitted when NULL). Price and stock are read live from `books`.
- **FR-FTS-09:** no input returns 500.

## Documented differences from LIKE (AC-FTS-07)
| Aspect | LIKE (default) | FTS5 (`mode=fts`) |
|---|---|---|
| matching | substring anywhere (`abase` finds Database) | token prefix (`datab` finds Database, `abase` does not) |
| several words | one substring (`fundamentals database` finds nothing) | AND of prefixes, any order (`fundamentals database` finds Database Fundamentals) |
| order | title, id | bm25, id |
| diacritics | exact | folded (`cafe` finds Café) |
| length limit | 50-byte escaped pattern | 100 characters |
| punctuation | matched literally (`%` finds `100% Safe_Query`) | ignored (`%` finds nothing) |

## Acceptance criteria
| AC | Pass condition | Level |
|---|---|---|
| AC-FTS-01 | after the migration and the seed the index has one document per book; applying the migration file to a database that already holds books backfills them | integration |
| AC-FTS-02 | inserting a book makes it findable by title and by author token | integration |
| AC-FTS-03 | updating title or author makes the new tokens findable and the old tokens not | integration |
| AC-FTS-04 | deleting a book removes it from the index; a failed delete (foreign key) leaves the index unchanged | integration |
| AC-FTS-05 | updating stock, price, category or description does not change the index and the update trigger is scoped to `title, author` | integration |
| AC-FTS-06 | FTS5 syntax characters and operators (`"`, `*`, `-`, `:`, `(`, AND, OR, NOT, NEAR) and whitespace, emoji, Cyrillic never give a 500 | integration |
| AC-FTS-07 | `mode=fts` results equal an independent token-prefix reference for a fixed query set; the differences in the table above hold; `mode` absent or `like` still returns the LIKE results (seed: `database` gives 10, 1, 2) | integration |
| AC-FTS-08 | `rebuild` restores equality between index and `books` after the triggers were bypassed | integration |
| AC-FTS-09 | the pure query builder produces only quoted prefix phrases, at most 8, and null when no run exists | unit |

## Platform limitation recorded
D1 cannot `wrangler d1 export` a database that contains a virtual table. Backup strategy for the remote demo database: record a D1 Time Travel restore point before applying `0004_fts.sql`, or drop `books_fts`, export, and recreate it with the migration statements. The index is derived data and can always be rebuilt from `books`.

## Edge cases
Hyphenated titles (Meaning-Based Search is indexed as tokens `meaning`, `based`, `search`); numbers; a query token longer than any indexed token matches nothing; identical titles are ordered by id.

## Traceability
All rows start as **Not run** in docs/traceability.md and change only after a real run.
