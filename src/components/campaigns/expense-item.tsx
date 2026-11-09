"use client";

import { Eye, Paperclip } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { ExpenseView } from "@/lib/campaigns/schemas";
import { RECEIPT_MAX_BYTES, RECEIPT_TYPES } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { ExpenseFormDialog } from "./expense-form-dialog";
import { formatDay, formatTnd } from "./format";

/** One expense row, with its receipt. Deleting asks for a second tap. Read-only on an archived campaign (the receipt stays viewable). */
export function ExpenseItem({ campaignId, expense: e, today, readOnly }: { campaignId: string; expense: ExpenseView; today: string; readOnly: boolean }) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const fileInput = React.useRef<HTMLInputElement>(null);
  const [confirming, setConfirming] = React.useState<"expense" | "receipt" | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const base = `/api/campaigns/${campaignId}/expenses/${e.id}`;

  async function run(method: "DELETE" | "PUT", path: string, body?: FormData) {
    setBusy(true);
    setError(null);
    const r = await api(path, { method, body });
    setBusy(false);
    setConfirming(null);
    if (!r.ok) {
      const byStatus: Record<number, string> = { 409: t("errors.archived"), 413: t("expenses.receipt.tooLarge"), 415: t("expenses.receipt.badType") };
      setError(r.network ? t("errors.network") : byStatus[r.status] ?? t("errors.generic"));
    }
    startTransition(() => router.refresh());
  }

  function upload(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    ev.target.value = ""; // picking the same file again still fires a change
    if (!file) return;
    // Quick checks for a clear message; the server checks the bytes anyway.
    if (file.size > RECEIPT_MAX_BYTES) return setError(t("expenses.receipt.tooLarge"));
    if (!(RECEIPT_TYPES as readonly string[]).includes(file.type)) return setError(t("expenses.receipt.badType"));
    const form = new FormData();
    form.append("file", file);
    void run("PUT", `${base}/receipt`, form);
  }

  const question = confirming === "receipt" ? t("expenses.receipt.removeQuestion") : t("expenses.deleteQuestion");
  // A cost reported by another module (stand, promoters, logistics) changes there: only its receipt is handled here.
  const reported = e.source !== "manual";

  return (
    <li className="grid gap-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="grid min-w-0 gap-0.5">
          <p className="font-medium [overflow-wrap:anywhere]">{e.label}</p>
          <p className="text-sm text-muted-foreground">
            {[t(`categories.${e.category}`), formatDay(e.spentOn), e.reference && t("expenses.reference", { reference: e.reference })].filter(Boolean).join(" · ")}
          </p>
          {reported && <p className="text-sm text-muted-foreground">{t(`expenses.source.${e.source}`)}</p>}
          {e.receipt && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Paperclip className="size-4 shrink-0" aria-hidden="true" />
              <span className="[overflow-wrap:anywhere]">{t("expenses.receipt.attached", { name: e.receipt.name })}</span>
            </p>
          )}
        </div>
        <p className="tabular font-semibold">{formatTnd(e.amount)}</p>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {confirming ? (
          <div role="group" aria-label={question} className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">{question}</span>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => run("DELETE", confirming === "receipt" ? `${base}/receipt` : base)}
              disabled={busy}
              aria-busy={busy}
            >
              {confirming === "receipt" ? t("expenses.receipt.removeConfirm") : t("expenses.deleteConfirm")}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirming(null)} disabled={busy}>{t("expenses.keep")}</Button>
          </div>
        ) : (
          <>
            {e.receipt && (
              <Button asChild variant="outline" size="sm">
                <a href={`${base}/receipt`} target="_blank" rel="noopener"><Eye />{t("expenses.receipt.view")}<span className="sr-only">: {e.label}</span></a>
              </Button>
            )}
            {!readOnly && (
              <>
                {!reported && <ExpenseFormDialog campaignId={campaignId} today={today} expense={e} />}
                <input ref={fileInput} type="file" accept={RECEIPT_TYPES.join(",")} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={upload} />
                <Button variant="ghost" size="sm" onClick={() => fileInput.current?.click()} disabled={busy} aria-busy={busy} title={t("expenses.receipt.hint")}>
                  <Paperclip />
                  {busy ? t("expenses.receipt.uploading") : e.receipt ? t("expenses.receipt.replace") : t("expenses.receipt.attach")}
                  <span className="sr-only">: {e.label}. {t("expenses.receipt.hint")}</span>
                </Button>
                {e.receipt && (
                  <Button variant="ghost" size="sm" onClick={() => setConfirming("receipt")}>
                    {t("expenses.receipt.remove")}<span className="sr-only">: {e.label}</span>
                  </Button>
                )}
                {!reported && (
                  <Button variant="ghost" size="sm" onClick={() => setConfirming("expense")}>
                    {t("expenses.delete")}<span className="sr-only">: {e.label}</span>
                  </Button>
                )}
              </>
            )}
          </>
        )}
      </div>
    </li>
  );
}
