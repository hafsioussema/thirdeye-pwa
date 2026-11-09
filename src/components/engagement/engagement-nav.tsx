"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const COMPANY = [
  ["overview", "/app/engagement"],
  ["surveys", "/app/engagement/enquetes"],
  ["offers", "/app/engagement/offres"],
  ["sessions", "/app/engagement/seances"],
  ["analytics", "/app/engagement/analyse"],
  ["redeem", "/app/engagement/valider"],
] as const;
const FIELD = [
  ["overview", "/app/engagement"],
  ["redeem", "/app/engagement/valider"],
] as const;

/** The module's own navigation: the app menu has one "Engagement client" entry, the rest lives here. */
export function EngagementNav({ brand }: { brand: boolean }) {
  const t = useTranslations("Engagement.nav");
  const path = usePathname();
  const items = brand ? COMPANY : FIELD;
  return (
    <nav aria-label={t("label")} className="mx-auto mb-6 w-full max-w-6xl">
      <ul className="flex gap-2 overflow-x-auto pb-1">
        {items.map(([key, href]) => {
          const current = href === "/app/engagement" ? path === href : path.startsWith(href);
          return (
            <li key={key} className="shrink-0">
              <Link href={href} aria-current={current ? "page" : undefined} className={cn("inline-flex min-h-11 items-center rounded-pill border px-4 text-sm font-medium transition-colors", current ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted")}>
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
