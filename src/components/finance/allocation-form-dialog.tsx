"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { parseTnd } from "@/components/campaigns/format";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/client/api";
import { DialogShell, dayToIso, errorText, selectClass } from "./shared";

/** Types offered in the form; "campaign" envelopes need a campaign picker and are left to the API for now. */
const TYPES = ["region", "team", "category", "general"] as const;
type AllocType = (typeof TYPES)[number];

type Errors = Partial<Record<"name" | "amount" | "region" | "team" | "dates" | "thresholds", string>>;

/** "80, 90,100" -> [80, 90, 100]; null when any value is not a number in 1..100. */
function parseThresholds(raw: string): number[] | null {
  const parts = raw.split(/[,;\s]+/).filter(Boolean);
  if (parts.length === 0) return null;
  const values = parts.map((p) => Number(p.replace(",", ".")));
  return values.every((v) => Number.isFinite(v) && v >= 1 && v <= 100) ? values : null;
}

export function AllocationFormDialog({ categories, today }: { categories: { code: string; name: string }[]; today: string }) {
  const t = useTranslations("Finance");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [, startTransition] = React.useTransition();

  const initialEnd = `${today.slice(0, 4)}-12-31`;
  const [name, setName] = React.useState("");
  const [type, setType] = React.useState<AllocType>("region");
  const [region, setRegion] = React.useState("");
  const [team, setTeam] = React.useState("");
  const [category, setCategory] = React.useState(categories[0]?.code ?? "");
  const [amount, setAmount] = React.useState("");
  const [start, setStart] = React.useState(today);
  const [end, setEnd] = React.useState(initialEnd);
  const [thresholds, setThresholds] = React.useState("80, 90, 100");
  const [notes, setNotes] = React.useState("");
  const [errors, setErrors] = React.useState<Errors>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  function reset() {
    setName(""); setType("region"); setRegion(""); setTeam(""); setCategory(categories[0]?.code ?? "");
    setAmount(""); setStart(today); setEnd(initialEnd); setThresholds("80, 90, 100"); setNotes("");
    setErrors({}); setServerError(null); setPending(false);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleanName = name.trim();
    const parsedAmount = amount.trim() === "0" ? 0 : parseTnd(amount);
    const parsedThresholds = parseThresholds(thresholds);

    const next: Errors = {};
    if (cleanName.length < 2) next.name = t("errors.name");
    if (parsedAmount === null) next.amount = t("errors.allocatedAmount");
    if (type === "region" && !region.trim()) next.region = t("errors.region");
    if (type === "team" && !team.trim()) next.team = t("errors.team");
    if (!start || !end || end < start) next.dates = t("errors.dates");
    if (!parsedThresholds) next.thresholds = t("errors.thresholds");
    setErrors(next);
    setServerError(null);
    if (Object.keys(next).length) return;

    setPending(true);
    const r = await api("/api/finance/allocations", {
      method: "POST",
      body: {
        name: cleanName,
        type,
        ...(type === "region" && { region: region.trim() }),
        ...(type === "team" && { teamName: team.trim() }),
        ...(type === "category" && category && { categoryCode: category }),
        allocatedAmount: parsedAmount,
        startDate: dayToIso(start),
        endDate: dayToIso(end, true),
        alertThresholds: parsedThresholds,
        ...(notes.trim() && { notes: notes.trim() }),
      },
    });
    if (r.ok) {
      startTransition(() => {
        dialog.current?.close();
        router.refresh();
      });
      return;
    }
    setPending(false);
    setServerError(errorText(r, (k) => t(`errors.${k}`)));
  }

  const messages = [...Object.values(errors), ...(serverError ? [serverError] : [])];

  return (
    <>
      <Button variant="pop" onClick={() => dialog.current?.showModal()}><Plus />{t("allocationForm.open")}</Button>
      <DialogShell
        dialogRef={dialog}
        titleId="alloc-new-title"
        title={t("allocationForm.title")}
        lead={t("allocationForm.lead")}
        closeLabel={t("close")}
        errorsTitle={t("errors.summary")}
        messages={messages}
        pending={pending}
        submitLabel={t("allocationForm.submit")}
        onSubmit={onSubmit}
        onClose={reset}
      >
        <Field id="alloc-name" label={t("allocationForm.name")} value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={100} required />

        <div className="grid gap-1.5">
          <Label htmlFor="alloc-type">{t("allocationForm.type")}</Label>
          <select id="alloc-type" value={type} onChange={(e) => setType(e.target.value as AllocType)} className={selectClass}>
            {TYPES.map((v) => <option key={v} value={v}>{t(`types.${v}`)}</option>)}
          </select>
        </div>

        {type === "region" && (
          <Field id="alloc-region" label={t("allocationForm.region")} value={region} onChange={(e) => setRegion(e.target.value)} error={errors.region} maxLength={60} placeholder="Tunis, Sfax, Sousse…" />
        )}
        {type === "team" && (
          <Field id="alloc-team" label={t("allocationForm.team")} value={team} onChange={(e) => setTeam(e.target.value)} error={errors.team} maxLength={80} />
        )}
        {type === "category" && (
          <div className="grid gap-1.5">
            <Label htmlFor="alloc-category">{t("allocationForm.category")}</Label>
            <select id="alloc-category" value={category} onChange={(e) => setCategory(e.target.value)} className={selectClass}>
              {categories.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </div>
        )}

        <Field id="alloc-amount" label={t("allocationForm.amount")} value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} inputMode="decimal" required />

        <div className="grid grid-cols-2 gap-3">
          <Field id="alloc-start" type="date" label={t("allocationForm.start")} value={start} onChange={(e) => setStart(e.target.value)} error={errors.dates} />
          <Field id="alloc-end" type="date" label={t("allocationForm.end")} value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
        </div>

        <Field id="alloc-thresholds" label={t("allocationForm.thresholds")} hint={t("allocationForm.thresholdsHint")} value={thresholds} onChange={(e) => setThresholds(e.target.value)} error={errors.thresholds} inputMode="numeric" />

        <Field id="alloc-notes" label={t("allocationForm.notes")} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
      </DialogShell>
    </>
  );
}
