"use client";

import { Camera, CameraOff, CircleAlert, CircleCheck, LoaderCircle, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/client/api";
import { codeFrom } from "@/lib/logistics/codes";
import { PLACE_FOR_STATUS, type AssetStatus, type Passport } from "@/lib/logistics/schemas";
import { cn } from "@/lib/utils";
import { currentGps, DestinationFields, placesFor, type PlaceOption } from "./passport-actions";

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type Item = { code: string; name: string | null; state: "checking" | "ok" | "unknown" };
type CameraState = "off" | "starting" | "on" | "denied" | "insecure";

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

/**
 * Scan QR labels with the camera. "Open a passport": the first label opens its page. "Move in a batch": pick where the
 * pieces go, scan them one after the other (a short vibration per new piece), then save them all at once.
 * Typing the code always works too, for a damaged label or a phone without camera access.
 */
export function Scanner({ places }: { places: PlaceOption[] }) {
  const t = useTranslations("App.logistics.scan");
  const tp = useTranslations("App.logistics.passport");
  const router = useRouter();
  const [mode, setMode] = React.useState<"view" | "burst">("burst");
  const firstSite = placesFor("site", places)[0]?.id ?? "";
  const [to, setTo] = React.useState<{ status: AssetStatus; placeId: string }>({ status: "site", placeId: firstSite });
  const [withGps, setWithGps] = React.useState(true);
  const [camera, setCamera] = React.useState<CameraState>("off");
  const [items, setItems] = React.useState<Item[]>([]);
  const [manual, setManual] = React.useState("");
  const [message, setMessage] = React.useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [saving, setSaving] = React.useState(false);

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
    setCamera((c) => (c === "on" || c === "starting" ? "off" : c));
  }, []);
  React.useEffect(() => stop, [stop]);

  const handleCode = React.useCallback(async (code: string) => {
    navigator.vibrate?.(40);
    if (modeRef.current === "view") {
      stop();
      router.push(`/app/logistique/m/${code}`);
      return;
    }
    if (itemsRef.current.some((i) => i.code === code)) return;
    setMessage(null);
    setItems((list) => [{ code, name: null, state: "checking" }, ...list]);
    const r = await api<Passport>(`/api/logistics/assets/${code}`);
    setItems((list) => list.map((i) => (i.code === code ? { code, name: r.ok ? r.data.asset.name : null, state: r.ok ? "ok" : "unknown" } : i)));
  }, [router, stop]);

  async function start() {
    setMessage(null);
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return setCamera("insecure");
    setCamera("starting");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      const v = video.current!;
      v.srcObject = stream.current;
      await v.play();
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

  function submitManual(e: React.FormEvent) {
    e.preventDefault();
    const code = codeFrom(manual);
    if (!code) return setMessage({ tone: "error", text: t("badCode") });
    setManual("");
    handleCode(code);
  }

  const ready = items.filter((i) => i.state === "ok");
  const canSave = ready.length > 0 && (PLACE_FOR_STATUS[to.status] === null || Boolean(to.placeId)) && !saving;

  async function save() {
    setSaving(true);
    const gps = withGps ? await currentGps() : undefined;
    const r = await api<{ moved: unknown[]; notFound: string[] }>("/api/logistics/assets/moves", {
      method: "POST",
      body: { codes: ready.map((i) => i.code), to: { status: to.status, ...(to.placeId && { placeId: to.placeId }) }, ...(gps && { gps }) },
    });
    setSaving(false);
    if (!r.ok) return setMessage({ tone: "error", text: t("error") });
    setItems([]);
    const skipped = r.data.notFound.length ? ` ${t("notFound", { count: r.data.notFound.length })}` : "";
    setMessage({ tone: "ok", text: `${t("done", { count: r.data.moved.length })}.${skipped}` });
    router.refresh();
  }

  const help = camera === "insecure" ? t("insecure") : camera === "denied" ? t("denied") : null;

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
        {camera === "on" ? (
          <Button variant="outline" onClick={stop}><CameraOff aria-hidden="true" />{t("stop")}</Button>
        ) : (
          <Button onClick={start} disabled={camera === "starting"}><Camera aria-hidden="true" />{t("start")}</Button>
        )}

        <form onSubmit={submitManual} className="flex items-end gap-2">
          <label className="grid min-w-0 flex-1 gap-1.5 text-sm font-medium" htmlFor="manual-code">
            {t("manual")}
            <input id="manual-code" value={manual} onChange={(e) => setManual(e.target.value)} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={120}
              aria-describedby="manual-hint" className="h-11 rounded-md border border-input bg-card px-3 font-mono text-base uppercase tracking-[0.2em]" />
          </label>
          <Button type="submit" variant="outline">{mode === "burst" ? t("addCode") : t("openCode")}</Button>
        </form>
        <p id="manual-hint" className="-mt-2 text-sm text-muted-foreground">{t("manualHint")}</p>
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
            <h2 id="scanned-title" className="flex items-baseline gap-2 text-base font-semibold">{t("scanned")}<span className="tabular text-sm text-muted-foreground">{ready.length}</span></h2>
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("empty")}</p>
            ) : (
              <ul className="grid gap-1.5" aria-live="polite">
                {items.map((i) => (
                  <li key={i.code} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-1.5">
                    <span className="flex min-w-0 items-center gap-2">
                      {i.state === "checking" ? <LoaderCircle className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        : i.state === "ok" ? <CircleCheck className="size-4 shrink-0 text-success" aria-hidden="true" />
                        : <CircleAlert className="size-4 shrink-0 text-danger" aria-hidden="true" />}
                      <span className="font-mono tracking-wider">{i.code}</span>
                      <span className={cn("truncate text-sm", i.state === "unknown" ? "text-danger" : "text-muted-foreground")}>{i.state === "unknown" ? t("unknown") : i.name}</span>
                    </span>
                    <Button variant="ghost" size="icon" aria-label={t("remove", { code: i.code })} onClick={() => setItems((list) => list.filter((x) => x.code !== i.code))}><Trash2 /></Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <Button onClick={save} disabled={!canSave}>{t("validate", { count: ready.length })}</Button>
        </Card>
      )}

      <p role="status" className={cn("text-sm font-medium xl:col-span-2", message?.tone === "error" ? "text-danger" : "text-success")}>{message?.text ?? ""}</p>
    </div>
  );
}
