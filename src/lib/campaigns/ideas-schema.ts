import { z } from 'zod';
import { CAMPAIGN_TYPES } from './types';

// Shared by the server and client components: no server-only imports here.

/**
 * What the model must return. No length limits on purpose (some providers reject them in strict JSON-schema mode):
 * everything is cleaned and bounded after generation (see ideas.ts).
 */
export const ideasOutput = z.object({
  idees: z
    .array(
      z.object({
        titre: z.string().describe('Nom court de la campagne, 3 à 8 mots'),
        description: z.string().describe('Deux phrases : ce que font les promoteurs pendant cette mission et comment cela sert l\'objectif'),
        promoteurs: z.number().describe('Nombre de promoteurs, entier, au plus promoteursDisponibles'),
        logistique: z.array(
          z.object({ article: z.string().describe('id exact d\'un article de materielDeLaMarque'), quantite: z.number().describe('au plus sa quantité disponible') }),
        ),
      }),
    )
    .describe('Trois façons différentes de mener la mission imposée'),
});

const idea = z.object({
  title: z.string(),
  type: z.enum(CAMPAIGN_TYPES).describe('Always the mission type asked for'),
  description: z.string(),
  promoters: z.number(),
  logistics: z.array(z.object({ itemId: z.string(), label: z.string(), unitPrice: z.number(), quantity: z.number() })),
  estimatedCost: z.number().describe('Promoters and logistics over the period, computed by the app (stands not included), TND'),
});

export const ideasResponse = z.object({
  ideas: z.array(idea).max(3).describe('Ideas whose cost fits the budget'),
  days: z.number().describe('Days the estimate is computed on'),
  model: z.string().describe('Model that wrote the ideas'),
  generatedAt: z.string(),
});

export type IdeaView = z.infer<typeof idea>;
export type IdeasView = z.infer<typeof ideasResponse>;
