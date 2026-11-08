import { EXPENSE_CATEGORIES, type CampaignStatus, type CampaignType, type ExpenseCategory, sumTnd } from "@/lib/campaigns/types";

/**
 * What the phone keeps for the campaigns without a network (same idea as the logistics offline copy): the last copy of
 * the brand's campaigns with their recent expenses, and the expenses typed offline, waiting to be sent. Each waiting
 * expense keeps the batchId it was given when typed, so sending it twice (a flaky connection) adds it once.
 * Removed at logout (clearCampaignsOffline).
 */
export type OfflineExpense = { id: string; label: string; category: ExpenseCategory; amount: number; spentOn: string; pending?: true; receipt?: true };
export type OfflineCampaign = {
  id: string;
  name: string;
  client: string;
  type: CampaignType;
  /** The brand's own mission name; absent in snapshots saved before it existed. */
  missionLabel?: string | null;
  status: CampaignStatus;
  startsAt: string;
  endsAt: string;
  budget: number;
  spent: number;
  /** Alert threshold in % (CampaignView.warnAt); absent in snapshots saved before it existed (80 then). */
  warnAt?: number;
  expenses: OfflineExpense[];
};
export type CampaignsSnapshot = { at: string; user: { name: string }; campaigns: OfflineCampaign[] };
/** `receipt`: a photo or PDF waits with it in IndexedDB (offline-receipts.ts), under its batchId; sent after it. */
export type QueuedExpense = { batchId: string; campaignId: string; category: ExpenseCategory; label: string; amount: number; spentOn: string; reference?: string; receipt?: { name: string; type: string; size: number }; at: string };

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;
export const CAMPAIGNS_SNAPSHOT_KEY = "campaigns.offline.snapshot";
export const CAMPAIGNS_QUEUE_KEY = "campaigns.offline.queue";

const parse = (raw: string | null | undefined): unknown => {
  try {
    return JSON.parse(raw ?? "null");
  } catch {
    return null;
  }
};

export function parseSnapshot(raw: string | null | undefined): CampaignsSnapshot | null {
  const v = parse(raw) as Partial<CampaignsSnapshot> | null;
  if (!v || typeof v.at !== "string" || !Array.isArray(v.campaigns)) return null;
  return { at: v.at, user: { name: v.user?.name ?? "" }, campaigns: v.campaigns.filter((c) => typeof c?.id === "string" && Array.isArray(c.expenses)) };
}

export function parseQueue(raw: string | null | undefined): QueuedExpense[] {
  const v = parse(raw);
  const ok = (e: Partial<QueuedExpense>) =>
    typeof e?.batchId === "string" && typeof e.campaignId === "string" && typeof e.amount === "number" && EXPENSE_CATEGORIES.includes(e.category as ExpenseCategory);
  return Array.isArray(v) ? v.filter((e): e is QueuedExpense => ok(e)) : [];
}

function write(storage: Storage | undefined, key: string, value: unknown) {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: nothing kept on the phone */
  }
}

export const loadQueue = (storage: Storage | undefined) => parseQueue(storage?.getItem(CAMPAIGNS_QUEUE_KEY));
export const saveSnapshot = (storage: Storage | undefined, snapshot: CampaignsSnapshot) => write(storage, CAMPAIGNS_SNAPSHOT_KEY, snapshot);

/** Adds an expense typed offline (once: the same batchId is never queued twice). */
export function enqueueExpense(storage: Storage | undefined, e: QueuedExpense): QueuedExpense[] {
  const queue = loadQueue(storage).filter((q) => q.batchId !== e.batchId);
  queue.push(e);
  write(storage, CAMPAIGNS_QUEUE_KEY, queue);
  return queue;
}

export function removeQueued(storage: Storage | undefined, batchId: string): QueuedExpense[] {
  const queue = loadQueue(storage).filter((q) => q.batchId !== batchId);
  write(storage, CAMPAIGNS_QUEUE_KEY, queue);
  return queue;
}

/** Logout: nothing of the brand's campaigns stays on the phone. */
export function clearCampaignsOffline(storage: Storage | undefined) {
  try {
    storage?.removeItem(CAMPAIGNS_SNAPSHOT_KEY);
    storage?.removeItem(CAMPAIGNS_QUEUE_KEY);
  } catch {
    /* blocked storage: nothing was kept */
  }
}

/** The copy with the waiting expenses added (marked pending) and counted in each campaign's spend. */
export function withQueue(snapshot: CampaignsSnapshot, queue: QueuedExpense[]): CampaignsSnapshot {
  return {
    ...snapshot,
    campaigns: snapshot.campaigns.map((c) => {
      const mine = queue.filter((q) => q.campaignId === c.id);
      if (!mine.length) return c;
      const pending: OfflineExpense[] = mine.map((q) => ({ id: q.batchId, label: q.label, category: q.category, amount: q.amount, spentOn: q.spentOn, pending: true, ...(q.receipt && { receipt: true as const }) }));
      return { ...c, spent: sumTnd([c.spent, ...mine.map((q) => q.amount)]), expenses: [...pending.reverse(), ...c.expenses] };
    }),
  };
}
