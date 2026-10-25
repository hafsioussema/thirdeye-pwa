"use client";

import { CircleAlert, CircleCheck, CircleHelp, LoaderCircle, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/client/api";
import { PLACE_FOR_STATUS, type AssetStatus, type Passport } from "@/lib/logistics/schemas";
import { cn } from "@/lib/utils";
import { currentGps, DestinationFields, placesFor, useDestinationLabel, type PlaceOption } from "./passport-actions";
import { useLogisticsNav } from "./nav";
import { loadSnapshot } from "./offline-store";
import { QrScanBox, type Beep, type ScanFeedback } from "./qr-camera";
import { useMove } from "./use-move";
import { storage } from "./use-offline";
import { useGpsPreference } from "./use-stored";

/** `pending`: scanned offline, checked by the server when the session is sent. */
type Item = { code: string; name: string | null; state: "checking" | "ok" | "unknown" | "pending" };
/**
 * Scan QR labels with the camera. "Open a passport": the first label opens its page. "Move in a batch": pick where the
 * pieces go, scan them one after the other (a beep and a short vibration each), then move them all at once.
 * Offline, codes are kept "to check" (named from the copy kept on the phone) and the session waits on the phone until the
 * network is back (useMove, OfflineSync). Typing the code always works too, for a damaged label or a phone without
 * camera access.
 */
export function Scanner({ places, initialPlaceId }: { places: PlaceOption[]; initialPlaceId?: string }) {
  const t = useTranslations("App.logistics.scan");
  const tp = useTranslations("App.logistics.passport");
  const go = useLogisticsNav();
  const doMove = useMove();
  const label = useDestinationLabel(places);

  const preset = places.find((p) => p.id === initialPlaceId);
  const [mode, setMode] = React.useState<"view" | "burst">("burst");
  const [to, setTo] = React.useState<{ status: AssetStatus; placeId: string }>(
    preset ? { status: preset.kind, placeId: preset.id } : { status: "site", placeId: placesFor("site", places)[0]?.id ?? "" },
  );
  const [withGps, setWithGps] = useGpsPreference();
  const [items, setItems] = React.useState<Item[]>([]);
  const [saving, setSaving] = React.useState(false);
  const modeRef = React.useRef(mode);
  const itemsRef = React.useRef(items);
  React.useEffect(() => { modeRef.current = mode; itemsRef.current = items; }, [mode, items]);

  const handleCode = React.useCallback(async (code: string, { beep, stop }: { beep: Beep; stop: () => void }) => {
    if (modeRef.current === "view") {
      beep("ok");
      stop();
      go(`/app/logistique/m/${code}`);
      return;
    }
    if (itemsRef.current.some((i) => i.code === code)) return;
    setItems((list) => [{ code, name: null, state: "checking" }, ...list]);
    const r = await api<Passport>(`/api/logistics/assets/${code}`);
    const state = r.ok ? "ok" : r.network ? "pending" : "unknown";
    const name = r.ok ? r.data.asset.name : r.network ? (loadSnapshot(storage())?.assets.find((a) => a.code === code)?.name ?? null) : null;
    beep(state);
    setItems((list) => list.map((i) => (i.code === code ? { code, name, state } : i)));
  }, [go]);

  const sendable = items.filter((i) => i.state === "ok" || i.state === "pending");
  const latest = mode === "burst" ? items[0] : undefined;
  const feedback: ScanFeedback | null = latest ? {
    key: `${latest.code}-${latest.state}`,
    tone: latest.state === "checking" ? "busy" : latest.state === "ok" ? "ok" : latest.state === "pending" ? "warn" : "error",
    text: [latest.code, latest.state === "unknown" ? t("unknown") : latest.state === "pending" ? [latest.name, t("toCheck")].filter(Boolean).join(" · ") : latest.name].filter(Boolean).join(" · "),
  } : null;
  const canSave = sendable.length > 0 && (PLACE_FOR_STATUS[to.status] === null || Boolean(to.placeId)) && !saving;

  async function save() {
    setSaving(true);
    const gps = withGps ? await currentGps() : undefined;
    const dest = { status: to.status, ...(to.placeId && { placeId: to.placeId }) };
    // Offline, useMove keeps the session on the phone and says so: the list is cleared either way.
    const r = await doMove({ codes: sendable.map((i) => i.code), to: dest, ...(gps && { gps }) }, label(dest));
    setSaving(false);
    if (r) setItems([]);
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="grid w-full max-w-2xl content-start gap-4">
        <fieldset className="grid min-w-0 grid-cols-2 gap-2">
          <legend className="sr-only">{t("title")}</legend>
          {(["burst", "view"] as const).map((m) => (
            <label key={m} className="flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-input bg-card px-3 text-center text-sm font-medium has-[:checked]:border-primary has-[:checked]:bg-muted">
              <input type="radio" name="scan-mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />
              {m === "burst" ? t("modeBurst") : t("modeView")}
            </label>
          ))}
        </fieldset>

        <QrScanBox onCode={handleCode} addLabel={mode === "burst" ? t("addCode") : t("openCode")} feedback={feedback} />
      </div>

      {mode === "burst" && (
        <Card className="grid content-start gap-4 p-4">
          <p className="text-sm text-muted-foreground">{t("burstHint")}</p>
          <DestinationFields idPrefix="burst" status={to.status} placeId={to.placeId} places={places} onChange={(s, p) => setTo({ status: s, placeId: p })} />
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={withGps} onChange={(e) => setWithGps(e.target.checked)} className="size-5 accent-[var(--color-primary)]" />
            {tp("gps")}
          </label>

          <section aria-labelledby="scanned-title" className="grid gap-2">
            <h2 id="scanned-title" className="flex items-baseline gap-2 text-base font-semibold">{t("scanned")}<span className="tabular text-sm text-muted-foreground">{sendable.length}</span></h2>
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("empty")}</p>
            ) : (
              <ul className="grid gap-1.5" aria-live="polite">
                {items.map((i) => (
                  <li key={i.code} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-1.5">
                    <span className="flex min-w-0 items-center gap-2">
                      {i.state === "checking" ? <LoaderCircle className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        : i.state === "ok" ? <CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
                        : i.state === "pending" ? <CircleHelp className="size-4 shrink-0 text-warning" aria-hidden="true" />
                        : <CircleAlert className="size-4 shrink-0 text-danger" aria-hidden="true" />}
                      <span className="font-mono tracking-wider">{i.code}</span>
                      <span className={cn("truncate text-sm", i.state === "unknown" ? "text-danger" : "text-muted-foreground")}>
                        {i.state === "unknown" ? t("unknown") : i.state === "pending" ? [i.name, t("toCheck")].filter(Boolean).join(" · ") : i.name}
                      </span>
                    </span>
                    <Button variant="ghost" size="icon" aria-label={t("remove", { code: i.code })} onClick={() => setItems((list) => list.filter((x) => x.code !== i.code))}><Trash2 /></Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <Button onClick={save} disabled={!canSave}>{t("validate", { count: sendable.length })}</Button>
        </Card>
      )}
    </div>
  );
}
