"use client";

import { ChevronLeft, ChevronRight, Eye, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { LoadInput } from "@/lib/logistics/delivery-schemas";
import { planLoad, type LoadItem, type Placement } from "@/lib/logistics/load-plan";
import { volumeM3 } from "@/lib/logistics/vehicles";
import { cn } from "@/lib/utils";
import { hasWebGL, token } from "../map/maplibre";
import type { LoadScene, LoadView } from "./load-scene";

// One colour per stop (tokens --color-stop-N), whole class names so Tailwind sees them.
const STOP = ["bg-stop-1 text-stop-1-foreground", "bg-stop-2 text-stop-2-foreground", "bg-stop-3 text-stop-3-foreground", "bg-stop-4 text-stop-4-foreground", "bg-stop-5 text-stop-5-foreground", "bg-stop-6 text-stop-6-foreground"];
const STOP_COLORS = STOP.length;
const stopClass = (stop: number) => STOP[(((stop - 1) % STOP_COLORS) + STOP_COLORS) % STOP_COLORS];

function StopTag({ stop, className }: { stop: number; className?: string }) {
  return <span className={cn("grid size-7 shrink-0 place-items-center rounded-sm text-xs font-bold tabular-nums", stopClass(stop), className)} aria-hidden="true">{stop}</span>;
}

function Gauge({ label, pct }: { label: string; pct: number }) {
  return (
    <div className="grid gap-1">
      <div className="flex items-baseline justify-between gap-2 text-sm"><span className="font-medium">{label}</span><span className="tabular-nums font-semibold">{pct} %</span></div>
      <div className="h-2 overflow-hidden rounded-pill bg-muted" aria-hidden="true">
        <div className={cn("h-full rounded-pill", pct > 90 ? "bg-warning" : "bg-primary")} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
    </div>
  );
}

/** "Fill estimate: 64 %" while a run is being planned, and what would not fit. */
export function LoadEstimate({ input }: { input: LoadInput }) {
  const t = useTranslations("App.logistics.load");
  const plan = React.useMemo(() => (input.cargo && input.items.length ? planLoad(input.cargo, input.items, input.kind) : null), [input]);
  if (!plan) return null;
  return (
    <div className="grid gap-2 rounded-md border border-border bg-muted/40 p-3" aria-live="polite">
      <Gauge label={t("estimate")} pct={plan.fillPct} />
      {plan.unplaced.length > 0 && <p className="flex items-start gap-2 text-sm font-medium text-warning"><TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t("tooMuch", { count: plan.unplaced.length })}</p>}
    </div>
  );
}

/**
 * Lot 3: the load plan of a run. The van in 3D, filled step by step in loading order (the last stop's pieces first,
 * against the cab), the same steps as a list (the canvas's text twin), how full it is, and what does not fit.
 */
export function LoadPlanView({ input, stops }: { input: LoadInput & { cargo: NonNullable<LoadInput["cargo"]> }; stops: { seq: number; name: string }[] }) {
  const t = useTranslations("App.logistics.load");
  const plan = React.useMemo(() => planLoad(input.cargo, input.items, input.kind), [input]);
  const total = plan.placements.length;
  const [step, setStep] = React.useState(total);
  const [view, setView] = React.useState<LoadView>("doors");
  const [no3d, setNo3d] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  const scene = React.useRef<LoadScene | null>(null);

  // The scene (three.js loads only here), rebuilt when the plan changes.
  React.useEffect(() => {
    const el = box.current;
    if (!el || !total) return;
    if (!hasWebGL()) { queueMicrotask(() => setNo3d(true)); return; }
    let s: LoadScene | null = null;
    let gone = false;
    // Raw tokens (tokens.css): the Tailwind theme is inline, so --color-* do not exist at run time.
    import("./load-scene").then(({ LoadScene }) => {
      if (gone) return;
      const fills = Array.from({ length: STOP_COLORS }, (_, i) => token(`--stop-${i + 1}`) || "#0F6B63");
      const texts = Array.from({ length: STOP_COLORS }, (_, i) => token(`--stop-${i + 1}-fg`) || "#FFFFFF");
      s = new LoadScene(el, input.cargo, plan.placements, { fills, texts, edge: token("--ink-muted") || "#4A5E5B", floor: token("--muted") || "#E5EBEA", ring: token("--accent") || "#FF6B4A" });
      scene.current = s;
      s.setStep(total);
    }).catch(() => setNo3d(true));
    return () => { gone = true; s?.dispose(); scene.current = null; };
  }, [plan, input.cargo, total]);

  React.useEffect(() => { scene.current?.setStep(step); }, [step]);
  React.useEffect(() => { scene.current?.view(view); }, [view]);

  const name = (seq: number) => stops.find((s) => s.seq === seq)?.name ?? "";
  const where = (p: Placement) => {
    const along = p.x + p.dx / 2 < input.cargo.l / 3 ? "back" : p.x + p.dx / 2 < (2 * input.cargo.l) / 3 ? "middle" : "doors";
    const side = p.y + p.dy / 2 < input.cargo.w / 3 ? "left" : p.y + p.dy / 2 < (2 * input.cargo.w) / 3 ? "centre" : "right";
    return t("where", { along: t(`along.${along}`), side: t(`side.${side}`), level: t(`level.${p.z === 0 ? "floor" : "high"}`) });
  };
  const current = plan.placements[step - 1];
  const seqs = [...new Set(input.items.map((i) => i.stop))].sort((a, b) => a - b);

  if (!input.items.length) return <p className="rounded-lg border border-dashed border-input bg-card p-4 text-muted-foreground">{t("empty")}</p>;

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Gauge label={t("fill")} pct={plan.fillPct} />
        <Gauge label={t("floor")} pct={plan.floorPct} />
      </div>
      <p className="text-sm text-muted-foreground">{t("van", { l: input.cargo.l, w: input.cargo.w, h: input.cargo.h, m3: volumeM3(input.cargo).toLocaleString("fr-FR") })}</p>

      {plan.unplaced.length > 0 && (
        <div role="alert" className="grid gap-1 rounded-lg border border-warning/50 bg-warning-soft p-3">
          <p className="flex items-center gap-2 font-semibold text-warning"><TriangleAlert className="size-4" aria-hidden="true" />{t("tooMuch", { count: plan.unplaced.length })}</p>
          <ul className="text-sm">{plan.unplaced.map((i: LoadItem) => <li key={i.code}>{i.name} <span className="font-mono tracking-wider text-muted-foreground">{i.code}</span> · {t("stopName", { n: i.stop, name: name(i.stop) })}</li>)}</ul>
        </div>
      )}

      {total > 0 && !no3d && (
        <div className="grid gap-2">
          <div ref={box} role="img" aria-label={t("sceneLabel", { count: total })} className="relative h-[55dvh] min-h-72 max-h-[34rem] overflow-hidden rounded-lg border border-border bg-card" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1" role="group" aria-label={t("stepsLabel")}>
              <Button variant="outline" size="icon" aria-label={t("prev")} disabled={step <= 1} onClick={() => setStep((n) => Math.max(1, n - 1))}><ChevronLeft className="rtl:rotate-180" /></Button>
              <span className="min-w-28 text-center text-sm font-medium tabular-nums" aria-live="polite">{t("step", { n: step, total })}</span>
              <Button variant="outline" size="icon" aria-label={t("next")} disabled={step >= total} onClick={() => setStep((n) => Math.min(total, n + 1))}><ChevronRight className="rtl:rotate-180" /></Button>
              {step < total && <Button variant="ghost" onClick={() => setStep(total)}><Eye aria-hidden="true" />{t("all")}</Button>}
            </div>
            <div className="flex gap-1" role="group" aria-label={t("viewLabel")}>
              {(["doors", "top", "side"] as const).map((v) => (
                <Button key={v} size="sm" variant={view === v ? "default" : "outline"} aria-pressed={view === v} onClick={() => setView(v)}>{t(`views.${v}`)}</Button>
              ))}
            </div>
          </div>
          {current && step < total && (
            <p className="flex items-center gap-2 text-sm"><StopTag stop={current.stop} /><span><strong>{current.name}</strong> <span className="font-mono tracking-wider text-muted-foreground">{current.code}</span> · {where(current)}</span></p>
          )}
        </div>
      )}

      <ul className="flex flex-wrap gap-2" aria-label={t("legend")}>
        {seqs.map((n) => <li key={n} className="flex items-center gap-2 rounded-pill border border-border bg-card py-1 pe-3 ps-1 text-sm"><StopTag stop={n} className="rounded-pill" />{t("stopName", { n, name: name(n) })}</li>)}
      </ul>

      <section aria-labelledby="load-order" className="grid gap-2">
        <h3 id="load-order" className="font-semibold">{t("order", { count: total })}</h3>
        <p className="text-sm text-muted-foreground">{t(input.kind === "return" ? "orderHintReturn" : "orderHint")}</p>
        <ol className="grid gap-1">
          {plan.placements.map((p) => (
            <li key={p.code}>
              <button
                type="button" onClick={() => setStep(p.step)} aria-current={p.step === step && step < total ? "step" : undefined}
                className={cn("flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-1.5 text-start hover:bg-muted", p.step === step && step < total && "bg-muted ring-1 ring-border")}
              >
                <span className="w-7 shrink-0 text-end text-sm tabular-nums text-muted-foreground">{p.step}.</span>
                <StopTag stop={p.stop} />
                <span className="min-w-0 flex-1 text-sm"><span className="font-medium">{p.name}</span> <span className="font-mono tracking-wider text-muted-foreground">{p.code}</span><br /><span className="text-muted-foreground">{where(p)}</span></span>
              </button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
