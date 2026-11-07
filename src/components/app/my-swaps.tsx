"use client";

import { ArrowRightLeft, Check, Undo2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/client/api";
import type { Swap } from "@/lib/teams/schemas";

const dayShort = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const fmt = (day: string) => dayShort.format(new Date(`${day}T00:00:00Z`));
const TONE = { asked: "info", accepted: "warning", declined: "neutral", refused: "danger", cancelled: "neutral", approved: "success", expired: "neutral" } as const;
const ERRORS = ["NOT_FREE", "ALREADY_ASKED", "ALREADY_CHECKED_IN", "ALREADY_ANSWERED", "ALREADY_DECIDED", "EXPIRED", "DAY_OVER", "BUSY"];

export type SwapDay = { assignmentId: string; day: string };

/**
 * "Swap a day" on the promoter's Missions page: requests asked to them (take the day or decline), their own requests
 * with where they stand (take back while open), and a form to ask a free colleague of their team for one day.
 */
export function MySwaps({ received, sent, days }: { received: Swap[]; sent: Swap[]; days: SwapDay[] }) {
  const t = useTranslations("App.missions.swaps");
  const router = useRouter();
  const [picked, setPicked] = React.useState(days[0] ? `${days[0].assignmentId}|${days[0].day}` : "");
  const [colleagues, setColleagues] = React.useState<{ key: string; list: { id: string; name: string }[] } | null>(null);
  const [toId, setToId] = React.useState("");
  const [note, setNote] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [message, setMessage] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [, startTransition] = React.useTransition();
  const [assignmentId, day] = picked.split("|");

  React.useEffect(() => {
    if (!picked) return;
    let stale = false;
    void api<{ id: string; name: string }[]>(`/api/teams/swaps/colleagues?assignmentId=${assignmentId}&day=${day}`).then((r) => {
      if (!stale) setColleagues({ key: picked, list: r.ok ? r.data : [] });
    });
    return () => { stale = true; };
  }, [picked, assignmentId, day]);
  const list = colleagues?.key === picked ? colleagues.list : null;

  const fail = (r: { data: unknown }) => {
    const code = (r.data as { code?: string } | null)?.code;
    setMessage({ ok: false, text: code && ERRORS.includes(code) ? t(`errors.${code}`) : t("errors.error") });
  };
  const refresh = () => startTransition(() => router.refresh());

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!toId) return setMessage({ ok: false, text: t("pick") });
    setPending(true);
    setMessage(null);
    const r = await api("/api/teams/swaps", { method: "POST", body: { assignmentId, day, toId, ...(note.trim() && { note: note.trim() }) } });
    setPending(false);
    if (!r.ok) return fail(r);
    setNote("");
    setToId("");
    setMessage({ ok: true, text: t("sentOk") });
    refresh();
  }

  async function act(path: string, method: string, body?: unknown) {
    setMessage(null);
    const r = await api(path, { method, body });
    if (!r.ok) return fail(r);
    refresh();
  }

  const where = (s: Swap) => t("where", { where: [s.storeName, s.place].filter(Boolean).join(", ") || "-", from: s.shift.from, to: s.shift.to });

  return (
    <section id="swaps" aria-labelledby="swaps-title" className="grid scroll-mt-20 gap-3">
      <div className="grid gap-1">
        <h2 id="swaps-title" className="text-xl font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted-foreground">{t("lead")}</p>
      </div>

      {/* Outside the form: answers and take-backs report here too, even with no day of one's own to hand over. */}
      {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm font-medium text-success" : "text-sm font-medium text-danger"}>{message.text}</p>}

      {received.length > 0 && (
        <div className="grid gap-2">
          <h3 className="font-semibold">{t("received")}</h3>
          <ul className="grid gap-2">
            {received.map((s) => (
              <li key={s.id}>
                <Card className="grid gap-2 p-4">
                  <p className="font-medium">{t("askedBy", { name: s.from.name, day: fmt(s.day) })}</p>
                  <p className="text-sm text-muted-foreground">{where(s)}</p>
                  {s.note && <p className="text-sm text-muted-foreground">&quot;{s.note}&quot;</p>}
                  {s.status === "asked" ? (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => void act(`/api/teams/swaps/${s.id}/answer`, "PATCH", { accept: true })} aria-label={t("acceptFor", { name: s.from.name, day: fmt(s.day) })}><Check />{t("accept")}</Button>
                      <Button size="sm" variant="outline" onClick={() => void act(`/api/teams/swaps/${s.id}/answer`, "PATCH", { accept: false })} aria-label={t("declineFor", { name: s.from.name, day: fmt(s.day) })}><X />{t("decline")}</Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={TONE[s.status]} icon={<ArrowRightLeft />}>{t(`receivedStatus.${s.status}`)}</Badge>
                      {/* Agreed, but something came up: they can still withdraw until the manager decides. */}
                      {s.status === "accepted" && (
                        <Button size="sm" variant="ghost" onClick={() => void act(`/api/teams/swaps/${s.id}/answer`, "PATCH", { accept: false })} aria-label={t("withdrawFor", { name: s.from.name, day: fmt(s.day) })}><Undo2 />{t("withdraw")}</Button>
                      )}
                    </div>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </div>
      )}

      {sent.length > 0 && (
        <div className="grid gap-2">
          <h3 className="font-semibold">{t("sent")}</h3>
          <ul className="grid gap-2">
            {sent.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2">
                <span className="grid gap-1">
                  <span className="font-medium">{t("askedTo", { day: fmt(s.day), name: s.to.name })}</span>
                  <Badge tone={TONE[s.status]} icon={<ArrowRightLeft />} className="justify-self-start">{t(`status.${s.status}`)}</Badge>
                </span>
                {(s.status === "asked" || s.status === "accepted") && (
                  <Button size="sm" variant="ghost" onClick={() => void act(`/api/teams/swaps/${s.id}`, "DELETE")} aria-label={t("cancelFor", { day: fmt(s.day) })}><Undo2 />{t("cancel")}</Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <Card className="p-4">
        {days.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noDays")}</p>
        ) : (
          <form onSubmit={send} noValidate className="grid gap-3">
            <h3 className="font-semibold">{t("form")}</h3>
            <div className="grid gap-1.5">
              <label htmlFor="swap-day" className="text-sm font-medium">{t("day")}</label>
              <select id="swap-day" value={picked} onChange={(e) => { setPicked(e.target.value); setToId(""); }} className="h-11 rounded-md border border-input bg-card px-3 text-base">
                {days.map((d) => <option key={`${d.assignmentId}|${d.day}`} value={`${d.assignmentId}|${d.day}`}>{fmt(d.day)}</option>)}
              </select>
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="swap-colleague" className="text-sm font-medium">{t("colleague")}</label>
              {list === null ? (
                <p className="text-sm text-muted-foreground" role="status">{t("loading")}</p>
              ) : list.length === 0 ? (
                <p className="text-sm text-muted-foreground" role="status">{t("nobody")}</p>
              ) : (
                <select id="swap-colleague" value={toId} onChange={(e) => setToId(e.target.value)} className="h-11 rounded-md border border-input bg-card px-3 text-base">
                  <option value="">{t("pick")}</option>
                  {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="swap-note" className="text-sm font-medium">{t("note")}</label>
              <input id="swap-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} className="h-11 rounded-md border border-input bg-card px-3 text-base" />
            </div>
            <Button type="submit" className="justify-self-start" disabled={pending || !list?.length} aria-busy={pending}><ArrowRightLeft />{pending ? t("sending") : t("send")}</Button>
          </form>
        )}
      </Card>
    </section>
  );
}
