import { z } from 'zod';
import { ApplicationStatus } from '@/models/Application';

export const applicationCreateBody = z.strictObject({
  message: z.string().max(1000).default(''),
});

export const applicationStatusBody = z.strictObject({
  status: z.enum([ApplicationStatus.ACCEPTED, ApplicationStatus.REJECTED]),
});

export const applicationListQuery = z.strictObject({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const applicationResponse = z.object({
  id: z.string(),
  offerId: z.string(),
  applicantId: z.string(),
  status: z.enum([
    ApplicationStatus.APPLIED,
    ApplicationStatus.SHORTLISTED,
    ApplicationStatus.ACCEPTED,
    ApplicationStatus.REJECTED,
    ApplicationStatus.WITHDRAWN,
  ]),
  message: z.string(),
  score: z.number(),
  scoreBreakdown: z.array(
    z.object({
      criterion: z.string(),
      weight: z.number(),
      value: z.number(),
      contribution: z.number(),
    }),
  ),
  rulesVersion: z.number(),
  decidedAt: z.string().nullable(),
  decidedBy: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  appliedAt: z.string().optional(),
  offer: z
    .object({
      id: z.string(),
      title: z.string(),
      city: z.string(),
      startDate: z.string(),
      endDate: z.string(),
      payCents: z.number(),
      payUnit: z.string(),
      status: z.string(),
    })
    .nullable()
    .optional(),
});


export const applicationListResponse = z.object({
  items: z.array(
    applicationResponse.extend({
      appliedAt: z.string().optional(),
      applicant: z
        .object({
          id: z.string(),
          name: z.string().nullable(),
          email: z.string().nullable(),
          phone: z.string().nullable(),
          headline: z.string().nullable(),
          city: z.string().nullable(),
          careerLevel: z.string(),
          skills: z.array(z.string()),
        })
        .optional(),
    }),
  ),
  nextCursor: z.string().nullable(),
  offer: z
    .object({
      id: z.string(),
      title: z.string(),
      headcount: z.number(),
      filledCount: z.number(),
      status: z.string(),
    })
    .optional(),
});

export const suggestionResponse = z.object({
  id: z.string(),
  headline: z.string().nullable(),
  bio: z.string().nullable(),
  city: z.string().nullable(),
  location: z
    .object({
      type: z.literal('Point'),
      coordinates: z.tuple([z.number(), z.number()]),
    })
    .nullable(),
  skills: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      category: z.string(),
    }),
  ),
  careerLevel: z.string(),
  stats: z.object({
    missions: z.number(),
    hours: z.number(),
    ratingAvg: z.number(),
    ratingCount: z.number(),
    reliability: z.number(),
  }),
  score: z.number(),
  scoreBreakdown: z.array(
    z.object({
      criterion: z.string(),
      weight: z.number(),
      value: z.number(),
      contribution: z.number(),
    }),
  ),
});

export const suggestionsResponse = z.array(suggestionResponse);
