import type { Types } from 'mongoose';
import { audit } from '../auth/audit';
import type { Principal } from '../auth/principal';
import { isHiredUser, Role } from '../auth/roles';
import { HttpError } from '../http/errors';
import { EngagementAccess } from '@/models/EngagementAccess';
import { User } from '@/models/User';
import { type AccessPermission, LIMITS } from './constants';
import { companyScope, NOT_FOUND, oid, sessionFor, validId } from './scope';

/**
 * Who may be given access, per permission. The brand never browses a user directory: it types the e-mail of the person
 * it works with, and the answer is the same for "no such account" and "account not eligible" so the form cannot be used
 * to probe which e-mails exist.
 *   operate: a hired sales promoter or project manager.
 *   redeem:  the same, or the hypermarket that owns the stand's store (never another hypermarket).
 */
const NOT_ELIGIBLE = () => new HttpError(404, 'No eligible account with this e-mail', 'ACCOUNT_NOT_ELIGIBLE');

export async function findEligibleUser(email: string, permissions: AccessPermission[], session?: { stand: { hypermarketId: string } }) {
  const user = await User.findOne({ email: email.trim().toLowerCase(), isActive: true }).lean();
  if (!user || user.mustChangePassword) throw NOT_ELIGIBLE();
  const staff = (user.role === Role.SALES_PROMOTER || user.role === Role.PROJECT_MANAGER) && isHiredUser(user);
  const venue = user.role === Role.HYPERMARKET && !!session && String(user._id) === session.stand.hypermarketId && !permissions.includes('operate');
  if (!staff && !venue) throw NOT_ELIGIBLE();
  return user;
}

export interface GrantView {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  permissions: AccessPermission[];
  revokedAt: string | null;
}

export async function listGrants(user: Principal, sessionId: string): Promise<GrantView[]> {
  const { session } = await sessionFor(user, sessionId, 'owner');
  const rows = await EngagementAccess.find({ $and: [{ sessionId: session._id }, companyScope(user)] }).sort({ createdAt: 1 }).lean();
  const users = await User.find({ _id: { $in: rows.map((r) => r.userId) } }).select('name email role').lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  return rows.map((r) => {
    const u = byId.get(String(r.userId));
    return { id: String(r._id), userId: String(r.userId), name: u?.name ?? '', email: u?.email ?? '', role: u?.role ?? '', permissions: r.permissions, revokedAt: r.revokedAt?.toISOString() ?? null };
  });
}

/** Grants (or updates the grant of) the account with this e-mail on a session of the caller. */
export async function addGrant(user: Principal, sessionId: string, b: { email: string; permissions: AccessPermission[] }) {
  const { session } = await sessionFor(user, sessionId, 'owner');
  if (session.status === 'archived') throw new HttpError(409, 'The session is archived', 'SESSION_ARCHIVED');
  const target = await findEligibleUser(b.email, b.permissions, session);
  const active = await EngagementAccess.countDocuments({ sessionId: session._id, revokedAt: null });
  const mine = await EngagementAccess.findOne({ sessionId: session._id, userId: target._id }).lean();
  if (!mine && active >= LIMITS.grants) throw new HttpError(409, `At most ${LIMITS.grants} people per session`, 'GRANT_LIMIT');
  // A grant for the session's own promoter must keep the right to operate.
  const permissions = String(target._id) === String(session.promoterId) ? [...new Set([...b.permissions, 'operate' as const])] : b.permissions;
  await EngagementAccess.updateOne(
    { sessionId: session._id, userId: target._id },
    { $set: { permissions, revokedAt: null, grantedBy: oid(user.id), companyId: session.companyId } },
    { upsert: true },
  );
  audit('engagement.access.grant', { actorId: user.id, sessionId, userId: String(target._id), permissions });
  return (await listGrants(user, sessionId)).find((g) => g.userId === String(target._id))!;
}

export async function revokeGrant(user: Principal, sessionId: string, grantId: string) {
  const { session } = await sessionFor(user, sessionId, 'owner');
  if (!validId(grantId)) throw NOT_FOUND();
  const grant = await EngagementAccess.findOne({ $and: [{ _id: grantId, sessionId: session._id }, companyScope(user)] }).lean();
  if (!grant) throw NOT_FOUND();
  if (String(grant.userId) === String(session.promoterId)) throw new HttpError(409, 'The assigned promoter keeps access: change the promoter instead', 'GRANT_PROMOTER');
  await EngagementAccess.updateOne({ _id: grant._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  audit('engagement.access.revoke', { actorId: user.id, sessionId, userId: String(grant.userId) });
}

/** Used when a session is created: the promoter always holds `operate` (+ `redeem`, they hand coupons out on site). */
export async function grantPromoter(session: { _id: Types.ObjectId; companyId: Types.ObjectId }, promoterId: Types.ObjectId, grantedBy: string) {
  await EngagementAccess.updateOne(
    { sessionId: session._id, userId: promoterId },
    { $set: { permissions: ['operate', 'redeem'], revokedAt: null, grantedBy: oid(grantedBy), companyId: session.companyId } },
    { upsert: true },
  );
}
