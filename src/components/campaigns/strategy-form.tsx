"use client";

import { Globe, MapPin, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { GOVERNORATES, type GovernorateId } from "@/lib/campaigns/governorates";
import type { StrategyView } from "@/lib/campaigns/strategy-schema";
import { CAMPAIGN_OBJECTIVES, PRODUCT_CATEGORIES, type CampaignObjective, type ProductCategory } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { parseTnd } from "./format";

const select = "min-h-12 w-full rounded-sm border border-input bg-card px-3 text-base";
const MAX_ZONE = 8;
const MAX_CATEGORIES = 5;

/** A pill that toggles: a governorate or a product category. */
function Chip({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled && !on}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center rounded-pill border px-3.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

/**
 * What the AI plans from: total budget, target governorates (1 to 8 of the 24), period, objective, products, notes, and
 * whether it may search the web. On success the saved strategy opens on its own page, where the brand picks campaigns.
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
  const datesOk = Boolean(startsAt && endsAt && endsAt >= startsAt && endsAt >= today);
  const ready = aiEnabled && amount !== null && amount > 0 && zone.length > 0 && categories.length > 0 && datesOk;
  const toggle = <T,>(list: T[], v: T, max: number) => (list.includes(v) ? list.filter((x) => x !== v) : list.length < max ? [...list, v] : list);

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

  return (
    <form onSubmit={submit} className="grid gap-6 rounded-lg border border-border bg-card p-4 sm:p-6" aria-busy={loading}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="s-budget" label={t("form.budget")} hint={t("form.budgetHint")} inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} required />
        <Field id="s-from" label={t("form.from")} type="date" min={today} value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
        <Field id="s-to" label={t("form.to")} type="date" min={startsAt || today} value={endsAt} onChange={(e) => setEndsAt(e.target.value)} required error={startsAt && endsAt && endsAt < startsAt ? t("form.datesError") : undefined} />
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 flex items-center gap-1.5 font-medium"><MapPin className="size-4 text-muted-foreground" aria-hidden="true" />{t("form.zone")}</legend>
        <p className="text-sm text-muted-foreground">{t("form.zoneHint", { max: MAX_ZONE, count: zone.length })}</p>
        <div className="flex flex-wrap gap-2">
          {GOVERNORATES.map((g) => (
            <Chip key={g.id} on={zone.includes(g.id)} disabled={zone.length >= MAX_ZONE} onClick={() => setZone((z) => toggle(z, g.id, MAX_ZONE))}>{g.label}</Chip>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-1.5">
        <Label htmlFor="s-objective">{t("form.objective")}</Label>
        <select id="s-objective" className={select} value={objective} onChange={(e) => setObjective(e.target.value as CampaignObjective)}>
          {CAMPAIGN_OBJECTIVES.map((o) => <option key={o} value={o}>{tc(`objectives.${o}`)}</option>)}
        </select>
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-1 font-medium">{t("form.categories")}</legend>
        <p className="text-sm text-muted-foreground">{t("form.categoriesHint", { max: MAX_CATEGORIES })}</p>
        <div className="flex flex-wrap gap-2">
          {PRODUCT_CATEGORIES.map((c) => (
            <Chip key={c} on={categories.includes(c)} disabled={categories.length >= MAX_CATEGORIES} onClick={() => setCategories((l) => toggle(l, c, MAX_CATEGORIES))}>{tc(`productCategories.${c}`)}</Chip>
          ))}
        </div>
      </fieldset>

      <Field id="s-names" label={t("form.names")} hint={t("form.namesHint")} value={names} onChange={(e) => setNames(e.target.value)} maxLength={400} />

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

      {!aiEnabled && <p className="text-sm text-muted-foreground">{t("errors.disabled")}</p>}
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="pop" disabled={!ready || loading}>
          <Sparkles />{loading ? t("form.loading") : t("form.submit")}
        </Button>
        {loading && <p className="text-sm text-muted-foreground" aria-live="polite">{web ? t("form.loadingWeb") : t("form.loadingHint")}</p>}
        {!ready && !loading && aiEnabled && <p className="text-sm text-muted-foreground">{t("form.needInputs")}</p>}
      </div>
    </form>
  );
}
