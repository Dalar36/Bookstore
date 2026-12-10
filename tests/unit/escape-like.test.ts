import {describe, expect, it} from 'vitest';
import {MAX_LIKE_PATTERN_BYTES, escapeLike, likePattern, patternByteLength} from '../../src/services/escape-like';

describe('likePattern and the 50-byte D1 limit (CHG-002)', () => {
  it('wraps the escaped text in % and counts UTF-8 bytes', () => {
    expect(MAX_LIKE_PATTERN_BYTES).toBe(50);
    expect(likePattern('ab')).toBe('%ab%');
    expect(likePattern('%')).toBe('%\\%%');
    expect(patternByteLength(likePattern('a'.repeat(48)))).toBe(50);
    expect(patternByteLength(likePattern('a'.repeat(49)))).toBe(51);
  });
  it('counts multi-byte characters by bytes and escaped wildcards twice', () => {
    expect(patternByteLength(likePattern('к'.repeat(24)))).toBe(50);
    expect(patternByteLength(likePattern('к'.repeat(25)))).toBe(52);
    expect(patternByteLength(likePattern('%'.repeat(24)))).toBe(50);
    expect(patternByteLength(likePattern('%'.repeat(25)))).toBe(52);
    expect(patternByteLength(likePattern('😀'.repeat(12)))).toBe(50);
  });
});

describe('escapeLike (FR-SEARCH-02)', () => {
  it('leaves ordinary text unchanged', () => { expect(escapeLike('database')).toBe('database'); });
  it('escapes %, _ and backslash with a backslash', () => {
    expect(escapeLike('%')).toBe('\\%');
    expect(escapeLike('_')).toBe('\\_');
    expect(escapeLike('\\')).toBe('\\\\');
  });
  it('escapes the backslash first so escapes are not double-processed', () => {
    expect(escapeLike('a\\%b_c')).toBe('a\\\\\\%b\\_c');
    expect(escapeLike('100%_\\')).toBe('100\\%\\_\\\\');
  });
  it('does not touch quotes, dashes or non-ASCII characters', () => {
    expect(escapeLike("it's -- 'x' книга")).toBe("it's -- 'x' книга");
  });
});
