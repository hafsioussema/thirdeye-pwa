"use client";

import { Check, ChevronDown, Globe, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { GOVERNORATES, type GovernorateId } from "@/lib/campaigns/governorates";
import type { StrategyView } from "@/lib/campaigns/strategy-schema";
import { CAMPAIGN_OBJECTIVES, PRODUCT_CATEGORIES, dayCount, type CampaignObjective, type ProductCategory } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { formatTnd, parseTnd } from "./format";

const MAX_ZONE = 8;
const MAX_CATEGORIES = 5;
const BUDGET_PRESETS = [5_000, 10_000, 20_000, 50_000];
const PERIOD_PRESETS = [30, 90, 180] as const;

/** The 24 governorates grouped by region, in the list's order. */
const REGIONS = GOVERNORATES.reduce<{ name: string; ids: GovernorateId[] }[]>((out, g) => {
  const r = out.find((x) => x.name === g.region);
  if (r) r.ids.push(g.id);
  else out.push({ name: g.region, ids: [g.id] });
  return out;
}, []);
const LABEL = new Map(GOVERNORATES.map((g) => [g.id, g.label]));

/** "YYYY-MM-DD" plus n days. */
const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** A pill that toggles. */
function Chip({ on, disabled, onClick, children, className }: { on: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled && !on}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-pill border px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted",
        className,
      )}
    >
      {on && <Check className="size-4" aria-hidden="true" />}
      {children}
    </button>
  );
}

/** A numbered step: number, title, a ✓ once filled, and its controls. */
function Step({ n, title, done, aside, children }: { n: number; title: string; done: boolean; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-3 border-t border-border pt-5 first:border-t-0 first:pt-0">
      <legend className="sr-only">{title}</legend>
      <div className="flex flex-wrap items-center justify-between gap-2" aria-hidden="true">
        <p className="flex items-center gap-2.5 text-lg font-semibold">
          <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-sm", done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
            {done ? <Check className="size-4" /> : n}
          </span>
          {title}
        </p>
        {aside}
      </div>
      {children}
    </fieldset>
  );
}

/**
 * What the AI plans from, in four steps: budget and period, zone (1 to 8 governorates, by region), objective, products.
 * Product names, notes and web search are optional, folded under "Plus de précisions". On success the saved strategy
 * opens on its own page, where the brand picks campaigns.
 */
export function StrategyForm({ today, defaultEnd, aiEnabled }: { today: string; defaultEnd: string; aiEnabled: boolean }) {
  const t = useTranslations("Campaigns.strategy");
  const tc = useTranslations("Campaigns");
  const router = useRouter();
  const [budget, setBudget] = React.useState("");
  const [zone, setZone] = React.useState<GovernorateId[]>([]);
  const [startsAt, setStartsAt] = React.useState(today);
  const [endsAt, setEndsAt] = React.useState(defaultEnd);
  const [objective, setObjective] = React.useState<CampaignObjective>("ventes");
  const [categories, setCategories] = React.useState<ProductCategory[]>([]);
  const [names, setNames] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [web, setWeb] = React.useState(true);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const amount = parseTnd(budget);
  const budgetOk = amount !== null && amount > 0;
  const datesOk = Boolean(startsAt && endsAt && endsAt >= startsAt && endsAt >= today);
  const days = datesOk ? dayCount(startsAt, endsAt) : null;
  const missing = [
    !budgetOk && t("form.missing.budget"),
    !datesOk && t("form.missing.period"),
    zone.length === 0 && t("form.missing.zone"),
    categories.length === 0 && t("form.missing.products"),
  ].filter((m): m is string => Boolean(m));
  const ready = aiEnabled && missing.length === 0;
  const toggle = <T,>(list: T[], v: T, max: number) => (list.includes(v) ? list.filter((x) => x !== v) : list.length < max ? [...list, v] : list);

  /** Selects a whole region (as much as fits under the max), or clears it when it is all selected. */
  function toggleRegion(ids: GovernorateId[]) {
    setZone((z) => {
      if (ids.every((id) => z.includes(id))) return z.filter((id) => !ids.includes(id));
      const add = ids.filter((id) => !z.includes(id)).slice(0, MAX_ZONE - z.length);
      return [...z, ...add];
    });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || loading) return;
    setLoading(true);
    setError(null);
    const productNames = [...new Set(names.split(",").map((n) => n.trim()).filter((n) => n.length >= 2))].slice(0, 10);
    const r = await api<StrategyView>("/api/campaigns/strategies", {
      method: "POST",
      body: { budget: amount, governorates: zone, startsAt, endsAt, objective, products: { categories, names: productNames }, ...(notes.trim().length >= 2 && { notes: notes.trim().slice(0, 300) }), web },
    });
    if (r.ok) return router.push(`/app/campagnes/strategie/${r.data.id}`);
    setLoading(false);
    setError(r.network ? t("errors.network") : r.status === 429 ? t("errors.rate") : r.status === 503 ? t("errors.disabled") : r.status === 400 ? t("errors.invalid") : t("errors.failed"));
  }

  const counter = (count: number, max: number) => (
    <span className={cn("rounded-pill px-2.5 py-0.5 text-sm font-medium tabular-nums", count ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
      {t("form.count", { count, max })}
    </span>
  );

  return (
    <form onSubmit={submit} className="grid gap-5 rounded-lg border border-border bg-card p-4 sm:p-6" aria-busy={loading}>
      {/* 1. Budget and period */}
      <Step n={1} title={t("form.step1")} done={budgetOk && datesOk}>
        <div className="grid gap-2">
          <Field id="s-budget" label={t("form.budget")} inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="10 000" required />
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("form.budget")}>
            {BUDGET_PRESETS.map((v) => (
              <Chip key={v} on={amount === v} onClick={() => setBudget(String(v))}>{formatTnd(v)}</Chip>
            ))}
          </div>
        </div>
        <div className="grid gap-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="s-from" label={t("form.from")} type="date" min={today} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
            <Field id="s-to" label={t("form.to")} type="date" min={startsAt || today} value={endsAt} onChange={(e) => setEndsAt(e.target.value)} required error={startsAt && endsAt && endsAt < startsAt ? t("form.datesError") : undefined} />
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t("form.periodPresets")}>
            {PERIOD_PRESETS.map((d) => {
              const end = plusDays(startsAt || today, d - 1);
              return <Chip key={d} on={endsAt === end} onClick={() => setEndsAt(end)}>{t(`form.period.${d}`)}</Chip>;
            })}
            {days !== null && <span className="text-sm text-muted-foreground">{t("form.days", { days })}</span>}
          </div>
        </div>
      </Step>

      {/* 2. Zone */}
      <Step n={2} title={t("form.zone")} done={zone.length > 0} aside={counter(zone.length, MAX_ZONE)}>
        {zone.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {zone.map((id) => (
              <button key={id} type="button" onClick={() => setZone((z) => z.filter((x) => x !== id))} className="inline-flex min-h-9 items-center gap-1 rounded-pill bg-primary/10 px-3 text-sm font-medium text-primary hover:bg-primary/20" aria-label={t("form.remove", { name: LABEL.get(id) ?? id })}>
                {LABEL.get(id)} <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        )}
        <div className="grid gap-2">
          {REGIONS.map((r) => {
            const picked = r.ids.filter((id) => zone.includes(id)).length;
            const all = picked === r.ids.length;
            return (
              <details key={r.name} className="group rounded-md border border-border" open={r.name === "Grand Tunis" || picked > 0}>
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 font-medium">
                  <span>{r.name}{picked > 0 && <span className="ms-2 text-sm text-primary">({picked})</span>}</span>
                  <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="flex flex-wrap gap-2 border-t border-border p-3">
                  {r.ids.length > 1 && (
                    <button type="button" onClick={() => toggleRegion(r.ids)} disabled={!all && zone.length >= MAX_ZONE} className="inline-flex min-h-11 items-center rounded-pill px-3 text-sm font-medium text-primary underline-offset-4 hover:underline disabled:opacity-50">
                      {all ? t("form.regionNone") : t("form.regionAll")}
                    </button>
                  )}
                  {r.ids.map((id) => (
                    <Chip key={id} on={zone.includes(id)} disabled={zone.length >= MAX_ZONE} onClick={() => setZone((z) => toggle(z, id, MAX_ZONE))}>{LABEL.get(id)}</Chip>
                  ))}
                </div>
              </details>
            );
          })}
        </div>
      </Step>

      {/* 3. Objective */}
      <Step n={3} title={t("form.objective")} done>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label={t("form.objective")}>
          {CAMPAIGN_OBJECTIVES.map((o) => {
            const on = objective === o;
            return (
              <button key={o} type="button" role="radio" aria-checked={on} onClick={() => setObjective(o)} className={cn("flex min-h-12 items-center gap-2 rounded-md border px-3 text-start text-sm font-medium transition-colors", on ? "border-primary bg-primary/10 text-primary" : "border-input bg-card hover:bg-muted")}>
                <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", on ? "border-primary bg-primary text-primary-foreground" : "border-input")}>{on && <Check className="size-3" aria-hidden="true" />}</span>
                {tc(`objectives.${o}`)}
              </button>
            );
          })}
        </div>
      </Step>

      {/* 4. Products */}
      <Step n={4} title={t("form.categories")} done={categories.length > 0} aside={counter(categories.length, MAX_CATEGORIES)}>
        <div className="flex flex-wrap gap-2">
          {PRODUCT_CATEGORIES.map((c) => (
            <Chip key={c} on={categories.includes(c)} disabled={categories.length >= MAX_CATEGORIES} onClick={() => setCategories((l) => toggle(l, c, MAX_CATEGORIES))}>{tc(`productCategories.${c}`)}</Chip>
          ))}
        </div>
      </Step>

      {/* Optional details */}
      <details className="group rounded-md border border-border">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 font-medium">
          <span>{t("form.more")} <span className="text-sm font-normal text-muted-foreground">{t("form.optional")}</span></span>
          <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="grid gap-4 border-t border-border p-4">
          <Field id="s-names" label={t("form.names")} value={names} onChange={(e) => setNames(e.target.value)} maxLength={400} placeholder={t("form.namesPlaceholder")} />
          <div className="grid gap-1.5">
            <Label htmlFor="s-notes">{t("form.notes")}</Label>
            <textarea id="s-notes" rows={3} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("form.notesPlaceholder")} className="w-full rounded-sm border border-input bg-card px-3 py-2 text-base" />
          </div>
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 accent-primary" checked={web} onChange={(e) => setWeb(e.target.checked)} />
            <span className="grid gap-0.5">
              <span className="flex items-center gap-1.5 font-medium"><Globe className="size-4 text-muted-foreground" aria-hidden="true" />{t("form.web")}</span>
              <span className="text-sm text-muted-foreground">{t("form.webHint")}</span>
            </span>
          </label>
        </div>
      </details>

      {/* Submit bar: stays in view at the bottom of the screen */}
      <div className="sticky bottom-0 -mx-4 -mb-4 grid gap-2 rounded-b-lg border-t border-border bg-card/95 p-4 backdrop-blur sm:-mx-6 sm:-mb-6 sm:px-6">
        {!aiEnabled && <p className="text-sm text-muted-foreground">{t("errors.disabled")}</p>}
        {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="pop" disabled={!ready || loading}>
            <Sparkles />{loading ? t("form.loading") : t("form.submit")}
          </Button>
          {loading && <p className="text-sm text-muted-foreground" aria-live="polite">{web ? t("form.loadingWeb") : t("form.loadingHint")}</p>}
          {!loading && aiEnabled && missing.length > 0 && <p className="text-sm text-muted-foreground">{t("form.missingLabel")} {missing.join(", ")}</p>}
          {!loading && ready && days !== null && (
            <p className="text-sm text-muted-foreground">{t("form.summary", { budget: formatTnd(amount ?? 0), days, zones: zone.length })}</p>
          )}
        </div>
      </div>
    </form>
  );
}
