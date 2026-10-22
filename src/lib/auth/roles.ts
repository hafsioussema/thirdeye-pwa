export const Role = {
  ADMIN: 'ADMIN',
  HYPERMARKET: 'HYPERMARKET',
  COMPANY: 'COMPANY',
  PROJECT_MANAGER: 'PROJECT_MANAGER',
  SALES_PROMOTER: 'SALES_PROMOTER',
  HR_MANAGER: 'HR_MANAGER',
} as const;
export type Role = (typeof Role)[keyof typeof Role];
export const ROLES = Object.values(Role) as [Role, ...Role[]];

/** Field staff, managed by HR_MANAGER. */
export const STAFF_ROLES: Role[] = [Role.PROJECT_MANAGER, Role.SALES_PROMOTER];

/** Staff roles that start as applicants and only get business access once an HR_MANAGER hires them. Sales promoters get in straight away. */
export const HIRE_ROLES: Role[] = [Role.PROJECT_MANAGER];

/** Hired staff: sales promoters always, others once an HR_MANAGER set `hiredAt`. Works on users created before promoters stopped waiting. */
export const isHiredUser = (u: { role: Role; hiredAt?: Date | null }) => !HIRE_ROLES.includes(u.role) || !!u.hiredAt;

/** Mongo filter matching `isHiredUser`. */
export const HIRED_FILTER = { $or: [{ role: { $nin: HIRE_ROLES } }, { hiredAt: { $ne: null } }] };

/** Roles anyone may register as via POST /api/auth/register. Anything else must be created by an ADMIN. */
export const SELF_SIGNUP_ROLES = [Role.COMPANY, Role.PROJECT_MANAGER, Role.SALES_PROMOTER] as const;

/** Roles an ADMIN may create via POST /api/users. */
export const ADMIN_CREATABLE_ROLES = [Role.ADMIN, Role.HYPERMARKET, Role.HR_MANAGER] as const;
