"use client";

import { Camera, CameraOff, CircleAlert, CircleCheck, CircleHelp, Flashlight, FlashlightOff, LoaderCircle, Volume2, VolumeX } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { codeFrom } from "@/lib/logistics/codes";
import { cn } from "@/lib/utils";
import { useStored } from "./use-stored";

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type CameraState = "off" | "starting" | "on" | "denied" | "insecure";
export type Beep = (kind: "ok" | "unknown" | "pending") => void;
/** The answer to the last code, shown inside the camera frame where the eyes already are (no scrolling to find it). */
export type ScanFeedback = { key: string; tone: "ok" | "error" | "warn" | "busy"; text: string; action?: React.ReactNode };

const TONE = {
  ok: { cls: "border-success/40 bg-success-soft text-success", Icon: CircleCheck },
  error: { cls: "border-danger/40 bg-danger-soft text-danger", Icon: CircleAlert },
  warn: { cls: "border-warning/40 bg-warning-soft text-warning", Icon: CircleHelp },
  busy: { cls: "border-border bg-card text-foreground", Icon: LoaderCircle },
} as const;

const SOUND = ["on", "off"] as const;

/**
 * The browser's own BarcodeDetector where it reads QR codes (Chrome on Android), otherwise the same API from
 * barcode-detector (zxing in WebAssembly, iPhone), loaded only now and served from public/vendor, not a CDN.
 */
export async function makeDetector(): Promise<Detector> {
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
 * The camera box shared by every scan screen (scanner, order picking, reception): camera on/off, torch where the phone
 * has one, sound, and typing a code by hand (a damaged label, no camera access). Each code read or typed goes to
 * `onCode` once (the same label staying in view is not read again for 2.5 s), with `beep` to answer it and `stop` to
 * turn the camera off. `feedback` (the answer to the last code) shows inside the camera frame.
 */
export function QrScanBox({ onCode, addLabel, feedback }: { onCode: (code: string, tools: { beep: Beep; stop: () => void }) => void; addLabel: string; feedback?: ScanFeedback | null }) {
  const t = useTranslations("App.logistics.scan");
  const [sound, setSound] = useStored("logistics.scan.sound", "on", SOUND);
  const { beep, unlock } = useBeep(sound === "on");
  const [camera, setCamera] = React.useState<CameraState>("off");
  const [torch, setTorch] = React.useState<"none" | "off" | "on">("none");
  const [manual, setManual] = React.useState("");
  const [message, setMessage] = React.useState<string | null>(null);
  const video = React.useRef<HTMLVideoElement>(null);
  const stream = React.useRef<MediaStream | null>(null);
  const timer = React.useRef<number | null>(null);
  const lastSeen = React.useRef<{ code: string; at: number } | null>(null);
  const onCodeRef = React.useRef(onCode);
  React.useEffect(() => { onCodeRef.current = onCode; }, [onCode]);

  const stop = React.useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setTorch("none");
    setCamera((c) => (c === "on" || c === "starting" ? "off" : c));
  }, []);
  React.useEffect(() => stop, [stop]);
  const emit = React.useCallback((code: string) => onCodeRef.current(code, { beep, stop }), [beep, stop]);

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
          emit(code);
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
    setMessage(null);
    emit(code);
  }

  const help = camera === "insecure" ? t("insecure") : camera === "denied" ? t("denied") : null;
  const id = React.useId();

  return (
    <div className="grid content-start gap-4">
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
        <div aria-live="polite" className="absolute inset-x-2 bottom-2 z-10">
          {feedback && (() => {
            const { cls, Icon } = TONE[feedback.tone];
            return (
              <div key={feedback.key} className={cn("grid gap-2 rounded-md border px-3 py-2.5 shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95", cls)}>
                <p className="flex items-start gap-2 text-base font-semibold leading-snug">
                  <Icon className={cn("mt-0.5 size-5 shrink-0", feedback.tone === "busy" && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />{feedback.text}
                </p>
                {feedback.action}
              </div>
            );
          })()}
        </div>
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

      <form onSubmit={submitManual} className="grid gap-1.5">
        <label className="text-sm font-medium" htmlFor={`${id}-code`}>{t("manual")}</label>
        <div className="flex gap-2">
          <input id={`${id}-code`} value={manual} onChange={(e) => setManual(e.target.value)} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={120}
            aria-describedby={`${id}-hint`} className="h-11 min-w-0 flex-1 rounded-md border border-input bg-card px-3 font-mono text-base uppercase tracking-[0.2em]" />
          <Button type="submit" variant="outline">{addLabel}</Button>
        </div>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">{t("manualHint")}</p>
      </form>
      {message && <p role="alert" className="text-sm font-medium text-danger">{message}</p>}
    </div>
  );
}
