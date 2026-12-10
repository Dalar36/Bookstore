// FTS5 query builder (specs/005-fts-search FR-FTS-06). Only quoted prefix phrases ever reach the FTS5 parser.
export const MAX_FTS_TOKENS = 8;

// Runs of letters, digits and combining marks; a run needs at least one letter or digit.
// Operators, quotes, stars, colons, dashes and parentheses are separators, never syntax.
export function buildFtsQuery(q: string): string | null {
  const runs = (q.match(/[\p{L}\p{N}\p{M}]+/gu) ?? []).filter(r => /[\p{L}\p{N}]/u.test(r));
  if (runs.length === 0) return null;
  return runs.slice(0, MAX_FTS_TOKENS).map(r => '"' + r + '"*').join(' ');
}
