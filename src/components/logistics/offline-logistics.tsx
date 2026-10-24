"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { AppShell } from "@/components/app/app-shell";
import { Role } from "@/lib/auth/roles";
import { codeFrom } from "@/lib/logistics/codes";
import { ASSET_STATUSES, listAssetsQuery, type AssetStatus } from "@/lib/logistics/schemas";
import { navFor } from "@/lib/nav";
import { offlineHref, OfflineNavProvider } from "./nav";
import { filterAssets } from "./offline-store";
import { OfflineSync } from "./offline-sync";
import { useOfflineData } from "./use-offline";
import { HomeView } from "./views/home-view";
import { LabelsView } from "./views/labels-view";
import { PassportView } from "./views/passport-view";
import { PlacesPageView, PlaceView } from "./views/places-views";
import { ScanView } from "./views/scan-view";

type Data = NonNullable<ReturnType<typeof useOfflineData>>;

/**
 * The logistics pages without a network: the same shell and the same views as online, drawn from the copy on the phone
 * with the waiting changes applied. `?from=` is the page shown (set by the service worker, then by the views' links).
 */
export function OfflineLogistics() {
  const t = useTranslations("App.logistics.offline");
  const data = useOfflineData();
  const from = useSearchParams().get("from") ?? "";
  const href = from.startsWith("/app/logistique") ? from : "/app/logistique";
  // Native pushState: Next keeps useSearchParams in step without loading anything, and Back works.
  const go = React.useCallback((to: string) => {
    window.history.pushState(null, "", offlineHref(to));
    window.scrollTo(0, 0);
  }, []);

  if (!data) {
    return (
      <main id="main" className="mx-auto grid min-h-dvh max-w-md content-center gap-4 p-6">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("none")}</p>
        {/* A full page load: back online, the real page; still offline, this one again. */}
        <a href={href} className="inline-flex min-h-11 items-center justify-self-start rounded-pill border border-input px-5 font-semibold">{t("backOnline")}</a>
      </main>
    );
  }

  const items = navFor[Role.COMPANY].map(({ key, href: h, Icon }) => ({ key, href: h, icon: <Icon /> }));
  return (
    <AppShell items={items} user={{ name: data.user.name, role: Role.COMPANY }} currentPath="/app/logistique">
      <OfflineNavProvider value={go}>
        <OfflineSync onOfflinePage copyAt={data.at} onlineHref={href} />
        <Page key={href} href={href} data={data} />
      </OfflineNavProvider>
    </AppShell>
  );
}

/** Which view a logistics URL shows, with the data its server page would have loaded. */
function Page({ href, data }: { href: string; data: Data }) {
  const t = useTranslations("App.logistics.offline");
  const url = new URL(href, "http://offline");
  const path = url.pathname.replace(/\/$/, "");
  const sp = url.searchParams;
  const options = data.places.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name, kind: p.kind }));
  const live = data.assets.filter((a) => !a.retiredAt);

  const passport = (code: string | null) => {
    const asset = code ? data.assets.find((a) => a.code === code) : undefined;
    if (!asset) return <p className="rounded-lg border border-dashed border-input bg-card p-6">{t("notInCopy", { code: code ?? "" })}</p>;
    return <PassportView asset={asset} events={data.history[asset.code] ?? []} places={data.places} pending={data.pending.has(asset.code)} />;
  };

  const m = path.match(/^\/app\/logistique\/m\/([^/]+)$/);
  if (m) return passport(codeFrom(decodeURIComponent(m[1])));
  if (path === "/app/logistique/lieux") return <PlacesPageView places={data.places} />;
  const place = path.match(/^\/app\/logistique\/lieux\/([a-f\d]{24})$/i);
  if (place) {
    const p = data.places.find((x) => x.id === place[1]);
    if (!p) return <p className="rounded-lg border border-dashed border-input bg-card p-6">{t("placeNotInCopy")}</p>;
    return <PlaceView place={p} assets={filterAssets(live, { placeId: p.id })} places={data.places} pending={data.pending} />;
  }
  if (path === "/app/logistique/etiquettes") {
    const codes = new Set((sp.get("codes") ?? "").split(",").flatMap((c) => codeFrom(c) ?? []));
    const placeId = sp.get("placeId") ?? undefined;
    return <LabelsView assets={filterAssets(live, { placeId }).filter((a) => !codes.size || codes.has(a.code))} origin={window.location.origin} />;
  }
  if (path === "/app/logistique/scan") return <ScanView places={options} initialPlaceId={sp.get("to") ?? undefined} />;

  // Home, filtered like the server would. An exact code in the search opens its passport, as online.
  const q = sp.get("q") ?? undefined;
  const exact = q ? codeFrom(q) : null;
  if (exact && data.assets.some((a) => a.code === exact)) return passport(exact);
  const parsed = listAssetsQuery.safeParse({ retired: sp.get("retired") ?? undefined, status: sp.get("status") ?? undefined, category: sp.get("category") ?? undefined, q });
  const filters = parsed.success ? parsed.data : {};
  const counts = Object.fromEntries(ASSET_STATUSES.map((s) => [s, live.filter((a) => a.status === s).length])) as Record<AssetStatus, number>;
  const done = {
    depot: data.places.some((p) => p.kind === "depot"),
    assets: data.assets.length > 0,
    moved: Object.values(data.history).some((events) => events.some((e) => e.type === "moved")),
  };
  return <HomeView assets={filterAssets(data.assets, filters)} counts={counts} places={options} done={done} filters={filters} pending={data.pending} />;
}
