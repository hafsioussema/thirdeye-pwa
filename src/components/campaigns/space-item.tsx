"use client";

import { Ban, CircleCheck, CircleX, Clock, Handshake, Receipt } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { SpaceView } from "@/lib/campaigns/schemas";
import { OPEN_SPACE_STATUSES } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { formatDay, formatTnd } from "./format";

const tone = { pending: "warning", negotiating: "info", accepted: "success", refused: "danger", cancelled: "neutral" } as const;
const icon = { pending: <Clock />, negotiating: <Handshake />, accepted: <CircleCheck />, refused: <CircleX />, cancelled: <Ban /> };

/** One stand booked for the campaign. Cancelling asks for a second tap. On sample data, the hypermarket's answer can be played. */
export function SpaceItem({ campaignId, space: s, readOnly, sample }: { campaignId: string; space: SpaceView; readOnly: boolean; sample: boolean }) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const base = `/api/campaigns/${campaignId}/spaces/${s.id}`;
  const open = OPEN_SPACE_STATUSES.includes(s.status);
  const waiting = s.status === "pending" || s.status === "negotiating";

  async function run(path: string, body?: unknown) {
    setBusy(true);
    setError(null);
    const r = await api(path, { method: "POST", body });
    setBusy(false);
    setConfirming(false);
    if (!r.ok) setError(r.network ? t("errors.network") : r.status === 409 ? t("errors.conflict") : t("errors.generic"));
    startTransition(() => router.refresh());
  }

  const price = s.agreedPrice !== null
    ? t("spaces.agreed", { price: formatTnd(s.agreedPrice) })
    : s.estimatedPrice !== null ? t("spaces.estimated", { price: formatTnd(s.estimatedPrice) }) : t("spaces.noPrice");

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
        <Badge tone={tone[s.status]} icon={icon[s.status]} className="shrink-0">{t(`spaces.status.${s.status}`)}</Badge>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      {!readOnly && open && (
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
              {sample && waiting && (
                <>
                  <Button variant="outline" size="sm" onClick={() => run(`${base}/simulate`, { decision: "accepted" })} disabled={busy} aria-busy={busy}>
                    {t("spaces.simulateAccept")}<span className="sr-only">: {s.stand.name}</span>
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => run(`${base}/simulate`, { decision: "refused" })} disabled={busy}>
                    {t("spaces.simulateRefuse")}<span className="sr-only">: {s.stand.name}</span>
                  </Button>
                </>
              )}
              <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setConfirming(true)}>
                {t("spaces.cancel")}<span className="sr-only">: {s.stand.name}</span>
              </Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}
