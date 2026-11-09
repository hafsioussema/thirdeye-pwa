import { z } from 'zod';
import { ADMIN_CREATABLE_ROLES, ROLES } from '../auth/roles';
import { email, newPassword } from '../auth/schemas';

/** An id in a URL. Validated before it ever reaches Mongo (a malformed id must be a 400, not a CastError 500). */
export const idParams = z.strictObject({ id: z.string().regex(/^[a-f\d]{24}$/i, 'must be a 24-character hex id') });

/** Admin-only: creates ADMIN / HYPERMARKET / HR_MANAGER accounts with a temporary password. */
export const createUserBody = z.strictObject({
  email,
  name: z.string().trim().min(1).max(100),
  password: newPassword,
  role: z.enum(ADMIN_CREATABLE_ROLES),
});

/** What a PROJECT_MANAGER / SALES_PROMOTER may edit about themselves. Nothing else is accepted. */
export const updateProfileBody = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  phone: z.string().trim().max(30).optional(),
  bio: z.string().max(2000).optional(),
  skills: z.array(z.string().trim().min(1).max(50)).max(30).refine((a) => new Set(a).size === a.length, 'must be unique').optional(),
});

export const listUsersQuery = z.strictObject({
  role: z.enum(ROLES).optional(),
  /** true = hired staff only, false = applicants only. */
  hired: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
});

// Response shapes (documentation only). Keep in sync with toPublicUser (src/models/User.ts).
export const userResponse = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: z.enum(ROLES),
  isActive: z.boolean(),
  mustChangePassword: z.boolean().describe('true until an admin-created user changes the temporary password'),
  hiredAt: z.string().nullable().describe('PROJECT_MANAGER: null = applicant. SALES_PROMOTER: always set'),
  phone: z.string().nullable(),
  bio: z.string().nullable(),
  skills: z.array(z.string()),
  walletAddress: z.string().nullable().default(null),
  walletLinkedAt: z.string().nullable().default(null),
  createdAt: z.string(),
});

export const linkWalletBody = z.strictObject({
  wallet: z.string().regex(/^0x[a-fA-F0-9]{40}$/, 'must be a valid 20-byte Ethereum address (0x + 40 hex)'),
  signature: z.string().regex(/^0x[a-fA-F0-9]{130}$/i, 'must be a valid 65-byte hex signature (0x + 130 hex)'),
  message: z.string().min(10).max(1000),
});

export const linkedWalletResponse = z.object({
  walletAddress: z.string().nullable(),
  walletLinkedAt: z.string().nullable(),
  challengeMessage: z.string().optional(),
});
