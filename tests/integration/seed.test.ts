import {readFileSync} from 'node:fs';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {createTestDb, type FreshDb} from '../fixtures/db';

// T8 — seed (specs/001-catalog-search/tasks.md). Applies sql/seed.sql with the real local CLI
// (wrangler d1 execute --local) into a fresh migrated state.
type Sample = {
  categories: {id: number; name: string}[];
  customers: {id: number; demoIdentifier: string}[];
  books: {id: number; categoryId: number; title: string; author: string; description: string; priceCents: number; stock: number}[];
};
const sample = JSON.parse(readFileSync('sql/books.sample.json', 'utf8')) as Sample;
const seedSql = readFileSync('sql/seed.sql', 'utf8');
let t: FreshDb;
beforeAll(async () => { t = await createTestDb(); }, 180_000);
afterAll(async () => { await t?.close(); }, 60_000);

describe('sql/seed.sql', () => {
  it('only inserts with ON CONFLICT DO NOTHING (never updates, deletes or replaces, so stock is preserved)', () => {
    const body = seedSql.split(/\r?\n/).filter(l => !l.trim().startsWith('--')).join('\n');
    expect(body).toMatch(/INSERT INTO books/);
    expect(body).not.toMatch(/\b(UPDATE|DELETE|REPLACE|DROP|PRAGMA)\b/i);
    expect(body).not.toMatch(/INSERT OR /i);
    const inserts = body.match(/INSERT INTO/g)?.length ?? 0;
    expect(inserts).toBeGreaterThanOrEqual(3);
    expect(body.match(/ON CONFLICT\(id\) DO NOTHING/g)?.length).toBe(inserts);
  });

  it('first apply loads exactly 4 categories, 2 customers and 12 books that match books.sample.json', async () => {
    t.applyFile('sql/seed.sql');
    expect(await t.count('categories')).toBe(sample.categories.length);
    expect(await t.count('customers')).toBe(sample.customers.length);
    expect(await t.count('books')).toBe(sample.books.length);
    expect([sample.categories.length, sample.customers.length, sample.books.length]).toEqual([4, 2, 12]);
    const rows = await t.rows<{id: number; category_id: number; title: string; author: string; description: string; price_cents: number; stock: number}>('SELECT * FROM books ORDER BY id');
    expect(rows.map(r => ({id: r.id, categoryId: r.category_id, title: r.title, author: r.author, description: r.description, priceCents: r.price_cents, stock: r.stock}))).toEqual(sample.books);
    const customers = await t.rows<{id: number; demo_code: string}>('SELECT id, demo_code FROM customers ORDER BY id');
    expect(customers.map(c => ({id: c.id, demoIdentifier: c.demo_code}))).toEqual(sample.customers);
    expect(await t.count('orders')).toBe(0);
  });

  it('is idempotent: re-applying changes no counts and preserves mutated stock', async () => {
    await t.run('UPDATE books SET stock = 99 WHERE id = 1');
    t.applyFile('sql/seed.sql');
    t.applyFile('sql/seed.sql');
    expect(await t.count('books')).toBe(12);
    expect(await t.count('categories')).toBe(4);
    expect(await t.count('customers')).toBe(2);
    expect((await t.rows<{stock: number}>('SELECT stock FROM books WHERE id = 1'))[0]!.stock).toBe(99);
  });

  it('JOIN returns 12 rows with category names and GROUP BY counts equal the sample (6/2/2/2)', async () => {
    const joined = await t.rows<{id: number; name: string}>('SELECT b.id, c.name FROM books b JOIN categories c ON c.id = b.category_id ORDER BY b.id');
    expect(joined).toHaveLength(12);
    const names = new Map(sample.categories.map(c => [c.id, c.name]));
    expect(joined).toEqual(sample.books.map(b => ({id: b.id, name: names.get(b.categoryId)})));
    const grouped = await t.rows<{name: string; n: number}>('SELECT c.name, COUNT(*) AS n FROM books b JOIN categories c ON c.id = b.category_id GROUP BY c.id ORDER BY c.id');
    console.log('T8 GROUP BY ' + JSON.stringify(grouped));
    const expected = sample.categories.map(c => ({name: c.name, n: sample.books.filter(b => b.categoryId === c.id).length}));
    expect(grouped).toEqual(expected);
    expect(grouped.map(g => g.n)).toEqual([6, 2, 2, 2]);
  });
});
