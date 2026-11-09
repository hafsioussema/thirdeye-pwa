import { z } from 'zod';
import { GOVERNORATE_IDS } from './governorates';
import { CAMPAIGN_OBJECTIVES, CAMPAIGN_TYPES, PRODUCT_CATEGORIES } from './types';

// Shared by the server and client components: no server-only imports here.

/**
 * What the model must return. No length limits on purpose (some providers reject them in strict JSON-schema mode):
 * everything is cleaned, bounded and checked after generation (see keepPlans in strategy.ts).
 */
export const strategyOutput = z.object({
  strategie: z.object({
    resume: z.string().describe('La stratégie en trois phrases : quoi, où, quand et pourquoi'),
    cible: z.string().describe('Les clients visés, en une ou deux phrases'),
    positionnement: z.string().describe('Comment la marque se présente face aux concurrents, une phrase'),
    messagesCles: z.array(z.string()).describe('Trois messages courts que les promoteurs répètent sur le stand'),
    pourquoiLaZone: z.string().describe('Pourquoi ces gouvernorats, en s\'appuyant sur les données fournies'),
    conseils: z.array(z.string()).describe('Trois conseils pratiques pour réussir le plan'),
  }),
  campagnes: z
    .array(
      z.object({
        titre: z.string().describe('Nom court de la campagne, 3 à 8 mots'),
        type: z.enum(CAMPAIGN_TYPES).describe('Type de mission'),
        gouvernorat: z.string().describe('id exact d\'un gouvernorat de zoneCible'),
        debut: z.string().describe('Premier jour, AAAA-MM-JJ, dans la période'),
        fin: z.string().describe('Dernier jour inclus, AAAA-MM-JJ, dans la période'),
        budget: z.number().describe('Budget proposé en TND pour cette campagne'),
        promoteurs: z.number().describe('Nombre de promoteurs, entier'),
        prixStandParJour: z.number().describe('Prix estimé d\'un stand par jour en TND HT, seulement si prixDesStands ne donne rien pour ce gouvernorat, sinon 0'),
        evenement: z.string().describe('id exact d\'un événement de calendrierTunisie qui justifie les dates, ou chaîne vide'),
        pourquoi: z.string().describe('Pourquoi ces dates, ce lieu et ce type de mission, deux phrases'),
        resultatAttendu: z.string().describe('Résultat chiffré attendu, une phrase prudente'),
      }),
    )
    .describe('De trois à six campagnes réparties sur la période, classées de la plus importante à la moins importante'),
});

export const STAND_SOURCES = ['platform', 'ai'] as const;
export type StandSource = (typeof STAND_SOURCES)[number];

const plan = z.object({
  index: z.number().describe('Position in the plan, stable: used to adopt it'),
  title: z.string(),
  type: z.enum(CAMPAIGN_TYPES),
  governorate: z.enum(GOVERNORATE_IDS),
  startsAt: z.string(),
  endsAt: z.string(),
  days: z.number(),
  budget: z.number().describe('TND after tax: never below the costs below'),
  promoters: z.number(),
  costs: z.object({
    promoters: z.number().describe('Promoters x days x daily rate, computed by the app, TND'),
    stands: z.number().describe('One stand over the period, after tax, TND'),
    standSource: z.enum(STAND_SOURCES).describe('platform: median of the marketplace offers in the governorate; ai: the model\'s estimate (no offer there)'),
  }),
  event: z.object({ id: z.string(), label: z.string(), approximate: z.boolean() }).nullable().describe('The Tunisian event the dates are built around'),
  rationale: z.string(),
  expected: z.string(),
  campaignId: z.string().nullable().describe('The draft campaign created from this plan, once adopted'),
});

export const strategyResponse = z.object({
  id: z.string(),
  createdAt: z.string(),
  model: z.string(),
  input: z.object({
    budget: z.number(),
    governorates: z.array(z.enum(GOVERNORATE_IDS)),
    startsAt: z.string(),
    endsAt: z.string(),
    objective: z.enum(CAMPAIGN_OBJECTIVES).nullable(),
    objectiveLabel: z.string().nullable(),
    products: z.object({ categories: z.array(z.enum(PRODUCT_CATEGORIES)), names: z.array(z.string()) }),
    notes: z.string().nullable(),
  }),
  strategy: z.object({
    summary: z.string(),
    audience: z.string(),
    positioning: z.string(),
    keyMessages: z.array(z.string()),
    whyZone: z.string(),
    tips: z.array(z.string()),
  }),
  plans: z.array(plan),
  plannedTotal: z.number().describe('Sum of the plans\' budgets: never above input.budget'),
  sources: z.object({
    stands: z.number().describe('Marketplace offers found in the zone'),
    pastCampaigns: z.number().describe('Brand campaigns the AI learned from'),
    promoters: z.number().describe('Promoters available on the platform'),
    equipment: z.number().describe('Kinds of equipment the brand owns'),
    events: z.number().describe('Tunisian calendar events in the period'),
    web: z.array(z.object({ title: z.string(), url: z.string() })).describe('Web pages the AI read (Google Search), empty when not used or not reached'),
    webAsked: z.boolean(),
  }),
});

export const strategyListResponse = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      createdAt: z.string(),
      summary: z.string(),
      budget: z.number(),
      governorates: z.array(z.enum(GOVERNORATE_IDS)),
      startsAt: z.string(),
      endsAt: z.string(),
      plans: z.number(),
      adopted: z.number(),
    }),
  ),
});

export const adoptStrategyResponse = z.object({
  created: z.array(z.object({ index: z.number(), campaignId: z.string() })),
  skipped: z.array(z.object({ index: z.number(), reason: z.enum(['ALREADY_ADOPTED', 'DATE_PASSED', 'UNKNOWN_PLAN', 'FAILED']) })),
  strategy: strategyResponse,
});

export type StrategyOutput = z.infer<typeof strategyOutput>;
export type StrategyPlanView = z.infer<typeof plan>;
export type StrategyView = z.infer<typeof strategyResponse>;
export type StrategyListView = z.infer<typeof strategyListResponse>;
export type AdoptStrategyView = z.infer<typeof adoptStrategyResponse>;
