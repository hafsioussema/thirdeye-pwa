import { useTranslations } from "next-intl";
import type { BudgetAlert } from "@/lib/campaigns/types";
import { cn } from "@/lib/utils";
import { formatTnd } from "./format";

const fill = { ok: "bg-primary", warning: "bg-warning", over: "bg-danger" } as const;

/**
 * Spent against the budget as a bar only: the campaign header already writes the figures (planned, spent, remaining)
 * and the alert banner under it says what to do, so the bar never repeats them. Screen readers get the full value.
 */
export function BudgetMeter({ spent, budget, percent, alert, className }: {
  spent: number; budget: number; percent: number; alert: BudgetAlert; className?: string;
}) {
  const t = useTranslations("Campaigns.meter");
  const value = t("value", { spent: formatTnd(spent), budget: formatTnd(budget) });
  const pct = t("percent", { percent: percent.toLocaleString("fr-FR") });
  return (
    <div
      role="meter"
      aria-label={t("label")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(percent, 100)}
      aria-valuetext={`${value}, ${pct}${alert === "ok" ? "" : `, ${t(alert)}`}`}
      className={cn("h-2.5 overflow-hidden rounded-pill bg-muted", className)}
    >
      <div className={cn("h-full rounded-pill", fill[alert])} style={{ width: `${Math.min(percent, 100)}%` }} />
    </div>
  );
}
