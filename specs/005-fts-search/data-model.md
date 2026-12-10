# 005 — Data model (data-model.md)

**Status:** APPROVED by the student on 2026-12-10 (proposal approved in Telegram, message 57). Migration `migrations/0004_fts.sql`.

## DDL
```sql
CREATE VIRTUAL TABLE books_fts USING fts5(
  title, author,
  content='books', content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER books_fts_ai AFTER INSERT ON books BEGIN
  INSERT INTO books_fts(rowid, title, author) VALUES (new.id, new.title, new.author);
END;

CREATE TRIGGER books_fts_ad AFTER DELETE ON books BEGIN
  INSERT INTO books_fts(books_fts, rowid, title, author) VALUES ('delete', old.id, old.title, old.author);
END;

CREATE TRIGGER books_fts_au AFTER UPDATE OF title, author ON books BEGIN
  INSERT INTO books_fts(books_fts, rowid, title, author) VALUES ('delete', old.id, old.title, old.author);
  INSERT INTO books_fts(rowid, title, author) VALUES (new.id, new.title, new.author);
END;

INSERT INTO books_fts(books_fts) VALUES ('rebuild');
```

## Relationships and normalization
`books_fts` is a derived, rebuildable index, not a table of facts: rowid equals `books.id` and the two indexed columns are copies of `books` columns held in the index structure only. It adds no new entity and does not change the six-table Core A schema or its constraints; the base tables stay in 3NF. Description, price, stock and category are not indexed.

## Sync matrix
| Change on books | Trigger | Index effect |
|---|---|---|
| INSERT | books_fts_ai | add document |
| DELETE | books_fts_ad | remove document (old values) |
| UPDATE of title or author | books_fts_au | remove old, add new |
| UPDATE of any other column | none | none |

## Rebuild
`INSERT INTO books_fts(books_fts) VALUES ('rebuild');` recreates the whole index from `books`. Use it after bulk loads that bypass triggers or if the index is suspected to be out of sync.

## Platform limitations (recorded)
- **D1 export:** `wrangler d1 export` fails for a database that contains a virtual table. Use D1 Time Travel as the restore point, or drop `books_fts`, export, and recreate it by re-running the statements above.
- **Migration size:** the migration contains triggers (BEGIN … END); apply it with `wrangler d1 migrations apply`, which sends the file as is.
- The SQL `fts5` behavior on the remote D1 build is assumed equal to the local build and is not tested here.

## Query shape
```sql
SELECT b.id, b.category_id AS categoryId, b.title, b.author, b.price_cents AS priceCents, b.stock, b.description
FROM books_fts JOIN books b ON b.id = books_fts.rowid
WHERE books_fts MATCH ?
ORDER BY bm25(books_fts), b.id
LIMIT 10;
```
