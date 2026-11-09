import { Types } from 'mongoose';
import { CampaignStrategy, type CampaignStrategyDoc, type StrategyPlan } from '@/models/CampaignStrategy';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { HttpError } from '../http/errors';
import { addDays, dayString, isRealDay, toDay, today } from '../teams/days';
import { me } from '../users/service';
import { askCampaignAi, campaignAiEnabled, clean, searchCampaignWeb } from './ai';
import { GOVERNORATES, type GovernorateId, governorate, governorateOf, placeKey } from './governorates';
import { standDirectory } from './marketplace';
import { logisticsCatalog, promoterPool, promoterRates } from './providers';
import { type AdoptStrategyBody, createCampaignBody, type StrategyBody } from './schemas';
import { createCampaign, listCampaigns } from './service';
import { type AdoptStrategyView, type StrategyListView, type StrategyOutput, type StrategyView, strategyOutput } from './strategy-schema';
import { type TunisiaEvent, tunisiaEvents } from './tunisia-calendar';
import { dayCount, normalizeTnd, sumTnd, timesTnd, withTaxes } from './types';

// The AI marketing strategy planner (Campaigns, "Planifier avec l'IA"): from a total budget, a target zone (governorates),
// a period, an objective and the products, a Gemini model writes a strategy and three to six dated campaigns. It is
// fed, in this order of trust: the platform's own data (marketplace stand prices in the zone, the brand's past
// campaigns, promoters and equipment available), the Tunisian calendar (tunisia-calendar.ts), and, when the brand
// allows it, a short Google Search note. The plans are then checked and costed here (keepPlans), saved, and the brand
// adopts the ones it wants as draft campaigns.

const SYSTEM = [
  'Tu es le directeur marketing d\'une marque qui mène des campagnes de terrain (stands et promoteurs) dans les hypermarchés en Tunisie.',
  'Tu écris une stratégie marketing et un plan de campagnes datées pour la zone, la période, l\'objectif, les produits et le budget donnés.',
  'Règles :',
  '- Appuie-toi d\'abord sur donneesPlateforme (prix réels des stands, anciennes campagnes de la marque, promoteurs et matériel disponibles), puis sur calendrierTunisie, puis sur rechercheWeb si elle est fournie, et enfin sur ta connaissance de la Tunisie.',
  '- Chaque campagne a des dates fixes dans la période, de 1 à 31 jours, et un seul gouvernorat de zoneCible (id exact).',
  '- Place les campagnes autour des moments forts de calendrierTunisie qui conviennent aux produits (evenement = id exact), et répartis-les sur la période.',
  '- Pendant le Ramadan, les dégustations se font après la rupture du jeûne : préfère la vente directe ou l\'animation, ou dis-le dans pourquoi.',
  '- La somme des budgets ne dépasse jamais budgetTotal. Garde une marge d\'environ 10 %.',
  '- Promoteurs : au plus promoteursDisponibles par campagne. Coût promoteurs = promoteurs x jours x tarifPromoteurParJour.',
  '- Si prixDesStands donne un prix pour le gouvernorat, mets prixStandParJour à 0 : l\'application utilise le vrai prix. Sinon estime un prix réaliste en TND HT.',
  '- Tire des leçons des anciennesCampagnes quand il y en a (types qui ont coûté plus ou moins que prévu).',
  '- N\'invente aucun chiffre présenté comme une donnée. Les résultats attendus sont des estimations prudentes.',
  'Écris en français simple, phrases courtes, sans tirets longs, sans emoji, sans markdown.',
].join('\n');

const WEB_SYSTEM = [
  'Tu prépares une note de recherche pour un plan de campagnes de terrain en hypermarché en Tunisie.',
  'Cherche des informations récentes et vérifiables. Réponds en français, en notes courtes avec des dates, sans markdown.',
  'Si tu ne trouves rien de sûr sur un point, dis-le.',
].join('\n');

const MAX_PLANS = 6;
const MAX_DAYS = 31;
const MAX_PROMOTERS = 50;
/** An AI stand estimate above this (TND HT per day) is not believed. */
const MAX_AI_STAND_PER_DAY = 3000;

export type PlanLimits = {
  from: string;
  to: string;
  /** Plans never start before this day (campaigns cannot start in the past). */
  today: string;
  governorates: readonly GovernorateId[];
  budget: number;
  rate: number;
  pool: number;
  /** Median marketplace offer per day (TND HT), per governorate that has offers. */
  standPrices: ReadonlyMap<GovernorateId, number>;
  events: readonly TunisiaEvent[];
};

const minDay = (a: string, b: string) => (a < b ? a : b);
const maxDay = (a: string, b: string) => (a > b ? a : b);

/** The model may answer with the governorate's id or its name: either is accepted, nothing outside the zone. */
function zoneOf(value: string, zone: readonly GovernorateId[]): GovernorateId | null {
  const key = placeKey(value);
  const found = GOVERNORATES.find((g) => g.id === value || placeKey(g.id) === key || placeKey(g.label) === key);
  return found && zone.includes(found.id) ? found.id : null;
}

export type KeptPlan = Omit<StrategyPlan, 'startsAt' | 'endsAt' | 'campaignId' | 'adoptingAt'> & { startsAt: string; endsAt: string };

/**
 * Turns the model's campaigns into safe ones. Only governorates of the zone; dates moved inside the period and never
 * before today, at most MAX_DAYS long; whole promoters, never more than exist; stand costs from the marketplace when
 * it has offers there (the model's estimate otherwise, bounded); costs recomputed here, and each budget at least its
 * costs, rounded up to the dinar. Campaigns are taken in the model's order until the total budget is spent: the next
 * ones are dropped, never squeezed. An event is kept only when it is one of `events`. The output is never trusted as is.
 */
export function keepPlans(output: StrategyOutput, l: PlanLimits): KeptPlan[] {
  const events = new Map(l.events.map((e) => [e.id, e]));
  const start0 = maxDay(l.from, l.today);
  const seen = new Set<string>();
  const kept: KeptPlan[] = [];
  let total = 0;
  for (const c of output.campagnes) {
    if (kept.length >= MAX_PLANS) break;
    const gov = zoneOf(c.gouvernorat, l.governorates);
    if (!gov || !isRealDay(c.debut) || !isRealDay(c.fin)) continue;
    const startsAt = maxDay(c.debut, start0);
    let endsAt = minDay(c.fin, l.to);
    if (endsAt < startsAt) continue;
    if (dayCount(startsAt, endsAt) > MAX_DAYS) endsAt = dayString(addDays(toDay(startsAt), MAX_DAYS - 1));
    const days = dayCount(startsAt, endsAt);

    const key = `${gov}|${startsAt}|${c.type}`;
    if (seen.has(key)) continue; // the same campaign twice

    const promoters = Math.min(MAX_PROMOTERS, Math.max(0, l.pool), Math.max(0, Math.round(Number.isFinite(c.promoteurs) ? c.promoteurs : 0)));
    const promotersCost = timesTnd(l.rate, promoters * days);
    const platformPrice = l.standPrices.get(gov);
    const aiPrice = Number.isFinite(c.prixStandParJour) ? Math.min(MAX_AI_STAND_PER_DAY, Math.max(0, Math.round(c.prixStandParJour))) : 0;
    const perDay = platformPrice ?? aiPrice;
    const standsCost = perDay > 0 ? withTaxes(timesTnd(perDay, days)) : 0;
    const costs = sumTnd([promotersCost, standsCost]);
    const asked = Number.isFinite(c.budget) ? Math.max(0, c.budget) : 0;
    const budget = Math.ceil(Math.max(asked, costs));
    const title = clean(c.titre, 80);
    if (budget < 1 || title.length < 2 || total + budget > l.budget) continue;

    const event = events.get(c.evenement.trim());
    seen.add(key);
    total += budget;
    kept.push({
      title,
      type: c.type,
      governorate: gov,
      startsAt,
      endsAt,
      budget,
      promoters,
      promotersCost,
      standsCost,
      standSource: platformPrice !== undefined ? 'platform' : 'ai',
      event: event ? { id: event.id, label: event.label, approximate: event.approximate } : null,
      rationale: clean(c.pourquoi, 400),
      expected: clean(c.resultatAttendu, 300),
    });
  }
  return kept;
}

const median = (values: number[]) => {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Marketplace offers in the zone: how many, a few stores, and the median price per day (HT), per governorate. */
async function standsInZone(zone: readonly GovernorateId[]) {
  const stands = await standDirectory.search({}).catch(() => []); // marketplace down: the AI estimates, said so on screen
  const byGov = new Map<GovernorateId, { prices: number[]; stores: Set<string> }>();
  for (const s of stands) {
    const gov = governorateOf(s.city);
    if (!gov || !zone.includes(gov)) continue;
    const row = byGov.get(gov) ?? { prices: [], stores: new Set<string>() };
    const perDay = s.prices.perDay ?? (s.prices.perWeek !== null ? s.prices.perWeek / 7 : null);
    if (perDay !== null && perDay > 0) row.prices.push(perDay);
    row.stores.add(s.storeName);
    byGov.set(gov, row);
  }
  const prices = new Map<GovernorateId, number>();
  const facts = zone.map((gov) => {
    const row = byGov.get(gov);
    const price = row?.prices.length ? normalizeTnd(median(row.prices)) : null;
    if (price !== null) prices.set(gov, price);
    return { gouvernorat: gov, offres: row?.prices.length ?? 0, magasins: [...(row?.stores ?? [])].slice(0, 5), prixMedianParJourHT: price };
  });
  return { prices, facts, count: [...byGov.values()].reduce((n, r) => n + r.prices.length, 0) };
}

/** What the brand's last campaigns cost against their budget, by type: the AI learns from it (no names, no clients). */
async function pastCampaigns(company: Principal) {
  const all = await listCampaigns(company, {}).catch(() => []);
  return all
    .filter((c) => c.status !== 'draft')
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
    .slice(0, 10)
    .map((c) => ({ type: c.type, objectif: c.objective ?? 'propre à la marque', mois: c.startsAt.slice(0, 7), jours: dayCount(c.startsAt, c.endsAt), budget: c.budget, depense: c.spent, statut: c.status }));
}

function toStrategy(d: CampaignStrategyDoc): StrategyView {
  const plannedTotal = sumTnd(d.plans.map((p) => p.budget));
  return {
    id: String(d._id),
    createdAt: new Date(d.createdAt).toISOString(),
    model: d.aiModel,
    input: {
      budget: d.input.budget,
      governorates: d.input.governorates,
      startsAt: dayString(d.input.startsAt),
      endsAt: dayString(d.input.endsAt),
      objective: d.input.objective ?? null,
      objectiveLabel: d.input.objectiveLabel ?? null,
      products: { categories: d.input.products?.categories ?? [], names: d.input.products?.names ?? [] },
      notes: d.input.notes ?? null,
    },
    strategy: {
      summary: d.strategy.summary,
      audience: d.strategy.audience,
      positioning: d.strategy.positioning,
      keyMessages: d.strategy.keyMessages,
      whyZone: d.strategy.whyZone,
      tips: d.strategy.tips,
    },
    plans: d.plans.map((p, index) => ({
      index,
      title: p.title,
      type: p.type,
      governorate: p.governorate,
      startsAt: dayString(p.startsAt),
      endsAt: dayString(p.endsAt),
      days: dayCount(dayString(p.startsAt), dayString(p.endsAt)),
      budget: p.budget,
      promoters: p.promoters,
      costs: { promoters: p.promotersCost, stands: p.standsCost, standSource: p.standSource },
      event: p.event?.id ? { id: p.event.id, label: p.event.label, approximate: Boolean(p.event.approximate) } : null,
      rationale: p.rationale,
      expected: p.expected,
      campaignId: p.campaignId ? String(p.campaignId) : null,
    })),
    plannedTotal,
    sources: {
      stands: d.sources.stands,
      pastCampaigns: d.sources.pastCampaigns,
      promoters: d.sources.promoters,
      equipment: d.sources.equipment,
      events: d.sources.events,
      web: d.sources.web.map((w) => ({ title: w.title, url: w.url })),
      webAsked: d.sources.webAsked,
    },
  };
}

const own = (company: Principal, id: string) => {
  if (!Types.ObjectId.isValid(id)) throw new HttpError(404, 'Introuvable');
  return { _id: new Types.ObjectId(id), companyId: new Types.ObjectId(company.id) };
};

/**
 * Writes, checks and saves a strategy. The model receives the zone, period, objective, products, budget, the
 * marketplace prices and stores in the zone, the brand's past campaigns (type, month, budget, spent: no names), how many
 * promoters and pieces of equipment exist, the Tunisian calendar and the web note: no personal data.
 */
export async function createStrategy(company: Principal, b: StrategyBody): Promise<StrategyView> {
  if (!campaignAiEnabled()) throw new HttpError(503, "La stratégie par l'IA n'est pas configurée", 'AI_DISABLED');
  const now = dayString(today());
  if (b.endsAt < now) throw new HttpError(400, "endsAt : la période doit finir aujourd'hui ou après");

  const zone = b.governorates;
  const zoneFacts = zone.map((id) => {
    const g = governorate(id)!;
    return { id, nom: g.label, region: g.region, cotier: g.coastal, touristique: g.tourism };
  });
  const from = maxDay(b.startsAt, now);
  const events = tunisiaEvents(from, b.endsAt, zone);
  const web = b.web !== false;

  const [catalogue, rate, pool, stands, past, t] = await Promise.all([
    logisticsCatalog.items(company).catch(() => []),
    promoterRates.dailyRate(null),
    promoterPool.size().catch(() => 0),
    standsInZone(zone),
    pastCampaigns(company),
    import('next-intl/server').then(({ getTranslations }) => getTranslations({ locale: 'fr', namespace: 'Campaigns' })),
  ]);
  const objective = b.objectiveLabel ? clean(b.objectiveLabel, 60) : t(`objectives.${b.objective!}`);
  const products = { categories: b.products.categories.map((c) => t(`productCategories.${c}`)), noms: b.products.names.map((n) => clean(n, 80)) };

  const research = web
    ? await searchCampaignWeb({
        task: 'AI strategy web',
        system: WEB_SYSTEM,
        prompt: [
          `Période : du ${from} au ${b.endsAt}. Gouvernorats : ${zoneFacts.map((z) => z.nom).join(', ')}.`,
          `Produits : ${[...products.categories, ...products.noms].join(', ')}. Objectif : ${objective}.`,
          'Trouve : les dates annoncées des fêtes religieuses et nationales sur la période, les festivals et événements locaux dans ces gouvernorats, les tendances de consommation récentes en Tunisie pour ces produits, et les grandes enseignes d\'hypermarché présentes dans ces gouvernorats.',
        ].join('\n'),
      })
    : null;

  const facts = {
    budgetTotal: b.budget,
    periode: { debut: from, fin: b.endsAt },
    zoneCible: zoneFacts,
    objectif: objective,
    produitsPromus: products,
    remarquesDeLaMarque: b.notes ? clean(b.notes, 300) : null,
    donneesPlateforme: {
      prixDesStands: stands.facts,
      anciennesCampagnes: past,
      tarifPromoteurParJour: rate,
      promoteursDisponibles: pool,
      materielDeLaMarque: catalogue.map((i) => ({ article: i.label, disponible: i.available ?? null })),
    },
    calendrierTunisie: events.map((e) => ({ id: e.id, nom: e.label, debut: e.startsAt, fin: e.endsAt, effet: e.impact, approximatif: e.approximate })),
    rechercheWeb: research?.text ?? null,
  };

  const { output, model } = await askCampaignAi({
    task: 'AI strategy',
    schema: strategyOutput,
    system: SYSTEM,
    prompt: `Données (JSON) :\n${JSON.stringify(facts)}\n\nÉcris la stratégie puis de trois à six campagnes datées.`,
    temperature: 0.6,
    timeoutMs: 45_000,
  }).catch(() => {
    // askCampaignAi logged the kind of failure only: never the key, never the prompt.
    throw new HttpError(502, "La stratégie n'a pas pu être générée, réessayez", 'AI_FAILED');
  });

  const plans = keepPlans(output, { from, to: b.endsAt, today: now, governorates: zone, budget: b.budget, rate, pool, standPrices: stands.prices, events });
  const s = output.strategie;
  const row = await CampaignStrategy.create({
    companyId: new Types.ObjectId(company.id),
    input: {
      budget: normalizeTnd(b.budget),
      governorates: zone,
      startsAt: toDay(b.startsAt),
      endsAt: toDay(b.endsAt),
      objective: b.objective ?? null,
      objectiveLabel: b.objectiveLabel ?? null,
      products: b.products,
      notes: b.notes ?? null,
    },
    strategy: {
      summary: clean(s.resume, 600),
      audience: clean(s.cible, 300),
      positioning: clean(s.positionnement, 300),
      keyMessages: s.messagesCles.map((m) => clean(m, 140)).filter(Boolean).slice(0, 4),
      whyZone: clean(s.pourquoiLaZone, 500),
      tips: s.conseils.map((m) => clean(m, 240)).filter(Boolean).slice(0, 4),
    },
    plans: plans.map((p) => ({ ...p, startsAt: toDay(p.startsAt), endsAt: toDay(p.endsAt) })),
    sources: { stands: stands.count, pastCampaigns: past.length, promoters: pool, equipment: catalogue.length, events: events.length, web: research?.sources ?? [], webAsked: web },
    aiModel: model,
  });

  audit('campaign.strategy', { actorId: company.id, strategyId: String(row._id), model, governorates: zone, web: Boolean(research), proposed: output.campagnes.length, kept: plans.length });
  return toStrategy(row.toObject());
}

/** The brand's last 30 strategies, newest first. */
export async function listStrategies(company: Principal): Promise<StrategyListView> {
  const rows = await CampaignStrategy.find({ companyId: new Types.ObjectId(company.id) }).sort({ createdAt: -1 }).limit(30).lean();
  return {
    items: rows.map((d) => ({
      id: String(d._id),
      createdAt: new Date(d.createdAt).toISOString(),
      summary: d.strategy.summary,
      budget: d.input.budget,
      governorates: d.input.governorates,
      startsAt: dayString(d.input.startsAt),
      endsAt: dayString(d.input.endsAt),
      plans: d.plans.length,
      adopted: d.plans.filter((p) => p.campaignId).length,
    })),
  };
}

export async function getStrategy(company: Principal, id: string): Promise<StrategyView> {
  const row = await CampaignStrategy.findOne(own(company, id)).lean();
  if (!row) throw new HttpError(404, 'Introuvable');
  return toStrategy(row);
}

/** Removes a strategy. Campaigns already created from it stay as they are. */
export async function deleteStrategy(company: Principal, id: string): Promise<void> {
  const r = await CampaignStrategy.deleteOne(own(company, id));
  if (!r.deletedCount) throw new HttpError(404, 'Introuvable');
}

/** A claim older than this was left by a request that died: the plan can be adopted again. */
const CLAIM_MS = 2 * 60_000;

/**
 * Turns the chosen plans into draft campaigns, through the same createCampaign as the form (its own checks apply).
 * Each plan is claimed first, atomically, so a double click never creates two campaigns; a plan already adopted, or
 * starting before today, is skipped and said so. The brand then edits each draft as usual (stands, equipment, launch).
 */
export async function adoptStrategy(company: Principal, id: string, b: AdoptStrategyBody): Promise<AdoptStrategyView> {
  const filter = own(company, id);
  const row = await CampaignStrategy.findOne(filter).lean();
  if (!row) throw new HttpError(404, 'Introuvable');
  const now = dayString(today());
  const client = clean((await me(company).catch(() => null))?.name ?? '', 80) || 'Ma marque';

  const created: AdoptStrategyView['created'] = [];
  const skipped: AdoptStrategyView['skipped'] = [];
  for (const index of b.plans) {
    const plan = row.plans[index];
    if (!plan) { skipped.push({ index, reason: 'UNKNOWN_PLAN' }); continue; }
    if (plan.campaignId) { skipped.push({ index, reason: 'ALREADY_ADOPTED' }); continue; }
    const startsAt = dayString(plan.startsAt);
    if (startsAt < now) { skipped.push({ index, reason: 'DATE_PASSED' }); continue; }

    const at = `plans.${index}`;
    const claimed = await CampaignStrategy.updateOne(
      { ...filter, [`${at}.campaignId`]: null, $or: [{ [`${at}.adoptingAt`]: null }, { [`${at}.adoptingAt`]: { $lt: new Date(Date.now() - CLAIM_MS) } }] },
      { $set: { [`${at}.adoptingAt`]: new Date() } },
    );
    if (!claimed.modifiedCount) { skipped.push({ index, reason: 'ALREADY_ADOPTED' }); continue; }

    try {
      const allocations = [
        { category: 'promoteurs' as const, amount: plan.promotersCost },
        { category: 'espaces' as const, amount: plan.standsCost },
      ].filter((a) => a.amount > 0);
      const body = createCampaignBody.parse({
        name: plan.title.length >= 2 ? plan.title : 'Campagne du plan IA',
        client,
        ...(row.input.objectiveLabel ? { objectiveLabel: row.input.objectiveLabel } : { objective: row.input.objective ?? 'notoriete' }),
        type: plan.type,
        products: { categories: row.input.products.categories, names: row.input.products.names },
        needs: { promoters: { count: plan.promoters, level: null } },
        budget: plan.budget,
        ...(allocations.length > 0 && { allocations }),
        startsAt,
        endsAt: dayString(plan.endsAt),
      });
      const campaign = await createCampaign(company, body);
      await CampaignStrategy.updateOne(filter, { $set: { [`${at}.campaignId`]: new Types.ObjectId(campaign.id), [`${at}.adoptingAt`]: null } });
      created.push({ index, campaignId: campaign.id });
    } catch (e) {
      await CampaignStrategy.updateOne(filter, { $set: { [`${at}.adoptingAt`]: null } });
      console.error('AI strategy adopt failed', e instanceof Error ? e.name : 'unknown');
      skipped.push({ index, reason: 'FAILED' });
    }
  }

  audit('campaign.strategy.adopted', { actorId: company.id, strategyId: id, created: created.length, skipped: skipped.length });
  return { created, skipped, strategy: await getStrategy(company, id) };
}
