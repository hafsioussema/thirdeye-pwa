import { Role } from "@/lib/auth/roles";

export type AppLocale = "fr" | "en";

/**
 * UI language of the signed-in area per role. The Project Manager (Team Leader) module, the Project Manager and the
 * Sales Promoter who works for them, is English (docs/team-leader-management/README.md, 6.3); every other role keeps
 * the French interface.
 */
const ENGLISH: ReadonlySet<Role> = new Set([Role.PROJECT_MANAGER, Role.SALES_PROMOTER]);
export const localeFor = (role: Role): AppLocale => (ENGLISH.has(role) ? "en" : "fr");

/**
 * Roles whose interface follows the device's language (the browser sends it as Accept-Language, from the system
 * settings): the brand (Campaigns, Finance) and the hypermarket (spaces, bookings). English when the preferred
 * language is English, French otherwise.
 */
const SYSTEM_LANGUAGE: ReadonlySet<Role> = new Set([Role.COMPANY, Role.HYPERMARKET]);

/** "en-US,en;q=0.9,fr;q=0.8" -> "en". The first language listed between fr and en wins; anything else -> fr. */
export function localeFromAcceptLanguage(header: string | null | undefined): AppLocale {
  const tags = (header ?? "")
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().toLowerCase().split(";");
      const q = Number(params.find((p) => p.trim().startsWith("q="))?.split("=")[1] ?? 1);
      return { lang: tag.split("-")[0], q: Number.isFinite(q) ? q : 0 };
    })
    .filter((t) => t.lang === "en" || t.lang === "fr")
    .sort((a, b) => b.q - a.q);
  return tags[0]?.lang === "en" ? "en" : "fr";
}

/** The locale of a signed-in user: fixed by role, or the device's language for the brand and the hypermarket. */
export const localeForUser = (role: Role, acceptLanguage: string | null | undefined): AppLocale =>
  SYSTEM_LANGUAGE.has(role) ? localeFromAcceptLanguage(acceptLanguage) : localeFor(role);
