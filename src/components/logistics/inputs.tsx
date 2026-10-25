"use client";

import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Inputs shaped for what they hold: a count (− and + buttons, bounded), an amount in TND (decimal keypad, comma or dot,
// 2 decimals at most) and a Tunisian phone number (8 digits, +216 shown). Each keeps its visible label, hint and error.

const box = "h-11 w-full rounded-md border border-input bg-card px-3 text-base aria-[invalid=true]:border-danger";
const help = (id: string, hint?: string, error?: string) => ({
  describedBy: [hint && !error && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined,
  node: (
    <>
      {hint && !error && <p id={`${id}-hint`} className="text-sm text-muted-foreground">{hint}</p>}
      {error && <p id={`${id}-error`} role="alert" className="text-sm font-medium text-danger">{error}</p>}
    </>
  ),
});

/** A count between `min` and `max`: type it, or tap − / + (large targets for gloves and phones). */
export function NumberStepper({ id, name, label, value, defaultValue, onChange, min, max, hint, error, labelHidden = false }: {
  id: string; name?: string; label: string; value?: number; defaultValue?: number; onChange?: (n: number) => void;
  min: number; max: number; hint?: string; error?: string; labelHidden?: boolean;
}) {
  const t = useTranslations("App.logistics.inputs");
  const [own, setOwn] = React.useState(defaultValue ?? min);
  const n = value ?? own;
  const set = (next: number) => {
    const v = Math.max(min, Math.min(max, Number.isFinite(next) ? Math.round(next) : min));
    if (value === undefined) setOwn(v);
    onChange?.(v);
  };
  const h = help(id, hint, error);
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className={cn("text-sm font-medium", labelHidden && "sr-only")}>{label}</label>
      <div className="flex items-stretch gap-1">
        <Button type="button" variant="outline" size="icon" disabled={n <= min} aria-label={t("decrease", { label })} onClick={() => set(n - 1)}><Minus /></Button>
        <input id={id} name={name} type="number" inputMode="numeric" min={min} max={max} step={1} value={n} aria-describedby={h.describedBy} aria-invalid={error ? true : undefined}
          onChange={(e) => set(e.target.valueAsNumber)} className={cn(box, "min-w-0 flex-1 text-center tabular-nums")} />
        <Button type="button" variant="outline" size="icon" disabled={n >= max} aria-label={t("increase", { label })} onClick={() => set(n + 1)}><Plus /></Button>
      </div>
      {h.node}
    </div>
  );
}

/** Keeps what an amount can be: digits, one comma or dot, two decimals. */
export const cleanMoney = (s: string) => {
  const [int, ...rest] = s.replace(/[^\d.,]/g, "").replace(/\./g, ",").split(",");
  return rest.length ? `${int},${rest.join("").slice(0, 2)}` : int;
};

/** "120,5" -> 12050 cents; "" -> null; anything else -> NaN (shown as an error before sending). */
export function toCents(s: string): number | null {
  const v = s.trim().replace(",", ".");
  if (!v) return null;
  return /^\d{1,7}(\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : Number.NaN;
}

/** An amount in TND, typed with the decimal keypad; "TND" shows inside the field. */
export function MoneyField({ id, name, label, defaultValue, value, onChange, hint, error }: {
  id: string; name?: string; label: string; defaultValue?: string; value?: string; onChange?: (v: string) => void; hint?: string; error?: string;
}) {
  const h = help(id, hint, error);
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="relative">
        <input id={id} name={name} inputMode="decimal" autoComplete="off" maxLength={11} placeholder="0,00" defaultValue={defaultValue} value={value}
          onInput={(e) => { e.currentTarget.value = cleanMoney(e.currentTarget.value); }} onChange={(e) => onChange?.(e.target.value)}
          aria-describedby={h.describedBy} aria-invalid={error ? true : undefined} className={cn(box, "pe-14 tabular-nums")} />
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 end-3 grid place-items-center text-sm font-medium text-muted-foreground">TND</span>
      </div>
      {h.node}
    </div>
  );
}

export const isPhone = (s: string) => s === "" || /^\d{8}$/.test(s);

/** A Tunisian phone number: 8 digits (the +216 shows in front), numeric keypad. */
export function PhoneField({ id, name, label, defaultValue, error }: { id: string; name?: string; label: string; defaultValue?: string; error?: string }) {
  const t = useTranslations("App.logistics.inputs");
  const h = help(id, t("phoneHint"), error);
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="relative">
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-3 grid place-items-center text-base text-muted-foreground">+216</span>
        <input id={id} name={name} type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={8} pattern="[0-9]{8}" placeholder="22 123 456" defaultValue={defaultValue}
          onInput={(e) => { e.currentTarget.value = e.currentTarget.value.replace(/\D/g, "").slice(0, 8); }}
          aria-describedby={h.describedBy} aria-invalid={error ? true : undefined} className={cn(box, "ps-16 tabular-nums tracking-wider")} />
      </div>
      {h.node}
    </div>
  );
}

/** Search and sort above a list (and any extra filter as children), all applied in the page. */
export function ListTools<S extends string>({ id, query, onQuery, searchLabel, sort, onSort, sorts, sortLabel, children }: {
  id: string; query: string; onQuery: (q: string) => void; searchLabel: string;
  sort: S; onSort: (s: S) => void; sorts: { value: S; label: string }[]; sortLabel: string; children?: React.ReactNode;
}) {
  return (
    <div role="search" className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
      <label className="grid gap-1.5 text-sm font-medium sm:min-w-64 sm:flex-1">
        {searchLabel}
        <input id={`${id}-q`} type="search" value={query} onChange={(e) => onQuery(e.target.value)} maxLength={80} enterKeyHint="search" className={box} />
      </label>
      {children}
      <label className="grid gap-1.5 text-sm font-medium">
        {sortLabel}
        <select value={sort} onChange={(e) => onSort(e.target.value as S)} className={box}>
          {sorts.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </label>
    </div>
  );
}

/** Lower-case, without accents: "Géant" matches "geant". */
export const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
