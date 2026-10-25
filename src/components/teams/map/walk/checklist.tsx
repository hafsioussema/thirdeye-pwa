"use client";

import { CircleCheck, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { CHECK_ITEMS, type StandChecks } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";

export const NO_CHECKS: StandChecks = { stand: null, stock: null, signage: null, promoter: null };
export type StandState = { checks: StandChecks; note: string };

/** Checked items and issues of a stand. */
export function tally(s: StandState | undefined) {
  const values = s ? Object.values(s.checks) : [];
  return { checked: values.filter((v) => v !== null).length, issues: values.filter((v) => v === "issue").length };
}

/**
 * What the PM checks at a stand during the round: four items, each "OK" or "Issue" (native radios: arrow keys work,
 * each choice says its state in words and with an icon, never by colour alone), and an optional note.
 */
export function StandChecklist({ id, value, onChange }: { id: string; value: StandState; onChange: (next: StandState) => void }) {
  const t = useTranslations("App.teams.map.walk.check");
  return (
    <div className="grid gap-2">
      <p className="text-sm font-semibold">{t("title")}</p>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2">
      {CHECK_ITEMS.map((item) => (
        <fieldset key={item} className="grid min-w-0 content-start gap-1">
          <legend className="mb-1 text-sm leading-tight">{t(`items.${item}`)}</legend>
          <div className="inline-flex justify-self-start rounded-pill border border-input bg-card p-0.5">
            {(["ok", "issue"] as const).map((v) => {
              const on = value.checks[item] === v;
              return (
                <label
                  key={v}
                  className={cn(
                    "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-pill px-2.5 text-sm font-medium has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                    on ? (v === "ok" ? "bg-success-soft text-success" : "bg-warning-soft text-warning") : "text-muted-foreground",
                  )}
                >
                  <input
                    type="radio"
                    name={`${id}-${item}`}
                    value={v}
                    checked={on}
                    onChange={() => onChange({ ...value, checks: { ...value.checks, [item]: v } })}
                    className="sr-only"
                  />
                  {v === "ok" ? <CircleCheck className="size-4" aria-hidden="true" /> : <TriangleAlert className="size-4" aria-hidden="true" />}
                  {t(v)}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      </div>
      <label className="grid gap-1 text-sm">
        <span>{t("note")}</span>
        <textarea
          value={value.note}
          maxLength={280}
          rows={2}
          onChange={(e) => onChange({ ...value, note: e.target.value })}
          className="min-h-11 rounded-md border border-input bg-card px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        />
      </label>
    </div>
  );
}
