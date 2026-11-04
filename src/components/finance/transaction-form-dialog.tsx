"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { parseTnd } from "@/components/campaigns/format";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { RECEIPT_MAX_BYTES, RECEIPT_TYPES } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { DialogShell, dayToIso, errorText, selectClass } from "./shared";

const TYPES = ["expense", "income"] as const;
const METHODS = ["virement", "cheque", "especes", "carte"] as const;

type Errors = Partial<Record<"label" | "amount" | "date" | "receipt", string>>;

export function TransactionFormDialog({
  allocations,
  categories,
  today,
}: {
  /** Open envelopes only: closed ones refuse new transactions. */
  allocations: { id: string; name: string }[];
  categories: { code: string; name: string }[];
  today: string;
}) {
  const t = useTranslations("Finance");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [, startTransition] = React.useTransition();

  const [type, setType] = React.useState<(typeof TYPES)[number]>("expense");
  const [allocationId, setAllocationId] = React.useState("");
  const [category, setCategory] = React.useState(categories[0]?.code ?? "");
  const [label, setLabel] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [date, setDate] = React.useState(today);
  const [reference, setReference] = React.useState("");
  const [method, setMethod] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [errors, setErrors] = React.useState<Errors>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  // Set once the transaction exists: a retry after a failed upload only sends the receipt again (no duplicate).
  const [createdId, setCreatedId] = React.useState<string | null>(null);

  function reset() {
    setType("expense"); setAllocationId(""); setCategory(categories[0]?.code ?? ""); setLabel(""); setAmount("");
    setDate(today); setReference(""); setMethod(""); setFile(null);
    setErrors({}); setServerError(null); setPending(false); setCreatedId(null);
  }

  function done() {
    startTransition(() => {
      dialog.current?.close();
      router.refresh();
    });
  }

  async function uploadReceipt(id: string): Promise<boolean> {
    if (!file) return true;
    const form = new FormData();
    form.append("file", file);
    const r = await api(`/api/finance/transactions/${id}/receipt`, { method: "POST", body: form });
    return r.ok;
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleanLabel = label.trim();
    const parsedAmount = parseTnd(amount);

    const next: Errors = {};
    if (cleanLabel.length < 2) next.label = t("errors.label");
    if (parsedAmount === null) next.amount = t("errors.amount");
    if (!date) next.date = t("errors.date");
    if (file && (file.size > RECEIPT_MAX_BYTES || !(RECEIPT_TYPES as readonly string[]).includes(file.type))) {
      next.receipt = t("errors.receipt");
    }
    setErrors(next);
    setServerError(null);
    if (Object.keys(next).length) return;

    setPending(true);
    let id = createdId;
    if (!id) {
      const r = await api<{ id: string }>("/api/finance/transactions", {
        method: "POST",
        body: {
          type,
          amount: parsedAmount,
          category,
          label: cleanLabel,
          date: dayToIso(date),
          ...(allocationId && { allocationId }),
          ...(reference.trim() && { reference: reference.trim() }),
          ...(method && { paymentMethod: method }),
        },
      });
      if (!r.ok || !r.data?.id) {
        setPending(false);
        setServerError(errorText(r, (k) => t(`errors.${k}`)));
        return;
      }
      id = r.data.id;
      setCreatedId(id);
    }

    if (await uploadReceipt(id)) {
      done();
      return;
    }
    setPending(false);
    setServerError(t("errors.receiptFailed"));
    router.refresh(); // the transaction itself is saved: show it behind the dialog
  }

  const messages = [...Object.values(errors), ...(serverError ? [serverError] : [])];
  const locked = createdId !== null; // the saved transaction's fields can no longer change from here

  return (
    <>
      <Button onClick={() => dialog.current?.showModal()}><Plus />{t("transactionForm.open")}</Button>
      <DialogShell
        dialogRef={dialog}
        titleId="trx-new-title"
        title={t("transactionForm.title")}
        lead={t("transactionForm.lead")}
        closeLabel={t("close")}
        errorsTitle={t("errors.summary")}
        messages={messages}
        pending={pending}
        submitLabel={t("transactionForm.submit")}
        onSubmit={onSubmit}
        onClose={reset}
      >
        <fieldset disabled={locked} className="grid gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="trx-type">{t("transactionForm.type")}</Label>
              <select id="trx-type" value={type} onChange={(e) => setType(e.target.value as (typeof TYPES)[number])} className={selectClass}>
                {TYPES.map((v) => <option key={v} value={v}>{t(`trxTypes.${v}`)}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="trx-category">{t("transactionForm.category")}</Label>
              <select id="trx-category" value={category} onChange={(e) => setCategory(e.target.value)} className={selectClass}>
                {categories.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="trx-allocation">{t("transactionForm.allocation")}</Label>
            <select id="trx-allocation" value={allocationId} onChange={(e) => setAllocationId(e.target.value)} className={selectClass}>
              <option value="">{t("transactionForm.allocationNone")}</option>
              {allocations.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>

          <Field id="trx-label" label={t("transactionForm.label")} value={label} onChange={(e) => setLabel(e.target.value)} error={errors.label} maxLength={150} required />

          <div className="grid grid-cols-2 gap-3">
            <Field id="trx-amount" label={t("transactionForm.amount")} value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} inputMode="decimal" required />
            <Field id="trx-date" type="date" label={t("transactionForm.date")} value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field id="trx-reference" label={t("transactionForm.reference")} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} />
            <div className="grid gap-1.5">
              <Label htmlFor="trx-method">{t("transactionForm.method")}</Label>
              <select id="trx-method" value={method} onChange={(e) => setMethod(e.target.value)} className={selectClass}>
                <option value="">{t("transactionForm.methodNone")}</option>
                {METHODS.map((m) => <option key={m} value={m}>{t(`methods.${m}`)}</option>)}
              </select>
            </div>
          </div>
        </fieldset>

        <div className="grid gap-1.5">
          <Label htmlFor="trx-receipt">{t("transactionForm.receipt")}</Label>
          <input
            id="trx-receipt"
            type="file"
            accept={RECEIPT_TYPES.join(",")}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            aria-describedby="trx-receipt-hint"
            aria-invalid={errors.receipt ? true : undefined}
            className="min-h-12 w-full rounded-sm border border-input bg-card px-3 py-2.5 text-sm file:me-3 file:rounded-pill file:border-0 file:bg-muted file:px-3 file:py-1.5 file:font-medium"
          />
          <p id="trx-receipt-hint" className="text-sm text-muted-foreground">{t("transactionForm.receiptHint")}</p>
        </div>
      </DialogShell>
    </>
  );
}
