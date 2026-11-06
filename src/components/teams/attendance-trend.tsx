"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type TrendDay = { day: string; present: number; late: number; reported: number; absent: number };
export type TrendLabels = { present: string; late: string; reported: string; absent: string };

/** Status colours (theme tokens), in the stacking order: the good news at the base. */
export const SERIES = [
  { key: "present", color: "var(--success-fg)" },
  { key: "late", color: "var(--warning-fg)" },
  { key: "reported", color: "var(--info-fg)" },
  { key: "absent", color: "var(--danger-fg)" },
] as const;

/**
 * Attendance per day, stacked: on time, late, reported absent, absent. A 2 px surface gap between segments, rounded
 * top, recessive grid, a tooltip per day. The legend (with icons) and a table or summary sit beside it, so the chart
 * is never the only way to read the numbers (it is hidden from screen readers).
 */
export function AttendanceTrend({ data, labels, locale = "en-GB", height = 220 }: { data: TrendDay[]; labels: TrendLabels; locale?: string; height?: number }) {
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const long = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const top = (d: TrendDay) => SERIES.filter((s) => d[s.key] > 0).at(-1)?.key;
  return (
    <div className="w-full" style={{ height }} aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} accessibilityLayer={false} margin={{ top: 8, right: 4, bottom: 0, left: -12 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="day" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={16} tickFormatter={(d) => day.format(new Date(`${d}T00:00:00Z`))} tick={{ fill: "var(--ink-muted)", fontSize: 12 }} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={36} tick={{ fill: "var(--ink-muted)", fontSize: 12 }} />
          <Tooltip
            cursor={{ fill: "var(--muted)" }}
            contentStyle={{ background: "var(--surface)", border: "1px solid var(--border-strong)", borderRadius: 12, color: "var(--ink)" }}
            labelFormatter={(d) => long.format(new Date(`${d}T00:00:00Z`))}
            formatter={(v, key) => [Number(v), labels[key as keyof TrendLabels]]}
          />
          {SERIES.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              stackId="a"
              fill={s.color}
              stroke="var(--surface)"
              strokeWidth={2}
              isAnimationActive={false}
              shape={(props: { x?: number; y?: number; width?: number; height?: number; payload?: TrendDay }) => {
                const { x = 0, y = 0, width = 0, height: h = 0, payload } = props;
                if (h <= 0) return <g />;
                const r = payload && top(payload) === s.key ? Math.min(4, width / 2, h) : 0;
                return <path d={`M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${y + h} Z`} fill={s.color} stroke="var(--surface)" strokeWidth={2} />;
              }}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
