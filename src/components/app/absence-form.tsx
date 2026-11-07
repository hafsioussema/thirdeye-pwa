"use client";

import { CalendarX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { ABSENCE_REASONS, type AbsenceReason } from "@/lib/teams/attendance";
import { cn } from "@/lib/utils";
import { useMissionQueue } from "./use-mission-queue";

const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/**
 * "Je ne peux pas venir": the promoter picks the day (when there is a choice), a reason and an optional word. Their
 * project manager is notified at once and finds cover. A second tap is needed, so nothing is sent by mistake.
 */
export function AbsenceForm({ assignmentId, days, onClose }: { assignmentId: string; days: string[]; onClose: () => void }) {
  const t = useTranslations("App.missions.absence");
  const router = useRouter();
  const [day, setDay] = React.useState(days[0] ?? "");
  const [reason, setReason] = React.useState<AbsenceReason | "">("");
  const [note, setNote] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [, startTransition] = React.useTransition();
  const id = React.useId();
  const { add } = useMissionQueue();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) return setError(t("pickReason"));
    setPending(true);
    setError(null);
    // No network: kept on the phone and sent once the network is back (the project manager is told then).
    const keep = () => {
      const kept = add({ kind: "absence", assignmentId, day, reason, ...(note.trim() && { note: note.trim() }) });
      setPending(false);
      if (!kept) return setError(t("storageFull"));
      onClose();
    };
    if (!navigator.onLine) return keep();
    const r = await api("/api/teams/absences", { method: "POST", body: { assignmentId, day, reason, ...(note.trim() && { note: note.trim() }) } });
    setPending(false);
    if (r.network) return keep();
    if (!r.ok) {
      const code = (r.data as { code?: string } | null)?.code;
      return setError(code === "ALREADY_REPORTED" ? t("already") : code === "ALREADY_CHECKED_IN" ? t("checkedIn") : t("failed"));
    }
    onClose();
    startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={submit} className="grid gap-4 rounded-lg border border-warning bg-warning-soft/40 p-4" aria-labelledby={`${id}-title`}>
      <div className="grid gap-1">
        <h3 id={`${id}-title`} className="flex items-center gap-2 font-semibold"><CalendarX className="size-5 text-warning" aria-hidden="true" />{t("title")}</h3>
        <p className="text-sm text-muted-foreground">{t("lead")}</p>
      </div>
      {days.length > 1 && (
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-day`} className="text-sm font-medium">{t("day")}</label>
          <select id={`${id}-day`} value={day} onChange={(e) => setDay(e.target.value)} className="h-11 rounded-md border border-input bg-card px-3 text-base capitalize">
            {days.map((d) => <option key={d} value={d}>{longDay.format(new Date(`${d}T00:00:00Z`))}</option>)}
          </select>
        </div>
      )}
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t("reason")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {ABSENCE_REASONS.map((r) => (
            <label key={r} className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring", reason === r ? "border-primary bg-card ring-1 ring-primary" : "border-input bg-card")}>
              <input type="radio" name={`${id}-reason`} value={r} checked={reason === r} onChange={() => setReason(r)} className="size-4 accent-[var(--primary)]" />
              {t(`reasons.${r}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-note`} className="text-sm font-medium">{t("note")}</label>
        <textarea id={`${id}-note`} value={note} maxLength={200} rows={2} onChange={(e) => setNote(e.target.value)} className="rounded-md border border-input bg-card px-3 py-2 text-base" />
      </div>
      {error && <p role="alert" className="text-sm font-medium text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>{pending ? t("sending") : t("send")}</Button>
        <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>{t("cancel")}</Button>
      </div>
    </form>
  );
}
