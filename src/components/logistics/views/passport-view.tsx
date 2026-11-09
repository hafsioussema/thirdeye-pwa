"use client";

import { ArrowLeft, CloudUpload, MapPin, Printer, Wrench } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Asset, Place, Repair } from "@/lib/logistics/schemas";
import { AddAssetsDialog } from "../add-assets-dialog";
import { AssetEditDialog, RetireAssetButton } from "../asset-edit";
import { ConditionBadge, StatusBadge } from "../badges";
import { LLink } from "../nav";
import type { EventView } from "../offline-store";
import { PassportActions } from "../passport-actions";
import { OpenRepairDialog, RepairBadge } from "../repair-parts";
import { StillMap } from "../still-map";

// Field work happens in Tunisia: times are shown there.
const when = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const money = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/**
 * The passport of one piece: what the QR label opens. On a phone the actions come right after where the piece is, the
 * history below; on a wide screen the actions sit in a side column. `pending`: a change made offline is still waiting.
 */
export function PassportView({ asset, events, repairs = [], places, pending = false }: { asset: Asset; events: EventView[]; repairs?: Repair[]; places: Place[]; pending?: boolean }) {
  const t = useTranslations("App.logistics");
  const options = places.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name, kind: p.kind }));
  type Where = NonNullable<EventView["to"]>;
  const where = (w: Where) => (w.place ? (w.status === "transit" ? `${t("status.transit")} · ${w.place.name}` : w.place.name) : t(`status.${w.status}`));
  const line = (e: EventView) =>
    e.type === "created" ? t("passport.created", { place: e.to ? where(e.to) : "" })
    : e.type === "moved" ? t("passport.moved", { from: e.from ? where(e.from) : "", to: e.to ? where(e.to) : "" })
    : e.type === "undone" ? t("passport.undone", { to: e.to ? where(e.to) : "" })
    : e.type === "retired" ? t("passport.retired")
    : t("passport.conditionSet", { condition: t(`condition.${e.condition ?? "good"}`) });
  // Scan positions, numbered like the history (1 = most recent): the same number on the map and next to the link.
  const scanNumber = new Map(events.filter((e) => e.gps).map((e, i) => [e.id, i + 1]));
  const scanPoints = events.flatMap((e) => (e.gps ? [{ label: String(scanNumber.get(e.id)), lat: e.gps.lat, lng: e.gps.lng, strong: scanNumber.get(e.id) === 1 }] : []));

  const repairCost = repairs.reduce((n, r) => n + (r.costCents ?? 0), 0);

  return (
    <div className="grid max-w-5xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("passport.back")}</LLink></Button>

      <header className="grid gap-3">
        <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{asset.name}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-border bg-card px-3 py-1 font-mono text-lg font-semibold tracking-[0.2em]" aria-label={`${t("passport.code")} ${asset.code.split("").join(" ")}`}>{asset.code}</span>
          {asset.retiredAt ? <Badge>{t("list.retired")}</Badge> : <StatusBadge status={asset.status} label={t(`status.${asset.status}`)} />}
          <ConditionBadge condition={asset.condition} label={t(`condition.${asset.condition}`)} />
          {pending && <Badge tone="warning" icon={<CloudUpload />}>{t("list.pending")}</Badge>}
          {asset.inRepair && <Badge tone="warning" icon={<Wrench />}>{t("repairs.inRepair")}</Badge>}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr] lg:items-start">
        <Card className="p-4">
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <dt className="text-sm text-muted-foreground">{t("passport.where")}</dt>
              <dd className="font-medium">
                {asset.place ? (
                  <LLink href={`/app/logistique/lieux/${asset.place.id}`} className="inline-flex min-h-11 items-center gap-1.5 text-primary underline underline-offset-4 sm:min-h-0">
                    <MapPin className="size-4 shrink-0" aria-hidden="true" />{asset.status === "transit" ? `${t("status.transit")} · ${asset.place.name}` : asset.place.name}
                  </LLink>
                ) : t(`status.${asset.status}`)}
              </dd>
            </div>
            <div><dt className="text-sm text-muted-foreground">{t("passport.category")}</dt><dd className="font-medium">{t(`category.${asset.category}`)}</dd></div>
            {asset.valueCents !== null && <div><dt className="text-sm text-muted-foreground">{t("passport.value")}</dt><dd className="tabular font-medium">{money.format(asset.valueCents / 100)} TND</dd></div>}
            {asset.note && <div className="sm:col-span-3"><dt className="text-sm text-muted-foreground">{t("add.note")}</dt><dd>{asset.note}</dd></div>}
          </dl>
        </Card>

        <aside className="grid content-start gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {asset.retiredAt ? (
            <p className="rounded-lg border border-border bg-muted p-4 text-sm">{t("passport.retiredBanner", { date: when.format(new Date(asset.retiredAt)) })}</p>
          ) : (
            <>
              <PassportActions key={`${asset.status}:${asset.place?.id ?? ""}:${asset.condition}`} code={asset.code} status={asset.status} placeId={asset.place?.id ?? null} condition={asset.condition} places={options} />
              <section aria-label={t("passport.more")} className="grid gap-2 sm:grid-cols-3 lg:grid-cols-1">
                <AssetEditDialog asset={asset} />
                {!asset.inRepair && <OpenRepairDialog code={asset.code} />}
                <AddAssetsDialog
                  depots={options.filter((p) => p.kind === "depot").map((p) => ({ id: p.id, name: p.name }))}
                  preset={{ name: asset.name, category: asset.category, valueCents: asset.valueCents, placeId: asset.place?.id }}
                />
                <Button variant="outline" asChild><LLink href={`/app/logistique/etiquettes?codes=${asset.code}`}><Printer aria-hidden="true" />{t("passport.print")}</LLink></Button>
              </section>
              <div className="border-t border-border pt-3"><RetireAssetButton code={asset.code} /></div>
            </>
          )}
        </aside>

        {repairs.length > 0 && (
          <section aria-labelledby="repairs-title" className="grid gap-3 lg:col-start-1">
            <h2 id="repairs-title" className="flex flex-wrap items-baseline justify-between gap-2 text-lg font-semibold">
              {t("repairs.title")}
              {repairCost > 0 && <span className="tabular-nums text-sm font-medium text-muted-foreground">{t("repairs.total", { amount: money.format(repairCost / 100) })}</span>}
            </h2>
            <ul className="grid gap-2">
              {repairs.map((r) => (
                <li key={r.id} className="grid gap-1 rounded-lg border border-border bg-card p-3">
                  <div className="flex flex-wrap items-center gap-2"><RepairBadge status={r.status} /><span className="text-sm text-muted-foreground"><time dateTime={r.openedAt}>{when.format(new Date(r.openedAt))}</time></span></div>
                  <p>{r.problem}</p>
                  {(r.repairer || r.costCents !== null) && <p className="text-sm text-muted-foreground">{[r.repairer, r.costCents !== null && `${money.format(r.costCents / 100)} TND`].filter(Boolean).join(" · ")}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="history-title" className="grid gap-3 lg:col-start-1">
          <h2 id="history-title" className="text-lg font-semibold">{t("passport.history")}</h2>
          <StillMap points={scanPoints} label={t("passport.scansMap", { count: scanPoints.length })} />
          <ol className="grid gap-0 border-s-2 border-border ps-5">
            {events.map((e) => (
              <li key={e.id} className="relative grid gap-1 pb-5 last:pb-0">
                <span aria-hidden="true" className={`absolute -start-[1.6rem] top-1.5 size-3 rounded-pill border-2 border-background ${e.pending ? "bg-warning" : "bg-primary"}`} />
                <p className="font-medium">{line(e)}</p>
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                  <span><time dateTime={e.at}>{when.format(new Date(e.at))}</time>{e.by && ` · ${t("passport.by", { name: e.by })}`}</span>
                  {e.pending && <Badge tone="warning" icon={<CloudUpload />} className="px-2 py-0.5">{t("list.pending")}</Badge>}
                </p>
                {e.note && <p className="text-sm">{e.note}</p>}
                {e.gps && (
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${e.gps.lat}&mlon=${e.gps.lng}#map=18/${e.gps.lat}/${e.gps.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-medium text-primary underline underline-offset-4"
                  >
                    <MapPin className="size-4" aria-hidden="true" />{t("passport.map", { n: scanNumber.get(e.id) ?? 0 })}
                  </a>
                )}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
