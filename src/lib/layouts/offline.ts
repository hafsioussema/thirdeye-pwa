import { z } from 'zod';
import { blueprintSchema, layoutSchema } from './schema';
import { publicLayout } from './geometry';

const importedPlanSchema = z.strictObject({ id: z.string().min(1).max(80), blueprint: blueprintSchema });
export type ImportedPlan = z.infer<typeof importedPlanSchema>;

export const ACCOUNT_KEY = 'thirdeye-plans-account';
const spaceSchema = z.strictObject({ id: z.string(), name: z.string(), surfaceArea: z.number(), agentCapacity: z.number(), allowedActivities: z.array(z.string()), equipmentProvided: z.array(z.string()), status: z.string() });
export const snapshotSchema = z.strictObject({
  key: z.string(), accountId: z.string().min(1), storeId: z.string().min(1), name: z.string(),
  kind: z.enum(['published', 'draft']), at: z.string().datetime(), layout: layoutSchema,
  spaces: z.array(spaceSchema), zones: z.array(z.strictObject({ id: z.string(), name: z.string() })),
  revision: z.number().int().nonnegative(), saved: z.string(),
  imports: z.array(importedPlanSchema).optional(),
});
export type PlanSnapshot = z.infer<typeof snapshotSchema>;
export const snapshotKey = (accountId: string, storeId: string, kind: PlanSnapshot['kind']) => `${accountId}:${kind}:${storeId}`;

export function sanitizeSnapshot(value: PlanSnapshot): PlanSnapshot {
  const parsed = snapshotSchema.parse(value);
  if (parsed.key !== snapshotKey(parsed.accountId, parsed.storeId, parsed.kind)) throw new Error('Invalid snapshot key');
  if (parsed.kind === 'draft') return parsed;
  const layout = publicLayout(parsed.layout);
  const ids = new Set(layout.objects.flatMap(o => o.linkedSpaceId ? [o.linkedSpaceId] : []));
  const { imports: _imports, ...publicSnapshot } = parsed;
  void _imports;
  return { ...publicSnapshot, layout, spaces: parsed.spaces.filter(s => ids.has(s.id)), zones: [], saved: '', revision: 0 };
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('thirdeye-plans', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('plans', { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transaction<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('plans', mode);
    const request = work(tx.objectStore('plans'));
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onabort = tx.onerror = () => { db.close(); reject(tx.error ?? new Error('Storage unavailable')); };
  });
}
export async function saveSnapshot(snapshot: PlanSnapshot) {
  if (localStorage.getItem(ACCOUNT_KEY) !== snapshot.accountId) throw new Error('Account changed');
  await transaction('readwrite', store => store.put(sanitizeSnapshot({ ...snapshot,
    spaces: snapshot.spaces.map(({ id, name, surfaceArea, agentCapacity, allowedActivities, equipmentProvided, status }) => ({ id, name, surfaceArea, agentCapacity, allowedActivities, equipmentProvided, status })),
    zones: snapshot.zones.map(({ id, name }) => ({ id, name })),
  })));
}
export async function listSnapshots(accountId: string): Promise<PlanSnapshot[]> {
  if (localStorage.getItem(ACCOUNT_KEY) !== accountId) return [];
  const rows = await transaction('readonly', store => store.getAll());
  return rows.flatMap(row => {
    try { const parsed = sanitizeSnapshot(row); return parsed.accountId === accountId ? [parsed] : []; } catch { return []; }
  });
}
export async function removeSnapshot(key: string) { await transaction('readwrite', store => store.delete(key)); }
export async function clearPlanStorage() {
  // Remove access first; an in-flight autosave cannot recreate a readable copy after logout.
  localStorage.removeItem(ACCOUNT_KEY);
  for (const key of Object.keys(localStorage)) if (key.startsWith('thirdeye-layout:')) localStorage.removeItem(key);
  await transaction('readwrite', store => store.clear());
}
export async function activatePlanAccount(accountId: string) {
  if (localStorage.getItem(ACCOUNT_KEY) !== accountId) await clearPlanStorage();
  localStorage.setItem(ACCOUNT_KEY, accountId);
}
