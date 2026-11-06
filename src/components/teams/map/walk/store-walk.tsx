"use client";

import { Canvas } from "@react-three/fiber";
import { ArrowLeft, Box, ChevronLeft, ChevronRight, CircleCheck, CircleDashed, ClipboardCheck, Footprints, Paintbrush, Pause, Play, Plus, RotateCcw, Users, Route, Smartphone, TriangleAlert, UserRoundSearch, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/client/api";
import type { CatalogStore, ScanTransform } from "@/lib/stores/schemas";
import { type MapStore, standKey } from "@/lib/teams/map";
import { CHECK_ITEMS, type Inspection, type TeamMember } from "@/lib/teams/schemas";
import { cn } from "@/lib/utils";
import { freeSpot } from "../placement";
import { type AB, floorFrame, planRoom, spotOfAB } from "../store-floor";
import { formatDay, initials } from "../../format";
import { inCatalog, type StandDraft, StandEditor } from "../stand-editor";
import { type Added, addedMessages, StandTeamDialog, standMembers, type TeamStand } from "../stand-team";
import { MemberRow } from "../store-list";
import { NO_CHECKS, StandChecklist, type StandState, tally, toStandBody } from "./checklist";
import { Joystick, startAmbience, startPhoneLook } from "./controls";
import { buildInterior, type WalkStand } from "./interior";
import { findPath, type Grid, nearestFree, pathLength, roundOrder, standStop, walkGrid } from "./nav";
import { entranceHere, floorHeight, guessAlignment, openGrid, placePoints, SCAN_ENTRANCE, scanGrid, scanRoom, scanStands, turnOf } from "./scan-nav";
import { StoreScene } from "./store-scene";
import { readLook } from "./stand-models";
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

type Mode = "round" | "free";

/**
 * Walking in a team store (README 6.4, store view): a real-scale hypermarket built around the stands of the plan,
 * at eye height. The guided round walks the aisles from the entrance to every stand, stops in front of each promoter
 * and shows who they are; or the PM walks freely (drag to look, tap the floor or a stand, arrow keys).
 * Opened from the store plan; a modal <dialog>, so Escape leaves and the page behind is inert.
 */
export default function StoreWalk({ store, team, day, live, today, dayName, onClose, onReplace, onCover }: {
  store: MapStore;
  /** The caller's whole team (a stand's promoters on every day, for "Promoters"). */
  team: TeamMember[];
  /** The map's day. */
  day: string;
  /** Today: the round is an inspection (check each stand, save the visit); another day it only shows the stands. */
  live: boolean;
  today: string;
  dayName: string;
  /** "lost": the browser stopped the 3D (out of graphics memory). */
  onClose: (reason?: "lost") => void;
  onReplace: (member: TeamMember) => void;
  onCover: () => void;
}) {
  const t = useTranslations("App.teams.map");
  const tTeams = useTranslations("App.teams");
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
  // The real store from its 3D scan (shown first when there is one), or the drawn store. Alignment and stand spots
  // are edited here and saved for every PM (the catalog is shared).
  const router = useRouter();
  const scan = store.catalog?.scan ?? null;
  const [view, setView] = React.useState<"scan" | "drawn">(scan ? "scan" : "drawn");
  const [align, setAlign] = React.useState<ScanTransform | null>(scan?.transform ?? null);
  const [spots, setSpots] = React.useState(scan?.spots ?? []);
  const [alignDirty, setAlignDirty] = React.useState(false);
  const [alignSave, setAlignSave] = React.useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [raw, setRaw] = React.useState<Float32Array | null>(null);
  const [scanState, setScanState] = React.useState<"loading" | "ready" | "failed">("loading");
  const [scanPct, setScanPct] = React.useState(0);
  const showScan = view === "scan" && scan !== null && align !== null && scanState !== "failed";
  const scanPoints = React.useMemo(() => (raw && align ? placePoints(raw, align) : null), [raw, align]);
  const scanWalk = React.useMemo(() => (scanPoints ? scanGrid(scanPoints) : openGrid()), [scanPoints]);
  const activeGrid: Grid = showScan ? scanWalk : grid;
  // In the scan, a stand not placed yet waits on the nearest free spot ahead of the entrance (never inside a shelf).
  // Those waiting are spread on free spots one by one, each clear of the others (placement rules), never piled up.
  const stands = React.useMemo(() => {
    if (!showScan) return interior.stands;
    const all = scanStands(interior.stands, spots);
    const kept = all.filter((st) => st.placed).map((st) => ({ a: st.a, b: st.b, name: st.place }));
    return all.map((st) => {
      if (st.placed) return st;
      const at = freeSpot(scanRoom(scanWalk, kept), st)?.at ?? nearestFree(scanWalk, st) ?? st;
      kept.push({ ...at, name: st.place });
      return { ...st, a: at.a, b: at.b };
    });
  }, [showScan, interior, spots, scanWalk]);
  const entrance = showScan ? SCAN_ENTRANCE : interior.entrance;
  const [walker] = React.useState(() => new Walker(activeGrid, nearestFree(activeGrid, entrance) ?? entrance, 0));
  const stops = React.useMemo(() => stands.map((s) => ({ stand: s, ...standStop(activeGrid, s) })), [stands, activeGrid]);
  const order = React.useMemo(() => roundOrder(entrance, stops.map((s) => s.at)).map((i) => stops[i]), [stops, entrance]);
  // The minimap's frame: the drawn store, or the area the scan covers.
  const mapExtent = React.useMemo(
    () => (showScan ? { minA: scanWalk.minA, maxA: scanWalk.minA + scanWalk.cols * scanWalk.cell, minB: scanWalk.minB, maxB: scanWalk.minB + scanWalk.rows * scanWalk.cell } : interior.extent),
    [showScan, scanWalk, interior],
  );
  // The scan's walkable area as a picture for the minimap (blocked cells shaded).
  const scanMap = React.useMemo(() => {
    if (!showScan || !scanPoints) return null;
    const c = document.createElement("canvas");
    c.width = scanWalk.cols;
    c.height = scanWalk.rows;
    const g = c.getContext("2d")!;
    const css = getComputedStyle(document.documentElement);
    g.fillStyle = css.getPropertyValue("--muted").trim();
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = css.getPropertyValue("--ink-muted").trim();
    for (let r = 0; r < scanWalk.rows; r++) for (let col = 0; col < scanWalk.cols; col++) if (scanWalk.blocked[r * scanWalk.cols + col]) g.fillRect(col, scanWalk.rows - 1 - r, 1, 1);
    return c.toDataURL();
  }, [showScan, scanPoints, scanWalk]);
  const [look] = React.useState(readLook);
  const [light] = React.useState(lightDevice);
  const [coarse] = React.useState(() => window.matchMedia("(pointer: coarse)").matches);
  const [still] = React.useState(reducedMotion);
  const canTilt = coarse && "DeviceOrientationEvent" in window;
  // Phone look (gyroscope) and the store's sound: off until the PM turns them on; stopped when leaving.
  const [tilt, setTilt] = React.useState(false);
  const [sound, setSound] = React.useState(false);
  const stopTilt = React.useRef<(() => void) | null>(null);
  const stopSound = React.useRef<(() => void) | null>(null);
  React.useEffect(
    () => () => {
      stopTilt.current?.();
      stopSound.current?.();
    },
    [],
  );
  const panel = React.useRef<HTMLElement>(null);
  const [panelHeight, setPanelHeight] = React.useState(0);
  React.useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPanelHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const departments = t.raw("walk.departments") as Record<string, string>;

  const [mode, setMode] = React.useState<Mode>("round");
  const [step, setStep] = React.useState(-1); // index in `order`; -1 before the first stand
  const [paused, setPaused] = React.useState(false);
  const [card, setCard] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);
  const [shown, setShown] = React.useState(false);
  // The inspection (today only): what was checked at each stand, by stand key, and whether it is saved.
  const [checks, setChecks] = React.useState<Record<string, StandState>>({});
  const [save, setSave] = React.useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [announce, setAnnounce] = React.useState("");

  // Today's inspection of this store, if the PM already saved one: the checks start from it.
  React.useEffect(() => {
    if (!live) return;
    let stale = false;
    api<Inspection[]>("/api/teams/inspections").then((r) => {
      if (stale || !r.ok) return;
      const mine = r.data.find((i) => i.day === today && i.storeName === store.name && i.location.lat === store.lat && i.location.lng === store.lng);
      if (!mine) return;
      setChecks((now) => {
        const next = { ...now };
        for (const s of mine.stands) {
          const people = Object.fromEntries(s.promoters.filter((p) => p.check !== null).map((p) => [p.id, p.check]));
          next[standKey(s.place)] ??= { checks: s.checks, note: s.note ?? "", ...(Object.keys(people).length && { people }) };
        }
        return next;
      });
      setSave("saved");
    });
    return () => {
      stale = true;
    };
  }, [live, today, store.name, store.lat, store.lng]);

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

  // The walker walks the grid of what is shown; switching between the scan and the drawn store starts again at the
  // entrance, with the round from the start.
  React.useEffect(() => {
    walker.setGrid(activeGrid);
    nudge();
  }, [walker, activeGrid, nudge]);
  /** Switching between the scan and the drawn store starts again at its entrance, with the round from the start. */
  function startOver(kind: "scan" | "drawn") {
    const at = kind === "scan" ? SCAN_ENTRANCE : nearestFree(grid, interior.entrance) ?? interior.entrance;
    walker.teleport(at);
    walker.setLook(0, -0.05);
    window.clearTimeout(timer.current);
    goal.current = null;
    setStep(-1);
    setCard(null);
    setDone(false);
    nudge();
  }
  function chooseView(next: "scan" | "drawn") {
    if (next === view) return;
    setView(next);
    startOver(next === "scan" && scanState !== "failed" ? "scan" : "drawn");
  }
  /** The scan's points arrived. A new scan (never aligned) is stood upright with its floor at 0; the PM then sets the entrance and saves. */
  function receivePoints(points: Float32Array) {
    setRaw(points);
    const t0 = scan?.transform;
    if (!t0 || t0.x || t0.y || t0.z || t0.yaw || t0.scale !== 1 || t0.up !== "y") return;
    const guess = guessAlignment(points);
    if (!guess) return;
    setAlign((now) => (now ? { ...now, ...guess } : now));
    setAlignDirty(true);
  }
  function scanFailed() {
    setScanState("failed");
    startOver("drawn");
  }

  function nudgeAlign(change: (t: ScanTransform) => ScanTransform) {
    setAlign((now) => (now ? change(now) : now));
    setAlignDirty(true);
    setAlignSave("idle");
  }
  function findFloor() {
    if (!raw || !align) return;
    const f = floorHeight(placePoints(raw, { ...align, y: 0 }));
    if (f !== null) nudgeAlign((t) => ({ ...t, y: -f }));
  }
  function entranceIsHere() {
    if (!align) return;
    setAlign(entranceHere(align, walker.pos, walker.yaw));
    setAlignDirty(true);
    setAlignSave("idle");
    walker.teleport(SCAN_ENTRANCE);
    walker.setLook(0, -0.05);
    nudge();
  }
  async function saveScanSettings(body: { transform?: ScanTransform; spots?: typeof spots }) {
    const id = store.catalog?.id;
    if (!id) return false;
    const r = await api(`/api/stores/${id}/scan/settings`, { method: "PATCH", body });
    if (r.ok) startTransition(() => router.refresh());
    return r.ok;
  }
  async function saveAlignment() {
    if (!align) return;
    setAlignSave("saving");
    const ok = await saveScanSettings({ transform: align });
    setAlignSave(ok ? "saved" : "failed");
    if (ok) setAlignDirty(false);
  }
  /**
   * A spot for a stand in front of you (2.6 m ahead, or the nearest free one): the same rules as on the plan
   * (placement.ts), never in a shelf or a wall, on another stand (or on you), or in the way in. Null when there is none.
   */
  const aheadOfYou = (except: string | null) => {
    const others = [...stands.filter((s) => s.key !== except).map((s) => ({ a: s.a, b: s.b, name: s.place })), { ...walker.pos, name: null }];
    const room = showScan ? scanRoom(scanWalk, others) : { ...planRoom(store, except), others };
    return freeSpot(room, { a: walker.pos.a + Math.sin(walker.yaw) * 2.6, b: walker.pos.b + Math.cos(walker.yaw) * 2.6 })?.at ?? null;
  };
  /** The stand goes in front of you (or the nearest free spot), facing you. */
  async function placeStandHere(key: string) {
    const at = aheadOfYou(key);
    if (!at) return setAnnounce(t("walk.noRoom"));
    const spot = { key, x: at.a, z: -at.b, yaw: turnOf({ a: -Math.sin(walker.yaw), b: -Math.cos(walker.yaw) }) };
    const next = [...spots.filter((p) => p.key !== key), spot];
    setSpots(next);
    const ok = await saveScanSettings({ spots: next });
    setAnnounce(t(ok ? "walk.scan.placed" : "walk.scan.placeFailed"));
    nudge();
  }
  // Adding a stand from a model where you stand, or customizing the one in front of you (catalog stores).
  const [draft, setDraft] = React.useState<StandDraft | null>(null);
  const [staffing, setStaffing] = React.useState<TeamStand | null>(null);
  // The store as the stand editor needs it: in the shared catalog (added on the fly the first time).
  const [editing, setEditing] = React.useState<MapStore | null>(null);
  async function openEditor(next: StandDraft) {
    const s = await inCatalog(store);
    if (!s) return setAnnounce(t("stands.catalogFailed"));
    if (!store.catalog) startTransition(() => router.refresh());
    setEditing(s);
    setDraft(next);
  }
  /** Where a stand added in the drawn store goes: you turn to it once it is saved. */
  const newSpot = React.useRef<AB | null>(null);
  function addStandHere() {
    const at = aheadOfYou(null);
    if (!at) return setAnnounce(t("walk.noRoom"));
    if (showScan) return void openEditor({ stand: null });
    newSpot.current = at;
    void openEditor({ stand: null, spot: spotOfAB(store, at) });
  }
  function standSaved(saved: CatalogStore, key: string, added: boolean, team?: Added) {
    // In the scan, a new stand also gets its spot there; in the drawn store, it was added at its spot.
    if (added && showScan) void placeStandHere(key);
    else startTransition(() => router.refresh());
    if (added && !showScan && newSpot.current) {
      walker.lookAt(newSpot.current, 1.2);
      nudge();
    }
    const standName = saved.stands.find((x) => x.key === key)?.name ?? "";
    const people = team && addedMessages(tTeams, team, standName, team.added[0]?.startsAt ?? day);
    setAnnounce([t("stands.saved", { name: standName }), people?.notice, people?.error].filter(Boolean).join(" "));
  }
  const [, startTransition] = React.useTransition();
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
        const s = stands.find((x) => x.key === key);
        if (s) setAnnounce(t("walk.arrived", { place: s.place ?? t("plan.noPlace") }));
        then?.();
      };
      if (reducedMotion()) {
        walker.teleport(stop.at, stop.look);
        arrived();
      } else {
        const path = findPath(activeGrid, walker.pos, stop.at) ?? [walker.pos, stop.at];
        walker.walk(path, paceFor(path, speed), () => walker.lookAt(stop.look, 1.55, arrived));
      }
      nudge();
    },
    [stops, activeGrid, walker, nudge, stands, t],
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

  // The round walks on by itself after a while at each stand, unless paused. Today it is an inspection: it waits at
  // each stand until the PM has checked it and taps "Next".
  React.useEffect(() => {
    if (live || mode !== "round" || paused || done || step < 0 || card !== order[step]?.stand.key) return;
    timer.current = window.setTimeout(() => goStep(step + 1), STAY_MS);
    return () => window.clearTimeout(timer.current);
  }, [live, mode, paused, done, step, card, order, goStep]);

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

  async function toggleTilt() {
    if (tilt) {
      stopTilt.current?.();
      stopTilt.current = null;
      setTilt(false);
      return;
    }
    const stop = await startPhoneLook(walker.yaw, (yaw, pitch) => {
      walker.setLook(yaw, pitch ?? walker.pitch);
      nudge();
    });
    stopTilt.current = stop;
    setTilt(stop !== null);
  }

  function toggleSound() {
    if (sound) {
      stopSound.current?.();
      stopSound.current = null;
    } else {
      stopSound.current = startAmbience();
    }
    setSound(!sound);
  }

  const onStick = React.useCallback(
    (x: number, y: number) => {
      if ((x || y) && mode === "round") chooseMode("free"); // walking with the stick means walking freely
      walker.setStick(x, y);
      nudge();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, walker, nudge],
  );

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
        const to = nearestFree(activeGrid, p);
        if (to) walker.teleport(to);
      } else {
        const path = findPath(activeGrid, walker.pos, p);
        if (path) walker.walk(path, paceFor(path, WALK_SPEED));
      }
      nudge();
    },
    [mode, activeGrid, walker, nudge],
  );

  /**
   * Straight to a stand, at once, in either mode: the PM who has no time for the round (or wants one stand) gets its
   * card and check-list now. In the guided round, the round goes on from that stand.
   */
  const jumpTo = React.useCallback(
    (key: string) => {
      const stop = stops.find((x) => x.stand.key === key);
      if (!stop) return;
      window.clearTimeout(timer.current);
      const i = order.findIndex((o) => o.stand.key === key);
      if (mode === "round" && i >= 0) {
        setDone(false);
        setStep(i);
      }
      goal.current = key;
      walker.teleport(stop.at, stop.look);
      setCard(key);
      const st = stands.find((x) => x.key === key);
      if (st) setAnnounce(t("walk.arrived", { place: st.place ?? t("plan.noPlace") }));
      nudge();
    },
    [stops, order, mode, walker, stands, t, nudge],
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
    const target = { a: mapExtent.minA + p.x, b: mapExtent.maxB - p.y };
    setCard(null);
    const path = findPath(activeGrid, walker.pos, target);
    if (path) {
      if (reducedMotion()) walker.teleport(path.at(-1)!);
      else walker.walk(path, paceFor(path, WALK_SPEED * 2));
    }
    nudge();
  }

  const setStand = (key: string, next: StandState) => {
    setChecks((now) => ({ ...now, [key]: next }));
    setSave("idle");
  };
  const totals = interior.stands.reduce(
    (n, s) => {
      const x = tally(checks[s.key]);
      return { checked: n.checked + (x.checked ? 1 : 0), issues: n.issues + x.issues };
    },
    { checked: 0, issues: 0 },
  );
  async function saveVisit() {
    setSave("saving");
    const r = await api<Inspection>("/api/teams/inspections", {
      method: "POST",
      body: {
        storeName: store.name,
        location: { lat: store.lat, lng: store.lng },
        stands: interior.stands.map((s) => ({ place: s.place, ...toStandBody(checks[s.key]) })),
      },
    });
    setSave(r.ok ? "saved" : "failed");
    setAnnounce(t(r.ok ? "walk.check.saved" : "walk.check.saveFailed"));
  }

  const current = card ? stands.find((s) => s.key === card) ?? null : null;
  const { minA, maxA, minB, maxB } = mapExtent;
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
              shoppers={light || still ? 0 : 7}
              onFloor={onFloor}
              you={you}
              tags={tags}
              grid={activeGrid}
              goal={goal}
              stands={stands}
              extent={mapExtent}
              scan={
                showScan && scan && align
                  ? {
                      url: scan.url,
                      format: scan.format,
                      transform: align,
                      onPoints: receivePoints,
                      onProgress: (ok) => setScanState(ok ? "ready" : "loading"),
                      onFailed: scanFailed,
                      onPercent: setScanPct,
                      onFloor,
                    }
                  : null
              }
              onInvalidate={(fn) => { invalidate.current = fn; }}
            />
          </Canvas>
        </div>

        {/* Name tags over the promoters: real buttons, in the page's order, moved every frame by the scene. */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {stands.map((s) => {
            const staffed = s.members.length > 0;
            return (
              <button
                key={s.key}
                ref={(el) => { if (el) tags.current.set(s.key, el); else tags.current.delete(s.key); }}
                type="button"
                aria-label={live && tally(checks[s.key]).checked ? `${tagLabel(s)}. ${tally(checks[s.key]).issues ? t("walk.check.issuesTag", { count: tally(checks[s.key]).issues }) : t("walk.check.checkedTag")}` : tagLabel(s)}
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
                {live && (() => {
                  const x = tally(checks[s.key]);
                  if (!x.checked) return null;
                  return x.issues ? (
                    <span className="inline-flex items-center gap-1 rounded-pill bg-warning-soft px-2 py-0.5 text-xs text-warning">
                      <TriangleAlert className="size-3.5" aria-hidden="true" />{t("walk.check.issuesTag", { count: x.issues })}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-pill bg-success-soft px-2 py-0.5 text-xs text-success">
                      <CircleCheck className="size-3.5" aria-hidden="true" />{t("walk.check.checkedTag")}
                    </span>
                  );
                })()}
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
        <div className="absolute end-2 top-32 z-10 w-28 rounded-md border border-border bg-card/90 p-1 shadow-[var(--shadow-float)] sm:end-3 sm:top-20 sm:w-52">
          <svg viewBox={`0 0 ${maxA - minA} ${maxB - minB}`} role="img" aria-label={t("walk.minimap")} className="block h-auto w-full cursor-pointer" onClick={minimapTap}>
            {showScan ? (
              scanMap && <image href={scanMap} x={0} y={0} width={maxA - minA} height={maxB - minB} preserveAspectRatio="none" style={{ imageRendering: "pixelated" }} />
            ) : (
              <>
                <polygon points={interior.outline.map((p) => `${p.a - minA},${maxB - p.b}`).join(" ")} className="fill-muted stroke-input" strokeWidth={(maxA - minA) / 120} />
                {interior.gondolas.map((g, i) => (
                  <rect key={i} x={g.a - g.w / 2 - minA} y={maxB - g.b - g.d / 2} width={g.w} height={g.d} className="fill-muted-foreground/40" />
                ))}
              </>
            )}
            {stands.map((s) => (
              <circle key={s.key} cx={s.a - minA} cy={maxB - s.b} r={Math.max(1.4, (maxA - minA) / 45)} className={cn(s.members.length ? "fill-pop" : "fill-card stroke-warning", live && tally(checks[s.key]).checked && (tally(checks[s.key]).issues ? "stroke-warning" : "stroke-success"), card === s.key && "stroke-primary")} strokeWidth={(maxA - minA) / 150} />
            ))}
            <g ref={you}>
              <path d={`M0 ${-(maxA - minA) / 22} L${(maxA - minA) / 40} ${(maxA - minA) / 60} L${-(maxA - minA) / 40} ${(maxA - minA) / 60} Z`} className="fill-primary stroke-card" strokeWidth={(maxA - minA) / 200} />
            </g>
          </svg>
        </div>

        {/* Bottom panel: the stand in front of you, the round's controls, or the list of stands. */}
        <p aria-live="polite" className="sr-only">{announce}</p>
        {coarse && <Joystick label={t("walk.joystick")} onMove={onStick} className="absolute end-3 z-10" style={{ bottom: panelHeight + 20 }} />}
        <section ref={panel} aria-label={t("walk.panel")} className="absolute inset-x-2 bottom-2 z-10 grid max-h-[46%] gap-2 overflow-y-auto rounded-lg border border-border bg-card p-3 shadow-[var(--shadow-float)] sm:inset-x-auto sm:bottom-3 sm:start-3 sm:max-h-[70%] sm:w-[26rem]">
          <>
              {scan && (
                <div role="radiogroup" aria-label={t("walk.scan.view")} className="inline-flex justify-self-start rounded-pill border border-input bg-card p-1">
                  {(["scan", "drawn"] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      role="radio"
                      aria-checked={view === v}
                      onClick={() => chooseView(v)}
                      className={cn("inline-flex min-h-11 items-center gap-2 rounded-pill px-3 text-sm font-medium", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground")}
                    >
                      <Box className="size-4" aria-hidden="true" />{t(v === "scan" ? "walk.scan.real" : "walk.scan.drawn")}
                    </button>
                  ))}
                </div>
              )}
              {scan && view === "scan" && scanState === "loading" && <p role="status" className="text-sm text-muted-foreground">{scanPct > 0 && scanPct < 100 ? t("walk.scan.loadingPct", { pct: scanPct }) : t("walk.scan.loading")}</p>}
              {scan && view === "scan" && scanState === "failed" && <p role="status" className="text-sm font-medium text-warning">{t("walk.scan.failed")}</p>}
              {showScan && align && (
                <details className="rounded-md border border-border p-2 text-sm" open={alignDirty || undefined}>
                  <summary className="flex min-h-11 cursor-pointer items-center font-medium">{t("walk.scan.align")}{alignDirty ? ` · ${t("walk.scan.unsaved")}` : ""}</summary>
                  <div className="grid gap-2 pt-1">
                    <p className="text-muted-foreground">{t("walk.scan.alignHint")}</p>
                    <Button size="sm" className="justify-self-start" onClick={entranceIsHere}>{t("walk.scan.entranceHere")}</Button>
                    <fieldset className="flex flex-wrap items-center gap-2">
                      <legend className="mb-1 w-full">{t("walk.scan.up")}</legend>
                      {(["y", "z", "-y"] as const).map((u) => (
                        <Button key={u} size="sm" variant={align.up === u ? "default" : "outline"} aria-pressed={align.up === u} onClick={() => nudgeAlign((x) => ({ ...x, up: u }))}>{t(`walk.scan.ups.${u === "-y" ? "down" : u}`)}</Button>
                      ))}
                    </fieldset>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-24">{t("walk.scan.turn", { deg: Math.round((align.yaw * 180) / Math.PI) })}</span>
                      {[-15, -1, 1, 15].map((d) => (
                        <Button key={d} size="sm" variant="outline" onClick={() => nudgeAlign((x) => ({ ...x, yaw: Math.atan2(Math.sin(x.yaw + (d * Math.PI) / 180), Math.cos(x.yaw + (d * Math.PI) / 180)) }))}>{d > 0 ? `+${d}°` : `${d}°`}</Button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-24">{t("walk.scan.floor", { cm: Math.round(align.y * 100) })}</span>
                      <Button size="sm" variant="outline" onClick={findFloor}>{t("walk.scan.findFloor")}</Button>
                      <Button size="sm" variant="outline" aria-label={t("walk.scan.floorUp")} onClick={() => nudgeAlign((x) => ({ ...x, y: x.y + 0.05 }))}>+5 cm</Button>
                      <Button size="sm" variant="outline" aria-label={t("walk.scan.floorDown")} onClick={() => nudgeAlign((x) => ({ ...x, y: x.y - 0.05 }))}>−5 cm</Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-24">{t("walk.scan.scale", { pct: Math.round(align.scale * 100) })}</span>
                      <Button size="sm" variant="outline" onClick={() => nudgeAlign((x) => ({ ...x, scale: Math.max(0.01, +(x.scale * 0.95).toFixed(4)) }))}>−5%</Button>
                      <Button size="sm" variant="outline" onClick={() => nudgeAlign((x) => ({ ...x, scale: Math.min(100, +(x.scale * 1.05).toFixed(4)) }))}>+5%</Button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" disabled={!alignDirty || alignSave === "saving"} onClick={saveAlignment}>{t(alignSave === "saving" ? "walk.scan.saving" : "walk.scan.save")}</Button>
                      <p aria-live="polite" className={cn("text-sm", alignSave === "failed" ? "text-danger" : "text-muted-foreground")}>{alignSave === "saved" ? t("walk.scan.saved") : alignSave === "failed" ? t("walk.scan.saveFailed") : ""}</p>
                    </div>
                  </div>
                </details>
              )}
              {/* Secondary controls: the store's sound, and on phones looking around by turning the phone. */}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" aria-pressed={sound} onClick={toggleSound}>
                  {sound ? <Volume2 /> : <VolumeX />}{t("walk.sound")}
                </Button>
                {canTilt && (
                  <Button variant="outline" size="sm" aria-pressed={tilt} onClick={toggleTilt}>
                    <Smartphone />{t("walk.tilt")}
                  </Button>
                )}
                {/* Found a good spot while walking: a stand there, with its promoters (the editor picks them too). */}
                <Button variant="outline" size="sm" onClick={addStandHere}>
                  <Plus />{t("walk.addStand")}
                </Button>
              </div>
              {mode === "round" && !done && step >= 0 && order[step] && (
                <p className="text-sm text-muted-foreground">{t("walk.stop", { number: step + 1, count: order.length })}</p>
              )}
              {current ? (
                <div className="grid gap-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">{name(current)}</h3>
                    <div className="flex flex-wrap gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setStaffing({ key: current.key, name: current.place, template: current.config?.template ?? null, tagline: current.config?.tagline ?? null })}>
                        <Users />{t("standTeam.open")}<span className="sr-only">: {name(current)}</span>
                      </Button>
                      {current.key && (
                        <Button size="sm" variant="ghost" onClick={() => void openEditor(current.config ? { stand: current.config } : { stand: null, name: current.place ?? "", spot: current.spot })}>
                          <Paintbrush />{t(current.config ? "stands.customize" : "stands.brand")}<span className="sr-only">: {name(current)}</span>
                        </Button>
                      )}
                    </div>
                  </div>
                  {showScan && (
                    <div className="flex flex-wrap items-center gap-2">
                      {"placed" in current && !current.placed && <p className="text-sm text-warning">{t("walk.scan.notPlaced")}</p>}
                      <Button size="sm" variant="outline" onClick={() => placeStandHere(current.key)}>{t("walk.scan.placeHere")}</Button>
                    </div>
                  )}
                  {current.members.length ? (
                    <ul className="divide-y divide-border">{current.members.map((m) => <MemberRow key={m.id} member={m} live={live} onReplace={() => onReplace(m)} />)}</ul>
                  ) : (
                    <div className="grid justify-items-start gap-2">
                      <p className="flex items-center gap-2 text-sm text-muted-foreground"><CircleDashed className="size-4 shrink-0" aria-hidden="true" />{(() => {
                        const next = standMembers(team, store, current.key).find((m) => m.startsAt > day);
                        return next ? t("plan.next", { name: next.promoter.name, day: formatDay(next.startsAt) }) : t("plan.nobody");
                      })()}</p>
                      {store.uncovered && <Button size="sm" onClick={onCover}><UserRoundSearch />{t("findCover")}</Button>}
                    </div>
                  )}
                  {live ? (
                    <div className="mt-1 border-t border-border pt-2">
                      <StandChecklist
                        id={`check-${standKey(current.place) || "none"}`}
                        people={current.members.map((m) => ({ id: m.promoter.id, name: m.promoter.name }))}
                        value={checks[current.key] ?? { checks: NO_CHECKS, note: "" }}
                        onChange={(v) => setStand(current.key, v)}
                      />
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t("walk.check.notToday")}</p>
                  )}
                </div>
              ) : mode === "round" ? (
                <p className="text-sm text-muted-foreground">{order.length ? t(live && step < 0 ? "walk.check.intro" : "walk.walking") : t("plan.noStands")}</p>
              ) : (
                <p className="text-sm text-muted-foreground">{t("walk.hint")}</p>
              )}
              {live && (done || totals.checked > 0) && (
                <div className="grid gap-2 rounded-md border border-border bg-muted/40 p-2">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <ClipboardCheck className="size-4 shrink-0" aria-hidden="true" />
                    {t("walk.check.summary", { checked: totals.checked, count: interior.stands.length, issues: totals.issues })}
                  </p>
                  {done && totals.issues > 0 && (
                    <ul className="grid gap-0.5 text-sm text-muted-foreground">
                      {interior.stands.flatMap((s) => {
                        const c = checks[s.key];
                        const perPerson = Boolean(c?.people && Object.keys(c.people).length);
                        return [
                          ...CHECK_ITEMS.filter((item) => c?.checks[item] === "issue" && !(perPerson && item === "promoter")).map((item) => (
                            <li key={`${s.key}-${item}`} className="flex items-center gap-1.5"><TriangleAlert className="size-3.5 shrink-0 text-warning" aria-hidden="true" />{name(s)}: {t(`walk.check.items.${item}`)}</li>
                          )),
                          // "There and in uniform", person by person: the name of whom it concerns.
                          ...s.members.filter((m) => c?.people?.[m.promoter.id] === "issue").map((m) => (
                            <li key={`${s.key}-${m.promoter.id}`} className="flex items-center gap-1.5"><TriangleAlert className="size-3.5 shrink-0 text-warning" aria-hidden="true" />{name(s)}: {m.promoter.name}, {t("walk.check.items.promoter")}</li>
                          )),
                        ];
                      })}
                    </ul>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" disabled={save === "saving" || save === "saved" || totals.checked === 0} onClick={saveVisit}>
                      <ClipboardCheck />{t(save === "saving" ? "walk.check.saving" : save === "saved" ? "walk.check.savedShort" : "walk.check.save")}
                    </Button>
                    {save === "saved" && <Link href="/app/rapports" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4">{t("walk.check.openReports")}</Link>}
                  </div>
                  {save === "failed" && <p role="alert" className="text-sm font-medium text-danger">{t("walk.check.saveFailed")}</p>}
                </div>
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
                  {!live && <Button size="sm" variant="outline" onClick={togglePause} aria-pressed={paused}>{paused ? <Play /> : <Pause />}{t(paused ? "walk.resume" : "walk.pause")}</Button>}
                  <Button size="sm" onClick={() => goStep(step + 1)}>{t("walk.next")}<ChevronRight /></Button>
                </div>
              )}
              {interior.stands.length > 0 && (
                <div className="grid gap-1">
                  <p className="text-sm font-medium">{t("walk.goStraight")}</p>
                  <div className="flex flex-wrap gap-2">
                    {interior.stands.map((s) => {
                      const x = tally(checks[s.key]);
                      return (
                        <Button key={s.key} size="sm" variant={card === s.key ? "default" : "outline"} onClick={() => jumpTo(s.key)} aria-pressed={card === s.key}>
                          {name(s)}
                          {live && x.checked > 0 && <span className="text-xs opacity-80">{x.issues ? `· ${t("walk.check.issuesTag", { count: x.issues })}` : `· ${t("walk.check.checkedTag")}`}</span>}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              )}
          </>
        </section>
      </div>
      {draft && editing?.catalog && (
        <StandEditor store={editing} team={team} today={today} day={day} draft={draft} onClose={() => setDraft(null)} onSaved={(saved, key, added) => standSaved(saved, key, !draft.stand && !draft.name, added)} />
      )}
      {staffing && <StandTeamDialog store={store} stand={staffing} team={team} today={today} day={day} onClose={() => setStaffing(null)} />}
    </dialog>
  );
}
