"use client";

import { CircleAlert, CircleCheck, Clock, CreditCard, Trash2, X } from "lucide-react";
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
import { PAYMENT_METHODS, percentOf } from "@/lib/campaigns/types";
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

/** BF-24: records a payment; amount prefilled with what is left, day with today. Native <dialog>, a sheet on phones. */
function PaymentDialog({ invoice: inv, today }: { invoice: InvoiceView; today: string }) {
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
      <Button size="sm" onClick={() => dialog.current?.showModal()}><CreditCard />{t("record")}<span className="sr-only">: {inv.number}</span></Button>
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
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`methods.${m}`)}</option>)}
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

/** One invoice: number, status, what is paid and left, due day, payments, and recording a payment. */
export function InvoiceCard({ invoice: inv, today, showCampaign = false }: { invoice: InvoiceView; today: string; showCampaign?: boolean }) {
  const t = useTranslations("Campaigns.invoices");
  const tc = useTranslations("Campaigns");
  const router = useRouter();
  const [removing, setRemoving] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const percent = percentOf(inv.paid, inv.amount);

  async function remove(paymentId: string) {
    setError(null);
    const r = await api(`/api/campaigns/${inv.campaignId}/invoices/${inv.id}/payments/${paymentId}`, { method: "DELETE" });
    setRemoving(null);
    if (!r.ok) setError(r.network ? tc("errors.network") : tc("errors.generic"));
    startTransition(() => router.refresh());
  }

  return (
    <Card className="grid content-start gap-4 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h3 className="font-semibold tabular-nums">{inv.number}</h3>
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{inv.terms.standName} · {inv.terms.storeName}</p>
          {showCampaign && <p className="text-sm">{t("campaign", { name: inv.terms.campaignName })}</p>}
        </div>
        <Badge tone={tone[inv.status]} icon={icon[inv.status]} className="shrink-0">{t(`status.${inv.status}`)}</Badge>
      </div>

      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <span className="text-xl font-bold tabular-nums">{formatTnd(inv.amount)}</span>
          <span className="tabular-nums text-muted-foreground">{t("paidOf", { paid: formatTnd(inv.paid), percent: percent.toLocaleString("fr-FR") })}</span>
        </div>
        <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-pill bg-muted">
          <div className={cn("h-full rounded-pill", inv.status === "overdue" ? "bg-danger" : "bg-success")} style={{ width: `${Math.min(percent, 100)}%` }} />
        </div>
        <p className={cn("text-sm", inv.status === "overdue" ? "font-medium text-danger" : "text-muted-foreground")}>
          {t("dates", { issued: formatDay(inv.issuedOn), due: formatDay(inv.dueOn) })}
        </p>
      </div>

      {inv.payments.length > 0 && (
        <details className="text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-primary underline underline-offset-4">{t("paymentsCount", { count: inv.payments.length })}</summary>
          <ul className="mt-1 grid divide-y divide-border">
            {inv.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>{formatDay(p.paidOn)} · {t(`methods.${p.method}`)}{p.reference ? ` · ${p.reference}` : ""}</span>
                <span className="flex items-center gap-1">
                  <span className="font-medium tabular-nums">{formatTnd(p.amount)}</span>
                  {removing === p.id ? (
                    <>
                      <Button variant="destructive" size="sm" onClick={() => remove(p.id)}>{t("removeConfirm")}</Button>
                      <Button variant="ghost" size="sm" onClick={() => setRemoving(null)}>{tc("actions.keep")}</Button>
                    </>
                  ) : (
                    <Button variant="ghost" size="icon" onClick={() => setRemoving(p.id)} aria-label={t("remove", { date: formatDay(p.paidOn) })}><Trash2 /></Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        {inv.status !== "paid" && <PaymentDialog invoice={inv} today={today} />}
        {showCampaign && <Button asChild variant="ghost" size="sm" className="ms-auto"><Link href={`/app/campagnes/${inv.campaignId}`}>{t("seeCampaign")}</Link></Button>}
      </div>
    </Card>
  );
}
