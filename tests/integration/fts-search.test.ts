import {readFileSync} from 'node:fs';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {openTestDb, type TestDb} from '../fixtures/db';

// F4 — AC-FTS-06, 07 on the default worker (WRITES_ENABLED=false) over the real seed.
const need = (name: string) => { const v = process.env[name]; if (!v) throw new Error(name + ' is not set; run npm run test:integration'); return v; };
const base = need('TEST_BASE_URL');
const seedSql = readFileSync('sql/seed.sql', 'utf8');
let t: TestDb;
beforeAll(async () => { t = await openTestDb(need('TEST_CONFIG_DEFAULT'), need('TEST_STATE_DEFAULT')); }, 120_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => { await t.reset(); await t.script(seedSql); });

type Err = {error: {code: string; message: string}};
const fts = (q: string) => fetch(base + '/api/books/search?mode=fts&q=' + encodeURIComponent(q));
const like = (q: string) => fetch(base + '/api/books/search?q=' + encodeURIComponent(q));
const idsOf = async (r: Response) => { expect(r.status).toBe(200); const b = await r.json() as {books: Array<{id: number}>}; expect(Object.keys(b)).toEqual(['books']); return b.books.map(x => x.id); };
const ftsIds = async (q: string) => idsOf(await fts(q));
const likeIds = async (q: string) => idsOf(await like(q));
const asc = (a: number[]) => [...a].sort((x, y) => x - y);

// Independent reference: every query word must be a prefix of some word of title or author (diacritics and case folded).
const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const words = (s: string) => norm(s).match(/[\p{L}\p{N}]+/gu) ?? [];
async function reference(q: string) {
  const qw = words(q).slice(0, 8);
  if (qw.length === 0) return [];
  const books = await t.rows<{id: number; title: string; author: string}>('SELECT id, title, author FROM books ORDER BY id');
  return books.filter(b => { const bw = [...words(b.title), ...words(b.author)]; return qw.every(w => bw.some(x => x.startsWith(w))); }).map(b => b.id);
}
const addBook = (id: number, title: string, author = 'Test Author') =>
  t.run('INSERT INTO books (id, category_id, title, author, description, price_cents, stock) VALUES (?, 1, ?, ?, NULL, 1000, 1)', id, title, author);

describe('AC-FTS-07 results', () => {
  it('known seed queries: database gives 1, 2, 10; alex gives 1, 8; word order does not matter', async () => {
    expect(asc(await ftsIds('database'))).toEqual([1, 2, 10]);
    expect(asc(await ftsIds('alex'))).toEqual([1, 8]);
    expect(await ftsIds('database fundamentals')).toEqual([1]);
    expect(await ftsIds('fundamentals database')).toEqual([1]);
    expect(await ftsIds('zzzxqj')).toEqual([]);
  });
  it('equals the independent token-prefix reference for a fixed query set', async () => {
    const queries = ['database', 'alex', 'search', 'sql', 'data', 'data integ', 'learning', 'step by step', 'delivery', 'full text', 'basics', 'sample', 'react', 'zzzxqj', 'DATABASE', 'dAtAbAsE', 'a', 'in'];
    for (const q of queries) {
      const got = await ftsIds(q);
      const want = await reference(q);
      expect(want.length, 'reference size for ' + q).toBeLessThanOrEqual(10);
      expect(asc(got), 'query ' + q).toEqual(asc(want));
    }
  });
  it('is case-insensitive', async () => {
    const base = asc(await ftsIds('database'));
    for (const q of ['DATABASE', 'dAtAbAsE', 'Database']) expect(asc(await ftsIds(q))).toEqual(base);
  });
  it('returns the catalog book shape with live price and stock, and omits a NULL description', async () => {
    const r = await fts('react');
    const body = await r.json() as {books: Array<Record<string, unknown>>};
    expect(body.books[0]).toEqual({id: 5, categoryId: 2, title: 'React in Practice', author: 'Nora Sample', priceCents: 2700, stock: 4, description: 'Components, state and browser forms'});
    await addBook(100, 'Aardvark Basics');
    await t.run('UPDATE books SET stock = 9, price_cents = 777 WHERE id = 100');
    const b2 = await (await fts('aardvark')).json() as {books: Array<Record<string, unknown>>};
    expect(b2.books).toEqual([{id: 100, categoryId: 1, title: 'Aardvark Basics', author: 'Test Author', priceCents: 777, stock: 9}]);
  });
  it('does not search the description', async () => {
    expect(await ftsIds('tree')).toEqual([]); // "B-tree" occurs only in the description of book 2
  });
  it('orders equal scores by id and caps the result at 10', async () => {
    await addBook(502, 'Twin Title'); await addBook(501, 'Twin Title');
    expect(await ftsIds('twin title')).toEqual([501, 502]);
    for (let i = 1; i <= 11; i++) await addBook(300 + i, 'Zebra Guide ' + String(i).padStart(2, '0'));
    expect(await ftsIds('zebra')).toEqual([301, 302, 303, 304, 305, 306, 307, 308, 309, 310]);
  });
  it('folds diacritics and Cyrillic case through the API', async () => {
    await addBook(101, 'Café Résumé Guide'); await addBook(102, 'Базы данных');
    expect(await ftsIds('cafe')).toEqual([101]);
    expect(await ftsIds('CAFÉ resume')).toEqual([101]);
    expect(await ftsIds('базы')).toEqual([102]);
    expect(await ftsIds('БАЗЫ')).toEqual([102]);
  });
  it('follows inserts, updates and deletes made directly in D1', async () => {
    await addBook(100, 'Zymurgy Handbook', 'Quinn Brewer');
    expect(await ftsIds('zymurgy')).toEqual([100]);
    await t.run("UPDATE books SET title = 'Fermentation Guide' WHERE id = 100");
    expect(await ftsIds('zymurgy')).toEqual([]);
    expect(await ftsIds('fermentation')).toEqual([100]);
    await t.run('DELETE FROM books WHERE id = 100');
    expect(await ftsIds('fermentation')).toEqual([]);
  });
});

describe('AC-FTS-07 mode switch and documented differences from LIKE', () => {
  it('the default and mode=like still return the LIKE results', async () => {
    expect(await likeIds('database')).toEqual([10, 1, 2]);
    expect(await idsOf(await fetch(base + '/api/books/search?mode=like&q=database'))).toEqual([10, 1, 2]);
  });
  it('substring versus token prefix', async () => {
    expect(await likeIds('abase')).toEqual([10, 1, 2]);
    expect(await ftsIds('abase')).toEqual([]);
    expect(asc(await ftsIds('datab'))).toEqual([1, 2, 10]);
  });
  it('several words: LIKE needs one substring, FTS5 ANDs prefixes', async () => {
    expect(await likeIds('fundamentals database')).toEqual([]);
    expect(await ftsIds('fundamentals database')).toEqual([1]);
  });
  it('punctuation: LIKE matches it literally, FTS5 ignores it', async () => {
    await addBook(200, '100% Safe_Query');
    expect(await likeIds('%')).toEqual([200]);
    expect(await ftsIds('%')).toEqual([]);
    expect(await ftsIds('100 safe')).toEqual([200]);
  });
  it('length: 49 ASCII characters are rejected by LIKE (CHG-002) but accepted by FTS5; 101 characters fail both', async () => {
    expect((await like('a'.repeat(49))).status).toBe(400);
    expect(await ftsIds('a'.repeat(49))).toEqual([]);
    expect(await ftsIds('a'.repeat(100))).toEqual([]);
    for (const mk of [fts, like]) {
      const r = await mk('a'.repeat(101));
      expect(r.status).toBe(400);
      expect(((await r.json()) as Err).error.code).toBe('INVALID_INPUT');
    }
  });
});

describe('input validation', () => {
  it('missing or empty q, and an unknown mode, return 400 INVALID_INPUT in the envelope', async () => {
    for (const url of ['/api/books/search?mode=fts', '/api/books/search?mode=fts&q=', '/api/books/search?mode=bogus&q=database', '/api/books/search?mode=&q=database', '/api/books/search?mode=FTS&q=database']) {
      const r = await fetch(base + url);
      expect(r.status, url).toBe(400);
      const body = await r.json() as Err;
      expect(Object.keys(body)).toEqual(['error']);
      expect(body.error.code).toBe('INVALID_INPUT');
    }
  });
});

describe('AC-FTS-06 hostile input never gives a 500', () => {
  const hostile = ['"', '""', '"unterminated', '*', '**', '-', '--', 'a -b', 'a:b', 'title:database', '(', ')', '((a)', '^a', 'a^', 'AND', 'OR', 'NOT', 'a AND', 'OR a', 'NEAR(a b)', 'NEAR(a b, 2)', "' OR 1=1 --", '"; DROP TABLE books; --', '%', '_', '\\', '%%% ___ \\\\', ';', '{a b}', 'a b c d e f g h i j k l m n o p', '   ', '\t\n', '😀', 'книга', 'x\u0000y', '\u0301', 'e\u0301'];
  it.each(hostile.map(q => [JSON.stringify(q), q]))('q=%s returns 200 with a books array', async (_label, q) => {
    const r = await fts(q);
    expect(r.status).toBe(200);
    const body = await r.json() as {books: unknown[]};
    expect(Array.isArray(body.books)).toBe(true);
    expect(body.books.length).toBeLessThanOrEqual(10);
    expect((await t.rows<{n: number}>('SELECT COUNT(*) AS n FROM books'))[0]!.n).toBe(12);
  });
  it('operators are literal words: AND, OR and NOT only match books that contain them as words', async () => {
    expect(await ftsIds('and')).toEqual(await reference('and'));
    expect(await ftsIds('database OR zzzxqj')).toEqual([]); // OR is a word, so this is an AND of three prefixes
  });
});

describe('query plan (recorded, no index claim beyond what the plan shows)', () => {
  it('prints EXPLAIN QUERY PLAN for the FTS statement', async () => {
    const plan = await t.rows<{detail: string}>(
      'EXPLAIN QUERY PLAN SELECT b.id FROM books_fts JOIN books b ON b.id = books_fts.rowid WHERE books_fts MATCH ? ORDER BY bm25(books_fts), b.id LIMIT 10', '"database"*');
    console.log('QPLAN_FTS ' + JSON.stringify(plan.map(p => p.detail)));
    expect(plan.length).toBeGreaterThan(0);
  });
});
