import { z } from 'zod';

// Shared by the server and client components: no server-only imports here.

export const INSIGHT_RISKS = ['faible', 'moyen', 'eleve'] as const;

/**
 * What the model must return. Kept free of length limits on purpose: some providers reject them in strict JSON-schema
 * mode, so lengths are enforced after generation (see insight.ts).
 */
export const insightOutput = z.object({
  resume: z.string().describe('Deux ou trois phrases en français qui expliquent la situation du budget'),
  risque: z.enum(INSIGHT_RISKS).describe('Risque de dépasser le budget'),
  conseils: z.array(z.string()).describe('Deux ou trois conseils concrets, une phrase chacun'),
});

export const insightResponse = z.object({
  resume: z.string(),
  risque: z.enum(INSIGHT_RISKS),
  conseils: z.array(z.string()).max(3),
  model: z.string().describe('Model that wrote the explanation'),
  generatedAt: z.string(),
});

export type InsightView = z.infer<typeof insightResponse>;
