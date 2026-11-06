"use client";

import { CircleCheck, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { CHECK_ITEMS, type StandChecks } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";

type CheckValue = StandChecks["stand"];
export const NO_CHECKS: StandChecks = { stand: null, stock: null, signage: null, promoter: null };
/**
 * A stand's check: the four items, and, when the stand has promoters, "there and in uniform" person by person
 * (`people`, by promoter id) instead of the single "promoter" item.
 */
export type StandState = { checks: StandChecks; note: string; people?: Record<string, CheckValue> };

/** The stand's own items (the fourth is about people). */
const STAND_ITEMS = CHECK_ITEMS.filter((i) => i !== "promoter");

/** Checked items and issues of a stand, each promoter counted on their own when checked one by one. */
export function tally(s: StandState | undefined) {
  if (!s) return { checked: 0, issues: 0 };
  const values = [...STAND_ITEMS.map((i) => s.checks[i]), ...(s.people && Object.keys(s.people).length ? Object.values(s.people) : [s.checks.promoter])];
  return { checked: values.filter((v) => v !== null).length, issues: values.filter((v) => v === "issue").length };
}

/** What the API gets: the stand's items, and the people one by one (the server keeps only those on the stand). */
export function toStandBody(s: StandState | undefined) {
  const people = s?.people && Object.keys(s.people).length ? Object.entries(s.people).map(([id, value]) => ({ id, value })) : null;
  const note = s?.note.trim();
  return {
    checks: s?.checks ?? NO_CHECKS,
    ...(note ? { note } : {}),
    ...(people && { promoters: people }),
  };
}

function OkIssue({ name, value, onChange, label }: { name: string; value: CheckValue; onChange: (v: "ok" | "issue") => void; label: string }) {
  const t = useTranslations("App.teams.map.walk.check");
  return (
    <fieldset className="grid min-w-0 content-start gap-1">
      <legend className="mb-1 text-sm leading-tight">{label}</legend>
      <div className="inline-flex justify-self-start rounded-pill border border-input bg-card p-0.5">
        {(["ok", "issue"] as const).map((v) => {
          const on = value === v;
          return (
            <label
              key={v}
              className={cn(
                "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-pill px-2.5 text-sm font-medium has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                on ? (v === "ok" ? "bg-success-soft text-success" : "bg-warning-soft text-warning") : "text-muted-foreground",
              )}
            >
              <input type="radio" name={name} value={v} checked={on} onChange={() => onChange(v)} className="sr-only" />
              {v === "ok" ? <CircleCheck className="size-4" aria-hidden="true" /> : <TriangleAlert className="size-4" aria-hidden="true" />}
              {t(v)}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * What the PM checks at a stand: set up, stock and signage for the stand, then "there and in uniform" for each
 * promoter on it (or once for the stand when nobody is assigned), each "OK" or "Issue" (native radios: arrow keys work,
 * each choice says its state in words and with an icon, never by colour alone), and an optional note.
 */
export function StandChecklist({ id, value, onChange, people = [] }: { id: string; value: StandState; onChange: (next: StandState) => void; people?: { id: string; name: string }[] }) {
  const t = useTranslations("App.teams.map.walk.check");
  return (
    <div className="grid gap-2">
      <p className="text-sm font-semibold">{t("title")}</p>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2">
        {STAND_ITEMS.map((item) => (
          <OkIssue key={item} name={`${id}-${item}`} label={t(`items.${item}`)} value={value.checks[item]} onChange={(v) => onChange({ ...value, checks: { ...value.checks, [item]: v } })} />
        ))}
        {people.length === 0 && (
          <OkIssue name={`${id}-promoter`} label={t("items.promoter")} value={value.checks.promoter} onChange={(v) => onChange({ ...value, checks: { ...value.checks, promoter: v } })} />
        )}
      </div>
      {people.length > 0 && (
        <div className="grid gap-2 rounded-md bg-muted/50 p-2">
          <p className="text-sm font-medium">{t("perPerson")}</p>
          <div className="grid gap-x-3 gap-y-2 sm:grid-cols-2">
            {people.map((p) => (
              <OkIssue
                key={p.id}
                name={`${id}-person-${p.id}`}
                label={p.name}
                value={value.people?.[p.id] ?? null}
                onChange={(v) => onChange({ ...value, people: { ...value.people, [p.id]: v } })}
              />
            ))}
          </div>
        </div>
      )}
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
