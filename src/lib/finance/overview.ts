import { sumTnd } from './types';

/*
 * The annual view of Finance, as plain maths (no database): one annual budget, campaigns draw from it, and the rest is
 * spent outside campaigns.
 *
 *   Budget annuel - Engagé en campagnes - Dépensé hors campagne = Reste disponible
 *
 * A campaign holds its budget while it runs (its spend if it went over), only what it spent once closed (archived):
 * the rest goes back to the annual budget.
 */

export const committedOf = (c: { allocated: number; spent: number; closed: boolean }) => (c.closed ? c.spent : Math.max(c.allocated, c.spent));

export function overviewTotals(o: {
  annual: number | null;
  campaigns: { allocated: number; spent: number; closed: boolean }[];
  /** Validated expenses of the period; `campaign` = mirrored from a campaign. */
  expenses: { amount: number; campaign: boolean }[];
}) {
  const committed = sumTnd(o.campaigns.map(committedOf));
  const campaignSpent = sumTnd(o.expenses.filter((e) => e.campaign).map((e) => e.amount));
  const offCampaignSpent = sumTnd(o.expenses.filter((e) => !e.campaign).map((e) => e.amount));
  const totalSpent = sumTnd([campaignSpent, offCampaignSpent]);
  return {
    committed,
    campaignSpent,
    offCampaignSpent,
    totalSpent,
    available: o.annual === null ? null : sumTnd([o.annual, -committed, -offCampaignSpent]),
  };
}
