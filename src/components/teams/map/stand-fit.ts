// Who fits a stand: promoter skills that match what the stand is about (its model, its department, its own words).
// "Telecom" fits a phone bar or a "Telecom corner", "Tasting" a dairy or snacks stand, "Beauty" a beauty stand.
// Free text both sides (skills are typed in profiles, stand names by PMs), so matching is by words. No React here.
import type { StandTemplate } from "@/lib/stores/schemas";
import { type Department, departmentOf } from "./walk/interior";

const BY_TEMPLATE: Partial<Record<StandTemplate, string[]>> = {
  telecom: ["telecom", "phone", "mobile", "sales"],
  endcap: ["stand setup", "inventory", "merchandising"],
  popup: ["stand setup", "sales"],
};

const BY_DEPARTMENT: Partial<Record<Department, string[]>> = {
  fresh: ["tasting"],
  drinks: ["tasting"],
  bakery: ["tasting"],
  dairy: ["tasting"],
  snacks: ["tasting", "kids"],
  breakfast: ["tasting"],
  frozen: ["tasting"],
  beauty: ["beauty", "cosmetic", "makeup"],
  telecom: ["telecom", "phone", "sales"],
  baby: ["kids", "baby"],
};

/** What a stand is about, as lower-case words and phrases. */
export function standTopics(s: { name: string | null; template?: StandTemplate | null; tagline?: string | null }): string[] {
  const words = `${s.name ?? ""} ${s.tagline ?? ""}`.toLowerCase();
  const dept = departmentOf(words);
  return [...new Set([...(s.template ? (BY_TEMPLATE[s.template] ?? []) : []), ...(dept ? (BY_DEPARTMENT[dept] ?? []) : []), ...words.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3)])];
}

/** The promoter's skills that fit the stand ("Sales pitch" fits "sales"; "Telecom" fits a "Telecom corner"). */
export function fitSkills(skills: string[], topics: string[]): string[] {
  return skills.filter((skill) => {
    const s = skill.toLowerCase().trim();
    return s.length > 2 && topics.some((t) => s === t || s.includes(t) || (t.length > 4 && t.includes(s)));
  });
}
