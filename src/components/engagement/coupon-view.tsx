"use client";

import { CircleAlert, CircleCheck, RefreshCw, TicketX } from "lucide-react";
import { useParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/client/api";
import type { CouponPublicView } from "@/lib/engagement/participation";
import { QrCode } from "./qr-code";

/** The customer's coupon: the frozen terms, the QR for the till and its current state. Opening it never uses the coupon. */
export function CouponView() {
  const t = useTranslations("Engagement.coupon");
  const f = useFormatter();
  const { code } = useParams<{ code: string }>();
  const [coupon, setCoupon] = React.useState<CouponPublicView | null>(null);
  const [gone, setGone] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const fetchCoupon = React.useCallback(() => api<CouponPublicView>(`/api/engagement/public/coupons/${encodeURIComponent(code)}`), [code]);
  React.useEffect(() => {
    let live = true;
    fetchCoupon().then((r) => {
      if (!live) return;
      if (r.ok) setCoupon(r.data);
      else if (r.status === 404) setGone(true);
    });
    return () => { live = false; };
  }, [fetchCoupon]);
  async function load() {
    setBusy(true);
    const r = await fetchCoupon();
    setBusy(false);
    if (r.ok) setCoupon(r.data);
    else if (r.status === 404) setGone(true);
  }

  const ok = coupon?.status === "valid";
  return (
    <div className="min-h-dvh">
      <header className="flex items-center border-b border-border bg-background px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]"><Logo /></header>
      <main id="main" className="mx-auto grid w-full max-w-md gap-4 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-5">
        {gone ? (
          <Card className="grid justify-items-start gap-3"><TicketX className="size-8" aria-hidden="true" /><h1 className="text-xl font-semibold">{t("gone.title")}</h1><p className="text-muted-foreground">{t("gone.text")}</p></Card>
        ) : !coupon ? <p role="status" className="text-muted-foreground">{t("loading")}</p> : (
          <Card className="grid justify-items-center gap-3 text-center" aria-live="polite">
            <span className={ok ? "inline-flex items-center gap-2 font-semibold text-success" : "inline-flex items-center gap-2 font-semibold text-danger"}>
              {ok ? <CircleCheck className="size-5" aria-hidden="true" /> : <CircleAlert className="size-5" aria-hidden="true" />}{t(`status.${coupon.status}`)}
            </span>
            <h1 className="text-lg font-semibold [overflow-wrap:anywhere]">{coupon.title}</h1>
            <p className="tabular text-4xl font-bold">{f.number(coupon.discount, { maximumFractionDigits: 3 })} TND</p>
            {coupon.productLabel && <p className="text-muted-foreground">{coupon.productLabel}</p>}
            {ok && <QrCode value={coupon.code} label={t("qrLabel")} size={208} />}
            <p className="font-mono text-2xl font-bold tracking-wider">{coupon.code}</p>
            <p className="text-sm text-muted-foreground">{coupon.status === "redeemed" && coupon.redeemedAt ? t("usedOn", { date: f.dateTime(new Date(coupon.redeemedAt), { dateStyle: "long", timeStyle: "short" }) }) : t("until", { date: f.dateTime(new Date(coupon.expiresAt), { dateStyle: "long" }) })}</p>
            {coupon.redemptionInstructions && <p className="text-sm">{coupon.redemptionInstructions}</p>}
            <Button variant="outline" onClick={load} disabled={busy} aria-busy={busy}><RefreshCw />{t("refresh")}</Button>
          </Card>
        )}
      </main>
    </div>
  );
}
