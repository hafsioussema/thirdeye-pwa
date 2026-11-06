"use client";

import { ArrowLeft, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import type { Place } from "@/lib/logistics/schemas";
import { LLink } from "../nav";
import { PrintButton } from "../print-button";
import { useOnlineOnly } from "../use-offline";

/**
 * Lot 5: the count QR of a site, to print and stick on the stand. The phone's camera opens the count page, no account.
 * Drawn in the browser, so it prints offline too. "New link" stops the QR printed before (lost, photographed...).
 */
export function CountSheetView({ place, origin }: { place: Place; origin: string }) {
  const t = useTranslations("App.logistics.countSheet");
  const router = useRouter();
  const toast = useToast();
  const ifOnline = useOnlineOnly();
  const [svg, setSvg] = React.useState<string | null>(null);
  const [renewing, setRenewing] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const url = place.countPath ? `${origin}${place.countPath}` : null;

  React.useEffect(() => {
    let live = true;
    // Our own URL with a signed token: safe to inline.
    if (url) void QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((s) => { if (live) setSvg(s); });
    return () => { live = false; };
  }, [url]);

  async function renew() {
    setBusy(true);
    const r = await api(`/api/logistics/places/${place.id}`, { method: "PATCH", body: { newCountLink: true } });
    setBusy(false);
    setRenewing(false);
    if (!r.ok) return toast({ tone: "error", text: t("error") });
    toast({ text: t("renewed") });
    router.refresh();
  }

  return (
    <div className="grid max-w-3xl gap-6 print:max-w-none">
      <div className="grid gap-4 print:hidden">
        <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href={`/app/logistique/lieux/${place.id}`}><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{place.name}</LLink></Button>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-1">
            <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{t("title")}</h1>
            <p className="max-w-[60ch] text-muted-foreground">{t("lead")}</p>
          </div>
          {url && <PrintButton label={t("print")} />}
        </div>
        <p className="text-sm text-muted-foreground">{t("target", { origin })}</p>
      </div>

      {!url ? <p className="text-muted-foreground">{t("none")}</p> : (
        // Black on white in both themes: what cameras read best and what gets printed.
        <div className="grid justify-items-center gap-3 rounded-lg border border-dashed border-input bg-white p-8 text-center text-black print:border-0">
          <p className="text-2xl font-bold">{t("sheetTitle")}</p>
          <p className="text-lg">{place.name}</p>
          {svg
            ? <div className="size-64 [&_svg]:size-full" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
            : <div className="size-64 animate-pulse rounded-sm bg-black/10 motion-reduce:animate-none" aria-hidden="true" />}
          <p className="max-w-[40ch]">{t("sheetText")}</p>
        </div>
      )}

      {url && (
        <div className="grid gap-2 print:hidden">
          {renewing ? (
            <div className="grid gap-2 rounded-lg border border-warning/50 bg-warning-soft p-3">
              <p className="text-sm font-medium">{t("newLinkWarning")}</p>
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy} onClick={() => ifOnline(() => void renew())}>{t("newLinkConfirm")}</Button>
                <Button variant="ghost" onClick={() => setRenewing(false)}>{t("cancel")}</Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" className="justify-self-start" onClick={() => setRenewing(true)}><RefreshCw aria-hidden="true" />{t("newLink")}</Button>
          )}
        </div>
      )}
    </div>
  );
}
