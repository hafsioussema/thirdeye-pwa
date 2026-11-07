import { Role } from "@/lib/auth/roles";

export type AppLocale = "fr" | "en";

/**
 * UI language of the signed-in area per role. The Project Manager (Team Leader) module, the Project Manager and the
 * Sales Promoter who works for them, is English (docs/team-leader-management/README.md, 6.3); every other role keeps
 * the French interface.
 */
const ENGLISH: ReadonlySet<Role> = new Set([Role.PROJECT_MANAGER, Role.SALES_PROMOTER]);
export const localeFor = (role: Role): AppLocale => (ENGLISH.has(role) ? "en" : "fr");
