import { CircleAlert, CircleCheck, TrendingUp, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { Forecast } from "@/lib/campaigns/forecast";
import { formatDay, formatTnd } from "./format";

const tone = { on_track: "success", at_risk: "warning", over: "danger" } as const;
const icon = { on_track: <CircleCheck />, at_risk: <TriangleAlert />, over: <CircleAlert /> };

/** The computed forecast (no AI), in plain sentences. The AI explanation, when added, sits under it. */
export function ForecastCard({ forecast: f, children }: { forecast: Forecast; children?: React.ReactNode }) {
  const t = useTranslations("Campaigns.forecast");
  return (
    <Card className="grid gap-3 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-semibold"><TrendingUp className="size-5 text-primary" aria-hidden="true" />{t("title")}</h2>
        {f.status !== "not_enough_data" && <Badge tone={tone[f.status]} icon={icon[f.status]}>{t(`status.${f.status}`)}</Badge>}
      </div>

      {f.status === "not_enough_data" ? (
        <p className="text-muted-foreground">{t("notEnough")}</p>
      ) : (
        <div className="grid gap-1.5">
          {f.daysLeft === 0 ? (
            <p>{t("ended")}</p>
          ) : (
            <>
              <p>{t("pace", { rate: formatTnd(f.dailyRate) })}</p>
              <p>{t("projected", { total: formatTnd(f.projectedTotal), percent: f.projectedPercent.toLocaleString("fr-FR") })}</p>
              {f.exhaustionDate && <p className="font-medium text-warning">{t("exhaustion", { date: formatDay(f.exhaustionDate) })}</p>}
            </>
          )}
          <p className="text-sm text-muted-foreground">{t("basis", { count: f.basedOn })}</p>
        </div>
      )}
      {children}
    </Card>
  );
}
