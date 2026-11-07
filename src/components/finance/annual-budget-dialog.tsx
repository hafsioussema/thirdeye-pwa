"use client";

import { PencilLine, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { parseTnd } from "@/components/campaigns/format";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import { DialogShell, errorText } from "./shared";

type Errors = Partial<Record<"amount" | "thresholds", string>>;

/** "80, 90,100" -> [80, 90, 100]; null when any value is not a number in 1..100 (at most 5). */
function parseThresholds(raw: string): number[] | null {
  const parts = raw.split(/[,;\s]+/).filter(Boolean);
  if (parts.length === 0 || parts.length > 5) return null;
  const values = parts.map((p) => Number(p.replace(",", ".")));
  return values.every((v) => Number.isFinite(v) && v >= 1 && v <= 100) ? values : null;
}

/** Sets (or changes) the company's budget for the year: the amount and when to be alerted. */
export function AnnualBudgetDialog({ year, current }: { year: number; current: { amount: number; thresholds: number[] } | null }) {
  const t = useTranslations("Finance");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [, startTransition] = React.useTransition();
  const initialAmount = current ? String(current.amount).replace(".", ",") : "";
  const initialThresholds = (current?.thresholds ?? [80, 90, 100]).join(", ");
  const [amount, setAmount] = React.useState(initialAmount);
  const [thresholds, setThresholds] = React.useState(initialThresholds);
  const [errors, setErrors] = React.useState<Errors>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  function reset() {
    setAmount(initialAmount); setThresholds(initialThresholds);
    setErrors({}); setServerError(null); setPending(false);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsedAmount = amount.trim() === "0" ? 0 : parseTnd(amount);
    const parsedThresholds = parseThresholds(thresholds);
    const next: Errors = {};
    if (parsedAmount === null) next.amount = t("errors.allocatedAmount");
    if (!parsedThresholds) next.thresholds = t("errors.thresholds");
    setErrors(next);
    setServerError(null);
    if (Object.keys(next).length) return;
    setPending(true);
    const r = await api("/api/finance/annual-budget", { method: "PUT", body: { year, amount: parsedAmount, alertThresholds: parsedThresholds } });
    if (!r.ok) {
      setPending(false);
      setServerError(errorText(r, (k) => t(`errors.${k}`)));
      return;
    }
    startTransition(() => {
      dialog.current?.close();
      router.refresh();
    });
  }

  const messages = [...Object.values(errors), ...(serverError ? [serverError] : [])];

  return (
    <>
      <Button variant={current ? "outline" : "default"} onClick={() => dialog.current?.showModal()}>
        {current ? <PencilLine /> : <Plus />}{current ? t("annual.edit") : t("annual.set", { year })}
      </Button>
      <DialogShell
        dialogRef={dialog}
        titleId="annual-title"
        title={t("annual.formTitle", { year })}
        lead={t("annual.formLead")}
        closeLabel={t("close")}
        errorsTitle={t("errors.summary")}
        messages={messages}
        pending={pending}
        submitLabel={t("annual.submit")}
        onSubmit={onSubmit}
        onClose={reset}
      >
        <Field id="annual-amount" label={t("annual.amount")} value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} inputMode="decimal" required />
        <Field id="annual-thresholds" label={t("annual.thresholds")} hint={t("annual.thresholdsHint")} value={thresholds} onChange={(e) => setThresholds(e.target.value)} error={errors.thresholds} inputMode="decimal" />
      </DialogShell>
    </>
  );
}
