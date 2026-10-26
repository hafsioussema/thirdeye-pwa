import type { AssistedReason, AssistedResult, CaptureDefinition } from './assisted';
import type { VariantKey } from './constants';
import type { RawAnswers } from './survey-schema';

// Pure logic of the assisted-capture queue (no browser API here, so the server tests can drive it too). The storage itself,
// IndexedDB through lib/client/idb.ts, lives in components/engagement/capture-storage.ts.

export type CaptureEntry = {
  /** Created on the device: the idempotency key of the upload. */
  entryId: string;
  /** The survey VERSION that was on screen when the answers were typed. */
  surveyId: string;
  variantKey: VariantKey | null;
  capturedAt: string;
  answers: RawAnswers;
  /** `pending` = waiting for the network or for the next sync; `rejected` = the server refused it (reason kept for the person to decide). */
  status: 'pending' | 'rejected';
  reason?: AssistedReason;
};

export type CaptureState = {
  /** Whose data this is: another account never sees it (it is wiped when the signed-in account differs). */
  accountId: string;
  sessionId: string;
  definition: CaptureDefinition | null;
  entries: CaptureEntry[];
  /** Question images saved as data URLs while online, so the survey still shows them with no network. Keyed by image key. */
  images?: Record<string, string>;
};

export const emptyState = (accountId: string, sessionId: string): CaptureState => ({ accountId, sessionId, definition: null, entries: [] });

/** What is in storage, or a fresh state: data saved by another account or for another session is dropped, never shown. */
export function adopt(stored: unknown, accountId: string, sessionId: string): CaptureState {
  const s = stored as Partial<CaptureState> | undefined | null;
  if (!s || s.accountId !== accountId || s.sessionId !== sessionId || !Array.isArray(s.entries)) return emptyState(accountId, sessionId);
  return { accountId, sessionId, definition: s.definition ?? null, entries: s.entries, images: s.images ?? {} };
}

export const addEntry = (state: CaptureState, entry: Omit<CaptureEntry, 'status'>): CaptureState => ({ ...state, entries: [...state.entries, { ...entry, status: 'pending' }] });

export const discardEntry = (state: CaptureState, entryId: string): CaptureState => ({ ...state, entries: state.entries.filter((e) => e.entryId !== entryId) });

/** Entries to upload now: the pending ones, oldest first, in batches the server accepts. */
export const toUpload = (state: CaptureState, max: number): CaptureEntry[] =>
  state.entries.filter((e) => e.status === 'pending').sort((a, b) => a.capturedAt.localeCompare(b.capturedAt)).slice(0, max);

/** Saved and duplicate entries are done (the server has them); rejected ones stay with their reason. */
export function applyResults(state: CaptureState, results: AssistedResult[]): CaptureState {
  const byId = new Map(results.map((r) => [r.entryId, r]));
  return {
    ...state,
    entries: state.entries.flatMap((e) => {
      const r = byId.get(e.entryId);
      if (!r) return [e];
      if (r.status === 'rejected') return [{ ...e, status: 'rejected' as const, reason: r.reason }];
      return [];
    }),
  };
}

export const counts = (state: CaptureState) => ({ pending: state.entries.filter((e) => e.status === 'pending').length, rejected: state.entries.filter((e) => e.status === 'rejected').length });
