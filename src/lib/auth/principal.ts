import { Types } from 'mongoose';
import { connectDb } from '../db';
import { Session } from '@/models/Session';
import { User } from '@/models/User';
import { STAFF_ROLES, type Role } from './roles';
import { verifyAccessToken } from './tokens';

/** The authenticated caller. Built from the DB on every request, never from the token alone. */
export interface Principal {
  id: string;
  email: string;
  role: Role;
  sessionId: string;
  /** false for a PROJECT_MANAGER / SALES_PROMOTER that no HR_MANAGER has hired yet. */
  isHired: boolean;
  /** true until an admin-created user replaces their temporary password. */
  mustChangePassword: boolean;
}

/**
 * Access token -> Principal, or null. The JWT is only a pointer to a session: we load the session and user
 * so logout, deactivation, role changes and hiring take effect immediately instead of after the token expires.
 */
export async function principalFromToken(token: string | undefined): Promise<Principal | null> {
  if (!token) return null;
  const claims = await verifyAccessToken(token);
  if (!claims || !Types.ObjectId.isValid(claims.sid) || !Types.ObjectId.isValid(claims.sub)) return null;

  await connectDb();
  const [session, user] = await Promise.all([Session.findById(claims.sid).lean(), User.findById(claims.sub).lean()]);
  if (!session || !user || String(session.userId) !== claims.sub || session.expiresAt <= new Date() || !user.isActive) return null;

  return {
    id: String(user._id),
    email: user.email,
    role: user.role,
    sessionId: String(session._id),
    isHired: !STAFF_ROLES.includes(user.role) || !!user.hiredAt,
    mustChangePassword: user.mustChangePassword,
  };
}
