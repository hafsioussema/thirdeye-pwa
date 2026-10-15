import { Role } from "@/lib/auth/roles";

export type AppLocale = "fr" | "en";

/**
 * UI language of the signed-in area per role. The Project Manager (Team Leader) module is English
 * (docs/team-leader-management/README.md, 6.3); every other role keeps the French interface.
 */
export const localeFor = (role: Role): AppLocale => (role === Role.PROJECT_MANAGER ? "en" : "fr");
