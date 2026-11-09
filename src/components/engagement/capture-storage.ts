import { idbGet, idbPrefix, idbUpdate } from "@/lib/client/idb";
import { adopt, type CaptureState } from "@/lib/engagement/capture-store";

const PREFIX = "engagement.capture.";
const KEY = (sessionId: string) => `${PREFIX}${sessionId}`;
let generation = 0;
export const captureGeneration = () => generation;
export const CAPTURE_CHANGED = "engagement:capture-changed";
const notify = () => window.dispatchEvent(new Event(CAPTURE_CHANGED));

export async function loadCapture(accountId: string, sessionId: string): Promise<CaptureState> {
  return adopt(await idbGet<CaptureState>(KEY(sessionId)), accountId, sessionId);
}

/** Offline viewing uses the last copy saved on this device. Sync separately verifies the signed-in account. */
export async function loadCaptureAny(sessionId: string): Promise<CaptureState | null> {
  const stored = await idbGet<CaptureState>(KEY(sessionId));
  return stored && stored.sessionId === sessionId && Array.isArray(stored.entries) ? stored : null;
}

export async function listCaptures() {
  const rows = await idbPrefix<Partial<CaptureState>>(PREFIX);
  return rows.flatMap((s) => s?.definition && s.sessionId && s.accountId && Array.isArray(s.entries) ? [{
    sessionId: s.sessionId, name: s.definition.session.name,
    pending: s.entries.filter((e) => e.status === "pending").length,
    rejected: s.entries.filter((e) => e.status === "rejected").length,
  }] : []);
}

/** Refresh the definition without overwriting entries added by another tab or an in-flight sync. */
export async function saveCapture(state: CaptureState, startedAt = generation): Promise<CaptureState> {
  const next = await idbUpdate<CaptureState>(KEY(state.sessionId), (stored) => {
    if (startedAt !== generation) throw new Error("Capture account changed");
    return { ...state, entries: adopt(stored, state.accountId, state.sessionId).entries };
  });
  notify();
  return next;
}

/** Every queue change reads the latest committed state; missing/foreign records are never recreated by a late reply. */
export async function updateCapture(accountId: string, sessionId: string, change: (state: CaptureState) => CaptureState): Promise<CaptureState> {
  const next = await idbUpdate<CaptureState>(KEY(sessionId), (stored) => {
    if (!stored || stored.accountId !== accountId) throw new Error("Capture account changed");
    return change(adopt(stored, accountId, sessionId));
  });
  notify();
  return next;
}

/** Called from the shared app logout, irrespective of which module is open. */
export async function clearEngagementCaptureData(): Promise<void> {
  generation++;
  await idbPrefix(PREFIX, true);
  notify();
}

export async function activateCaptureAccount(accountId: string): Promise<void> {
  const previous = await idbGet<string>("engagement.account");
  const legacy = previous === undefined ? await idbPrefix<Partial<CaptureState>>(PREFIX) : [];
  if ((previous !== undefined && previous !== accountId) || legacy.some((s) => s.accountId && s.accountId !== accountId)) await clearEngagementCaptureData();
  await idbUpdate("engagement.account", () => accountId);
}
