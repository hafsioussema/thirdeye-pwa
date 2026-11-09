import { api, type ApiResult } from "@/lib/client/api";
import type { AssistedResult } from "@/lib/engagement/assisted";
import { applyResults, toUpload } from "@/lib/engagement/capture-store";
import { LIMITS } from "@/lib/engagement/constants";
import { loadCaptureAny, updateCapture } from "./capture-storage";

type SyncResult = { saved: number; error?: ApiResult; wrongAccount?: boolean };
const running = new Map<string, Promise<SyncResult>>();

/** Idempotent server keys protect retries across tabs; atomic storage updates preserve concurrent new answers. */
export function syncCapture(sessionId: string): Promise<SyncResult> {
  const existing = running.get(sessionId);
  if (existing) return existing;
  const task = flush(sessionId).finally(() => running.delete(sessionId));
  running.set(sessionId, task);
  return task;
}

async function flush(sessionId: string): Promise<SyncResult> {
  let saved = 0;
  if (!navigator.onLine) return { saved };
  const initial = await loadCaptureAny(sessionId);
  if (!initial || !toUpload(initial, 1).length) return { saved };
  const me = await api<{ id: string }>("/api/users/me");
  if (!me.ok) return { saved, error: me };
  if (me.data.id !== initial.accountId) return { saved, wrongAccount: true };
  for (let guard = 0; guard < 20 && navigator.onLine; guard++) {
    const state = await loadCaptureAny(sessionId);
    if (!state || state.accountId !== me.data.id) break;
    const batch = toUpload(state, LIMITS.assistedBatch);
    if (!batch.length) break;
    const response = await api<{ results: AssistedResult[] }>(`/api/engagement/sessions/${sessionId}/assisted`, {
      method: "POST", body: { entries: batch.map(({ entryId, surveyId, variantKey, capturedAt, answers }) => ({ entryId, surveyId, variantKey, capturedAt, answers })) },
    });
    if (!response.ok) return { saved, error: response };
    await updateCapture(me.data.id, sessionId, (latest) => applyResults(latest, response.data.results));
    saved += response.data.results.filter((r) => r.status === "saved" || r.status === "duplicate").length;
    if (!response.data.results.length) break;
  }
  return { saved };
}
