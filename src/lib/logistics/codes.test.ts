import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, CODE_PATTERN, codeFrom, newCode } from './codes';

describe('asset codes', () => {
  it('are 6 symbols with no look-alike characters', () => {
    expect(CODE_ALPHABET).not.toMatch(/[01OI]/);
    for (let i = 0; i < 500; i++) expect(newCode()).toMatch(CODE_PATTERN);
  });

  it('rarely repeat', () => {
    const seen = new Set(Array.from({ length: 5000 }, newCode));
    expect(seen.size).toBeGreaterThan(4990);
  });

  it('are read from a bare code, any case, or the passport URL in the QR label', () => {
    expect(codeFrom('k7qx3m')).toBe('K7QX3M');
    expect(codeFrom(' K7QX3M ')).toBe('K7QX3M');
    expect(codeFrom('http://mac.local:3001/app/logistique/m/K7QX3M')).toBe('K7QX3M');
    expect(codeFrom('https://thirdeye.app/app/logistique/m/k7qx3m?from=label')).toBe('K7QX3M');
    expect(codeFrom('K7QX3')).toBeNull(); // too short
    expect(codeFrom('K7QX0M')).toBeNull(); // 0 is never used
    expect(codeFrom('https://example.com/whatever')).toBeNull();
  });
});
