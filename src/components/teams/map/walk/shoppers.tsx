"use client";

import { useFrame } from "@react-three/fiber";
import * as React from "react";
import { type Group, MeshStandardMaterial } from "three";
import type { AB } from "../store-floor";
import { findPath, type Grid, nearestFree } from "./nav";
import { random } from "./textures";
import type { Walker } from "./walker";

/** A shopper's walk: where they are, the path they follow, and a pause in front of the shelves now and then. */
type Plan = { pos: AB; heading: number; path: AB[] | null; next: number; speed: number; wait: number; phase: number };

/** Shoppers stay around the visitor, even in a very large store (m). */
const NEAR = 28;

/**
 * Anonymous shoppers pushing carts along the aisles (immersion only: not people, not data). They walk the same grid
 * as the visitor, stop at the shelves for a few seconds, and keep within sight of where you are. Only on devices that
 * can afford a scene drawn all the time, and never with reduced motion: the caller passes `count` 0 then.
 */
export function Shoppers({ count, grid, walker }: { count: number; grid: Grid; walker: Walker }) {
  const rnd = React.useMemo(() => random(97), []);
  const refs = React.useRef<(Group | null)[]>([]);
  const legs = React.useRef<(Group | null)[][]>([]);
  const plans = React.useRef<Plan[]>([]);

  const spot = React.useCallback(
    (around: AB, min: number, max: number) => {
      for (let i = 0; i < 12; i++) {
        const angle = rnd() * Math.PI * 2;
        const d = min + rnd() * (max - min);
        const p = nearestFree(grid, { a: around.a + Math.cos(angle) * d, b: around.b + Math.sin(angle) * d });
        if (p) return p;
      }
      return null;
    },
    [grid, rnd],
  );

  const looks = React.useMemo(
    () =>
      Array.from({ length: count }, () => ({
        top: new MeshStandardMaterial({ color: `hsl(${Math.floor(rnd() * 360)}, ${25 + Math.floor(rnd() * 35)}%, ${30 + Math.floor(rnd() * 30)}%)`, roughness: 0.8 }),
        legs: new MeshStandardMaterial({ color: `hsl(${200 + Math.floor(rnd() * 40)}, 20%, ${18 + Math.floor(rnd() * 20)}%)`, roughness: 0.8 }),
      })),
    [count, rnd],
  );
  const shared = React.useMemo(
    () => ({
      skin: new MeshStandardMaterial({ color: "hsl(30, 12%, 74%)", roughness: 0.6 }),
      metal: new MeshStandardMaterial({ color: "hsl(210, 8%, 70%)", roughness: 0.3, metalness: 0.7 }),
      basket: new MeshStandardMaterial({ color: "hsl(210, 8%, 55%)", roughness: 0.4, metalness: 0.6, transparent: true, opacity: 0.55 }),
      wheel: new MeshStandardMaterial({ color: "hsl(0, 0%, 15%)", roughness: 0.7 }),
    }),
    [],
  );
  React.useEffect(
    () => () => {
      for (const l of looks) Object.values(l).forEach((m) => m.dispose());
    },
    [looks],
  );
  React.useEffect(() => () => Object.values(shared).forEach((m) => m.dispose()), [shared]);

  useFrame((state, dt) => {
    if (!count) return;
    const step = Math.min(dt, 0.1);
    const me = walker.pos;
    if (plans.current.length !== count) {
      plans.current = Array.from({ length: count }, () => ({ pos: spot(me, 6, NEAR - 4) ?? me, heading: rnd() * Math.PI * 2, path: null, next: 1, speed: 0.8 + rnd() * 0.4, wait: rnd() * 3, phase: rnd() * 6 }));
    }
    plans.current.forEach((p, i) => {
      // Too far behind (the visitor walked on): start again near them.
      if (Math.hypot(p.pos.a - me.a, p.pos.b - me.b) > NEAR + 12) {
        p.pos = spot(me, 10, NEAR) ?? p.pos;
        p.path = null;
      }
      let moving = false;
      if (p.wait > 0) p.wait -= step;
      else if (!p.path) {
        const target = spot(me, 4, NEAR);
        p.path = target ? findPath(grid, p.pos, target) : null;
        p.next = 1;
        if (!p.path || p.path.length < 2) {
          p.path = null;
          p.wait = 1 + rnd() * 2;
        }
      } else {
        const target = p.path[p.next];
        const da = target.a - p.pos.a;
        const db = target.b - p.pos.b;
        const dist = Math.hypot(da, db);
        const move = p.speed * step;
        if (dist <= move) {
          p.pos = { ...target };
          p.next++;
          if (p.next >= p.path.length) {
            p.path = null;
            p.wait = 1.5 + rnd() * 3.5; // a look at the shelves
          }
        } else {
          p.pos = { a: p.pos.a + (da / dist) * move, b: p.pos.b + (db / dist) * move };
          const want = Math.atan2(da, db);
          const turn = Math.atan2(Math.sin(want - p.heading), Math.cos(want - p.heading));
          p.heading += turn * (1 - Math.exp(-6 * step));
        }
        moving = true;
      }
      const g = refs.current[i];
      if (!g) return;
      g.position.set(p.pos.a, 0, -p.pos.b);
      g.rotation.y = Math.PI - p.heading; // the figure faces +z; heading 0 walks into the store (-z)
      p.phase += moving ? step * p.speed * 6 : 0;
      const swing = moving ? Math.sin(p.phase) * 0.45 : 0;
      const [l, r] = legs.current[i] ?? [];
      if (l) l.rotation.x = swing;
      if (r) r.rotation.x = -swing;
    });
    state.invalidate(); // shoppers keep moving: the scene is drawn all the time while they are here
  });

  return (
    <>
      {looks.map((look, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }}>
          {[-0.09, 0.09].map((x, k) => (
            <group key={x} position={[x, 0.86, 0]} ref={(el) => { (legs.current[i] ??= [])[k] = el; }}>
              <mesh position={[0, -0.42, 0]} material={look.legs}>
                <capsuleGeometry args={[0.07, 0.72, 4, 8]} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 1.18, 0]} scale={[1.1, 1, 0.75]} material={look.top}>
            <capsuleGeometry args={[0.19, 0.34, 6, 12]} />
          </mesh>
          {/* Arms forward, hands on the cart handle. */}
          {[-0.24, 0.24].map((x) => (
            <mesh key={x} position={[x, 1.12, 0.22]} rotation-x={-1.1} material={look.top}>
              <capsuleGeometry args={[0.05, 0.38, 4, 8]} />
            </mesh>
          ))}
          <mesh position={[0, 1.62, 0]} material={shared.skin}>
            <sphereGeometry args={[0.11, 16, 12]} />
          </mesh>
          {/* The cart, in front. */}
          <group position={[0, 0, 0.85]}>
            <mesh position={[0, 0.98, -0.42]} rotation-z={Math.PI / 2} material={shared.metal}>
              <cylinderGeometry args={[0.015, 0.015, 0.56, 6]} />
            </mesh>
            <mesh position={[0, 0.72, 0]} material={shared.basket}>
              <boxGeometry args={[0.54, 0.42, 0.82]} />
            </mesh>
            <mesh position={[0, 0.3, 0]} material={shared.metal}>
              <boxGeometry args={[0.46, 0.02, 0.74]} />
            </mesh>
            {[-0.22, 0.22].flatMap((x) => [-0.32, 0.32].map((z) => (
              <mesh key={`${x}${z}`} position={[x, 0.06, z]} rotation-z={Math.PI / 2} material={shared.wheel}>
                <cylinderGeometry args={[0.06, 0.06, 0.04, 10]} />
              </mesh>
            )))}
          </group>
        </group>
      ))}
    </>
  );
}
