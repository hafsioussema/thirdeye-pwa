"use client";

import { Boxes, ClipboardList, MapPinned, QrCode, ScanLine, Truck } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { ASSET_CATEGORIES, ASSET_SORTS, ASSET_STATUSES, type Asset, type AssetCategory, type AssetSort, type AssetStatus } from "@/lib/logistics/schemas";
import { cn } from "@/lib/utils";
import { AddAssetsDialog } from "../add-assets-dialog";
import { AssetList } from "../asset-list";
import { statusIcon } from "../badges";
import { LLink, useLogisticsNav } from "../nav";
import { Onboarding } from "../onboarding";
import type { PlaceOption } from "../passport-actions";

export type HomeFilters = { status?: AssetStatus; category?: AssetCategory; placeId?: string; sort?: AssetSort; q?: string; retired?: "1" };

/** The query string of a filtered list, the one place that writes it (tiles, search form, offline page). */
export function homeHref(f: HomeFilters) {
  const qs = new URLSearchParams(Object.entries(f).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  return qs ? `/app/logistique?${qs}` : "/app/logistique";
}

/**
 * Module 5 home: where the equipment is (one tile per status, each a filter), a search, and the list. Drawn from server
 * data online and from the copy on the phone offline (see nav.tsx).
 */
export function HomeView({ assets, counts, places, done, filters, pending }: {
  assets: Asset[];
  counts: Partial<Record<AssetStatus, number>>;
  places: PlaceOption[];
  done: { depot: boolean; assets: boolean; moved: boolean };
  filters: HomeFilters;
  pending?: Set<string>;
}) {
  const t = useTranslations("App.logistics");
  const go = useLogisticsNav();
  const filtered = Boolean(filters.status || filters.category || filters.placeId || filters.q || filters.retired);
  const depots = places.filter((p) => p.kind === "depot").map((p) => ({ id: p.id, name: p.name }));

  // Category and "retired" apply at once; the search applies on Enter (a USB code reader types the code + Enter).
  const apply = (change: Partial<HomeFilters>) => go(homeHref({ ...filters, ...change }));
  function search(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    apply({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim() || undefined });
  }

  return (
    <div className="grid max-w-6xl gap-6">
      <PageHeader
        className="mb-0"
        title={t("title")}
        lead={t("lead")}
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild><LLink href="/app/logistique/scan"><ScanLine aria-hidden="true" />{t("nav.scan")}</LLink></Button>
            <AddAssetsDialog depots={depots} />
          </div>
        }
      />

      <nav aria-label={t("title")} className="-mt-2 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild><LLink href="/app/logistique/commandes"><ClipboardList aria-hidden="true" />{t("nav.orders")}</LLink></Button>
        <Button variant="outline" size="sm" asChild><LLink href="/app/logistique/tournees"><Truck aria-hidden="true" />{t("nav.tours")}</LLink></Button>
        <Button variant="outline" size="sm" asChild><LLink href="/app/logistique/lieux"><MapPinned aria-hidden="true" />{t("nav.places")}</LLink></Button>
        <Button variant="outline" size="sm" asChild><LLink href="/app/logistique/etiquettes"><QrCode aria-hidden="true" />{t("nav.labels")}</LLink></Button>
      </nav>

      <Onboarding done={done} />

      <section aria-label={t("summary")}>
        <ul className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-5">
          {ASSET_STATUSES.map((s) => {
            const Icon = statusIcon(s);
            const active = filters.status === s && !filters.retired;
            return (
              <li key={s}>
                <LLink
                  href={active ? homeHref({ ...filters, status: undefined }) : homeHref({ ...filters, status: s, retired: undefined })}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "grid h-full min-h-11 content-between gap-2 rounded-lg border bg-card p-3 transition-colors hover:bg-muted sm:p-4",
                    active ? "border-primary bg-muted" : "border-border",
                  )}
                >
                  <span className="tabular text-2xl font-bold leading-none">{counts[s] ?? 0}</span>
                  <span className="flex items-start gap-1.5 text-sm leading-tight text-muted-foreground"><Icon className="mt-px size-4 shrink-0" aria-hidden="true" />{t(`status.${s}`)}</span>
                </LLink>
              </li>
            );
          })}
        </ul>
      </section>

      <div role="search" aria-label={t("filters.label")} className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
        <form onSubmit={search} className="grid gap-1.5 sm:min-w-64 sm:flex-1">
          <label htmlFor="assets-q" className="text-sm font-medium">{t("filters.search")}</label>
          <div className="flex gap-2">
            <input id="assets-q" key={filters.q ?? ""} name="q" type="search" defaultValue={filters.q ?? ""} maxLength={80} aria-describedby="search-hint" enterKeyHint="search"
              className="h-11 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-base" />
            <Button type="submit" variant="outline">{t("filters.apply")}</Button>
          </div>
        </form>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1.5 text-sm font-medium">
            {t("filters.category")}
            <select value={filters.category ?? ""} onChange={(e) => apply({ category: (e.target.value || undefined) as AssetCategory | undefined })} className="h-11 rounded-md border border-input bg-card px-3 text-base">
              <option value="">{t("filters.all")}</option>
              {ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{t(`category.${c}`)}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t("filters.place")}
            <select value={filters.placeId ?? ""} onChange={(e) => apply({ placeId: e.target.value || undefined })} className="h-11 max-w-56 rounded-md border border-input bg-card px-3 text-base">
              <option value="">{t("filters.allPlaces")}</option>
              {(["depot", "site"] as const).map((k) => (
                <optgroup key={k} label={t(k === "depot" ? "places.depots" : "places.sites")}>
                  {places.filter((p) => p.kind === k).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t("filters.sort")}
            <select value={filters.sort ?? "recent"} onChange={(e) => apply({ sort: e.target.value === "recent" ? undefined : (e.target.value as AssetSort) })} className="h-11 rounded-md border border-input bg-card px-3 text-base">
              {ASSET_SORTS.map((s) => <option key={s} value={s}>{t(`filters.sorts.${s}`)}</option>)}
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={Boolean(filters.retired)} onChange={(e) => apply({ retired: e.target.checked ? "1" : undefined, status: undefined })} className="size-5 accent-[var(--color-primary)]" />
            {t("filters.retired")}
          </label>
          {filtered && <Button variant="ghost" asChild><LLink href="/app/logistique">{t("filters.clear")}</LLink></Button>}
        </div>
        <p id="search-hint" className="text-sm text-muted-foreground sm:w-full">{t("filters.searchHint")}</p>
      </div>

      {assets.length === 0 ? (
        <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6 sm:p-8">
          <span className="grid size-12 place-items-center rounded-pill bg-muted"><Boxes className="size-6" aria-hidden="true" /></span>
          <h2 className="text-xl font-semibold">{filtered ? t("empty.filtered") : t("empty.title")}</h2>
          {!filtered && <p className="max-w-[56ch] text-muted-foreground">{t("empty.text")}</p>}
          {filtered && <Button variant="outline" asChild><LLink href="/app/logistique">{t("filters.clear")}</LLink></Button>}
        </div>
      ) : (
        <AssetList assets={assets} places={places} pending={pending} title={filters.retired ? t("list.retiredTitle") : t("list.title")} />
      )}
    </div>
  );
}
