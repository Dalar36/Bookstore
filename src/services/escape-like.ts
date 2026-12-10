// LIKE helpers for the search route (specs/001-catalog-search FR-SEARCH-02, CHG-002).
// The backslash is escaped first, then % and _, to be used with: LIKE ? ESCAPE '\'.
export const escapeLike = (q: string): string => q.replace(/[\\%_]/g, '\\$&');

// Cloudflare D1 rejects a LIKE pattern longer than 50 bytes ("LIKE or GLOB pattern too complex").
export const MAX_LIKE_PATTERN_BYTES = 50;
export const likePattern = (q: string): string => '%' + escapeLike(q) + '%';
export const patternByteLength = (pattern: string): number => new TextEncoder().encode(pattern).length;
