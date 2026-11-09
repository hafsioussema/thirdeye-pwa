import "server-only";
import { headers } from "next/headers";
import type { Role } from "@/lib/auth/roles";
import { type AppLocale, localeForUser } from "./locale";

/**
 * The signed-in user's UI language on the server (see localeForUser): pages under /app pass it to getTranslations,
 * and the /app layout gives the same one to client components. Reads the request headers, so only for per-user pages.
 */
export async function userLocale(role: Role): Promise<AppLocale> {
  return localeForUser(role, (await headers()).get("accept-language"));
}
