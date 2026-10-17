"use client";

import { Canvas } from "@react-three/fiber";
import { ArrowLeft, ChevronLeft, ChevronRight, CircleDashed, Footprints, Pause, Play, RotateCcw, Route, UserRoundSearch } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { MapStore } from "@/lib/teams/map";
import type { TeamMember } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { type AB, floorFrame } from "../store-floor";
import { initials } from "../../format";
import { MemberRow } from "../store-list";
import { buildInterior, type WalkStand } from "./interior";
import { findPath, nearestFree, pathLength, roundOrder, standStop, walkGrid } from "./nav";
import { type Look, StoreScene } from "./store-scene";
import { ROUND_SPEED, Walker, WALK_SPEED } from "./walker";

/** How long the round stays at a stand before walking on (WCAG 2.2.2: it can be paused). */
const STAY_MS = 6000;
/** A long way across a big store goes faster, so no leg takes much more than this (seconds). */
const LEG_SECONDS = 9;
const MAX_SPEED = 9;
const paceFor = (path: AB[], base: number) => Math.min(MAX_SPEED, Math.max(base, pathLength(path) / LEG_SECONDS));

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Phones, small tablets and low-memory devices: no mirror floor, fewer pixels. */
const lightDevice = () => {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return window.matchMedia("(pointer: coarse), (max-width: 1023px)").matches || (memory !== undefined && memory <= 4);
};

function readLook(): Look {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return { accent: v("--accent"), accentStrong: v("--accent-strong"), onAccent: v("--on-accent"), brand: v("--primary"), font: getComputedStyle(document.body).fontFamily };
}

type Mode = "round" | "free";

/**
 * Walking in a team store (README 6.4, store view): a real-scale hypermarket built around the stands of the plan,
 * at eye height. The guided round walks the aisles from the entrance to every stand, stops in front of each promoter
 * and shows who they are; or the PM walks freely (drag to look, tap the floor or a stand, arrow keys).
 * Opened from the store plan; a modal <dialog>, so Escape leaves and the page behind is inert.
 */
export default function StoreWalk({ store, live, dayName, onClose, onReplace, onCover }: {
  store: MapStore;
  live: boolean;
  dayName: string;
  /** "lost": the browser stopped the 3D (out of graphics memory). */
  onClose: (reason?: "lost") => void;
  onReplace: (member: TeamMember) => void;
  onCover: () => void;
}) {
  const t = useTranslations("App.teams.map");
  const dialog = React.useRef<HTMLDialogElement>(null);
  const you = React.useRef<SVGGElement>(null);
  const tags = React.useRef(new Map<string, HTMLElement>());
  /** The stand we are walking to: its tag stays visible behind shelves, like a destination marker. */
  const goal = React.useRef<string | null>(null);
  const invalidate = React.useRef<() => void>(() => {});
  const timer = React.useRef<number | undefined>(undefined);

  const interior = React.useMemo(() => buildInterior(floorFrame(store)), [store]);
  const grid = React.useMemo(() => {
    const { minA, maxA, minB, maxB } = interior.extent;
    return walkGrid(interior, Math.max(0.5, Math.sqrt(((maxA - minA) * (maxB - minB)) / 120_000)));
  }, [interior]);
  const [walker] = React.useState(() => new Walker(grid, nearestFree(grid, interior.entrance) ?? interior.entrance, 0));
  const stops = React.useMemo(() => interior.stands.map((s) => ({ stand: s, ...standStop(grid, s) })), [interior, grid]);
  const order = React.useMemo(() => roundOrder(walker.pos, stops.map((s) => s.at)).map((i) => stops[i]), [stops, walker]);
  const [look] = React.useState(readLook);
  const [light] = React.useState(lightDevice);
  const departments = t.raw("walk.departments") as string[];

  const [mode, setMode] = React.useState<Mode>("round");
  const [step, setStep] = React.useState(-1); // index in `order`; -1 before the first stand
  const [paused, setPaused] = React.useState(false);
  const [card, setCard] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);
  const [shown, setShown] = React.useState(false);

  const close = React.useRef(onClose);
  React.useEffect(() => {
    close.current = onClose;
  });
  // Leaving the store frees the 3D context on purpose (React Three Fiber forces a context loss when the scene
  // unmounts): only a loss while we are still inside means the browser stopped the 3D. A layout effect, so it is
  // cleared before the scene below it is torn down.
  const inside = React.useRef(false);
  React.useLayoutEffect(() => {
    inside.current = true;
    return () => {
      inside.current = false;
    };
  }, []);
  React.useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (!d.open) d.showModal();
    const cancel = () => close.current();
    d.addEventListener("close", cancel); // Escape
    return () => {
      d.removeEventListener("close", cancel);
      window.clearTimeout(timer.current);
    };
  }, []);

  const nudge = React.useCallback(() => invalidate.current(), []);
  const name = React.useCallback((s: Pick<WalkStand, "place">) => s.place ?? t("plan.noPlace"), [t]);
  const tagLabel = React.useCallback(
    (s: WalkStand) => (s.members.length ? t("plan.standLabel", { place: name(s), names: s.members.map((m) => m.promoter.name).join(", ") }) : t("plan.standEmpty", { place: name(s) })),
    [t, name],
  );
  const tagText = React.useCallback((s: WalkStand) => (s.members.length ? s.members.map((m) => m.promoter.name.split(" ")[0]).join(", ") : t("plan.nobody")), [t]);

  /** Walk (or jump, with reduced motion) to a stand, face its promoter, then show its card. */
  const visit = React.useCallback(
    (key: string, speed: number, then?: () => void) => {
      const stop = stops.find((s) => s.stand.key === key);
      if (!stop) return;
      window.clearTimeout(timer.current);
      setCard(null);
      goal.current = key;
      const arrived = () => {
        setCard(key);
        then?.();
      };
      if (reducedMotion()) {
        walker.teleport(stop.at, stop.look);
        arrived();
      } else {
        const path = findPath(grid, walker.pos, stop.at) ?? [walker.pos, stop.at];
        walker.walk(path, paceFor(path, speed), () => walker.lookAt(stop.look, 1.55, arrived));
      }
      nudge();
    },
    [stops, grid, walker, nudge],
  );

  const goStep = React.useCallback(
    (i: number) => {
      if (i >= order.length) {
        setDone(true); // the last stand's card stays, with the summary under it
        goal.current = null;
        return;
      }
      setDone(false);
      setStep(i);
      visit(order[i].stand.key, ROUND_SPEED);
    },
    [order, visit],
  );

  // The round walks on by itself after a while at each stand, unless paused.
  React.useEffect(() => {
    if (mode !== "round" || paused || done || step < 0 || card !== order[step]?.stand.key) return;
    timer.current = window.setTimeout(() => goStep(step + 1), STAY_MS);
    return () => window.clearTimeout(timer.current);
  }, [mode, paused, done, step, card, order, goStep]);

  // Start the round once the store is on screen.
  React.useEffect(() => {
    if (!shown || mode !== "round" || step >= 0 || !order.length) return;
    const start = window.setTimeout(() => goStep(0), reducedMotion() ? 0 : 900);
    return () => window.clearTimeout(start);
  }, [shown, mode, step, order, goStep]);

  function chooseMode(next: Mode) {
    setMode(next);
    setPaused(false);
    walker.pause(false);
    window.clearTimeout(timer.current);
    if (next === "free") {
      walker.stop();
      setDone(false);
    } else {
      setStep(-1);
      setCard(null);
    }
    nudge();
  }

  function togglePause() {
    const next = !paused;
    setPaused(next);
    walker.pause(next);
    nudge();
  }

  const onFloor = React.useCallback(
    (p: AB) => {
      if (mode === "round") return; // the round decides where to go; switch to "walk freely" to roam
      setCard(null);
      goal.current = null;
      if (reducedMotion()) {
        const to = nearestFree(grid, p);
        if (to) walker.teleport(to);
      } else {
        const path = findPath(grid, walker.pos, p);
        if (path) walker.walk(path, paceFor(path, WALK_SPEED));
      }
      nudge();
    },
    [mode, grid, walker, nudge],
  );

  const onStand = React.useCallback(
    (key: string) => {
      if (mode === "round") {
        const i = order.findIndex((o) => o.stand.key === key);
        if (i >= 0) goStep(i);
        return;
      }
      visit(key, WALK_SPEED);
    },
    [mode, order, goStep, visit],
  );

  const keyFor = (e: React.KeyboardEvent): Parameters<Walker["keys"]["add"]>[0] | null => {
    switch (e.key) {
      case "ArrowUp": case "w": case "W": case "z": case "Z": return "fwd";
      case "ArrowDown": case "s": case "S": return "back";
      case "ArrowLeft": return "turnL";
      case "ArrowRight": return "turnR";
      case "a": case "A": case "q": case "Q": return "left";
      case "d": case "D": return "right";
      case "Shift": return "fast";
      default: return null;
    }
  };
  function keyDown(e: React.KeyboardEvent) {
    const k = keyFor(e);
    if (!k) return;
    e.preventDefault();
    if (mode === "round") chooseMode("free"); // taking the keys means walking freely
    walker.stop();
    walker.keys.add(k);
    nudge();
  }
  function keyUp(e: React.KeyboardEvent) {
    const k = keyFor(e);
    if (k) walker.keys.delete(k);
  }

  function minimapTap(e: React.MouseEvent<SVGSVGElement>) {
    const svg = e.currentTarget;
    const m = svg.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    if (mode === "round") chooseMode("free");
    const target = { a: interior.extent.minA + p.x, b: interior.extent.maxB - p.y };
    setCard(null);
    const path = findPath(grid, walker.pos, target);
    if (path) {
      if (reducedMotion()) walker.teleport(path.at(-1)!);
      else walker.walk(path, paceFor(path, WALK_SPEED * 2));
    }
    nudge();
  }

  const current = card ? interior.stands.find((s) => s.key === card) ?? null : null;
  const { minA, maxA, minB, maxB } = interior.extent;
  const staffedCount = interior.stands.filter((s) => s.members.length).length;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="walk-title"
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-background p-0 text-foreground backdrop:bg-background"
    >
      <div className="relative size-full">
        <div
          tabIndex={0}
          role="application"
          aria-label={t("walk.canvas", { store: store.name })}
          onKeyDown={keyDown}
          onKeyUp={keyUp}
          onBlur={() => walker.keys.clear()}
          className="absolute inset-0 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring"
        >
          <Canvas
            frameloop="demand"
            dpr={light ? [1, 1.25] : [1, 2]}
            gl={{ antialias: !light, powerPreference: "high-performance" }}
            camera={{ fov: 68, near: 0.1, far: 110 }}
            onCreated={({ gl }) => {
              gl.domElement.addEventListener("webglcontextlost", (e) => {
                if (!inside.current || !gl.domElement.isConnected) return; // we are leaving: not a failure
                e.preventDefault();
                close.current("lost");
              });
              window.setTimeout(() => setShown(true), 60);
            }}
          >
            <StoreScene
              interior={interior}
              walker={walker}
              look={look}
              light={light}
              departments={departments}
              selected={card}
              standName={name}
              storeName={store.name}
              onFloor={onFloor}
              you={you}
              tags={tags}
              grid={grid}
              goal={goal}
              onInvalidate={(fn) => { invalidate.current = fn; }}
            />
          </Canvas>
        </div>

        {/* Name tags over the promoters: real buttons, in the page's order, moved every frame by the scene. */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {interior.stands.map((s) => {
            const staffed = s.members.length > 0;
            return (
              <button
                key={s.key}
                ref={(el) => { if (el) tags.current.set(s.key, el); else tags.current.delete(s.key); }}
                type="button"
                aria-label={tagLabel(s)}
                aria-pressed={card === s.key}
                onClick={() => onStand(s.key)}
                // Screen position from the 3D projection: physical pixels from the top left, in any writing direction.
                style={{ left: 0, top: 0, visibility: "hidden" }}
                className={cn(
                  "pointer-events-auto absolute flex min-h-11 items-center gap-2 whitespace-nowrap rounded-pill border bg-card py-1 pe-3 ps-1 text-sm font-semibold text-card-foreground shadow-[var(--shadow-float)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  card === s.key ? "border-2 border-primary" : "border-border",
                  !staffed && "border-dashed border-input ps-3 text-muted-foreground",
                )}
              >
                {staffed && (
                  <span aria-hidden="true" className="flex -space-x-2">
                    {s.members.slice(0, 2).map((m) => (
                      <span key={m.id} className={cn("grid size-8 place-items-center rounded-pill text-xs font-bold ring-2 ring-card", live ? "bg-success-soft text-success" : "bg-info-soft text-info")}>{initials(m.promoter.name)}</span>
                    ))}
                  </span>
                )}
                <span aria-hidden="true">{tagText(s)}</span>
              </button>
            );
          })}
        </div>

        {/* Entering: the store fades in from the page colour (opacity only). */}
        <div aria-hidden="true" className={cn("pointer-events-none absolute inset-0 bg-background motion-safe:transition-opacity motion-safe:duration-500", shown ? "opacity-0" : "opacity-100")} />

        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-wrap items-center gap-2 bg-gradient-to-b from-background/95 to-transparent p-2 pb-6 sm:p-3 sm:pb-8">
          <Button variant="outline" className="pointer-events-auto shadow-[var(--shadow-float)]" onClick={() => onClose()}>
            <ArrowLeft />{t("walk.leave")}
          </Button>
          <div className="min-w-0 flex-1">
            <h2 id="walk-title" className="truncate font-semibold">{t("plan.title", { store: store.name })}</h2>
            <p className="truncate text-sm text-muted-foreground">{t("walk.lead", { day: dayName, count: interior.stands.length })}</p>
          </div>
          <div role="radiogroup" aria-label={t("walk.mode")} className="pointer-events-auto inline-flex rounded-pill border border-input bg-card p-1 shadow-[var(--shadow-float)]">
            {(["round", "free"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={mode === m}
                onClick={() => chooseMode(m)}
                className={cn("inline-flex min-h-11 items-center gap-2 rounded-pill px-3 text-sm font-medium", mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
              >
                {m === "round" ? <Route className="size-4" aria-hidden="true" /> : <Footprints className="size-4" aria-hidden="true" />}
                {t(m === "round" ? "walk.round" : "walk.free")}
              </button>
            ))}
          </div>
        </div>

        {/* Minimap: where you are and the stands; tap to walk there. The panel lists the same stands as buttons. */}
        <div className="absolute end-2 top-28 z-10 w-32 rounded-md border border-border bg-card/90 p-1 shadow-[var(--shadow-float)] sm:end-3 sm:top-20 sm:w-52">
          <svg viewBox={`0 0 ${maxA - minA} ${maxB - minB}`} role="img" aria-label={t("walk.minimap")} className="block h-auto w-full cursor-pointer" onClick={minimapTap}>
            <polygon points={interior.outline.map((p) => `${p.a - minA},${maxB - p.b}`).join(" ")} className="fill-muted stroke-input" strokeWidth={(maxA - minA) / 120} />
            {interior.gondolas.map((g, i) => (
              <rect key={i} x={g.a - g.w / 2 - minA} y={maxB - g.b - g.d / 2} width={g.w} height={g.d} className="fill-muted-foreground/40" />
            ))}
            {interior.stands.map((s) => (
              <circle key={s.key} cx={s.a - minA} cy={maxB - s.b} r={Math.max(1.4, (maxA - minA) / 45)} className={cn(s.members.length ? "fill-pop" : "fill-card stroke-warning", card === s.key && "stroke-primary")} strokeWidth={(maxA - minA) / 150} />
            ))}
            <g ref={you}>
              <path d={`M0 ${-(maxA - minA) / 22} L${(maxA - minA) / 40} ${(maxA - minA) / 60} L${-(maxA - minA) / 40} ${(maxA - minA) / 60} Z`} className="fill-primary stroke-card" strokeWidth={(maxA - minA) / 200} />
            </g>
          </svg>
        </div>

        {/* Bottom panel: the stand in front of you, the round's controls, or the list of stands. */}
        <section aria-live="polite" className="absolute inset-x-2 bottom-2 z-10 grid max-h-[45%] gap-2 overflow-y-auto rounded-lg border border-border bg-card p-3 shadow-[var(--shadow-float)] sm:inset-x-auto sm:bottom-3 sm:start-3 sm:w-[25rem]">
          <>
              {mode === "round" && !done && step >= 0 && order[step] && (
                <p className="text-sm text-muted-foreground">{t("walk.stop", { number: step + 1, count: order.length })}</p>
              )}
              {current ? (
                <div className="grid gap-1">
                  <h3 className="font-semibold">{name(current)}</h3>
                  {current.members.length ? (
                    <ul className="divide-y divide-border">{current.members.map((m) => <MemberRow key={m.id} member={m} live={live} onReplace={() => onReplace(m)} />)}</ul>
                  ) : (
                    <div className="grid justify-items-start gap-2">
                      <p className="flex items-center gap-2 text-sm text-muted-foreground"><CircleDashed className="size-4" aria-hidden="true" />{t("plan.nobody")}</p>
                      {store.uncovered && <Button size="sm" onClick={onCover}><UserRoundSearch />{t("findCover")}</Button>}
                    </div>
                  )}
                </div>
              ) : mode === "round" ? (
                <p className="text-sm text-muted-foreground">{order.length ? t("walk.walking") : t("plan.noStands")}</p>
              ) : (
                <p className="text-sm text-muted-foreground">{t("walk.hint")}</p>
              )}
              {done ? (
                <>
                  <p className="font-semibold">{t("walk.roundDone", { count: order.length, staffed: staffedCount })}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => { setDone(false); goStep(0); }}><RotateCcw />{t("walk.again")}</Button>
                    <Button size="sm" variant="outline" onClick={() => chooseMode("free")}><Footprints />{t("walk.free")}</Button>
                  </div>
                </>
              ) : mode === "round" && order.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={step <= 0} onClick={() => goStep(step - 1)}><ChevronLeft />{t("walk.previous")}</Button>
                  <Button size="sm" variant="outline" onClick={togglePause} aria-pressed={paused}>{paused ? <Play /> : <Pause />}{t(paused ? "walk.resume" : "walk.pause")}</Button>
                  <Button size="sm" onClick={() => goStep(step + 1)}>{t("walk.next")}<ChevronRight /></Button>
                </div>
              )}
              {mode === "free" && interior.stands.length > 0 && (
                <div className="grid gap-1">
                  <p className="text-sm font-medium">{t("walk.goTo")}</p>
                  <div className="flex flex-wrap gap-2">
                    {interior.stands.map((s) => (
                      <Button key={s.key} size="sm" variant={card === s.key ? "default" : "outline"} onClick={() => onStand(s.key)} aria-pressed={card === s.key}>
                        {name(s)}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
          </>
        </section>
      </div>
    </dialog>
  );
}
