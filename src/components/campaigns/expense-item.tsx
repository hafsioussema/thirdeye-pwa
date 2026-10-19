"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { ExpenseView } from "@/lib/campaigns/schemas";
import { api } from "@/lib/client/api";
import { ExpenseFormDialog } from "./expense-form-dialog";
import { formatDay, formatTnd } from "./format";

/** One expense row. Deleting asks for a second tap. Read-only on an archived campaign. */
export function ExpenseItem({ campaignId, expense: e, today, readOnly }: { campaignId: string; expense: ExpenseView; today: string; readOnly: boolean }) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const [confirming, setConfirming] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();

  async function remove() {
    setBusy(true);
    setError(null);
    const r = await api(`/api/campaigns/${campaignId}/expenses/${e.id}`, { method: "DELETE" });
    setBusy(false);
    setConfirming(false);
    if (!r.ok) setError(r.network ? t("errors.network") : r.status === 409 ? t("errors.archived") : t("errors.generic"));
    startTransition(() => router.refresh());
  }

  return (
    <li className="grid gap-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="grid min-w-0 gap-0.5">
          <p className="font-medium [overflow-wrap:anywhere]">{e.label}</p>
          <p className="text-sm text-muted-foreground">
            {[t(`categories.${e.category}`), formatDay(e.spentOn), e.reference && t("expenses.reference", { reference: e.reference })].filter(Boolean).join(" · ")}
          </p>
        </div>
        <p className="tabular font-semibold">{formatTnd(e.amount)}</p>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          {confirming ? (
            <div role="group" aria-label={t("expenses.deleteQuestion")} className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{t("expenses.deleteQuestion")}</span>
              <Button variant="destructive" size="sm" onClick={remove} disabled={busy} aria-busy={busy}>{t("expenses.deleteConfirm")}</Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirming(false)} disabled={busy}>{t("expenses.keep")}</Button>
            </div>
          ) : (
            <>
              <ExpenseFormDialog campaignId={campaignId} today={today} expense={e} />
              <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
                {t("expenses.delete")}<span className="sr-only">: {e.label}</span>
              </Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}
