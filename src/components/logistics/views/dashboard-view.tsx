"use client";

import { ArrowLeft, ChevronRight, CircleCheck, TriangleAlert } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { logisticsStats, periodFrom, PERIODS, type Period, type StatsInput } from "@/lib/logistics/stats";
import { statusIcon } from "../badges";
import { keepInUrl, LLink } from "../nav";
import { COST_SERIES, monthName } from "./dashboard-series";

const CostChart = dynamic(() => import("./dashboard-charts"), { ssr: false, loading: () => <div className="h-60 animate-pulse rounded-md bg-muted motion-reduce:animate-none" /> });
const tnd = (cents: number) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(cents / 100)} TND`;
const whenFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });

/** One figure of the top row: what it is, the number, and what it stands for. */
function Figure({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <Card className="grid content-start gap-1 p-4">
      <h2 className="text-sm font-medium text-muted-foreground">{label}</h2>
      <p className="text-2xl font-bold tabular-nums leading-tight">{value}</p>
      <p className="text-sm text-muted-foreground">{detail}</p>
    </Card>
  );
}

/** A label, its number and a thin bar: a short ranking reads better as a list than as a chart. */
function Bars({ rows }: { rows: { key: string; label: React.ReactNode; value: string; share: number }[] }) {
  return (
    <ul className="grid gap-2.5">
      {rows.map((r) => (
        <li key={r.key} className="grid gap-1">
          <div className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate">{r.label}</span><span className="shrink-0 font-semibold tabular-nums">{r.value}</span></div>
          <div className="h-1.5 overflow-hidden rounded-pill bg-muted" aria-hidden="true"><div className="h-full rounded-pill bg-primary" style={{ width: `${Math.max(r.share * 100, r.share ? 2 : 0)}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Lot 8: the logistics dashboard, made only of this module's data. What needs doing first, then how the equipment works,
 * what is tied up and what it costs. The sums run here, on data already on the page, so changing period loads nothing.
 */
export function DashboardView({ data, period: initial, today, copyAt }: { data: StatsInput; period: Period; today: string; copyAt?: string }) {
  const t = useTranslations("App.logistics.dashboard");
  const tl = useTranslations("App.logistics");
  const [period, setPeriod] = React.useState(initial);
  const s = React.useMemo(() => logisticsStats(data, periodFrom(period, today), today), [data, period, today]);
  const choose = (p: Period) => {
    setPeriod(p);
    keepInUrl(p === "90" ? "/app/logistique/tableau-de-bord" : `/app/logistique/tableau-de-bord?p=${p}`);
  };
  const biggestStore = s.stores[0]?.cents ?? 1;
  const biggestStatus = Math.max(...s.fleet.byStatus.map((b) => b.count), 1);

  return (
    <div className="grid max-w-6xl gap-6">
      <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{tl("title")}</LLink></Button>
      <PageHeader className="mb-0" title={t("title")} lead={t("lead")} />
      {copyAt && <p className="text-sm text-muted-foreground">{t("copy", { date: whenFmt.format(new Date(copyAt)) })}</p>}

      {s.fleet.pieces === 0 ? (
        <div className="grid justify-items-start gap-3 rounded-lg border border-dashed border-input bg-card p-6">
          <h2 className="text-xl font-semibold">{t("empty")}</h2>
          <p className="max-w-[56ch] text-muted-foreground">{t("emptyText")}</p>
          <Button variant="outline" asChild><LLink href="/app/logistique">{tl("title")}</LLink></Button>
        </div>
      ) : (
        <>
          <section aria-labelledby="alerts-title" className="grid gap-2">
            <h2 id="alerts-title" className="text-lg font-semibold">{t("alertsTitle")}</h2>
            {s.alerts.length === 0 ? (
              <p className="flex items-center gap-2 font-medium text-success"><CircleCheck className="size-5" aria-hidden="true" />{t("noAlert")}</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {s.alerts.map((a) => (
                  <li key={a.key}>
                    <LLink href={a.href} className="flex min-h-11 items-center gap-3 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2.5 hover:border-warning">
                      <TriangleAlert className="size-5 shrink-0 text-warning" aria-hidden="true" />
                      <span className="min-w-0 flex-1 font-medium">{t(`alerts.${a.key}`, { count: a.count })}</span>
                      <ChevronRight className="size-5 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
                    </LLink>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="grid gap-1.5" role="group" aria-label={t("periodLabel")}>
            <div className="flex flex-wrap gap-1.5">
              {PERIODS.map((p) => <Button key={p} size="sm" variant={period === p ? "default" : "outline"} aria-pressed={period === p} onClick={() => choose(p)}>{t(`periods.p${p}`)}</Button>)}
            </div>
          </div>

          <section aria-label={t("figures")} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Figure label={t("use")} value={s.usePct === null ? "-" : `${s.usePct} %`} detail={t("useDetail", { count: s.fleet.out, total: s.fleet.pieces })} />
            <Figure label={t("tied")} value={tnd(s.tied.valueCents)} detail={t("tiedDetail", { count: s.tied.count })} />
            <Figure label={t("cost")} value={tnd(s.costs.total)} detail={t("costDetail")} />
            <Figure label={t("clean")} value={s.quality.cleanPct === null ? "-" : `${s.quality.cleanPct} %`} detail={s.quality.received ? t("cleanDetail", { count: s.quality.received, late: s.quality.late }) : t("noDelivery")} />
          </section>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Card className="grid content-start gap-3 p-4">
              <h2 className="text-lg font-semibold">{t("costsTitle")}</h2>
              {s.costs.monthly.length === 0 ? <p className="rounded-md border border-dashed border-input p-4 text-sm text-muted-foreground">{t("noCost")}</p> : (
                <>
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label={t("legend")}>
                    {COST_SERIES.map((c) => <li key={c.key} className="flex items-center gap-1.5"><span className="size-3 rounded-sm" style={{ background: c.color }} aria-hidden="true" />{t(`kinds.${c.key}`)} <span className="font-semibold tabular-nums">{tnd(s.costs[c.key])}</span></li>)}
                  </ul>
                  <CostChart monthly={s.costs.monthly} />
                  <details className="text-sm">
                    <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-primary underline underline-offset-4">{t("table")}</summary>
                    <div className="overflow-x-auto">
                      <table className="mt-2 w-full">
                        <thead><tr className="text-muted-foreground"><th scope="col" className="py-1 text-start font-medium">{t("month")}</th>{COST_SERIES.map((c) => <th key={c.key} scope="col" className="py-1 text-end font-medium">{t(`kinds.${c.key}`)}</th>)}</tr></thead>
                        <tbody>{s.costs.monthly.map((m) => <tr key={m.month} className="border-t border-border"><th scope="row" className="py-1.5 text-start font-normal">{monthName(m.month)}</th>{COST_SERIES.map((c) => <td key={c.key} className="py-1.5 text-end tabular-nums">{tnd(m[c.key])}</td>)}</tr>)}</tbody>
                      </table>
                    </div>
                  </details>
                </>
              )}
            </Card>

            <Card className="grid content-start gap-3 p-4">
              <h2 className="text-lg font-semibold">{t("fleetTitle", { count: s.fleet.pieces })}</h2>
              <Bars rows={s.fleet.byStatus.map((b) => {
                const Icon = statusIcon(b.status);
                return { key: b.status, label: <span className="inline-flex items-center gap-1.5"><Icon className="size-4 text-muted-foreground" aria-hidden="true" />{tl(`status.${b.status}`)}</span>, value: String(b.count), share: b.count / biggestStatus };
              })} />
              <p className="text-sm text-muted-foreground">{t("fleetValue", { amount: tnd(s.fleet.valueCents) })}</p>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="grid content-start gap-3 p-4">
              <h2 className="text-lg font-semibold">{t("tiedTitle")}</h2>
              {s.tied.count === 0 ? <p className="text-sm text-muted-foreground">{t("noTied")}</p> : (
                <dl className="grid gap-2 text-sm">
                  {(["overdue", "repair", "lost"] as const).map((k) => (
                    <div key={k} className="flex items-baseline justify-between gap-3"><dt>{t(`tiedKinds.${k}`, { count: s.tied[k].count })}</dt><dd className="shrink-0 font-semibold tabular-nums">{tnd(s.tied[k].valueCents)}</dd></div>
                  ))}
                </dl>
              )}
            </Card>

            <Card className="grid content-start gap-3 p-4">
              <h2 className="text-lg font-semibold">{t("storesTitle")}</h2>
              {s.stores.length === 0 ? <p className="text-sm text-muted-foreground">{t("noStore")}</p> : <Bars rows={s.stores.map((x) => ({ key: x.name, label: x.name, value: tnd(x.cents), share: x.cents / biggestStore }))} />}
            </Card>

            <Card className="grid content-start gap-3 p-4">
              <h2 className="text-lg font-semibold">{t("watchTitle")}</h2>
              {s.watch.length === 0 ? <p className="text-sm text-muted-foreground">{t("noWatch")}</p> : (
                <ul className="grid gap-1">
                  {s.watch.map((w) => (
                    <li key={w.code}>
                      <LLink href={`/app/logistique/m/${w.code}`} className="flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-1 text-sm hover:bg-muted">
                        <span className="min-w-0"><span className="block truncate font-medium">{w.name}</span><span className="font-mono tracking-wider text-muted-foreground">{w.code}</span></span>
                        <span className="shrink-0 text-end tabular-nums"><span className="block font-semibold">{t("files", { count: w.files })}</span>{w.cents > 0 && <span className="text-muted-foreground">{tnd(w.cents)}</span>}</span>
                      </LLink>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {s.quality.received > 0 && (
            <p className="text-sm text-muted-foreground">{t("incidents", { missing: s.quality.missing, extra: s.quality.extra, damaged: s.quality.damaged })}</p>
          )}
        </>
      )}
    </div>
  );
}
