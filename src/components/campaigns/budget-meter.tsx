import { CircleAlert, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import type { BudgetAlert } from "@/lib/campaigns/types";
import { cn } from "@/lib/utils";
import { formatTnd } from "./format";

const fill = { ok: "bg-primary", warning: "bg-warning", over: "bg-danger" } as const;

/** Spent against the budget as a bar, with the numbers and the alert also written out: never colour alone. */
export function BudgetMeter({ spent, budget, percent, alert, className }: {
  spent: number; budget: number; percent: number; alert: BudgetAlert; className?: string;
}) {
  const t = useTranslations("Campaigns.meter");
  const value = t("value", { spent: formatTnd(spent), budget: formatTnd(budget) });
  return (
    <div className={cn("grid gap-1.5", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="text-muted-foreground">{t("label")}</span>
        <span className="tabular font-medium">{value} · {t("percent", { percent: percent.toLocaleString("fr-FR") })}</span>
      </div>
      <div
        role="meter"
        aria-label={t("label")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(percent, 100)}
        aria-valuetext={`${value}, ${t("percent", { percent: percent.toLocaleString("fr-FR") })}`}
        className="h-2.5 overflow-hidden rounded-pill bg-muted"
      >
        <div className={cn("h-full rounded-pill", fill[alert])} style={{ width: `${Math.min(percent, 100)}%` }} />
      </div>
      {alert !== "ok" && (
        <p className={cn("flex items-center gap-1.5 text-sm font-medium", alert === "over" ? "text-danger" : "text-warning")}>
          {alert === "over" ? <CircleAlert className="size-4 shrink-0" aria-hidden="true" /> : <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />}
          {t(alert)}
        </p>
      )}
    </div>
  );
}
