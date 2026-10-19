"use client";

import { PieChart, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { CampaignView } from "@/lib/campaigns/schemas";
import { EXPENSE_CATEGORIES, sumTnd } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { formatTnd, parseTnd } from "./format";

/** Splits the planned budget per category. Empty fields are left out; all empty clears the split. */
export function SplitDialog({ campaign: c }: { campaign: CampaignView }) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const initial = Object.fromEntries(c.allocations.map((a) => [a.category, String(a.amount).replace(".", ",")]));
  const [values, setValues] = React.useState<Record<string, string>>(initial);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [, startTransition] = React.useTransition();

  const parsed = EXPENSE_CATEGORIES.map((category) => ({ category, raw: values[category]?.trim() ?? "", amount: parseTnd(values[category] ?? "") }));
  const total = sumTnd(parsed.map((p) => p.amount ?? 0));
  const bad = parsed.filter((p) => p.raw && p.amount === null);

  function open() {
    setValues(initial);
    setError(null);
    setPending(false);
    dialog.current?.showModal();
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (bad.length) return setError(t("errors.amount"));
    if (total > c.budget) return setError(t("errors.splitTotal"));
    setPending(true);
    const allocations = parsed.flatMap((p) => (p.amount === null ? [] : [{ category: p.category, amount: p.amount }]));
    const r = await api(`/api/campaigns/${c.id}`, { method: "PATCH", body: { allocations: allocations.length ? allocations : null } });
    if (r.ok) {
      startTransition(() => {
        dialog.current?.close();
        router.refresh();
      });
      return;
    }
    setPending(false);
    setError(r.network ? t("errors.network") : r.status === 409 ? t("errors.locked") : r.status === 400 ? t("errors.splitTotal") : t("errors.generic"));
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={open}><PieChart />{t("split.edit")}</Button>
      <dialog
        ref={dialog}
        aria-labelledby={`split-${c.id}-title`}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-lg sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
      >
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
            <div className="grid gap-1">
              <h2 id={`split-${c.id}-title`} className="text-xl font-bold">{t("split.dialogTitle")}</h2>
              <p className="text-sm text-muted-foreground">{t("split.dialogLead", { budget: formatTnd(c.budget) })}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("form.close")}><X /></Button>
          </header>

          <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-4 py-5 sm:px-6">
            {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{error}</p>}
            {parsed.map((p) => (
              <Field
                key={p.category}
                id={`split-${c.id}-${p.category}`}
                label={t(`categories.${p.category}`)}
                inputMode="decimal"
                autoComplete="off"
                value={values[p.category] ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, [p.category]: e.target.value }))}
                error={p.raw && p.amount === null ? t("errors.amount") : undefined}
              />
            ))}
            <p aria-live="polite" className={total > c.budget ? "font-medium text-danger" : "text-sm text-muted-foreground"}>
              {t("split.total", { total: formatTnd(total), budget: formatTnd(c.budget) })}
            </p>
          </div>

          <footer className="border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
            <Button type="submit" className="w-full" disabled={pending} aria-busy={pending}>{pending ? t("form.saving") : t("split.save")}</Button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
