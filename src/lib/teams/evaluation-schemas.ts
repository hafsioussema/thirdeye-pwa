import { z } from 'zod';

/** The PM's evaluation of a promoter once their assignment is over. No show: no punctuality and no hours. */
export const evaluationBody = z
  .strictObject({
    rating: z.number().int().min(1).max(5),
    attended: z.boolean(),
    onTime: z.boolean(),
    incidents: z.number().int().min(0).max(20),
    hours: z.number().min(0).max(2000),
    comment: z.string().trim().max(500).optional(),
  })
  .transform((b) => (b.attended ? b : { ...b, onTime: false, hours: 0 }));

const careerStats = z.object({ missions: z.number(), hours: z.number(), ratingAvg: z.number(), ratingCount: z.number(), reliability: z.number() });

export const evaluationResponse = z.object({
  id: z.string(),
  assignmentId: z.string(),
  rating: z.number(),
  attended: z.boolean(),
  onTime: z.boolean(),
  incidents: z.number(),
  hours: z.number(),
  comment: z.string().nullable(),
  promoter: z.object({ id: z.string(), careerLevel: z.string(), stats: careerStats }).describe("The promoter's stats and level after this evaluation"),
});

export type EvaluationBody = z.infer<typeof evaluationBody>;
