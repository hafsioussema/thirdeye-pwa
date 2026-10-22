import type { AssetStatus } from "@/lib/logistics/schemas";

/**
 * Scan sessions saved on the phone while offline, sent when the network is back. Each keeps the `batchId` it was given
 * when scanned, so sending it twice (a flaky connection) moves nothing twice: the server answers `alreadyApplied`.
 */
export type QueuedMove = {
  batchId: string;
  codes: string[];
  to: { status: AssetStatus; placeId?: string };
  gps?: { lat: number; lng: number; accuracy?: number };
  /** How the destination reads in the toast once sent. */
  label: string;
  at: string;
};

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;
const KEY = "logistics.scan.queue";

export function loadQueue(storage: Storage | undefined): QueuedMove[] {
  try {
    const parsed: unknown = JSON.parse(storage?.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((m): m is QueuedMove => typeof m?.batchId === "string" && Array.isArray(m?.codes)) : [];
  } catch {
    return [];
  }
}

function save(storage: Storage | undefined, queue: QueuedMove[]) {
  try {
    storage?.setItem(KEY, JSON.stringify(queue));
  } catch {
    /* storage full or blocked: the session stays only in memory until sent */
  }
}

/** Adds a session (once: the same batchId is never queued twice). */
export function enqueue(storage: Storage | undefined, move: QueuedMove): QueuedMove[] {
  const queue = loadQueue(storage).filter((m) => m.batchId !== move.batchId);
  queue.push(move);
  save(storage, queue);
  return queue;
}

export function removeBatch(storage: Storage | undefined, batchId: string): QueuedMove[] {
  const queue = loadQueue(storage).filter((m) => m.batchId !== batchId);
  save(storage, queue);
  return queue;
}
