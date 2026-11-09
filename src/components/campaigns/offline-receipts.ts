"use client";

// The receipt photos of expenses typed offline. localStorage only takes text (and ~5 MB in all), so the files wait in
// IndexedDB, one per queued expense, under its batchId. Sent right after their expense when the connection comes back,
// then removed. Removed too at logout, and any file whose expense is no longer queued is cleared on the next sync.

const DB = "campaigns-offline";
const STORE = "receipts";

export type StoredReceipt = { file: Blob; name: string; type: string };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("no IndexedDB"));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** One transaction on the store; resolves with the request's result once the transaction is done. */
async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Keeps the photo of a queued expense. Throws when the phone refuses (storage full or blocked). */
export const keepReceipt = (batchId: string, r: StoredReceipt) => run("readwrite", (s) => s.put(r, batchId)).then(() => undefined);

/** The photo kept for a queued expense, or null. */
export const readReceipt = (batchId: string) => run<StoredReceipt | undefined>("readonly", (s) => s.get(batchId)).then((r) => r ?? null).catch(() => null);

export const dropReceipt = (batchId: string) => run("readwrite", (s) => s.delete(batchId)).then(() => undefined).catch(() => undefined);

/** Removes the photos whose expense is no longer waiting (sent, refused, or a queue cleared elsewhere). */
export async function dropOrphanReceipts(waiting: string[]) {
  const keys = await run<IDBValidKey[]>("readonly", (s) => s.getAllKeys()).catch(() => []);
  await Promise.all(keys.map(String).filter((k) => !waiting.includes(k)).map(dropReceipt));
}

/** Logout: no photo of the brand's expenses stays on the phone. Best effort, never throws. */
export async function clearReceipts() {
  await run("readwrite", (s) => s.clear()).catch(() => undefined);
}
