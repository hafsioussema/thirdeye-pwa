import type { QueryFilter } from 'mongoose';
import { Types } from 'mongoose';
import type { Principal } from '@/lib/auth/principal';
import { STAFF_ROLES, Role } from '@/lib/auth/roles';
import { User, type UserDoc } from '@/models/User';

/**
 * Returns the User query scope used before loading a professional profile.
 * The PROJECT_MANAGER branch for applications to their offers or team members
 * will be added in T4/T5; T2 exposes profile reads to ADMIN and HR_MANAGER only.
 */
export function profileScopeFor(actor: Principal): QueryFilter<UserDoc> {
  return actor.role === Role.ADMIN ? {} : { role: { $in: STAFF_ROLES } };
}

/**
 * Contact is visible to the current T2 readers after the target is found inside
 * the same scope. The PROJECT_MANAGER relation branch is deferred to T4/T5.
 */
export async function revealContactFor(actor: Principal, targetId: string) {
  if (!Types.ObjectId.isValid(targetId)) return false;
  return Boolean(await User.exists({ $and: [{ _id: targetId }, profileScopeFor(actor)] }));
}
