"use client";

import { Wifi, WifiOff, RefreshCw, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useOnline } from "@/lib/client/use-online";

export function OfflineBanner() {
  const t = useTranslations("App.offline");
  const online = useOnline();
  const [reconnected, setReconnected] = React.useState(false);
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const up = () => {
      setReconnected(true);
      clearTimeout(timer);
      timer = setTimeout(() => setReconnected(false), 4000);
    };
    const down = () => { clearTimeout(timer); setReconnected(false); };
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { clearTimeout(timer); window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, []);

  if (online && !reconnected) return null;
  return (
    <aside aria-label={t("label")} className={`border-b px-4 py-3 text-sm ${online ? "border-success bg-success-soft text-success" : "border-warning bg-warning-soft text-warning"}`}>
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3">
        <div role="status" className="flex min-w-0 flex-1 basis-56 items-start gap-2">
          {online ? <Wifi className="mt-0.5 size-5 shrink-0" aria-hidden="true" /> : <WifiOff className="mt-0.5 size-5 shrink-0" aria-hidden="true" />}
          <p className="[overflow-wrap:anywhere]"><strong>{online ? t("back") : t("title")}</strong> {online ? t("backHint") : t("hint")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!online ? <>
            <Button asChild variant="outline" size="sm"><a href="/offline">{t("open")}</a></Button>
            <Button variant="outline" size="sm" onClick={() => window.location.reload()}><RefreshCw aria-hidden="true" />{t("retry")}</Button>
          </> : <Button variant="ghost" size="icon" aria-label={t("dismiss")} onClick={() => setReconnected(false)}><X /></Button>}
        </div>
      </div>
    </aside>
  );
}
