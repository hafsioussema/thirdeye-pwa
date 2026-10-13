import 'server-only';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { ACCESS_COOKIE } from './cookies';
import { type Principal, principalFromToken } from './principal';
import type { Role } from './roles';

/**
 * Helpers for Server Components, layouts and Server Actions. Same rules as API routes (see docs/AUTH.md).
 * They read cookies, so call them inside <Suspense> (Cache Components) and never wrap them in `use cache`:
 * a cached user would survive logout/deactivation.
 */
export async function getCurrentUser(): Promise<Principal | null> {
  return principalFromToken((await cookies()).get(ACCESS_COOKIE)?.value);
}

/** Logged-in user or redirect to /login. Restricted accounts (applicant, temporary password) get a 404 unless allowRestricted. */
export async function requireUser(opts: { allowRestricted?: boolean } = {}): Promise<Principal> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (!opts.allowRestricted && (user.mustChangePassword || !user.isHired)) notFound();
  return user;
}

/** Like requireUser, plus a role check. A wrong role gets a 404 so protected pages don't reveal themselves. */
export async function requireRole(roles: readonly Role[], opts: { allowRestricted?: boolean } = {}): Promise<Principal> {
  const user = await requireUser(opts);
  if (!roles.includes(user.role)) notFound();
  return user;
}
