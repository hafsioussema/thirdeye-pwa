"use client";

import { ArrowLeft, CircleDashed, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import type { MapStore } from "@/lib/teams/map";
import type { TeamMember } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { standsOf } from "./store-floor";
import { DirectionsLink, MemberRow, StoreCount } from "./store-list";

/**
 * The store plan's list: every stand of the store and who works on it that day, in the same order as on the plan.
 * It is the accessible equivalent of the plan (README 6.4); picking a stand here or on the plan highlights it in both.
 */
export function StorePlanPanel({ store, live, dayName, stand, onStand, onReplace, onClose }: {
  store: MapStore;
  live: boolean;
  dayName: string;
  stand: string | null;
  onStand: (key: string) => void;
  onReplace: (member: TeamMember) => void;
  onClose: () => void;
}) {
  const t = useTranslations("App.teams.map");
  const stands = React.useMemo(() => standsOf(store), [store]);
  const refs = React.useRef(new Map<string, HTMLLIElement>());

  // A stand tapped on the plan: bring its row into view inside the panel (never scroll the page away from the map).
  React.useEffect(() => {
    const item = stand ? refs.current.get(stand) : undefined;
    const box = item?.closest<HTMLElement>("[data-plan-scroll]");
    if (!item || !box || box.scrollHeight <= box.clientHeight) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ top: item.offsetTop - box.offsetTop - 8, behavior: smooth ? "smooth" : "auto" });
  }, [stand]);

  return (
    <section aria-labelledby="plan-title" className="grid content-start gap-3">
      <div className="flex items-start gap-2">
        <button type="button" onClick={onClose} aria-label={t("plan.back")} className="-ms-2 grid size-11 shrink-0 place-items-center rounded-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <div className="grid min-w-0 flex-1 gap-1 pt-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 id="plan-title" className="truncate font-semibold">{t("plan.title", { store: store.name })}</h2>
            <StoreCount store={store} live={live} />
          </div>
          <p className="text-sm text-muted-foreground">{t("plan.lead", { day: dayName, count: stands.length })}</p>
        </div>
      </div>

      {stands.length === 0 ? (
        <p className="rounded-md border border-dashed border-input p-4 text-sm text-muted-foreground">{t("plan.noStands")}</p>
      ) : (
        <ul className="grid gap-2">
          {stands.map((s) => {
            const picked = s.key === stand;
            return (
              <li
                key={s.key}
                ref={(el) => { if (el) refs.current.set(s.key, el); else refs.current.delete(s.key); }}
                className={cn("grid rounded-md border bg-card", picked ? "border-primary ring-1 ring-primary" : "border-border", !s.members.length && "border-dashed")}
              >
                <button
                  type="button"
                  aria-pressed={picked}
                  onClick={() => onStand(s.key)}
                  className="flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <MapPin className={cn("size-4 shrink-0", s.members.length ? "text-pop-strong" : "text-muted-foreground")} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate font-semibold">{s.place ?? t("plan.noPlace")}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{t("plan.showStand")}</span>
                </button>
                {s.members.length > 0 ? (
                  <ul className="divide-y divide-border border-t border-border px-3">
                    {s.members.map((m) => <MemberRow key={m.id} member={m} live={live} onReplace={() => onReplace(m)} />)}
                  </ul>
                ) : (
                  <p className="flex items-center gap-2 border-t border-dashed border-input px-3 py-2 text-sm text-muted-foreground">
                    <CircleDashed className="size-4 shrink-0" aria-hidden="true" />{t("plan.nobody", { day: dayName })}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{t("plan.estimated")}</p>
      <DirectionsLink store={store} />
    </section>
  );
}
