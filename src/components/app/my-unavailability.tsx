"use client";

import { CalendarOff, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { api } from "@/lib/client/api";
import type { MyUnavailability as Period } from "@/lib/teams/schemas";

const dayShort = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const fmt = (day: string) => dayShort.format(new Date(`${day}T00:00:00Z`));
const CODES = ["HAS_MISSION", "HAS_SWAP", "OVERLAP", "TOO_MANY"] as const;

/**
 * "Days I can't work" on the promoter's Missions page: periods said ahead of time (from, to, a note for themselves),
 * listed with a remove button. Managers do not get them as free on those days and see the dates only.
 */
export function MyUnavailability({ periods, today }: { periods: Period[]; today: string }) {
  const t = useTranslations("App.missions.unavailable");
  const router = useRouter();
  const [from, setFrom] = React.useState(today);
  const [to, setTo] = React.useState(today);
  const [note, setNote] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [, startTransition] = React.useTransition();

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!from || !to || from < today || to < from) return setMessage({ ok: false, text: t("errors.invalid") });
    setPending(true);
    setMessage(null);
    const r = await api<{ code?: string }>("/api/teams/unavailability", { method: "POST", body: { startsAt: from, endsAt: to, ...(note.trim() && { note: note.trim() }) } });
    setPending(false);
    if (!r.ok) {
      const code = (r.data as { code?: string } | null)?.code;
      return setMessage({ ok: false, text: code && (CODES as readonly string[]).includes(code) ? t(`errors.${code}`) : r.status === 400 ? t("errors.invalid") : t("errors.error") });
    }
    setNote("");
    setMessage({ ok: true, text: t("added") });
    startTransition(() => router.refresh());
  }

  async function remove(id: string) {
    const r = await api(`/api/teams/unavailability/${id}`, { method: "DELETE" });
    if (!r.ok) return setMessage({ ok: false, text: t("errors.error") });
    startTransition(() => router.refresh());
  }

  return (
    <section aria-labelledby="unavailable-title" className="grid gap-3">
      <div className="grid gap-1">
        <h2 id="unavailable-title" className="text-xl font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted-foreground">{t("lead")}</p>
      </div>

      {periods.length === 0 ? (
        <p className="text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="grid gap-2">
          {periods.map((p) => {
            const period = p.startsAt === p.endsAt ? fmt(p.startsAt) : t("period", { from: fmt(p.startsAt), to: fmt(p.endsAt) });
            return (
              <li key={p.id} className="flex items-center justify-between gap-3 rounded-md border border-border bg-card px-3 py-2">
                <span className="flex min-w-0 items-center gap-2">
                  <CalendarOff className="size-5 shrink-0 text-warning" aria-hidden="true" />
                  <span className="grid min-w-0">
                    <span className="font-medium">{period}</span>
                    {p.note && <span className="truncate text-sm text-muted-foreground">{p.note}</span>}
                  </span>
                </span>
                <Button variant="ghost" size="icon" onClick={() => void remove(p.id)} aria-label={t("removeFor", { period })}><Trash2 /></Button>
              </li>
            );
          })}
        </ul>
      )}

      <Card className="p-4">
        <form onSubmit={add} noValidate className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field id="unavailable-from" type="date" min={today} label={t("from")} value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} />
            <Field id="unavailable-to" type="date" min={from || today} label={t("to")} value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <Field id="unavailable-note" label={t("note")} maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
          {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm font-medium text-success" : "text-sm font-medium text-danger"}>{message.text}</p>}
          <Button type="submit" variant="outline" className="justify-self-start" disabled={pending} aria-busy={pending}>{pending ? t("adding") : t("add")}</Button>
        </form>
      </Card>
    </section>
  );
}
