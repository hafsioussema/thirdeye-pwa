"use client";

import { Pencil, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import { isWorkDay, WEEK_DAYS } from "@/lib/teams/attendance";
import type { TeamMember } from "@/lib/teams/schemas";
import { WorkDaysPicker } from "./work-days-picker";

/**
 * "Edit" an assignment without the map: its days (the first one only before it starts), its daily hours and its stand
 * in the same store, through `PATCH /api/teams/assignments/:id`. A clash with another assignment of the promoter is
 * refused by the server, and its dates are shown.
 */
export function EditAssignmentDialog({ member: m, today }: { member: TeamMember; today: string }) {
  const t = useTranslations("App.teams.edit");
  const tw = useTranslations("App.teams.workDays");
  const router = useRouter();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const started = m.status === "active";
  const [from, setFrom] = React.useState(m.startsAt);
  const [to, setTo] = React.useState(m.endsAt);
  const [shiftFrom, setShiftFrom] = React.useState(m.shift?.from ?? "09:00");
  const [shiftTo, setShiftTo] = React.useState(m.shift?.to ?? "17:00");
  const [place, setPlace] = React.useState(m.place ?? "");
  const [workDays, setWorkDays] = React.useState<string[]>(m.workDays ?? [...WEEK_DAYS]);
  const [goalSales, setGoalSales] = React.useState(m.goals?.sales != null ? String(m.goals.sales) : "");
  const [goalContacts, setGoalContacts] = React.useState(m.goals?.contacts != null ? String(m.goals.contacts) : "");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [, startTransition] = React.useTransition();

  function open() {
    setFrom(m.startsAt);
    setTo(m.endsAt);
    setShiftFrom(m.shift?.from ?? "09:00");
    setShiftTo(m.shift?.to ?? "17:00");
    setPlace(m.place ?? "");
    setWorkDays(m.workDays ?? [...WEEK_DAYS]);
    setGoalSales(m.goals?.sales != null ? String(m.goals.sales) : "");
    setGoalContacts(m.goals?.contacts != null ? String(m.goals.contacts) : "");
    setError(null);
    dialog.current?.showModal();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (to < from) return setError(t("errors.dates"));
    if (shiftTo <= shiftFrom) return setError(t("errors.shift"));
    if (!isWorkDay({ workDays }, from) || !isWorkDay({ workDays }, to)) return setError(t("errors.workDays"));
    const body: Record<string, unknown> = {};
    // Days worked change only before the mission starts (the server says so too).
    const before = m.workDays ?? [...WEEK_DAYS];
    if (!started && workDays.join() !== before.join()) body.workDays = workDays.length < 7 ? workDays : null;
    if (!started && from !== m.startsAt) body.startsAt = from;
    if (to !== m.endsAt) body.endsAt = to;
    if (shiftFrom !== m.shift?.from || shiftTo !== m.shift?.to) body.shift = { from: shiftFrom, to: shiftTo };
    if (place.trim() !== (m.place ?? "")) body.place = place.trim() || null;
    const g = { sales: goalSales === "" ? null : Number(goalSales), contacts: goalContacts === "" ? null : Number(goalContacts) };
    if (g.sales !== (m.goals?.sales ?? null) || g.contacts !== (m.goals?.contacts ?? null)) body.goals = g;
    if (!Object.keys(body).length) return dialog.current?.close();
    setPending(true);
    setError(null);
    const r = await api<{ message?: string }>(`/api/teams/assignments/${m.id}`, { method: "PATCH", body });
    setPending(false);
    if (!r.ok) {
      const d = r.data as { code?: string; message?: string } | null;
      return setError(r.network ? t("errors.network") : d?.code === "ASSIGNMENT_CONFLICT" ? t("errors.conflict", { detail: d.message ?? "" }) : (d?.message ?? t("errors.generic")));
    }
    startTransition(() => {
      dialog.current?.close();
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="ghost" size="sm" onClick={open}><Pencil />{t("open")}<span className="sr-only">: {m.promoter.name}</span></Button>
      <dialog
        ref={dialog}
        aria-labelledby={`edit-${m.id}`}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card p-0 text-card-foreground backdrop:bg-background/80 open:flex open:flex-col sm:m-auto sm:h-auto sm:max-w-md sm:rounded-lg sm:border sm:border-border sm:shadow-[var(--shadow-float)]"
      >
        <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
          <header className="flex items-start justify-between gap-3 border-b border-border px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6 sm:pt-5">
            <div className="grid gap-1">
              <h2 id={`edit-${m.id}`} className="text-xl font-bold">{t("title", { name: m.promoter.name })}</h2>
              <p className="text-sm text-muted-foreground">{m.storeName ?? t("noStore")}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={() => dialog.current?.close()} aria-label={t("close")}><X /></Button>
          </header>
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto px-4 py-4 sm:px-6">
            <div className="grid grid-cols-2 gap-3">
              <Field id={`edit-from-${m.id}`} className="min-w-0 grid-cols-[minmax(0,1fr)]" type="date" label={t("from")} value={from} min={today} disabled={started}
                hint={started ? t("started") : undefined} onChange={(e) => setFrom(e.target.value)} />
              <Field id={`edit-to-${m.id}`} className="min-w-0 grid-cols-[minmax(0,1fr)]" type="date" label={t("to")} value={to} min={from > today ? from : today} onChange={(e) => setTo(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field id={`edit-sf-${m.id}`} className="min-w-0 grid-cols-[minmax(0,1fr)]" type="time" label={t("shiftFrom")} value={shiftFrom} onChange={(e) => setShiftFrom(e.target.value)} />
              <Field id={`edit-st-${m.id}`} className="min-w-0 grid-cols-[minmax(0,1fr)]" type="time" label={t("shiftTo")} value={shiftTo} onChange={(e) => setShiftTo(e.target.value)} />
            </div>
            <WorkDaysPicker value={workDays} onChange={setWorkDays} legend={tw("legend")} hint={started ? t("workDaysStarted") : tw("hint")} disabled={started} />
            <div className="grid grid-cols-2 gap-3">
              <Field id={`edit-gs-${m.id}`} className="min-w-0 grid-cols-[minmax(0,1fr)]" type="number" inputMode="numeric" min={0} max={10000} label={t("goalSales")} value={goalSales} onChange={(e) => setGoalSales(e.target.value)} />
              <Field id={`edit-gc-${m.id}`} className="min-w-0 grid-cols-[minmax(0,1fr)]" type="number" inputMode="numeric" min={0} max={10000} label={t("goalContacts")} value={goalContacts} onChange={(e) => setGoalContacts(e.target.value)} />
            </div>
            <Field id={`edit-place-${m.id}`} label={t("place")} hint={t("placeHint")} value={place} maxLength={120} onChange={(e) => setPlace(e.target.value)} />
            {error && <p role="alert" className="rounded-sm border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
          </div>
          <footer className="border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-5">
            <Button type="submit" className="w-full" disabled={pending} aria-busy={pending}>{pending ? t("saving") : t("save")}</Button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
