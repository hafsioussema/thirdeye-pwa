"use client";

import { CalendarDays, Check, Database, ExternalLink, Globe, Lightbulb, MapPin, MessageSquareQuote, Target, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { governorateLabel } from "@/lib/campaigns/governorates";
import type { AdoptStrategyView, StrategyPlanView, StrategyView } from "@/lib/campaigns/strategy-schema";
import { dayCount, sumTnd } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { formatDay, formatTnd } from "./format";


/** First day of each month inside [from, to], for the timeline's ticks. */
function monthTicks(from: string, to: string) {
  const ticks: string[] = [];
  let d = new Date(`${from.slice(0, 7)}-01T00:00:00Z`);
  while (d.toISOString().slice(0, 10) <= to) {
    const day = d.toISOString().slice(0, 10);
    if (day >= from) ticks.push(day);
    d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  }
  return ticks;
}

/** All the plan's campaigns on one line per campaign, across the period. Bars are links to the matching card. */
function Timeline({ strategy, selected }: { strategy: StrategyView; selected: Set<number> }) {
  const t = useTranslations("Campaigns.strategy");
  const { startsAt: from, endsAt: to } = strategy.input;
  const total = dayCount(from, to);
  const pos = (day: string) => (Math.max(0, dayCount(from, day) - 1) / total) * 100;
  const month = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
  return (
    <div className="grid gap-2" role="img" aria-label={t("timeline.label", { count: strategy.plans.length })}>
      <div className="relative h-5 text-xs text-muted-foreground" aria-hidden="true">
        {monthTicks(from, to).map((d) => (
          <span key={d} className="absolute top-0 -translate-x-1/2 whitespace-nowrap first:translate-x-0" style={{ left: `${pos(d)}%` }}>{month.format(new Date(`${d}T00:00:00Z`))}</span>
        ))}
      </div>
      <ul className="grid gap-1.5" aria-hidden="true">
        {strategy.plans.map((p) => (
          <li key={p.index} className="relative h-7 rounded-sm bg-muted">
            <a
              href={`#plan-${p.index}`}
              tabIndex={-1}
              className={cn(
                "absolute inset-y-0 flex min-w-[2%] items-center overflow-hidden rounded-sm px-2 text-xs font-medium text-ellipsis whitespace-nowrap",
                p.campaignId ? "bg-success-soft text-success" : selected.has(p.index) ? "bg-primary text-primary-foreground" : "bg-card text-foreground ring-1 ring-input",
              )}
              style={{ left: `${pos(p.startsAt)}%`, width: `${Math.max(2, (p.days / total) * 100)}%` }}
            >
              {p.title}
            </a>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t("timeline.legend")}</p>
    </div>
  );
}

function PlanCard({ plan, today, checked, onToggle }: { plan: StrategyPlanView; today: string; checked: boolean; onToggle: () => void }) {
  const t = useTranslations("Campaigns.strategy");
  const tc = useTranslations("Campaigns");
  const passed = plan.startsAt < today;
  const adoptable = !plan.campaignId && !passed;
  return (
    <li id={`plan-${plan.index}`} className={cn("grid scroll-mt-24 content-between gap-4 rounded-md border bg-card p-4", checked ? "border-primary" : "border-border")}>
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-pill bg-muted px-2.5 py-0.5 text-xs font-medium">{tc(`types.${plan.type}`)}</span>
          <span className="inline-flex items-center gap-1 rounded-pill bg-muted px-2.5 py-0.5 text-xs font-medium"><MapPin className="size-3" aria-hidden="true" />{governorateLabel(plan.governorate)}</span>
          {plan.event && <span className="rounded-pill bg-pop/15 px-2.5 py-0.5 text-xs font-medium">{plan.event.approximate ? t("plan.eventApprox", { label: plan.event.label }) : plan.event.label}</span>}
        </div>
        <h3 className="text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{plan.title}</h3>
        <p className="flex items-center gap-1.5 text-sm font-medium"><CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{t("plan.dates", { from: formatDay(plan.startsAt), to: formatDay(plan.endsAt), days: plan.days })}</p>
        {plan.rationale && <p className="text-sm text-muted-foreground">{plan.rationale}</p>}
        {plan.expected && <p className="flex gap-1.5 text-sm"><Target className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><span>{plan.expected}</span></p>}
      </div>

      <dl className="grid grid-cols-2 gap-2 border-t border-border pt-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">{t("plan.budget")}</dt><dd className="text-lg font-bold tabular-nums">{formatTnd(plan.budget)}</dd></div>
        <div><dt className="text-xs text-muted-foreground">{t("plan.promoters")}</dt><dd className="flex items-center gap-1 font-medium"><Users className="size-4 text-muted-foreground" aria-hidden="true" />{plan.promoters} · {formatTnd(plan.costs.promoters)}</dd></div>
        <div className="col-span-2">
          <dt className="text-xs text-muted-foreground">{t("plan.stand")}</dt>
          <dd className="flex flex-wrap items-center gap-2 font-medium">
            {formatTnd(plan.costs.stands)}
            <Badge tone={plan.costs.standSource === "platform" ? "success" : "warning"} className="px-2 py-0 text-xs" icon={plan.costs.standSource === "platform" ? <Database /> : <Lightbulb />}>
              {t(`source.${plan.costs.standSource}`)}
            </Badge>
          </dd>
        </div>
      </dl>

      {plan.campaignId ? (
        <Button asChild variant="outline" size="sm" className="w-full"><Link href={`/app/campagnes/${plan.campaignId}`}><Check />{t("plan.open")}</Link></Button>
      ) : passed ? (
        <p className="text-sm text-muted-foreground">{t("plan.passed")}</p>
      ) : (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-sm border border-input px-3 font-medium hover:bg-muted">
          <input type="checkbox" className="size-5 accent-primary" checked={checked} disabled={!adoptable} onChange={onToggle} />
          {t("plan.choose")}<span className="sr-only">: {plan.title}</span>
        </label>
      )}
    </li>
  );
}

/**
 * A saved AI strategy: the strategy itself, where its facts come from, every campaign on a timeline and as cards. The
 * brand ticks the campaigns it wants and creates them as drafts in one go; adopted ones link to their campaign.
 */
export function StrategyPlan({ initial, today }: { initial: StrategyView; today: string }) {
  const t = useTranslations("Campaigns.strategy");
  const tc = useTranslations("Campaigns");
  const router = useRouter();
  const toast = useToast();
  const [confirm, confirmDialog] = useConfirm();
  const [strategy, setStrategy] = React.useState(initial);
  const [selected, setSelected] = React.useState<Set<number>>(new Set());
  const [busy, setBusy] = React.useState(false);
  const s = strategy.strategy;
  const chosen = strategy.plans.filter((p) => selected.has(p.index));
  const chosenTotal = sumTnd(chosen.map((p) => p.budget));
  const open = strategy.plans.filter((p) => !p.campaignId && p.startsAt >= today);

  const toggle = (i: number) => setSelected((cur) => {
    const next = new Set(cur);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    return next;
  });

  async function adopt() {
    if (!chosen.length || busy) return;
    setBusy(true);
    const r = await api<AdoptStrategyView>(`/api/campaigns/strategies/${strategy.id}/adopt`, { method: "POST", body: { plans: chosen.map((p) => p.index) } });
    setBusy(false);
    if (!r.ok) return toast({ tone: "error", text: r.network ? t("errors.network") : t("errors.adopt") });
    setStrategy(r.data.strategy);
    setSelected(new Set());
    toast({
      tone: r.data.skipped.length ? "error" : "ok",
      text: r.data.skipped.length ? t("adopt.partial", { created: r.data.created.length, skipped: r.data.skipped.length }) : t("adopt.done", { count: r.data.created.length }),
      ...(r.data.created.length > 0 && { action: { label: t("adopt.see"), run: () => router.push("/app/campagnes?status=draft") } }),
    });
    router.refresh();
  }

  async function remove() {
    const ok = await confirm({ title: t("delete.title"), body: t("delete.body"), confirmLabel: t("delete.confirm"), destructive: true });
    if (!ok) return;
    const r = await api(`/api/campaigns/strategies/${strategy.id}`, { method: "DELETE" });
    if (!r.ok) return toast({ tone: "error", text: t("errors.delete") });
    router.push("/app/campagnes/strategie");
    router.refresh();
  }

  const src = strategy.sources;
  const objective = strategy.input.objectiveLabel ?? (strategy.input.objective ? tc(`objectives.${strategy.input.objective}`) : "");

  return (
    <div className="grid gap-6">
      {confirmDialog}

      <section className="grid gap-4 rounded-lg border border-border bg-card p-4 sm:p-6" aria-labelledby="s-strategy">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid gap-1">
            <h2 id="s-strategy" className="text-xl font-semibold">{t("view.strategy")}</h2>
            <p className="text-sm text-muted-foreground">
              {t("view.inputs", { budget: formatTnd(strategy.input.budget), from: formatDay(strategy.input.startsAt), to: formatDay(strategy.input.endsAt), objective })}
            </p>
            <p className="flex flex-wrap gap-1.5 pt-1">{strategy.input.governorates.map((g) => <span key={g} className="rounded-pill bg-muted px-2.5 py-0.5 text-xs font-medium">{governorateLabel(g)}</span>)}</p>
          </div>
          <Button variant="ghost" size="sm" onClick={remove}><Trash2 />{t("delete.button")}</Button>
        </div>
        {s.summary && <p className="text-base">{s.summary}</p>}
        <dl className="grid gap-4 md:grid-cols-2">
          {s.audience && <div><dt className="text-sm font-semibold">{t("view.audience")}</dt><dd className="text-sm text-muted-foreground">{s.audience}</dd></div>}
          {s.positioning && <div><dt className="text-sm font-semibold">{t("view.positioning")}</dt><dd className="text-sm text-muted-foreground">{s.positioning}</dd></div>}
          {s.whyZone && <div className="md:col-span-2"><dt className="text-sm font-semibold">{t("view.whyZone")}</dt><dd className="text-sm text-muted-foreground">{s.whyZone}</dd></div>}
        </dl>
        {s.keyMessages.length > 0 && (
          <div className="grid gap-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold"><MessageSquareQuote className="size-4 text-muted-foreground" aria-hidden="true" />{t("view.messages")}</p>
            <ul className="flex flex-wrap gap-2">{s.keyMessages.map((m) => <li key={m} className="rounded-md border border-border px-3 py-1.5 text-sm">« {m} »</li>)}</ul>
          </div>
        )}
        {s.tips.length > 0 && (
          <div className="grid gap-1">
            <p className="flex items-center gap-1.5 text-sm font-semibold"><Lightbulb className="size-4 text-muted-foreground" aria-hidden="true" />{t("view.tips")}</p>
            <ul className="list-disc ps-5 text-sm text-muted-foreground">{s.tips.map((m) => <li key={m}>{m}</li>)}</ul>
          </div>
        )}
      </section>

      <section className="grid gap-2 rounded-lg border border-dashed border-input bg-muted/40 p-4" aria-labelledby="s-sources">
        <h2 id="s-sources" className="text-sm font-semibold">{t("view.sources")}</h2>
        <ul className="flex flex-wrap gap-2 text-sm">
          <li><Badge tone={src.stands ? "success" : "warning"} icon={<Database />}>{t("view.srcStands", { count: src.stands })}</Badge></li>
          <li><Badge tone={src.pastCampaigns ? "success" : "neutral"} icon={<Database />}>{t("view.srcPast", { count: src.pastCampaigns })}</Badge></li>
          <li><Badge tone="success" icon={<Users />}>{t("view.srcPromoters", { count: src.promoters })}</Badge></li>
          <li><Badge tone="info" icon={<CalendarDays />}>{t("view.srcEvents", { count: src.events })}</Badge></li>
          <li><Badge tone={src.web.length ? "info" : "neutral"} icon={<Globe />}>{!src.webAsked ? t("view.srcWebOff") : src.web.length ? t("view.srcWeb", { count: src.web.length }) : t("view.srcWebNone")}</Badge></li>
        </ul>
        {src.web.length > 0 && (
          <ul className="grid gap-1 text-sm">
            {src.web.map((w) => (
              <li key={w.url}><a href={w.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline [overflow-wrap:anywhere]">{w.title}<ExternalLink className="size-3 shrink-0" aria-hidden="true" /></a></li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-4" aria-labelledby="s-plans">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="s-plans" className="text-xl font-semibold">{t("view.plans", { count: strategy.plans.length })}</h2>
          <p className="text-sm text-muted-foreground">{t("view.planned", { planned: formatTnd(strategy.plannedTotal), budget: formatTnd(strategy.input.budget) })}</p>
        </div>
        {strategy.plans.length === 0 ? (
          <p className="rounded-md border border-dashed border-input bg-card p-4 text-sm text-muted-foreground">{t("view.none")}</p>
        ) : (
          <>
            <div className="rounded-lg border border-border bg-card p-4"><Timeline strategy={strategy} selected={selected} /></div>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {strategy.plans.map((p) => <PlanCard key={p.index} plan={p} today={today} checked={selected.has(p.index)} onToggle={() => toggle(p.index)} />)}
            </ul>
          </>
        )}
        <p className="text-xs text-muted-foreground">{t("view.disclaimer")}</p>
      </section>

      {open.length > 0 && (
        <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3 shadow-lg md:bottom-4">
          <p className="text-sm">
            {chosen.length ? t("adopt.summary", { count: chosen.length, total: formatTnd(chosenTotal) }) : t("adopt.hint")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set(open.map((p) => p.index)))}>{t("adopt.all")}</Button>
            <Button variant="pop" onClick={adopt} disabled={!chosen.length || busy} aria-busy={busy}>{busy ? t("adopt.loading") : t("adopt.button", { count: chosen.length })}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

