"use client";

import { Ban, CircleCheck, CircleX, Clock, Handshake, Receipt } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SpaceView } from "@/lib/campaigns/schemas";
import { OPEN_SPACE_STATUSES, withTaxes } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { formatDay, formatTnd } from "./format";

const tone = { pending: "warning", negotiating: "info", accepted: "success", refused: "danger", cancelled: "neutral" } as const;
const icon = { pending: <Clock />, negotiating: <Handshake />, accepted: <CircleCheck />, refused: <CircleX />, cancelled: <Ban /> };

/** One stand booked for the campaign. Cancelling asks for a second tap; a counter-offer is answered in the marketplace. */
export function SpaceItem({ campaignId, space: s, readOnly }: { campaignId: string; space: SpaceView; readOnly: boolean }) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const base = `/api/campaigns/${campaignId}/spaces/${s.id}`;
  const open = OPEN_SPACE_STATUSES.includes(s.status);
  const isConfirmed = Boolean(s.confirmedAt || s.expenseId);
  const needsConfirmation = s.status === "accepted" && !isConfirmed;

  async function run(path: string, body?: unknown) {
    setBusy(true);
    setError(null);
    const r = await api(path, { method: "POST", body });
    setBusy(false);
    setConfirming(false);
    const code = (r.data as { code?: string } | null)?.code;
    if (!r.ok) setError(r.network ? t("errors.network") : code === "CONTRACT_SIGNED" ? t("errors.contractSigned") : r.status === 409 ? t("errors.conflict") : t("errors.generic"));
    startTransition(() => router.refresh());
  }

  // Stored prices are the marketplace's HT; the campaign counts the TTC, so it is shown first.
  const ht = s.agreedPrice ?? s.estimatedPrice;
  const priceArgs = ht === null ? null : { price: formatTnd(withTaxes(ht)), ht: formatTnd(ht) };
  const price = priceArgs === null ? t("spaces.noPrice") : t(s.agreedPrice !== null ? "spaces.agreed" : "spaces.estimated", priceArgs);
  const agreedArgs = { price: formatTnd(withTaxes(s.agreedPrice ?? 0)), ht: formatTnd(s.agreedPrice ?? 0) };

  return (
    <li className="grid gap-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="grid min-w-0 gap-0.5">
          <p className="font-medium [overflow-wrap:anywhere]">{s.stand.name}</p>
          <p className="text-sm text-muted-foreground">{s.stand.storeName} · {s.stand.city}</p>
          <p className="text-sm">{t("spaces.period", { from: formatDay(s.from), to: formatDay(s.to) })} · <span className="tabular-nums">{price}</span></p>
          {s.expenseId && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Receipt className="size-4 shrink-0" aria-hidden="true" />{t("spaces.expenseAdded")}</p>
          )}
          {s.status === "cancelled" && s.expenseId && <p className="text-sm text-muted-foreground">{t("spaces.keptExpenseNote")}</p>}
        </div>
        {needsConfirmation ? (
          <Badge tone="warning" icon={<Clock />} className="shrink-0">{t("spaces.waitingConfirmation")}</Badge>
        ) : (
          <Badge tone={tone[s.status]} icon={icon[s.status]} className="shrink-0">{t(`spaces.status.${s.status}`)}</Badge>
        )}
      </div>

      {needsConfirmation && (
        <div className="grid gap-2 rounded-md border border-warning/40 bg-warning/10 p-3">
          <p className="text-sm font-medium">
            {t("spaces.priceConfirmationNotice", agreedArgs)}
          </p>
          {!readOnly && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="default"
                size="sm"
                onClick={() => run(`${base}/confirm`)}
                disabled={busy}
                aria-busy={busy}
              >
                <CircleCheck className="size-4" aria-hidden="true" />
                {t("spaces.confirmPrice", agreedArgs)}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirming(true)}
                disabled={busy}
              >
                {t("spaces.refuseOffer")}
              </Button>
            </div>
          )}
        </div>
      )}

      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      {!readOnly && open && !needsConfirmation && (
        <div className="flex flex-wrap items-center gap-2">
          {confirming ? (
            <div role="group" aria-label={t("spaces.cancelQuestion")} className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{t("spaces.cancelQuestion")}</span>
              <Button variant="destructive" size="sm" onClick={() => run(`${base}/cancel`)} disabled={busy} aria-busy={busy}>{t("spaces.cancelConfirm")}</Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)} disabled={busy}>{t("spaces.keep")}</Button>
            </div>
          ) : (
            <>
              {s.status === "negotiating" && (
                <Button asChild size="sm"><Link href="/app/reservations"><Handshake />{t("spaces.answerCounter")}<span className="sr-only">: {s.stand.name}</span></Link></Button>
              )}
              <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setConfirming(true)}>
                {t("spaces.cancel")}<span className="sr-only">: {s.stand.name}</span>
              </Button>
            </>
          )}
        </div>
      )}
      {!readOnly && needsConfirmation && confirming && (
        <div role="group" aria-label={t("spaces.cancelQuestion")} className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
          <span className="text-sm font-medium">{t("spaces.cancelQuestion")}</span>
          <Button variant="destructive" size="sm" onClick={() => run(`${base}/cancel`)} disabled={busy} aria-busy={busy}>{t("spaces.cancelConfirm")}</Button>
          <Button variant="ghost" size="sm" onClick={() => setConfirming(false)} disabled={busy}>{t("spaces.keep")}</Button>
        </div>
      )}
    </li>
  );
}
