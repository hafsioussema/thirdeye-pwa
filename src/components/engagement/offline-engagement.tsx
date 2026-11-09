"use client";

import { ClipboardPen } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PublicShell } from "@/components/logistics/public-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CaptureApp } from "./capture-app";
import { CAPTURE_CHANGED, listCaptures } from "./capture-storage";
import { CaptureSyncStatus } from "./capture-sync-status";

const FROM = /^\/app\/engagement\/seances\/([a-f\d]{24})\/saisie\/?$/;

/**
 * What an Engagement client page becomes with no network: the assisted-capture screen of a session whose survey this phone
 * already holds (typing and keeping entries works, they are sent when the connection is back), or the list of those sessions.
 * The service worker redirects here from /app/engagement/... and passes the page it replaces in ?from=.
 */
export function OfflineEngagement() {
  const t = useTranslations("Engagement.offlinePage");
  const params = useSearchParams();
  const fromMatch = FROM.exec(params.get("from") ?? "");
  const wanted = params.get("s") ?? fromMatch?.[1] ?? null;
  const sessionId = wanted && /^[a-f\d]{24}$/.test(wanted) ? wanted : null;
  const [sessions, setSessions] = React.useState<{ sessionId: string; name: string; pending: number; rejected: number }[] | null>(null);
  const [storageFailed, setStorageFailed] = React.useState(false);

  React.useEffect(() => {
    let live = true;
    const refresh = () => listCaptures().then((s) => { if (live) setSessions(s); }).catch(() => { if (live) setStorageFailed(true); });
    void refresh();
    window.addEventListener(CAPTURE_CHANGED, refresh);
    return () => { live = false; window.removeEventListener(CAPTURE_CHANGED, refresh); };
  }, []);

  return (
    <PublicShell>
      <CaptureSyncStatus />
      <div className="grid gap-2">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("lead")}</p>
      </div>
      {sessionId ? (
        <>
          <CaptureApp sessionId={sessionId} accountId={null} />
          <Button asChild variant="outline" className="justify-self-start"><a href="/offline/engagement">{t("back")}</a></Button>
        </>
      ) : storageFailed ? <p role="alert" className="text-danger">{t("storageError")}</p> : sessions === null ? (
        <p role="status" className="text-muted-foreground">{t("loading")}</p>
      ) : sessions.length === 0 ? (
        <Card className="grid gap-2"><h2 className="font-semibold">{t("empty.title")}</h2><p className="text-muted-foreground">{t("empty.text")}</p></Card>
      ) : (
        <ul className="grid gap-3">
          {sessions.map((s) => (
            <li key={s.sessionId}>
              <Card className="grid gap-2">
                <h2 className="font-semibold [overflow-wrap:anywhere]">{s.name}</h2>
                <p className="tabular text-sm text-muted-foreground">{t("pending", { n: s.pending })}{s.rejected > 0 && ` · ${t("rejected", { n: s.rejected })}`}</p>
                <Button asChild variant="outline" className="justify-self-start"><a href={`/offline/engagement?s=${s.sessionId}`}><ClipboardPen />{t("open")}</a></Button>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <Button asChild variant="outline" className="justify-self-start"><a href="/offline">{t("hub")}</a></Button>
    </PublicShell>
  );
}
