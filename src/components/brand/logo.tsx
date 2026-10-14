import { cn } from "@/lib/utils";

/**
 * The eye mark: almond + coral iris + pupil. Colours follow the theme tokens (docs/design/01-direction.md).
 * `inverted` is for use on a `bg-panel` surface (panel-coloured pupil).
 */
export function EyeMark({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
      <path d="M64 256 Q256 96 448 256 Q256 416 64 256 Z" fill={inverted ? "var(--on-panel)" : "var(--primary)"} />
      <circle cx="256" cy="256" r="74" fill="var(--accent)" />
      <circle cx="256" cy="256" r="30" fill={inverted ? "var(--panel)" : "var(--bg)"} />
    </svg>
  );
}

export function Logo({ className, markOnly = false, inverted = false }: { className?: string; markOnly?: boolean; inverted?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-bold tracking-tight", className)}>
      <EyeMark inverted={inverted} />
      {markOnly ? <span className="sr-only">ThirdEye</span> : <span className="text-xl">ThirdEye</span>}
    </span>
  );
}
