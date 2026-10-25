"use client";

import * as React from "react";
import { DoubleSide, type Texture } from "three";
import type { StandTemplate } from "@/lib/stores/schemas";
import { useLogo } from "../store-files";
import { COUNTER, type WalkStand } from "./interior";
import { Promoter } from "./promoter";
import { KITS, promoterSlots, templateOf, textOn } from "./stand-kit";
import { brandTexture, random } from "./textures";
import { useDispose } from "./use-dispose";

export type StandLook = { accent: string; accentStrong: string; onAccent: string; brand: string; font: string };

/** The team's colours and font, from the design tokens, for what is drawn in 3D. */
export function readLook(): StandLook {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return { accent: v("--accent"), accentStrong: v("--accent-strong"), onAccent: v("--on-accent"), brand: v("--primary"), font: getComputedStyle(document.body).fontFamily };
}

/** The stand's colours: its brand's (template stands), or the team's coral and outfit. */
type Brand = { primary: string; accent: string; text: string; shirt: string; badge: string; name: string; tagline: string | null; logo: ImageBitmap | null; font: string };

/** A printed panel of the stand, w × h metres (logo, name, tagline as given). */
function usePanel(b: Brand, w: number, h: number, parts: { tagline?: boolean; logo?: boolean } = {}): Texture {
  const scale = 1024 / Math.max(w, h);
  const tex = React.useMemo(
    () =>
      brandTexture({
        name: b.name,
        tagline: parts.tagline === false ? null : b.tagline,
        logo: parts.logo === false ? null : b.logo,
        background: b.primary,
        color: b.text,
        stripe: b.accent,
        font: b.font,
        width: Math.round(w * scale),
        height: Math.round(h * scale),
      }),
    [b.name, b.tagline, b.logo, b.primary, b.text, b.accent, b.font, w, h, scale, parts.tagline, parts.logo],
  );
  useDispose(tex);
  return tex;
}

/** A printed panel facing +z, slightly glowing when its stand is picked. */
function Panel({ map, w, h, position, rotation = 0, selected, glow = 0 }: { map: Texture; w: number; h: number; position: [number, number, number]; rotation?: number; selected: boolean; glow?: number }) {
  return (
    <mesh position={position} rotation-y={rotation}>
      <planeGeometry args={[w, h]} />
      <meshStandardMaterial map={map} roughness={0.55} emissiveMap={map} emissive="hsl(0, 0%, 100%)" emissiveIntensity={(selected ? 0.22 : 0.06) + glow} />
    </mesh>
  );
}

const WHITE = "hsl(0, 0%, 97%)";
const DARK = "hsl(220, 10%, 18%)";
const METAL = "hsl(0, 0%, 62%)";

function Counter({ b, selected, staffed, seed }: { b: Brand; selected: boolean; staffed: boolean; seed: number }) {
  const front = usePanel(b, COUNTER.w - 0.08, COUNTER.h - 0.12, { tagline: false });
  const banner = usePanel(b, 0.8, 2.0);
  const goods = React.useMemo(() => {
    const rnd = random(seed);
    // A small display at one end of the counter, so the promoter behind stays in sight.
    return Array.from({ length: 5 }, (_, i) => ({ x: -0.62 + (i % 3) * 0.17 + (i >= 3 ? 0.085 : 0), y: COUNTER.h + 0.07 + (i >= 3 ? 0.14 : 0), k: Math.floor(rnd() * 3) }));
  }, [seed]);
  return (
    <>
      <mesh position={[0, COUNTER.h / 2, 0]}>
        <boxGeometry args={[COUNTER.w, COUNTER.h, COUNTER.d]} />
        <meshStandardMaterial color={WHITE} roughness={0.4} />
      </mesh>
      <Panel map={front} w={COUNTER.w - 0.08} h={COUNTER.h - 0.12} position={[0, COUNTER.h / 2, COUNTER.d / 2 + 0.003]} selected={selected} />
      {staffed && goods.map((g, i) => (
        <mesh key={i} position={[g.x, g.y, 0.1]}>
          <boxGeometry args={[0.15, 0.14, 0.14]} />
          <meshStandardMaterial color={[b.primary, b.accent, WHITE][g.k]} roughness={0.5} />
        </mesh>
      ))}
      {/* Roll-up banner. */}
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
    </>
  );
}

function Island({ b, selected, staffed }: { b: Brand; selected: boolean; staffed: boolean }) {
  const header = usePanel(b, 1.3, 0.7, { tagline: false });
  return (
    <>
      <mesh position={[0, 0.04, 0]}>
        <cylinderGeometry args={[1.0, 1.0, 0.08, 48]} />
        <meshStandardMaterial color={DARK} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.45, 0]}>
        <cylinderGeometry args={[1.05, 1.05, 0.74, 48]} />
        <meshStandardMaterial color={WHITE} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.76, 0]}>
        <cylinderGeometry args={[1.08, 1.08, 0.14, 48]} />
        <meshStandardMaterial color={b.primary} roughness={0.45} emissive={b.primary} emissiveIntensity={selected ? 0.25 : 0.06} />
      </mesh>
      {/* Products all round the top. */}
      {staffed && Array.from({ length: 10 }, (_, i) => {
        const t = (i / 10) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(t) * 0.78, 0.92, Math.sin(t) * 0.78]} rotation-y={-t}>
            <boxGeometry args={[0.16, 0.2, 0.26]} />
            <meshStandardMaterial color={i % 2 ? b.accent : b.primary} roughness={0.5} />
          </mesh>
        );
      })}
      <mesh position={[0, 1.65, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 1.7, 12]} />
        <meshStandardMaterial color={METAL} metalness={0.7} roughness={0.3} />
      </mesh>
      {/* A four-sided header over the island. */}
      <group position={[0, 2.85, 0]}>
        <mesh>
          <boxGeometry args={[1.28, 0.68, 1.28]} />
          <meshStandardMaterial color={b.primary} roughness={0.5} />
        </mesh>
        {[0, 1, 2, 3].map((k) => {
          const t = (k * Math.PI) / 2;
          return <Panel key={k} map={header} w={1.3} h={0.7} position={[Math.sin(t) * 0.652, 0, Math.cos(t) * 0.652]} rotation={t} selected={selected} />;
        })}
      </group>
    </>
  );
}

function Totem({ b, selected, seed }: { b: Brand; selected: boolean; seed: number }) {
  const face = usePanel(b, 0.68, 2.0);
  const hue = Math.floor(random(seed)() * 360);
  return (
    <>
      <mesh position={[0, 0.025, 0]}>
        <boxGeometry args={[0.9, 0.05, 0.55]} />
        <meshStandardMaterial color={DARK} roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.1, 0]}>
        <boxGeometry args={[0.72, 2.1, 0.14]} />
        <meshStandardMaterial color={b.primary} roughness={0.5} />
      </mesh>
      <Panel map={face} w={0.68} h={2.0} position={[0, 1.1, 0.071]} selected={selected} />
      <Panel map={face} w={0.68} h={2.0} position={[0, 1.1, -0.071]} rotation={Math.PI} selected={selected} />
      <mesh position={[0, 2.17, 0]}>
        <boxGeometry args={[0.72, 0.04, 0.16]} />
        <meshStandardMaterial color={b.accent} emissive={b.accent} emissiveIntensity={0.8} />
      </mesh>
      {/* A tablet on a stand, for sign-ups and demos. */}
      <group position={[-0.75, 0, 0.15]}>
        <mesh position={[0, 0.02, 0]}>
          <cylinderGeometry args={[0.16, 0.16, 0.03, 24]} />
          <meshStandardMaterial color={DARK} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.52, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 1.0, 10]} />
          <meshStandardMaterial color={METAL} metalness={0.7} roughness={0.3} />
        </mesh>
        <group position={[0, 1.06, 0]} rotation-x={-0.6}>
          <mesh>
            <boxGeometry args={[0.32, 0.22, 0.015]} />
            <meshStandardMaterial color={DARK} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0, 0.0085]}>
            <planeGeometry args={[0.29, 0.19]} />
            <meshStandardMaterial color={`hsl(${hue}, 60%, 60%)`} emissive={`hsl(${hue}, 60%, 55%)`} emissiveIntensity={0.7} roughness={0.2} />
          </mesh>
        </group>
      </group>
    </>
  );
}

function Endcap({ b, selected, seed }: { b: Brand; selected: boolean; seed: number }) {
  const header = usePanel(b, 2.08, 0.5, { tagline: false });
  const goods = React.useMemo(() => {
    const rnd = random(seed);
    return [0.145, 0.565, 0.985, 1.405].flatMap((y) =>
      Array.from({ length: 7 }, (_, i) => ({ x: -0.81 + i * 0.27, y: y + 0.13 + rnd() * 0.02, h: 0.22 + rnd() * 0.08, k: (i + Math.round(y * 3)) % 3 })),
    );
  }, [seed]);
  return (
    <>
      <mesh position={[0, 0.06, -0.1]}>
        <boxGeometry args={[2.0, 0.12, 0.6]} />
        <meshStandardMaterial color={b.accent} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.95, -0.38]}>
        <boxGeometry args={[2.0, 1.9, 0.04]} />
        <meshStandardMaterial color={b.primary} roughness={0.55} />
      </mesh>
      {[-1.0, 1.0].map((x) => (
        <mesh key={x} position={[x, 0.95, -0.1]}>
          <boxGeometry args={[0.04, 1.9, 0.6]} />
          <meshStandardMaterial color={b.primary} roughness={0.55} />
        </mesh>
      ))}
      {[0.13, 0.55, 0.97, 1.39].map((y) => (
        <mesh key={y} position={[0, y, -0.1]}>
          <boxGeometry args={[1.96, 0.025, 0.56]} />
          <meshStandardMaterial color={WHITE} roughness={0.4} />
        </mesh>
      ))}
      {goods.map((g, i) => (
        <mesh key={i} position={[g.x, g.y - 0.13 + g.h / 2 + 0.0125, -0.08]}>
          <boxGeometry args={[0.22, g.h, 0.3]} />
          <meshStandardMaterial color={[b.primary, b.accent, WHITE][g.k]} roughness={0.5} />
        </mesh>
      ))}
      <mesh position={[0, 2.15, -0.38]}>
        <boxGeometry args={[2.08, 0.5, 0.05]} />
        <meshStandardMaterial color={b.primary} roughness={0.5} />
      </mesh>
      <Panel map={header} w={2.08} h={0.5} position={[0, 2.15, -0.354]} selected={selected} />
    </>
  );
}

function Popup({ b, selected }: { b: Brand; selected: boolean }) {
  const wall = usePanel(b, 2.96, 2.36);
  const front = usePanel(b, 1.42, 0.8, { tagline: false });
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.012, -0.15]}>
        <planeGeometry args={[3.0, 2.0]} />
        <meshStandardMaterial color={b.primary} roughness={0.95} />
      </mesh>
      <mesh position={[0, 1.2, -1.15]}>
        <boxGeometry args={[3.0, 2.4, 0.08]} />
        <meshStandardMaterial color={WHITE} roughness={0.5} />
      </mesh>
      <Panel map={wall} w={2.96} h={2.36} position={[0, 1.2, -1.106]} selected={selected} />
      {[-1.5, 1.5].map((x) => (
        <mesh key={x} position={[x, 1.2, -0.7]}>
          <boxGeometry args={[0.06, 2.4, 0.95]} />
          <meshStandardMaterial color={b.accent} roughness={0.5} />
        </mesh>
      ))}
      <mesh position={[0, 2.43, -0.24]}>
        <boxGeometry args={[3.06, 0.14, 0.08]} />
        <meshStandardMaterial color={b.accent} emissive={b.accent} emissiveIntensity={0.35} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.475, 0.5]}>
        <boxGeometry args={[1.5, 0.95, 0.5]} />
        <meshStandardMaterial color={WHITE} roughness={0.4} />
      </mesh>
      <Panel map={front} w={1.42} h={0.8} position={[0, 0.475, 0.753]} selected={selected} />
    </>
  );
}

function Telecom({ b, selected, staffed, seed }: { b: Brand; selected: boolean; staffed: boolean; seed: number }) {
  const wall = usePanel(b, 2.34, 2.14);
  const phones = React.useMemo(() => {
    const rnd = random(seed);
    return Array.from({ length: 5 }, (_, i) => ({ x: -0.8 + i * 0.4, hue: Math.floor(rnd() * 360) }));
  }, [seed]);
  return (
    <>
      {/* A light box: the brand panel glows. */}
      <mesh position={[0, 1.1, -1.2]}>
        <boxGeometry args={[2.4, 2.2, 0.14]} />
        <meshStandardMaterial color={WHITE} roughness={0.5} />
      </mesh>
      <Panel map={wall} w={2.34} h={2.14} position={[0, 1.1, -1.128]} selected={selected} glow={0.35} />
      <mesh position={[0, 0.46, -0.2]}>
        <boxGeometry args={[2.2, 0.92, 0.62]} />
        <meshStandardMaterial color={WHITE} roughness={0.25} />
      </mesh>
      <mesh position={[0, 0.935, -0.2]}>
        <boxGeometry args={[2.22, 0.03, 0.64]} />
        <meshStandardMaterial color={b.primary} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.42, 0.112]}>
        <planeGeometry args={[2.1, 0.7]} />
        <meshStandardMaterial color={b.primary} roughness={0.5} emissive={b.primary} emissiveIntensity={selected ? 0.25 : 0.06} />
      </mesh>
      {staffed && phones.map((p) => (
        <group key={p.x} position={[p.x, 0.95, -0.1]}>
          <mesh position={[0, 0.03, 0]}>
            <boxGeometry args={[0.06, 0.06, 0.05]} />
            <meshStandardMaterial color={DARK} roughness={0.4} />
          </mesh>
          <group position={[0, 0.13, 0]} rotation-x={-0.35}>
            <mesh>
              <boxGeometry args={[0.078, 0.158, 0.008]} />
              <meshStandardMaterial color="hsl(220, 8%, 10%)" roughness={0.2} metalness={0.4} />
            </mesh>
            <mesh position={[0, 0, 0.0045]}>
              <planeGeometry args={[0.068, 0.145]} />
              <meshStandardMaterial color={`hsl(${p.hue}, 65%, 55%)`} emissive={`hsl(${p.hue}, 65%, 50%)`} emissiveIntensity={0.8} roughness={0.15} />
            </mesh>
          </group>
        </group>
      ))}
    </>
  );
}

const MODELS: Record<StandTemplate, React.ComponentType<{ b: Brand; selected: boolean; staffed: boolean; seed: number }>> = {
  counter: Counter,
  island: Island,
  totem: Totem,
  endcap: Endcap,
  popup: Popup,
  telecom: Telecom,
};

/** A number from an id, so each promoter moves a little differently (but the same on every visit). */
export const seedOf = (id: string) => [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * A stand in the walk-through: its template (a counter for a stand that only comes from assignments) in its brand's
 * colours, with its logo, name and tagline, a ring on the floor (dashed when nobody is on it) and its promoters.
 */
export function StandModel({ s, look, selected, name, logo: chosen }: {
  s: Pick<WalkStand, "a" | "b" | "face" | "config" | "members">;
  look: StandLook;
  selected: boolean;
  name: string;
  /** A logo not uploaded yet (the editor's preview), instead of the stand's own. */
  logo?: ImageBitmap | null;
}) {
  const staffed = s.members.length > 0;
  const template = templateOf(s);
  const own = useLogo(chosen === undefined ? (s.config?.logoUrl ?? null) : null);
  const logo = chosen === undefined ? own : chosen;
  const c = s.config;
  const b: Brand = c
    ? { primary: c.primary, accent: c.accent, text: textOn(c.primary), shirt: c.primary, badge: c.accent, name, tagline: c.tagline, logo, font: look.font }
    : { primary: look.accent, accent: look.accentStrong, text: look.onAccent, shirt: look.brand, badge: look.accent, name, tagline: null, logo: null, font: look.font };
  const Model = MODELS[template];
  const body = KITS[template].body;
  const ring = Math.max(body.w, body.d) / 2 + 0.25;
  const seed = Math.round(s.a * 13 + s.b * 7);
  return (
    <group position={[s.a, 0, -s.b]} rotation-y={Math.atan2(s.face.a, -s.face.b)}>
      {Array.from({ length: staffed ? 1 : 16 }, (_, i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} position={[body.x, 0.015, body.z]}>
          <ringGeometry args={[ring, ring + 0.12, staffed ? 64 : 6, 1, staffed ? 0 : (i * Math.PI) / 8, staffed ? Math.PI * 2 : Math.PI / 14]} />
          <meshBasicMaterial color={c ? c.primary : look.accent} transparent opacity={selected ? 0.95 : staffed ? 0.55 : 0.8} depthWrite={false} />
        </mesh>
      ))}
      <Model b={b} selected={selected} staffed={staffed} seed={seed} />
      {promoterSlots(template, s.members.length).map((p, i) => {
        const m = s.members[i];
        return m ? <Promoter key={m.id} x={p.x} z={p.z} brand={b.shirt} accent={b.badge} seed={seedOf(m.id)} greeting={selected} /> : null;
      })}
    </group>
  );
}
