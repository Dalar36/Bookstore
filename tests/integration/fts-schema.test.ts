import {readFileSync} from 'node:fs';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {createTestDb, type FreshDb} from '../fixtures/db';

// F1 + F2 — AC-FTS-01..05, 08 (specs/005-fts-search). Real migrations on a fresh local D1.
const seedSql = readFileSync('sql/seed.sql', 'utf8');
let t: FreshDb;
beforeAll(async () => { t = await createTestDb(); }, 180_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => { await t.reset(); await t.script(seedSql); });

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const tokens = (s: string) => norm(s).match(/[\p{L}\p{N}]+/gu) ?? [];
const hits = async (match: string) => (await t.rows<{rowid: number}>('SELECT rowid FROM books_fts WHERE books_fts MATCH ? ORDER BY rowid', match)).map(r => r.rowid);
const word = (w: string) => hits('"' + w + '"');
const docs = async () => (await t.rows<{n: number}>('SELECT COUNT(*) AS n FROM books_fts_docsize'))[0]!.n;
// True when the indexed document ids equal books.id and every title/author word of every book finds that book.
async function consistent() {
  const books = await t.rows<{id: number; title: string; author: string}>('SELECT id, title, author FROM books');
  const indexed = (await t.rows<{id: number}>('SELECT id FROM books_fts_docsize ORDER BY id')).map(r => r.id);
  if (JSON.stringify(indexed) !== JSON.stringify(books.map(b => b.id).sort((a, b) => a - b))) return false;
  for (const b of books) for (const w of new Set([...tokens(b.title), ...tokens(b.author)])) if (!(await word(w)).includes(b.id)) return false;
  return true;
}
const addBook = (id: number, title: string, author = 'Test Author') =>
  t.run('INSERT INTO books (id, category_id, title, author, description, price_cents, stock) VALUES (?, 1, ?, ?, ?, 1000, 5)', id, title, author, 'plain description');

describe('F1 FTS5 is available in the local D1', () => {
  it('creates, queries and drops a throwaway FTS5 table', async () => {
    await t.run('CREATE VIRTUAL TABLE probe_fts USING fts5(x)');
    await t.run("INSERT INTO probe_fts(x) VALUES ('hello world')");
    expect((await t.rows('SELECT rowid FROM probe_fts WHERE probe_fts MATCH ?', 'hello')).length).toBe(1);
    await t.run('DROP TABLE probe_fts');
  });
});

describe('migration 0004 objects', () => {
  it('creates the external-content FTS5 table, three triggers and a column-scoped update trigger', async () => {
    const objects = await t.rows<{type: string; name: string; sql: string}>("SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'books_fts%' AND sql IS NOT NULL ORDER BY name");
    const fts = objects.find(o => o.name === 'books_fts');
    expect(fts, 'books_fts exists').toBeDefined();
    expect(fts!.sql).toMatch(/USING fts5/i);
    expect(fts!.sql).toMatch(/content\s*=\s*'books'/i);
    expect(fts!.sql).toMatch(/unicode61 remove_diacritics 2/i);
    const triggers = objects.filter(o => o.type === 'trigger').map(o => o.name);
    expect(triggers).toEqual(['books_fts_ad', 'books_fts_ai', 'books_fts_au']);
    expect(objects.find(o => o.name === 'books_fts_au')!.sql).toMatch(/AFTER UPDATE OF title, author ON books/i);
  });
});

describe('AC-FTS-01 backfill', () => {
  it('after the migration and the seed the index has one document per book', async () => {
    expect(await docs()).toBe(12);
    expect(await consistent()).toBe(true);
    expect(await word('database')).toEqual([1, 2, 10]);
  });
  it('applying the real migration file to a database that already holds books backfills them', async () => {
    for (const name of ['books_fts_ai', 'books_fts_ad', 'books_fts_au']) await t.run('DROP TRIGGER ' + name);
    await t.run('DROP TABLE books_fts');
    expect((await t.rows("SELECT name FROM sqlite_master WHERE name LIKE 'books_fts%'")).length).toBe(0);
    t.applyFile('migrations/0004_fts.sql');
    expect(await docs()).toBe(12);
    expect(await consistent()).toBe(true);
    expect(await word('fundamentals')).toEqual([1]);
  });
});

describe('AC-FTS-02 insert sync', () => {
  it('a new book is findable by a title token and by an author token', async () => {
    await addBook(100, 'Zymurgy Handbook', 'Quinn Brewer');
    expect(await word('zymurgy')).toEqual([100]);
    expect(await word('brewer')).toEqual([100]);
    expect(await hits('"zymu"*')).toEqual([100]);
    expect(await docs()).toBe(13);
    expect(await consistent()).toBe(true);
  });
});

describe('AC-FTS-03 update sync', () => {
  it('a title update makes the new words findable and the old words not', async () => {
    await addBook(100, 'Zymurgy Handbook', 'Quinn Brewer');
    await t.run("UPDATE books SET title = 'Fermentation Guide' WHERE id = 100");
    expect(await word('zymurgy')).toEqual([]);
    expect(await word('handbook')).toEqual([]);
    expect(await word('fermentation')).toEqual([100]);
    expect(await word('brewer')).toEqual([100]);
    expect(await consistent()).toBe(true);
  });
  it('an author update works the same way', async () => {
    await addBook(100, 'Zymurgy Handbook', 'Quinn Brewer');
    await t.run("UPDATE books SET author = 'Rowan Vintner' WHERE id = 100");
    expect(await word('brewer')).toEqual([]);
    expect(await word('vintner')).toEqual([100]);
    expect(await word('zymurgy')).toEqual([100]);
    expect(await consistent()).toBe(true);
  });
});

describe('AC-FTS-04 delete sync', () => {
  it('a deleted book disappears from the index', async () => {
    await addBook(100, 'Zymurgy Handbook', 'Quinn Brewer');
    await t.run('DELETE FROM books WHERE id = 100');
    expect(await word('zymurgy')).toEqual([]);
    expect(await word('brewer')).toEqual([]);
    expect(await docs()).toBe(12);
    expect(await consistent()).toBe(true);
  });
  it('a delete that fails on a foreign key leaves the index unchanged', async () => {
    await t.run("INSERT INTO courses (id, code, title, semester) VALUES (1, 'T-1', 'Test course', '2026-2')");
    await t.run("INSERT INTO course_books (course_id, book_id, requirement) VALUES (1, 1, 'required')");
    let failed = false;
    try { await t.run('DELETE FROM books WHERE id = 1'); } catch { failed = true; }
    expect(failed).toBe(true);
    expect(await word('fundamentals')).toEqual([1]);
    expect(await docs()).toBe(12);
    expect(await consistent()).toBe(true);
  });
});

describe('AC-FTS-05 other columns do not touch the index', () => {
  it('stock, price, category and description updates change no search result', async () => {
    const before = JSON.stringify([await word('database'), await word('alex'), await docs()]);
    await t.run('UPDATE books SET stock = 0, price_cents = 4242 WHERE id = 1');
    await t.run("UPDATE books SET description = 'completely new database words', category_id = 2 WHERE id = 2");
    expect(JSON.stringify([await word('database'), await word('alex'), await docs()])).toBe(before);
    expect(await word('completely')).toEqual([]); // description is not indexed
    expect(await consistent()).toBe(true);
  });
  it('the update trigger is declared only for title and author', async () => {
    const [au] = await t.rows<{sql: string}>("SELECT sql FROM sqlite_master WHERE name = 'books_fts_au'");
    expect(au!.sql).toMatch(/UPDATE OF title, author/i);
    expect(au!.sql).not.toMatch(/stock|price|description|category/i);
  });
});

describe('tokenizer behavior', () => {
  it('folds case and diacritics (Latin and Cyrillic) and matches prefixes', async () => {
    await addBook(101, 'Café Résumé Guide');
    await addBook(102, 'Базы данных');
    expect(await word('cafe')).toEqual([101]);
    expect(await word('CAFÉ')).toEqual([101]);
    expect(await word('resume')).toEqual([101]);
    expect(await word('базы')).toEqual([102]);
    expect(await word('БАЗЫ')).toEqual([102]);
    expect(await hits('"datab"*')).toEqual([1, 2, 10]);
  });
});

describe('AC-FTS-08 rebuild', () => {
  it('restores the index after the triggers were bypassed', async () => {
    const [au] = await t.rows<{sql: string}>("SELECT sql FROM sqlite_master WHERE name = 'books_fts_au'");
    await t.run('DROP TRIGGER books_fts_au');
    try {
      await t.run("UPDATE books SET title = 'Relational Algebra Primer' WHERE id = 1");
      expect(await consistent()).toBe(false);          // the bypass really desynchronised the index
      expect(await word('relational')).toEqual([]);
      await t.run("INSERT INTO books_fts(books_fts) VALUES ('rebuild')");
      expect(await consistent()).toBe(true);
      expect(await word('relational')).toEqual([1]);
      expect(await word('fundamentals')).toEqual([]);
    } finally {
      await t.run(au!.sql);
    }
    expect((await t.rows("SELECT name FROM sqlite_master WHERE name = 'books_fts_au'")).length).toBe(1);
  });
});
