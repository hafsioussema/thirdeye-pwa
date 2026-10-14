import { cn } from "@/lib/utils";

type Cell = { id: string; x: number; y: number; w: number; h: number; state: "free" | "booked" | "chosen" };

// A hypermarket seen from above: gondola rows, end caps and wall units. Coordinates are in a 480x360 viewBox.
const cells: Cell[] = [
  { id: "A1", x: 40, y: 56, w: 120, h: 34, state: "booked" },
  { id: "A2", x: 180, y: 56, w: 120, h: 34, state: "free" },
  { id: "B4", x: 320, y: 56, w: 120, h: 34, state: "chosen" },
  { id: "B1", x: 40, y: 122, w: 120, h: 34, state: "free" },
  { id: "B2", x: 180, y: 122, w: 120, h: 34, state: "booked" },
  { id: "B3", x: 320, y: 122, w: 120, h: 34, state: "free" },
  { id: "C1", x: 40, y: 188, w: 120, h: 34, state: "booked" },
  { id: "C2", x: 180, y: 188, w: 120, h: 34, state: "free" },
  { id: "C3", x: 320, y: 188, w: 120, h: 34, state: "booked" },
];

/** Static plan used in the hero. The chosen space carries the coral "iris": the one accent of the view. */
export function SpaceMap({ className, label }: { className?: string; label: string }) {
  return (
    <svg viewBox="0 0 480 360" role="img" aria-label={label} className={cn("h-auto w-full", className)}>
      <defs>
        <pattern id="booked-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="8" height="8" fill="var(--muted)" />
          <line x1="0" y1="0" x2="0" y2="8" stroke="var(--border-strong)" strokeWidth="1.5" />
        </pattern>
      </defs>
      <rect x="8" y="8" width="464" height="344" rx="20" fill="var(--bg)" stroke="var(--border-strong)" strokeWidth="1.5" />
      {/* aisles */}
      {[100, 166, 232].map((y) => (
        <line key={y} x1="28" x2="452" y1={y} y2={y} stroke="var(--border)" strokeWidth="2" strokeDasharray="2 8" strokeLinecap="round" />
      ))}
      {/* checkout strip + entrance */}
      <rect x="40" y="272" width="250" height="26" rx="8" fill="var(--muted)" />
      <rect x="330" y="316" width="110" height="10" rx="5" fill="var(--border-strong)" />
      {cells.map((c) => (
        <g key={c.id}>
          {c.state === "chosen" && <rect className="map-ring" x={c.x - 6} y={c.y - 6} width={c.w + 12} height={c.h + 12} rx="14" fill="none" stroke="var(--accent)" strokeWidth="3" />}
          <rect
            x={c.x}
            y={c.y}
            width={c.w}
            height={c.h}
            rx="9"
            fill={c.state === "chosen" ? "var(--accent)" : c.state === "booked" ? "url(#booked-hatch)" : "var(--surface)"}
            stroke={c.state === "chosen" ? "var(--accent)" : "var(--border-strong)"}
            strokeWidth="1.5"
          />
          <text x={c.x + c.w / 2} y={c.y + c.h / 2 + 5} textAnchor="middle" fontSize="14" fontWeight="700" fill={c.state === "chosen" ? "var(--on-accent)" : "var(--ink)"}>
            {c.id}
          </text>
        </g>
      ))}
    </svg>
  );
}
