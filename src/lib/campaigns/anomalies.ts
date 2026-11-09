// Shared by the server and client components: no server-only imports here.

/**
 * Warnings before an expense is saved, as plain rules (no AI, no database): the brand sees why and decides. They
 * never block: a warned expense is saved as soon as the brand confirms it.
 *   - duplicate: an expense of the same campaign with the same invoice number, or the same amount within a day;
 *   - unusual: far above what the brand usually spends in that category (its median), once it has enough history.
 */

/** "Unusual" = more than this many times the brand's median for the category. */
export const UNUSUAL_RATIO = 3;
/** Expenses needed in a category before its median means anything. */
export const MIN_HISTORY = 3;

export type ExpenseWarning =
  | { kind: 'duplicate'; reason: 'reference' | 'amountDate'; match: { id: string; label: string; amount: number; spentOn: string } }
  | { kind: 'unusual'; usual: number; ratio: number };

type Candidate = { amount: number; spentOn: string; reference?: string | null };
type Existing = { id: string; label: string; amount: number; spentOn: string; reference?: string | null };

const DAY_MS = 86_400_000;
const dayGap = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY_MS;
/** Invoice numbers compared without case, spaces or separators: "FA-2026/01" = "fa 2026 01". */
const refKey = (r?: string | null) => (r ?? '').toLowerCase().replace(/[\s\-_/.#]+/g, '');
const sameAmount = (a: number, b: number) => Math.abs(a - b) < 0.0005; // TND have 3 decimals

export function median(values: readonly number[]): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round(((s[mid - 1] + s[mid]) / 2) * 1000) / 1000;
}

/**
 * The warnings for `candidate`: at most one duplicate (a same invoice number first, being the surest), then whether
 * the amount is unusual against `categoryAmounts` (the brand's past amounts in that category, the candidate excluded).
 */
export function expenseWarnings(candidate: Candidate, campaignExpenses: readonly Existing[], categoryAmounts: readonly number[]): ExpenseWarning[] {
  const warnings: ExpenseWarning[] = [];
  const ref = refKey(candidate.reference);
  const byRef = ref ? campaignExpenses.find((e) => refKey(e.reference) === ref) : undefined;
  const byAmount = byRef ? undefined : campaignExpenses.find((e) => sameAmount(e.amount, candidate.amount) && dayGap(e.spentOn, candidate.spentOn) <= 1);
  const match = byRef ?? byAmount;
  if (match) {
    warnings.push({ kind: 'duplicate', reason: byRef ? 'reference' : 'amountDate', match: { id: match.id, label: match.label, amount: match.amount, spentOn: match.spentOn } });
  }

  if (categoryAmounts.length >= MIN_HISTORY) {
    const usual = median(categoryAmounts);
    if (usual > 0 && candidate.amount > usual * UNUSUAL_RATIO) {
      warnings.push({ kind: 'unusual', usual, ratio: Math.round((candidate.amount / usual) * 10) / 10 });
    }
  }
  return warnings;
}
