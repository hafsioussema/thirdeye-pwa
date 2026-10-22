"use client";

import { Camera, CameraOff, CircleAlert, CircleCheck, CircleHelp, CloudOff, Flashlight, FlashlightOff, LoaderCircle, RefreshCw, Trash2, Volume2, VolumeX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/client/api";
import { codeFrom } from "@/lib/logistics/codes";
import { PLACE_FOR_STATUS, type AssetStatus, type Passport } from "@/lib/logistics/schemas";
import { cn } from "@/lib/utils";
import { currentGps, DestinationFields, placesFor, useDestinationLabel, type PlaceOption } from "./passport-actions";
import { enqueue, loadQueue, removeBatch, type QueuedMove } from "./scan-queue";
import { useMove } from "./use-move";
import { useStored } from "./use-stored";

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
/** `pending`: scanned offline, checked by the server when the session is sent. */
type Item = { code: string; name: string | null; state: "checking" | "ok" | "unknown" | "pending" };
type CameraState = "off" | "starting" | "on" | "denied" | "insecure";

const SOUND = ["on", "off"] as const;
const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

/**
 * The browser's own BarcodeDetector where it reads QR codes (Chrome on Android), otherwise the same API from
 * barcode-detector (zxing in WebAssembly, iPhone), loaded only now and served from public/vendor, not a CDN.
 */
async function makeDetector(): Promise<Detector> {
  const Native = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  if (Native && (await Native.getSupportedFormats().catch((): string[] => [])).includes("qr_code")) return new Native({ formats: ["qr_code"] });
  const m = await import("barcode-detector/ponyfill");
  m.prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? `/vendor/zxing-wasm-${m.ZXING_WASM_VERSION}/${path}` : prefix + path) },
  });
  return new m.BarcodeDetector({ formats: ["qr_code"] });
}

/** A short beep made on the fly (no sound file): high for a known piece, low for an unknown code, mid for "to check". */
function useBeep(enabled: boolean) {
  const ctx = React.useRef<AudioContext | null>(null);
  /** Browsers only allow sound after a tap: called from the "turn on the camera" and "add" taps. */
  const unlock = React.useCallback(() => {
    try {
      ctx.current ??= new AudioContext();
      void ctx.current.resume();
    } catch {
      /* no Web Audio: silent */
    }
  }, []);
  const beep = React.useCallback((kind: "ok" | "unknown" | "pending") => {
    navigator.vibrate?.(kind === "unknown" ? [80, 60, 80] : 40);
    const c = ctx.current;
    if (!enabled || !c) return;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.frequency.value = kind === "ok" ? 880 : kind === "pending" ? 600 : 220;
    gain.gain.setValueAtTime(0.15, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + (kind === "unknown" ? 0.25 : 0.1));
    osc.connect(gain).connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + 0.3);
  }, [enabled]);
  return { beep, unlock };
}

/**
 * Scan QR labels with the camera. "Open a passport": the first label opens its page. "Move in a batch": pick where the
 * pieces go, scan them one after the other (a beep and a short vibration each), then move them all at once.
 * Offline, codes are kept "to check" and the session waits on the phone until the network is back. Typing the code
 * always works too, for a damaged label or a phone without camera access.
 */
export function Scanner({ places, initialPlaceId }: { places: PlaceOption[]; initialPlaceId?: string }) {
  const t = useTranslations("App.logistics.scan");
  const tp = useTranslations("App.logistics.passport");
  const router = useRouter();
  const toast = useToast();
  const doMove = useMove();
  const label = useDestinationLabel(places);
  const [sound, setSound] = useStored("logistics.scan.sound", "on", SOUND);
  const { beep, unlock } = useBeep(sound === "on");

  const preset = places.find((p) => p.id === initialPlaceId);
  const [mode, setMode] = React.useState<"view" | "burst">("burst");
  const [to, setTo] = React.useState<{ status: AssetStatus; placeId: string }>(
    preset ? { status: preset.kind, placeId: preset.id } : { status: "site", placeId: placesFor("site", places)[0]?.id ?? "" },
  );
  const [withGps, setWithGps] = React.useState(true);
  const [camera, setCamera] = React.useState<CameraState>("off");
  const [torch, setTorch] = React.useState<"none" | "off" | "on">("none");
  const [items, setItems] = React.useState<Item[]>([]);
  const [manual, setManual] = React.useState("");
  const [message, setMessage] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [queue, setQueue] = React.useState<QueuedMove[]>([]);
  const [online, setOnline] = React.useState(true);

  const video = React.useRef<HTMLVideoElement>(null);
  const stream = React.useRef<MediaStream | null>(null);
  const timer = React.useRef<number | null>(null);
  const lastSeen = React.useRef<{ code: string; at: number } | null>(null);
  const modeRef = React.useRef(mode);
  const itemsRef = React.useRef(items);
  React.useEffect(() => { modeRef.current = mode; itemsRef.current = items; }, [mode, items]);

  const stop = React.useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setTorch("none");
    setCamera((c) => (c === "on" || c === "starting" ? "off" : c));
  }, []);
  React.useEffect(() => stop, [stop]);

  // ---- Offline queue: sessions saved on the phone, sent when the network is back (same batchId, never twice). ----
  const flushing = React.useRef(false);
  const flush = React.useCallback(async () => {
    if (flushing.current) return;
    flushing.current = true;
    try {
      for (const m of loadQueue(storage())) {
        const r = await doMove({ batchId: m.batchId, codes: m.codes, to: m.to, ...(m.gps && { gps: m.gps }) }, m.label);
        if (r && "network" in r && r.network) break; // still offline: keep the rest for later
        setQueue(removeBatch(storage(), m.batchId)); // sent (or refused for good: the toast said so)
      }
    } finally {
      flushing.current = false;
    }
  }, [doMove]);

  React.useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    const back = () => { sync(); void flush(); };
    // Read what this phone has waiting, once mounted (it lives in the browser, not on the server).
    const waiting = loadQueue(storage());
    queueMicrotask(() => { sync(); setQueue(waiting); });
    if (navigator.onLine && waiting.length) void flush();
    window.addEventListener("online", back);
    window.addEventListener("offline", sync);
    return () => { window.removeEventListener("online", back); window.removeEventListener("offline", sync); };
  }, [flush]);

  const handleCode = React.useCallback(async (code: string) => {
    if (modeRef.current === "view") {
      beep("ok");
      stop();
      router.push(`/app/logistique/m/${code}`);
      return;
    }
    if (itemsRef.current.some((i) => i.code === code)) return;
    setMessage(null);
    setItems((list) => [{ code, name: null, state: "checking" }, ...list]);
    const r = await api<Passport>(`/api/logistics/assets/${code}`);
    const state = r.ok ? "ok" : r.network ? "pending" : "unknown";
    beep(state);
    setItems((list) => list.map((i) => (i.code === code ? { code, name: r.ok ? r.data.asset.name : null, state } : i)));
  }, [beep, router, stop]);

  async function start() {
    setMessage(null);
    unlock();
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return setCamera("insecure");
    setCamera("starting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      const v = video.current!;
      v.srcObject = stream.current;
      await v.play();
      const track = stream.current.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
      setTorch(caps.torch ? "off" : "none");
      const detector = await makeDetector();
      setCamera("on");
      timer.current = window.setInterval(async () => {
        if (v.readyState < 2) return;
        const found = await detector.detect(v).catch(() => []);
        for (const { rawValue } of found) {
          const code = codeFrom(rawValue);
          if (!code) continue;
          const now = Date.now();
          if (lastSeen.current?.code === code && now - lastSeen.current.at < 2500) continue; // the same label stays in view
          lastSeen.current = { code, at: now };
          handleCode(code);
        }
      }, 250);
    } catch {
      stop();
      setCamera("denied");
    }
  }

  /** Android cameras that have a flash can light the label (not iPhone browsers). */
  async function toggleTorch() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    const next = torch !== "on";
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorch(next ? "on" : "off");
    } catch {
      setTorch("none");
    }
  }

  function submitManual(e: React.FormEvent) {
    e.preventDefault();
    const code = codeFrom(manual);
    if (!code) return setMessage(t("badCode"));
    unlock();
    setManual("");
    handleCode(code);
  }

  const sendable = items.filter((i) => i.state === "ok" || i.state === "pending");
  const canSave = sendable.length > 0 && (PLACE_FOR_STATUS[to.status] === null || Boolean(to.placeId)) && !saving;

  async function save() {
    setSaving(true);
    const gps = withGps ? await currentGps() : undefined;
    const dest = { status: to.status, ...(to.placeId && { placeId: to.placeId }) };
    const session: QueuedMove = { batchId: crypto.randomUUID(), codes: sendable.map((i) => i.code), to: dest, ...(gps && { gps }), label: label(dest), at: new Date().toISOString() };
    const keep = () => {
      setQueue(enqueue(storage(), session));
      toast({ text: t("queued", { count: session.codes.length }) });
      setItems([]);
    };
    if (!navigator.onLine) {
      keep();
      return setSaving(false);
    }
    const r = await doMove({ batchId: session.batchId, codes: session.codes, to: dest, ...(gps && { gps }) }, session.label);
    setSaving(false);
    if (r && "network" in r && r.network) return keep();
    if (r) setItems([]);
  }

  const help = camera === "insecure" ? t("insecure") : camera === "denied" ? t("denied") : null;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
      {(queue.length > 0 || !online) && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-warning-soft px-4 py-2 text-sm xl:col-span-2">
          <span className="flex items-center gap-2 font-medium text-warning">
            <CloudOff className="size-4" aria-hidden="true" />
            {queue.length > 0 ? t("pending", { count: queue.length }) : t("offline")}
          </span>
          {queue.length > 0 && online && <Button size="sm" variant="outline" onClick={() => void flush()}><RefreshCw aria-hidden="true" />{t("retry")}</Button>}
        </div>
      )}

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

        <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-border bg-muted">
          <video ref={video} playsInline muted className={cn("size-full object-cover", camera !== "on" && "invisible")} />
          {camera === "on" && <div aria-hidden="true" className="pointer-events-none absolute inset-[18%] rounded-lg border-4 border-primary-foreground/90 shadow-[0_0_0_9999px_rgb(0_0_0/0.25)]" />}
          {camera !== "on" && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center">
              {camera === "starting" ? (
                <p className="flex items-center gap-2 text-muted-foreground"><LoaderCircle className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />{t("loading")}</p>
              ) : help ? (
                <p className="max-w-[44ch] text-sm text-muted-foreground">{help}</p>
              ) : (
                <Camera className="size-10 text-muted-foreground" aria-hidden="true" />
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {camera === "on" ? (
            <Button variant="outline" onClick={stop} className="flex-1"><CameraOff aria-hidden="true" />{t("stop")}</Button>
          ) : (
            <Button onClick={start} disabled={camera === "starting"} className="flex-1"><Camera aria-hidden="true" />{t("start")}</Button>
          )}
          {torch !== "none" && (
            <Button variant="outline" onClick={toggleTorch} aria-pressed={torch === "on"}>
              {torch === "on" ? <FlashlightOff aria-hidden="true" /> : <Flashlight aria-hidden="true" />}{t("torch")}
            </Button>
          )}
          <Button variant="outline" onClick={() => setSound(sound === "on" ? "off" : "on")} aria-pressed={sound === "on"}>
            {sound === "on" ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}{t("sound")}
          </Button>
        </div>

        <form onSubmit={submitManual} className="flex items-end gap-2">
          <label className="grid min-w-0 flex-1 gap-1.5 text-sm font-medium" htmlFor="manual-code">
            {t("manual")}
            <input id="manual-code" value={manual} onChange={(e) => setManual(e.target.value)} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={120}
              aria-describedby="manual-hint" className="h-11 rounded-md border border-input bg-card px-3 font-mono text-base uppercase tracking-[0.2em]" />
          </label>
          <Button type="submit" variant="outline">{mode === "burst" ? t("addCode") : t("openCode")}</Button>
        </form>
        <p id="manual-hint" className="-mt-2 text-sm text-muted-foreground">{t("manualHint")}</p>
        {message && <p role="alert" className="text-sm font-medium text-danger">{message}</p>}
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
                        {i.state === "unknown" ? t("unknown") : i.state === "pending" ? t("toCheck") : i.name}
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
