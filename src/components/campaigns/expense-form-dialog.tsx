"use client";

import { CheckCircle2, Loader2, Paperclip, PencilLine, Plus, Sparkles, TriangleAlert, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import type { ExpenseWarning } from "@/lib/campaigns/anomalies";
import type { BudgetView, ExpenseCheckView, ExpenseView, ScanReceiptResponse } from "@/lib/campaigns/schemas";
import { EXPENSE_CATEGORIES, RECEIPT_MAX_BYTES, RECEIPT_TYPES } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { formatDay, formatTnd, parseTnd } from "./format";

type Errors = Partial<Record<"label" | "amount" | "spentOn", string>>;

/** Add or edit an expense with automatic OCR / receipt scanning via AI Vision. */
export function ExpenseFormDialog({ campaignId, today, expense }: { campaignId: string; today: string; expense?: ExpenseView }) {
  const t = useTranslations("Campaigns");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const summary = React.useRef<HTMLDivElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [formKey, setFormKey] = React.useState(0);
  const [errors, setErrors] = React.useState<Errors>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [, startTransition] = React.useTransition();

  // Form field state
  const [label, setLabel] = React.useState(expense?.label ?? "");
  const [category, setCategory] = React.useState<string>(expense?.category ?? EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = React.useState(expense ? String(expense.amount).replace(".", ",") : "");
  const [spentOn, setSpentOn] = React.useState(expense?.spentOn ?? today);
  const [reference, setReference] = React.useState(expense?.reference ?? "");

  // Receipt & OCR scanning state
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [scanning, setScanning] = React.useState(false);
  const [scanMessage, setScanMessage] = React.useState<{ type: "success" | "warning"; text: string } | null>(null);
  const [dragging, setDragging] = React.useState(false);

  // Warnings from the last check, for the values they were computed on: saving those same values again confirms.
  const [check, setCheck] = React.useState<{ key: string; warnings: ExpenseWarning[] } | null>(null);
  const keyOf = (amountValue: number | null, day: string, ref: string) => JSON.stringify([category, amountValue, day, ref]);
  const warnings = check && check.key === keyOf(parseTnd(amount), spentOn.trim(), reference.trim()) ? check.warnings : null;

  const prefix = expense ? `e-${expense.id}` : "e-new";
  const titleId = `${prefix}-title`;
  const messages = [...Object.values(errors), ...(serverError ? [serverError] : [])];

  React.useEffect(() => {
    if (messages.length) summary.current?.focus();
  }, [messages.length]);

  function reset() {
    setFormKey((k) => k + 1);
    setLabel(expense?.label ?? "");
    setCategory(expense?.category ?? EXPENSE_CATEGORIES[0]);
    setAmount(expense ? String(expense.amount).replace(".", ",") : "");
    setSpentOn(expense?.spentOn ?? today);
    setReference(expense?.reference ?? "");
    setSelectedFile(null);
    setScanning(false);
    setScanMessage(null);
    setDragging(false);
    setErrors({});
    setServerError(null);
    setPending(false);
    setCheck(null);
  }

  async function handleFile(file: File) {
    if (file.size > RECEIPT_MAX_BYTES) {
      setScanMessage({ type: "warning", text: t("expenses.receipt.tooLarge") });
      return;
    }
    if (!(RECEIPT_TYPES as readonly string[]).includes(file.type)) {
      setScanMessage({ type: "warning", text: t("expenses.receipt.badType") });
      return;
    }

    setSelectedFile(file);
    setScanning(true);
    setScanMessage(null);

    const formData = new FormData();
    formData.append("file", file);

    const res = await api<ScanReceiptResponse>(`/api/campaigns/${campaignId}/expenses/scan`, {
      method: "POST",
      body: formData,
    });

    setScanning(false);

    if (res.ok && res.data) {
      const { amount: scannedAmount, spentOn: scannedDate, supplier, reference: scannedRef, category: scannedCat } = res.data;
      if (scannedAmount !== null && scannedAmount !== undefined) {
        setAmount(String(scannedAmount).replace(".", ","));
      }
      if (scannedDate) {
        setSpentOn(scannedDate);
      }
      if (supplier) {
        setLabel(supplier);
      }
      if (scannedRef) {
        setReference(scannedRef);
      }
      if (scannedCat) {
        setCategory(scannedCat);
      }
      setScanMessage({ type: "success", text: t("expenses.scan.success") });
    } else {
      setScanMessage({ type: "warning", text: t("expenses.scan.failed") });
    }
  }

  function onFileInputChange(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (file) void handleFile(file);
  }

  function onDrop(ev: React.DragEvent<HTMLDivElement>) {
    ev.preventDefault();
    setDragging(false);
    const file = ev.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  }

  function removeFile() {
    setSelectedFile(null);
    setScanMessage(null);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleanLabel = label.trim();
    const parsedAmount = parseTnd(amount);
    const cleanSpentOn = spentOn.trim();
    const cleanRef = reference.trim();

    const next: Errors = {};
    if (!cleanLabel) next.label = t("errors.label");
    if (parsedAmount === null) next.amount = t("errors.amount");
    if (!cleanSpentOn || cleanSpentOn > today) next.spentOn = t("errors.spentOn");
    setErrors(next);
    setServerError(null);
    if (Object.keys(next).length) return;

    setPending(true);

    // Look-alike or unusual amount? Warn once; saving the same values again goes through. A failed check (network,
    // server) never stops the brand: the expense is saved as before.
    const key = keyOf(parsedAmount, cleanSpentOn, cleanRef);
    if (check?.key !== key) {
      const c = await api<ExpenseCheckView>(`/api/campaigns/${campaignId}/expenses/check`, {
        method: "POST",
        body: { category, amount: parsedAmount, spentOn: cleanSpentOn, ...(cleanRef ? { reference: cleanRef } : {}), ...(expense ? { expenseId: expense.id } : {}) },
      });
      if (c.ok && c.data?.warnings?.length) {
        setCheck({ key, warnings: c.data.warnings });
        setPending(false);
        return;
      }
    }

    const body = {
      label: cleanLabel,
      category,
      amount: parsedAmount,
      spentOn: cleanSpentOn,
      ...(cleanRef ? { reference: cleanRef } : expense && { reference: null }),
    };

    const r = expense
      ? await api<BudgetView>(`/api/campaigns/${campaignId}/expenses/${expense.id}`, { method: "PATCH", body })
      : await api<BudgetView>(`/api/campaigns/${campaignId}/expenses`, { method: "POST", body });

    if (r.ok) {
      if (selectedFile) {
        // The new expense's own id: the newest-first list puts a back-dated expense further down, not first.
        const targetId = expense?.id ?? r.data?.addedId ?? r.data?.expenses?.[0]?.id;
        if (targetId) {
          const receiptForm = new FormData();
          receiptForm.append("file", selectedFile);
          await api(`/api/campaigns/${campaignId}/expenses/${targetId}/receipt`, { method: "PUT", body: receiptForm });
        }
      }
      startTransition(() => {
        dialog.current?.close();
        router.refresh();
      });
      return;
    }

    setPending(false);
    setServerError(
      r.network
        ? t("errors.network")
        : r.status === 409
        ? t("errors.archived")
        : r.status === 400
        ? t("errors.invalid")
        : t("errors.generic")
    );
  }

  return (
    <>
      {expense ? (
        <Button variant="ghost" size="sm" onClick={() => dialog.current?.showModal()}>
          <PencilLine />{t("expenses.edit")}<span className="sr-only">: {expense.label}</span>
        </Button>
      ) : (
        <Button variant="pop" onClick={() => dialog.current?.showModal()}>
          <Plus />{t("expenses.add")}
        </Button>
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
              <h2 id={titleId} className="text-xl font-bold">
                {t(expense ? "expenses.editTitle" : "expenses.createTitle")}
              </h2>
              <p className="text-sm text-muted-foreground">{t("expenses.lead")}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("form.close")}>
              <X />
            </Button>
          </header>

          <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-4 py-5 sm:px-6">
            {messages.length > 0 && (
              <div ref={summary} tabIndex={-1} role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">
                <p className="font-semibold">{t("errors.summary")}</p>
                <ul className="mt-1 grid gap-0.5">
                  {messages.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Receipt Deposit & OCR Zone */}
            <div className="grid gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept={RECEIPT_TYPES.join(",")}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={onFileInputChange}
              />

              {scanning ? (
                <div
                  aria-busy="true"
                  className="flex items-center justify-center gap-3 rounded-lg border border-input bg-card p-4 text-sm"
                >
                  <Loader2 className="size-5 animate-spin text-pop-strong shrink-0" aria-hidden="true" />
                  <span className="font-medium text-muted-foreground">{t("expenses.scan.scanning")}</span>
                </div>
              ) : selectedFile ? (
                <div
                  className={cn(
                    "flex items-start justify-between gap-3 rounded-lg border p-3 text-sm",
                    scanMessage?.type === "success"
                      ? "border-pop/40 bg-pop-soft/30"
                      : "border-input bg-card"
                  )}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {scanMessage?.type === "success" ? (
                      <CheckCircle2 className="size-5 text-pop-strong shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <Paperclip className="size-5 text-muted-foreground shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <div className="grid min-w-0 gap-0.5">
                      <p className="font-medium [overflow-wrap:anywhere]">{selectedFile.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {scanMessage?.text ?? t("expenses.scan.fileReady")}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      className="min-h-8 px-2 text-xs"
                    >
                      {t("expenses.scan.replace")}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={removeFile}
                      className="min-h-8 px-2 text-xs text-danger hover:text-danger"
                    >
                      {t("expenses.scan.remove")}
                    </Button>
                  </div>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={onDrop}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={cn(
                    "flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-4 text-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    dragging ? "border-pop bg-pop-soft/40" : "border-input bg-card hover:bg-muted/30"
                  )}
                >
                  <div className="flex size-9 items-center justify-center rounded-full bg-pop-soft text-pop-strong">
                    <Sparkles className="size-4" aria-hidden="true" />
                  </div>
                  <div className="grid gap-0.5">
                    <p className="text-sm font-semibold">{t("expenses.scan.drop")}</p>
                    <p className="text-xs text-muted-foreground">{t("expenses.scan.hint")}</p>
                  </div>
                </div>
              )}

              {expense?.receipt && !selectedFile && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Paperclip className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="[overflow-wrap:anywhere]">{t("expenses.receipt.attached", { name: expense.receipt.name })}</span>
                </p>
              )}
            </div>

            <Field
              id={`${prefix}-label`}
              name="label"
              required
              maxLength={120}
              autoComplete="off"
              label={t("expenses.label")}
              hint={t("expenses.labelHint")}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              error={errors.label}
            />

            <div className="grid gap-1.5">
              <Label htmlFor={`${prefix}-category`}>{t("expenses.category")}</Label>
              <select
                id={`${prefix}-category`}
                name="category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="min-h-12 rounded-sm border border-input bg-card px-3 text-base"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t(`categories.${c}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field
                id={`${prefix}-amount`}
                name="amount"
                className="min-w-0 grid-cols-[minmax(0,1fr)]"
                required
                inputMode="decimal"
                autoComplete="off"
                label={t("expenses.amount")}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                error={errors.amount}
              />
              <Field
                id={`${prefix}-date`}
                name="spentOn"
                className="min-w-0 grid-cols-[minmax(0,1fr)]"
                type="date"
                required
                max={today}
                label={t("expenses.spentOn")}
                value={spentOn}
                onChange={(e) => setSpentOn(e.target.value)}
                error={errors.spentOn}
              />
            </div>

            <Field
              id={`${prefix}-ref`}
              name="reference"
              maxLength={60}
              autoComplete="off"
              label={t("expenses.referenceField")}
              hint={t("expenses.referenceHint")}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>

          <footer className="grid gap-3 border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
            {warnings && (
              <div role="alert" className="flex items-start gap-3 rounded-md border border-warning bg-warning-soft px-4 py-3 text-sm text-warning">
                <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
                <div className="grid gap-1">
                  <p className="font-semibold">{t("expenses.warnings.title")}</p>
                  <ul className="grid gap-1">
                    {warnings.map((w) => (
                      <li key={w.kind}>
                        {w.kind === "duplicate"
                          ? t(w.reason === "reference" ? "expenses.warnings.sameReference" : "expenses.warnings.sameAmount", {
                              label: w.match.label,
                              amount: formatTnd(w.match.amount),
                              date: formatDay(w.match.spentOn),
                            })
                          : t("expenses.warnings.unusual", { ratio: w.ratio.toLocaleString("fr-FR"), usual: formatTnd(w.usual) })}
                      </li>
                    ))}
                  </ul>
                  <p>{t("expenses.warnings.hint")}</p>
                </div>
              </div>
            )}
            <Button type="submit" className="w-full" variant={warnings ? "outline" : undefined} disabled={pending || scanning} aria-busy={pending}>
              {pending ? t("expenses.saving") : warnings ? t("expenses.warnings.saveAnyway") : t(expense ? "expenses.save" : "expenses.create")}
            </Button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
