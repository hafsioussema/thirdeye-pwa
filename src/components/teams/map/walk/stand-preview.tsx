"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import * as React from "react";
import type { StandConfig } from "@/lib/stores/schemas";
import type { TeamMember } from "@/lib/teams/schemas";
import { KITS } from "./stand-kit";
import { readLook, StandModel } from "./stand-models";

/** Without WebGL (old devices, blocked GPU) the editor simply has no preview. */
class Guard extends React.Component<{ children: React.ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** One promoter, to show where the team stands on this model. */
const SAMPLE = [{ id: "preview" } as TeamMember];

/**
 * The stand being made or customized, in 3D, turning slowly (still with reduced motion); drag to turn it. Decorative:
 * the form next to it says everything it shows. Downloaded with three.js only when the editor opens.
 */
export default function StandPreview({ config, logo, onFail }: { config: Omit<StandConfig, "id" | "key" | "spot" | "logoUrl">; logo: ImageBitmap | null; onFail: () => void }) {
  const [look] = React.useState(readLook);
  const [still] = React.useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const body = KITS[config.template].body;
  const stand = React.useMemo(() => ({ a: -body.x, b: body.z, face: { a: 0, b: -1 }, config: { ...config, id: "", key: "", spot: null, logoUrl: null }, members: SAMPLE }), [config, body]);
  return (
    <Guard onFail={onFail}>
      <Canvas dpr={[1, 2]} camera={{ position: [4.0, 2.6, 5.4], fov: 38 }} gl={{ alpha: true, antialias: true }} aria-hidden="true">
        <hemisphereLight args={["hsl(0, 0%, 100%)", "hsl(35, 20%, 70%)", 1.3]} />
        <directionalLight position={[4, 8, 6]} intensity={1.1} />
        <ambientLight intensity={0.3} />
        <StandModel s={stand} look={look} selected={false} name={config.name} logo={logo} />
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.002, 0]}>
          <circleGeometry args={[2.6, 64]} />
          <meshStandardMaterial color="hsl(40, 8%, 86%)" roughness={0.8} />
        </mesh>
        <OrbitControls target={[0, 1.35, 0]} enablePan={false} enableZoom={false} minPolarAngle={0.6} maxPolarAngle={1.45} autoRotate={!still} autoRotateSpeed={0.9} />
      </Canvas>
    </Guard>
  );
}
