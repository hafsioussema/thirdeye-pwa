"use client";

import { CircleAlert, CircleCheck, Clock, CreditCard, Globe, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import type { InvoiceView } from "@/lib/campaigns/schemas";
import { DECLARED_PAYMENT_METHODS, percentOf } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { formatDay, formatTnd, parseTnd } from "./format";

const tone = {
  unpaid: "warning",
  declared: "warning",
  disputed: "danger",
  partial: "info",
  paid: "success",
  overdue: "danger",
} as const;
const icon = {
  unpaid: <Clock />,
  declared: <Clock />,
  disputed: <CircleAlert />,
  partial: <CreditCard />,
  paid: <CircleCheck />,
  overdue: <CircleAlert />,
};
const paymentTone = { declared: "warning", confirmed: "success", disputed: "danger" } as const;
const paymentIcon = { declared: <Clock />, confirmed: <CircleCheck />, disputed: <CircleAlert /> };

type Payment = InvoiceView["payments"][number];
/** Who reads the card: the brand pays (records and removes its payments), the hypermarket confirms or disputes them. */
export type InvoiceSide = "brand" | "hypermarket";

/** BF-24: records a payment; amount prefilled with what is left, day with today. Native <dialog>, a sheet on phones. */
function PaymentDialog({ invoice: inv, today, secondary = false }: { invoice: InvoiceView; today: string; secondary?: boolean }) {
  const t = useTranslations("Campaigns.invoices");
  const tc = useTranslations("Campaigns");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [formKey, setFormKey] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [, startTransition] = React.useTransition();
  const titleId = `pay-${inv.id}-title`;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const amount = parseTnd(text("amount"));
    const paidOn = text("paidOn");
    const reference = text("reference");
    if (amount === null || amount > inv.remaining) return setError(t("errors.amount", { remaining: formatTnd(inv.remaining) }));
    if (!paidOn || paidOn > today) return setError(t("errors.paidOn"));
    setError(null);
    setPending(true);
    const r = await api(`/api/campaigns/${inv.campaignId}/invoices/${inv.id}/payments`, {
      method: "POST",
      body: { amount, paidOn, method: text("method"), ...(reference && { reference }) },
    });
    if (r.ok) {
      startTransition(() => {
        dialog.current?.close();
        router.refresh();
      });
      return;
    }
    setPending(false);
    const code = (r.data as { code?: string } | null)?.code;
    setError(r.network ? tc("errors.network") : code === "PAYMENT_TOO_HIGH" ? t("errors.amount", { remaining: formatTnd(inv.remaining) }) : r.status === 409 ? t("errors.changed") : tc("errors.generic"));
  }

  return (
    <>
      <Button size="sm" variant={secondary ? "outline" : "default"} onClick={() => dialog.current?.showModal()}><CreditCard />{t("record")}<span className="sr-only">: {inv.number}</span></Button>
      <dialog
        ref={dialog}
        onClose={() => { setFormKey((k) => k + 1); setError(null); setPending(false); }}
        aria-labelledby={titleId}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-md sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
      >
        <form key={formKey} onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
            <div className="grid gap-1">
              <h2 id={titleId} className="text-xl font-bold">{t("recordTitle", { number: inv.number })}</h2>
              <p className="text-sm text-muted-foreground">{t("left", { amount: formatTnd(inv.remaining) })}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={tc("form.close")}><X /></Button>
          </header>
          <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-4 py-5 sm:px-6">
            {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
            <div className="grid grid-cols-2 gap-3">
              <Field id={`pay-${inv.id}-amount`} name="amount" required inputMode="decimal" autoComplete="off" label={t("amount")}
                defaultValue={String(inv.remaining).replace(".", ",")} className="min-w-0 grid-cols-[minmax(0,1fr)]" />
              <Field id={`pay-${inv.id}-date`} name="paidOn" type="date" required max={today} defaultValue={today} label={t("paidOn")} className="min-w-0 grid-cols-[minmax(0,1fr)]" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`pay-${inv.id}-method`}>{t("method")}</Label>
              <select id={`pay-${inv.id}-method`} name="method" defaultValue="virement" className="min-h-12 rounded-sm border border-input bg-card px-3 text-base">
                {DECLARED_PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`methods.${m}`)}</option>)}
              </select>
            </div>
            <Field id={`pay-${inv.id}-ref`} name="reference" maxLength={60} autoComplete="off" label={t("reference")} hint={t("referenceHint")} />
          </div>
          <footer className="border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
            <Button type="submit" className="w-full" disabled={pending} aria-busy={pending}>{pending ? tc("form.saving") : t("save")}</Button>
          </footer>
        </form>
      </dialog>
    </>
  );
}

/**
 * Online payment of what is left: the server starts it with Konnect and the brand is sent to Konnect's page. It comes
 * back to /app/paiements?checkout=..., where CheckoutReturn records the payment once Konnect confirms it.
 */
function OnlinePayButton({ invoice: inv, test, onError }: { invoice: InvoiceView; test: boolean; onError: (m: string | null) => void }) {
  const t = useTranslations("Campaigns.invoices");
  const tc = useTranslations("Campaigns");
  const router = useRouter();
  const [pending, setPending] = React.useState(false);

  async function pay() {
    onError(null);
    setPending(true);
    const r = await api(`/api/campaigns/${inv.campaignId}/invoices/${inv.id}/checkout`, { method: "POST" });
    const payUrl = (r.data as { payUrl?: string } | null)?.payUrl;
    if (r.ok && payUrl) return window.location.assign(payUrl); // stays "pending" while the page leaves
    setPending(false);
    const code = (r.data as { code?: string } | null)?.code;
    if (code === "INVOICE_SETTLED") router.refresh();
    onError(r.network ? tc("errors.network") : code === "INVOICE_SETTLED" ? t("errors.settled") : code === "PSP_FAILED" || code === "PSP_DISABLED" ? t("errors.psp") : tc("errors.generic"));
  }

  return (
    <Button size="sm" onClick={pay} disabled={pending} aria-busy={pending}>
      <Globe />{pending ? t("online.redirecting") : t(test ? "online.payTest" : "online.pay", { amount: formatTnd(inv.remaining) })}<span className="sr-only">: {inv.number}</span>
    </Button>
  );
}

/** BF-24, hypermarket side: confirms a declared (or disputed) payment, or disputes a declared one with a reason. */
function PaymentAnswer({ invoice: inv, payment: p, onError }: { invoice: InvoiceView; payment: Payment; onError: (m: string | null) => void }) {
  const t = useTranslations("Campaigns.invoices");
  const tc = useTranslations("Campaigns");
  const router = useRouter();
  const [disputing, setDisputing] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [, startTransition] = React.useTransition();
  const base = `/api/campaigns/${inv.campaignId}/invoices/${inv.id}/payments/${p.id}`;
  const what = `${formatTnd(p.amount)}, ${formatDay(p.paidOn)}`;

  async function send(action: "confirm" | "dispute", body?: { reason: string }) {
    onError(null);
    setPending(true);
    const r = await api(`${base}/${action}`, { method: "POST", ...(body && { body }) });
    setPending(false);
    if (r.ok) {
      setDisputing(false);
      startTransition(() => router.refresh());
      return;
    }
    const code = (r.data as { code?: string } | null)?.code;
    onError(r.network ? tc("errors.network") : code === "PAYMENT_NOT_PENDING" ? t("errors.notPending") : tc("errors.generic"));
    if (code === "PAYMENT_NOT_PENDING") startTransition(() => router.refresh());
  }

  function onDispute(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get("reason") ?? "").trim();
    if (reason.length < 3) return onError(t("errors.reason"));
    void send("dispute", { reason });
  }

  if (disputing) {
    return (
      <form onSubmit={onDispute} noValidate className="grid gap-2">
        <Field id={`dispute-${p.id}-reason`} name="reason" required maxLength={250} autoComplete="off" label={t("disputeLabel")} hint={t("disputeHint")} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="destructive" size="sm" disabled={pending} aria-busy={pending}>{t("disputeSend")}</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => { setDisputing(false); onError(null); }}>{tc("actions.keep")}</Button>
        </div>
      </form>
    );
  }
  return (
    <span className="flex flex-wrap gap-2">
      <Button size="sm" onClick={() => send("confirm")} disabled={pending} aria-busy={pending}>
        <CircleCheck />{t("confirm")}<span className="sr-only">: {what}</span>
      </Button>
      {p.status === "declared" && (
        <Button variant="outline" size="sm" onClick={() => setDisputing(true)} disabled={pending}>
          <CircleAlert />{t("dispute")}<span className="sr-only">: {what}</span>
        </Button>
      )}
    </span>
  );
}

/**
 * One invoice: number, status, what is paid and left, due day, payments with their status. The brand records and
 * removes its payments (a confirmed one stays); the hypermarket confirms or disputes the declared ones.
 */
export function InvoiceCard({ invoice: inv, today, showCampaign = false, side = "brand", onlinePay = null }: {
  invoice: InvoiceView;
  today: string;
  showCampaign?: boolean;
  side?: InvoiceSide;
  /** Who takes online payments (src/lib/campaigns/psp.ts): the brand can pay what is left online. null = hidden. */
  onlinePay?: "konnect" | "mock" | null;
}) {
  const t = useTranslations("Campaigns.invoices");
  const tc = useTranslations("Campaigns");
  const router = useRouter();
  const [removing, setRemoving] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const brand = side === "brand";
  // The brand counts what it declared; the hypermarket what it confirmed receiving.
  const shown = brand ? inv.paid : inv.confirmed;
  const percent = percentOf(shown, inv.amount);
  const toAnswer = inv.payments.some((p) => p.status === "declared");

  async function remove(paymentId: string) {
    setError(null);
    const r = await api(`/api/campaigns/${inv.campaignId}/invoices/${inv.id}/payments/${paymentId}`, { method: "DELETE" });
    setRemoving(null);
    const code = (r.data as { code?: string } | null)?.code;
    if (!r.ok) setError(r.network ? tc("errors.network") : code === "PAYMENT_CONFIRMED" ? t("errors.confirmedLocked") : r.status === 409 ? t("errors.changed") : tc("errors.generic"));
    startTransition(() => router.refresh());
  }

  return (
    <Card className="grid content-start gap-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h3 className="font-semibold tabular-nums">{inv.number}</h3>
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{inv.terms.standName} · {inv.terms.storeName}</p>
          {showCampaign && <p className="text-sm">{t("campaign", { name: inv.terms.campaignName })}</p>}
          {!brand && <p className="text-sm text-muted-foreground">{t("client", { name: inv.terms.client })}</p>}
        </div>
        <Badge tone={tone[inv.status]} icon={icon[inv.status]} className="shrink-0">{t(`status.${inv.status}`)}</Badge>
      </div>

      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <span className="text-xl font-bold tabular-nums">{formatTnd(inv.amount)}</span>
          <span className="tabular-nums text-muted-foreground">
            {t(brand ? "paidOf" : "confirmedOf", { paid: formatTnd(shown), percent: percent.toLocaleString("fr-FR") })}
          </span>
        </div>
        <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-pill bg-muted">
          <div className={cn("h-full rounded-pill", inv.status === "overdue" || inv.status === "disputed" ? "bg-danger" : "bg-success")} style={{ width: `${Math.min(percent, 100)}%` }} />
        </div>
        {inv.awaiting > 0 && <p className="text-sm text-warning">{t("awaiting", { amount: formatTnd(inv.awaiting) })}</p>}
        <p className={cn("text-sm", inv.status === "overdue" ? "font-medium text-danger" : "text-muted-foreground")}>
          {t("dates", { issued: formatDay(inv.issuedOn), due: formatDay(inv.dueOn) })}
        </p>
      </div>

      {inv.payments.length > 0 && (
        // The hypermarket lands straight on the payments it has to answer.
        <details className="text-sm" open={!brand && toAnswer}>
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-primary underline underline-offset-4">{t("paymentsCount", { count: inv.payments.length })}</summary>
          <ul className="mt-1 grid divide-y divide-border">
            {inv.payments.map((p) => (
              <li key={p.id} className="grid gap-2 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{formatDay(p.paidOn)} · {t(`methods.${p.method}`)}{p.reference ? ` · ${p.reference}` : ""}</span>
                  <span className="flex items-center gap-1">
                    <span className="font-medium tabular-nums">{formatTnd(p.amount)}</span>
                    {brand && p.status !== "confirmed" && (removing === p.id ? (
                      <>
                        <Button variant="destructive" size="sm" onClick={() => remove(p.id)}>{t("removeConfirm")}</Button>
                        <Button variant="ghost" size="sm" onClick={() => setRemoving(null)}>{tc("actions.keep")}</Button>
                      </>
                    ) : (
                      <Button variant="ghost" size="icon" onClick={() => setRemoving(p.id)} aria-label={t("remove", { date: formatDay(p.paidOn) })}><Trash2 /></Button>
                    ))}
                  </span>
                </div>
                <Badge tone={paymentTone[p.status]} icon={paymentIcon[p.status]} className="justify-self-start">
                  {p.method === "en_ligne" && p.status === "confirmed" ? t("online.confirmed") : t(`paymentStatus.${p.status}`)}
                </Badge>
                {p.status === "confirmed" && p.confirmedAt && <span className="text-muted-foreground">{t("confirmedOn", { date: formatDay(p.confirmedAt.slice(0, 10)) })}</span>}
                {p.status === "disputed" && (
                  <p className="text-danger">
                    {p.disputeReason && t("disputeReason", { reason: p.disputeReason })}
                    {brand && <span className="block text-muted-foreground">{t("disputedHelp")}</span>}
                  </p>
                )}
                {!brand && p.status !== "confirmed" && <PaymentAnswer invoice={inv} payment={p} onError={setError} />}
              </li>
            ))}
          </ul>
        </details>
      )}

      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      {brand && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {inv.remaining > 0 && onlinePay && <OnlinePayButton invoice={inv} test={onlinePay === "mock"} onError={setError} />}
          {inv.remaining > 0 && <PaymentDialog invoice={inv} today={today} secondary={Boolean(onlinePay)} />}
          {showCampaign && <Button asChild variant="ghost" size="sm" className="ms-auto"><Link href={`/app/campagnes/${inv.campaignId}`}>{t("seeCampaign")}</Link></Button>}
        </div>
      )}
    </Card>
  );
}
