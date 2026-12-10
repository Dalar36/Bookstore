import {afterAll, beforeAll, beforeEach, describe, expect, it} from 'vitest';
import {createTestDb, type FreshDb} from '../fixtures/db';
import {resetFixture} from '../fixtures/data';

// X1 — constraint (failure) tests for migration 0003 (specs/004-textbook-extension). Real migrations, fresh local D1.
let t: FreshDb;
beforeAll(async () => { t = await createTestDb(); }, 180_000);
afterAll(async () => { await t?.close(); }, 60_000);
beforeEach(async () => {
  await resetFixture(t);
  await t.run("INSERT INTO courses (id, code, title, semester) VALUES (1, 'DB-310', 'Database Theory and Application', '2026-2'), (2, 'WEB-220', 'Web Application Development', '2026-2')");
});

async function rejects(p: Promise<unknown>, pattern: RegExp) {
  let error: unknown;
  try { await p; } catch (e) { error = e; }
  expect(error, 'the statement must be rejected').toBeDefined();
  const e = error as {message?: string; cause?: {message?: string}};
  expect(String(e?.message ?? error) + ' ' + String(e?.cause?.message ?? '')).toMatch(pattern);
}
const link = (course: number, book: number, requirement = 'required') =>
  t.run('INSERT INTO course_books (course_id, book_id, requirement) VALUES (?, ?, ?)', course, book, requirement);

describe('courses', () => {
  it('accepts valid semesters and rejects malformed ones', async () => {
    await t.run("INSERT INTO courses (id, code, title, semester) VALUES (10, 'A-1', 'A', '2026-1')");
    for (const bad of ['2026-3', '26-1', '2026-12', 'spring', '2026-', '']) {
      await rejects(t.run("INSERT INTO courses (code, title, semester) VALUES ('BAD-' || ?, 'Bad', ?)", bad, bad), /CHECK constraint failed/i);
    }
    expect(await t.count('courses')).toBe(3);
  });
  it('rejects a duplicate course code', async () => {
    await rejects(t.run("INSERT INTO courses (id, code, title, semester) VALUES (9, 'DB-310', 'Other', '2026-2')"), /UNIQUE constraint failed: courses\.code/i);
    expect(await t.count('courses')).toBe(2);
  });
  it('rejects a blank code or title', async () => {
    await rejects(t.run("INSERT INTO courses (id, code, title, semester) VALUES (9, '  ', 'T', '2026-2')"), /CHECK constraint failed/i);
    await rejects(t.run("INSERT INTO courses (id, code, title, semester) VALUES (9, 'X-9', '', '2026-2')"), /CHECK constraint failed/i);
    expect(await t.count('courses')).toBe(2);
  });
});

describe('course_books (composite primary key)', () => {
  it('accepts valid pairs, including one book in two courses and two books in one course', async () => {
    await link(1, 1); await link(1, 2, 'recommended'); await link(2, 1, 'recommended');
    expect((await t.rows<{n: number}>('SELECT COUNT(*) AS n FROM course_books'))[0]!.n).toBe(3);
  });
  it('rejects a duplicate (course_id, book_id) pair and leaves one row', async () => {
    await link(1, 1);
    await rejects(link(1, 1, 'recommended'), /UNIQUE constraint failed: course_books\.course_id, course_books\.book_id/i);
    const rows = await t.rows<{requirement: string}>('SELECT requirement FROM course_books WHERE course_id = 1 AND book_id = 1');
    expect(rows).toEqual([{requirement: 'required'}]);
  });
  it('rejects an unknown course id and an unknown book id (foreign keys)', async () => {
    await rejects(link(999, 1), /FOREIGN KEY constraint failed/i);
    await rejects(link(1, 999), /FOREIGN KEY constraint failed/i);
    expect((await t.rows<{n: number}>('SELECT COUNT(*) AS n FROM course_books'))[0]!.n).toBe(0);
  });
  it.each([['optional'], ['Required'], ['REQUIRED'], ['']])('rejects the requirement %j', async (bad) => {
    await rejects(link(1, 1, bad), /CHECK constraint failed/i);
    expect((await t.rows<{n: number}>('SELECT COUNT(*) AS n FROM course_books'))[0]!.n).toBe(0);
  });
  it('a book that is linked cannot be deleted, and reset() clears links before books', async () => {
    await link(1, 1);
    await rejects(t.run('DELETE FROM books WHERE id = 1'), /FOREIGN KEY constraint failed/i);
    await t.reset();
    expect(await t.count('books')).toBe(0);
    expect(await t.count('course_books')).toBe(0);
    expect(await t.count('courses')).toBe(0);
  });
});
