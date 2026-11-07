import { ClipboardX, MapPin, Target, PackageCheck, PackageMinus, PackageX } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { addDays, dayString, toDay } from "@/lib/teams/days";
import type { TeamDayReports } from "@/lib/teams/schemas";
import { formatDay } from "./format";
import { PhotoStrip } from "./photo-strip";
import { SalesTrend } from "./sales-trend";

const STOCK = { ok: { tone: "success", Icon: PackageCheck }, low: { tone: "warning", Icon: PackageMinus }, out: { tone: "danger", Icon: PackageX } } as const;

/**
 * The promoters' end-of-day reports for the PM: totals of the period (with stock alerts and days worked without a
 * report), units sold per day, then every report by day with its promoter, store, figures, stock and note.
 */
export async function FieldReportsView({ data: r, today }: { data: TeamDayReports; today: string }) {
  const t = await getTranslations({ locale: "en", namespace: "App.teams.reports.field" });
  const ago = (n: number) => dayString(addDays(toDay(today), -n));
  const days = [...new Set(r.reports.map((x) => x.day))];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{t("period", { from: formatDay(r.from), to: formatDay(r.to) })}</p>
        <div className="flex flex-wrap gap-2">
          {[{ k: "last7", n: 6 }, { k: "last30", n: 29 }, { k: "last90", n: 89 }].map(({ k, n }) => (
            <Button key={k} asChild size="sm" variant={r.from === ago(n) && r.to === today ? "outline" : "ghost"}>
              <Link href={`/app/rapports?tab=field&from=${ago(n)}&to=${today}`}>{t(`presets.${k}`)}</Link>
            </Button>
          ))}
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-7">
        {(["reports", "contacts", "samples", "sales", "stockAlerts"] as const).map((k) => (
          <Card key={k} className="grid content-between gap-1 p-3 sm:p-4">
            <dt className="text-sm leading-5 text-muted-foreground">{t(`totals.${k}`)}</dt>
            <dd className="tabular text-2xl font-bold">{r.totals[k]}</dd>
          </Card>
        ))}
        <Card className="grid content-between gap-1 p-3 sm:p-4">
          <dt className="text-sm leading-5 text-muted-foreground">{t("totals.goals")}</dt>
          <dd className="tabular text-2xl font-bold">{r.goals.withGoal ? `${r.goals.reached} / ${r.goals.withGoal}` : "-"}</dd>
        </Card>
        <Card className="grid content-between gap-1 p-3 sm:p-4">
          <dt className="text-sm leading-5 text-muted-foreground">{t("totals.missing")}</dt>
          <dd className={r.missing ? "tabular text-2xl font-bold text-warning" : "tabular text-2xl font-bold"}>{r.missing}</dd>
        </Card>
      </dl>

      <Card className="grid gap-3 p-4 sm:p-5">
        <h2 className="font-semibold">{t("salesPerDay")}</h2>
        <SalesTrend data={r.byDay} label={t("totals.sales")} />
      </Card>

      {r.reports.length === 0 ? (
        <div className="grid justify-items-start gap-2 rounded-lg border border-dashed border-input bg-card p-6">
          <ClipboardX className="size-6" aria-hidden="true" />
          <p className="font-semibold">{t("empty")}</p>
        </div>
      ) : (
        days.map((day) => (
          <section key={day} aria-labelledby={`fr-${day}`} className="grid gap-3">
            <h2 id={`fr-${day}`} className="text-lg font-semibold">{formatDay(day)}</h2>
            <ul className="grid gap-3 md:grid-cols-2">
              {r.reports.filter((x) => x.day === day).map((x) => {
                const s = STOCK[x.stock];
                return (
                  <li key={`${x.assignmentId}-${x.day}`}>
                    <Card className="grid gap-3 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="grid gap-0.5">
                          <Link href={`/app/teams/${x.promoter.id}`} className="font-semibold underline-offset-4 hover:underline">{x.promoter.name}</Link>
                          <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MapPin className="size-4 shrink-0" aria-hidden="true" />{[x.storeName, x.place].filter(Boolean).join(", ") || t("noStore")}</p>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {x.goals?.sales ? (
                            <Badge tone={x.sales >= x.goals.sales ? "success" : "neutral"} icon={<Target />}>{x.sales >= x.goals.sales ? t("goalReached") : t("goalPct", { pct: Math.round((x.sales / x.goals.sales) * 100) })}</Badge>
                          ) : null}
                          <Badge tone={s.tone} icon={<s.Icon />}>{t(`stock.${x.stock}`)}</Badge>
                        </div>
                      </div>
                      <dl className="grid grid-cols-3 gap-2 text-center">
                        {(["contacts", "samples", "sales"] as const).map((k) => (
                          <div key={k} className="grid gap-0.5 rounded-md bg-muted p-2">
                            <dt className="text-xs text-muted-foreground">{t(`totals.${k}`)}</dt>
                            <dd className="tabular text-xl font-bold">{x[k]}{k !== "samples" && x.goals?.[k] ? <span className="text-sm font-medium text-muted-foreground"> / {x.goals[k]}</span> : null}</dd>
                          </div>
                        ))}
                      </dl>
                      {x.note && <p className="rounded-md bg-muted px-3 py-2 text-sm">&ldquo;{x.note}&rdquo;</p>}
                      <PhotoStrip photos={x.photos} label={t("photos", { count: x.photos.length })} open={t("photoOpen", { name: x.promoter.name })} />
                    </Card>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
