import { describe, expect, it } from 'vitest';
import { bodyOf, enqueue, flushQueue, MISSIONS_QUEUE_KEY, type QueuedAction, readQueue } from './offline-queue';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
const checkIn: QueuedAction = { id: '1', kind: 'check-in', assignmentId: 'a', at: '2026-11-03T08:02:00.000Z', position: { lat: 36.8, lng: 10.3, accuracy: 12 } };
const checkOut: QueuedAction = { id: '2', kind: 'check-out', assignmentId: 'a', at: '2026-11-03T16:01:00.000Z' };
const absence: QueuedAction = { id: '3', kind: 'absence', assignmentId: 'b', at: '2026-11-03T07:00:00.000Z', day: '2026-11-04', reason: 'sick' };

describe('offline queue', () => {
  it('keeps actions once each and ignores junk', () => {
    const s = memory();
    enqueue(s, checkIn);
    enqueue(s, { ...checkIn, id: '9' });
    enqueue(s, absence);
    enqueue(s, { ...absence, id: '4', day: '2026-11-05' });
    expect(readQueue(s).map((a) => a.id)).toEqual(['1', '3', '4']);
    s.setItem(MISSIONS_QUEUE_KEY, '{oops');
    expect(readQueue(s)).toEqual([]);
    s.setItem(MISSIONS_QUEUE_KEY, JSON.stringify([{ id: 1 }, checkOut]));
    expect(readQueue(s)).toEqual([checkOut]);
  });

  it('sends the phone time with check-ins and check-outs', () => {
    expect(bodyOf(checkIn)).toEqual({ assignmentId: 'a', at: checkIn.at, position: checkIn.position });
    expect(bodyOf(checkOut)).toEqual({ assignmentId: 'a', at: checkOut.at });
    expect(bodyOf(absence)).toEqual({ assignmentId: 'b', day: '2026-11-04', reason: 'sick' });
  });

  it('sends in order, drops what is done or already there, stops without a network', async () => {
    const s = memory();
    [checkIn, checkOut, absence].forEach((a) => enqueue(s, a));
    const calls: string[] = [];
    const replies = [{ ok: true, status: 201 }, { ok: false, status: 409 }, { ok: false, status: 0, network: true }];
    const r = await flushQueue(s, async (path) => {
      calls.push(path);
      return replies.shift()!;
    });
    expect(calls).toEqual(['/api/teams/check-ins', '/api/teams/check-outs', '/api/teams/absences']);
    expect(r.sent.map((a) => a.id)).toEqual(['1', '2']);
    expect(readQueue(s).map((a) => a.id)).toEqual(['3']);
  });

  it('drops and reports an action the server refuses, so the queue never gets stuck', async () => {
    const s = memory();
    enqueue(s, checkIn);
    const r = await flushQueue(s, async () => ({ ok: false, status: 400 }));
    expect(r.refused.map((a) => a.id)).toEqual(['1']);
    expect(readQueue(s)).toEqual([]);
  });
});
