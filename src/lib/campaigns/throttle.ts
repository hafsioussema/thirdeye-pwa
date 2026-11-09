/*
 * Catch-up work done when a page is read (marketplace answers, Finance mirror, invoices of signed contracts) is
 * worth doing once in a while, not on every visit: this runs it at most once per key per `everyMs`, and callers
 * arriving meanwhile share the run in progress. Per server process (memory), which is what a page load needs.
 * Writes never go through here: a change to a campaign syncs what it changed at once.
 */

const MAX_KEYS = 5000;
const runs = new Map<string, { at: number; run: Promise<void> }>();

export function throttled(key: string, everyMs: number, fn: () => Promise<void>, now = Date.now()): Promise<void> {
  const last = runs.get(key);
  if (last && now - last.at < everyMs) return last.run;
  const run: Promise<void> = fn().catch((e: unknown) => {
    if (runs.get(key)?.run === run) runs.delete(key); // a failed run is retried by the next caller
    throw e;
  });
  runs.delete(key); // re-inserted last: the Map stays ordered oldest first
  runs.set(key, { at: now, run });
  if (runs.size > MAX_KEYS) runs.delete(runs.keys().next().value!);
  return run;
}

/** Whether `key` ran less than `everyMs` ago (a run for the whole company covers each of its campaigns). */
export function ranWithin(key: string, everyMs: number, now = Date.now()): boolean {
  const last = runs.get(key);
  return Boolean(last && now - last.at < everyMs);
}

/** Tests only. */
export function resetThrottle(): void {
  runs.clear();
}

/** How often page loads catch up. */
export const CATCH_UP = {
  /** Marketplace answers (accepted, refused, counter-offers). */
  spaces: 15_000,
  /** The whole Finance mirror of a brand's campaigns (each change already syncs its own campaign). */
  finance: 30_000,
  /** Invoices of contracts signed before invoices existed. */
  invoices: 5 * 60_000,
} as const;
