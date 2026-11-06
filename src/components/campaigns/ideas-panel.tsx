"use client";

import { Check, Lightbulb, Package, RefreshCw, Sparkles, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { IdeaView, IdeasView } from "@/lib/campaigns/ideas-schema";
import type { CampaignObjective, CampaignType } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { formatTnd } from "./format";

/**
 * AI campaign ideas for the chosen objective, mission type and budget, with the brand's own equipment. Ideas are only
 * suggestions: "Utiliser" fills the form, the brand still reviews everything before creating. The form remounts this
 * panel (key) when the objective or the type changes, so ideas made for other choices never linger.
 */
export function IdeasPanel({ objective, type, budget, startsAt, endsAt, onUse }: {
  objective: CampaignObjective | null; type: CampaignType; budget: number | null; startsAt: string; endsAt: string; onUse: (idea: IdeaView) => void;
}) {
  const t = useTranslations("Campaigns.ideas");
  const tc = useTranslations("Campaigns");
  const [result, setResult] = React.useState<IdeasView | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [used, setUsed] = React.useState<number | null>(null);
  const ready = objective !== null && budget !== null;

  async function ask() {
    if (!ready) return;
    setLoading(true);
    setError(null);
    setUsed(null);
    const dates = startsAt && endsAt && endsAt >= startsAt ? { startsAt, endsAt } : {};
    const r = await api<IdeasView>("/api/campaigns/ideas", { method: "POST", body: { objective, type, budget, ...dates } });
    setLoading(false);
    if (r.ok) return setResult(r.data);
    setError(r.network ? t("errors.network") : r.status === 429 ? t("errors.rate") : r.status === 503 ? t("errors.disabled") : t("errors.failed"));
  }

  return (
    <div className="grid gap-3 rounded-md border border-dashed border-input bg-muted/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-0.5">
          <p className="flex items-center gap-1.5 font-semibold"><Sparkles className="size-4 shrink-0 text-pop-strong" aria-hidden="true" />{t("title")}</p>
          <p className="text-sm text-muted-foreground">{ready ? t("lead") : t("needInputs")}</p>
        </div>
        <Button type="button" variant="outline" onClick={ask} disabled={!ready || loading} aria-busy={loading}>
          {result ? <RefreshCw /> : <Lightbulb />}
          {loading ? t("loading") : result ? t("again") : t("button")}
        </Button>
      </div>

      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}

      <div aria-live="polite" className="grid gap-3">
        {result && result.ideas.length === 0 && <p className="text-sm text-muted-foreground">{t("none")}</p>}
        {result && result.ideas.length > 0 && (
          <>
            <ul className="grid gap-3 md:grid-cols-3">
              {result.ideas.map((idea, i) => (
                <li key={`${result.generatedAt}-${i}`} className={cn("grid content-between gap-4 rounded-md border bg-card p-4", used === i ? "border-primary" : "border-border")}>
                  <div className="grid gap-2">
                    <span className="justify-self-start rounded-pill bg-muted px-2.5 py-0.5 text-xs font-medium">{tc(`types.${idea.type}`)}</span>
                    <h3 className="text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{idea.title}</h3>
                    <p className="text-sm text-muted-foreground">{idea.description}</p>
                  </div>

                  <div className="grid gap-2 text-sm">
                    <p className="flex items-center gap-1.5 font-medium"><Users className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{t("promoters", { count: idea.promoters })}</p>
                    {idea.logistics.length > 0 && (
                      <div className="grid gap-1.5">
                        <p className="flex items-center gap-1.5 font-medium"><Package className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{t("logistics")}</p>
                        <ul className="flex flex-wrap gap-1.5">
                          {idea.logistics.map((l) => (
                            <li key={l.itemId} className="rounded-pill border border-border px-2.5 py-0.5 text-xs">
                              {l.quantity > 1 ? t("item", { label: l.label, quantity: l.quantity }) : l.label}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  <div className="grid gap-3 border-t border-border pt-3">
                    <div>
                      <p className="text-xs text-muted-foreground">{t("costLabel")}</p>
                      <p className="text-xl font-bold tabular-nums">{formatTnd(idea.estimatedCost)}</p>
                      <p className="text-xs text-muted-foreground">{t("costNote", { days: result.days })}</p>
                    </div>
                    <Button type="button" variant={used === i ? "default" : "outline"} size="sm" className="w-full" onClick={() => { onUse(idea); setUsed(i); }}>
                      {used === i ? <><Check />{t("used")}</> : t("use")}<span className="sr-only">: {idea.title}</span>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">{t("disclaimer")}</p>
          </>
        )}
      </div>
    </div>
  );
}
