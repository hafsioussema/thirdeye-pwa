"use client";

import { Pause, Play, Archive, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { formatTnd, parseTnd } from "@/components/campaigns/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client/api";
import { LIMITS } from "@/lib/engagement/constants";
import type { IncentiveStats, IncentiveView } from "@/lib/engagement/incentives";
import { ErrorText, Stat, StatusBadge, useApiError } from "./ui";

const selectClass = "min-h-12 w-full rounded-sm border border-input bg-card px-3 text-base";
type Campaign = { id: string; name: string };

/** The RULES of an offer. Once coupons exist, what they were promised is frozen on each coupon; the form says what is locked. */
export function IncentiveForm({ offer, campaigns }: { offer: (IncentiveView & { stats: IncentiveStats; sessions: number }) | null; campaigns: Campaign[] }) {
  const t = useTranslations("Engagement");
  const ti = useTranslations("Engagement.offer");
  const apiError = useApiError();
  const router = useRouter();
  const locked = offer?.status === "archived";
  const hasCoupons = (offer?.stats.issued ?? 0) > 0;
  const [campaignId, setCampaignId] = React.useState(offer?.campaignId ?? campaigns[0]?.id ?? "");
  const [title, setTitle] = React.useState(offer?.title ?? "");
  const [description, setDescription] = React.useState(offer?.description ?? "");
  const [instructions, setInstructions] = React.useState(offer?.redemptionInstructions ?? "");
  const [product, setProduct] = React.useState(offer?.productLabel ?? "");
  const [discount, setDiscount] = React.useState(offer ? String(offer.discount).replace(".", ",") : "");
  const [validFrom, setValidFrom] = React.useState(offer?.validFrom ?? "");
  const [validTo, setValidTo] = React.useState(offer?.validTo ?? "");
  const [max, setMax] = React.useState(String(offer?.maxQuantity ?? ""));
  const [days, setDays] = React.useState(offer?.eligibility.couponValidDays ? String(offer.eligibility.couponValidDays) : "");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const amount = parseTnd(discount);
  const qty = Number(max);
  const valid = title.trim().length >= 2 && amount !== null && validFrom && validTo && validTo >= validFrom && Number.isInteger(qty) && qty >= 1 && qty <= LIMITS.offerMaxQuantity && !!campaignId;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setSaved(false);
    const common = { title: title.trim(), description: description.trim(), redemptionInstructions: instructions.trim(), productLabel: product.trim(), discount: amount, validFrom, validTo, maxQuantity: qty, eligibility: { couponValidDays: days ? Number(days) : null } };
    const r = offer ? await api<IncentiveView>(`/api/engagement/incentives/${offer.id}`, { method: "PATCH", body: common }) : await api<IncentiveView>("/api/engagement/incentives", { method: "POST", body: { ...common, campaignId } });
    setBusy(false);
    if (!r.ok) return setError(apiError(r));
    setSaved(true);
    if (!offer) router.replace(`/app/engagement/offres/${r.data.id}`);
    else router.refresh();
  }

  async function act(action: "activate" | "suspend" | "archive") {
    setBusy(true); setError(null);
    const r = await api(`/api/engagement/incentives/${offer!.id}/status`, { method: "POST", body: { action } });
    setBusy(false);
    if (!r.ok) return setError(apiError(r));
    router.refresh();
  }

  async function remove() {
    if (!window.confirm(ti("confirmDelete"))) return;
    setBusy(true);
    const r = await api(`/api/engagement/incentives/${offer!.id}`, { method: "DELETE" });
    setBusy(false);
    if (!r.ok) return setError(apiError(r));
    router.replace("/app/engagement/offres");
  }

  return (
    <div className="grid gap-6">
      {offer && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge kind="offer" status={offer.status} />
            <span className="text-sm text-muted-foreground">{ti("termsRevision", { n: offer.termsRevision })}</span>
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
            <Stat label={ti("stats.max")} value={offer.maxQuantity} />
            <Stat label={ti("stats.issued")} value={offer.stats.issued} />
            <Stat label={ti("stats.redeemed")} value={offer.stats.redeemed} />
            <Stat label={ti("stats.remaining")} value={offer.stats.remaining} />
          </dl>
          <p className="rounded-md bg-muted p-3 text-sm">{ti("snapshotNote")}</p>
        </>
      )}

      <form onSubmit={save} className="grid gap-4">
        <Card className="grid gap-4">
          {!offer && (
            <div className="grid gap-1.5">
              <Label htmlFor="of-campaign">{ti("campaign")}</Label>
              <select id="of-campaign" required value={campaignId} onChange={(e) => setCampaignId(e.target.value)} className={selectClass}>
                {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}
          <Field id="of-title" label={ti("title")} value={title} maxLength={LIMITS.title} disabled={locked} onChange={(e) => setTitle(e.target.value)} required />
          <Field id="of-product" label={ti("product")} hint={ti("productHint")} value={product} maxLength={120} disabled={locked} onChange={(e) => setProduct(e.target.value)} />
          <div className="grid gap-1.5">
            <Label htmlFor="of-desc">{ti("description")}</Label>
            <textarea id="of-desc" rows={2} maxLength={LIMITS.description} value={description} disabled={locked} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-sm border border-input bg-card p-3 text-base" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="of-instr">{ti("instructions")}</Label>
            <textarea id="of-instr" rows={2} maxLength={LIMITS.description} value={instructions} disabled={locked} onChange={(e) => setInstructions(e.target.value)} className="w-full rounded-sm border border-input bg-card p-3 text-base" />
            <p className="text-sm text-muted-foreground">{ti("instructionsHint")}</p>
          </div>
        </Card>

        <Card className="grid gap-4 sm:grid-cols-2">
          <Field id="of-discount" label={ti("discount")} inputMode="decimal" value={discount} disabled={locked || hasCoupons} onChange={(e) => setDiscount(e.target.value)} hint={hasCoupons ? ti("lockedHint") : amount ? ti("discountHint", { amount: formatTnd(amount) }) : ti("discountFormat")} error={discount && amount === null ? ti("discountError") : undefined} required />
          <Field id="of-max" label={ti("quantity")} type="number" min={Math.max(1, offer?.stats.issued ?? 1)} max={LIMITS.offerMaxQuantity} value={max} disabled={locked} onChange={(e) => setMax(e.target.value)} hint={offer ? ti("quantityHint", { n: offer.stats.issued }) : undefined} required />
          <Field id="of-from" label={ti("validFrom")} type="date" value={validFrom} disabled={locked} onChange={(e) => setValidFrom(e.target.value)} required />
          <Field id="of-to" label={ti("validTo")} type="date" min={validFrom} value={validTo} disabled={locked} onChange={(e) => setValidTo(e.target.value)} error={validFrom && validTo && validTo < validFrom ? ti("rangeError") : undefined} required />
          <Field id="of-days" label={ti("couponDays")} type="number" min={1} max={365} value={days} disabled={locked || hasCoupons} onChange={(e) => setDays(e.target.value)} hint={ti("couponDaysHint")} />
        </Card>

        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap items-center gap-2" aria-live="polite">
          {!locked && <Button type="submit" variant="pop" disabled={busy || !valid} aria-busy={busy}><Save />{busy ? t("common.saving") : t("common.save")}</Button>}
          {offer && (offer.status === "draft" || offer.status === "suspended") && <Button type="button" variant="outline" disabled={busy} onClick={() => act("activate")}><Play />{ti("activate")}</Button>}
          {offer?.status === "active" && <Button type="button" variant="outline" disabled={busy} onClick={() => act("suspend")}><Pause />{ti("suspend")}</Button>}
          {offer && !locked && <Button type="button" variant="ghost" disabled={busy} onClick={() => act("archive")}><Archive />{ti("archive")}</Button>}
          {offer?.status === "draft" && !offer.sessions && <Button type="button" variant="destructive" disabled={busy} onClick={remove}><Trash2 />{t("common.delete")}</Button>}
          {saved && <span className="text-sm text-success">{t("common.saved")}</span>}
        </div>
        {offer?.status === "active" && <p className="text-sm text-muted-foreground">{ti("suspendNote")}</p>}
        {offer?.status === "archived" && <p className="text-sm text-muted-foreground">{ti("archiveNote")}</p>}
      </form>
    </div>
  );
}
