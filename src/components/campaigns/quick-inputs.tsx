"use client";

import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTnd } from "./format";

// Less typing in Campaigns and Finance forms: the app proposes values it can compute (from the brand's own data), the
// brand taps one, and the field stays editable for anything else. Every control is a real button (keyboard, 44 px).

export type AmountSuggestion = { label: string; amount: number };

/** A round, readable amount: up to 500 TND for small sums, 1 000 above 10 000. */
export const roundUpTnd = (v: number) => {
  const step = v >= 10_000 ? 1000 : v >= 1000 ? 500 : 50;
  return Math.ceil(v / step) * step;
};

/** Distinct, positive suggestions, in the order given (the first is the recommended one). */
export function suggestions(list: (AmountSuggestion | null | false | undefined)[]): AmountSuggestion[] {
  const out: AmountSuggestion[] = [];
  for (const s of list) {
    if (s && s.amount > 0 && !out.some((o) => o.amount === s.amount)) out.push(s);
  }
  return out;
}

/**
 * Amount pills under an amount field: one tap fills it. The pill matching the current value shows as chosen. With
 * `step`, - and + buttons move the value by that much (never below 0).
 */
export function QuickAmounts({ items, value, onPick, step, label }: {
  items: AmountSuggestion[];
  /** The field's current value, parsed (null when empty or invalid). */
  value: number | null;
  onPick: (amount: number) => void;
  step?: number;
  /** Read out before the pills ("Suggestions"). */
  label: string;
}) {
  if (!items.length && !step) return null;
  return (
    <div className="grid gap-1.5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        {step && (
          <button type="button" aria-label={`- ${formatTnd(step)}`} onClick={() => onPick(Math.max(0, (value ?? 0) - step))} className="grid size-11 place-items-center rounded-pill border border-input bg-card hover:bg-muted">
            <Minus className="size-4" aria-hidden="true" />
          </button>
        )}
        {items.map((s) => {
          const on = value === s.amount;
          return (
            <button
              key={s.amount}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(s.amount)}
              className={cn(
                "grid min-h-11 rounded-md border px-3 py-1 text-start transition-colors",
                on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted",
              )}
            >
              <span className="text-sm font-semibold tabular-nums">{formatTnd(s.amount)}</span>
              <span className={cn("text-xs", on ? "text-primary-foreground/80" : "text-muted-foreground")}>{s.label}</span>
            </button>
          );
        })}
        {step && (
          <button type="button" aria-label={`+ ${formatTnd(step)}`} onClick={() => onPick((value ?? 0) + step)} className="grid size-11 place-items-center rounded-pill border border-input bg-card hover:bg-muted">
            <Plus className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Pills that toggle, for a short fixed list (thresholds, categories): no typing, at most `max` on, at least `min`. */
export function ChoiceChips<T extends string | number>({ options, value, onChange, max, min = 0, format = String, legend, hint }: {
  options: readonly T[];
  value: T[];
  onChange: (next: T[]) => void;
  max?: number;
  min?: number;
  format?: (v: T) => string;
  legend: string;
  hint?: string;
}) {
  const full = max !== undefined && value.length >= max;
  const toggle = (v: T) => {
    if (value.includes(v)) {
      if (value.length > min) onChange(value.filter((x) => x !== v));
    } else if (!full) {
      onChange(options.filter((o) => o === v || value.includes(o))); // kept in the options' order
    }
  };
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <button
              key={String(o)}
              type="button"
              aria-pressed={on}
              disabled={(!on && full) || (on && value.length <= min)}
              onClick={() => toggle(o)}
              className={cn(
                "inline-flex min-h-11 min-w-11 items-center justify-center rounded-pill border px-3.5 text-sm font-medium tabular-nums transition-colors disabled:cursor-not-allowed",
                on ? "border-primary bg-primary text-primary-foreground disabled:opacity-100" : "border-input bg-card hover:bg-muted disabled:opacity-50",
              )}
            >
              {format(o)}
            </button>
          );
        })}
      </div>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </fieldset>
  );
}
