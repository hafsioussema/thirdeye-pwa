"use client";

import { FlaskConical, TrendingDown, TrendingUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import type { CampaignRoi } from "@/lib/campaigns/roi";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { formatDay, formatTnd, parseTnd } from "./format";

const count = (n: number) => n.toLocaleString("fr-FR");

/** The brand's "gain per unit sold": empty clears it. */
function UnitValueForm({ campaignId, unitValue }: { campaignId: string; unitValue: number | null }) {
  const t = useTranslations("Campaigns.roi");
  const tc = useTranslations("Campaigns");
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);
  const [, startTransition] = React.useTransition();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = String(new FormData(e.currentTarget).get("unitValue") ?? "").trim();
    const value = text === "" ? null : parseTnd(text);
    if (text !== "" && value === null) return setError(t("errors.unitValue"));
    setError(null);
    setSaved(false);
    setPending(true);
    const r = await api(`/api/campaigns/${campaignId}/roi`, { method: "PATCH", body: { unitValue: value } });
    setPending(false);
    if (!r.ok) return setError(r.network ? tc("errors.network") : tc("errors.generic"));
    setSaved(true);
    startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-2 border-t border-border pt-3">
      <div className="flex flex-wrap items-end gap-2">
        <Field id={`roi-${campaignId}-value`} name="unitValue" inputMode="decimal" autoComplete="off" label={t("unitValue")} hint={t("unitValueHint")}
          defaultValue={unitValue === null ? "" : String(unitValue).replace(".", ",")} className="min-w-0 flex-1 grid-cols-[minmax(0,1fr)]" />
        <Button type="submit" variant="outline" disabled={pending} aria-busy={pending}>{pending ? tc("form.saving") : t("save")}</Button>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      {saved && !error && <p role="status" className="text-sm text-success">{t("saved")}</p>}
    </form>
  );
}

/**
 * BF-29: what the campaign brought back for what it cost. The figure first depends on its objective (ROI for sales,
 * cost per contact for reach); then the field results and the cost of each. Sample results are said so in words.
 */
export function RoiCard({ campaignId, roi, sample }: { campaignId: string; roi: CampaignRoi; sample: boolean }) {
  const t = useTranslations("Campaigns.roi");
  const r = roi.results;

  let headline: React.ReactNode = null;
  if (r) {
    if (roi.headline === "roi" && roi.roiPercent !== null) {
      const up = roi.roiPercent >= 0;
      headline = (
        <div className={cn("grid gap-0.5", up ? "text-success" : "text-danger")}>
          <p className="flex items-center gap-2 text-3xl font-bold tabular-nums">
            {up ? <TrendingUp className="size-6" aria-hidden="true" /> : <TrendingDown className="size-6" aria-hidden="true" />}
            {`${up ? "+" : ""}${roi.roiPercent.toLocaleString("fr-FR")} %`}
          </p>
          <p className="text-sm font-medium">{up ? t("profitable", { amount: formatTnd(roi.returns! - roi.spent) }) : t("notProfitable", { amount: formatTnd(roi.spent - roi.returns!) })}</p>
        </div>
      );
    } else {
      const contact = roi.headline === "costPerContact";
      const value = contact ? roi.costPerContact : roi.costPerSale;
      headline = value === null ? null : (
        <div className="grid gap-0.5">
          <p className="text-3xl font-bold tabular-nums">{formatTnd(value)}</p>
          <p className="text-sm text-muted-foreground">{contact ? t("perContactHeadline") : t("perSaleHeadline")}</p>
        </div>
      );
    }
  }

  const rows: { label: string; value: string }[] = r
    ? [
        { label: t("spent"), value: formatTnd(roi.spent) },
        ...(roi.returns !== null ? [{ label: t("returns"), value: formatTnd(roi.returns) }] : []),
        { label: t("units"), value: count(r.units) },
        { label: t("costPerSale"), value: roi.costPerSale === null ? t("none") : formatTnd(roi.costPerSale) },
        { label: t("contacts"), value: count(r.contacts) },
        { label: t("costPerContact"), value: roi.costPerContact === null ? t("none") : formatTnd(roi.costPerContact) },
        { label: t("samples"), value: count(r.samples) },
        { label: t("costPerSample"), value: roi.costPerSample === null ? t("none") : formatTnd(roi.costPerSample) },
      ]
    : [];

  return (
    <Card className="grid content-start gap-4 p-4 sm:p-6">
      <div className="grid gap-0.5">
        <h2 className="text-xl font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted-foreground">{t("lead")}</p>
      </div>
      {sample && (
        <p role="note" className="flex items-start gap-2 rounded-sm border border-warning bg-warning-soft px-3 py-2 text-sm text-warning">
          <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("sample")}
        </p>
      )}
      {!r ? (
        <p className="text-sm text-muted-foreground">{t("noResults")}</p>
      ) : (
        <>
          {headline}
          {roi.headline === "costPerSale" && roi.unitValue === null && <p className="text-sm text-muted-foreground">{t("needUnitValue")}</p>}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            {rows.map((row) => (
              <div key={row.label} className="grid gap-0.5">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className="font-semibold tabular-nums">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">{t("reportedUntil", { date: formatDay(r.reportedUntil), days: r.days })}</p>
        </>
      )}
      <UnitValueForm campaignId={campaignId} unitValue={roi.unitValue} />
    </Card>
  );
}
