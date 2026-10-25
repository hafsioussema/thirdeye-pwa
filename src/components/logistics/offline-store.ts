import type { Asset, AssetCategory, AssetCondition, AssetEventView, AssetStatus, Place, Snapshot } from "@/lib/logistics/schemas";

/**
 * What the phone keeps for working without a network: changes waiting to be sent, and the last copy of everything the
 * logistics pages show (GET /api/logistics/snapshot). Each change keeps the `batchId` it was given when made, so sending
 * it twice (a flaky connection) changes nothing twice.
 */
type Gps = { lat: number; lng: number; accuracy?: number };
export type QueuedMove = {
  kind?: "move"; // absent on sessions saved before other changes could wait too
  batchId: string;
  codes: string[];
  to: { status: AssetStatus; placeId?: string };
  note?: string;
  gps?: Gps;
  at: string;
};
export type QueuedCondition = { kind: "condition"; batchId: string; code: string; condition: AssetCondition; note?: string; gps?: Gps; at: string };
export type AssetChanges = { name: string; category: AssetCategory; valueCents: number | null; note: string };
export type QueuedEdit = { kind: "edit"; batchId: string; code: string; changes: AssetChanges; at: string };
export type QueuedRetire = { kind: "retire"; batchId: string; code: string; note?: string; at: string };
export type QueuedAction = QueuedMove | QueuedCondition | QueuedEdit | QueuedRetire;

/** A history line made offline, shown until the server has it. */
export type EventView = AssetEventView & { pending?: true };
export type { Snapshot };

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

export const codesOf = (a: QueuedAction) => ("codes" in a ? a.codes : [a.code]);

export function parseQueue(raw: string | null | undefined): QueuedAction[] {
  const v = parse(raw);
  const ok = (m: Partial<QueuedAction> & Record<string, unknown>) =>
    typeof m?.batchId === "string" && (m.kind === undefined || m.kind === "move" ? Array.isArray(m.codes) : typeof m.code === "string");
  return Array.isArray(v) ? v.filter((m): m is QueuedAction => ok(m)) : [];
}

export function parseSnapshot(raw: string | null | undefined): Snapshot | null {
  const v = parse(raw) as Partial<Snapshot> | null;
  if (!v || !Array.isArray(v.assets) || !Array.isArray(v.places) || typeof v.at !== "string") return null;
  // A copy saved by an older version of the app (open on the phone across a deploy) has no history or name yet: still
  // shown, without them, until the next page seen online replaces it.
  return { at: v.at, assets: v.assets, places: v.places, history: v.history && typeof v.history === "object" ? v.history : {}, user: { name: v.user?.name ?? "" } };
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

/**
 * The copy as it will be once the waiting changes are sent: pieces moved, conditions and edits applied, retired pieces
 * retired, each with a pending history line on top. The pages show this, so a change made offline shows at once.
 */
export function withQueue(s: Snapshot, queue: QueuedAction[]): Omit<Snapshot, "history"> & { history: Record<string, EventView[]>; pending: Set<string> } {
  const assets = new Map<string, Asset>(s.assets.map((a) => [a.code, a]));
  const history: Record<string, EventView[]> = { ...s.history };
  const placeRef = (id?: string) => {
    const p = s.places.find((x) => x.id === id);
    return p ? { id: p.id, name: p.name, kind: p.kind } : null;
  };
  const line = (code: string, e: Omit<EventView, "id" | "by" | "pending" | "from" | "to" | "condition" | "note" | "gps"> & Partial<EventView>) => {
    history[code] = [{ id: `pending-${e.at}-${code}-${e.type}`, from: null, to: null, condition: null, note: "", gps: null, by: s.user.name, pending: true, ...e }, ...(history[code] ?? [])];
  };
  const pending = new Set<string>();

  for (const q of queue) {
    for (const code of codesOf(q)) {
      const a = assets.get(code);
      if (!a || (a.retiredAt && q.kind !== "edit")) continue;
      pending.add(code);
      const gps = "gps" in q && q.gps ? { lat: q.gps.lat, lng: q.gps.lng, accuracy: q.gps.accuracy ?? null } : null;
      if (q.kind === undefined || q.kind === "move") {
        const to = { status: q.to.status, place: placeRef(q.to.placeId) };
        line(code, { type: "moved", from: { status: a.status, place: a.place }, to, note: q.note ?? "", gps, at: q.at });
        assets.set(code, { ...a, status: to.status, place: to.place, updatedAt: q.at });
      } else if (q.kind === "condition") {
        line(code, { type: "condition", condition: q.condition, note: q.note ?? "", gps, at: q.at });
        assets.set(code, { ...a, condition: q.condition, updatedAt: q.at });
      } else if (q.kind === "edit") {
        assets.set(code, { ...a, ...q.changes, updatedAt: q.at });
      } else {
        line(code, { type: "retired", from: { status: a.status, place: a.place }, note: q.note ?? "", at: q.at });
        assets.set(code, { ...a, retiredAt: q.at, updatedAt: q.at });
      }
    }
  }
  const all = [...assets.values()];
  const count = (p: Place) => all.filter((a) => !a.retiredAt && a.place?.id === p.id).length;
  return { ...s, assets: all, places: s.places.map((p) => ({ ...p, assets: count(p) })), history, pending };
}

/** The list the server would return for these filters (listAssets in lib/logistics/assets.ts), from the copy. */
export function filterAssets(assets: Asset[], f: { retired?: "1"; status?: AssetStatus; category?: AssetCategory; placeId?: string; q?: string }) {
  const q = f.q?.toLowerCase();
  return assets
    .filter((a) => (f.retired ? a.retiredAt !== null : a.retiredAt === null))
    .filter((a) => (!f.status || a.status === f.status) && (!f.category || a.category === f.category) && (!f.placeId || a.place?.id === f.placeId))
    .filter((a) => !q || a.name.toLowerCase().includes(q) || a.code === q.toUpperCase())
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
