"use client";

import { CircleAlert, CircleCheck, Sparkles, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { InsightView } from "@/lib/campaigns/insight-schema";
import { api } from "@/lib/client/api";

const tone = { faible: "success", moyen: "warning", eleve: "danger" } as const;
const icon = { faible: <CircleCheck />, moyen: <TriangleAlert />, eleve: <CircleAlert /> };

/** "Analyser avec l'IA": calls the model only on click (each call costs), never on page load. */
export function InsightPanel({ campaignId }: { campaignId: string }) {
  const t = useTranslations("Campaigns.insight");
  const [insight, setInsight] = React.useState<InsightView | null>(null);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function run() {
    setPending(true);
    setError(null);
    const r = await api<InsightView>(`/api/campaigns/${campaignId}/forecast/insight`, { method: "POST" });
    setPending(false);
    if (r.ok) return setInsight(r.data);
    setError(r.status === 429 ? t("errors.rate") : r.status === 503 ? t("errors.disabled") : t("errors.failed"));
  }

  return (
    <div className="grid gap-3 border-t border-border pt-3">
      <Button variant="outline" className="justify-self-start" onClick={run} disabled={pending} aria-busy={pending}>
        <Sparkles />{pending ? t("loading") : insight ? t("again") : t("button")}
      </Button>
      <div aria-live="polite" className="grid gap-3">
        {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
        {insight && !pending && (
          <section aria-label={t("title")} className="grid gap-3 rounded-md bg-muted p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-primary" aria-hidden="true" />{t("title")}</h3>
              <Badge tone={tone[insight.risque]} icon={icon[insight.risque]}>{t(`risk.${insight.risque}`)}</Badge>
            </div>
            <p className="[overflow-wrap:anywhere]">{insight.resume}</p>
            {insight.conseils.length > 0 && (
              <div className="grid gap-1">
                <h4 className="text-sm font-semibold">{t("tips")}</h4>
                <ul className="grid list-disc gap-1 ps-5 text-sm">
                  {insight.conseils.map((c) => <li key={c} className="[overflow-wrap:anywhere]">{c}</li>)}
                </ul>
              </div>
            )}
            <p className="text-xs text-muted-foreground">{t("disclaimer", { model: insight.model })}</p>
          </section>
        )}
      </div>
    </div>
  );
}
