"use client";

import { Check, CheckCheck, CloudOff, Megaphone, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { storeTime } from "@/lib/teams/attendance";
import type { MyBrief } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { useMissionQueue } from "./use-mission-queue";

const when = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Tunis" });

/** One brief: who sent it and when, "Bien reçu" while unread, and a short answer to the project manager. */
function BriefCard({ b }: { b: MyBrief }) {
  const t = useTranslations("App.briefs");
  const router = useRouter();
  const [reply, setReply] = React.useState("");
  const [busy, setBusy] = React.useState<"read" | "reply" | null>(null);
  const [error, setError] = React.useState(false);
  const [, startTransition] = React.useTransition();
  const { queue, add } = useMissionQueue();
  // Done without a network: shown as done, sent by itself once the network is back.
  const waitingRead = queue.some((a) => a.kind === "brief-read" && a.briefId === b.id);
  const waitingReply = queue.find((a) => a.kind === "brief-reply" && a.briefId === b.id);
  const unread = !b.readAt && !waitingRead && !waitingReply;
  const shownReply = waitingReply?.kind === "brief-reply" ? waitingReply.text : b.reply;

  async function act(kind: "read" | "reply") {
    setBusy(kind);
    setError(false);
    const keep = () => {
      const kept = add(kind === "read" ? { kind: "brief-read", assignmentId: "", briefId: b.id } : { kind: "brief-reply", assignmentId: "", briefId: b.id, text: reply.trim() });
      setBusy(null);
      if (!kept) return setError(true);
      setReply("");
    };
    if (!navigator.onLine) return keep();
    const r = kind === "read"
      ? await api(`/api/teams/briefs/${b.id}/read`, { method: "PATCH" })
      : await api(`/api/teams/briefs/${b.id}/reply`, { method: "POST", body: { text: reply.trim() } });
    setBusy(null);
    if (r.network) return keep();
    if (!r.ok) return setError(true);
    setReply("");
    startTransition(() => router.refresh());
  }

  return (
    <article className={cn("grid gap-3 rounded-xl border p-4", unread ? "border-primary bg-card shadow-sm" : "border-border bg-card")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Megaphone className="size-4 shrink-0 text-primary" aria-hidden="true" />{b.from}
          <span className="font-normal capitalize text-muted-foreground">· {when.format(new Date(b.sentAt))} {storeTime(b.sentAt)}</span>
        </p>
        {unread ? (
          <span className="rounded-pill bg-info-soft px-2.5 py-0.5 text-xs font-semibold text-info">{t("new")}</span>
        ) : b.readAt ? (
          <span className="flex items-center gap-1 text-xs text-success"><CheckCheck className="size-4" aria-hidden="true" />{t("readAt", { time: storeTime(b.readAt) })}</span>
        ) : (
          <span className="flex items-center gap-1 text-xs text-info"><CloudOff className="size-4" aria-hidden="true" />{t("waiting")}</span>
        )}
      </div>
      <p className="whitespace-pre-line text-base">{b.text}</p>
      {shownReply && <p className="rounded-md bg-muted px-3 py-2 text-sm"><span className="font-medium">{t("yourAnswer")}:</span> “{shownReply}”{waitingReply && <span className="text-info"> ({t("waiting")})</span>}</p>}
      <div className="grid gap-2">
        {unread && (
          <Button onClick={() => void act("read")} disabled={busy !== null} aria-busy={busy === "read"}><Check />{t("gotIt")}</Button>
        )}
        <div className="flex items-end gap-2">
          <label className="grid min-w-0 flex-1 gap-1 text-sm">
            <span className="sr-only">{t("answer")}</span>
            <input value={reply} maxLength={300} onChange={(e) => setReply(e.target.value)} placeholder={shownReply ? t("answerAgain") : t("answer")}
              className="h-11 min-w-0 rounded-md border border-input bg-card px-3 text-base" />
          </label>
          <Button variant="outline" size="icon" onClick={() => void act("reply")} disabled={!reply.trim() || busy !== null} aria-label={t("send")}><Send /></Button>
        </div>
        {error && <p role="alert" className="text-sm font-medium text-danger">{t("failed")}</p>}
      </div>
    </article>
  );
}

/** The project manager's briefs on the promoter's Missions page, unread first. */
export function MyBriefs({ briefs }: { briefs: MyBrief[] }) {
  const t = useTranslations("App.briefs");
  const unread = briefs.filter((b) => !b.readAt).length;
  const [all, setAll] = React.useState(false);
  if (!briefs.length) return null;
  // Unread ones always; read ones only on demand (the two latest).
  const shown = all ? briefs : briefs.filter((b, i) => !b.readAt || i < Math.max(unread, 1));
  return (
    <section aria-labelledby="briefs-title" className="grid gap-3">
      <h2 id="briefs-title" className="flex items-center gap-2 text-xl font-semibold">
        {t("title")}
        {unread > 0 && <span className="rounded-pill bg-info-soft px-2 py-0.5 text-sm text-info">{t("unread", { count: unread })}</span>}
      </h2>
      <div className="grid gap-3">{shown.map((b) => <BriefCard key={b.id} b={b} />)}</div>
      {shown.length < briefs.length && <Button variant="ghost" className="justify-self-start" onClick={() => setAll(true)}>{t("showAll", { count: briefs.length })}</Button>}
    </section>
  );
}
