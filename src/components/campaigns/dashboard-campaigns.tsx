import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { CampaignView } from "@/lib/campaigns/schemas";
import { alertFor, percentOf, timeProgress } from "@/lib/campaigns/types";
import { cn } from "@/lib/utils";
import { CampaignStatusBadge } from "./campaign-status-badge";

const fill = { ok: "bg-primary", warning: "bg-warning", over: "bg-danger" } as const;

/** A small labelled bar; its value is always written next to it. */
function MiniBar({ percent, label, className }: { percent: number; label: string; className: string }) {
  const width = Math.min(percent, 100);
  return (
    <div className="grid min-w-24 gap-1">
      <span className="tabular-nums text-sm">{label}</span>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={width} className="h-1.5 overflow-hidden rounded-pill bg-muted">
        <div className={cn("h-full rounded-pill", className)} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

/** The engaged campaigns, one compact row each: calendar and budget side by side, status, link to the campaign. */
export function DashboardCampaigns({ campaigns, today }: { campaigns: CampaignView[]; today: string }) {
  const t = useTranslations("Campaigns.dashboard");
  const tp = useTranslations("Campaigns.progress");
  const rows = campaigns.map((c) => {
    const time = timeProgress(c.startsAt, c.endsAt, today);
    const budget = percentOf(c.spent, c.budget);
    return {
      c,
      time,
      timeLabel: time.day > 0 ? t("dayOf", { day: time.day, total: time.total }) : tp("startsIn", { days: time.startsIn }),
      budget,
      budgetLabel: t("budgetUsed", { percent: budget.toLocaleString("fr-FR") }),
      alert: alertFor(c.spent, c.budget, c.warnAt),
    };
  });

  return (
    <Card className="grid content-start gap-3" aria-labelledby="current-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="current-title" className="text-lg font-semibold">{t("current")}</h2>
        <Button asChild variant="ghost" size="sm"><Link href="/app/campagnes">{t("seeAll")}<ArrowRight className="rtl:rotate-180" /></Link></Button>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-input p-4 text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          {/* >= md: a table; below: a stacked list (no horizontal scroll on phones) */}
          <table className="hidden w-full text-start md:table">
            <thead className="text-sm text-muted-foreground">
              <tr>
                <th scope="col" className="pb-2 text-start font-medium">{t("colCampaign")}</th>
                <th scope="col" className="pb-2 text-start font-medium">{t("colCalendar")}</th>
                <th scope="col" className="pb-2 text-start font-medium">{t("colBudget")}</th>
                <th scope="col" className="pb-2 text-start font-medium">{t("colStatus")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.c.id} className="border-t border-border">
                  <th scope="row" className="py-3 pe-3 text-start font-medium">
                    <Link href={`/app/campagnes/${r.c.id}`} className="inline-flex min-h-11 items-center underline-offset-4 [overflow-wrap:anywhere] hover:underline">{r.c.name}</Link>
                  </th>
                  <td className="py-3 pe-3"><MiniBar percent={r.time.percent} label={r.timeLabel} className="bg-primary" /></td>
                  <td className="py-3 pe-3"><MiniBar percent={r.budget} label={r.budgetLabel} className={fill[r.alert]} /></td>
                  <td className="py-3"><CampaignStatusBadge status={r.c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="grid gap-3 md:hidden">
            {rows.map((r) => (
              <li key={r.c.id} className="grid gap-2 border-t border-border pt-3">
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/app/campagnes/${r.c.id}`} className="inline-flex min-h-11 items-center font-medium underline-offset-4 [overflow-wrap:anywhere] hover:underline">{r.c.name}</Link>
                  <CampaignStatusBadge status={r.c.status} className="shrink-0" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <MiniBar percent={r.time.percent} label={r.timeLabel} className="bg-primary" />
                  <MiniBar percent={r.budget} label={r.budgetLabel} className={fill[r.alert]} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
