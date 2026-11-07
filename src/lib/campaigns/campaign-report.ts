import { z } from 'zod';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { askCampaignAi, campaignAiEnabled, clean } from './ai';
import type { CampaignReportData } from './campaign-report-pdf';
import { getBudget } from './expenses';
import { listInvoices } from './invoices';
import { SALES_REPORTS_IS_SAMPLE, salesReports } from './providers';
import { campaignRoi } from './roi';
import { listSpaces } from './spaces';
import { dayCount, sumTnd } from './types';

/**
 * The end-of-campaign report ("bilan"): what was planned against what happened, from this app's own numbers. An AI
 * summary is added when Gemini is set up; it only receives those numbers (no names, no free text), and the report is
 * built without it if the model fails. Sample field results are never shown to the model as real ones.
 */

const SYSTEM = [
  "Tu es l'analyste d'une marque qui mène des campagnes marketing en hypermarché en Tunisie.",
  "Tu reçois les chiffres déjà calculés d'une campagne (budget, dépenses, stands, factures, résultats terrain), en dinars tunisiens (TND).",
  "Règles : utilise uniquement les chiffres fournis, n'invente aucun montant, aucune date et aucun pourcentage.",
  "Rédige un bilan court, puis ce qui a bien marché et ce qu'il faut améliorer pour la prochaine campagne.",
  'Si une donnée manque (par exemple les résultats terrain), dis-le simplement sans la deviner.',
  'Écris en français simple, phrases courtes, sans tirets longs, sans emoji, sans markdown.',
].join('\n');

const summaryOutput = z.object({
  bilan: z.string().describe('Trois ou quatre phrases qui résument la campagne'),
  reussites: z.array(z.string()).describe('Deux ou trois points qui ont bien marché, une phrase chacun'),
  ameliorations: z.array(z.string()).describe('Deux ou trois choses à faire mieux la prochaine fois, une phrase chacun'),
});

/** "2026-03-31" -> "31/03/2026" */
const frDay = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Everything the PDF shows for one of the brand's campaigns (404 for any other). */
export async function campaignReport(company: Principal, id: string): Promise<CampaignReportData> {
  const budget = await getBudget(company, id); // 404 for anything that is not the caller's
  const c = budget.campaign;
  const [spaces, invoices, results, t] = await Promise.all([
    listSpaces(company, id),
    listInvoices(company, 'all', id),
    salesReports.forCampaign(company, id).catch(() => null), // the report still builds without field results
    import('next-intl/server').then(({ getTranslations }) => getTranslations({ locale: 'fr', namespace: 'Campaigns' })),
  ]);
  const roi = await campaignRoi(company, id, budget.spent, results);
  const booked = spaces.filter((s) => s.status === 'accepted');

  const data: CampaignReportData = {
    campaign: {
      name: c.name,
      client: c.client,
      type: c.missionLabel ?? t(`types.${c.type}`),
      objective: c.objectiveLabel ?? (c.objective ? t(`objectives.${c.objective}`) : null),
      period: `du ${frDay(c.startsAt)} au ${frDay(c.endsAt)} (${dayCount(c.startsAt, c.endsAt)} jours)`,
      status: t(`status.${c.status}`),
    },
    generatedDate: new Date().toLocaleDateString('fr-FR', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Africa/Tunis' }),
    budget: { planned: budget.planned, spent: budget.spent, remaining: budget.remaining, percent: budget.percent },
    categories: budget.categories
      .filter((r) => r.allocated !== null || r.spent > 0)
      .map((r) => ({ name: t(`categories.${r.category}`), allocated: r.allocated, spent: r.spent })),
    stands: booked.map((s) => ({
      name: s.stand.name,
      place: `${s.stand.storeName}, ${s.stand.city}`,
      period: `${frDay(s.from)} - ${frDay(s.to)}`,
      price: s.agreedPrice ?? s.estimatedPrice,
    })),
    standsRequested: spaces.length,
    standsRefused: spaces.filter((s) => s.status === 'refused').length,
    invoices: {
      count: invoices.length,
      amount: sumTnd(invoices.map((i) => i.amount)),
      paid: sumTnd(invoices.map((i) => i.paid)),
      remaining: sumTnd(invoices.map((i) => i.remaining)),
      overdue: invoices.filter((i) => i.status === 'overdue').length,
    },
    results: results ? { units: results.units, contacts: results.contacts, samples: results.samples, days: results.days } : null,
    resultsAreSample: SALES_REPORTS_IS_SAMPLE,
    roi: results ? { returns: roi.returns, roiPercent: roi.roiPercent, costPerSale: roi.costPerSale, costPerContact: roi.costPerContact } : null,
    expenses: { count: budget.expenses.length, withReceipt: budget.expenses.filter((e) => e.receipt).length },
    summary: null,
  };
  data.summary = await aiSummary(company, id, data);
  return data;
}

/** The AI summary, or null when AI is off or no model answered: the report never waits on it to exist. */
async function aiSummary(company: Principal, id: string, d: CampaignReportData): Promise<CampaignReportData['summary']> {
  if (!campaignAiEnabled()) return null;
  const facts = {
    typeDeMission: d.campaign.type,
    objectif: d.campaign.objective ?? 'non précisé',
    periode: d.campaign.period,
    statut: d.campaign.status,
    budget: d.budget,
    depensesParCategorie: d.categories,
    stands: { reserves: d.stands.length, demandes: d.standsRequested, refuses: d.standsRefused, coutTotal: sumTnd(d.stands.map((s) => s.price ?? 0)) },
    factures: d.invoices,
    depenses: d.expenses,
    // Sample results are not real ones: the model is told there are none rather than shown made-up figures.
    resultatsTerrain: d.results && !d.resultsAreSample ? { ...d.results, roi: d.roi } : 'pas encore disponibles',
  };
  try {
    const { output, model } = await askCampaignAi({
      task: 'Campaign report summary',
      schema: summaryOutput,
      system: SYSTEM,
      prompt: `Chiffres de la campagne (JSON) :\n${JSON.stringify(facts)}\n\nRédige le bilan de cette campagne.`,
      temperature: 0.3,
      timeoutMs: 15_000,
    });
    audit('campaign.report_summary', { actorId: company.id, campaignId: id, model });
    return {
      text: clean(output.bilan, 900),
      strengths: output.reussites.map((s) => clean(s, 240)).filter(Boolean).slice(0, 3),
      improvements: output.ameliorations.map((s) => clean(s, 240)).filter(Boolean).slice(0, 3),
      model,
    };
  } catch {
    return null; // askCampaignAi logged the kind of failure only
  }
}
