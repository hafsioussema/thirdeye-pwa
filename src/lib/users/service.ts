import type { QueryFilter } from 'mongoose';
import { audit } from '../auth/audit';
import { hashPassword } from '../auth/password';
import type { Principal } from '../auth/principal';
import { STAFF_ROLES, type Role, Role as R } from '../auth/roles';
import { HttpError } from '../http/errors';
import { Session } from '@/models/Session';
import { User, type UserDoc, toPublicUser } from '@/models/User';

/**
 * THE data-layer scope rule: which users may this actor see or manage?
 * ADMIN: everyone. HR_MANAGER: only project managers and sales promoters.
 * Every query that touches "other users" must AND this in (never spread it: a user-supplied filter could override it).
 */
function scopeFor(actor: Principal): QueryFilter<UserDoc> {
  return actor.role === R.ADMIN ? {} : { role: { $in: STAFF_ROLES } };
}

/** Shared by self sign-up and admin creation. Callers decide which roles are allowed. */
export async function createUser(data: { email: string; name: string; role: Role; password: string; mustChangePassword?: boolean }) {
  try {
    const user = await User.create({
      email: data.email,
      name: data.name,
      role: data.role,
      mustChangePassword: data.mustChangePassword ?? false,
      passwordHash: await hashPassword(data.password),
    });
    return toPublicUser(user.toObject());
  } catch (e) {
    if ((e as { code?: number }).code === 11000) throw new HttpError(409, 'Email already in use');
    throw e;
  }
}

/** Admin creates an account with a temporary password the user must change on first login. */
export async function adminCreate(data: { email: string; name: string; role: Role; password: string }, actor: Principal) {
  const user = await createUser({ ...data, mustChangePassword: true });
  audit('user.created', { actorId: actor.id, userId: user.id, role: user.role });
  return user;
}

// Capped: add cursor pagination when a screen needs more than 100.
export async function listUsers(actor: Principal, q: { role?: Role; hired?: boolean }) {
  const filters: QueryFilter<UserDoc> = {};
  if (q.role) filters.role = q.role;
  if (q.hired !== undefined) filters.hiredAt = q.hired ? { $ne: null } : null;
  const users = await User.find({ $and: [scopeFor(actor), filters] }).sort({ createdAt: -1 }).limit(100).lean();
  return users.map(toPublicUser);
}

export async function me(actor: Principal) {
  return toPublicUser((await User.findById(actor.id).lean())!);
}

/** A user can only ever edit their own row; the id comes from the token, not the request. */
export async function updateProfile(actor: Principal, data: { name?: string; phone?: string; bio?: string; skills?: string[] }) {
  const user = await User.findByIdAndUpdate(actor.id, { $set: data }, { returnDocument: 'after', runValidators: true }).lean();
  return toPublicUser(user!);
}

/** HR_MANAGER turns an applicant (PROJECT_MANAGER / SALES_PROMOTER) into hired staff. */
export async function hire(id: string, actor: Principal) {
  const target = await User.findOne({ $and: [{ _id: id }, scopeFor(actor), { role: { $in: STAFF_ROLES } }] }).lean();
  if (!target) throw new HttpError(404, 'Not Found');
  if (!target.isActive) throw new HttpError(400, 'User is deactivated');
  if (target.hiredAt) throw new HttpError(409, 'Already hired');

  // Guarded by "not hired yet" so two concurrent hires can't both succeed.
  const { modifiedCount } = await User.updateOne({ _id: id, hiredAt: null }, { $set: { hiredAt: new Date(), hiredBy: actor.id } });
  if (!modifiedCount) throw new HttpError(409, 'Already hired');
  audit('user.hired', { actorId: actor.id, userId: id });
  return toPublicUser((await User.findById(id).lean())!);
}

/** Deactivating also deletes every session, so access is cut off immediately. */
export async function deactivate(id: string, actor: Principal) {
  if (id === actor.id) throw new HttpError(400, 'You cannot deactivate yourself');
  const target = await User.findOne({ $and: [{ _id: id }, scopeFor(actor)] }).lean();
  if (!target) throw new HttpError(404, 'Not Found');
  // isActive first: even if the session cleanup below failed, authentication already rejects the user.
  const user = await User.findByIdAndUpdate(id, { $set: { isActive: false } }, { returnDocument: 'after' }).lean();
  await Session.deleteMany({ userId: id });
  audit('user.deactivated', { actorId: actor.id, userId: id });
  return toPublicUser(user!);
}
