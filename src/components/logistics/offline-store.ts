import type { Asset, AssetCondition, AssetStatus, Place } from "@/lib/logistics/schemas";

/**
 * What the phone keeps for working without a network: changes waiting to be sent, and the last list of pieces and
 * places. Each change keeps the `batchId` it was given when made, so sending it twice (a flaky connection) changes
 * nothing twice: the server answers `alreadyApplied` or returns the piece as it is.
 */
export type QueuedMove = {
  kind?: "move"; // absent on sessions saved before conditions could wait too
  batchId: string;
  codes: string[];
  to: { status: AssetStatus; placeId?: string };
  note?: string;
  gps?: { lat: number; lng: number; accuracy?: number };
  /** How the destination reads in the toast once sent. */
  label: string;
  at: string;
};
export type QueuedCondition = {
  kind: "condition";
  batchId: string;
  code: string;
  condition: AssetCondition;
  note?: string;
  gps?: { lat: number; lng: number; accuracy?: number };
  at: string;
};
export type QueuedAction = QueuedMove | QueuedCondition;

/** The last list seen online. Private data: removed at logout (see app-shell). */
export type Snapshot = { at: string; assets: Asset[]; places: Place[] };

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;
export const QUEUE_KEY = "logistics.scan.queue";
export const SNAPSHOT_KEY = "logistics.offline.snapshot";

const parse = (raw: string | null | undefined): unknown => {
  try {
    return JSON.parse(raw ?? "null");
  } catch {
    return null;
  }
};

export function parseQueue(raw: string | null | undefined): QueuedAction[] {
  const v = parse(raw);
  return Array.isArray(v)
    ? v.filter((m): m is QueuedAction => typeof m?.batchId === "string" && (m.kind === "condition" ? typeof m.code === "string" : Array.isArray(m.codes)))
    : [];
}

export function parseSnapshot(raw: string | null | undefined): Snapshot | null {
  const v = parse(raw) as Snapshot | null;
  return v && Array.isArray(v.assets) && Array.isArray(v.places) && typeof v.at === "string" ? v : null;
}

export const loadQueue = (storage: Storage | undefined) => parseQueue(storage?.getItem(QUEUE_KEY));
export const loadSnapshot = (storage: Storage | undefined) => parseSnapshot(storage?.getItem(SNAPSHOT_KEY));

function write(storage: Storage | undefined, key: string, value: unknown) {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: nothing kept on the phone */
  }
}

/** Adds a change (once: the same batchId is never queued twice). */
export function enqueue(storage: Storage | undefined, action: QueuedAction): QueuedAction[] {
  const queue = loadQueue(storage).filter((m) => m.batchId !== action.batchId);
  queue.push(action);
  write(storage, QUEUE_KEY, queue);
  return queue;
}

export function removeBatch(storage: Storage | undefined, batchId: string): QueuedAction[] {
  const queue = loadQueue(storage).filter((m) => m.batchId !== batchId);
  write(storage, QUEUE_KEY, queue);
  return queue;
}

export const saveSnapshot = (storage: Storage | undefined, s: Snapshot) => write(storage, SNAPSHOT_KEY, s);

export function clearSnapshot(storage: Storage | undefined) {
  try {
    storage?.removeItem(SNAPSHOT_KEY);
  } catch {
    /* blocked storage holds nothing */
  }
}
