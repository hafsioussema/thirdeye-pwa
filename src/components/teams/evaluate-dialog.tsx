"use client";

import { Star, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import type { MissionSummary, TeamMember } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";

/** Days of an assignment, both ends included ("2026-10-20" to "2026-10-22" is 3 days). */
const daysOf = (m: TeamMember) => Math.round((Date.parse(m.endsAt) - Date.parse(m.startsAt)) / 86_400_000) + 1;

type Saved = { promoter: { careerLevel: string } };

/**
 * "Evaluate" on a finished assignment: rating, attendance, punctuality, incidents and hours. Saving updates the
 * promoter's stats and career level on the server (src/lib/career/evaluations.ts). Native <dialog>: focus trap and Esc.
 */
export function EvaluateDialog({ member: m }: { member: TeamMember }) {
  const t = useTranslations("App.teams.evaluate");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [rating, setRating] = React.useState(0);
  const [attended, setAttended] = React.useState(true);
  const [onTime, setOnTime] = React.useState(true);
  const [incidents, setIncidents] = React.useState("0");
  const [hours, setHours] = React.useState(String(daysOf(m) * 8));
  const [comment, setComment] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [, startTransition] = React.useTransition();
  const titleId = `evaluate-${m.id}`;
  const [known, setKnown] = React.useState(false);

  // Start from what the app knows (check-ins, the PM's corrections): came at least once, never late, the hours that
  // count. The PM can still change each answer.
  async function open() {
    dialog.current?.showModal();
    if (known) return;
    const r = await api<MissionSummary>(`/api/teams/assignments/${m.id}/summary`);
    if (!r.ok) return;
    const s = r.data;
    setAttended(s.attendance.present + s.attendance.late > 0);
    setOnTime(s.attendance.late === 0);
    setHours(String(Math.round(s.workedMin / 15) / 4)); // quarter hours: 15 h 45 is 15.75, as in Hours
    setKnown(true);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rating) return setError(t("pickRating"));
    setPending(true);
    setError(null);
    const r = await api<Saved>(`/api/teams/assignments/${m.id}/evaluation`, {
      method: "POST",
      body: {
        rating,
        attended,
        onTime: attended && onTime,
        incidents: Math.max(0, Math.round(Number(incidents) || 0)),
        hours: attended ? Math.max(0, Number(hours) || 0) : 0,
        ...(comment.trim() ? { comment: comment.trim() } : {}),
      },
    });
    setPending(false);
    if (!r.ok) return setError(r.status === 409 ? t("already") : t("error"));
    dialog.current?.close();
    startTransition(() => router.refresh()); // the card now shows "Rated n/5"
  }

  return (
    <>
      <Button size="sm" onClick={() => void open()} aria-label={t("openFor", { name: m.promoter.name })}>
        <Star />
        {t("open")}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-md sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
      >
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
            <div className="grid gap-1">
              <h2 id={titleId} className="text-xl font-bold">{t("title", { name: m.promoter.name })}</h2>
              <p className="text-sm text-muted-foreground">{t("lead")}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("cancel")}><X /></Button>
          </header>

          <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-4 py-5 sm:px-6">
            {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">{t("rating")}</legend>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <label key={n} className="grid size-11 cursor-pointer place-items-center rounded-md has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring">
                    <input type="radio" name={`rating-${m.id}`} value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" />
                    <span className="sr-only">{t("star", { count: n })}</span>
                    <Star aria-hidden="true" className={cn("size-7", n <= rating ? "fill-primary text-primary" : "text-muted-foreground")} />
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">{t("came")}</legend>
              <div className="flex gap-2">
                {[true, false].map((v) => (
                  <label key={String(v)} className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-4", attended === v ? "border-primary bg-muted" : "border-input")}>
                    <input type="radio" name={`came-${m.id}`} checked={attended === v} onChange={() => setAttended(v)} className="accent-primary" />
                    {v ? t("yes") : t("no")}
                  </label>
                ))}
              </div>
            </fieldset>

            {attended && (
              <>
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input type="checkbox" checked={onTime} onChange={(e) => setOnTime(e.target.checked)} className="size-5 accent-primary" />
                  {t("onTime")}
                </label>
                <Field id={`hours-${m.id}`} type="number" min={0} max={2000} step="0.25" inputMode="decimal" label={t("hours")} hint={known ? t("hoursKnown") : t("hoursHint")} value={hours} onChange={(e) => setHours(e.target.value)} />
              </>
            )}

            <Field id={`incidents-${m.id}`} type="number" min={0} max={20} inputMode="numeric" label={t("incidents")} hint={t("incidentsHint")} value={incidents} onChange={(e) => setIncidents(e.target.value)} />

            <div className="grid gap-1.5">
              <label htmlFor={`comment-${m.id}`} className="text-sm font-medium">{t("comment")}</label>
              <textarea id={`comment-${m.id}`} rows={3} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} className="w-full rounded-sm border border-input bg-card px-4 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </div>
          </div>

          <footer className="flex flex-col-reverse gap-2 border-t border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6">
            <Button variant="ghost" onClick={() => dialog.current?.close()} disabled={pending}>{t("cancel")}</Button>
            <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? t("submitting") : t("submit")}</Button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
