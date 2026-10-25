import { createGroq } from '@ai-sdk/groq';
import { generateText, Output } from 'ai';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { env } from '../env';
import { HttpError } from '../http/errors';
import type { z } from 'zod';
import type { LogisticsItem } from './emna-integrations';
import { type IdeaView, type IdeasView, ideasOutput } from './ideas-schema';
import { clean } from './insight';
import { logisticsCatalog, promoterRates } from './providers';
import type { IdeasBody } from './schemas';
import { CAMPAIGN_TYPES, dayCount, needsCost, sumTnd } from './types';

const SYSTEM = [
  'Tu es le conseiller marketing d\'une marque qui mène des campagnes de terrain en hypermarché en Tunisie.',
  'Tu reçois un objectif, un budget en dinars tunisiens (TND), une durée, les types de mission possibles, un catalogue de logistique et le tarif journalier d\'un promoteur.',
  'Propose trois idées de campagne différentes et réalistes qui servent l\'objectif.',
  'Règles : utilise seulement les types de mission et les articles du catalogue fournis (id exact). N\'invente aucun prix.',
  'Coût d\'une idée = promoteurs x jours x tarif journalier + somme des articles. Il doit laisser au moins 30 % du budget pour louer les stands.',
  'Écris en français simple, phrases courtes, sans tirets longs, sans emoji, sans markdown.',
].join('\n');

/** Days the estimate is computed on when the brand has not picked dates yet. */
const DEFAULT_DAYS = 7;
const MAX_PROMOTERS = 50;

/**
 * Turns the model's ideas into safe ones: known catalogue items only (each once), whole bounded numbers, cleaned text,
 * costs recomputed here; ideas over the budget are dropped. The model's output is never trusted as is.
 */
export function keepIdeas(output: z.infer<typeof ideasOutput>, catalogue: LogisticsItem[], rate: number, days: number, budget: number): IdeaView[] {
  const items = new Map(catalogue.map((i) => [i.id, i]));
  return output.idees.flatMap((idea) => {
    const promoters = Math.min(MAX_PROMOTERS, Math.max(0, Math.round(idea.promoteurs)));
    const seen = new Set<string>();
    const logistics = idea.logistique.flatMap((l) => {
      const item = items.get(l.article);
      const quantity = Math.min(50, Math.max(1, Math.round(l.quantite)));
      if (!item || seen.has(item.id)) return []; // unknown or repeated item: dropped, never trusted
      seen.add(item.id);
      return [{ itemId: item.id, label: item.label, unitPrice: item.unitPrice, quantity }];
    });
    const cost = needsCost({ promoters: { count: promoters, level: null }, logistics }, days, rate);
    const estimatedCost = sumTnd([cost.promoters, cost.logistics]);
    const title = clean(idea.titre, 80);
    if (estimatedCost > budget || title.length < 2) return [];
    return [{ title, type: idea.type, description: clean(idea.description, 320), promoters, logistics, estimatedCost }];
  });
}

/**
 * Three campaign ideas for an objective and a budget, written by a Groq model. The model only receives the objective,
 * the budget, the duration and the catalogues: no names, no free text. Costs are recomputed here, and ideas that
 * don't fit the budget are dropped.
 */
export async function suggestCampaigns(company: Principal, b: IdeasBody): Promise<IdeasView> {
  const { groqApiKey, groqModel } = env();
  if (!groqApiKey) throw new HttpError(503, 'AI ideas are not configured', 'AI_DISABLED');

  const days = b.startsAt && b.endsAt ? dayCount(b.startsAt, b.endsAt) : DEFAULT_DAYS;
  const [catalogue, rate] = await Promise.all([logisticsCatalog.items(), promoterRates.dailyRate(null)]);
  const facts = {
    objectif: b.objective,
    budget: b.budget,
    jours: days,
    typesDeMission: CAMPAIGN_TYPES,
    tarifPromoteurParJour: rate,
    catalogueLogistique: catalogue.map((i) => ({ id: i.id, article: i.label, prixUnitaire: i.unitPrice })),
  };

  const groq = createGroq({ apiKey: groqApiKey });
  let output;
  try {
    ({ output } = await generateText({
      model: groq(groqModel),
      system: SYSTEM,
      prompt: `Données (JSON) :\n${JSON.stringify(facts)}\n\nPropose trois idées de campagne.`,
      output: Output.object({ schema: ideasOutput }),
      maxOutputTokens: 1500,
      temperature: 0.7,
      abortSignal: AbortSignal.timeout(30_000),
    }));
  } catch (e) {
    // Log the kind of failure only: never the key, never the prompt.
    console.error('AI ideas failed', e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, 'The AI ideas could not be generated, try again', 'AI_FAILED');
  }

  const ideas = keepIdeas(output, catalogue, rate, days, b.budget);

  audit('campaign.ideas', { actorId: company.id, model: groqModel, kept: ideas.length });
  return { ideas: ideas.slice(0, 3), days, model: groqModel, generatedAt: new Date().toISOString() };
}
