"use client";

import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { eanBars } from "@/lib/logistics/ean";
import type { Supply } from "@/lib/logistics/supply-schemas";
import { NumberStepper } from "../inputs";
import { LLink } from "../nav";
import { PrintButton } from "../print-button";

/** An EAN-13 drawn as bars (with its white margins): black on white, sharp at any print size. */
export function Barcode({ ean, className }: { ean: string; className?: string }) {
  const bars = eanBars(ean);
  if (!bars) return null;
  const runs: [number, number][] = [];
  for (let i = 0; i < bars.length; i++) if (bars[i] === "1") { if (bars[i - 1] === "1") runs[runs.length - 1][1]++; else runs.push([i, 1]); }
  return (
    <svg viewBox="0 0 115 50" preserveAspectRatio="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect width="115" height="50" fill="#fff" />
      {runs.map(([x, w]) => <rect key={x} x={x + 10} width={w} height="50" fill="#000" />)}
    </svg>
  );
}

/**
 * Lot 5: barcode labels of the consumables, to stick on cartons and products. On site, scanning one counts its product.
 * Drawn in the page, so it prints offline too. `copies` labels per product (a carton each).
 */
export function SupplyLabelsView({ supplies, single }: { supplies: Supply[]; single: boolean }) {
  const t = useTranslations("App.logistics.supplyLabels");
  const [copies, setCopies] = React.useState(single ? 12 : 1);
  const withCode = supplies.filter((s) => s.ean && eanBars(s.ean));
  return (
    <div className="grid max-w-5xl gap-6 print:max-w-none print:gap-0">
      <div className="grid gap-4 print:hidden">
        <Button variant="ghost" asChild className="-ms-3 justify-self-start"><LLink href="/app/logistique/consommables"><ArrowLeft className="rtl:rotate-180" aria-hidden="true" />{t("back")}</LLink></Button>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-1">
            <h1 className="text-[clamp(1.75rem,3vw,2.25rem)] font-bold leading-tight">{t("title")}</h1>
            <p className="max-w-[60ch] text-muted-foreground">{t("lead")}</p>
          </div>
          {withCode.length > 0 && <PrintButton label={t("print")} />}
        </div>
        {withCode.length > 0 && <div className="w-56"><NumberStepper id="label-copies" label={t("copies")} min={1} max={60} value={copies} onChange={setCopies} /></div>}
      </div>
      {withCode.length === 0 ? <p className="text-muted-foreground">{t("none")}</p> : (
        // Always black on white, in both themes: what scanners read best and what gets printed.
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-0">
          {withCode.flatMap((s) => Array.from({ length: copies }, (_, i) => (
            <li key={`${s.id}-${i}`} className="grid break-inside-avoid justify-items-center gap-1 rounded-md border border-dashed border-input bg-white p-3 text-center text-black print:rounded-none">
              <p className="line-clamp-2 text-sm font-semibold">{s.name}</p>
              <Barcode ean={s.ean!} className="h-16 w-full max-w-48" />
              <p className="font-mono text-sm tracking-[0.2em]">{s.ean}</p>
            </li>
          )))}
        </ul>
      )}
    </div>
  );
}
