import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { CampaignView } from "@/lib/campaigns/schemas";
import { alertFor, percentOf } from "@/lib/campaigns/types";
import { cn } from "@/lib/utils";
import { CampaignStatusBadge } from "./campaign-status-badge";
import { formatDay, formatTnd } from "./format";

const fill = { ok: "bg-primary", warning: "bg-warning", over: "bg-danger" } as const;

/** One campaign in the list: the essentials only, the whole card opens it (its actions live on its page). */
export function CampaignItem({ campaign: c }: { campaign: CampaignView }) {
  const t = useTranslations("Campaigns");
  const percent = percentOf(c.spent, c.budget);
  const alert = alertFor(c.spent, c.budget, c.warnAt);
  const budget = t("listBudget", { spent: formatTnd(c.spent), budget: formatTnd(c.budget), percent: percent.toLocaleString("fr-FR") });

  return (
    <Link
      href={`/app/campagnes/${c.id}`}
      className="group grid content-start gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground transition-colors hover:border-input hover:bg-muted/40 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h3 className="text-lg font-semibold [overflow-wrap:anywhere] group-hover:underline group-hover:underline-offset-4">{c.name}</h3>
          <p className="text-sm text-muted-foreground">{c.client} · {c.missionLabel ?? t(`types.${c.type}`)}</p>
        </div>
        <CampaignStatusBadge status={c.status} className="shrink-0" />
      </div>
      <p className="text-sm">{t("period", { from: formatDay(c.startsAt), to: formatDay(c.endsAt) })}</p>
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="tabular-nums text-muted-foreground">{budget}</span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
        </div>
        <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-pill bg-muted">
          <div className={cn("h-full rounded-pill", fill[alert])} style={{ width: `${Math.min(percent, 100)}%` }} />
        </div>
      </div>
    </Link>
  );
}
