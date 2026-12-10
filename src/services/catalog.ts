// Read-only catalog queries (specs/001-catalog-search). D1 is authoritative for every field.
import {likePattern} from './escape-like';

export type Book = {id: number; categoryId: number; title: string; author: string; priceCents: number; stock: number; description?: string};
export type Category = {id: number; name: string};

type BookRow = {id: number; categoryId: number; title: string; author: string; priceCents: number; stock: number; description: string | null};
const BOOK_COLUMNS = 'id, category_id AS categoryId, title, author, price_cents AS priceCents, stock, description';

// description is omitted (not null) when the database value is NULL.
export const toBook = ({description, ...rest}: BookRow): Book => (description === null ? rest : {...rest, description});

export async function listCategories(db: D1Database): Promise<Category[]> {
  return (await db.prepare('SELECT id, name FROM categories ORDER BY id').all<Category>()).results;
}

export async function listBooks(db: D1Database): Promise<Book[]> {
  const {results} = await db.prepare('SELECT ' + BOOK_COLUMNS + ' FROM books ORDER BY id').all<BookRow>();
  return results.map(toBook);
}

export const MAX_QUERY_LENGTH = 100;

// Substring match on title or author; q is bound as a parameter and its LIKE wildcards are escaped.
export async function searchBooks(db: D1Database, q: string): Promise<Book[]> {
  const pattern = likePattern(q);
  const {results} = await db.prepare(
    'SELECT ' + BOOK_COLUMNS + " FROM books WHERE title LIKE ? ESCAPE '\\' OR author LIKE ? ESCAPE '\\' ORDER BY title, id LIMIT 10")
    .bind(pattern, pattern).all<BookRow>();
  return results.map(toBook);
}

// FTS5 search (opt-in mode=fts). ftsQuery comes from buildFtsQuery and is bound, never concatenated.
// Columns are qualified because title and author exist in both books and books_fts.
const BOOK_COLUMNS_B = 'b.id, b.category_id AS categoryId, b.title, b.author, b.price_cents AS priceCents, b.stock, b.description';
export async function searchBooksFts(db: D1Database, ftsQuery: string): Promise<Book[]> {
  const {results} = await db.prepare(
    'SELECT ' + BOOK_COLUMNS_B + ' FROM books_fts JOIN books b ON b.id = books_fts.rowid WHERE books_fts MATCH ? ORDER BY bm25(books_fts), b.id LIMIT 10')
    .bind(ftsQuery).all<BookRow>();
  return results.map(toBook);
}

// Returns null for ids that are not positive safe integers or do not exist.
export async function getBook(db: D1Database, rawId: string): Promise<Book | null> {
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const row = await db.prepare('SELECT ' + BOOK_COLUMNS + ' FROM books WHERE id = ?').bind(id).first<BookRow>();
  return row ? toBook(row) : null;
}
