import {readFileSync} from 'node:fs';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {openTestDb, type TestDb} from '../fixtures/db';

// T10 — AC-SEARCH-01..05 and AC-CAT-03 on the default worker (WRITES_ENABLED=false) over the real seed.
const need = (name: string) => { const v = process.env[name]; if (!v) throw new Error(name + ' is not set; run npm run test:integration'); return v; };
const base = need('TEST_BASE_URL');
const seedSql = readFileSync('sql/seed.sql', 'utf8');
let t: TestDb;
beforeAll(async () => { t = await openTestDb(need('TEST_CONFIG_DEFAULT'), need('TEST_STATE_DEFAULT')); }, 120_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => { await t.reset(); await t.script(seedSql); });

type Err = {error: {code: string; message: string}};
const search = (q: string) => fetch(base + '/api/books/search?q=' + encodeURIComponent(q));
const ids = async (q: string) => {
  const r = await search(q);
  expect(r.status, 'status for q=' + JSON.stringify(q)).toBe(200);
  const body = await r.json() as {books: Array<{id: number}>};
  expect(Object.keys(body)).toEqual(['books']);
  return body.books.map(b => b.id);
};
// Independent reference query: lower() instead of relying on LIKE's case rules, literal match via instr().
const sqlIds = async (q: string) =>
  (await t.rows<{id: number}>(
    'SELECT id FROM books WHERE instr(lower(title), lower(?1)) > 0 OR instr(lower(author), lower(?1)) > 0 ORDER BY title, id LIMIT 10', q)).map(r => r.id);
const addBook = (id: number, title: string, author = 'Test Author') =>
  t.run('INSERT INTO books (id, category_id, title, author, description, price_cents, stock) VALUES (?, 1, ?, ?, NULL, 1000, 1)', id, title, author);

describe('AC-SEARCH-01 title and author keyword match', () => {
  it('q=database returns exactly the direct-SQL ids (seed: 10, 1, 2 in title order)', async () => {
    expect(await ids('database')).toEqual(await sqlIds('database'));
    expect(await ids('database')).toEqual([10, 1, 2]);
  });
  it('an author keyword matches (q=alex: seed ids 1 and 8)', async () => {
    expect(await ids('alex')).toEqual(await sqlIds('alex'));
    expect(await ids('alex')).toEqual([1, 8]);
  });
  it('a multi-word substring matches inside a title', async () => {
    expect(await ids('database fundamentals')).toEqual([1]);
  });
  it('does not match the description field', async () => {
    // "B-tree" appears only in the description of book 2.
    expect(await ids('b-tree')).toEqual([]);
  });
  it('returns the documented book shape and nothing extra', async () => {
    const body = await (await search('react')).json() as {books: Array<Record<string, unknown>>};
    expect(body.books).toHaveLength(1);
    expect(body.books[0]).toEqual({id: 5, categoryId: 2, title: 'React in Practice', author: 'Nora Sample', priceCents: 2700, stock: 4,
      description: 'Components, state and browser forms'});
  });
  it('a book matching both title and author appears once', async () => {
    await addBook(400, 'Sample Sampler', 'Mira Sample');
    const got = await ids('sample');
    expect(got.filter(i => i === 400)).toHaveLength(1);
    expect(got).toEqual(await sqlIds('sample'));
  });
});

describe('AC-SEARCH-02 case-insensitive', () => {
  it.each(['DATABASE', 'dAtAbAsE', 'Database'])('q=%s equals q=database', async (q) => {
    expect(await ids(q)).toEqual(await ids('database'));
  });
});

describe('AC-SEARCH-03 no match and literal wildcards', () => {
  it('an unmatched query returns 200 {"books":[]}', async () => {
    const r = await search('zzzxqj');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({books: []});
  });
  it.each([['%'], ['_'], ['\\']])('q=%s matches nothing in the seed and never means "everything"', async (q) => {
    expect(await ids(q)).toEqual([]);
  });
  it('% _ and \\ match only rows that literally contain them', async () => {
    await addBook(200, '100% Safe_Query');
    await addBook(201, 'Back\\Slash Guide');
    expect(await ids('%')).toEqual([200]);
    expect(await ids('_')).toEqual([200]);
    expect(await ids('\\')).toEqual([201]);
    expect(await ids('100% safe_')).toEqual([200]);
    expect(await ids('t_Q')).toEqual([]);   // _ is not a single-character wildcard
    expect(await ids('safe%query')).toEqual([]); // % is not a multi-character wildcard
  });
});

describe('AC-SEARCH-04 limit and order', () => {
  it('returns exactly 10 of 11 matches, equal to ORDER BY title, id LIMIT 10', async () => {
    for (let i = 1; i <= 11; i++) await addBook(300 + i, 'Zebra Guide ' + String(i).padStart(2, '0'));
    const got = await ids('zebra');
    expect(got).toHaveLength(10);
    expect(got).toEqual(await sqlIds('zebra'));
    expect(got).toEqual([301, 302, 303, 304, 305, 306, 307, 308, 309, 310]);
  });
  it('orders by title then id for equal titles', async () => {
    await addBook(502, 'Twin Title');
    await addBook(501, 'Twin Title');
    expect(await ids('twin title')).toEqual([501, 502]);
  });
});

describe('AC-SEARCH-05 and AC-CAT-03 input validation', () => {
  it('a missing q returns 400 INVALID_INPUT in the envelope', async () => {
    const r = await fetch(base + '/api/books/search');
    expect(r.status).toBe(400);
    const body = await r.json() as Err;
    expect(Object.keys(body)).toEqual(['error']);
    expect(body.error.code).toBe('INVALID_INPUT');
  });
  it('an empty q returns 400 INVALID_INPUT', async () => {
    const r = await search('');
    expect(r.status).toBe(400);
    expect(((await r.json()) as Err).error.code).toBe('INVALID_INPUT');
  });
  const bytes = (q: string) => new TextEncoder().encode('%' + q.replace(/[\\%_]/g, '\\$&') + '%').length;
  const expect400 = async (q: string) => {
    const r = await search(q);
    expect(r.status, 'q length ' + q.length + ' bytes ' + bytes(q)).toBe(400);
    expect(((await r.json()) as Err).error.code).toBe('INVALID_INPUT');
  };
  it('CHG-002: a pattern of exactly 50 bytes returns 200 and the first one over 50 returns 400 (ASCII)', async () => {
    expect(bytes('a'.repeat(48))).toBe(50);
    expect(await ids('a'.repeat(48))).toEqual([]);
    await expect400('a'.repeat(49));
  });
  it('CHG-002: the limit counts UTF-8 bytes (Cyrillic, emoji) and escaped wildcards twice', async () => {
    expect(await ids('к'.repeat(24))).toEqual([]);
    await expect400('к'.repeat(25));
    expect(await ids('😀'.repeat(12))).toEqual([]);
    await expect400('😀'.repeat(13));
    expect(await ids('%'.repeat(24))).toEqual([]);
    await expect400('%'.repeat(25));
    expect(await ids('_'.repeat(24))).toEqual([]);
    await expect400('\\'.repeat(25));
  });
  it('CHG-002: 100 characters is rejected by the byte rule and 101 characters by the length cap; both are 400, never 500', async () => {
    await expect400('a'.repeat(100));
    await expect400('a'.repeat(101));
    await expect400('a'.repeat(1000));
  });
  it('CHG-002: a boundary sweep over lengths 1..110 never returns 500 and flips from 200 to 400 exactly at 49', async () => {
    const seen: number[] = [];
    for (let n = 1; n <= 110; n++) {
      const r = await search('a'.repeat(n));
      seen.push(r.status);
      expect(r.status, 'n=' + n).toBe(n <= 48 ? 200 : 400);
    }
    expect(seen.includes(500)).toBe(false);
  }, 60_000);
  it('CHG-002: mixed-width inputs around the limit return only 200 or 400', async () => {
    const samples = ['aк'.repeat(20), 'a%'.repeat(18), 'к_'.repeat(15), '😀a'.repeat(9), '%_\\'.repeat(9), 'x'.repeat(47) + '%', 'x'.repeat(48) + '%'];
    for (const q of samples) {
      const r = await search(q);
      expect([200, 400], 'q=' + q + ' bytes ' + bytes(q)).toContain(r.status);
      expect(r.status === 200, 'q=' + q + ' bytes ' + bytes(q)).toBe(bytes(q) <= 50 && q.length <= 100);
    }
  });
  it('rejected searches never touch the data', async () => {
    const before = (await t.rows<{n: number}>('SELECT COUNT(*) AS n FROM books'))[0]!.n;
    await fetch(base + '/api/books/search');
    expect((await t.rows<{n: number}>('SELECT COUNT(*) AS n FROM books'))[0]!.n).toBe(before);
  });
});

describe('inputs that must be treated as data (never 500)', () => {
  it.each([["' OR 1=1 --"], ['"; DROP TABLE books; --'], ['   '], ['книга'], ['😀'], ['%%%'], ['a%b_c\\d']])('q=%s returns 200 with a books array', async (q) => {
    const r = await search(q);
    expect(r.status).toBe(200);
    const body = await r.json() as {books: unknown[]};
    expect(Array.isArray(body.books)).toBe(true);
    expect(body.books.length).toBeLessThan(12); // an injection must not return the whole catalog
    expect((await t.rows<{n: number}>('SELECT COUNT(*) AS n FROM books'))[0]!.n).toBe(12);
  });
});

describe('query plan (recorded, no index claim)', () => {
  it('prints EXPLAIN QUERY PLAN for the search statement', async () => {
    const plan = await t.rows<{detail: string}>(
      "EXPLAIN QUERY PLAN SELECT id FROM books WHERE title LIKE ? ESCAPE '\\' OR author LIKE ? ESCAPE '\\' ORDER BY title, id LIMIT 10", '%x%', '%x%');
    console.log('QPLAN ' + JSON.stringify(plan.map(p => p.detail)));
    expect(plan.length).toBeGreaterThan(0);
  });
});
