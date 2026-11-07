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
import { logisticsCatalog, promoterPool, promoterRates } from './providers';
import type { IdeasBody } from './schemas';
import { type CampaignType, dayCount, needsCost, sumTnd } from './types';

const SYSTEM = [
  'Tu es le conseiller marketing d\'une marque qui mène des campagnes de terrain en hypermarché en Tunisie.',
  'La marque a déjà choisi l\'objectif et le type de mission dans son formulaire. Tu ne les changes jamais.',
  'Propose trois façons différentes et réalistes de mener exactement ce type de mission, chacune au service de cet objectif.',
  'Chaque idée est faite pour les produits promus (produitsPromus) : ce que font les promoteurs doit avoir du sens pour ces produits. Cite le produit dans le titre ou la description quand son nom est donné.',
  'Règles :',
  '- Matériel : utilise seulement les articles de materielDeLaMarque (id exact), sans dépasser leur quantité disponible. Si la liste est vide, ne propose aucun matériel. N\'invente jamais de matériel.',
  '- Promoteurs : au plus promoteursDisponibles. S\'il n\'y en a aucun, propose 0 promoteur.',
  '- Coût d\'une idée = promoteurs x jours x tarif journalier (le matériel appartient déjà à la marque). Il doit laisser au moins 30 % du budget pour louer les stands.',
  '- N\'invente aucun prix.',
  '- Dans la description, dis ce que font les promoteurs et comment cela sert l\'objectif.',
  'Écris en français simple, phrases courtes, sans tirets longs, sans emoji, sans markdown.',
].join('\n');

/** What each mission type means, so the model stays inside it. */
const MISSION: Record<CampaignType, string> = {
  degustation: 'faire goûter le produit aux clients sur le stand',
  vente_directe: 'vendre le produit directement sur le stand',
  animation: 'attirer les clients avec un jeu ou une animation autour du produit',
  lancement_produit: 'présenter un nouveau produit et le faire découvrir',
  street_marketing: 'aller au devant des clients dans la galerie et le parking',
};

/** Days the estimate is computed on when the brand has not picked dates yet. */
const DEFAULT_DAYS = 7;
const MAX_PROMOTERS = 50;

type Limits = { catalogue: LogisticsItem[]; rate: number; days: number; budget: number; type: CampaignType; maxPromoters: number };

/**
 * Turns the model's ideas into safe ones: the mission type asked for, the brand's own equipment only (each once, never
 * more than it has), no more promoters than exist, whole bounded numbers, cleaned text, costs recomputed here; ideas
 * over the budget are dropped. The model's output is never trusted as is.
 */
export function keepIdeas(output: z.infer<typeof ideasOutput>, { catalogue, rate, days, budget, type, maxPromoters }: Limits): IdeaView[] {
  const items = new Map(catalogue.map((i) => [i.id, i]));
  return output.idees.flatMap((idea) => {
    const promoters = Math.min(MAX_PROMOTERS, maxPromoters, Math.max(0, Math.round(idea.promoteurs)));
    const seen = new Set<string>();
    const logistics = idea.logistique.flatMap((l) => {
      const item = items.get(l.article);
      if (!item || seen.has(item.id)) return []; // unknown or repeated item: dropped, never trusted
      const quantity = Math.min(item.available ?? 50, Math.max(1, Math.round(l.quantite)));
      seen.add(item.id);
      return [{ itemId: item.id, label: item.label, unitPrice: item.unitPrice, quantity }];
    });
    const cost = needsCost({ promoters: { count: promoters, level: null }, logistics }, days, rate);
    const estimatedCost = sumTnd([cost.promoters, cost.logistics]);
    const title = clean(idea.titre, 80);
    if (estimatedCost > budget || title.length < 2) return [];
    return [{ title, type, description: clean(idea.description, 320), promoters, logistics, estimatedCost }];
  });
}

/**
 * Three ways to run the brand's chosen mission for its chosen objective, products and budget, written by a Groq model.
 * The model only receives the objective, the mission type, the products promoted (categories and names), the budget,
 * the duration, the brand's own equipment (names and counts) and how many promoters exist: no personal data. Costs are
 * recomputed here, and ideas that don't fit the budget are dropped.
 */
export async function suggestCampaigns(company: Principal, b: IdeasBody): Promise<IdeasView> {
  const { groqApiKey, groqModel } = env();
  if (!groqApiKey) throw new HttpError(503, "Les idées par l'IA ne sont pas configurées", 'AI_DISABLED');

  const days = b.startsAt && b.endsAt ? dayCount(b.startsAt, b.endsAt) : DEFAULT_DAYS;
  const [catalogue, rate, maxPromoters, t] = await Promise.all([
    logisticsCatalog.items(company),
    promoterRates.dailyRate(null),
    promoterPool.size(),
    // The labels the brand saw in the form (loaded here so keepIdeas stays importable by unit tests).
    import('next-intl/server').then(({ getTranslations }) => getTranslations({ locale: 'fr', namespace: 'Campaigns' })),
  ]);
  const facts = {
    objectifImpose: b.objectiveLabel ? clean(b.objectiveLabel, 60) : t(`objectives.${b.objective!}`),
    typeDeMissionImpose: b.missionLabel
      ? { nom: clean(b.missionLabel, 60), consiste: `mission propre à la marque, proche de : ${MISSION[b.type]}` }
      : { nom: t(`types.${b.type}`), consiste: MISSION[b.type] },
    produitsPromus: b.products
      ? { categories: b.products.categories.map((c) => t(`productCategories.${c}`)), noms: b.products.names.map((n) => clean(n, 80)) }
      : 'non précisés',
    budget: b.budget,
    jours: days,
    tarifPromoteurParJour: rate,
    promoteursDisponibles: maxPromoters,
    materielDeLaMarque: catalogue.map((i) => ({ id: i.id, article: i.label, disponible: i.available ?? null })),
  };

  const groq = createGroq({ apiKey: groqApiKey });
  let output;
  try {
    ({ output } = await generateText({
      model: groq(groqModel),
      system: SYSTEM,
      prompt: `Données (JSON) :\n${JSON.stringify(facts)}\n\nPropose trois façons de mener cette mission pour cet objectif.`,
      output: Output.object({ schema: ideasOutput }),
      maxOutputTokens: 1500,
      temperature: 0.7,
      abortSignal: AbortSignal.timeout(30_000),
    }));
  } catch (e) {
    // Log the kind of failure only: never the key, never the prompt.
    console.error('AI ideas failed', e instanceof Error ? e.name : 'unknown');
    throw new HttpError(502, "Les idées n'ont pas pu être générées, réessayez", 'AI_FAILED');
  }

  const ideas = keepIdeas(output, { catalogue, rate, days, budget: b.budget, type: b.type, maxPromoters });

  audit('campaign.ideas', { actorId: company.id, model: groqModel, type: b.type, objective: b.objective ?? 'own', ownMission: Boolean(b.missionLabel), products: b.products?.categories ?? [], kept: ideas.length });
  return { ideas: ideas.slice(0, 3), days, model: groqModel, generatedAt: new Date().toISOString() };
}
