"use client";

import { Environment, Lightformer, MeshReflectorMaterial } from "@react-three/drei";
import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import * as React from "react";
import { DoubleSide, RepeatWrapping, Shape, ShapeGeometry, Vector3 } from "three";
import type { AB } from "../store-floor";
import { deptColour, furnish } from "./furnish";
import { walls as wallGeometry } from "./geometry";
import { COUNTER, type Interior, type WalkStand } from "./interior";
import { floorTexture, productTexture, random, shadowTexture, signTexture, wallTexture } from "./textures";
import { type Grid, lineFree, promoterAt } from "./nav";
import { Promoter } from "./promoter";
import { ScanStore } from "./scan-store";
import { Shoppers } from "./shoppers";
import type { Walker } from "./walker";

export type Look = {
  accent: string;
  accentStrong: string;
  onAccent: string;
  brand: string;
  font: string;
};

export type SceneProps = {
  interior: Interior;
  walker: Walker;
  look: Look;
  /** Phones and small devices: no mirror floor, fewer pixels. */
  light: boolean;
  /** Department names by key (interior.ts DEPARTMENTS), on the hanging signs. */
  departments: Record<string, string>;
  /** The stand whose card is open. */
  selected: string | null;
  /** The stand's name, on its banner. */
  standName: (s: WalkStand) => string;
  /** On the welcome banner over the front of the store. */
  storeName: string;
  /** Shoppers walking the aisles (0 on phones and with reduced motion: they keep the scene drawn all the time). */
  shoppers: number;
  /** The stands to show (the drawn store's, or where they are inside the scan). */
  stands: WalkStand[];
  /** The minimap's frame (for "you" on it). */
  extent: Interior["extent"];
  /** The real store from its 3D scan, shown instead of the drawn one. */
  scan: React.ComponentProps<typeof ScanStore> | null;
  onFloor: (p: AB) => void;
  /** "You" on the minimap, moved every frame. */
  you: React.RefObject<SVGGElement | null>;
  /** The stands' name tags (buttons in the page, over the 3D view), placed above each promoter every frame. */
  tags: React.RefObject<Map<string, HTMLElement>>;
  /** The walking grid: a tag hidden behind shelves is not shown, unless its stand is where we are going (`goal`). */
  grid: Grid;
  goal: React.RefObject<string | null>;
  /** Lets the page ask for a new frame after an input. */
  onInvalidate: (invalidate: () => void) => void;
};

/** Free a texture or geometry once it is replaced or the scene goes away. */
function useDispose(value: { dispose: () => void }) {
  React.useEffect(() => () => value.dispose(), [value]);
}

function outlineShape(outline: AB[]) {
  const shape = new Shape();
  outline.forEach((p, i) => (i ? shape.lineTo(p.a, p.b) : shape.moveTo(p.a, p.b)));
  shape.closePath();
  const g = new ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2); // (a, b) on the floor: x = a, z = -b
  return g;
}

/**
 * The camera follows the walker; frames are drawn only while something moves. Each frame also moves "you" on the
 * minimap and the name tags over the promoters (hidden behind the camera, fading out far away).
 */
function Driver({ walker, you, tags, grid, goal, stands, onInvalidate, extent }: Pick<SceneProps, "walker" | "you" | "tags" | "grid" | "goal" | "onInvalidate"> & { stands: WalkStand[]; extent: Interior["extent"] }) {
  const { camera, invalidate } = useThree();
  React.useEffect(() => onInvalidate(invalidate), [invalidate, onInvalidate]);
  const v = React.useMemo(() => new Vector3(), []);
  useFrame((state, dt) => {
    const busy = walker.update(Math.min(dt, 0.1));
    walker.apply(camera);
    camera.updateMatrixWorld();
    const g = you.current;
    if (g) g.setAttribute("transform", `translate(${walker.pos.a - extent.minA} ${extent.maxB - walker.pos.b}) rotate(${(walker.yaw * 180) / Math.PI})`);
    for (const s of stands) {
      const el = tags.current?.get(s.key);
      if (!el) continue;
      const p = promoterAt(s);
      const d = Math.hypot(p.a - walker.pos.a, p.b - walker.pos.b);
      v.set(p.a, 2.2, -p.b).project(camera);
      const isGoal = goal.current === s.key;
      // Shelves are taller than the eyes: a stand behind them is out of sight (checked up to its counter).
      // (Checked up to 3 m before the promoter: the stand's own counter is blocked on the grid.)
      const near = { a: p.a + ((walker.pos.a - p.a) / d) * 3, b: p.b + ((walker.pos.b - p.b) / d) * 3 };
      const hidden = !isGoal && d > 4 && d <= 34 && !lineFree(grid, walker.pos, near);
      const o = v.z > 1 || hidden || (d > 34 && !isGoal) ? 0 : d > 22 && !isGoal ? 1 - (d - 22) / 12 : 1;
      el.style.opacity = String(o);
      el.style.visibility = o < 0.05 ? "hidden" : "visible";
      el.style.transform = `translate(${((v.x + 1) / 2) * state.size.width}px, ${((1 - v.y) / 2) * state.size.height}px) translate(-50%, -100%)`;
    }
    if (busy) state.invalidate();
  });
  return null;
}

/** Drag on the 3D view to look around. */
function LookControls({ walker }: { walker: Walker }) {
  const { gl, invalidate } = useThree();
  React.useEffect(() => {
    const el = gl.domElement;
    let last: { x: number; y: number } | null = null;
    const down = (e: PointerEvent) => {
      last = { x: e.clientX, y: e.clientY };
    };
    const move = (e: PointerEvent) => {
      if (!last || !e.buttons) return;
      walker.drag(e.clientX - last.x, e.clientY - last.y);
      last = { x: e.clientX, y: e.clientY };
      invalidate();
    };
    const up = () => {
      last = null;
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    el.style.setProperty("touch-action", "none");
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [gl, walker, invalidate]);
  return null;
}

function Shell({ interior, look, light, onFloor }: Pick<SceneProps, "interior" | "look" | "light" | "onFloor">) {
  const floor = React.useMemo(() => outlineShape(interior.outline), [interior]);
  useDispose(floor);
  const ceiling = React.useMemo(() => {
    const g = outlineShape(interior.outline);
    g.translate(0, interior.height, 0);
    return g;
  }, [interior]);
  useDispose(ceiling);
  const wallGeo = React.useMemo(() => wallGeometry(interior.outline, interior.height), [interior]);
  useDispose(wallGeo);
  const tiles = React.useMemo(() => {
    const t = floorTexture();
    t.repeat.set(1 / 2.4, 1 / 2.4);
    return t;
  }, []);
  useDispose(tiles);
  const paint = React.useMemo(() => {
    const t = wallTexture(look.brand, look.accent, interior.height);
    t.wrapT = RepeatWrapping;
    return t;
  }, [look.brand, look.accent, interior.height]);
  useDispose(paint);
  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return; // a drag to look around, not a tap
    e.stopPropagation();
    onFloor({ a: e.point.x, b: -e.point.z });
  };
  return (
    <group>
      <mesh geometry={floor} onClick={click} receiveShadow={false}>
        {light ? (
          <meshStandardMaterial map={tiles} roughness={0.32} metalness={0} envMapIntensity={0.9} />
        ) : (
          <MeshReflectorMaterial map={tiles} resolution={512} blur={[300, 80]} mixBlur={0.8} mixStrength={0.9} mixContrast={1} mirror={0} roughness={0.4} metalness={0} depthScale={0.4} minDepthThreshold={0.6} maxDepthThreshold={1.2} />
        )}
      </mesh>
      <mesh geometry={ceiling}>
        <meshStandardMaterial color="hsl(40, 10%, 90%)" roughness={0.9} side={DoubleSide} />
      </mesh>
      <mesh geometry={wallGeo}>
        <meshStandardMaterial map={paint} roughness={0.85} side={DoubleSide} />
      </mesh>
    </group>
  );
}

function Furniture({ interior, look }: Pick<SceneProps, "interior" | "look">) {
  const geo = React.useMemo(() => furnish(interior, look.accent), [interior, look.accent]);
  React.useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
  const products = React.useMemo(() => productTexture(interior.gondolas.length + 7), [interior]);
  useDispose(products);
  const shadow = React.useMemo(() => shadowTexture(), []);
  useDispose(shadow);
  return (
    <group>
      <mesh geometry={geo.fixtures}>
        <meshStandardMaterial vertexColors roughness={0.45} metalness={0.15} />
      </mesh>
      <mesh geometry={geo.products}>
        <meshStandardMaterial map={products} roughness={0.55} metalness={0} />
      </mesh>
      <mesh geometry={geo.glass}>
        <meshPhysicalMaterial color="hsl(190, 40%, 92%)" transparent opacity={0.18} roughness={0.05} metalness={0} depthWrite={false} />
      </mesh>
      <mesh geometry={geo.lights}>
        <meshBasicMaterial color="hsl(0, 0%, 100%)" toneMapped={false} />
      </mesh>
      <mesh geometry={geo.shadows} renderOrder={1}>
        <meshBasicMaterial map={shadow} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
    </group>
  );
}

function Sign({ at, height, text, colour, font }: { at: AB; height: number; text: string; colour: string; font: string }) {
  const tex = React.useMemo(() => signTexture(text, { background: colour, color: "hsl(0, 0%, 100%)", font, width: 1024, height: 220, stripe: "hsl(0 0% 100% / 0.35)" }), [text, colour, font]);
  useDispose(tex);
  const y = height - 1.1;
  return (
    <group position={[at.a, y, -at.b]}>
      <mesh>
        <planeGeometry args={[2.6, 0.56]} />
        <meshStandardMaterial map={tex} roughness={0.6} />
      </mesh>
      <mesh rotation-y={Math.PI}>
        <planeGeometry args={[2.6, 0.56]} />
        <meshStandardMaterial map={tex} roughness={0.6} />
      </mesh>
      {[-1.1, 1.1].map((x) => (
        <mesh key={x} position={[x, (height - y) / 2 + 0.14, 0]}>
          <cylinderGeometry args={[0.006, 0.006, height - y - 0.28, 4]} />
          <meshBasicMaterial color="hsl(0, 0%, 35%)" />
        </mesh>
      ))}
    </group>
  );
}

function StandModel({ s, look, selected, name }: { s: WalkStand; look: Look; selected: boolean; name: string }) {
  const staffed = s.members.length > 0;
  const banner = React.useMemo(() => signTexture(name, { background: look.accent, color: look.onAccent, font: look.font, width: 512, height: 1280, stripe: look.accentStrong }), [name, look]);
  useDispose(banner);
  const pos = React.useMemo(() => [s.a, 0, -s.b] as const, [s.a, s.b]);
  const turn = Math.atan2(s.face.a, -s.face.b);
  const goods = React.useMemo(() => {
    const rnd = random(Math.round(s.a * 13 + s.b * 7));
    // A small display at one end of the counter, so the promoter behind stays in sight.
    return Array.from({ length: 5 }, (_, i) => ({ x: -0.62 + (i % 3) * 0.17 + (i >= 3 ? 0.085 : 0), y: COUNTER.h + 0.07 + (i >= 3 ? 0.14 : 0), colour: `hsl(${Math.floor(rnd() * 360)}, 60%, 50%)` }));
  }, [s.a, s.b]);
  return (
    <group position={pos} rotation-y={turn}>
      {/* Floor marking: a ring, dashed when nobody is on the stand. */}
      {Array.from({ length: staffed ? 1 : 16 }, (_, i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} position={[0, 0.015, -0.2]}>
          <ringGeometry args={[1.5, 1.62, staffed ? 64 : 6, 1, staffed ? 0 : (i * Math.PI) / 8, staffed ? Math.PI * 2 : Math.PI / 14]} />
          <meshBasicMaterial color={look.accent} transparent opacity={selected ? 0.95 : staffed ? 0.55 : 0.8} depthWrite={false} />
        </mesh>
      ))}
      {/* Counter: light body, coral front, product pyramid on top. */}
      <mesh position={[0, COUNTER.h / 2, 0]}>
        <boxGeometry args={[COUNTER.w, COUNTER.h, COUNTER.d]} />
        <meshStandardMaterial color="hsl(0, 0%, 97%)" roughness={0.4} />
      </mesh>
      <mesh position={[0, COUNTER.h / 2, COUNTER.d / 2 + 0.003]}>
        <planeGeometry args={[COUNTER.w - 0.08, COUNTER.h - 0.12]} />
        <meshStandardMaterial color={look.accent} roughness={0.5} emissive={look.accent} emissiveIntensity={selected ? 0.25 : 0.08} />
      </mesh>
      {staffed && goods.map((g, i) => (
        <mesh key={i} position={[g.x, g.y, 0.1]}>
          <boxGeometry args={[0.15, 0.14, 0.14]} />
          <meshStandardMaterial color={g.colour} roughness={0.5} />
        </mesh>
      ))}
      {/* Roll-up banner with the stand's name. */}
      <group position={[COUNTER.w / 2 + 0.45, 0, -0.15]}>
        <mesh position={[0, 0.04, 0]}>
          <boxGeometry args={[0.85, 0.08, 0.22]} />
          <meshStandardMaterial color="hsl(0, 0%, 30%)" metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.08, 0]}>
          <planeGeometry args={[0.8, 2.0]} />
          <meshStandardMaterial map={banner} roughness={0.6} side={DoubleSide} />
        </mesh>
      </group>
      {s.members.slice(0, 3).map((m, i, all) => (
        <Promoter key={m.id} x={(i - (all.length - 1) / 2) * 0.55} brand={look.brand} accent={look.accent} seed={seedOf(m.id)} greeting={selected} />
      ))}
    </group>
  );
}

/** A number from an id, so each promoter moves a little differently (but the same on every visit). */
const seedOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

/** The store's name on a wide banner hanging over the front of the store, facing whoever walks in. */
function Welcome({ at, height, text, look }: { at: AB; height: number; text: string; look: Look }) {
  const tex = React.useMemo(() => signTexture(text, { background: look.brand, color: "hsl(0 0% 100%)", font: look.font, width: 2048, height: 380, stripe: look.accent }), [text, look]);
  useDispose(tex);
  const y = height - 1.35;
  return (
    <group position={[at.a, y, -at.b]}>
      <mesh>
        <planeGeometry args={[5.4, 1]} />
        <meshStandardMaterial map={tex} roughness={0.6} side={DoubleSide} />
      </mesh>
      {[-2.5, 2.5].map((x) => (
        <mesh key={x} position={[x, (height - y) / 2 + 0.25, 0]}>
          <cylinderGeometry args={[0.008, 0.008, height - y - 0.5, 4]} />
          <meshBasicMaterial color="hsl(0, 0%, 35%)" />
        </mesh>
      ))}
    </group>
  );
}

/** The store, lit like a real hypermarket: bright, even light from the ceiling, reflections on the floor. */
export function StoreScene(props: SceneProps) {
  const { interior, look, light } = props;
  return (
    <>
      <color attach="background" args={[props.scan ? "hsl(210, 10%, 18%)" : "hsl(40, 10%, 88%)"]} />
      {!props.scan && <fog attach="fog" args={["hsl(40, 10%, 88%)", 28, 95]} />}
      <hemisphereLight args={["hsl(0, 0%, 100%)", "hsl(35, 20%, 70%)", 1.25]} />
      <directionalLight position={[8, 20, 6]} intensity={0.9} />
      <ambientLight intensity={0.25} />
      {/* Reflections: long ceiling light rows, rendered once into the environment. */}
      <Environment resolution={light ? 128 : 256} frames={1}>
        <color attach="background" args={["hsl(40, 10%, 55%)"]} />
        {Array.from({ length: 9 }, (_, i) => (
          <Lightformer key={i} form="rect" intensity={2.2} position={[(i - 4) * 4, 5, 0]} rotation-x={Math.PI / 2} scale={[0.5, 60, 1]} />
        ))}
        <Lightformer form="rect" intensity={0.6} position={[0, 2, -20]} scale={[40, 4, 1]} />
      </Environment>
      {props.scan ? (
        <ScanStore {...props.scan} />
      ) : (
        <>
          <Shell interior={interior} look={look} light={light} onFloor={props.onFloor} />
          <Furniture interior={interior} look={look} />
          {interior.signs.map((s, i) => (
            <Sign key={i} at={s} height={interior.height} text={props.departments[s.dept] ?? s.dept} colour={deptColour(s.dept)} font={look.font} />
          ))}
          {interior.welcome && <Welcome at={interior.welcome} height={interior.height} text={props.storeName} look={look} />}
        </>
      )}
      {props.stands.map((s) => (
        <StandModel key={s.key} s={s} look={look} selected={props.selected === s.key} name={props.standName(s)} />
      ))}
      {props.shoppers > 0 && !props.scan && <Shoppers count={props.shoppers} grid={props.grid} walker={props.walker} />}
      <LookControls walker={props.walker} />
      <Driver walker={props.walker} you={props.you} tags={props.tags} grid={props.grid} goal={props.goal} stands={props.stands} onInvalidate={props.onInvalidate} extent={props.extent} />
    </>
  );
}

