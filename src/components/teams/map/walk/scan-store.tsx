"use client";

import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import * as React from "react";
import type { Group } from "three";
import { sessionFetch } from "@/lib/client/api";
import type { ScanTransform } from "@/lib/stores/schemas";
import type { AB } from "../store-floor";

const upAngle = (up: ScanTransform["up"]) => (up === "z" ? -Math.PI / 2 : up === "-y" ? Math.PI : 0);

/**
 * The scan's bytes, downloaded here rather than by Spark's worker: a local scan sits behind the session, which only
 * the page can refresh (sessionFetch). Reports progress when the size is known.
 */
async function download(url: string, onPercent: (pct: number) => void): Promise<ArrayBuffer> {
  const same = new URL(url, location.href).origin === location.origin;
  const res = same ? await sessionFetch(new URL(url).pathname) : await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Scan download failed: ${res.status}`);
  const total = Number(res.headers.get("content-length") ?? 0);
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    if (total) onPercent(Math.round((got / total) * 100));
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out.buffer;
}

/**
 * The real store, from a 3D scan: Gaussian splats (.spz, .ply, .splat, .ksplat) drawn by Spark, or a textured mesh
 * (.glb). Spark (about 2.7 MB) and the file are only downloaded here. Placed with the store's alignment (up axis,
 * scale, turn, offset). Reports the file's points once loaded (for the floor and the walking grid), and asks for frames
 * all the time while shown: splats are sorted for the view as the camera moves.
 */
export function ScanStore({ url, format, transform, onPoints, onProgress, onFailed, onFloor, onPercent }: {
  url: string;
  format: "spz" | "ply" | "splat" | "ksplat" | "glb";
  transform: ScanTransform;
  /** The file's points [x, y, z, ...] in its own coordinates. */
  onPoints: (raw: Float32Array) => void;
  onProgress: (loaded: boolean) => void;
  onFailed: () => void;
  /** A tap on the floor of the scan (walk there). */
  onFloor: (p: AB) => void;
  /** Download progress, 0 to 100. */
  onPercent?: (pct: number) => void;
}) {
  const { gl, scene, invalidate } = useThree();
  const holder = React.useRef<Group>(null);
  const latest = React.useRef({ onPoints, onProgress, onFailed, onPercent });
  React.useEffect(() => {
    latest.current = { onPoints, onProgress, onFailed, onPercent };
  });

  React.useEffect(() => {
    const group = holder.current;
    if (!group) return;
    let alive = true;
    const disposers: (() => void)[] = [];
    latest.current.onProgress(false);
    (async () => {
      try {
        const bytes = await download(url, (pct) => latest.current.onPercent?.(pct));
        if (!alive) return;
        if (format === "glb") {
          const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
          const gltf = await new GLTFLoader().parseAsync(bytes, "");
          if (!alive) return;
          group.add(gltf.scene);
          disposers.push(() => group.remove(gltf.scene));
          // Mesh vertices as the scan's points.
          const pts: number[] = [];
          gltf.scene.updateMatrixWorld(true);
          gltf.scene.traverse((o) => {
            const mesh = o as unknown as { isMesh?: boolean; geometry?: { attributes: { position: { count: number; getX: (i: number) => number; getY: (i: number) => number; getZ: (i: number) => number } } } };
            if (!mesh.isMesh || !mesh.geometry) return;
            const pos = mesh.geometry.attributes.position;
            const step = Math.max(1, Math.floor(pos.count / 200_000));
            for (let i = 0; i < pos.count; i += step) pts.push(pos.getX(i), pos.getY(i), pos.getZ(i));
          });
          latest.current.onPoints(new Float32Array(pts));
        } else {
          const { SparkRenderer, SplatMesh } = await import("@sparkjsdev/spark");
          if (!alive) return;
          const spark = new SparkRenderer({ renderer: gl });
          scene.add(spark);
          disposers.push(() => scene.remove(spark));
          const mesh = new SplatMesh({ fileBytes: bytes, fileType: format as never });
          group.add(mesh);
          disposers.push(() => {
            group.remove(mesh);
            mesh.dispose();
          });
          await mesh.initialized;
          if (!alive) return;
          const pts: number[] = [];
          let n = 0;
          mesh.forEachSplat((_i, center) => {
            // Every point up to 400k, then one in a few: plenty for the floor and the grid.
            if (n++ % (n > 400_000 ? 4 : 1) === 0) pts.push(center.x, center.y, center.z);
          });
          latest.current.onPoints(new Float32Array(pts));
        }
        if (alive) latest.current.onProgress(true);
        invalidate();
      } catch (e) {
        console.warn("3D scan:", e);
        if (alive) latest.current.onFailed();
      }
    })();
    return () => {
      alive = false;
      for (const d of disposers.reverse()) d();
    };
  }, [url, format, gl, scene, invalidate]);

  // Splats are sorted for the view in the background: keep drawing while the scan is on screen.
  useFrame((state) => state.invalidate());

  const tap = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return; // a drag to look around
    e.stopPropagation();
    onFloor({ a: e.point.x, b: -e.point.z });
  };

  return (
    <>
      <group position={[transform.x, transform.y, transform.z]} rotation-y={transform.yaw} scale={transform.scale}>
        <group ref={holder} rotation-x={upAngle(transform.up)} />
      </group>
      {/* The floor of the scan (at 0 once aligned): an invisible plane to tap on. */}
      <mesh rotation-x={-Math.PI / 2} onClick={tap}>
        <planeGeometry args={[600, 600]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  );
}
