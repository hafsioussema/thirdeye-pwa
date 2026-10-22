import { describe, expect, it } from 'vitest';
import { enqueue, loadQueue, removeBatch, type QueuedMove } from './scan-queue';

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), raw: m };
};
const move = (batchId: string, codes = ['K7QX3M']): QueuedMove => ({ batchId, codes, to: { status: 'lost' }, label: 'Perdu', at: '2026-10-22T10:00:00Z' });

describe('offline scan queue', () => {
  it('keeps sessions in order and never queues the same batch twice', () => {
    const s = memory();
    enqueue(s, move('a'));
    enqueue(s, move('b'));
    expect(enqueue(s, move('a', ['ZZZZZZ'])).map((m) => m.batchId)).toEqual(['b', 'a']);
    expect(loadQueue(s).find((m) => m.batchId === 'a')?.codes).toEqual(['ZZZZZZ']);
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
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); } };
    expect(() => enqueue(full, move('x'))).not.toThrow();
  });
});
