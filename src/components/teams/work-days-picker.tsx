"use client";

import { cn } from "@/lib/utils";
import { weekDayName } from "./format";

const WEEK = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
const longName = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });
const fullDay = (i: number) => longName.format(new Date(Date.UTC(2026, 10, 9 + i))); // 9 Nov 2026 is a Monday

/**
 * The week days a mission works, as seven toggle buttons (pressed = worked). All seven = every day. At least one stays
 * pressed. A day off is struck through, not only lighter. Each button says its full day to screen readers.
 */
export function WorkDaysPicker({ value, onChange, legend, hint, disabled }: {
  value: string[];
  onChange: (days: string[]) => void;
  legend: string;
  hint?: string;
  disabled?: boolean;
}) {
  const toggle = (d: string) => {
    const next = value.includes(d) ? value.filter((x) => x !== d) : [...value, d];
    if (next.length) onChange(WEEK.filter((x) => next.includes(x)));
  };
  return (
    <fieldset className="grid gap-2" disabled={disabled}>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-7 gap-1">
        {WEEK.map((d, i) => {
          const on = value.includes(d);
          return (
            <button key={d} type="button" aria-pressed={on} aria-label={fullDay(i)} onClick={() => toggle(d)}
              className={cn("min-h-11 rounded-md border text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60",
                on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card text-muted-foreground line-through hover:bg-muted")}>
              {weekDayName(i)}
            </button>
          );
        })}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </fieldset>
  );
}
