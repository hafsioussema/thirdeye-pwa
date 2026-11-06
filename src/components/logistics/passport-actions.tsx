"use client";

import { ArrowRightLeft, ClipboardCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api, retryLater } from "@/lib/client/api";
import { ASSET_CONDITIONS, ASSET_STATUSES, conditionBody, moveAssetsBody, PLACE_FOR_STATUS, type AssetCondition, type AssetStatus, type PlaceKind } from "@/lib/logistics/schemas";
import { cn } from "@/lib/utils";
import { useMove } from "./use-move";
import { queueAction } from "./use-offline";
import { FieldError, useChecks } from "./validation";
import { useGpsPreference } from "./use-stored";

export type PlaceOption = { id: string; name: string; kind: PlaceKind };
const selectClass = "h-11 w-full rounded-md border border-input bg-card px-3 text-base";

/** The phone's position, if the person agrees and it comes within 8 s; the move is saved either way. */
export function currentGps(): Promise<{ lat: number; lng: number; accuracy: number } | undefined> {
  if (!("geolocation" in navigator)) return Promise.resolve(undefined);
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      () => resolve(undefined),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    ),
  );
}

/** Which places fit a destination status: a depot for "depot", a site for "site", any (optional) for "transit". */
export const placesFor = (status: AssetStatus, places: PlaceOption[]) => {
  const kind = PLACE_FOR_STATUS[status];
  return status === "transit" ? places : kind ? places.filter((p) => p.kind === kind) : [];
};

/** "Hypermarché Nord" for a place, "En maintenance" otherwise: how a destination reads in a toast. */
export function useDestinationLabel(places: PlaceOption[]) {
  const t = useTranslations("App.logistics");
  return (to: { status: AssetStatus; placeId?: string }) => places.find((p) => p.id === to.placeId)?.name ?? t(`status.${to.status}`);
}

/** Destination picker shared by the passport, the multi-select list and the batch scanner. */
export function DestinationFields({ status, placeId, places, onChange, idPrefix }: {
  status: AssetStatus;
  placeId: string;
  places: PlaceOption[];
  onChange: (status: AssetStatus, placeId: string) => void;
  idPrefix: string;
}) {
  const t = useTranslations("App.logistics");
  const options = placesFor(status, places);
  const needsPlace = PLACE_FOR_STATUS[status] !== null;
  return (
    <div className="grid gap-3">
      <label className="grid gap-1.5 text-sm font-medium" htmlFor={`${idPrefix}-status`}>
        {t("passport.destination")}
        <select id={`${idPrefix}-status`} value={status} className={selectClass}
          onChange={(e) => { const s = e.target.value as AssetStatus; onChange(s, placesFor(s, places)[0]?.id ?? ""); }}>
          {ASSET_STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
        </select>
      </label>
      {(needsPlace || status === "transit") && (
        options.length === 0 ? (
          <p className="text-sm text-danger">{t("passport.noPlaceOfKind")}</p>
        ) : (
          <label className="grid gap-1.5 text-sm font-medium" htmlFor={`${idPrefix}-place`}>
            {t("passport.place")}
            <select id={`${idPrefix}-place`} value={placeId} className={selectClass} onChange={(e) => onChange(status, e.target.value)}>
              {status === "transit" && <option value="">{t("passport.chooseplace")}</option>}
              {options.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )
      )}
    </div>
  );
}

/**
 * "Move" and "Report condition" on a passport, one at a time (two modes: the phone screen stays short). Both start from
 * where the piece is and how it is now, and only save a real change: same place, or same condition without a note, is
 * refused before sending. Each saves one line in the history; offline it waits on the phone (OfflineSync sends it).
 */
export function PassportActions({ code, status, placeId, condition, places }: {
  code: string;
  status: AssetStatus;
  placeId: string | null;
  condition: AssetCondition;
  places: PlaceOption[];
}) {
  const t = useTranslations("App.logistics.passport");
  const tl = useTranslations("App.logistics");
  const router = useRouter();
  const toast = useToast();
  const doMove = useMove();
  const label = useDestinationLabel(places);
  const [tab, setTab] = React.useState<"move" | "condition">("move");
  const [to, setTo] = React.useState<{ status: AssetStatus; placeId: string }>({ status, placeId: placeId ?? "" });
  const [newCondition, setNewCondition] = React.useState<AssetCondition>(condition);
  const [moveNote, setMoveNote] = React.useState("");
  const [conditionNote, setConditionNote] = React.useState("");
  const [withGps, setWithGps] = useGpsPreference();
  const [saving, setSaving] = React.useState(false);
  const v = useChecks();

  const here = to.status === status && to.placeId === (placeId ?? "");
  const sameCondition = newCondition === condition && !conditionNote.trim();
  const current = label({ status, placeId: placeId ?? undefined });

  async function move(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (here) return;
    const dest = { status: to.status, ...(to.placeId && { placeId: to.placeId }) };
    const body = v.check(moveAssetsBody, { codes: [code], to: dest, ...(moveNote.trim() && { note: moveNote }) }, e.currentTarget);
    if (!body) return;
    setSaving(true);
    const gps = withGps ? await currentGps() : undefined;
    const r = await doMove({ ...body, to: dest, ...(gps && { gps }) }, label(dest));
    setSaving(false);
    if (r) setMoveNote(""); // saved, or kept on the phone until the network is back
  }

  async function report(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sameCondition) return;
    const checked = v.check(conditionBody, { batchId: crypto.randomUUID(), condition: newCondition, ...(conditionNote.trim() && { note: conditionNote }) }, e.currentTarget);
    if (!checked) return;
    setSaving(true);
    const gps = withGps ? await currentGps() : undefined;
    const body = { batchId: checked.batchId!, condition: checked.condition, ...(checked.note && { note: checked.note }), ...(gps && { gps }) };
    const r = await api(`/api/logistics/assets/${code}/condition`, { method: "POST", body });
    setSaving(false);
    if (retryLater(r)) {
      queueAction({ kind: "condition", code, ...body, at: new Date().toISOString() }); // sent by OfflineSync, once
      toast({ text: tl("toast.queued") });
      return setConditionNote("");
    }
    toast(r.ok ? { text: t("conditionSaved", { condition: tl(`condition.${newCondition}`) }) } : { tone: "error", text: t("error") });
    if (r.ok) { setConditionNote(""); router.refresh(); }
  }

  const gpsField = (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input type="checkbox" checked={withGps} onChange={(e) => setWithGps(e.target.checked)} className="size-5 accent-[var(--color-primary)]" />
      {t("gps")}
    </label>
  );

  return (
    <Card className="grid gap-4 p-4">
      {/* Same segmented control as the scanner's mode: radios, so arrows and screen readers work as usual. */}
      <fieldset className="grid min-w-0 grid-cols-2 gap-1 rounded-md bg-muted p-1">
        <legend className="sr-only">{t("actions")}</legend>
        {(["move", "condition"] as const).map((k) => (
          <label key={k} className={cn(
            "flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-sm px-2 text-center text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
            tab === k ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
          )}>
            <input type="radio" name="passport-action" value={k} checked={tab === k} onChange={() => setTab(k)} className="sr-only" />
            {k === "move" ? <ArrowRightLeft className="size-4 shrink-0" aria-hidden="true" /> : <ClipboardCheck className="size-4 shrink-0" aria-hidden="true" />}
            {k === "move" ? t("move") : t("report")}
          </label>
        ))}
      </fieldset>

      {tab === "move" ? (
        <form aria-label={t("move")} onSubmit={move} noValidate className="grid gap-3">
          <p className="text-sm text-muted-foreground">{t("current", { where: current })}</p>
          <DestinationFields idPrefix="move" status={to.status} placeId={to.placeId} places={places}
            onChange={(s, p) => setTo({ status: s, placeId: s === status && placeId && placesFor(s, places).some((x) => x.id === placeId) ? placeId : p })} />
          <FieldError id="move-to-error" message={v.error("to", t("needPlace"))} />
          <label className="grid gap-1.5 text-sm font-medium">{t("note")}<input value={moveNote} onChange={(e) => setMoveNote(e.target.value)} maxLength={280} aria-invalid={v.has("note") || undefined} aria-describedby="move-note-error" className="h-11 rounded-md border border-input bg-card px-3 text-base" /><FieldError id="move-note-error" message={v.error("note")} /></label>
          {gpsField}
          {here && <p id="move-hint" className="text-sm text-muted-foreground">{t("sameDestination")}</p>}
          <Button type="submit" disabled={here || saving} aria-describedby={here ? "move-hint" : undefined}>{t("submitMove")}</Button>
        </form>
      ) : (
        <form aria-label={t("report")} onSubmit={report} noValidate className="grid gap-3">
          <p className="text-sm text-muted-foreground">{t("currentCondition", { condition: tl(`condition.${condition}`) })}</p>
          <fieldset className="grid min-w-0 grid-cols-3 gap-2">
            <legend className="sr-only">{t("condition")}</legend>
            {ASSET_CONDITIONS.map((c) => (
              <label key={c} className="flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-input bg-card px-2 text-center text-sm font-medium has-[:checked]:border-primary has-[:checked]:bg-muted has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring">
                <input type="radio" name="condition" value={c} checked={newCondition === c} onChange={() => setNewCondition(c)} className="sr-only" />
                {tl(`condition.${c}`)}
              </label>
            ))}
          </fieldset>
          <label className="grid gap-1.5 text-sm font-medium">{t("note")}<input value={conditionNote} onChange={(e) => setConditionNote(e.target.value)} maxLength={280} aria-invalid={v.has("note") || undefined} aria-describedby="condition-note-error" className="h-11 rounded-md border border-input bg-card px-3 text-base" /><FieldError id="condition-note-error" message={v.error("note")} /></label>
          {gpsField}
          {sameCondition && <p id="condition-hint" className="text-sm text-muted-foreground">{t("sameCondition")}</p>}
          <Button type="submit" disabled={sameCondition || saving} aria-describedby={sameCondition ? "condition-hint" : undefined}>{t("submitCondition")}</Button>
        </form>
      )}
    </Card>
  );
}
