import {readFileSync} from 'node:fs';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {createTestDb, type FreshDb} from '../fixtures/db';

// X2 — sql/seed-textbooks.sql applied with the real local CLI after sql/seed.sql.
const seedSql = readFileSync('sql/seed-textbooks.sql', 'utf8');
let t: FreshDb;
beforeAll(async () => { t = await createTestDb(); }, 180_000);
afterAll(async () => { await t?.close(); }, 60_000);

describe('sql/seed-textbooks.sql', () => {
  it('only inserts with ON CONFLICT DO NOTHING', () => {
    const body = seedSql.split(/\r?\n/).filter(l => !l.trim().startsWith('--')).join('\n');
    expect(body).not.toMatch(/\b(UPDATE|DELETE|REPLACE|DROP|PRAGMA)\b/i);
    expect(body).not.toMatch(/INSERT OR /i);
    const inserts = body.match(/INSERT INTO/g)?.length ?? 0;
    expect(inserts).toBe(2);
    expect(body.match(/ON CONFLICT\((id|course_id, book_id)\) DO NOTHING/g)?.length).toBe(inserts);
  });
  it('loads 4 courses and 13 pairings (8 required, 5 recommended), idempotently', async () => {
    t.applyFile('sql/seed.sql');
    t.applyFile('sql/seed-textbooks.sql');
    t.applyFile('sql/seed-textbooks.sql');
    expect(await t.count('courses')).toBe(4);
    expect(await t.count('course_books')).toBe(13);
    const by = await t.rows<{requirement: string; n: number}>('SELECT requirement, COUNT(*) AS n FROM course_books GROUP BY requirement ORDER BY requirement');
    expect(by).toEqual([{requirement: 'recommended', n: 5}, {requirement: 'required', n: 8}]);
  });
  it('the first course is DB-310 "Database Theory and Application" in semester 2026-2', async () => {
    const [c] = await t.rows<{id: number; code: string; title: string; semester: string}>('SELECT id, code, title, semester FROM courses WHERE id = 1');
    expect(c).toEqual({id: 1, code: 'DB-310', title: 'Database Theory and Application', semester: '2026-2'});
  });
  it('every pairing joins to an existing book, every book is used, and book 9 is used by two courses', async () => {
    const joined = (await t.rows<{n: number}>('SELECT COUNT(*) AS n FROM course_books cb JOIN books b ON b.id = cb.book_id JOIN courses c ON c.id = cb.course_id'))[0]!.n;
    expect(joined).toBe(13);
    const used = (await t.rows<{n: number}>('SELECT COUNT(DISTINCT book_id) AS n FROM course_books'))[0]!.n;
    expect(used).toBe(12);
    const nine = await t.rows<{course_id: number; requirement: string}>('SELECT course_id, requirement FROM course_books WHERE book_id = 9 ORDER BY course_id');
    expect(nine).toEqual([{course_id: 1, requirement: 'required'}, {course_id: 2, requirement: 'recommended'}]);
  });
  it('the DB-310 pairings are the reviewed ones (required 1, 9, 10; recommended 2, 3)', async () => {
    const rows = await t.rows<{book_id: number; requirement: string}>('SELECT book_id, requirement FROM course_books WHERE course_id = 1 ORDER BY requirement DESC, book_id');
    expect(rows).toEqual([
      {book_id: 1, requirement: 'required'}, {book_id: 9, requirement: 'required'}, {book_id: 10, requirement: 'required'},
      {book_id: 2, requirement: 'recommended'}, {book_id: 3, requirement: 'recommended'},
    ]);
  });
  it('re-applying does not overwrite a changed requirement', async () => {
    await t.run("UPDATE course_books SET requirement = 'recommended' WHERE course_id = 1 AND book_id = 1");
    t.applyFile('sql/seed-textbooks.sql');
    expect((await t.rows<{requirement: string}>('SELECT requirement FROM course_books WHERE course_id = 1 AND book_id = 1'))[0]!.requirement).toBe('recommended');
    expect(await t.count('course_books')).toBe(13);
  });
});
