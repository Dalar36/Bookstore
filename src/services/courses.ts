// Read-only course queries (specs/004-textbook-extension). Reuses the catalog book shape.
import {toBook, type Book} from './catalog';

export type Course = {id: number; code: string; title: string; semester: string};
export type CourseBook = Book & {requirement: 'required' | 'recommended'};

type Row = {id: number; categoryId: number; title: string; author: string; priceCents: number; stock: number; description: string | null; requirement: 'required' | 'recommended'};

export async function listCourses(db: D1Database): Promise<Course[]> {
  return (await db.prepare('SELECT id, code, title, semester FROM courses ORDER BY code').all<Course>()).results;
}

// Returns null for ids that are not positive safe integers or do not exist.
export async function getCourseBooks(db: D1Database, rawId: string): Promise<{course: Course; books: CourseBook[]} | null> {
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const course = await db.prepare('SELECT id, code, title, semester FROM courses WHERE id = ?').bind(id).first<Course>();
  if (!course) return null;
  const {results} = await db.prepare(
    'SELECT b.id, b.category_id AS categoryId, b.title, b.author, b.price_cents AS priceCents, b.stock, b.description, cb.requirement ' +
    'FROM course_books cb JOIN books b ON b.id = cb.book_id WHERE cb.course_id = ? ' +
    "ORDER BY CASE cb.requirement WHEN 'required' THEN 0 ELSE 1 END, b.title, b.id").bind(id).all<Row>();
  return {course, books: results.map(({requirement, ...book}) => ({...toBook(book), requirement}))};
}
