import {apiError} from '../http';
import {MAX_QUERY_LENGTH, getBook, listBooks, listCategories, searchBooks} from '../services/catalog';
import {MAX_LIKE_PATTERN_BYTES, likePattern, patternByteLength} from '../services/escape-like';

const json = (body: unknown) => Response.json(body, {headers: {'Cache-Control': 'no-store'}});

export const handleCategories = async (env: Env) => json({categories: await listCategories(env.DB)});
export const handleBooks = async (env: Env) => json({books: await listBooks(env.DB)});
export async function handleSearch(request: Request, env: Env): Promise<Response> {
  const q = new URL(request.url).searchParams.get('q');
  if (q === null || q === '') return apiError(400, 'INVALID_INPUT', 'Query parameter q is required.');
  if (q.length > MAX_QUERY_LENGTH) return apiError(400, 'INVALID_INPUT', 'Query parameter q must be at most ' + MAX_QUERY_LENGTH + ' characters.');
  // D1 rejects LIKE patterns over 50 bytes; answer 400 instead of failing with 500 (CHG-002).
  if (patternByteLength(likePattern(q)) > MAX_LIKE_PATTERN_BYTES) {
    return apiError(400, 'INVALID_INPUT', 'Query parameter q is too long for search (the escaped pattern may be at most ' + MAX_LIKE_PATTERN_BYTES + ' bytes).');
  }
  return json({books: await searchBooks(env.DB, q)});
}
export async function handleBook(rawId: string, env: Env): Promise<Response> {
  const book = await getBook(env.DB, rawId);
  return book ? json(book) : apiError(404, 'NOT_FOUND', 'Book not found.');
}
