import { z } from 'zod';
import { ROLES } from '@/lib/auth/roles';
import { CAREER_LEVELS } from '@/models/ProfessionalProfile';

const objectId = z.string().trim().min(1);
const point = z.strictObject({
  type: z.literal('Point'),
  coordinates: z.tuple([z.number().gte(-180).lte(180), z.number().gte(-90).lte(90)]),
});

const experience = z.strictObject({
  title: z.string().trim().min(1).max(120),
  organization: z.string().trim().min(1).max(120),
  startDate: z.coerce.date(),
  endDate: z.coerce.date().optional(),
  description: z.string().trim().max(2000).optional(),
});

const availability = z.strictObject({
  days: z.array(z.string().trim().min(1).max(20)).max(7),
  from: z.string().regex(/^\d{2}:\d{2}$/),
  to: z.string().regex(/^\d{2}:\d{2}$/),
});

export const profilePatchBody = z.strictObject({
  headline: z.string().trim().max(160).optional(),
  bio: z.string().trim().max(2000).optional(),
  phone: z.string().trim().max(30).regex(/^\+?[0-9 ()-]{7,30}$/, 'must be a valid phone number').optional(),
  city: z.string().trim().max(100).optional(),
  location: point.optional(),
  skillIds: z.array(objectId).max(30).refine((ids) => new Set(ids).size === ids.length, 'skillIds must be unique').optional(),
  experiences: z.array(experience).max(20).optional(),
  availability: availability.optional(),
});

export const profileParams = z.strictObject({ id: z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id') });

export const profileQuery = z.strictObject({
  skill: objectId.optional(),
  city: z.string().trim().max(100).optional(),
  minLevel: z.enum(CAREER_LEVELS).optional(),
  near: z.string().regex(/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/).optional(),
  maxKm: z.coerce.number().positive().max(1000).optional(),
  cursor: objectId.optional(),
});

export const cvParams = z.strictObject({ token: z.string().min(1).max(200) });

const skillResponse = z.object({ id: z.string(), name: z.string(), category: z.string() });
const statsResponse = z.object({
  missions: z.number(),
  hours: z.number(),
  brands: z.array(z.string()),
  campaigns: z.array(z.string()),
  ratingAvg: z.number(),
  ratingCount: z.number(),
  reliability: z.number(),
});
const experienceResponse = z.object({
  title: z.string(),
  organization: z.string(),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  description: z.string().nullable(),
});

export const profileResponse = z.object({
  id: z.string(),
  name: z.string().nullable(),
  headline: z.string().nullable(),
  bio: z.string().nullable(),
  city: z.string().nullable(),
  location: point.nullable(),
  skills: z.array(skillResponse),
  experiences: z.array(experienceResponse),
  availability: availability.nullable(),
  careerLevel: z.enum(CAREER_LEVELS),
  stats: statsResponse,
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
});

export const profileListResponse = z.object({ items: z.array(profileResponse), nextCursor: z.string().nullable() });
export const shareResponse = z.object({ shareUrl: z.string() });
export const cvResponse = profileResponse.pick({ id: true, name: true, headline: true, skills: true, experiences: true, careerLevel: true, stats: true });

export const profileRoleResponse = z.object({ role: z.enum(ROLES) });
