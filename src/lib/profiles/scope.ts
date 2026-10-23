import type { QueryFilter } from 'mongoose';
import { Types } from 'mongoose';
import type { Principal } from '@/lib/auth/principal';
import { STAFF_ROLES, Role } from '@/lib/auth/roles';
import { User, type UserDoc } from '@/models/User';

/**
 * Returns the User query scope used before loading a professional profile.
 * PROJECT_MANAGER sees candidates who applied to their offers (status !== WITHDRAWN) and every active sales promoter,
 * since any of them can be added to their team (contact details stay hidden, see revealContactFor).
 * ADMIN sees all, HR_MANAGER sees staff roles only.
 */
export async function profileScopeFor(actor: Principal): Promise<QueryFilter<UserDoc>> {
  if (actor.role === Role.ADMIN) return {};
  if (actor.role === Role.HR_MANAGER) return { role: { $in: STAFF_ROLES } };

  if (actor.role === Role.PROJECT_MANAGER) {
    // PM can see ONLY candidates who applied to their offers (not withdrawn)
    const { Application } = await import('@/models/Application');
    const { ApplicationStatus } = await import('@/models/Application');

    // Use distinct to get unique applicantIds directly from applications
    // Filter: offerId in (PM's offers) AND status != WITHDRAWN
    // This uses the compound index (offerId, status, applicantId)
    const applicantIds = await Application.distinct('applicantId', {
      offerId: { $in: await getPMOfferIds(actor.id) },
      status: { $ne: ApplicationStatus.WITHDRAWN },
    });

    const promoters = { role: Role.SALES_PROMOTER, isActive: true };
    return applicantIds.length ? { $or: [{ _id: { $in: applicantIds } }, promoters] } : promoters;
  }

  // Default: only staff
  return { role: { $in: STAFF_ROLES } };
}

/**
 * Helper to get PM's offer IDs with caching in the same query
 */
async function getPMOfferIds(pmId: string): Promise<Types.ObjectId[]> {
  const { JobOffer } = await import('@/models/JobOffer');
  const offers = await JobOffer.find({ ownerId: pmId }).select({ _id: 1 }).lean();
  return offers.map((o) => o._id);
}

/**
 * Contact is visible if the target is within the actor's profile scope
 * AND for PROJECT_MANAGER, only when the application status is ACCEPTED or the promoter is on their team now
 * (a planned or running assignment, same rule as the team list's phone).
 */
export async function revealContactFor(actor: Principal, targetId: string): Promise<boolean> {
  if (!Types.ObjectId.isValid(targetId)) return false;

  // Admin and HR see all contacts in their scope
  if (actor.role === Role.ADMIN || actor.role === Role.HR_MANAGER) {
    const scope = await profileScopeFor(actor);
    return Boolean(await User.exists({ $and: [{ _id: targetId }, scope] }));
  }

  // For PROJECT_MANAGER: contact visible only if application is ACCEPTED
  if (actor.role === Role.PROJECT_MANAGER) {
    const { Application } = await import('@/models/Application');
    const { ApplicationStatus } = await import('@/models/Application');

    const { TeamAssignment } = await import('@/models/TeamAssignment');
    const today = new Date(new Date().toISOString().slice(0, 10));
    const onTeam = await TeamAssignment.exists({ projectManagerId: actor.id, promoterId: targetId, cancelledAt: null, endedAt: null, endsAt: { $gte: today } });
    if (onTeam) return true;

    const offerIds = await getPMOfferIds(actor.id);
    if (offerIds.length === 0) return false;

    // Check if there's an ACCEPTED application from this candidate to PM's offers
    const acceptedApp = await Application.exists({
      offerId: { $in: offerIds },
      applicantId: targetId,
      status: ApplicationStatus.ACCEPTED,
    });

    return Boolean(acceptedApp);
  }

  return false;
}
