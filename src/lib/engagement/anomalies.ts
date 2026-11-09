// Review flags, never accusations: they say "look at this", cost nobody a penalty and are not stored. Pure and testable.
import type { Answer } from './survey-schema';

export type AnomalyKind = 'rapid_submissions' | 'repeated_answers' | 'redemption_burst';
export interface AnomalyFlag {
  kind: AnomalyKind;
  sessionId: string;
  /** How many rows are involved. */
  count: number;
  windowSeconds?: number;
}

export const THRESHOLDS = { rapid: { count: 8, seconds: 60 }, repeated: { minResponses: 10, share: 0.4, minSame: 5 }, burst: { count: 10, seconds: 300 } } as const;

/** Largest number of timestamps (ms) that fit in any window of `seconds`. */
export function maxInWindow(times: number[], seconds: number): number {
  const t = [...times].sort((a, b) => a - b);
  let best = 0;
  let lo = 0;
  for (let hi = 0; hi < t.length; hi++) {
    while (t[hi] - t[lo] > seconds * 1000) lo++;
    best = Math.max(best, hi - lo + 1);
  }
  return best;
}

/** The answers without free text, as a comparable string. */
const fingerprint = (answers: Answer[]) => answers.filter((a) => a.t === undefined).map((a) => `${a.questionId}=${a.n ?? (a.c ?? []).join('+')}`).sort().join('|');

export function responseFlags(sessionId: string, responses: { submittedAt: Date; answers: Answer[] }[]): AnomalyFlag[] {
  const flags: AnomalyFlag[] = [];
  const rapid = maxInWindow(responses.map((r) => r.submittedAt.getTime()), THRESHOLDS.rapid.seconds);
  if (rapid >= THRESHOLDS.rapid.count) flags.push({ kind: 'rapid_submissions', sessionId, count: rapid, windowSeconds: THRESHOLDS.rapid.seconds });
  if (responses.length >= THRESHOLDS.repeated.minResponses) {
    const counts = new Map<string, number>();
    for (const r of responses) counts.set(fingerprint(r.answers), (counts.get(fingerprint(r.answers)) ?? 0) + 1);
    const top = Math.max(...counts.values());
    if (top >= THRESHOLDS.repeated.minSame && top / responses.length >= THRESHOLDS.repeated.share) flags.push({ kind: 'repeated_answers', sessionId, count: top });
  }
  return flags;
}

export function redemptionFlags(sessionId: string, redemptions: { redeemedAt: Date; redeemedBy: string }[]): AnomalyFlag[] {
  const byPerson = new Map<string, number[]>();
  for (const r of redemptions) byPerson.set(r.redeemedBy, [...(byPerson.get(r.redeemedBy) ?? []), r.redeemedAt.getTime()]);
  let worst = 0;
  for (const times of byPerson.values()) worst = Math.max(worst, maxInWindow(times, THRESHOLDS.burst.seconds));
  return worst >= THRESHOLDS.burst.count ? [{ kind: 'redemption_burst', sessionId, count: worst, windowSeconds: THRESHOLDS.burst.seconds }] : [];
}
