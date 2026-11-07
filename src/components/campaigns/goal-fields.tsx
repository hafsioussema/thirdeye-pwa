"use client";

import { Check, Plus, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { PresetView } from "@/lib/campaigns/schemas";
import { CAMPAIGN_OBJECTIVES, CAMPAIGN_TYPES, type CampaignObjective, type CampaignType } from "@/lib/campaigns/types";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/utils";

// The objective and the mission of a campaign: the standard ones, or the brand's own, saved in its list
// (/api/campaigns/presets) for its next campaigns. A mission of its own keeps the closest standard type, which stands
// and bookings use. The "+" button under each list opens a small inline form; a chosen entry of the brand's list can be removed.

const select = "min-h-12 w-full rounded-sm border border-input bg-card px-3 text-base";

/** The objective: a standard one, or the brand's own wording. */
export type ObjectiveChoice = { standard: CampaignObjective } | { own: string } | null;
/** The mission: always a standard type, with the brand's own name when it has one. */
export type MissionChoice = { type: CampaignType; label: string | null };

type AddResult = { ok: true; preset: PresetView } | { ok: false; message: string };

/** Adds to the brand's list (the same wording comes back as is). */
function useAddPreset() {
  const t = useTranslations("Campaigns.form");
  return async (body: { kind: "objective" | "mission"; label: string; baseType?: CampaignType }): Promise<AddResult> => {
    const r = await api<PresetView>("/api/campaigns/presets", { method: "POST", body });
    if (r.ok) return { ok: true, preset: r.data };
    const code = (r.data as { code?: string } | null)?.code;
    return { ok: false, message: r.network ? t("ownNetwork") : code === "PRESET_LIMIT" ? t("ownLimit") : t("ownFailed") };
  };
}

/** "Retirer de ma liste" for the chosen entry of the brand's own list; the campaign keeps its copy. */
function RemoveOwn({ preset, onRemoved }: { preset: PresetView; onRemoved: (id: string) => void }) {
  const t = useTranslations("Campaigns.form");
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  async function remove() {
    setBusy(true);
    const r = await api(`/api/campaigns/presets/${preset.id}`, { method: "DELETE" });
    setBusy(false);
    if (r.ok || r.status === 404) onRemoved(preset.id);
    else setFailed(true);
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="ghost" size="sm" onClick={remove} disabled={busy} aria-busy={busy} className="justify-self-start">
        <Trash2 />{t("ownRemove", { label: preset.label })}
      </Button>
      {failed && <p role="alert" className="text-sm font-medium text-danger">{t("ownFailed")}</p>}
    </div>
  );
}

/** The inline "add your own" box: a name, and for a mission its closest standard type. */
function AddOwn({ kind, onAdded, onCancel }: { kind: "objective" | "mission"; onAdded: (p: PresetView) => void; onCancel: () => void }) {
  const t = useTranslations("Campaigns");
  const add = useAddPreset();
  const id = `own-${kind}`;
  const [label, setLabel] = React.useState("");
  const [baseType, setBaseType] = React.useState<CampaignType | "">("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => inputRef.current?.focus(), []);

  async function submit() {
    const clean = label.trim().replace(/\s+/g, " ");
    if (clean.length < 2) return setError(t("form.ownTooShort"));
    if (kind === "mission" && !baseType) return setError(t("form.missionBaseMissing"));
    setBusy(true);
    setError(null);
    const r = await add({ kind, label: clean, ...(kind === "mission" && baseType && { baseType }) });
    setBusy(false);
    if (r.ok) onAdded(r.preset);
    else setError(r.message);
  }

  // A nested form isn't allowed: Enter in the name adds, instead of submitting the campaign.
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") { e.preventDefault(); void submit(); }
    if (e.key === "Escape") { e.preventDefault(); onCancel(); }
  };

  return (
    <div className="grid gap-3 rounded-md border border-dashed border-input bg-muted/40 p-3">
      <div className="grid gap-1.5">
        <Label htmlFor={id}>{kind === "mission" ? t("form.missionName") : t("form.objectiveOwn")}</Label>
        <input ref={inputRef} id={id} value={label} maxLength={60} autoComplete="off" onChange={(e) => setLabel(e.target.value)} onKeyDown={onKey}
          placeholder={kind === "mission" ? t("form.missionNamePlaceholder") : t("form.objectiveOwnPlaceholder")}
          aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined}
          className="min-h-12 w-full rounded-sm border border-input bg-card px-3 text-base" />
      </div>
      {kind === "mission" && (
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-base`}>{t("form.missionBase")}</Label>
          <select id={`${id}-base`} value={baseType} onChange={(e) => setBaseType(e.target.value as CampaignType)} onKeyDown={onKey} aria-describedby={`${id}-base-hint`} className={select}>
            <option value="" disabled>{t("form.missionBaseChoose")}</option>
            {CAMPAIGN_TYPES.map((ty) => <option key={ty} value={ty}>{t(`types.${ty}`)}</option>)}
          </select>
          <p id={`${id}-base-hint`} className="text-sm text-muted-foreground">{t("form.missionBaseHint")}</p>
        </div>
      )}
      {error && <p id={`${id}-error`} role="alert" className="text-sm font-medium text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={submit} disabled={busy} aria-busy={busy}><Check />{t("form.ownAdd")}</Button>
        <Button type="button" variant="ghost" onClick={onCancel}><X />{t("form.ownCancel")}</Button>
      </div>
      <p className="text-sm text-muted-foreground">{t("form.ownSavedHint")}</p>
    </div>
  );
}

/** The campaign's objective: a standard one, one of the brand's own, or a new one added here. */
export function ObjectiveField({ value, onChange, own, setOwn, error }: {
  value: ObjectiveChoice; onChange: (v: ObjectiveChoice) => void; own: PresetView[]; setOwn: React.Dispatch<React.SetStateAction<PresetView[]>>; error?: string;
}) {
  const t = useTranslations("Campaigns");
  const [adding, setAdding] = React.useState(false);
  const current = value && "own" in value ? value.own : null;
  // The campaign's own wording stays offered even once removed from the list (it is the campaign's copy).
  const ownLabels = [...own.map((p) => p.label), ...(current && !own.some((p) => p.label === current) ? [current] : [])];
  const selected = value === null ? "" : "standard" in value ? `std:${value.standard}` : `own:${value.own}`;
  const chosenPreset = current ? own.find((p) => p.label === current) : undefined;

  function pick(v: string) {
    setAdding(false);
    onChange(v.startsWith("std:") ? { standard: v.slice(4) as CampaignObjective } : { own: v.slice(4) });
  }

  return (
    <div className="grid gap-1.5">
      <Label htmlFor="c-objective">{t("form.objective")}</Label>
      <select id="c-objective" value={selected} onChange={(e) => pick(e.target.value)} aria-invalid={error ? true : undefined}
        aria-describedby={error ? "c-objective-error" : "c-objective-hint"} className={cn(select, error && "border-danger")}>
        <option value="" disabled>{t("form.objectiveChoose")}</option>
        <optgroup label={t("form.standardGroup")}>
          {CAMPAIGN_OBJECTIVES.map((o) => <option key={o} value={`std:${o}`}>{t(`objectives.${o}`)}</option>)}
        </optgroup>
        {ownLabels.length > 0 && (
          <optgroup label={t("form.objectiveOwnGroup")}>
            {ownLabels.map((l) => <option key={l} value={`own:${l}`}>{l}</option>)}
          </optgroup>
        )}
      </select>
      {error ? <p id="c-objective-error" className="text-sm font-medium text-danger">{error}</p> : <p id="c-objective-hint" className="text-sm text-muted-foreground">{t("form.objectiveHint")}</p>}
      {adding ? (
        <AddOwn kind="objective" onCancel={() => setAdding(false)}
          onAdded={(p) => { setOwn((all) => (all.some((x) => x.id === p.id) ? all : [...all, p])); setAdding(false); onChange({ own: p.label }); }} />
      ) : (
        <div className="flex flex-wrap items-center gap-x-4">
          <Button type="button" variant="link" size="sm" className="px-0" onClick={() => setAdding(true)}><Plus />{t("form.objectiveNew")}</Button>
          {chosenPreset && <RemoveOwn preset={chosenPreset} onRemoved={(id) => setOwn((all) => all.filter((x) => x.id !== id))} />}
        </div>
      )}
    </div>
  );
}

/** The campaign's mission: a standard type, one of the brand's own missions (with its closest type), or a new one. */
export function MissionField({ value, onChange, own, setOwn, locked }: {
  value: MissionChoice; onChange: (v: MissionChoice) => void; own: PresetView[]; setOwn: React.Dispatch<React.SetStateAction<PresetView[]>>; locked: boolean;
}) {
  const t = useTranslations("Campaigns");
  const [adding, setAdding] = React.useState(false);
  const missions = [...own, ...(value.label && !own.some((p) => p.label === value.label) ? [{ id: "", kind: "mission" as const, label: value.label, baseType: value.type }] : [])];
  const selected = value.label ? `own:${value.label}` : `std:${value.type}`;
  const chosenPreset = value.label ? own.find((p) => p.label === value.label) : undefined;

  function pick(v: string) {
    setAdding(false);
    if (v.startsWith("std:")) return onChange({ type: v.slice(4) as CampaignType, label: null });
    const m = missions.find((p) => p.label === v.slice(4));
    if (m?.baseType) onChange({ type: m.baseType, label: m.label });
  }

  return (
    <div className="grid gap-1.5">
      <Label htmlFor="c-type">{t("form.type")}</Label>
      <select id="c-type" value={selected} disabled={locked} onChange={(e) => pick(e.target.value)} aria-describedby="c-type-hint"
        className={cn(select, locked && "cursor-not-allowed opacity-60")}>
        <optgroup label={t("form.missionStandardGroup")}>
          {CAMPAIGN_TYPES.map((ty) => <option key={ty} value={`std:${ty}`}>{t(`types.${ty}`)}</option>)}
        </optgroup>
        {missions.length > 0 && (
          <optgroup label={t("form.missionOwnGroup")}>
            {missions.map((m) => <option key={m.label} value={`own:${m.label}`}>{m.label}</option>)}
          </optgroup>
        )}
      </select>
      <p id="c-type-hint" className="text-sm text-muted-foreground">
        {value.label ? t("form.missionOwnHint", { type: t(`types.${value.type}`) }) : t("form.typeHint")}
      </p>
      {adding ? (
        <AddOwn kind="mission" onCancel={() => setAdding(false)}
          onAdded={(p) => {
            setOwn((all) => [...all.filter((x) => x.id !== p.id), p]);
            setAdding(false);
            if (p.baseType) onChange({ type: p.baseType, label: p.label });
          }} />
      ) : !locked && (
        <div className="flex flex-wrap items-center gap-x-4">
          <Button type="button" variant="link" size="sm" className="px-0" onClick={() => setAdding(true)}><Plus />{t("form.missionNew")}</Button>
          {chosenPreset && <RemoveOwn preset={chosenPreset} onRemoved={(id) => setOwn((all) => all.filter((x) => x.id !== id))} />}
        </div>
      )}
    </div>
  );
}
