"use client";

import { ArrowRightLeft, ClipboardCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api, retryLater } from "@/lib/client/api";
import { ASSET_CONDITIONS, ASSET_STATUSES, PLACE_FOR_STATUS, type AssetCondition, type AssetStatus, type PlaceKind } from "@/lib/logistics/schemas";
import { useMove } from "./use-move";
import { queueAction } from "./use-offline";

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

/** "Move" and "Report condition" on a passport. Each saves one line in the history. */
export function PassportActions({ code, status, condition, places }: { code: string; status: AssetStatus; condition: AssetCondition; places: PlaceOption[] }) {
  const t = useTranslations("App.logistics.passport");
  const tl = useTranslations("App.logistics");
  const router = useRouter();
  const toast = useToast();
  const doMove = useMove();
  const label = useDestinationLabel(places);
  const nextStatus: AssetStatus = status === "depot" ? "site" : "depot";
  const [to, setTo] = React.useState<{ status: AssetStatus; placeId: string }>({ status: nextStatus, placeId: placesFor(nextStatus, places)[0]?.id ?? "" });
  const [newCondition, setNewCondition] = React.useState<AssetCondition>(condition === "good" ? "worn" : "good");
  const [moveNote, setMoveNote] = React.useState("");
  const [conditionNote, setConditionNote] = React.useState("");
  const [withGps, setWithGps] = React.useState(true);
  const [saving, setSaving] = React.useState(false);

  const canMove = PLACE_FOR_STATUS[to.status] === null || Boolean(to.placeId);

  async function move(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const gps = withGps ? await currentGps() : undefined;
    const dest = { status: to.status, ...(to.placeId && { placeId: to.placeId }) };
    const r = await doMove({ codes: [code], to: dest, ...(moveNote.trim() && { note: moveNote }), ...(gps && { gps }) }, label(dest));
    setSaving(false);
    if (r) setMoveNote(""); // saved, or kept on the phone until the network is back
  }

  async function report(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const gps = withGps ? await currentGps() : undefined;
    const report = { batchId: crypto.randomUUID(), condition: newCondition, ...(conditionNote.trim() && { note: conditionNote }), ...(gps && { gps }) };
    const r = await api(`/api/logistics/assets/${code}/condition`, { method: "POST", body: report });
    setSaving(false);
    if (retryLater(r)) {
      queueAction({ kind: "condition", code, ...report, at: new Date().toISOString() }); // sent by OfflineSync, once
      toast({ text: tl("toast.queued") });
      return setConditionNote("");
    }
    toast(r.ok ? { text: t("conditionSaved", { condition: tl(`condition.${newCondition}`) }) } : { tone: "error", text: t("error") });
    if (r.ok) { setConditionNote(""); router.refresh(); }
  }

  return (
    <div className="grid gap-4">
      <Card className="grid gap-3 p-4">
        <form onSubmit={move} className="grid gap-3" aria-labelledby="move-title">
          <h2 id="move-title" className="flex items-center gap-2 text-base font-semibold"><ArrowRightLeft className="size-5" aria-hidden="true" />{t("move")}</h2>
          <DestinationFields idPrefix="move" status={to.status} placeId={to.placeId} places={places} onChange={(s, p) => setTo({ status: s, placeId: p })} />
          <label className="grid gap-1.5 text-sm font-medium">{t("note")}<input value={moveNote} onChange={(e) => setMoveNote(e.target.value)} maxLength={280} className="h-11 rounded-md border border-input bg-card px-3 text-base" /></label>
          <Button type="submit" disabled={!canMove || saving}>{t("submitMove")}</Button>
        </form>
      </Card>

      <Card className="grid gap-3 p-4">
        <form onSubmit={report} className="grid gap-3" aria-labelledby="condition-title">
          <h2 id="condition-title" className="flex items-center gap-2 text-base font-semibold"><ClipboardCheck className="size-5" aria-hidden="true" />{t("report")}</h2>
          <fieldset className="grid min-w-0 grid-cols-3 gap-2">
            <legend className="sr-only">{t("condition")}</legend>
            {ASSET_CONDITIONS.map((c) => (
              <label key={c} className="flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-input bg-card px-2 text-center text-sm font-medium has-[:checked]:border-primary has-[:checked]:bg-muted">
                <input type="radio" name="condition" value={c} checked={newCondition === c} onChange={() => setNewCondition(c)} className="sr-only" />
                {tl(`condition.${c}`)}
              </label>
            ))}
          </fieldset>
          <label className="grid gap-1.5 text-sm font-medium">{t("note")}<input value={conditionNote} onChange={(e) => setConditionNote(e.target.value)} maxLength={280} className="h-11 rounded-md border border-input bg-card px-3 text-base" /></label>
          <Button type="submit" variant="outline" disabled={saving}>{t("submitCondition")}</Button>
        </form>
      </Card>

      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" checked={withGps} onChange={(e) => setWithGps(e.target.checked)} className="size-5 accent-[var(--color-primary)]" />
        {t("gps")}
      </label>
    </div>
  );
}
