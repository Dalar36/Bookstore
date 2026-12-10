-- 0004_fts.sql: FTS5 index over books.title and books.author (specs/005-fts-search/data-model.md).
-- External-content table kept in sync by triggers. Local-first. Do not apply to a remote database without explicit student action.
-- Remote note: D1 cannot export a database that contains a virtual table; record a Time Travel restore point first.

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
