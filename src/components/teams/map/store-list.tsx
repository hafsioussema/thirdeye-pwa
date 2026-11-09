"use client";

import { Ban, Box, CalendarClock, CircleCheck, MapPin, MapPinOff, Navigation, Phone, ScanEye, Store, TriangleAlert, UserRoundSearch } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { MapStore } from "@/lib/teams/map";
import type { TeamMember } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { formatDay, initials } from "../format";
import { PresenceBadge } from "../presence-badge";
import { RemoveStore } from "./remove-store";

/** "2 on duty" today, "2 working" on another day, "Needs cover": an icon and a word, never colour alone. */
export function StoreCount({ store, live }: { store: MapStore; live: boolean }) {
  const t = useTranslations("App.teams.map");
  const count = store.members.length;
  // Today: someone whose shift started without a check-in (or who said they can't come) comes first.
  const notIn = live ? store.members.filter((m) => m.today?.presence === "missing").length : 0;
  if (notIn) return <Badge tone="danger" icon={<TriangleAlert />}>{t("notCheckedIn", { count: notIn })}</Badge>;
  if (store.uncovered) return <Badge tone="warning" icon={<TriangleAlert />}>{t("needsCover")}</Badge>;
  if (!count) return <Badge tone="neutral" icon={<Store />}>{t("noPromoter")}</Badge>;
  return live
    ? <Badge tone="success" icon={<CircleCheck />}>{t("onDuty", { count })}</Badge>
    : <Badge tone="info" icon={<CalendarClock />}>{t("working", { count })}</Badge>;
}

/** Opens the phone's maps app (or Google Maps on desktop) with the store as destination. Only coordinates are sent. */
export function DirectionsLink({ store }: { store: MapStore }) {
  const t = useTranslations("App.teams.map");
  return (
    <Button asChild variant="outline" size="sm">
      <a href={`https://www.google.com/maps/dir/?api=1&destination=${store.lat},${store.lng}`} target="_blank" rel="noopener noreferrer">
        <Navigation />{t("directions")}<span className="sr-only">: {store.name}</span>
      </a>
    </Button>
  );
}

/** Why a store needs cover, and the button that starts finding it. */
export function CoverHint({ store, onCover }: { store: MapStore; onCover: () => void }) {
  const t = useTranslations("App.teams.map");
  return (
    <div className="grid justify-items-start gap-2">
      <p className="text-sm text-muted-foreground">{store.members.length ? t("inactiveHint") : t("gapHint")}</p>
      {!store.members.length && (
        <Button size="sm" onClick={onCover}><UserRoundSearch />{t("findCover")}<span className="sr-only">: {store.name}</span></Button>
      )}
    </div>
  );
}

export function MemberRow({ member: m, live, onReplace }: { member: TeamMember; live: boolean; onReplace?: () => void }) {
  const t = useTranslations("App.teams");
  return (
    <li className="flex items-center gap-3 py-2">
      <span
        aria-hidden="true"
        className={cn("grid size-10 shrink-0 place-items-center rounded-pill text-sm font-bold", live ? "bg-success-soft text-success" : "bg-info-soft text-info")}
      >
        {initials(m.promoter.name)}
      </span>
      <span className="grid min-w-0 flex-1">
        <span className="truncate font-semibold">{m.promoter.name}</span>
        <span className="truncate text-sm text-muted-foreground">
          {t("period", { from: formatDay(m.startsAt), to: formatDay(m.endsAt) })}
          {m.place ? ` · ${m.place}` : ""}
        </span>
        {!m.promoter.isActive && <Badge tone="danger" icon={<Ban />} className="mt-1 justify-self-start">{t("status.inactive")}</Badge>}
        {live && m.today && (
          <span className="mt-1 justify-self-start">
            <PresenceBadge presence={m.today.presence} label={t(`map.presence.${m.today.presence}`, { time: m.today.time ?? m.shift?.from ?? "", minutes: m.today.lateMin })} />
          </span>
        )}
      </span>
      {onReplace && (
        <Button variant={m.promoter.isActive ? "ghost" : "outline"} size="sm" className="shrink-0" onClick={onReplace}>
          {t("map.replace")}<span className="sr-only">: {m.promoter.name}</span>
        </Button>
      )}
      {m.promoter.phone && (
        <Button asChild variant="ghost" size="icon">
          <a href={`tel:${m.promoter.phone.replace(/\s+/g, "")}`} aria-label={t("call", { name: m.promoter.name })}><Phone /></a>
        </Button>
      )}
    </li>
  );
}

/** The accessible equivalent of the map: every store and promoter on it for the chosen day, plus those without a pin. */
export function StoreList({ stores, unpinned, selected, onSelect, onCover, onInside, live, empty, className }: {
  stores: MapStore[];
  unpinned: TeamMember[];
  selected: string | null;
  onSelect: (key: string) => void;
  /** Find cover for a store (a gap) or replace one of its promoters. */
  onCover: (key: string, member: TeamMember | null) => void;
  /** Open the store plan: its stands and who works on each. */
  onInside: (key: string) => void;
  live: boolean;
  /** Shown when nobody works on the chosen day. */
  empty: string;
  className?: string;
}) {
  const t = useTranslations("App.teams.map");
  const refs = React.useRef(new Map<string, HTMLLIElement>());
  const box = React.useRef<HTMLDivElement>(null);

  // Bring the chosen store into view inside the list only (scrollIntoView would also scroll the page away from the map).
  React.useEffect(() => {
    const list = box.current;
    const item = selected ? refs.current.get(selected) : undefined;
    if (!list || !item || list.scrollHeight <= list.clientHeight) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ top: item.offsetTop - 8, behavior: smooth ? "smooth" : "auto" });
  }, [selected]);

  return (
    <div ref={box} className={cn("relative grid content-start gap-4 lg:max-h-[calc(100dvh-16rem)] lg:overflow-y-auto lg:pe-1", className)}>
      {stores.length === 0 && unpinned.length === 0 && (
        <p className="rounded-lg border border-dashed border-input bg-card p-6 text-muted-foreground">{empty}</p>
      )}

      {stores.length > 0 && (
        <section aria-labelledby="map-stores" className="grid gap-3">
          <h2 id="map-stores" className="text-lg font-semibold">{t("stores")}</h2>
          <ul className="grid gap-3">
            {stores.map((s) => (
              <li
                key={s.key}
                ref={(el) => { if (el) refs.current.set(s.key, el); else refs.current.delete(s.key); }}
                className={cn("grid gap-2 rounded-lg border bg-card p-4 transition-colors", s.key === selected ? "border-primary ring-1 ring-primary" : "border-border")}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{s.name}</h3>
                  <div className="flex flex-wrap justify-end gap-1">
                    {s.catalog?.scan && <Badge tone="info" icon={<Box />}>{t("scanned")}</Badge>}
                    <StoreCount store={s} live={live} />
                  </div>
                </div>
                {s.uncovered && <CoverHint store={s} onCover={() => onCover(s.key, null)} />}
                {s.members.length > 0 && (
                  <ul className="divide-y divide-border">{s.members.map((m) => <MemberRow key={m.id} member={m} live={live} onReplace={() => onCover(s.key, m)} />)}</ul>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => onSelect(s.key)} aria-pressed={s.key === selected}>
                    <MapPin />{t("showOnMap")}<span className="sr-only">: {s.name}</span>
                  </Button>
                  {(s.members.length > 0 || s.catalog) && (
                    <Button variant="outline" size="sm" onClick={() => onInside(s.key)}>
                      <ScanEye />{t("plan.seeInside")}<span className="sr-only">: {s.name}</span>
                    </Button>
                  )}
                  <DirectionsLink store={s} />
                </div>
                <RemoveStore store={s} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {unpinned.length > 0 && (
        <section aria-labelledby="map-unpinned" className="grid gap-2 rounded-lg border border-dashed border-input bg-card p-4">
          <h2 id="map-unpinned" className="flex items-center gap-2 font-semibold"><MapPinOff className="size-5 text-muted-foreground" aria-hidden="true" />{t("noPin")}</h2>
          <p className="text-sm text-muted-foreground">{t("noPinHint")}</p>
          <ul className="divide-y divide-border">{unpinned.map((m) => <MemberRow key={m.id} member={m} live={live} />)}</ul>
        </section>
      )}
    </div>
  );
}
