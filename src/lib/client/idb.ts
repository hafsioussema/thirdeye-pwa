// A tiny key-value store in IndexedDB, for what is too big for localStorage (a reception with its photos, made offline).
// Browser only. Every call fails soft: no IndexedDB (private mode) simply means nothing is kept.

const DB = "thirdeye";
const STORE = "kv";

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  try {
    const d = await db();
    return await new Promise<T>((resolve, reject) => {
      const tx = d.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => { d.close(); resolve(req.result as T); };
      tx.onabort = tx.onerror = () => { d.close(); reject(tx.error); };
    });
  } catch {
    return undefined;
  }
}

export const idbGet = <T>(key: string) => run<T>("readonly", (s) => s.get(key));
export const idbSet = (key: string, value: unknown) => run("readwrite", (s) => s.put(value, key));
export const idbDel = (key: string) => run("readwrite", (s) => s.delete(key));

/** Atomic read/modify/write. Resolves only after COMMIT and rejects on quota/permission errors. */
export async function idbUpdate<T>(key: string, change: (stored: T | undefined) => T): Promise<T> {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const tx = d.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const read = store.get(key);
    let next: T;
    read.onsuccess = () => {
      try { next = change(read.result as T | undefined); store.put(next, key); }
      catch (error) { tx.abort(); reject(error); }
    };
    tx.oncomplete = () => { d.close(); resolve(next); };
    tx.onabort = tx.onerror = () => { d.close(); reject(tx.error ?? new Error("Storage transaction aborted")); };
  });
}

/** Scan/delete a namespace in one transaction: no separate index can drift from the saved records. */
export async function idbPrefix<T>(prefix: string, remove = false): Promise<T[]> {
  const d = await db();
  return new Promise<T[]>((resolve, reject) => {
    const tx = d.transaction(STORE, remove ? "readwrite" : "readonly");
    const cursor = tx.objectStore(STORE).openCursor();
    const values: T[] = [];
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return;
      if (typeof row.key === "string" && row.key.startsWith(prefix)) {
        if (remove) row.delete();
        else values.push(row.value as T);
      }
      row.continue();
    };
    tx.oncomplete = () => { d.close(); resolve(values); };
    tx.onabort = tx.onerror = () => { d.close(); reject(tx.error); };
  });
}
