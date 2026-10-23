import { CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { CampaignView } from "@/lib/campaigns/schemas";
import { isAheadOfPace, percentOf, timeProgress } from "@/lib/campaigns/types";
import { cn } from "@/lib/utils";

/** A labelled bar; the value is always written out next to it, never colour alone. */
function Bar({ label, value, percent, className }: { label: string; value: string; percent: number; className: string }) {
  const width = Math.min(percent, 100);
  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular font-medium">{value}</span>
      </div>
      <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={width} aria-valuetext={value} className="h-2 overflow-hidden rounded-pill bg-muted">
        <div className={cn("h-full rounded-pill", className)} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

/** One campaign's time elapsed next to its budget used, and whether spending keeps pace with the calendar. */
export function CampaignProgress({ campaign: c, today }: { campaign: CampaignView; today: string }) {
  const t = useTranslations("Campaigns.progress");
  const time = timeProgress(c.startsAt, c.endsAt, today);
  const budget = percentOf(c.spent, c.budget);
  const pct = (p: number) => t("percent", { percent: p.toLocaleString("fr-FR") });
  const started = time.day > 0;
  const ahead = started && isAheadOfPace(budget, time.percent);

  return (
    <div className="grid gap-3 rounded-lg border border-border bg-card p-4">
      <Link href={`/app/campagnes/${c.id}`} className="inline-flex min-h-11 items-center font-semibold underline-offset-4 [overflow-wrap:anywhere] hover:underline">{c.name}</Link>
      <Bar
        label={t("time")}
        value={started ? `${t("day", { day: time.day, total: time.total })} · ${pct(time.percent)}` : t("startsIn", { days: time.startsIn })}
        percent={time.percent}
        className="bg-primary"
      />
      <Bar label={t("budget")} value={pct(budget)} percent={budget} className={ahead ? "bg-warning" : "bg-primary"} />
      {started && (
        <p className={cn("flex items-center gap-1.5 text-sm font-medium", ahead ? "text-warning" : "text-success")}>
          {ahead ? <TriangleAlert className="size-4 shrink-0" aria-hidden="true" /> : <CircleCheck className="size-4 shrink-0" aria-hidden="true" />}
          {t(ahead ? "ahead" : "onPace")}
        </p>
      )}
    </div>
  );
}
