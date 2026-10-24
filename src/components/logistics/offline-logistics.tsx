"use client";

import { ArrowLeft } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { codeFrom } from "@/lib/logistics/codes";
import { ConditionBadge, StatusBadge } from "./badges";
import { OfflineSync } from "./offline-sync";
import { PassportActions, type PlaceOption } from "./passport-actions";
import { Scanner } from "./scanner";
import { useSnapshot } from "./use-offline";

const when = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });

/**
 * Logistics without a network, from the copy kept on the phone: find a piece, see where it was, move it or report its
 * condition, or scan a batch. Changes wait on the phone (OfflineSync sends them). `?from=` is the page that could not
 * load (set by the service worker): a passport opens that piece, the scanner opens the scanner.
 */
export function OfflineLogistics() {
  const t = useTranslations("App.logistics");
  const from = useSearchParams().get("from") ?? "";
  const snap = useSnapshot();
  const [tab, setTab] = React.useState<"list" | "scan">(from.endsWith("/scan") ? "scan" : "list");
  const [selected, setSelected] = React.useState<string | null>(from.includes("/m/") ? codeFrom(from) : null);
  const [q, setQ] = React.useState("");
  const back = from.startsWith("/app/logistique") ? from : "/app/logistique";

  const places: PlaceOption[] = (snap?.places ?? []).map((p) => ({ id: p.id, name: p.name, kind: p.kind }));
  const asset = snap?.assets.find((a) => a.code === selected);
  const term = q.trim().toLowerCase();
  const shown = (snap?.assets ?? []).filter((a) => !term || a.code.toLowerCase().includes(term) || a.name.toLowerCase().includes(term));

  return (
    <div className="grid gap-4">
      <header className="grid gap-2">
        <h1 className="text-2xl font-bold">{t("offline.title")}</h1>
        {snap && <p className="text-muted-foreground">{t("offline.lead", { date: when.format(new Date(snap.at)) })}</p>}
        {/* A full page load: back online, the real page; still offline, the service worker brings this one back. */}
        <Button variant="outline" asChild className="justify-self-start"><a href={back}>{t("offline.backOnline")}</a></Button>
      </header>
      <OfflineSync onOfflinePage />

      {!snap ? (
        <p className="max-w-[56ch] rounded-lg border border-dashed border-input bg-card p-6">{t("offline.none")}</p>
      ) : selected ? (
        <div className="grid max-w-2xl gap-4">
          <Button variant="ghost" onClick={() => setSelected(null)} className="-ms-3 justify-self-start"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("offline.back")}</Button>
          {asset ? (
            <>
              <Card className="grid gap-2 p-4">
                <h2 className="text-xl font-semibold">{asset.name}</h2>
                <p className="font-mono tracking-wider text-muted-foreground">{asset.code}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={asset.status} label={t(`status.${asset.status}`)} />
                  {asset.place && <span className="text-sm">{asset.place.name}</span>}
                  <ConditionBadge condition={asset.condition} label={t(`condition.${asset.condition}`)} />
                </div>
              </Card>
              <PassportActions key={asset.code} code={asset.code} status={asset.status} condition={asset.condition} places={places} />
            </>
          ) : (
            <p className="font-medium text-danger">{t("scan.unknown")} : <span className="font-mono">{selected}</span></p>
          )}
        </div>
      ) : (
        <>
          <fieldset className="grid min-w-0 max-w-md grid-cols-2 gap-2">
            <legend className="sr-only">{t("offline.title")}</legend>
            {(["list", "scan"] as const).map((v) => (
              <label key={v} className="flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-input bg-card px-3 text-sm font-medium has-[:checked]:border-primary has-[:checked]:bg-muted">
                <input type="radio" name="offline-tab" value={v} checked={tab === v} onChange={() => setTab(v)} className="sr-only" />
                {v === "list" ? t("offline.tabList") : t("offline.tabScan")}
              </label>
            ))}
          </fieldset>

          {tab === "scan" ? (
            <Scanner places={places} onOpen={setSelected} />
          ) : (
            <section aria-label={t("offline.tabList")} className="grid max-w-2xl gap-3">
              <label className="grid gap-1.5 text-sm font-medium">
                {t("offline.search")}
                <input type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} className="h-11 rounded-md border border-input bg-card px-3 text-base" />
              </label>
              <p className="text-sm text-muted-foreground" aria-live="polite">{shown.length ? t("offline.count", { count: shown.length }) : t("offline.noMatch")}</p>
              <ul className="grid gap-2">
                {shown.map((a) => (
                  <li key={a.code}>
                    <button type="button" onClick={() => setSelected(a.code)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 text-start transition-colors hover:bg-muted">
                      <span className="grid min-w-0">
                        <span className="truncate font-medium">{a.name}</span>
                        <span className="truncate text-sm text-muted-foreground"><span className="font-mono">{a.code}</span>{a.place && ` · ${a.place.name}`}</span>
                      </span>
                      <StatusBadge status={a.status} label={t(`status.${a.status}`)} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
