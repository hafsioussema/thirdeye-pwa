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

/**
 * Logged-in user or redirect to /connexion (the login page tries the refresh cookie when it sees `next`).
 * Restricted accounts are sent to the page that lets them out: temporary password -> change it, applicant -> profile.
 * Pass allowRestricted on those pages themselves.
 */
export async function requireUser(opts: { allowRestricted?: boolean; next?: string } = {}): Promise<Principal> {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion${opts.next ? `?next=${encodeURIComponent(opts.next)}` : ''}`);
  if (!opts.allowRestricted) {
    if (user.mustChangePassword) redirect('/changer-mot-de-passe');
    if (!user.isHired) redirect('/profil');
  }
  return user;
}

/** Like requireUser, plus a role check. A wrong role gets a 404 so protected pages don't reveal themselves. */
export async function requireRole(roles: readonly Role[], opts: { allowRestricted?: boolean; next?: string } = {}): Promise<Principal> {
  const user = await requireUser(opts);
  if (!roles.includes(user.role)) notFound();
  return user;
}
