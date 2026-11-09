"use client";

import { CloudOff, RefreshCw, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useMissionQueue, useOnline } from "./use-mission-queue";

/**
 * The promoter's link with the network on the Missions page: offline, says that check-ins are kept on the phone;
 * back online, sends what waits by itself (then reloads the page), and says what was sent or refused.
 */
export function OfflineSync() {
  const t = useTranslations("App.missions.offline");
  const router = useRouter();
  const online = useOnline();
  const { queue, flush } = useMissionQueue();
  const [sending, setSending] = React.useState(false);
  const [message, setMessage] = React.useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [, startTransition] = React.useTransition();

  const send = React.useCallback(async () => {
    setSending(true);
    const r = await flush();
    setSending(false);
    if (r.sent.length) setMessage({ tone: "ok", text: t("sent", { count: r.sent.length }) });
    if (r.refused.length) setMessage({ tone: "error", text: t("refused", { count: r.refused.length }) });
    if (r.sent.length || r.refused.length) startTransition(() => router.refresh());
  }, [flush, router, t]);

  // Back online with something waiting: send it at once.
  React.useEffect(() => {
    if (!online || !queue.length || sending) return;
    const id = window.setTimeout(() => void send(), 0);
    return () => window.clearTimeout(id);
  }, [online, queue.length, send, sending]);

  if (online && !queue.length && !message) return null;
  return (
    <div role="status" aria-live="polite" className={!online ? "grid gap-2 rounded-xl border border-info bg-info-soft p-4 text-info" : message?.tone === "error" ? "grid gap-2 rounded-xl border border-danger bg-danger-soft p-4 text-danger" : "grid gap-2 rounded-xl border border-border bg-card p-4"}>
      {!online ? (
        <>
          <p className="flex items-center gap-2 font-semibold"><CloudOff className="size-5 shrink-0" aria-hidden="true" />{t("title")}</p>
          <p className="text-sm">{queue.length ? t("waiting", { count: queue.length }) : t("lead")}</p>
        </>
      ) : queue.length ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">{t("waiting", { count: queue.length })}</p>
          <Button size="sm" variant="outline" onClick={() => void send()} disabled={sending} aria-busy={sending}><RefreshCw />{sending ? t("sending") : t("sendNow")}</Button>
        </div>
      ) : (
        message && <p className="flex items-center gap-2 text-sm font-medium">{message.tone === "error" && <TriangleAlert className="size-4" aria-hidden="true" />}{message.text}</p>
      )}
    </div>
  );
}
