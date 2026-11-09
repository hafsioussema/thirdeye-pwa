"use client";

import { Send, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { Stand } from "@/lib/campaigns/emna-integrations";
import { estimateWithTaxes } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { formatDay, formatTnd } from "./format";

/** BF-15: asks for the stand on part or all of the campaign's remaining period, with a live estimate against the budget. */
export function BookStandForm({ campaignId, stand, period, remaining }: {
  campaignId: string; stand: Stand; period: { from: string; to: string }; remaining: number;
}) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const [from, setFrom] = React.useState(period.from);
  const [to, setTo] = React.useState(period.to);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [, startTransition] = React.useTransition();
  const valid = from >= period.from && to <= period.to && to >= from;
  const estimate = valid ? estimateWithTaxes(stand.prices, from, to) : null; // TTC, like the budget

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valid) return setError(t("stands.form.dates"));
    setError(null);
    setPending(true);
    const r = await api(`/api/campaigns/${campaignId}/spaces`, { method: "POST", body: { standId: stand.id, from, to } });
    if (r.ok) {
      startTransition(() => router.push(`/app/campagnes/${campaignId}`));
      return;
    }
    setPending(false);
    const code = (r.data as { code?: string } | null)?.code;
    setError(
      r.network ? t("errors.network")
        : code === "STAND_UNAVAILABLE" ? t("stands.form.taken")
          : code === "CAMPAIGN_LOCKED" ? t("stands.form.locked")
            : r.status === 400 ? t("stands.form.dates") : t("errors.generic"),
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4" aria-labelledby="book-title">
      <h2 id="book-title" className="text-xl font-semibold">{t("stands.form.title")}</h2>
      {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{error}</p>}
      <div className="grid grid-cols-2 gap-3">
        <Field id="book-from" name="from" type="date" required min={period.from} max={period.to} value={from} onChange={(e) => setFrom(e.target.value)}
          label={t("stands.form.from")} className="min-w-0 grid-cols-[minmax(0,1fr)]" />
        <Field id="book-to" name="to" type="date" required min={from || period.from} max={period.to} value={to} onChange={(e) => setTo(e.target.value)}
          label={t("stands.form.to")} className="min-w-0 grid-cols-[minmax(0,1fr)]" />
      </div>
      <p className="text-sm text-muted-foreground">{t("stands.form.periodHint", { from: formatDay(period.from), to: formatDay(period.to) })}</p>
      <div className="grid gap-1 text-sm" aria-live="polite">
        {estimate !== null && <p className="tabular text-base font-semibold">{t("stands.form.estimate", { price: formatTnd(estimate) })}</p>}
        <p className="tabular text-muted-foreground">{t("stands.form.remaining", { remaining: formatTnd(remaining) })}</p>
        {estimate !== null && estimate > remaining && (
          <p className="flex items-center gap-1.5 font-medium text-warning"><TriangleAlert className="size-4 shrink-0" aria-hidden="true" />{t("stands.form.overBudget")}</p>
        )}
      </div>
      <Button type="submit" className="justify-self-start" disabled={pending} aria-busy={pending}>
        <Send />{pending ? t("stands.form.sending") : t("stands.form.submit")}
      </Button>
    </form>
  );
}
