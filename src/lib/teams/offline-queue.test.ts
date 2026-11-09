import { describe, expect, it } from 'vitest';
import { bodyOf, enqueue, flushQueue, MISSIONS_QUEUE_KEY, type QueuedAction, readQueue } from './offline-queue';

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
const checkIn: QueuedAction = { id: '1', kind: 'check-in', assignmentId: 'a', at: '2026-11-03T08:02:00.000Z', position: { lat: 36.8, lng: 10.3, accuracy: 12 } };
const checkOut: QueuedAction = { id: '2', kind: 'check-out', assignmentId: 'a', at: '2026-11-03T16:01:00.000Z' };
const absence: QueuedAction = { id: '3', kind: 'absence', assignmentId: 'b', at: '2026-11-03T07:00:00.000Z', day: '2026-11-04', reason: 'sick' };
const report = (id: string, sales: number): QueuedAction => ({ id, kind: 'day-report', assignmentId: 'a', at: '2026-11-03T17:00:00.000Z', day: '2026-11-03', contacts: 30, samples: 10, sales, stock: 'low' });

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

  it('keeps the latest version of a day report written offline, and sends it with PUT', async () => {
    const s = memory();
    enqueue(s, report('5', 8));
    enqueue(s, report('6', 12));
    expect(readQueue(s).map((a) => a.id)).toEqual(['6']);
    expect(bodyOf(readQueue(s)[0])).toEqual({ assignmentId: 'a', day: '2026-11-03', contacts: 30, samples: 10, sales: 12, stock: 'low' });
    const calls: string[] = [];
    await flushQueue(s, async (path, _body, method) => {
      calls.push(`${method} ${path}`);
      return { ok: true, status: 200 };
    });
    expect(calls).toEqual(['PUT /api/teams/day-reports']);
  });

  it('sends brief reads, replies (latest kept) and photos where they belong', async () => {
    const s = memory();
    enqueue(s, { id: 'r1', kind: 'brief-read', assignmentId: '', at: '2026-11-03T09:00:00.000Z', briefId: 'b1' });
    enqueue(s, { id: 'r2', kind: 'brief-read', assignmentId: '', at: '2026-11-03T09:01:00.000Z', briefId: 'b1' });
    enqueue(s, { id: 'a1', kind: 'brief-reply', assignmentId: '', at: '2026-11-03T09:02:00.000Z', briefId: 'b1', text: 'OK' });
    enqueue(s, { id: 'a2', kind: 'brief-reply', assignmentId: '', at: '2026-11-03T09:03:00.000Z', briefId: 'b1', text: 'OK, fait' });
    enqueue(s, { id: 'p1', kind: 'photo', assignmentId: 'a', at: '2026-11-03T09:04:00.000Z', image: 'data:image/jpeg;base64,AAA' });
    enqueue(s, { id: 'p2', kind: 'photo', assignmentId: 'a', at: '2026-11-03T09:05:00.000Z', image: 'data:image/jpeg;base64,BBB' });
    expect(readQueue(s).map((a) => a.id)).toEqual(['r1', 'a2', 'p1', 'p2']);
    const calls: string[] = [];
    await flushQueue(s, async (path, body, method) => {
      calls.push(`${method} ${path} ${JSON.stringify(body ?? null)}`);
      return { ok: true, status: 200 };
    });
    expect(calls).toEqual([
      'PATCH /api/teams/briefs/b1/read null',
      'POST /api/teams/briefs/b1/reply {"text":"OK, fait"}',
      'POST /api/teams/photos {"assignmentId":"a","image":"data:image/jpeg;base64,AAA"}',
      'POST /api/teams/photos {"assignmentId":"a","image":"data:image/jpeg;base64,BBB"}',
    ]);
  });

  it('keeps nothing when the phone refuses to store it (full storage), so the page can say so', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => {} };
    enqueue(full, { id: 'p9', kind: 'photo', assignmentId: 'a', at: '2026-11-03T09:04:00.000Z', image: 'data:image/jpeg;base64,AAA' });
    expect(readQueue(full)).toEqual([]);
  });

  it('drops and reports an action the server refuses, so the queue never gets stuck', async () => {
    const s = memory();
    enqueue(s, checkIn);
    const r = await flushQueue(s, async () => ({ ok: false, status: 400 }));
    expect(r.refused.map((a) => a.id)).toEqual(['1']);
    expect(readQueue(s)).toEqual([]);
  });
});
