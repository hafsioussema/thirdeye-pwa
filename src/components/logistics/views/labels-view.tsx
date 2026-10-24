"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { Asset } from "@/lib/logistics/schemas";
import { LLink } from "../nav";
import { PrintButton } from "../print-button";

/**
 * A printable A4 sheet of QR labels: each QR is the URL of the piece's passport, so the phone's own camera opens it.
 * The QR codes are drawn in the browser, so the sheet prints offline too. `origin` is the address the labels point to.
 */
export function LabelsView({ assets, origin }: { assets: Asset[]; origin: string }) {
  const t = useTranslations("App.logistics");
  const [svgs, setSvgs] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    let live = true;
    // The SVG comes from the qrcode library and encodes our own URL with a validated code: safe to inline.
    Promise.all(assets.map(async (a) => [a.code, await QRCode.toString(`${origin}/app/logistique/m/${a.code}`, { type: "svg", margin: 1, errorCorrectionLevel: "M" })] as const))
      .then((pairs) => { if (live) setSvgs(Object.fromEntries(pairs)); });
    return () => { live = false; };
  }, [assets, origin]);

  return (
    <div className="grid max-w-5xl gap-6 print:max-w-none print:gap-0">
      <div className="grid gap-4 print:hidden">
        <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("labels.back")}</LLink></Button>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-1">
            <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{t("labels.title")}</h1>
            <p className="max-w-[60ch] text-muted-foreground">{t("labels.lead")}</p>
          </div>
          {assets.length > 0 && <PrintButton label={t("labels.print")} />}
        </div>
        <p className="text-sm text-muted-foreground">{t("labels.target", { origin })}</p>
      </div>

      {assets.length === 0 ? (
        <p className="text-muted-foreground">{t("labels.none")}</p>
      ) : (
        // Labels are always black on white, in both themes: that is what scanners read best and what gets printed.
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-0">
          {assets.map((a) => (
            <li key={a.id} className="grid break-inside-avoid justify-items-center gap-1 rounded-md border border-dashed border-input bg-white p-3 text-center text-black print:rounded-none">
              {svgs[a.code]
                ? <div className="size-32 [&_svg]:size-full" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svgs[a.code] }} />
                : <div className="size-32 animate-pulse rounded-sm bg-black/10 motion-reduce:animate-none" aria-hidden="true" />}
              <p className="font-mono text-lg font-bold tracking-[0.2em]">{a.code}</p>
              <p className="line-clamp-2 text-xs">{a.name}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
