"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { AppShell } from "@/components/app/app-shell";
import { Role } from "@/lib/auth/roles";
import { codeFrom } from "@/lib/logistics/codes";
import { listOrdersQuery } from "@/lib/logistics/delivery-schemas";
import { loadFromOrders } from "@/lib/logistics/load-plan";
import { PERIODS, type Period } from "@/lib/logistics/stats";
import { ASSET_STATUSES, listAssetsQuery, type AssetStatus } from "@/lib/logistics/schemas";
import { orderPreset, SUPPLY_KINDS, SUPPLY_SORTS, supplyOptions, type SupplyKind } from "@/lib/logistics/supply-schemas";
import { navFor } from "@/lib/nav";
import { offlineHref, OfflineNavProvider } from "./nav";
import { filterAssets } from "./offline-store";
import { OfflineSync } from "./offline-sync";
import { useHeldOnReconnect, useOfflineData } from "./use-offline";
import { DashboardView } from "./views/dashboard-view";
import { HomeView } from "./views/home-view";
import { LabelsView } from "./views/labels-view";
import { OrdersView, OrderView, PickView } from "./views/orders-views";
import { PassportView } from "./views/passport-view";
import { CountSheetView } from "./views/count-sheet";
import { PlacesPageView, PlaceView } from "./views/places-views";
import { SuppliesView } from "./views/supplies-views";
import { SupplyLabelsView } from "./views/supply-labels";
import { RepairsView } from "./views/repairs-views";
import { ReturnsView } from "./views/returns-views";
import { ScanView } from "./views/scan-view";
import { ToursView, TourView } from "./views/tours-views";

export type OfflineData = NonNullable<ReturnType<typeof useOfflineData>>;
type Data = OfflineData;

/**
 * The offline page (/offline/logistique), for when the app is opened or reloaded without a network: the same shell and
 * the same views as online, from the copy on the phone. `?from=` is the page shown. When the network comes back the
 * waiting changes are sent and the real page takes over on its own, without a reload.
 */
export function OfflineLogistics() {
  const t = useTranslations("App.logistics.offline");
  const data = useHeldOnReconnect(useOfflineData());
  const from = useSearchParams().get("from") ?? "";
  const href = from.startsWith("/app/logistique") ? from : "/app/logistique";
  // Native pushState: Next keeps useSearchParams in step without loading anything, and Back works.
  const go = React.useCallback((to: string) => {
    window.history.pushState(null, "", offlineHref(to));
    window.scrollTo(0, 0);
  }, []);
  const router = useRouter();
  // A soft navigation to the real page (same root layout): no reload, the scroll position stays.
  const backOnline = React.useCallback(() => router.replace(href, { scroll: false }), [href, router]);

  if (!data) {
    return (
      <main id="main" className="mx-auto grid min-h-dvh max-w-md content-center gap-4 p-6">
        <OfflineSync onBack={backOnline} />
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("none")}</p>
      </main>
    );
  }

  const items = navFor[Role.COMPANY].map(({ key, href: h, Icon }) => ({ key, href: h, icon: <Icon /> }));
  return (
    <AppShell items={items} user={{ name: data.user.name, role: Role.COMPANY }} currentPath="/app/logistique">
      <OfflineNavProvider value={go}>
        <OfflineSync onBack={backOnline} />
        <OfflinePages key={href} href={href} data={data} />
      </OfflineNavProvider>
    </AppShell>
  );
}

/** Which view a logistics URL shows, with the data its server page would have loaded. */
export function OfflinePages({ href, data }: { href: string; data: Data }) {
  const t = useTranslations("App.logistics.offline");
  const url = new URL(href, "http://offline");
  const path = url.pathname.replace(/\/$/, "");
  const sp = url.searchParams;
  const options = data.places.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name, kind: p.kind }));
  const live = data.assets.filter((a) => !a.retiredAt);

  const passport = (code: string | null) => {
    const asset = code ? data.assets.find((a) => a.code === code) : undefined;
    if (!asset) return <p className="rounded-lg border border-dashed border-input bg-card p-6">{t("notInCopy", { code: code ?? "" })}</p>;
    return <PassportView asset={asset} events={data.history[asset.code] ?? []} repairs={data.repairs.filter((r) => r.code === asset.code)} places={data.places} pending={data.pending.has(asset.code)} />;
  };

  const m = path.match(/^\/app\/logistique\/m\/([^/]+)$/);
  if (m) return passport(codeFrom(decodeURIComponent(m[1])));
  if (path === "/app/logistique/lieux") return <PlacesPageView places={data.places} />;
  const today = new Date().toISOString().slice(0, 10);
  const place = path.match(/^\/app\/logistique\/lieux\/([a-f\d]{24})(\/comptage)?$/i);
  if (place) {
    const p = data.places.find((x) => x.id === place[1]);
    if (!p) return <p className="rounded-lg border border-dashed border-input bg-card p-6">{t("placeNotInCopy")}</p>;
    if (place[2]) return <CountSheetView place={p} origin={window.location.origin} />;
    return <PlaceView place={p} assets={filterAssets(live, { placeId: p.id })} places={data.places} pending={data.pending} stock={{ supplies: data.supplies, moves: data.supplyMoves, orders: data.orders, today }} />;
  }
  if (path === "/app/logistique/consommables/etiquettes") {
    const ids = (sp.get("ids") ?? "").split(",").filter(Boolean);
    return <SupplyLabelsView supplies={data.supplies.filter((s) => !s.retiredAt && (!ids.length || ids.includes(s.id)))} single={ids.length === 1} />;
  }
  if (path === "/app/logistique/consommables") {
    const kind = sp.get("kind") as SupplyKind;
    const filters = { q: sp.get("q") ?? undefined, kind: SUPPLY_KINDS.includes(kind) ? kind : undefined, sort: SUPPLY_SORTS.find((s) => s === sp.get("sort")) };
    return <SuppliesView supplies={data.supplies} moves={data.supplyMoves} orders={data.orders} places={options} filters={filters} today={today} />;
  }
  if (path === "/app/logistique/etiquettes") {
    const codes = new Set((sp.get("codes") ?? "").split(",").flatMap((c) => codeFrom(c) ?? []));
    const placeId = sp.get("placeId") ?? undefined;
    return <LabelsView assets={filterAssets(live, { placeId }).filter((a) => !codes.size || codes.has(a.code))} origin={window.location.origin} />;
  }
  if (path === "/app/logistique/scan") return <ScanView places={options} initialPlaceId={sp.get("to") ?? undefined} />;

  // Lot 2 pages: orders (with picking, which works offline) and runs, from the copy.
  const missing = <p className="rounded-lg border border-dashed border-input bg-card p-6">{t("itemNotInCopy")}</p>;
  if (path === "/app/logistique/tableau-de-bord") {
    const p = sp.get("p") as Period;
    return <DashboardView data={data} period={PERIODS.includes(p) ? p : "90"} today={new Date().toISOString().slice(0, 10)} copyAt={data.at} />;
  }
  if (path === "/app/logistique/retours") return <ReturnsView orders={data.orders} depots={options.filter((p) => p.kind === "depot")} />;
  if (path === "/app/logistique/reparations") return <RepairsView repairs={data.repairs} depots={options.filter((p) => p.kind === "depot")} />;
  if (path === "/app/logistique/commandes") {
    const parsed = listOrdersQuery.safeParse({ status: sp.get("status") || undefined });
    const status = parsed.success ? parsed.data.status : undefined;
    return <OrdersView orders={data.orders} places={options} status={status} supplies={supplyOptions(data.supplies)} preset={orderPreset(sp.get("site"), sp.getAll("supply"), sp.get("campaign"))} />;
  }
  const order = path.match(/^\/app\/logistique\/commandes\/([a-f\d]{24})(\/preparer)?$/i);
  if (order) {
    const o = data.orders.find((x) => x.id === order[1]);
    if (!o) return missing;
    return order[2] ? <PickView key={o.id} order={o} /> : <OrderView order={o} />;
  }
  if (path === "/app/logistique/tournees") {
    return <ToursView tours={data.tours} readyOrders={data.orders.filter((o) => o.status === "ready")} depots={options.filter((p) => p.kind === "depot")} />;
  }
  const tour = path.match(/^\/app\/logistique\/tournees\/([a-f\d]{24})$/i);
  if (tour) {
    const found = data.tours.find((x) => x.id === tour[1]);
    if (!found) return missing;
    const load = loadFromOrders(found.kind ?? "delivery", found.cargo ?? null, found.stops.map((s) => ({ orderId: s.orderId, seq: s.seq })), data.orders);
    return <TourView key={found.id} tour={{ ...found, kind: found.kind ?? "delivery", cargo: found.cargo ?? null }} load={load} />;
  }

  // Home, filtered like the server would. An exact code in the search opens its passport, as online.
  const q = sp.get("q") ?? undefined;
  const exact = q ? codeFrom(q) : null;
  if (exact && data.assets.some((a) => a.code === exact)) return passport(exact);
  const parsed = listAssetsQuery.safeParse({ retired: sp.get("retired") ?? undefined, status: sp.get("status") ?? undefined, category: sp.get("category") ?? undefined, placeId: sp.get("placeId") ?? undefined, sort: sp.get("sort") ?? undefined, q });
  const filters = parsed.success ? parsed.data : {};
  const counts = Object.fromEntries(ASSET_STATUSES.map((s) => [s, live.filter((a) => a.status === s).length])) as Record<AssetStatus, number>;
  const done = {
    depot: data.places.some((p) => p.kind === "depot"),
    assets: data.assets.length > 0,
    moved: Object.values(data.history).some((events) => events.some((e) => e.type === "moved")),
  };
  return <HomeView assets={data.assets} counts={counts} places={options} done={done} filters={filters} pending={data.pending} />;
}
