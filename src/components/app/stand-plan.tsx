import type { Mission } from "@/lib/teams/schemas";

type Plan = NonNullable<Mission["plan"]>;
type T = (key: string, values?: Record<string, string | number>) => string;

/** "au fond à droite": where a spot is, as you walk in (thirds across and into the store). */
export function whereIs(plan: Plan, a: number, b: number, t: T) {
  const { minA, maxA, minB, maxB } = plan.extent;
  const x = (a - minA) / (maxA - minA || 1);
  const y = (b - minB) / (maxB - minB || 1);
  const depth = y < 0.34 ? "front" : y > 0.66 ? "back" : "middle";
  const side = x < 0.34 ? "left" : x > 0.66 ? "right" : "centre";
  return t(`plan.where.${depth}.${side}`);
}

/**
 * The store seen from above with the entrance at the bottom, as the promoter walks in: the real building outline, the
 * shelves, every stand, theirs highlighted (pulsing unless reduced motion). The sentence under it says the same in
 * words, so the drawing is never the only way to know.
 */
export function StandPlan({ plan, t }: { plan: Plan; t: T }) {
  const { minA, maxA, minB, maxB } = plan.extent;
  const pad = Math.max(maxA - minA, maxB - minB) * 0.06;
  const w = maxA - minA + pad * 2;
  const h = maxB - minB + pad * 2;
  // a to the right, b up: the entrance (b = 0) at the bottom of the drawing.
  const x = (a: number) => a - minA + pad;
  const y = (b: number) => maxB - b + pad;
  const mine = plan.stands.find((s) => s.mine);
  const r = Math.max(plan.size * 0.45, Math.min(w, h) * 0.035);
  const label = mine ? t("plan.label", { stand: mine.place ?? t("plan.yourStand"), where: whereIs(plan, mine.a, mine.b, t) }) : t("plan.noStand");

  return (
    <figure className="grid gap-2">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{t("plan.title")}</span>
        <span className="text-xs text-muted-foreground">{t("plan.stands", { count: plan.stands.length })}</span>
      </figcaption>
      <div className="overflow-hidden rounded-lg border border-border bg-muted">
        <svg viewBox={`0 0 ${w.toFixed(1)} ${h.toFixed(1)}`} className="block max-h-72 w-full" role="img" aria-label={label}>
          <polygon points={plan.outline.map((p) => `${x(p.a).toFixed(1)},${y(p.b).toFixed(1)}`).join(" ")} fill="var(--color-card)" stroke="var(--color-input)" strokeWidth={Math.max(w, h) * 0.006} strokeLinejoin="round" />
          {plan.shelves.map((s, i) => (
            <rect key={i} x={x(s.a - s.w / 2)} y={y(s.b + s.d / 2)} width={s.w} height={s.d} rx={s.w * 0.15} fill="var(--color-border)" />
          ))}
          {plan.stands.filter((s) => !s.mine).map((s) => (
            <circle key={s.key} cx={x(s.a)} cy={y(s.b)} r={r * 0.7} fill="var(--color-primary)" opacity={s.people ? 0.55 : 0.25} />
          ))}
          {/* The way in. */}
          <g transform={`translate(${x(0)} ${y(0)})`}>
            <rect x={-r * 1.6} y={-r * 0.25} width={r * 3.2} height={r * 0.5} rx={r * 0.25} fill="var(--color-success)" />
            <path d={`M0 ${r * 2.2} L0 ${r * 0.6} M${-r * 0.6} ${r * 1.2} L0 ${r * 0.6} L${r * 0.6} ${r * 1.2}`} stroke="var(--color-success)" strokeWidth={r * 0.28} strokeLinecap="round" fill="none" />
          </g>
          {mine && (
            <g transform={`translate(${x(mine.a)} ${y(mine.b)})`}>
              <circle r={r * 1.9} fill="var(--color-pop)" opacity="0.25" className="motion-safe:animate-ping [transform-box:fill-box] [transform-origin:center]" />
              <circle r={r} fill="var(--color-pop)" stroke="var(--color-card)" strokeWidth={r * 0.25} />
            </g>
          )}
        </svg>
      </div>
      <p className="text-sm">{label}</p>
      <ul className="flex flex-wrap gap-3 text-xs text-muted-foreground" aria-hidden="true">
        <li className="flex items-center gap-1.5"><span className="size-3 rounded-pill bg-pop" />{t("plan.legendMine")}</li>
        <li className="flex items-center gap-1.5"><span className="size-3 rounded-pill bg-primary/60" />{t("plan.legendOther")}</li>
        <li className="flex items-center gap-1.5"><span className="h-1.5 w-3 rounded-pill bg-success" />{t("plan.legendDoor")}</li>
      </ul>
    </figure>
  );
}
