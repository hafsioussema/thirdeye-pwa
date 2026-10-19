"use client";

import { useFrame, useThree } from "@react-three/fiber";
import * as React from "react";
import { type Group, MeshStandardMaterial, Vector3 } from "three";
import { animating, lookYaw, pose } from "./pose";

/**
 * A promoter behind their counter (S4-8, D12): a figure in the team's outfit (cap and shirt in the brand colour, coral
 * badge), a neutral mannequin face so nothing is assumed about the real person. Built from simple shapes (nothing to
 * download) and animated by pose.ts: breathing, weight shift, the head turning to you, a wave when the round arrives.
 * Frames are only asked for during the greeting; the rest moves when the scene is drawn anyway.
 */
export function Promoter({ x, z = -0.75, brand, accent, seed, greeting }: { x: number; z?: number; brand: string; accent: string; seed: number; greeting: boolean }) {
  const { invalidate } = useThree();
  const root = React.useRef<Group>(null);
  const hips = React.useRef<Group>(null);
  const torso = React.useRef<Group>(null);
  const chest = React.useRef<Group>(null);
  const head = React.useRef<Group>(null);
  const arms = { left: React.useRef<Group>(null), right: React.useRef<Group>(null) };
  const fores = { left: React.useRef<Group>(null), right: React.useRef<Group>(null) };
  const greetStart = React.useRef<number | null>(null);
  const yaw = React.useRef(0);
  const [still] = React.useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const local = React.useMemo(() => new Vector3(), []);
  const scale = 0.96 + ((seed * 7919) % 100) / 1250; // 0.96 to 1.04
  const phase = (seed % 628) / 100;

  // Materials of the outfit (shared by the parts of one figure, freed with it).
  const mats = React.useMemo(
    () => ({
      shirt: new MeshStandardMaterial({ color: brand, roughness: 0.75 }),
      trousers: new MeshStandardMaterial({ color: "hsl(220, 18%, 20%)", roughness: 0.8 }),
      shoes: new MeshStandardMaterial({ color: "hsl(220, 10%, 12%)", roughness: 0.5 }),
      skin: new MeshStandardMaterial({ color: "hsl(30, 12%, 78%)", roughness: 0.55 }),
      eyes: new MeshStandardMaterial({ color: "hsl(220, 20%, 12%)", roughness: 0.3 }),
      badge: new MeshStandardMaterial({ color: accent, roughness: 0.4, emissive: accent, emissiveIntensity: 0.15 }),
    }),
    [brand, accent],
  );
  React.useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  React.useEffect(() => {
    greetStart.current = greeting ? performance.now() : null;
    if (greeting) invalidate();
  }, [greeting, invalidate]);

  useFrame(({ camera, clock }, dt) => {
    const g = root.current;
    if (!g) return;
    local.copy(camera.position);
    g.worldToLocal(local);
    // The head turns smoothly (or at once with reduced motion) towards you.
    const target = lookYaw(local.x, local.z);
    yaw.current = still ? target : yaw.current + (target - yaw.current) * (1 - Math.exp(-5 * Math.min(dt, 0.1)));
    const since = greetStart.current === null ? null : (performance.now() - greetStart.current) / 1000;
    const p = pose(clock.elapsedTime, phase, yaw.current, since, still);
    hips.current!.position.x = p.hipsX;
    hips.current!.rotation.z = p.hipsRoll;
    chest.current!.scale.y = p.chest;
    torso.current!.rotation.y = p.torsoYaw;
    head.current!.rotation.y = p.headYaw;
    for (const side of ["left", "right"] as const) {
      const a = p[side];
      arms[side].current!.rotation.set(a.x, 0, a.z);
      fores[side].current!.rotation.set(a.foreX, 0, a.foreZ);
    }
    if (animating(since, still) || Math.abs(target - yaw.current) > 0.003) invalidate();
  });

  return (
    <group ref={root} position={[x, 0, z]} scale={scale}>
      {/* Legs and shoes (mostly behind the counter). */}
      {[-0.1, 0.1].map((lx) => (
        <group key={lx}>
          <mesh position={[lx, 0.5, 0]} material={mats.trousers}>
            <capsuleGeometry args={[0.072, 0.78, 4, 12]} />
          </mesh>
          <mesh position={[lx, 0.035, 0.04]} material={mats.shoes}>
            <boxGeometry args={[0.11, 0.07, 0.26]} />
          </mesh>
        </group>
      ))}
      <group ref={hips} position={[0, 0.95, 0]}>
        <mesh rotation-z={Math.PI / 2} material={mats.trousers}>
          <capsuleGeometry args={[0.15, 0.1, 4, 12]} />
        </mesh>
        <group ref={torso}>
          <group ref={chest}>
            <mesh position={[0, 0.27, 0]} scale={[1.12, 1, 0.74]} material={mats.shirt}>
              <capsuleGeometry args={[0.18, 0.3, 6, 16]} />
            </mesh>
            {/* Lanyard badge in the accent colour. */}
            <mesh position={[0, 0.3, 0.135]} material={mats.badge}>
              <boxGeometry args={[0.065, 0.085, 0.012]} />
            </mesh>
          </group>
          {(["left", "right"] as const).map((side) => (
            <group key={side} ref={arms[side]} position={[side === "left" ? 0.24 : -0.24, 0.47, 0]}>
              <mesh position={[0, -0.13, 0]} material={mats.shirt}>
                <capsuleGeometry args={[0.058, 0.2, 4, 10]} />
              </mesh>
              <group ref={fores[side]} position={[0, -0.29, 0]}>
                <mesh position={[0, -0.12, 0]} material={mats.skin}>
                  <capsuleGeometry args={[0.045, 0.2, 4, 10]} />
                </mesh>
                <mesh position={[0, -0.28, 0.01]} material={mats.skin}>
                  <sphereGeometry args={[0.05, 12, 10]} />
                </mesh>
              </group>
            </group>
          ))}
          <mesh position={[0, 0.55, 0]} material={mats.skin}>
            <cylinderGeometry args={[0.048, 0.055, 0.09, 12]} />
          </mesh>
          <group ref={head} position={[0, 0.58, 0]}>
            <mesh position={[0, 0.11, 0]} scale={[1, 1.12, 1]} material={mats.skin}>
              <sphereGeometry args={[0.104, 24, 18]} />
            </mesh>
            {[-0.036, 0.036].map((ex) => (
              <mesh key={ex} position={[ex, 0.125, 0.093]} material={mats.eyes}>
                <sphereGeometry args={[0.012, 8, 6]} />
              </mesh>
            ))}
            {/* Team cap: crown, brim and a coral patch. */}
            <mesh position={[0, 0.15, 0]} material={mats.shirt}>
              <sphereGeometry args={[0.112, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.1]} />
            </mesh>
            <mesh position={[0, 0.158, 0.1]} material={mats.shirt}>
              <boxGeometry args={[0.17, 0.014, 0.11]} />
            </mesh>
            <mesh position={[0, 0.21, 0.085]} rotation-x={-0.55} material={mats.badge}>
              <planeGeometry args={[0.06, 0.04]} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}
