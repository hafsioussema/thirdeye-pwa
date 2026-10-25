"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * On-screen joystick for phones: drag the knob to walk (forwards, back, sideways). A pointer convenience only: on a
 * keyboard the 3D view takes the arrow keys, and every stand has a "Go to" button.
 */
export function Joystick({ label, onMove, className, style }: { label: string; onMove: (x: number, y: number) => void; className?: string; style?: React.CSSProperties }) {
  const base = React.useRef<HTMLDivElement>(null);
  const [knob, setKnob] = React.useState({ x: 0, y: 0 });
  const R = 44;
  const move = (e: React.PointerEvent) => {
    const el = base.current;
    if (!el || !el.hasPointerCapture(e.pointerId)) return;
    const box = el.getBoundingClientRect();
    let x = e.clientX - (box.left + box.width / 2);
    let y = e.clientY - (box.top + box.height / 2);
    const d = Math.hypot(x, y);
    if (d > R) {
      x = (x / d) * R;
      y = (y / d) * R;
    }
    setKnob({ x, y });
    onMove(x / R, -y / R);
  };
  const release = () => {
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };
  return (
    <div
      ref={base}
      role="group"
      aria-label={label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      style={{ touchAction: "none", ...style }}
      className={cn("grid size-28 place-items-center rounded-pill border border-border bg-card/80 shadow-[var(--shadow-float)] backdrop-blur-sm", className)}
    >
      <span aria-hidden="true" className="size-12 rounded-pill bg-primary shadow-[var(--shadow-float)]" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  );
}

type Orientation = { alpha: number | null; beta: number | null };

/**
 * Look around by turning the phone (gyroscope). Asks for permission where the browser requires it (iOS), and calls
 * `onLook` with a yaw relative to where you were looking when it started, and a pitch from the phone's tilt.
 */
export async function startPhoneLook(startYaw: number, onLook: (yaw: number, pitch: number | null) => void): Promise<(() => void) | null> {
  const D = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<"granted" | "denied"> } | undefined;
  if (!D) return null;
  if (typeof D.requestPermission === "function") {
    try {
      if ((await D.requestPermission()) !== "granted") return null;
    } catch {
      return null;
    }
  }
  let alpha0: number | null = null;
  const rad = Math.PI / 180;
  const handler = (e: Orientation) => {
    if (e.alpha === null) return;
    alpha0 ??= e.alpha;
    // Turning the phone left raises alpha; the view turns left (yaw goes down). Pitch only in portrait.
    const portrait = !screen.orientation || screen.orientation.angle % 180 === 0;
    const pitch = portrait && e.beta !== null ? (e.beta - 90) * rad : null;
    onLook(startYaw - (e.alpha - alpha0) * rad, pitch);
  };
  window.addEventListener("deviceorientation", handler);
  return () => window.removeEventListener("deviceorientation", handler);
}

/**
 * A quiet store ambience, off until asked for: a low murmur and, now and then, a checkout scanner's beep. Made with
 * Web Audio (nothing to download). Returns a function that stops it.
 */
export function startAmbience(): () => void {
  const ctx = new AudioContext();
  const length = ctx.sampleRate * 3;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    // Brown noise: a random walk, softer in the highs, like a crowd far away.
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = last * 3.5;
  }
  const murmur = ctx.createBufferSource();
  murmur.buffer = buffer;
  murmur.loop = true;
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 480;
  const volume = ctx.createGain();
  volume.gain.value = 0.18;
  murmur.connect(low).connect(volume).connect(ctx.destination);
  murmur.start();

  let timer = 0;
  const beep = () => {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 1750 + Math.random() * 300;
    env.gain.setValueAtTime(0, ctx.currentTime);
    env.gain.linearRampToValueAtTime(0.025, ctx.currentTime + 0.01);
    env.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.09);
    osc.connect(env).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.1);
    timer = window.setTimeout(beep, 2500 + Math.random() * 6000);
  };
  timer = window.setTimeout(beep, 1500);
  return () => {
    window.clearTimeout(timer);
    void ctx.close();
  };
}
