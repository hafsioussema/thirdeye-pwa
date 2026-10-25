/**
 * Client-side offline cache for PWA using IndexedDB with fallback to localStorage.
 * Enables offline viewing of loaded job offers, profiles, and candidate lists.
 */

const DB_NAME = "thirdeye_offline_db";
const STORE_NAME = "offline_kv";
const DB_VERSION = 1;

interface CacheEntry<T> {
  key: string;
  data: T;
  timestamp: number;
  ttl?: number;
}

function openDB(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !window.indexedDB) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Security or quota restrictions
  }
  return null;
}

export const offlineCache = {
  /**
   * Enregistre une valeur dans le cache local hors-ligne (IndexedDB ou fallback localStorage).
   */
  async set<T>(key: string, data: T, ttlMs?: number): Promise<void> {
    if (typeof window === "undefined") return;

    const entry: CacheEntry<T> = {
      key,
      data,
      timestamp: Date.now(),
      ttl: ttlMs,
    };

    try {
      const db = await openDB();
      if (db) {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, "readwrite");
          const store = tx.objectStore(STORE_NAME);
          const req = store.put(entry);
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        });
        return;
      }
    } catch {
      // Fallback vers localStorage si IndexedDB échoue
    }

    try {
      const storage = getStorage();
      if (storage) {
        storage.setItem(`thirdeye_offline_${key}`, JSON.stringify(entry));
      }
    } catch {
      // Ignore quota exceeded errors
    }
  },

  /**
   * Récupère une valeur du cache local hors-ligne.
   */
  async get<T>(key: string): Promise<T | null> {
    if (typeof window === "undefined") return null;

    try {
      const db = await openDB();
      if (db) {
        const result = await new Promise<CacheEntry<T> | null>((resolve) => {
          const tx = db.transaction(STORE_NAME, "readonly");
          const store = tx.objectStore(STORE_NAME);
          const req = store.get(key);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        });

        if (result) {
          if (result.ttl && Date.now() - result.timestamp > result.ttl) {
            return null;
          }
          return result.data;
        }
      }
    } catch {
      // Fallback
    }

    try {
      const storage = getStorage();
      if (!storage) return null;
      const raw = storage.getItem(`thirdeye_offline_${key}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CacheEntry<T>;
      if (parsed.ttl && Date.now() - parsed.timestamp > parsed.ttl) {
        storage.removeItem(`thirdeye_offline_${key}`);
        return null;
      }
      return parsed.data;
    } catch {
      return null;
    }
  },

  /**
   * Supprime une entrée du cache local.
   */
  async remove(key: string): Promise<void> {
    if (typeof window === "undefined") return;

    try {
      const db = await openDB();
      if (db) {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(key);
      }
    } catch {
      // Ignore
    }

    try {
      const storage = getStorage();
      if (storage) {
        storage.removeItem(`thirdeye_offline_${key}`);
      }
    } catch {
      // Ignore
    }
  },
};

/**
 * Asks the service worker to download the agent pages readable offline (it does so at most every 30 seconds), so they
 * are ready even when the agent only moved between them through the menu. No-op without a worker (dev, old browser).
 */
export function saveOfflinePages(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !navigator.onLine) return;
  // `ready` waits for the worker on the very first visit (it never resolves in dev, where no worker is registered).
  void navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ type: "save-offline-pages" })).catch(() => {});
}

/**
 * Logout on this device: forgets everything kept for offline use (the agent pages the service worker saved, and this
 * IndexedDB / localStorage cache), so the next person on a shared phone sees none of it.
 */
export async function clearOfflineData(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "clear-user-data" });
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("thirdeye-pages-")).map((k) => caches.delete(k)));
    }
  } catch {
    // Cache Storage unavailable (private mode...): nothing was saved there.
  }
  try {
    // Empty the store rather than deleting the database: the app keeps a connection open, which blocks a deletion.
    const db = await openDB();
    if (db) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch {
    // Ignore
  }
  try {
    const storage = getStorage();
    if (storage) {
      for (const key of Object.keys(storage)) if (key.startsWith("thirdeye_offline_")) storage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}
