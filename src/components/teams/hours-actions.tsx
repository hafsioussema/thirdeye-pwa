"use client";

import { CheckCheck, Clock3, RotateCcw, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import { formatWorked } from "@/lib/teams/attendance";
import type { HoursDay } from "@/lib/teams/schemas";

/**
 * "Set time" on one day of a promoter's week: hours, minutes and the reason, saved as the PM's correction (the
 * check-in stays as it is). Native <dialog>: focus trap and Esc.
 */
export function HoursFixDialog({ day: x, name, label }: { day: HoursDay; name: string; label: string }) {
  const t = useTranslations("App.teams.hours.fix");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const start = x.fix?.workedMin ?? x.checkedMin ?? null;
  const [h, setH] = React.useState(start === null ? "" : String(Math.floor(start / 60)));
  const [m, setM] = React.useState(start === null ? "" : String(start % 60));
  const [note, setNote] = React.useState(x.fix?.note ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [noteError, setNoteError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [, startTransition] = React.useTransition();
  // Rendered twice per day (phone list and table): each copy needs its own ids for its labels.
  const id = `fix${React.useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  async function save(workedMin: number | null) {
    setPending(true);
    setError(null);
    const r = await api(`/api/teams/hours/fixes`, { method: "PUT", body: { assignmentId: x.assignmentId, day: x.day, workedMin, ...(workedMin !== null && { note: note.trim() }) } });
    setPending(false);
    if (!r.ok) return setError(r.status === 409 ? t("locked") : t("error"));
    dialog.current?.close();
    startTransition(() => router.refresh());
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const minutes = (Number(h) || 0) * 60 + (Number(m) || 0);
    if (!Number.isInteger(Number(h || 0)) || !Number.isInteger(Number(m || 0)) || Number(m) > 59 || minutes < 0 || minutes > 24 * 60 || (h === "" && m === "")) return setError(t("invalid"));
    if (note.trim().length < 3) return setNoteError(t("noteRequired"));
    setNoteError(null);
    void save(minutes);
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => dialog.current?.showModal()} aria-label={t("openFor", { name, day: label })}>
        <Clock3 />
        {t("open")}
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-md sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
      >
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
            <div className="grid gap-1">
              <h2 id={`${id}-title`} className="text-xl font-bold">{t("title", { day: label })}</h2>
              <p className="text-sm text-muted-foreground">{t("lead", { name, where: [x.storeName, x.place].filter(Boolean).join(", ") || "-" })}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("cancel")}><X /></Button>
          </header>

          <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-4 py-5 sm:px-6">
            {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
            <p className="text-sm text-muted-foreground">
              {x.arrival ? t("checked", { value: `${x.arrival} - ${x.departure ?? "?"}${x.checkedMin !== null ? ` (${formatWorked(x.checkedMin)})` : ""}` }) : t("noCheck")}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Field id={`${id}-h`} type="number" min={0} max={24} inputMode="numeric" label={t("hours")} value={h} onChange={(e) => setH(e.target.value)} />
              <Field id={`${id}-m`} type="number" min={0} max={59} inputMode="numeric" label={t("minutes")} value={m} onChange={(e) => setM(e.target.value)} />
            </div>
            <Field id={`${id}-note`} label={t("note")} hint={t("noteHint")} error={noteError ?? undefined} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>

          <footer className="flex flex-col-reverse gap-2 border-t border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6">
            {x.fix && <Button variant="ghost" onClick={() => void save(null)} disabled={pending}>{t("remove")}</Button>}
            <Button variant="ghost" onClick={() => dialog.current?.close()} disabled={pending}>{t("cancel")}</Button>
            <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? t("saving") : t("save")}</Button>
          </footer>
        </form>
      </dialog>
    </>
  );
}

/** "Approve 38 h 30" for a promoter's week, or "Reopen" once approved. Errors are said in words next to the button. */
export function ApproveWeek({ promoterId, name, week, totalMin, approvalId }: { promoterId: string; name: string; week: string; totalMin: number; approvalId: string | null }) {
  const t = useTranslations("App.teams.hours");
  const router = useRouter();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const hours = formatWorked(totalMin);

  async function run() {
    setPending(true);
    setError(null);
    const r = approvalId
      ? await api(`/api/teams/hours/approvals/${approvalId}`, { method: "DELETE" })
      : await api<{ code?: string }>("/api/teams/hours/approvals", { method: "POST", body: { promoterId, week } });
    setPending(false);
    if (!r.ok) {
      const code = (r.data as { code?: string } | null)?.code;
      return setError(code && ["HOURS_TO_FIX", "NOT_FINISHED", "ALREADY_APPROVED"].includes(code) ? t(`approveErrors.${code}`) : t("approveErrors.error"));
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="grid justify-items-start gap-1 sm:justify-items-end">
      {approvalId ? (
        <Button variant="ghost" size="sm" onClick={run} disabled={pending} aria-label={t("reopenFor", { name })}><RotateCcw />{t("reopen")}</Button>
      ) : (
        <Button onClick={run} disabled={pending} aria-busy={pending} aria-label={t("approveFor", { name, hours })}><CheckCheck />{pending ? t("approving") : t("approve", { hours })}</Button>
      )}
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
    </div>
  );
}
