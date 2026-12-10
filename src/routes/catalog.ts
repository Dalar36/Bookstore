import {apiError} from '../http';
import {MAX_QUERY_LENGTH, getBook, listBooks, listCategories, searchBooks, searchBooksFts} from '../services/catalog';
import {buildFtsQuery} from '../services/fts-query';
import {MAX_LIKE_PATTERN_BYTES, likePattern, patternByteLength} from '../services/escape-like';

const json = (body: unknown) => Response.json(body, {headers: {'Cache-Control': 'no-store'}});

export const handleCategories = async (env: Env) => json({categories: await listCategories(env.DB)});
export const handleBooks = async (env: Env) => json({books: await listBooks(env.DB)});
export async function handleSearch(request: Request, env: Env): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const q = params.get('q');
  const mode = params.get('mode');
  if (q === null || q === '') return apiError(400, 'INVALID_INPUT', 'Query parameter q is required.');
  if (q.length > MAX_QUERY_LENGTH) return apiError(400, 'INVALID_INPUT', 'Query parameter q must be at most ' + MAX_QUERY_LENGTH + ' characters.');
  if (mode !== null && mode !== 'like' && mode !== 'fts') return apiError(400, 'INVALID_INPUT', 'Query parameter mode must be like or fts.');
  if (mode === 'fts') {
    // FTS5 mode (spec 005): words become quoted prefix phrases; no word at all means no result, never an error.
    const ftsQuery = buildFtsQuery(q);
    return json({books: ftsQuery === null ? [] : await searchBooksFts(env.DB, ftsQuery)});
  }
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
