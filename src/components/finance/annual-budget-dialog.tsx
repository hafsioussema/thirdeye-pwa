"use client";

import { PencilLine, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { formatTnd, parseTnd } from "@/components/campaigns/format";
import { ChoiceChips, QuickAmounts, roundUpTnd, suggestions } from "@/components/campaigns/quick-inputs";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import { DialogShell, errorText } from "./shared";

const THRESHOLD_OPTIONS = [50, 60, 70, 80, 90, 100] as const;
const DEFAULT_THRESHOLDS = [80, 90, 100];
const MAX_THRESHOLDS = 5;

export type AnnualBudgetHints = {
  /** Already promised this year: campaigns' budgets and spending outside campaigns. The budget should not go below. */
  engaged: number;
  lastYearBudget: number | null;
  lastYearSpent: number | null;
};

/** "50 %, 80 % et 100 %". */
const listPercents = (values: number[]) => {
  const p = values.map((v) => `${v} %`);
  return p.length > 1 ? `${p.slice(0, -1).join(", ")} et ${p[p.length - 1]}` : (p[0] ?? "");
};

/**
 * Sets (or changes) the company's budget for the year. Nothing has to be typed: the amount can be picked from what the
 * app computes (already engaged this year, with a margin, last year's budget or spending), then adjusted with - / +;
 * thresholds are pills. The amount field stays editable for any other figure.
 */
export function AnnualBudgetDialog({ year, current, hints }: { year: number; current: { amount: number; thresholds: number[] } | null; hints: AnnualBudgetHints }) {
  const t = useTranslations("Finance");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [, startTransition] = React.useTransition();
  const initialAmount = current ? String(current.amount).replace(".", ",") : "";
  const initialThresholds = current?.thresholds.length ? current.thresholds : DEFAULT_THRESHOLDS;
  const [amount, setAmount] = React.useState(initialAmount);
  const [thresholds, setThresholds] = React.useState<number[]>(initialThresholds);
  const [error, setError] = React.useState<string | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  // Thresholds saved earlier with a value not in the pills (75 %) stay offered.
  const options = [...new Set([...THRESHOLD_OPTIONS, ...initialThresholds])].sort((a, b) => a - b);
  const parsed = amount.trim() === "0" ? 0 : parseTnd(amount);
  const { engaged, lastYearBudget, lastYearSpent } = hints;
  const items = suggestions([
    engaged > 0 && { label: t("annual.suggest.engagedMargin"), amount: roundUpTnd(engaged * 1.2) },
    lastYearBudget !== null && { label: t("annual.suggest.lastYear", { year: year - 1 }), amount: lastYearBudget },
    lastYearSpent !== null && lastYearSpent > 0 && { label: t("annual.suggest.lastYearSpent", { year: year - 1 }), amount: roundUpTnd(lastYearSpent * 1.1) },
    engaged > 0 && { label: t("annual.suggest.engaged"), amount: roundUpTnd(engaged) },
    current && { label: t("annual.suggest.current"), amount: current.amount },
  ]);
  const step = roundUpTnd(Math.max(1000, (parsed ?? items[0]?.amount ?? 0) / 10));
  const belowEngaged = parsed !== null && engaged > 0 && parsed < engaged;

  function reset() {
    setAmount(initialAmount); setThresholds(initialThresholds);
    setError(null); setServerError(null); setPending(false);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(parsed === null ? t("errors.allocatedAmount") : null);
    setServerError(null);
    if (parsed === null) return;
    setPending(true);
    const r = await api("/api/finance/annual-budget", { method: "PUT", body: { year, amount: parsed, alertThresholds: thresholds } });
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

  const messages = [...(error ? [error] : []), ...(serverError ? [serverError] : [])];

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
        <div className="grid gap-3">
          <Field
            id="annual-amount"
            label={t("annual.amount")}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            error={error ?? undefined}
            hint={belowEngaged ? t("annual.belowEngaged", { engaged: formatTnd(engaged) }) : items.length ? t("annual.amountHint") : undefined}
            inputMode="decimal"
            placeholder={items[0] ? String(items[0].amount) : undefined}
            required
          />
          <QuickAmounts label={t("annual.suggest.label")} items={items} value={parsed} step={step} onPick={(v) => { setAmount(String(v)); setError(null); }} />
        </div>
        <ChoiceChips
          legend={t("annual.thresholds")}
          options={options}
          value={thresholds}
          onChange={setThresholds}
          min={1}
          max={MAX_THRESHOLDS}
          format={(v) => `${v} %`}
          hint={t("annual.thresholdsHint", { list: listPercents(thresholds) })}
        />
      </DialogShell>
    </>
  );
}
