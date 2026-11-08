import { describe, expect, it } from "vitest";
import { type CampaignsSnapshot, clearCampaignsOffline, enqueueExpense, loadQueue, parseQueue, parseSnapshot, removeQueued, type QueuedExpense, withQueue } from "./offline-store";

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data };
};

const queued = (over: Partial<QueuedExpense> = {}): QueuedExpense => ({
  batchId: "b1", campaignId: "c1", category: "materiel", label: "Kakémonos", amount: 120.5, spentOn: "2026-10-25", at: "2026-10-25T10:00:00Z", ...over,
});

const snapshot: CampaignsSnapshot = {
  at: "2026-10-25T09:00:00Z",
  user: { name: "Marque" },
  campaigns: [{ id: "c1", name: "Rentrée", client: "Client", type: "degustation", status: "active", startsAt: "2026-10-01", endsAt: "2026-10-31", budget: 1000, spent: 300, expenses: [{ id: "e1", label: "Stand", category: "espaces", amount: 300, spentOn: "2026-10-02" }] }],
};

describe("campaigns offline queue", () => {
  it("queues each expense once and removes it when sent", () => {
    const s = memory();
    enqueueExpense(s, queued());
    enqueueExpense(s, queued()); // same batchId: not twice
    enqueueExpense(s, queued({ batchId: "b2" }));
    expect(loadQueue(s).map((q) => q.batchId)).toEqual(["b1", "b2"]);
    expect(removeQueued(s, "b1").map((q) => q.batchId)).toEqual(["b2"]);
  });

  it("ignores what isn't a valid copy or queue (old version, tampered storage)", () => {
    expect(parseSnapshot("not json")).toBeNull();
    expect(parseSnapshot(JSON.stringify({ at: 1 }))).toBeNull();
    expect(parseQueue(JSON.stringify([{ batchId: "x" }, queued({ category: "inconnue" as never }), queued()]))).toHaveLength(1);
  });

  it("clears everything at logout", () => {
    const s = memory();
    enqueueExpense(s, queued());
    s.setItem("campaigns.offline.snapshot", JSON.stringify(snapshot));
    clearCampaignsOffline(s);
    expect(s.data.size).toBe(0);
  });
});

describe("withQueue", () => {
  it("shows the waiting expenses first, marked pending, and counts them in the spend", () => {
    const c = withQueue(snapshot, [queued(), queued({ batchId: "b2", amount: 0.3 }), queued({ batchId: "b3", campaignId: "other" })]).campaigns[0];
    expect(c.spent).toBe(420.8);
    expect(c.expenses.map((e) => [e.id, e.pending ?? false])).toEqual([["b2", true], ["b1", true], ["e1", false]]);
  });

  it("keeps a waiting expense's receipt photo through the queue and marks it", () => {
    const s = memory();
    const receipt = { name: "ticket.jpg", type: "image/jpeg", size: 180_000 };
    enqueueExpense(s, queued({ receipt }));
    enqueueExpense(s, queued({ batchId: "b2" }));
    expect(loadQueue(s).map((q) => q.receipt ?? null)).toEqual([receipt, null]);
    const c = withQueue(snapshot, loadQueue(s)).campaigns[0];
    expect(c.expenses.map((e) => [e.id, e.receipt ?? false])).toEqual([["b2", false], ["b1", true], ["e1", false]]);
  });
});
