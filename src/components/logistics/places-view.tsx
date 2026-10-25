"use client";

import { Archive, ChevronRight, List, Map as MapIcon, MapPin } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Card } from "@/components/ui/card";
import { PLACE_KINDS, type Place } from "@/lib/logistics/schemas";
import type { MapPlace } from "./map/places-map";
import { ListTools, plain } from "./inputs";
import { LLink, useLogisticsNav } from "./nav";
import { PlaceDialog } from "./place-dialog";
import { ArchivePlaceButton } from "./place-form";
import { useOnline } from "./use-offline";
import { useStored } from "./use-stored";

const PlacesMap = dynamic(() => import("./map/places-map"), { ssr: false, loading: () => <div className="absolute inset-0 animate-pulse bg-muted" /> });

const VIEWS = ["list", "map"] as const;

/** Depots and sites as a list (the default, and the accessible equivalent) or on a map. The choice is remembered; offline the map tiles cannot load, so the list shows. */
export function PlacesView({ places: all }: { places: Place[] }) {
  const t = useTranslations("App.logistics");
  const go = useLogisticsNav();
  const [view, choose] = useStored("logistics.places.view", "list", VIEWS);
  const [broken, setBroken] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<"name" | "pieces">("name");
  const q = plain(query.trim());
  const places = all
    .filter((p) => !q || plain(`${p.name} ${p.address} ${p.city}`).includes(q))
    .sort((a, b) => (sort === "pieces" ? b.assets - a.assets : 0) || a.name.localeCompare(b.name, "fr"));
  const online = useOnline();
  const noMap = broken || !online;

  const pinned = React.useMemo(
    () => all.flatMap((p): MapPlace[] => (p.location ? [{ id: p.id, name: p.name, kind: p.kind, assets: p.assets, location: p.location }] : [])),
    [all],
  );
  const unpinned = all.length - pinned.length;

  return (
    <div className="grid gap-4">
      <fieldset className="grid min-w-0 grid-cols-2 gap-2 sm:max-w-xs">
        <legend className="sr-only">{t("places.view")}</legend>
        {(["list", "map"] as const).map((v) => (
          <label key={v} className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border border-input bg-card px-3 text-sm font-medium has-[:checked]:border-primary has-[:checked]:bg-muted">
            <input type="radio" name="places-view" value={v} checked={view === v} onChange={() => choose(v)} className="sr-only" />
            {v === "list" ? <List className="size-4" aria-hidden="true" /> : <MapIcon className="size-4" aria-hidden="true" />}
            {v === "list" ? t("places.list") : t("places.map")}
          </label>
        ))}
      </fieldset>

      {(view === "list" || noMap) && all.length > 0 && (
        <ListTools id="places" query={query} onQuery={setQuery} searchLabel={t("places.search")} sort={sort} onSort={setSort} sortLabel={t("places.sortLabel")}
          sorts={(["name", "pieces"] as const).map((v) => ({ value: v, label: t(`places.sorts.${v}`) }))} />
      )}
      {(view === "list" || noMap) && q && places.length === 0 && <p className="text-muted-foreground">{t("places.noMatch")}</p>}

      {view === "map" && !noMap ? (
        <div className="grid gap-2">
          <div className="relative h-[60dvh] min-h-80 overflow-hidden rounded-lg border border-border">
            <PlacesMap
              places={pinned}
              label={t("places.mapLabel")}
              markerLabel={(p) => `${p.name}, ${t(`kind.${p.kind}`)}, ${t("places.count", { count: p.assets })}`}
              onOpen={(id) => go(`/app/logistique/lieux/${id}`)}
              onUnavailable={() => setBroken(true)}
            />
          </div>
          {unpinned > 0 && <p className="text-sm text-muted-foreground">{t("places.unpinned", { count: unpinned })}</p>}
        </div>
      ) : (
        <div className="grid gap-6">
          {noMap && view === "map" && <p className="text-sm text-muted-foreground">{online ? t("places.noMap") : t("offline.noMap")}</p>}
          {PLACE_KINDS.map((kind) => {
            const list = places.filter((p) => p.kind === kind);
            return (
              <section key={kind} aria-labelledby={`places-${kind}`} className="grid gap-3">
                <h2 id={`places-${kind}`} className="flex items-baseline gap-2 text-lg font-semibold">
                  {t(kind === "depot" ? "places.depots" : "places.sites")}<span className="tabular text-sm font-medium text-muted-foreground">{list.length}</span>
                </h2>
                {list.length === 0 ? (
                  <p className="text-muted-foreground">{t("places.none")}</p>
                ) : (
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {list.map((p) => (
                      <li key={p.id}>
                        <Card className="relative flex items-start justify-between gap-2 p-4 transition-colors hover:bg-muted/40">
                          <div className="grid min-w-0 gap-1">
                            <p className="flex items-center gap-2 font-semibold">
                              {kind === "depot" ? <Archive className="size-4 shrink-0" aria-hidden="true" /> : <MapPin className="size-4 shrink-0" aria-hidden="true" />}
                              <LLink href={`/app/logistique/lieux/${p.id}`} className="truncate rounded-sm after:absolute after:inset-0 after:content-['']">{p.name}</LLink>
                            </p>
                            {(p.address || p.city) && <p className="text-sm text-muted-foreground">{[p.address, p.city].filter(Boolean).join(", ")}</p>}
                            <p className="text-sm"><span className="tabular-nums">{t("places.count", { count: p.assets })}</span>{!p.location && <span className="text-muted-foreground"> · {t("places.noPin")}</span>}</p>
                          </div>
                          {/* Above the card's link: these keep their own taps. */}
                          <div className="relative z-10 flex items-start gap-1">
                            <PlaceDialog place={p} trigger="icon" />
                            {p.assets === 0 && <ArchivePlaceButton id={p.id} name={p.name} />}
                            <ChevronRight className="mt-3 size-5 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
                          </div>
                        </Card>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
