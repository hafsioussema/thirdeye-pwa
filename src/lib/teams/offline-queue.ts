// What the promoter does on their mission without a network (check-in, check-out, "I can't come"): kept on the phone
// with the time it happened, sent when the network is back. Pure (the storage is passed in) so it is tested without a
// browser. Sending twice is harmless: the server keeps one check-in, one check-out and one absence per day (409).
import type { AbsenceReason } from './attendance';

export type QueuedAction =
  | { id: string; kind: 'check-in'; assignmentId: string; at: string; position?: { lat: number; lng: number; accuracy: number } }
  | { id: string; kind: 'check-out'; assignmentId: string; at: string }
  | { id: string; kind: 'absence'; assignmentId: string; at: string; day: string; reason: AbsenceReason; note?: string };

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const MISSIONS_QUEUE_KEY = 'missions.offline.queue';
const KINDS = new Set(['check-in', 'check-out', 'absence']);

export function readQueue(storage: Storage | null): QueuedAction[] {
  try {
    const v = JSON.parse(storage?.getItem(MISSIONS_QUEUE_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((a) => a && typeof a.id === 'string' && KINDS.has(a.kind) && typeof a.assignmentId === 'string' && typeof a.at === 'string') : [];
  } catch {
    return [];
  }
}

export function writeQueue(storage: Storage | null, queue: QueuedAction[]) {
  try {
    if (queue.length) storage?.setItem(MISSIONS_QUEUE_KEY, JSON.stringify(queue));
    else storage?.removeItem(MISSIONS_QUEUE_KEY);
  } catch {
    // Full or blocked storage: the action is lost, the page says it could not be kept.
  }
}

/** Adds an action, once: a second check-in (or check-out) of the same mission waiting already is not added again. */
export function enqueue(storage: Storage | null, action: QueuedAction): QueuedAction[] {
  const queue = readQueue(storage);
  const same = (a: QueuedAction) => a.kind === action.kind && a.assignmentId === action.assignmentId && (a.kind !== 'absence' || (action.kind === 'absence' && a.day === action.day));
  const next = queue.some(same) ? queue : [...queue, action];
  writeQueue(storage, next);
  return next;
}

export const PATHS: Record<QueuedAction['kind'], string> = { 'check-in': '/api/teams/check-ins', 'check-out': '/api/teams/check-outs', absence: '/api/teams/absences' };

/** The request body of an action: the phone's time goes with check-ins and check-outs. */
export function bodyOf(a: QueuedAction): Record<string, unknown> {
  if (a.kind === 'absence') return { assignmentId: a.assignmentId, day: a.day, reason: a.reason, ...(a.note && { note: a.note }) };
  return { assignmentId: a.assignmentId, at: a.at, ...(a.kind === 'check-in' && a.position && { position: a.position }) };
}

export type SendResult = { ok: boolean; status: number; network?: boolean };

/**
 * Sends the waiting actions in order. Done (or already there, 409): removed. No network: stop, try again later.
 * Refused for another reason (too old, mission cancelled): removed and reported, so the queue never gets stuck.
 */
export async function flushQueue(storage: Storage | null, send: (path: string, body: Record<string, unknown>) => Promise<SendResult>) {
  let queue = readQueue(storage);
  const sent: QueuedAction[] = [];
  const refused: QueuedAction[] = [];
  for (const a of [...queue]) {
    const r = await send(PATHS[a.kind], bodyOf(a));
    if (r.network || r.status === 0 || r.status === 401 || r.status === 429 || r.status >= 500) break;
    queue = queue.filter((x) => x.id !== a.id);
    writeQueue(storage, queue);
    (r.ok || r.status === 409 ? sent : refused).push(a);
  }
  return { sent, refused, left: queue };
}
