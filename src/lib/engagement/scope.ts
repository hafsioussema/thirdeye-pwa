import { Types } from 'mongoose';
import type { Principal } from '../auth/principal';
import { Role } from '../auth/roles';
import { HttpError } from '../http/errors';
import { EngagementAccess } from '@/models/EngagementAccess';
import { EngagementSession, type EngagementSessionDoc } from '@/models/EngagementSession';
import type { AccessPermission } from './constants';

/**
 * THE scope rules of this module.
 * - A brand (COMPANY) only ever reaches rows whose companyId is its own id. The owner always comes from the principal.
 * - Everybody else (promoters, project managers, a hypermarket) reaches a session only through an active, explicit
 *   EngagementAccess grant. Their role alone never opens anything.
 * - A row that is not yours answers exactly like a missing one (404).
 */
export const companyScope = (user: Principal) => ({ companyId: new Types.ObjectId(user.id) });
export const NOT_FOUND = () => new HttpError(404, 'Not Found');
export const isBrand = (user: Principal) => user.role === Role.COMPANY;

export const oid = (id: string) => new Types.ObjectId(id);
export const validId = (id: string) => /^[a-f\d]{24}$/i.test(id);

export interface SessionAccess {
  session: EngagementSessionDoc;
  mode: 'owner' | 'grant';
  permissions: AccessPermission[];
}

/**
 * The session the caller may use, or 404. `need`: 'owner' = only the brand; a permission = the brand or a grant that has it.
 * A hypermarket grant is re-checked against the stand's venue every time: it can only ever serve its own store.
 */
export async function sessionFor(user: Principal, id: string, need: 'owner' | AccessPermission): Promise<SessionAccess> {
  if (!validId(id)) throw NOT_FOUND();
  if (isBrand(user)) {
    const session = await EngagementSession.findOne({ $and: [{ _id: id }, companyScope(user)] }).lean();
    if (!session) throw NOT_FOUND();
    return { session, mode: 'owner', permissions: ['operate', 'redeem'] };
  }
  if (need === 'owner') throw NOT_FOUND();
  const grant = await EngagementAccess.findOne({ sessionId: id, userId: user.id, revokedAt: null }).lean();
  if (!grant || !grant.permissions.includes(need)) throw NOT_FOUND();
  const session = await EngagementSession.findOne({ _id: id, companyId: grant.companyId }).lean();
  if (!session) throw NOT_FOUND();
  if (user.role === Role.HYPERMARKET && session.stand.hypermarketId !== user.id) throw NOT_FOUND();
  return { session, mode: 'grant', permissions: grant.permissions };
}

/** Ids of the sessions a non-brand user holds an active grant on (optionally with a given permission). */
export async function grantedSessionIds(user: Principal, need?: AccessPermission): Promise<Types.ObjectId[]> {
  const grants = await EngagementAccess.find({ userId: user.id, revokedAt: null, ...(need && { permissions: need }) }).select('sessionId').lean();
  return grants.map((g) => g.sessionId);
}
