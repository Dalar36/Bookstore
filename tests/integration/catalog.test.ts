import {readFileSync} from 'node:fs';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {openTestDb, type TestDb} from '../fixtures/db';

// T9 — AC-CAT-01 and AC-CAT-02. Read-only routes on the default worker (WRITES_ENABLED=false) over the real seed.
const need = (name: string) => { const v = process.env[name]; if (!v) throw new Error(name + ' is not set; run npm run test:integration'); return v; };
const base = need('TEST_BASE_URL');
const seedSql = readFileSync('sql/seed.sql', 'utf8');
let t: TestDb;
beforeAll(async () => { t = await openTestDb(need('TEST_CONFIG_DEFAULT'), need('TEST_STATE_DEFAULT')); }, 120_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => { await t.reset(); await t.script(seedSql); });

type Row = {id: number; category_id: number; title: string; author: string; description: string | null; price_cents: number; stock: number};
const expectedBook = (r: Row) => {
  const b: Record<string, unknown> = {id: r.id, categoryId: r.category_id, title: r.title, author: r.author, priceCents: r.price_cents, stock: r.stock};
  if (r.description !== null) b.description = r.description;
  return b;
};
const get = (path: string) => fetch(base + path);
type Err = {error: {code: string; message: string}};

describe('AC-CAT-01 categories and books', () => {
  it('/api/categories equals SELECT id, name FROM categories ORDER BY id', async () => {
    const r = await get('/api/categories');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type') ?? '').toMatch(/application\/json/);
    const body = await r.json() as {categories: unknown[]};
    expect(Object.keys(body)).toEqual(['categories']);
    expect(body.categories).toEqual(await t.rows('SELECT id, name FROM categories ORDER BY id'));
    expect(body.categories).toHaveLength(4);
  });
  it('/api/books returns exactly COUNT(*) books ordered by id with the documented fields and integer types', async () => {
    const r = await get('/api/books');
    expect(r.status).toBe(200);
    const body = await r.json() as {books: Array<Record<string, unknown>>};
    expect(Object.keys(body)).toEqual(['books']);
    const count = (await t.rows<{n: number}>('SELECT COUNT(*) AS n FROM books'))[0]!.n;
    expect(count).toBe(12);
    expect(body.books).toHaveLength(count);
    const rows = await t.rows<Row>('SELECT * FROM books ORDER BY id');
    expect(body.books).toEqual(rows.map(expectedBook));
    for (const b of body.books) {
      for (const k of ['id', 'categoryId', 'priceCents', 'stock']) expect(Number.isInteger(b[k]), k).toBe(true);
      expect(typeof b.title).toBe('string');
      expect(typeof b.author).toBe('string');
    }
  });
  it('omits description when the database value is NULL and reflects live stock and price', async () => {
    await t.run("INSERT INTO books (id, category_id, title, author, description, price_cents, stock) VALUES (100, 1, 'No Description Book', 'Test Author', NULL, 1234, 7)");
    await t.run('UPDATE books SET stock = 3, price_cents = 4242 WHERE id = 1');
    const body = await (await get('/api/books')).json() as {books: Array<Record<string, unknown>>};
    expect(body.books).toHaveLength(13);
    const nd = body.books.find(b => b.id === 100)!;
    expect('description' in nd).toBe(false);
    expect(nd).toEqual({id: 100, categoryId: 1, title: 'No Description Book', author: 'Test Author', priceCents: 1234, stock: 7});
    expect(body.books.find(b => b.id === 1)).toMatchObject({stock: 3, priceCents: 4242});
  });
  it('does not require writes and works on a worker with WRITES_ENABLED=false', async () => {
    expect((await get('/api/books')).status).toBe(200);
  });
});

describe('AC-CAT-02 book detail', () => {
  it('/api/books/1 equals the database row', async () => {
    const r = await get('/api/books/1');
    expect(r.status).toBe(200);
    const [row] = await t.rows<Row>('SELECT * FROM books WHERE id = 1');
    expect(await r.json()).toEqual(expectedBook(row!));
  });
  it('returns the NULL-description shape for a book without description', async () => {
    await t.run("INSERT INTO books (id, category_id, title, author, description, price_cents, stock) VALUES (100, 1, 'No Description Book', 'Test Author', NULL, 1234, 7)");
    const b = await (await get('/api/books/100')).json() as Record<string, unknown>;
    expect('description' in b).toBe(false);
  });
  it.each([['999999', 'an unknown id'], ['0', 'zero'], ['abc', 'a non-numeric id'], ['99999999999999999999', 'an unsafe integer'], ['1.5', 'a decimal'], ['-1', 'a negative id']])(
    '/api/books/%s (%s) returns 404 NOT_FOUND in the error envelope', async (id) => {
      const r = await get('/api/books/' + id);
      expect(r.status).toBe(404);
      const body = await r.json() as Err;
      expect(Object.keys(body)).toEqual(['error']);
      expect(Object.keys(body.error).sort()).toEqual(['code', 'message']);
      expect(body.error.code).toBe('NOT_FOUND');
    });
  it('does not shadow the search route: /api/books/search is not treated as an id', async () => {
    const r = await get('/api/books/search?q=database');
    expect(r.status).not.toBe(404);
  });
});
