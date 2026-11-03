"use client";

import { CalendarClock, Check, Copy, ExternalLink, Video, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import type { PublicInterview } from "@/lib/interviews/schemas";

/** "2026-11-05T10:30" for a datetime-local input, in the browser's time zone. */
function toLocalInput(iso?: string) {
  const d = iso ? new Date(iso) : new Date(Date.now() + 86_400_000);
  if (!iso) d.setHours(10, 0, 0, 0); // a new interview starts tomorrow at 10:00
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const formatInterviewDate = (iso: string, locale: string) =>
  new Date(iso).toLocaleString(locale, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/**
 * On an applicant project manager's card in the HR space: the interview to come (date, meeting link, move, mark done,
 * cancel) or the button to schedule one. Saving notifies the candidate, who finds the link on their /profil page.
 */
/** `googleMeet`: the app makes Google Meet links (GOOGLE_* settings); otherwise Jitsi Meet rooms. */
export function HrInterviewPanel({ candidate, interview, locale, googleMeet = false }: { candidate: { id: string; name: string }; interview: PublicInterview | null; locale: string; googleMeet?: boolean }) {
  const t = useTranslations("App.interviews");
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  async function close(status: "DONE" | "CANCELLED") {
    if (status === "CANCELLED" && !window.confirm(t("confirmCancel", { name: candidate.name }))) return;
    setBusy(true);
    setError(null);
    const r = await api(`/api/interviews/${interview!.id}`, { method: "PATCH", body: { status } });
    setBusy(false);
    if (!r.ok) return setError(t("errors.save"));
    router.refresh();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(interview!.meetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard refused (http, old browser): the link stays visible to copy by hand.
    }
  }

  if (!interview) {
    return <InterviewDialog candidate={candidate} googleMeet={googleMeet} trigger={<><CalendarClock />{t("schedule")}</>} />;
  }

  return (
    <div className="grid w-full gap-2 rounded-md border border-info bg-info-soft/40 p-3 text-sm lg:w-80">
      <div className="flex items-center gap-2">
        <Video className="size-4 text-info" aria-hidden="true" />
        <span className="font-semibold">{t("planned")}</span>
        <Badge tone="info">{interview.provider === "GOOGLE_MEET" ? "Google Meet" : interview.provider === "JITSI" ? "Jitsi Meet" : t("customLink")}</Badge>
      </div>
      <p className="first-letter:uppercase">{formatInterviewDate(interview.scheduledAt, locale)} · {t("minutes", { count: interview.durationMinutes })}</p>
      <a href={interview.meetUrl} target="_blank" rel="noopener noreferrer" className="truncate text-primary underline underline-offset-4">{interview.meetUrl}</a>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm"><a href={interview.meetUrl} target="_blank" rel="noopener noreferrer"><ExternalLink />{t("join")}</a></Button>
        <Button size="sm" variant="outline" onClick={copy} aria-live="polite">{copied ? <Check /> : <Copy />}{copied ? t("copied") : t("copy")}</Button>
        <InterviewDialog candidate={candidate} interview={interview} googleMeet={googleMeet} trigger={t("move")} variant="outline" />
        <Button size="sm" variant="outline" disabled={busy} onClick={() => close("DONE")}>{t("markDone")}</Button>
        <Button size="sm" variant="destructive" disabled={busy} onClick={() => close("CANCELLED")}>{t("cancelInterview")}</Button>
      </div>
    </div>
  );
}

/** Schedule (or move) an interview. Native <dialog>: focus trap and Esc, full screen on a phone. */
function InterviewDialog({
  candidate,
  interview,
  trigger,
  variant = "default",
  googleMeet = false,
}: {
  candidate: { id: string; name: string };
  interview?: PublicInterview;
  googleMeet?: boolean;
  trigger: React.ReactNode;
  variant?: "default" | "outline";
}) {
  const t = useTranslations("App.interviews");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [when, setWhen] = React.useState(() => toLocalInput(interview?.scheduledAt));
  const [duration, setDuration] = React.useState(String(interview?.durationMinutes ?? 30));
  const [link, setLink] = React.useState(interview?.provider === "CUSTOM" ? interview.meetUrl : "");
  const [note, setNote] = React.useState(interview?.note ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const id = `interview-${candidate.id}${interview ? "-edit" : ""}`;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const date = new Date(when);
    if (Number.isNaN(date.getTime())) return setError(t("errors.date"));
    if (date.getTime() < Date.now()) return setError(t("errors.past"));
    const url = link.trim();
    if (url && !url.startsWith("https://")) return setError(t("errors.link"));
    setPending(true);
    setError(null);
    const body = { scheduledAt: date.toISOString(), durationMinutes: Number(duration), ...(url ? { meetUrl: url } : {}), note: note.trim() };
    const r = interview
      ? await api(`/api/interviews/${interview.id}`, { method: "PATCH", body })
      : await api("/api/interviews", { method: "POST", body: { candidateId: candidate.id, ...body } });
    setPending(false);
    if (!r.ok) return setError(r.status === 409 ? t("errors.hired") : t("errors.save"));
    dialog.current?.close();
    router.refresh(); // the card now shows the interview and its link
  }

  return (
    <>
      <Button size="sm" variant={variant} onClick={() => dialog.current?.showModal()}>{trigger}</Button>
      <dialog
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-h-[85dvh] sm:max-w-md sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
      >
        <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
            <div className="grid gap-1">
              <h2 id={`${id}-title`} className="text-xl font-bold">{interview ? t("moveTitle", { name: candidate.name }) : t("title", { name: candidate.name })}</h2>
              <p className="text-sm text-muted-foreground">{t("lead")}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("close")}><X /></Button>
          </header>

          <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-4 py-5 sm:px-6">
            {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
            <Field id={`${id}-when`} type="datetime-local" label={t("when")} value={when} onChange={(e) => setWhen(e.target.value)} required />
            <div className="grid gap-1.5">
              <label htmlFor={`${id}-duration`} className="text-sm font-medium">{t("duration")}</label>
              <select id={`${id}-duration`} value={duration} onChange={(e) => setDuration(e.target.value)} className="min-h-12 w-full rounded-sm border border-input bg-card px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {[15, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{t("minutes", { count: m })}</option>)}
              </select>
            </div>
            <Field id={`${id}-link`} type="url" inputMode="url" label={t("link")} hint={googleMeet ? t("linkHintGoogle") : t("linkHint")} placeholder="https://meet.google.com/…" value={link} onChange={(e) => setLink(e.target.value)} />
            <div className="grid gap-1.5">
              <label htmlFor={`${id}-note`} className="text-sm font-medium">{t("note")}</label>
              <textarea id={`${id}-note`} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePlaceholder")} className="w-full rounded-sm border border-input bg-card px-4 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </div>
          </div>

          <footer className="flex flex-col-reverse gap-2 border-t border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6">
            <Button variant="ghost" onClick={() => dialog.current?.close()} disabled={pending}>{t("close")}</Button>
            <Button type="submit" disabled={pending} aria-busy={pending}>{pending ? t("saving") : interview ? t("saveMove") : t("send")}</Button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
