"use client";

import { PencilLine, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import type { ExpenseView } from "@/lib/campaigns/schemas";
import { EXPENSE_CATEGORIES } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { parseTnd } from "./format";

type Errors = Partial<Record<"label" | "amount" | "spentOn", string>>;

/** Add or edit an expense: a full-screen sheet on phones, a centred dialog from 640px (native <dialog>). */
export function ExpenseFormDialog({ campaignId, today, expense }: { campaignId: string; today: string; expense?: ExpenseView }) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const summary = React.useRef<HTMLDivElement>(null);
  const [formKey, setFormKey] = React.useState(0);
  const [errors, setErrors] = React.useState<Errors>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [, startTransition] = React.useTransition();
  const prefix = expense ? `e-${expense.id}` : "e-new";
  const titleId = `${prefix}-title`;
  const messages = [...Object.values(errors), ...(serverError ? [serverError] : [])];

  React.useEffect(() => { if (messages.length) summary.current?.focus(); }, [messages.length]);

  function reset() {
    setFormKey((k) => k + 1);
    setErrors({});
    setServerError(null);
    setPending(false);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    const label = text("label");
    const amount = parseTnd(text("amount"));
    const spentOn = text("spentOn");
    const reference = text("reference");

    const next: Errors = {};
    if (!label) next.label = t("errors.label");
    if (amount === null) next.amount = t("errors.amount");
    if (!spentOn || spentOn > today) next.spentOn = t("errors.spentOn");
    setErrors(next);
    setServerError(null);
    if (Object.keys(next).length) return;

    setPending(true);
    const body = { label, category: text("category"), amount, spentOn, ...(reference ? { reference } : expense && { reference: null }) };
    const r = expense
      ? await api(`/api/campaigns/${campaignId}/expenses/${expense.id}`, { method: "PATCH", body })
      : await api(`/api/campaigns/${campaignId}/expenses`, { method: "POST", body });
    if (r.ok) {
      startTransition(() => {
        dialog.current?.close();
        router.refresh();
      });
      return;
    }
    setPending(false);
    setServerError(r.network ? t("errors.network") : r.status === 409 ? t("errors.archived") : r.status === 400 ? t("errors.invalid") : t("errors.generic"));
  }

  return (
    <>
      {expense ? (
        <Button variant="ghost" size="sm" onClick={() => dialog.current?.showModal()}>
          <PencilLine />{t("expenses.edit")}<span className="sr-only">: {expense.label}</span>
        </Button>
      ) : (
        <Button variant="pop" onClick={() => dialog.current?.showModal()}><Plus />{t("expenses.add")}</Button>
      )}
      <dialog
        ref={dialog}
        onClose={reset}
        aria-labelledby={titleId}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-lg sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
      >
        <form key={formKey} onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
            <div className="grid gap-1">
              <h2 id={titleId} className="text-xl font-bold">{t(expense ? "expenses.editTitle" : "expenses.createTitle")}</h2>
              <p className="text-sm text-muted-foreground">{t("expenses.lead")}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("form.close")}><X /></Button>
          </header>

          <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-4 py-5 sm:px-6">
            {messages.length > 0 && (
              <div ref={summary} tabIndex={-1} role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">
                <p className="font-semibold">{t("errors.summary")}</p>
                <ul className="mt-1 grid gap-0.5">{messages.map((m) => <li key={m}>{m}</li>)}</ul>
              </div>
            )}

            <Field id={`${prefix}-label`} name="label" required maxLength={120} autoComplete="off" label={t("expenses.label")} hint={t("expenses.labelHint")} defaultValue={expense?.label} error={errors.label} />

            <div className="grid gap-1.5">
              <Label htmlFor={`${prefix}-category`}>{t("expenses.category")}</Label>
              <select id={`${prefix}-category`} name="category" defaultValue={expense?.category ?? EXPENSE_CATEGORIES[0]} className="min-h-12 rounded-sm border border-input bg-card px-3 text-base">
                {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`categories.${c}`)}</option>)}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field id={`${prefix}-amount`} name="amount" className="min-w-0 grid-cols-[minmax(0,1fr)]" required inputMode="decimal" autoComplete="off" label={t("expenses.amount")}
                defaultValue={expense ? String(expense.amount).replace(".", ",") : undefined} error={errors.amount} />
              <Field id={`${prefix}-date`} name="spentOn" className="min-w-0 grid-cols-[minmax(0,1fr)]" type="date" required max={today} label={t("expenses.spentOn")}
                defaultValue={expense?.spentOn ?? today} error={errors.spentOn} />
            </div>

            <Field id={`${prefix}-ref`} name="reference" maxLength={60} autoComplete="off" label={t("expenses.referenceField")} hint={t("expenses.referenceHint")} defaultValue={expense?.reference ?? ""} />
          </div>

          <footer className="border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
            <Button type="submit" className="w-full" disabled={pending} aria-busy={pending}>
              {pending ? t("expenses.saving") : t(expense ? "expenses.save" : "expenses.create")}
            </Button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
