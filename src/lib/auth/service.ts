import { Types } from 'mongoose';
import { Session } from '@/models/Session';
import { User, type UserDoc } from '@/models/User';
import { HttpError } from '../http/errors';
import { env } from '../env';
import { createUser } from '../users/service';
import { audit } from './audit';
import { dummyHash, hashPassword, verifyPassword } from './password';
import type { Principal } from './principal';
import type { Role } from './roles';
import { newRefreshToken, sha256, signAccessToken } from './tokens';

const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 15 * 60_000;
const DAY_MS = 86_400_000;

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

/** What the route needs to answer: JSON body + the two cookies. */
export interface Issued {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  expiresIn: number;
  user: { id: string; email: string; name: string; role: Role; hiredAt: Date | null; mustChangePassword: boolean };
}

const unauthorized = () => new HttpError(401, 'Unauthorized');
const slideExpiry = (absoluteExpiresAt: Date) =>
  new Date(Math.min(Date.now() + env().refreshIdleDays * DAY_MS, absoluteExpiresAt.getTime()));

/** Public sign-up (the role allowlist is enforced by registerBody). Logs the new user straight in. */
export async function register(input: { email: string; name: string; password: string; role: Role }, meta: ClientMeta) {
  const user = await createUser(input);
  audit('user.registered', { userId: user.id, role: user.role, ...meta });
  return login(input.email, input.password, meta);
}

export async function login(email: string, password: string, meta: ClientMeta): Promise<Issued> {
  const user = await User.findOne({ email }).select('+passwordHash').lean();
  const usable = !!user && user.isActive && !(user.lockedUntil && user.lockedUntil > new Date());

  // Always burn one hash verification so unknown/locked/inactive/wrong-password look identical (timing too).
  const ok = await verifyPassword(password, usable ? user.passwordHash! : await dummyHash());

  if (!usable || !ok) {
    if (usable) await recordFailedLogin(user._id);
    audit('login.failed', {
      email,
      userId: user && String(user._id),
      reason: !user ? 'unknown_user' : !usable ? 'locked_or_inactive' : 'bad_password',
      ...meta,
    });
    throw new HttpError(401, 'Invalid credentials');
  }

  if (user.failedLogins || user.lockedUntil) {
    await User.updateOne({ _id: user._id }, { $set: { failedLogins: 0 }, $unset: { lockedUntil: 1 } });
  }
  const session = await createSession(user._id, meta);
  audit('login.success', { userId: String(user._id), role: user.role, sessionId: String(session.id), ...meta });
  return issue(user, session.id, session.refreshToken, session.expiresAt);
}

/** Rotating refresh. Each token works once; replaying an old one kills the session. */
export async function refresh(token: string | undefined, meta: ClientMeta): Promise<Issued> {
  if (!token) throw unauthorized();
  const hash = sha256(token);
  const session = await Session.findOne({ tokenHash: hash }).lean();

  if (!session) {
    const replayed = await Session.findOne({ prevTokenHash: hash }).lean();
    if (replayed) {
      await Session.deleteOne({ _id: replayed._id });
      audit('refresh.reuse_detected', { userId: String(replayed.userId), sessionId: String(replayed._id), ...meta });
    }
    throw unauthorized();
  }

  const user = await User.findById(session.userId).lean();
  if (session.expiresAt <= new Date() || !user?.isActive) {
    await Session.deleteOne({ _id: session._id });
    audit('refresh.denied', { userId: String(session.userId), reason: 'expired_or_inactive', ...meta });
    throw unauthorized();
  }

  const next = newRefreshToken();
  const expiresAt = slideExpiry(session.absoluteExpiresAt);
  // Compare-and-swap on the old hash: of two concurrent refreshes with the same token, only one wins.
  const { matchedCount } = await Session.updateOne(
    { _id: session._id, tokenHash: hash },
    { $set: { tokenHash: sha256(next), prevTokenHash: hash, expiresAt, lastUsedAt: new Date(), ...meta } },
  );
  if (!matchedCount) throw unauthorized();

  audit('refresh.success', { userId: String(user._id), sessionId: String(session._id), ...meta });
  return issue(user, session._id, next, expiresAt);
}

/** Idempotent: unknown/expired tokens are simply a no-op. */
export async function logout(token: string | undefined) {
  if (!token) return;
  const hash = sha256(token);
  const { deletedCount } = await Session.deleteMany({ $or: [{ tokenHash: hash }, { prevTokenHash: hash }] });
  if (deletedCount) audit('logout', {});
}

export async function logoutAll(principal: Principal) {
  await Session.deleteMany({ userId: principal.id });
  audit('logout.all', { userId: principal.id });
}

/** Changes the password and signs out every *other* device. */
export async function changePassword(principal: Principal, currentPassword: string, newPassword: string) {
  const user = await User.findById(principal.id).select('+passwordHash').lean();
  if (!user || !(await verifyPassword(currentPassword, user.passwordHash!))) {
    audit('password.change_failed', { userId: principal.id });
    // 400, not 401: the client would treat 401 as an expired session
    throw new HttpError(400, 'Current password is incorrect');
  }
  await User.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(newPassword), mustChangePassword: false } });
  await Session.deleteMany({ userId: user._id, _id: { $ne: new Types.ObjectId(principal.sessionId) } });
  audit('password.changed', { userId: principal.id });
}

async function recordFailedLogin(userId: Types.ObjectId) {
  const updated = await User.findOneAndUpdate({ _id: userId }, { $inc: { failedLogins: 1 } }, { returnDocument: 'after', projection: { failedLogins: 1 } });
  if (updated && updated.failedLogins >= MAX_FAILED_LOGINS) {
    await User.updateOne({ _id: userId }, { $set: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) } });
    audit('login.locked', { userId: String(userId) });
  }
}

async function createSession(userId: Types.ObjectId, meta: ClientMeta) {
  const refreshToken = newRefreshToken();
  const absoluteExpiresAt = new Date(Date.now() + env().refreshAbsoluteDays * DAY_MS);
  const session = await Session.create({
    userId,
    tokenHash: sha256(refreshToken),
    expiresAt: slideExpiry(absoluteExpiresAt),
    absoluteExpiresAt,
    ...meta,
  });
  return { id: session._id, expiresAt: session.expiresAt, refreshToken };
}

async function issue(user: UserDoc, sessionId: Types.ObjectId, refreshToken: string, refreshExpiresAt: Date): Promise<Issued> {
  const accessToken = await signAccessToken(String(user._id), String(sessionId));
  return {
    accessToken,
    refreshToken,
    refreshExpiresAt,
    expiresIn: env().accessTtlSeconds,
    user: {
      id: String(user._id),
      email: user.email,
      name: user.name,
      role: user.role,
      hiredAt: user.hiredAt ?? null,
      mustChangePassword: user.mustChangePassword,
    },
  };
}
