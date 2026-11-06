// What the promoter does on their mission without a network (check-in, check-out, "I can't come", the day report): kept on the phone
// with the time it happened, sent when the network is back. Pure (the storage is passed in) so it is tested without a
// browser. Sending twice is harmless: the server keeps one check-in, one check-out and one absence per day (409).
import type { AbsenceReason } from './attendance';

export type QueuedAction =
  | { id: string; kind: 'check-in'; assignmentId: string; at: string; position?: { lat: number; lng: number; accuracy: number } }
  | { id: string; kind: 'check-out'; assignmentId: string; at: string }
  | { id: string; kind: 'absence'; assignmentId: string; at: string; day: string; reason: AbsenceReason; note?: string }
  | { id: string; kind: 'day-report'; assignmentId: string; at: string; day: string; contacts: number; samples: number; sales: number; stock: 'ok' | 'low' | 'out'; note?: string }
  | { id: string; kind: 'brief-read'; assignmentId: string; at: string; briefId: string }
  | { id: string; kind: 'brief-reply'; assignmentId: string; at: string; briefId: string; text: string }
  | { id: string; kind: 'photo'; assignmentId: string; at: string; image: string };

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const MISSIONS_QUEUE_KEY = 'missions.offline.queue';
const KINDS = new Set(['check-in', 'check-out', 'absence', 'day-report', 'brief-read', 'brief-reply', 'photo']);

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

/** What makes two waiting actions the same: the day (absence, report), the brief (read, reply); every photo is its own. */
const dayOf = (a: QueuedAction) =>
  a.kind === 'absence' || a.kind === 'day-report' ? a.day : a.kind === 'brief-read' || a.kind === 'brief-reply' ? a.briefId : a.kind === 'photo' ? a.id : null;
/** Kinds where the latest version replaces the one waiting (a correction offline). */
const LATEST_WINS = new Set(['day-report', 'brief-reply']);

/**
 * Adds an action, once: a second check-in (or check-out, or absence that day) of the same mission waiting already is
 * not added again. A day report is the exception: the latest version replaces the one waiting (a correction offline).
 */
export const sameAction = (a: QueuedAction, b: QueuedAction) => a.kind === b.kind && a.assignmentId === b.assignmentId && dayOf(a) === dayOf(b);

export function enqueue(storage: Storage | null, action: QueuedAction): QueuedAction[] {
  const queue = readQueue(storage);
  const same = (a: QueuedAction) => sameAction(a, action);
  const next = LATEST_WINS.has(action.kind) ? [...queue.filter((a) => !same(a)), action] : queue.some(same) ? queue : [...queue, action];
  writeQueue(storage, next);
  return next;
}

/** Where each action goes. */
export function pathOf(a: QueuedAction): string {
  switch (a.kind) {
    case 'check-in': return '/api/teams/check-ins';
    case 'check-out': return '/api/teams/check-outs';
    case 'absence': return '/api/teams/absences';
    case 'day-report': return '/api/teams/day-reports';
    case 'brief-read': return `/api/teams/briefs/${a.briefId}/read`;
    case 'brief-reply': return `/api/teams/briefs/${a.briefId}/reply`;
    case 'photo': return '/api/teams/photos';
  }
}
/** A day report is written with PUT (it replaces that day's report), reading a brief with PATCH; the others are POST. */
export const METHODS: Record<QueuedAction['kind'], 'POST' | 'PUT' | 'PATCH'> = { 'check-in': 'POST', 'check-out': 'POST', absence: 'POST', 'day-report': 'PUT', 'brief-read': 'PATCH', 'brief-reply': 'POST', photo: 'POST' };

/** The request body of an action: the phone's time goes with check-ins and check-outs. */
export function bodyOf(a: QueuedAction): Record<string, unknown> {
  if (a.kind === 'absence') return { assignmentId: a.assignmentId, day: a.day, reason: a.reason, ...(a.note && { note: a.note }) };
  if (a.kind === 'brief-read') return {};
  if (a.kind === 'brief-reply') return { text: a.text };
  if (a.kind === 'photo') return { assignmentId: a.assignmentId, image: a.image };
  if (a.kind === 'day-report') return { assignmentId: a.assignmentId, day: a.day, contacts: a.contacts, samples: a.samples, sales: a.sales, stock: a.stock, ...(a.note && { note: a.note }) };
  return { assignmentId: a.assignmentId, at: a.at, ...(a.kind === 'check-in' && a.position && { position: a.position }) };
}

export type SendResult = { ok: boolean; status: number; network?: boolean };

/**
 * Sends the waiting actions in order. Done (or already there, 409): removed. No network: stop, try again later.
 * Refused for another reason (too old, mission cancelled): removed and reported, so the queue never gets stuck.
 */
export async function flushQueue(storage: Storage | null, send: (path: string, body: Record<string, unknown> | undefined, method: 'POST' | 'PUT' | 'PATCH') => Promise<SendResult>) {
  let queue = readQueue(storage);
  const sent: QueuedAction[] = [];
  const refused: QueuedAction[] = [];
  for (const a of [...queue]) {
    const r = await send(pathOf(a), a.kind === 'brief-read' ? undefined : bodyOf(a), METHODS[a.kind]);
    if (r.network || r.status === 0 || r.status === 401 || r.status === 429 || r.status >= 500) break;
    queue = queue.filter((x) => x.id !== a.id);
    writeQueue(storage, queue);
    (r.ok || r.status === 409 ? sent : refused).push(a);
  }
  return { sent, refused, left: queue };
}
