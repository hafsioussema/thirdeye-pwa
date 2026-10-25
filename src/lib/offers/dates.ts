/**
 * Date rules of an offer, shared by the offer form (live field errors) and the API schemas, so both always agree.
 * Days are compared as UTC calendar days ("yyyy-mm-dd"): the form sends midnight UTC of the picked day.
 */

/** How far ahead an offer may start, and how long it may last. Catches typos such as 2062 instead of 2026. */
export const OFFER_MAX_DAYS = 365;

export type OfferDateIssue = 'startRequired' | 'startPast' | 'startTooFar' | 'endRequired' | 'endBeforeStart' | 'tooLong';

const DAY = 86_400_000;

/** "yyyy-mm-dd" of a date or date string, or null when it is empty or not a date. */
export function dayOf(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

/**
 * Issues with a start/end pair, by field. `checkStart: false` skips the "past / too far" rules for an offer whose
 * start date is not being changed.
 */
export function offerDateIssues(
  start: Date | string | null | undefined,
  end: Date | string | null | undefined,
  { today = dayOf(new Date())!, checkStart = true }: { today?: string; checkStart?: boolean } = {},
): { startDate?: OfferDateIssue; endDate?: OfferDateIssue } {
  const issues: { startDate?: OfferDateIssue; endDate?: OfferDateIssue } = {};
  const s = dayOf(start);
  const e = dayOf(end);
  if (!s) issues.startDate = 'startRequired';
  else if (checkStart && s < today) issues.startDate = 'startPast';
  else if (checkStart && daysBetween(today, s) > OFFER_MAX_DAYS) issues.startDate = 'startTooFar';
  if (!e) issues.endDate = 'endRequired';
  else if (s && e < s) issues.endDate = 'endBeforeStart';
  else if (s && daysBetween(s, e) > OFFER_MAX_DAYS) issues.endDate = 'tooLong';
  return issues;
}
