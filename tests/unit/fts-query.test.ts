import {describe, expect, it} from 'vitest';
import {MAX_FTS_TOKENS, buildFtsQuery} from '../../src/services/fts-query';

// AC-FTS-09 (FR-FTS-06): only quoted prefix phrases ever reach the FTS5 parser.
const SAFE = /^("[\p{L}\p{N}\p{M}]+"\*)( "[\p{L}\p{N}\p{M}]+"\*)*$/u;

describe('buildFtsQuery', () => {
  it('quotes each word as a prefix phrase and keeps the original case', () => {
    expect(buildFtsQuery('database')).toBe('"database"*');
    expect(buildFtsQuery('Database Fundamentals')).toBe('"Database"* "Fundamentals"*');
    expect(buildFtsQuery('  spaced   out ')).toBe('"spaced"* "out"*');
    expect(buildFtsQuery('2026')).toBe('"2026"*');
  });
  it('treats punctuation and FTS5 syntax as separators, never as operators', () => {
    expect(buildFtsQuery('"; DROP TABLE books; --')).toBe('"DROP"* "TABLE"* "books"*');
    expect(buildFtsQuery('NEAR(a b)')).toBe('"NEAR"* "a"* "b"*');
    expect(buildFtsQuery('AND OR NOT')).toBe('"AND"* "OR"* "NOT"*');
    expect(buildFtsQuery('a:b*c')).toBe('"a"* "b"* "c"*');
    expect(buildFtsQuery('x-y')).toBe('"x"* "y"*');
    expect(buildFtsQuery('^title: (a OR b) -c')).toBe('"title"* "a"* "OR"* "b"* "c"*');
  });
  it('keeps non-ASCII letters and combining marks inside words', () => {
    expect(buildFtsQuery('книга')).toBe('"книга"*');
    expect(buildFtsQuery('café')).toBe('"café"*');
    expect(buildFtsQuery('cafe\u0301')).toBe('"cafe\u0301"*');
  });
  it('returns null when there is no letter or digit run', () => {
    for (const q of ['', '   ', '%', '_', '\\', '"', '*', '--', '😀', '\u0301', '%_\\ "*']) expect(buildFtsQuery(q), JSON.stringify(q)).toBeNull();
  });
  it('uses at most MAX_FTS_TOKENS words', () => {
    expect(MAX_FTS_TOKENS).toBe(8);
    const q = buildFtsQuery('a b c d e f g h i j k l')!;
    expect(q.split(' ')).toHaveLength(8);
    expect(q.endsWith('"h"*')).toBe(true);
  });
  it('every non-null result matches the safe grammar for hostile inputs', () => {
    const hostile = ["' OR 1=1 --", '"; DROP TABLE books; --', 'a" OR "b', 'NEAR(x y, 3)', '{title}: z', 'c++ AND d*', '(((', 'x\u0000y', '%%% ___ \\\\\\', 'ёжик 😀 naïve'];
    for (const q of hostile) {
      const r = buildFtsQuery(q);
      if (r !== null) expect(r, JSON.stringify(q)).toMatch(SAFE);
    }
  });
});
