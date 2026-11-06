"use client";

import { Minus, PackageCheck, PackageMinus, PackageX, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { useMissionQueue } from "./use-mission-queue";

type Stock = "ok" | "low" | "out";
type Values = { contacts: number; samples: number; sales: number; stock: Stock | ""; note: string };

/** A count typed or set with big − / + buttons (thumbs on a phone, at the end of a day on the stand). */
function Counter({ id, label, hint, value, onChange }: { id: string; label: string; hint: string; value: number; onChange: (v: number) => void }) {
  const set = (v: number) => onChange(Math.max(0, Math.min(100_000, Math.round(v || 0))));
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="icon" onClick={() => set(value - 1)} disabled={value <= 0} aria-label={`${label} −1`}><Minus /></Button>
        <input id={id} type="number" inputMode="numeric" min={0} max={100000} value={value} onChange={(e) => set(Number(e.target.value))} aria-describedby={`${id}-hint`}
          className="tabular h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-center text-lg font-semibold" />
        <Button type="button" variant="outline" size="icon" onClick={() => set(value + 1)} aria-label={`${label} +1`}><Plus /></Button>
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

const STOCK_ICON = { ok: PackageCheck, low: PackageMinus, out: PackageX } as const;
const STOCK_TONE = { ok: "border-success bg-success-soft text-success", low: "border-warning bg-warning-soft text-warning", out: "border-danger bg-danger-soft text-danger" } as const;

/**
 * The end-of-day report of one day worked: shoppers spoken to, samples, units sold, stock left and a note for the
 * project manager. Sent with PUT, so correcting it later (within 3 days) replaces it.
 */
export function DayReportForm({ assignmentId, day, initial, onDone, goals }: {
  assignmentId: string;
  day: string;
  goals?: { sales: number | null; contacts: number | null } | null;
  initial?: { contacts: number; samples: number; sales: number; stock: Stock; note: string | null } | null;
  onDone?: () => void;
}) {
  const t = useTranslations("App.dayReport");
  const router = useRouter();
  const id = React.useId();
  const [v, setV] = React.useState<Values>({
    contacts: initial?.contacts ?? 0,
    samples: initial?.samples ?? 0,
    sales: initial?.sales ?? 0,
    stock: initial?.stock ?? "",
    note: initial?.note ?? "",
  });
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const { add } = useMissionQueue();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!v.stock) return setError(t("pickStock"));
    const report = { assignmentId, day, contacts: v.contacts, samples: v.samples, sales: v.sales, stock: v.stock, ...(v.note.trim() && { note: v.note.trim() }) };
    // No network on the stand: kept on the phone, sent by itself once the network is back.
    const keep = () => {
      const kept = add({ kind: "day-report", ...report, stock: report.stock as "ok" | "low" | "out" });
      setPending(false);
      if (!kept) return setError(t("storageFull"));
      onDone?.();
    };
    if (!navigator.onLine) return keep();
    setPending(true);
    setError(null);
    const r = await api("/api/teams/day-reports", { method: "PUT", body: report });
    setPending(false);
    if (r.network) return keep();
    if (!r.ok) {
      const code = (r.data as { code?: string } | null)?.code;
      return setError(code === "NOT_CHECKED_IN" ? t("notCheckedIn") : t("failed"));
    }
    onDone?.();
    startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-3">
        <Counter id={`${id}-contacts`} label={t("contacts")} hint={t("contactsHint")} value={v.contacts} onChange={(n) => setV({ ...v, contacts: n })} />
        <Counter id={`${id}-samples`} label={t("samples")} hint={t("samplesHint")} value={v.samples} onChange={(n) => setV({ ...v, samples: n })} />
        <Counter id={`${id}-sales`} label={t("sales")} hint={t("salesHint")} value={v.sales} onChange={(n) => setV({ ...v, sales: n })} />
      </div>
      {goals && (
        <div className="grid gap-2 rounded-md bg-muted p-3" aria-live="polite">
          {(["sales", "contacts"] as const).filter((k) => goals[k]).map((k) => {
            const pct = Math.round((v[k] / goals[k]!) * 100);
            return (
              <div key={k} className="grid gap-1">
                <p className="flex justify-between gap-2 text-sm"><span>{t(`goal.${k}`, { goal: goals[k]! })}</span><span className={cn("tabular font-semibold", pct >= 100 ? "text-success" : "text-foreground")}>{pct >= 100 ? t("goal.reached") : `${pct} %`}</span></p>
                <div className="h-2 overflow-hidden rounded-pill bg-card" aria-hidden="true"><div className={cn("h-full rounded-pill", pct >= 100 ? "bg-success" : "bg-primary")} style={{ width: `${Math.min(100, pct)}%` }} /></div>
              </div>
            );
          })}
        </div>
      )}
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t("stock")}</legend>
        <div className="grid grid-cols-3 gap-2">
          {(["ok", "low", "out"] as const).map((s) => {
            const Icon = STOCK_ICON[s];
            return (
              <label key={s} className={cn("flex min-h-14 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border px-2 text-center text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
                v.stock === s ? STOCK_TONE[s] : "border-input bg-card")}>
                <input type="radio" name={`${id}-stock`} value={s} checked={v.stock === s} onChange={() => setV({ ...v, stock: s })} className="sr-only" />
                <Icon className="size-5" aria-hidden="true" />
                {t(`stockLevels.${s}`)}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-note`} className="text-sm font-medium">{t("note")}</label>
        <textarea id={`${id}-note`} rows={2} maxLength={500} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder={t("notePlaceholder")} className="rounded-md border border-input bg-card px-3 py-2 text-base" />
      </div>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      <Button type="submit" variant="pop" disabled={pending} aria-busy={pending}>{pending ? t("sending") : initial ? t("update") : t("send")}</Button>
    </form>
  );
}
