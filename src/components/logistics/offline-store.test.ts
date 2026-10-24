import { describe, expect, it } from 'vitest';
import { retryLater } from '@/lib/client/api';
import { clearSnapshot, enqueue, loadQueue, loadSnapshot, removeBatch, saveSnapshot, type QueuedMove } from './offline-store';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), raw: m };
};
const move = (batchId: string, codes = ['K7QX3M']): QueuedMove => ({ batchId, codes, to: { status: 'lost' }, label: 'Perdu', at: '2026-10-22T10:00:00Z' });

describe('offline queue', () => {
  it('keeps sessions in order and never queues the same batch twice', () => {
    const s = memory();
    enqueue(s, move('a'));
    enqueue(s, move('b'));
    expect(enqueue(s, move('a', ['ZZZZZZ'])).map((m) => m.batchId)).toEqual(['b', 'a']);
    expect(loadQueue(s).find((m) => m.batchId === 'a')).toMatchObject({ codes: ['ZZZZZZ'] });
  });

  it('drops a session once sent', () => {
    const s = memory();
    enqueue(s, move('a'));
    enqueue(s, move('b'));
    expect(removeBatch(s, 'a').map((m) => m.batchId)).toEqual(['b']);
    expect(loadQueue(s)).toHaveLength(1);
  });

  it('survives broken or missing storage', () => {
    const s = memory();
    s.raw.set('logistics.scan.queue', '{not json');
    expect(loadQueue(s)).toEqual([]);
    expect(loadQueue(undefined)).toEqual([]);
    s.raw.set('logistics.scan.queue', JSON.stringify([{ nope: 1 }, move('ok')]));
    expect(loadQueue(s).map((m) => m.batchId)).toEqual(['ok']);
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); }, removeItem: () => {} };
    expect(() => enqueue(full, move('x'))).not.toThrow();
  });

  it('keeps condition reports next to moves, in order', () => {
    const s = memory();
    enqueue(s, move('a'));
    enqueue(s, { kind: 'condition', batchId: 'b', code: 'K7QX3M', condition: 'damaged', at: '2026-10-24T10:00:00Z' });
    expect(loadQueue(s).map((m) => m.kind ?? 'move')).toEqual(['move', 'condition']);
    s.raw.set('logistics.scan.queue', JSON.stringify([{ kind: 'condition', batchId: 'c' }]));
    expect(loadQueue(s)).toEqual([]); // a report without a code is dropped
  });
});

describe('offline copy', () => {
  it('saves, reads and clears the last list', () => {
    const s = memory();
    expect(loadSnapshot(s)).toBeNull();
    saveSnapshot(s, { at: '2026-10-24T10:00:00Z', assets: [], places: [] });
    expect(loadSnapshot(s)?.at).toBe('2026-10-24T10:00:00Z');
    clearSnapshot(s);
    expect(loadSnapshot(s)).toBeNull();
    s.raw.set('logistics.offline.snapshot', '{"assets":"nope"}');
    expect(loadSnapshot(s)).toBeNull();
  });
});

describe('sending queued changes', () => {
  it('keeps a change for later when offline, signed out or the server fails, drops it on a refusal', () => {
    const r = (status: number, network?: boolean) => ({ ok: false, status, data: null, network });
    expect([r(0, true), r(401), r(403), r(429), r(503)].every(retryLater)).toBe(true);
    expect([r(400), r(404), r(409)].some(retryLater)).toBe(false);
  });
});
