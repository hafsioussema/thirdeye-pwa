"use client";

import { Check, Lightbulb, Package, RefreshCw, Sparkles, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { IdeaView, IdeasView } from "@/lib/campaigns/ideas-schema";
import type { CampaignObjective, CampaignProducts, CampaignType } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { formatTnd } from "./format";

/**
 * AI campaign ideas for the chosen objective, mission type, products and budget, with the brand's own equipment. Ideas
 * are only suggestions: "Utiliser" fills the form, the brand still reviews everything before creating.
 * Once asked for, the ideas follow the form: any change to the objective, type, products, budget or dates asks again
 * after a short pause, and only the answer to the latest inputs is shown. Nothing is asked before the first click.
 */
export function IdeasPanel({ objective, objectiveLabel, type, missionLabel, products, budget, startsAt, endsAt, onUse }: {
  /** A standard objective, or the brand's own wording in objectiveLabel (one of the two). */
  objective: CampaignObjective | null; objectiveLabel: string | null;
  /** The mission: its standard type, and the brand's own name for it when it has one. */
  type: CampaignType; missionLabel: string | null;
  products: CampaignProducts | null; budget: number | null; startsAt: string; endsAt: string; onUse: (idea: IdeaView) => void;
}) {
  const t = useTranslations("Campaigns.ideas");
  const tc = useTranslations("Campaigns");
  const [result, setResult] = React.useState<IdeasView | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [used, setUsed] = React.useState<number | null>(null);
  /** The brand asked once: from then on, ideas follow the form. */
  const [following, setFollowing] = React.useState(false);
  /** Each request's number: an answer to older inputs, arriving late, is ignored. */
  const latest = React.useRef(0);
  const ready = (objective !== null || objectiveLabel !== null) && budget !== null && products !== null;
  const dates = startsAt && endsAt && endsAt >= startsAt ? { startsAt, endsAt } : null;
  /** What the ideas depend on, as one value; askedFor is the last one sent. */
  const inputs = [objective, objectiveLabel, type, missionLabel, budget, dates?.startsAt, dates?.endsAt, products?.categories.join(","), products?.names.join(",")].join("|");
  const goal = objectiveLabel !== null ? { objectiveLabel } : { objective };
  const askedFor = React.useRef<string | null>(null);

  async function ask() {
    if (!ready) return;
    askedFor.current = inputs;
    const id = ++latest.current;
    setFollowing(true);
    setLoading(true);
    setError(null);
    const r = await api<IdeasView>("/api/campaigns/ideas", { method: "POST", body: { ...goal, type, ...(missionLabel && { missionLabel }), products, budget, ...dates } });
    if (id !== latest.current) return; // the form changed meanwhile: a newer request answers
    setLoading(false);
    setUsed(null);
    if (r.ok) return setResult(r.data);
    setError(r.network ? t("errors.network") : r.status === 429 ? t("errors.rate") : r.status === 503 ? t("errors.disabled") : t("errors.failed"));
  }

  // Ideas made for other inputs never stay on screen: changed inputs ask again after a pause (typing a budget sends
  // one request, not one per key); inputs no longer complete clear them.
  const refresh = React.useEffectEvent(() => {
    if (inputs === askedFor.current) return; // these ideas are already for these inputs
    if (!ready) {
      askedFor.current = inputs;
      latest.current++;
      setResult(null);
      setLoading(false);
      return;
    }
    void ask();
  });
  React.useEffect(() => {
    if (!following) return;
    const timer = setTimeout(refresh, 1000);
    return () => clearTimeout(timer);
  }, [following, inputs]);

  return (
    <div className="grid gap-3 rounded-md border border-dashed border-input bg-muted/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-0.5">
          <p className="flex items-center gap-1.5 font-semibold"><Sparkles className="size-4 shrink-0 text-pop-strong" aria-hidden="true" />{t("title")}</p>
          <p className="text-sm text-muted-foreground">{ready ? t("lead") : t("needInputs")}</p>
          {following && <p className="text-sm text-muted-foreground">{t("following")}</p>}
        </div>
        <Button type="button" variant="outline" onClick={ask} disabled={!ready || loading} aria-busy={loading}>
          {result ? <RefreshCw /> : <Lightbulb />}
          {loading ? t("loading") : result ? t("again") : t("button")}
        </Button>
      </div>

      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}

      <div aria-live="polite" aria-busy={loading} className={cn("grid gap-3 transition-opacity motion-reduce:transition-none", loading && result && "opacity-60")}>
        {result && result.ideas.length === 0 && <p className="text-sm text-muted-foreground">{t("none")}</p>}
        {result && result.ideas.length > 0 && (
          <>
            <ul className="grid gap-3 md:grid-cols-3">
              {result.ideas.map((idea, i) => (
                <li key={`${result.generatedAt}-${i}`} className={cn("grid content-between gap-4 rounded-md border bg-card p-4", used === i ? "border-primary" : "border-border")}>
                  <div className="grid gap-2">
                    <span className="justify-self-start rounded-pill bg-muted px-2.5 py-0.5 text-xs font-medium">{missionLabel ?? tc(`types.${idea.type}`)}</span>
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
