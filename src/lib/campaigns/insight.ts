import { createGroq } from '@ai-sdk/groq';
import { generateText, Output } from 'ai';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { env } from '../env';
import { HttpError } from '../http/errors';
import { getBudget } from './expenses';
import { type InsightView, insightOutput } from './insight-schema';

const SYSTEM = [
  "Tu es l'assistant financier d'une marque qui mène des campagnes marketing en hypermarché en Tunisie.",
  'Tu reçois les chiffres déjà calculés du budget d\'une campagne, en dinars tunisiens (TND).',
  "Règles : utilise uniquement les chiffres fournis, n'invente aucun montant, aucune date et aucun pourcentage.",
  'Écris en français simple, phrases courtes, sans tirets longs, sans emoji, sans markdown.',
  'Les conseils sont concrets et réalisables par la marque (revoir une catégorie de dépense, ajuster le budget, étaler les achats).',
  'Si les données sont insuffisantes, dis-le et propose de saisir les dépenses régulièrement.',
].join('\n');

/** Model text goes on screen: no em or en dashes (project copy rule), no stray whitespace, bounded length. */
export const clean = (s: string, max: number) => s.replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * AI explanation of a campaign's budget, written by a Groq model through the Vercel AI SDK. The model only receives
 * numbers this app computed (budget, spend, forecast, categories): no names, no e-mails, no free text from the brand.
 */
export async function explainBudget(company: Principal, id: string): Promise<InsightView> {
  const { groqApiKey, groqModel } = env();
  if (!groqApiKey) throw new HttpError(503, "L'explication par l'IA n'est pas configurée", 'AI_DISABLED');

  const b = await getBudget(company, id); // 404 for anything that is not the caller's
  const facts = {
    statut: b.campaign.status,
    type: b.campaign.type,
    debut: b.campaign.startsAt,
    fin: b.campaign.endsAt,
    budgetPrevu: b.planned,
    depense: b.spent,
    restant: b.remaining,
    pourcentageUtilise: b.percent,
    alerte: b.alert,
    prevision: b.forecast,
    categories: b.categories.filter((c) => c.allocated !== null || c.spent > 0),
    nombreDepenses: b.expenses.length,
  };

  const groq = createGroq({ apiKey: groqApiKey });
  let output;
  try {
    ({ output } = await generateText({
      model: groq(groqModel),
      system: SYSTEM,
      prompt: `Chiffres de la campagne (JSON) :\n${JSON.stringify(facts)}\n\nExplique la situation du budget et donne tes conseils.`,
      output: Output.object({ schema: insightOutput }),
      maxOutputTokens: 1200,
      temperature: 0.3,
      abortSignal: AbortSignal.timeout(30_000),
    }));
  } catch (e) {
    // Log the kind of failure only: never the key, never the prompt.
    console.error('AI explanation failed', e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, "L'explication n'a pas pu être générée, réessayez", 'AI_FAILED');
  }

  audit('campaign.insight', { actorId: company.id, campaignId: id, model: groqModel });
  return {
    resume: clean(output.resume, 600),
    risque: output.risque,
    conseils: output.conseils.map((c) => clean(c, 240)).filter(Boolean).slice(0, 3),
    model: groqModel,
    generatedAt: new Date().toISOString(),
  };
}
