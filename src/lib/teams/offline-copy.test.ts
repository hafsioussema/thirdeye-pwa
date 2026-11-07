import { describe, expect, it } from 'vitest';
import { parseCopy } from './offline-copy';

describe('team offline copy', () => {
  it('reads a kept copy and refuses junk', () => {
    const copy = { at: '2026-11-06T09:00:00.000Z', name: 'Demo', day: '2026-11-06', today: [], team: [] };
    expect(parseCopy(JSON.stringify(copy))).toEqual(copy);
    expect(parseCopy('{oops')).toBeNull();
    expect(parseCopy(JSON.stringify({ at: 1 }))).toBeNull();
    expect(parseCopy(null)).toBeNull();
  });
});
