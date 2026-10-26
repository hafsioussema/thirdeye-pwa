import { idbDel, idbGet, idbSet } from "@/lib/client/idb";
import { adopt, type CaptureState } from "@/lib/engagement/capture-store";

// Browser only. IndexedDB through the app's own key-value helper (lib/client/idb.ts), one record per session plus an index so
// everything can be wiped at once. Every call fails soft: without IndexedDB (private mode) nothing is kept.
const KEY = (sessionId: string) => `engagement.capture.${sessionId}`;
const INDEX = "engagement.capture.index";

export async function loadCapture(accountId: string, sessionId: string): Promise<CaptureState> {
  const stored = await idbGet<CaptureState>(KEY(sessionId));
  const state = adopt(stored, accountId, sessionId);
  // Data of another account must not stay behind: drop it as soon as it is seen.
  if (stored && state.entries.length === 0 && stored.entries?.length && stored.accountId !== accountId) await idbDel(KEY(sessionId));
  return state;
}

/**
 * For the offline page only: there is no signed-in user to compare with (the server cannot be reached), so it opens what
 * this device kept. The entries hold no personal data, and uploading them still needs the right account's cookie.
 */
export async function loadCaptureAny(sessionId: string): Promise<CaptureState | null> {
  const stored = await idbGet<CaptureState>(KEY(sessionId));
  return stored && stored.sessionId === sessionId && Array.isArray(stored.entries) ? stored : null;
}

/** The sessions this device holds a capture for (the offline page lists them). */
export async function listCaptures(): Promise<{ sessionId: string; name: string; pending: number; rejected: number }[]> {
  const index = (await idbGet<string[]>(INDEX)) ?? [];
  const rows = await Promise.all(index.map((id) => loadCaptureAny(id)));
  return rows.flatMap((s) => (s?.definition ? [{ sessionId: s.sessionId, name: s.definition.session.name, pending: s.entries.filter((e) => e.status === "pending").length, rejected: s.entries.filter((e) => e.status === "rejected").length }] : []));
}

export async function saveCapture(state: CaptureState): Promise<void> {
  await idbSet(KEY(state.sessionId), state);
  const index = (await idbGet<string[]>(INDEX)) ?? [];
  if (!index.includes(state.sessionId)) await idbSet(INDEX, [...index, state.sessionId]);
}

export async function clearCaptureSession(sessionId: string): Promise<void> {
  await idbDel(KEY(sessionId));
  const index = (await idbGet<string[]>(INDEX)) ?? [];
  await idbSet(INDEX, index.filter((s) => s !== sessionId));
}

/**
 * Wipes every assisted-capture record on this device. Meant for logout. The app shell's logout does not call it yet (that
 * file belongs to another module): the capture screen calls it when the signed-in account changes, and offers a button.
 */
export async function clearEngagementCaptureData(): Promise<void> {
  const index = (await idbGet<string[]>(INDEX)) ?? [];
  for (const id of index) await idbDel(KEY(id));
  await idbDel(INDEX);
}
