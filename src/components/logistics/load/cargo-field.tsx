"use client";

import { LoaderCircle, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import { vehicleLookupBody, type Tour } from "@/lib/logistics/delivery-schemas";
import { VEHICLES, vehicleById, volumeM3 } from "@/lib/logistics/vehicles";
import { NumberStepper } from "../inputs";

export type CargoValue = NonNullable<Tour["cargo"]>;
const OTHER = "other";
const selectClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";

/**
 * The van of a run (lot 3): a model of the catalogue, or "another model", typed in with its load space (length, width
 * between the wheel arches, height, in cm). With AI set up, the size of a typed model can be proposed, to check.
 */
export function CargoField({ id, value, onChange, ai }: { id: string; value: CargoValue | null; onChange: (c: CargoValue | null) => void; ai: boolean }) {
  const t = useTranslations("App.logistics.load.cargo");
  const known = value?.model ? vehicleById(value.model) : null;
  const [other, setOther] = React.useState(Boolean(value && !known));
  const [asking, setAsking] = React.useState(false);
  const [proposal, setProposal] = React.useState<string | null>(null);
  const [aiError, setAiError] = React.useState<string | null>(null);
  const custom = value ?? { model: "", l: 250, w: 130, h: 140 };

  function pick(v: string) {
    setProposal(null);
    setAiError(null);
    if (v === OTHER) { setOther(true); return onChange({ ...custom, model: known ? "" : custom.model }); }
    setOther(false);
    const found = vehicleById(v);
    onChange(found ? { model: found.id, ...found.cargo } : null);
  }

  async function propose() {
    const model = (custom.model ?? "").trim();
    if (!vehicleLookupBody.safeParse({ model }).success) return setAiError(t("aiNeedsModel"));
    setAsking(true);
    setAiError(null);
    const r = await api<{ l: number; w: number; h: number; note: string; model: string }>("/api/logistics/vehicles/lookup", { method: "POST", body: { model } });
    setAsking(false);
    if (!r.ok) return setAiError(r.status === 422 ? t("aiImplausible") : t("aiError"));
    onChange({ ...custom, l: r.data.l, w: r.data.w, h: r.data.h });
    setProposal(t("aiProposal", { note: r.data.note.trim().replace(/[.\s]+$/, "") })); // the sentence adds its own full stop
  }

  return (
    <fieldset className="grid min-w-0 gap-3">
      <legend className="sr-only">{t("legend")}</legend>
      <label className="grid gap-1.5 text-sm font-medium">
        {t("label")}
        <select id={id} value={other ? OTHER : (known?.id ?? "")} onChange={(e) => pick(e.target.value)} aria-describedby={`${id}-hint`} className={selectClass}>
          <option value="">{t("none")}</option>
          {VEHICLES.map((v) => <option key={v.id} value={v.id}>{t("option", { name: v.name, m3: volumeM3(v.cargo).toLocaleString("fr-FR") })}</option>)}
          <option value={OTHER}>{t("other")}</option>
        </select>
        <span id={`${id}-hint`} className="font-normal text-muted-foreground">{t("hint")}</span>
      </label>
      {other && (
        <div className="grid gap-3 rounded-md border border-border p-3">
          <label className="grid gap-1.5 text-sm font-medium">
            {t("model")}
            <input value={custom.model ?? ""} onChange={(e) => onChange({ ...custom, model: e.target.value.slice(0, 80) })} maxLength={80} placeholder={t("modelPlaceholder")} className={selectClass} />
          </label>
          {ai && (
            <div className="grid gap-1.5">
              <Button type="button" variant="outline" className="justify-self-start" disabled={asking} onClick={() => void propose()}>
                {asking ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Sparkles aria-hidden="true" />}{t("ai")}
              </Button>
              <p className="text-sm" role="status">
                {aiError ? <span className="font-medium text-danger">{aiError}</span> : proposal && <span className="text-muted-foreground">{proposal}</span>}
              </p>
            </div>
          )}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3">
            <NumberStepper id={`${id}-l`} label={t("length")} value={custom.l} min={50} max={1400} onChange={(l) => onChange({ ...custom, l })} />
            <NumberStepper id={`${id}-w`} label={t("width")} value={custom.w} min={50} max={300} onChange={(w) => onChange({ ...custom, w })} />
            <NumberStepper id={`${id}-h`} label={t("height")} value={custom.h} min={50} max={400} onChange={(h) => onChange({ ...custom, h })} />
          </div>
          <p className="text-sm text-muted-foreground">{t("check", { m3: volumeM3(custom).toLocaleString("fr-FR") })}</p>
        </div>
      )}
    </fieldset>
  );
}
