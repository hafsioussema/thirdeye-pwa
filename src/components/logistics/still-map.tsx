"use client";

import dynamic from "next/dynamic";
import * as React from "react";
import type { MapPoint } from "./map/points-map";
import { useOnline } from "./use-offline";

const PointsMap = dynamic(() => import("./map/points-map"), { ssr: false, loading: () => <div className="absolute inset-0 animate-pulse bg-muted" /> });

/** A small still map (a place, a passport's scans). Disappears without WebGL or offline (no tiles); the page says the rest. */
export function StillMap({ points, label, className }: { points: MapPoint[]; label: string; className?: string }) {
  const [broken, setBroken] = React.useState(false);
  const online = useOnline();
  if (broken || !online || points.length === 0) return null;
  return (
    <div className={`relative overflow-hidden rounded-lg border border-border ${className ?? "h-48"}`}>
      <PointsMap points={points} label={label} onUnavailable={() => setBroken(true)} />
    </div>
  );
}
