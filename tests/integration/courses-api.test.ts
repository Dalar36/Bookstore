import {readFileSync} from 'node:fs';
import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {openTestDb, type TestDb} from '../fixtures/db';

// X3, X4, X5 — AC-EXT-01..03, 05, 06 on the default worker (WRITES_ENABLED=false) over the real seeds.
const need = (name: string) => { const v = process.env[name]; if (!v) throw new Error(name + ' is not set; run npm run test:integration'); return v; };
const base = need('TEST_BASE_URL');
const seedSql = readFileSync('sql/seed.sql', 'utf8');
const textbookSql = readFileSync('sql/seed-textbooks.sql', 'utf8');
let t: TestDb;
beforeAll(async () => { t = await openTestDb(need('TEST_CONFIG_DEFAULT'), need('TEST_STATE_DEFAULT')); }, 120_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => { await t.reset(); await t.script(seedSql); await t.script(textbookSql); });

type Row = {id: number; category_id: number; title: string; author: string; description: string | null; price_cents: number; stock: number; requirement: string};
const expectedBook = (r: Row) => {
  const b: Record<string, unknown> = {id: r.id, categoryId: r.category_id, title: r.title, author: r.author, priceCents: r.price_cents, stock: r.stock};
  if (r.description !== null) b.description = r.description;
  b.requirement = r.requirement;
  return b;
};
const joinSql = 'SELECT b.id, b.category_id, b.title, b.author, b.description, b.price_cents, b.stock, cb.requirement ' +
  'FROM course_books cb JOIN books b ON b.id = cb.book_id WHERE cb.course_id = ? ' +
  "ORDER BY CASE cb.requirement WHEN 'required' THEN 0 ELSE 1 END, b.title, b.id";
const get = (path: string) => fetch(base + path);
type Err = {error: {code: string; message: string}};

describe('AC-EXT-01 course list (X5)', () => {
  it('/api/courses equals SELECT id, code, title, semester FROM courses ORDER BY code', async () => {
    const r = await get('/api/courses');
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type') ?? '').toMatch(/application\/json/);
    const body = await r.json() as {courses: unknown[]};
    expect(Object.keys(body)).toEqual(['courses']);
    expect(body.courses).toEqual(await t.rows('SELECT id, code, title, semester FROM courses ORDER BY code'));
    expect((body.courses as Array<{code: string}>).map(c => c.code)).toEqual(['AI-340', 'DB-310', 'SE-330', 'WEB-220']);
  });
});

describe('AC-EXT-02, 05, 06 course books JOIN (X3)', () => {
  it('/api/courses/1/books equals the direct JOIN: required [10, 1, 9] then recommended [2, 3]', async () => {
    const r = await get('/api/courses/1/books');
    expect(r.status).toBe(200);
    const body = await r.json() as {course: unknown; books: Array<Record<string, unknown>>};
    expect(Object.keys(body)).toEqual(['course', 'books']);
    expect(body.course).toEqual({id: 1, code: 'DB-310', title: 'Database Theory and Application', semester: '2026-2'});
    const rows = await t.rows<Row>(joinSql, 1);
    expect(body.books).toEqual(rows.map(expectedBook));
    expect(body.books.map(b => b.id)).toEqual([10, 1, 9, 2, 3]);
    expect(body.books.map(b => b.requirement)).toEqual(['required', 'required', 'required', 'recommended', 'recommended']);
  });
  it('every course matches its direct JOIN', async () => {
    for (const id of [1, 2, 3, 4]) {
      const body = await (await get('/api/courses/' + id + '/books')).json() as {books: unknown[]};
      expect(body.books, 'course ' + id).toEqual((await t.rows<Row>(joinSql, id)).map(expectedBook));
    }
  });
  it('the same book carries its own requirement per course (book 9: required in 1, recommended in 2)', async () => {
    const one = await (await get('/api/courses/1/books')).json() as {books: Array<{id: number; requirement: string}>};
    const two = await (await get('/api/courses/2/books')).json() as {books: Array<{id: number; requirement: string}>};
    expect(one.books.find(b => b.id === 9)!.requirement).toBe('required');
    expect(two.books.find(b => b.id === 9)!.requirement).toBe('recommended');
  });
  it('shows live stock and price after a direct SQL change (AC-EXT-05)', async () => {
    await t.run('UPDATE books SET stock = 0, price_cents = 4242 WHERE id = 1');
    const body = await (await get('/api/courses/1/books')).json() as {books: Array<{id: number; stock: number; priceCents: number}>};
    expect(body.books.find(b => b.id === 1)).toMatchObject({stock: 0, priceCents: 4242});
  });
  it('omits description for a NULL-description book, like the catalog does', async () => {
    await t.run("INSERT INTO books (id, category_id, title, author, description, price_cents, stock) VALUES (100, 1, 'Aardvark Basics', 'Test Author', NULL, 1000, 2)");
    await t.run("INSERT INTO course_books (course_id, book_id, requirement) VALUES (1, 100, 'required')");
    const body = await (await get('/api/courses/1/books')).json() as {books: Array<Record<string, unknown>>};
    const b = body.books.find(x => x.id === 100)!;
    expect('description' in b).toBe(false);
    expect(b.requirement).toBe('required');
    expect(body.books[0]!.id).toBe(100); // required first, title order: Aardvark < Database ...
  });
  it('works on the worker with writes disabled (AC-EXT-06)', async () => {
    expect((await get('/api/courses')).status).toBe(200);
    expect((await get('/api/courses/1/books')).status).toBe(200);
  });
});

describe('AC-EXT-03 not found and empty (X4)', () => {
  it.each([['999999'], ['0'], ['abc'], ['-1'], ['1.5'], ['99999999999999999999']])('/api/courses/%s/books returns 404 NOT_FOUND in the envelope', async (id) => {
    const r = await get('/api/courses/' + id + '/books');
    expect(r.status).toBe(404);
    const body = await r.json() as Err;
    expect(Object.keys(body)).toEqual(['error']);
    expect(Object.keys(body.error).sort()).toEqual(['code', 'message']);
    expect(body.error.code).toBe('NOT_FOUND');
  });
  it('an existing course without books returns 200 with an empty list', async () => {
    await t.run("INSERT INTO courses (id, code, title, semester) VALUES (50, 'EMPTY-100', 'Empty Course', '2026-2')");
    const r = await get('/api/courses/50/books');
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({course: {id: 50, code: 'EMPTY-100', title: 'Empty Course', semester: '2026-2'}, books: []});
  });
});
